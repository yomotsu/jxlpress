import createCjxl from '../../vendor/cjxl/wasm/cjxl.mjs';
import cjxlWasmUrl from '../../vendor/cjxl/wasm/cjxl.wasm?url';
import createDjxl from '../../vendor/cjxl/wasm/djxl.mjs';
import djxlWasmUrl from '../../vendor/cjxl/wasm/djxl.wasm?url';
import { createEngine } from './engine.mjs';
import { handleMessage } from './engine-jobs.mjs';
import { setLocale, t } from '../shared/i18n.mjs';
import { usesThreadedEngine } from './thread-plan.mjs';
import { runWithThreadFallback } from './thread-fallback.mjs';

const appVersion = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '';

function versionedUrl( url ) {

	const result = new URL( url );
	if ( appVersion ) result.searchParams.set( 'v', appVersion );
	return result.href;

}

function locateVersionedFile( glueUrl, path, prefix ) {

	const result = new URL( path, prefix || new URL( './', glueUrl ) );
	if ( result.pathname.endsWith( '.wasm' ) && appVersion ) result.searchParams.set( 'v', appVersion );
	return result.href;

}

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

// WebKit may send a nested worker's script request past the page's service worker, so it arrives
// without COEP and is blocked. A blob worker inherits this worker's policy, so the pthread workers
// run the glue from a blob made of its source (fetched as data, which COEP does not block). The
// cache version applies to the fetched glue and its WASM URL; the pthread worker remains a blob URL.
async function pthreadWorkerUrl( scriptUrl ) {

	const response = await fetch( scriptUrl );
	if ( ! response.ok ) throw new Error( `HTTP ${ response.status }` );
	return URL.createObjectURL( new Blob( [ await response.text() ], { type: 'text/javascript' } ) );

}

async function createThreadedEngine( baseUrl ) {

	const cjxlUrl = versionedUrl( new URL( 'wasm-mt/cjxl.js', baseUrl ).href );
	const djxlUrl = versionedUrl( new URL( 'wasm-mt/djxl.js', baseUrl ).href );
	const [ { default: createThreadedCjxl }, { default: createThreadedDjxl }, cjxlWorkerUrl, djxlWorkerUrl ] = await Promise.all( [
		import( /* @vite-ignore */ cjxlUrl ),
		import( /* @vite-ignore */ djxlUrl ),
		pthreadWorkerUrl( cjxlUrl ),
		pthreadWorkerUrl( djxlUrl ),
	] );
	return createEngine( {
		cjxl: {
			factory: createThreadedCjxl,
			factoryOptions: {
				pthreadWorkerUrl: cjxlWorkerUrl,
				locateFile: ( path, prefix ) => locateVersionedFile( cjxlUrl, path, prefix ),
			},
		},
		djxl: {
			factory: createThreadedDjxl,
			factoryOptions: {
				pthreadWorkerUrl: djxlWorkerUrl,
				locateFile: ( path, prefix ) => locateVersionedFile( djxlUrl, path, prefix ),
			},
		},
	} );

}

let singleThreadEnginePromise = null;
let threadedEnginePromise = null;

function getEngine( baseUrl, threaded ) {

	if ( threaded ) {

		if ( ! threadedEnginePromise ) {

			threadedEnginePromise = createThreadedEngine( baseUrl ).catch( () => {

				threadedEnginePromise = null;
				throw new Error( t( 'error.engineStopped' ) );

			} );

		}

		return threadedEnginePromise;

	}

	if ( ! singleThreadEnginePromise ) {

		singleThreadEnginePromise = Promise.resolve( createSingleThreadEngine() );

	}

	return singleThreadEnginePromise;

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
		let closeWorkerAfterResponse = false;
		const threadedRequest = usesThreadedEngine( incomingMessage?.threads, self.crossOriginIsolated === true );
		try {

			const threads = threadedRequest ? incomingMessage?.threads ?? 0 : 0;
			const message = { ...incomingMessage, threads };
			response = await runWithThreadFallback( message, threadedRequest, getEngine, handleMessage );
			closeWorkerAfterResponse = threadedRequest && response.workerFatal === true;
			if ( response.workerFatal ) {

				response = { ...response };
				delete response.workerFatal;

			}

		} catch ( error ) {

			response = errorResponse( error );
			if ( error && error.threadsUnavailable ) response.threadsUnavailable = true;
			closeWorkerAfterResponse = threadedRequest && error && error.workerFatal === true;

		}
		if ( closeWorkerAfterResponse ) response = { ...response, closeWorker: true };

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
		if ( closeWorkerAfterResponse ) self.close();

	} catch ( error ) {

		try {

			self.postMessage( errorResponse( error ) );

		} catch ( postError ) {

			// The worker cannot reply when postMessage rejects every payload.

		}

	}

};
