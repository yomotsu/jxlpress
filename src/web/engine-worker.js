import createCjxl from '../../vendor/cjxl/wasm/cjxl.mjs';
import cjxlWasmUrl from '../../vendor/cjxl/wasm/cjxl.wasm?url';
import createDjxl from '../../vendor/cjxl/wasm/djxl.mjs';
import djxlWasmUrl from '../../vendor/cjxl/wasm/djxl.wasm?url';
import { createEngine } from './engine.mjs';
import { handleMessage } from './engine-jobs.mjs';
import { setLocale, t } from '../shared/i18n.mjs';

function createSingleThreadEngine() {

	return createEngine( {
		cjxl: {
			factory: createCjxl,
			loadModule: () => WebAssembly.compileStreaming( fetch( cjxlWasmUrl ) ),
		},
		djxl: {
			factory: createDjxl,
			loadModule: () => WebAssembly.compileStreaming( fetch( djxlWasmUrl ) ),
		},
	} );

}

async function createThreadedEngine( baseUrl ) {

	const cjxlUrl = new URL( 'wasm-mt/cjxl.js', baseUrl ).href;
	const djxlUrl = new URL( 'wasm-mt/djxl.js', baseUrl ).href;
	const [ { default: createThreadedCjxl }, { default: createThreadedDjxl } ] = await Promise.all( [
		import( /* @vite-ignore */ cjxlUrl ),
		import( /* @vite-ignore */ djxlUrl ),
	] );
	return createEngine( {
		cjxl: { factory: createThreadedCjxl },
		djxl: { factory: createThreadedDjxl },
	} );

}

let enginePromise = null;

function getEngine( baseUrl ) {

	if ( ! enginePromise ) {
		enginePromise = ( self.crossOriginIsolated ? createThreadedEngine( baseUrl ) : Promise.resolve( createSingleThreadEngine() ) ).catch( ( error ) => {
			enginePromise = null;
			throw error;
		} );
	}

	return enginePromise;

}

function errorResponse( error ) {

	const message = error && error.message ? error.message : String( error );
	if ( ( error && error.name === 'RangeError' ) || /RangeError|memory|Aborted\(OOM\)/i.test( message ) ) {

		return { status: 'error', message: t( 'error.memory' ) };

	}

	return { status: 'error', message };

}

self.onmessage = async ( event ) => {

	const incomingMessage = event.data;
	setLocale( incomingMessage?.locale );

	try {

		let response;
		try {

			const threads = self.crossOriginIsolated ? incomingMessage?.threads ?? 0 : 0;
			const message = { ...incomingMessage, threads };
			response = await handleMessage( message, await getEngine( message.baseUrl ) );

		} catch ( error ) {

			response = errorResponse( error );

		}

		const transfer = [];
		if ( response.bytes instanceof Uint8Array ) transfer.push( response.bytes.buffer );
		if ( response.pngBytes instanceof Uint8Array ) transfer.push( response.pngBytes.buffer );
		try {

			self.postMessage( response, transfer );

		} catch ( error ) {

			try {

				self.postMessage( response );

			} catch ( retryError ) {

				self.postMessage( errorResponse( retryError || error ) );

			}

		}

	} catch ( error ) {

		try {

			self.postMessage( errorResponse( error ) );

		} catch ( postError ) {

			// The worker cannot reply when postMessage rejects every payload.

		}

	}

};
