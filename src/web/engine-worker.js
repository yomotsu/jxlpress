import createCjxl from '../../vendor/cjxl/wasm/cjxl.mjs';
import createDjxl from '../../vendor/cjxl/wasm/djxl.mjs';
import { createEngine } from './engine.mjs';
import { handleMessage } from './engine-jobs.mjs';
import { setLocale, t } from '../shared/i18n.mjs';
import { usesThreadedEngine } from './thread-plan.mjs';
import { runWithThreadFallback } from './thread-fallback.mjs';
import { engineNamesForRequest } from './engine-resources.mjs';

let activeEngineResources = { single: {}, threaded: {}, threadedGlue: {} };
let activeEngineRequest = null;
let resourceRequestSerial = 0;
const pendingResourceRequests = new Map();
const threadedGlueBlobUrls = new Map();

function moduleFor( name, threaded ) {

	const module = activeEngineResources[ threaded ? 'threaded' : 'single' ]?.[ name ];
	if ( ! module ) throw new Error( t( 'error.engineStopped' ) );
	return module;

}

function createSingleThreadEngine() {

	return createEngine( {
		cjxl: {
			factory: createCjxl,
			loadModule: () => moduleFor( 'cjxl', false ),
		},
		djxl: {
			factory: createDjxl,
			loadModule: () => moduleFor( 'djxl', false ),
		},
	} );

}

async function ensureSingleThreadResources() {

	const names = engineNamesForRequest( activeEngineRequest || {} );
	const missing = names.filter( ( name ) => ! activeEngineResources.single?.[ name ] );
	if ( missing.length === 0 ) return;

	const requestId = ++ resourceRequestSerial;
	const resources = await new Promise( ( resolve, reject ) => {

		pendingResourceRequests.set( requestId, { resolve, reject } );
		self.postMessage( { type: 'engine-resources-needed', requestId, message: activeEngineRequest } );

	} );
	activeEngineResources = {
		...activeEngineResources,
		single: { ...activeEngineResources.single, ...resources.single },
	};

}

function threadedGlueBlobUrl( name ) {

	if ( ! threadedGlueBlobUrls.has( name ) ) {
		const source = activeEngineResources.threadedGlue?.[ name ];
		if ( typeof source !== 'string' ) throw new Error( t( 'error.engineStopped' ) );
		threadedGlueBlobUrls.set( name, URL.createObjectURL( new Blob( [ source ], { type: 'text/javascript' } ) ) );
	}
	return threadedGlueBlobUrls.get( name );

}

function createThreadedFactory( name ) {

	return async ( options ) => {

		const scriptUrl = threadedGlueBlobUrl( name );
		const { default: factory } = await import( /* @vite-ignore */ scriptUrl );
		return factory( { ...options, pthreadWorkerUrl: scriptUrl } );

	};

}

function createThreadedEngine() {

	return createEngine( {
		cjxl: {
			factory: createThreadedFactory( 'cjxl' ),
			loadModule: () => moduleFor( 'cjxl', true ),
			factoryTimeoutMs: 30_000,
		},
		djxl: {
			factory: createThreadedFactory( 'djxl' ),
			loadModule: () => moduleFor( 'djxl', true ),
			factoryTimeoutMs: 30_000,
		},
	} );

}

let singleThreadEnginePromise = null;
let threadedEnginePromise = null;

function getEngine( baseUrl, threaded ) {

	if ( threaded ) {

		if ( ! threadedEnginePromise ) {

			threadedEnginePromise = Promise.resolve().then( createThreadedEngine ).catch( () => {

				threadedEnginePromise = null;
				throw new Error( t( 'error.engineStopped' ) );

			} );

		}

		return threadedEnginePromise;

	}

	if ( ! singleThreadEnginePromise ) {

		singleThreadEnginePromise = ensureSingleThreadResources().then( createSingleThreadEngine ).catch( ( error ) => {

			singleThreadEnginePromise = null;
			throw error;

		} );
		return singleThreadEnginePromise;

	}

	return ensureSingleThreadResources().then( () => singleThreadEnginePromise );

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
	if ( incomingMessage?.type === 'engine-resources-loaded' || incomingMessage?.type === 'engine-resources-error' ) {

		const pending = pendingResourceRequests.get( incomingMessage.requestId );
		if ( ! pending ) return;
		pendingResourceRequests.delete( incomingMessage.requestId );
		if ( incomingMessage.type === 'engine-resources-error' ) pending.reject( new Error( incomingMessage.message || t( 'error.engineStopped' ) ) );
		else pending.resolve( incomingMessage.resources || { single: {} } );
		return;

	}

	activeEngineRequest = { type: incomingMessage?.type, inputName: incomingMessage?.inputName };
	activeEngineResources = incomingMessage?.engineResources || { single: {}, threaded: {}, threadedGlue: {} };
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
