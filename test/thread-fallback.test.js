'use strict';

const test = require( 'node:test' );
const assert = require( 'node:assert' );
const { createEngine } = require( '../src/web/engine.mjs' );
const { runWithThreadFallback } = require( '../src/web/thread-fallback.mjs' );

const request = { type: 'convert', baseUrl: '/', threads: 4 };

function createFilesystem() {

	return {
		mkdir() {},
		chdir() {},
		writeFile() {},
		analyzePath() {

			return { exists: false };

		},
	};

}

function createSuccessfulEngine() {

	return createEngine( {
		cjxl: {
			factory: async () => ( {
				FS: createFilesystem(),
				callMain: () => 0,
			} ),
		},
	} );

}

async function runTool( message, engine ) {

	try {

		await engine.runTool( 'cjxl', [], new Map(), [], { threads: message.threads } );
		return { status: 'done', threads: message.threads };

	} catch ( error ) {

		return {
			status: 'error',
			message: error.message,
			beforeRun: error.beforeRun,
			workerFatal: error.workerFatal,
		};

	}

}

test( 'threaded engine creation failure falls back with threadsUnavailable', async () => {

	const singleEngine = createSuccessfulEngine();
	const result = await runWithThreadFallback( request, true, async ( baseUrl, threaded ) => {

		assert.strictEqual( baseUrl, '/' );
		if ( threaded ) throw new Error( 'threaded module import failed' );
		return singleEngine;

	}, runTool );

	assert.deepStrictEqual( result, { status: 'done', threads: 0, threadsUnavailable: true } );

} );

test( 'threaded factory timeout falls back with threadsUnavailable', async () => {

	const threadedEngine = createEngine( {
		cjxl: {
			factory: () => new Promise( () => {} ),
			factoryOptions: { pthreadWorkerUrl: 'blob:thread-worker' },
			factoryTimeoutMs: 10,
		},
	} );
	const singleEngine = createSuccessfulEngine();
	const result = await runWithThreadFallback( request, true, async ( baseUrl, threaded ) => threaded ? threadedEngine : singleEngine, runTool );

	assert.deepStrictEqual( result, { status: 'done', threads: 0, threadsUnavailable: true } );

} );

test( 'callMain failure does not fall back to a single-thread engine', async () => {

	const threadedEngine = createEngine( {
		cjxl: {
			factory: async () => ( {
				FS: createFilesystem(),
				callMain() {

					throw new Error( 'threaded callMain failed' );

				},
			} ),
		},
	} );
	let singleEngineRequests = 0;
	const result = await runWithThreadFallback( request, true, async ( baseUrl, threaded ) => {

		if ( ! threaded ) singleEngineRequests ++;
		return threaded ? threadedEngine : createSuccessfulEngine();

	}, runTool );

	assert.strictEqual( result.status, 'error' );
	assert.strictEqual( result.beforeRun, undefined );
	assert.strictEqual( singleEngineRequests, 0 );
	assert.strictEqual( result.threadsUnavailable, undefined );

} );
