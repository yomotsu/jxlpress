'use strict';

const test = require( 'node:test' );
const assert = require( 'node:assert' );
const { createEngineResourceLoader, engineNamesForRequest, loadEngineResourcesWithFallback } = require( '../src/web/engine-resources.mjs' );

const urls = {
	singleThreadWasm: { cjxl: '/cjxl.wasm', djxl: '/djxl.wasm' },
	threadedWasm: { cjxl: '/wasm-mt/cjxl.wasm?v=1', djxl: '/wasm-mt/djxl.wasm?v=1' },
	threadedGlue: { cjxl: '/wasm-mt/cjxl.js?v=1', djxl: '/wasm-mt/djxl.js?v=1' },
};

test( 'engineNamesForRequest selects only the engines needed by each job', () => {

	assert.deepStrictEqual( engineNamesForRequest( { type: 'convert' } ), [ 'cjxl' ] );
	assert.deepStrictEqual( engineNamesForRequest( { type: 'preview' } ), [ 'cjxl', 'djxl' ] );
	assert.deepStrictEqual( engineNamesForRequest( { type: 'thumbnail', inputName: 'image.jxl' } ), [ 'djxl' ] );
	assert.deepStrictEqual( engineNamesForRequest( { type: 'thumbnail', inputName: 'image.heic' } ), [] );

} );

test( 'engine resource loader caches requested modules and threaded glue', async () => {

	const fetchCalls = [];
	const compileCalls = [];
	const loader = createEngineResourceLoader( {
		...urls,
		fetchResource( url ) {

			fetchCalls.push( url );
			return Promise.resolve( {
				ok: true,
				text: async () => `source:${ url }`,
				url,
			} );

		},
		compileStreaming( response ) {

			return Promise.resolve( response ).then( ( value ) => {
				compileCalls.push( value.url );
				return { compiledFrom: value.url };
			} );

		},
	} );
	const request = { type: 'convert', inputName: 'image.png' };
	const first = await loader( request, true );
	const second = await loader( request, true );

	assert.deepStrictEqual( Object.keys( first.single ), [ 'cjxl' ] );
	assert.deepStrictEqual( Object.keys( first.threaded ), [ 'cjxl' ] );
	assert.deepStrictEqual( Object.keys( first.threadedGlue ), [ 'cjxl' ] );
	assert.strictEqual( first.single.cjxl.compiledFrom, '/cjxl.wasm' );
	assert.strictEqual( first.threaded.cjxl.compiledFrom, '/wasm-mt/cjxl.wasm?v=1' );
	assert.strictEqual( first.threadedGlue.cjxl, 'source:/wasm-mt/cjxl.js?v=1' );
	assert.strictEqual( second.single.cjxl, first.single.cjxl );
	assert.strictEqual( second.threaded.cjxl, first.threaded.cjxl );
	assert.strictEqual( second.threadedGlue.cjxl, first.threadedGlue.cjxl );
	assert.deepStrictEqual( compileCalls.sort(), [ '/cjxl.wasm', '/wasm-mt/cjxl.wasm?v=1' ] );
	assert.deepStrictEqual( fetchCalls.sort(), [ '/cjxl.wasm', '/wasm-mt/cjxl.js?v=1', '/wasm-mt/cjxl.wasm?v=1' ] );

} );

test( 'single-thread jobs do not fetch threaded resources or unused engines', async () => {

	const fetchCalls = [];
	const loader = createEngineResourceLoader( {
		...urls,
		fetchResource( url ) {

			fetchCalls.push( url );
			return Promise.resolve( { ok: true, text: async () => '', url } );

		},
		compileStreaming: async ( response ) => ( await response ).url,
	} );
	const resources = await loader( { type: 'thumbnail', inputName: 'image.jxl' }, false );

	assert.deepStrictEqual( Object.keys( resources.single ), [ 'djxl' ] );
	assert.deepStrictEqual( resources.threaded, {} );
	assert.deepStrictEqual( resources.threadedGlue, {} );
	assert.deepStrictEqual( fetchCalls, [ '/djxl.wasm' ] );

} );

test( 'threaded resource failure falls back to single-thread resources', async () => {

	const calls = [];
	let fallbackCalls = 0;
	const request = { type: 'convert', inputName: 'image.png' };
	const result = await loadEngineResourcesWithFallback( async ( message, threaded ) => {

		calls.push( { message, threaded } );
		if ( threaded ) throw new Error( 'threaded resource unavailable' );
		return { selected: 'single' };

	}, request, true, () => fallbackCalls ++ );

	assert.deepStrictEqual( calls, [ { message: request, threaded: true }, { message: request, threaded: false } ] );
	assert.strictEqual( fallbackCalls, 1 );
	assert.deepStrictEqual( result, { resources: { selected: 'single' }, threaded: false, threadsUnavailable: true } );

} );

test( 'single-thread resource failure keeps its error', async () => {

	const failure = new Error( 'single resource unavailable' );
	let fallbackCalls = 0;
	await assert.rejects(
		loadEngineResourcesWithFallback( async () => { throw failure; }, { type: 'convert' }, false, () => fallbackCalls ++ ),
		failure
	);
	assert.strictEqual( fallbackCalls, 0 );

} );
