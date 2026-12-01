'use strict';

const test = require( 'node:test' );
const assert = require( 'node:assert' );
const fs = require( 'node:fs' );
const path = require( 'node:path' );
const { pathToFileURL } = require( 'node:url' );
const { prepareEncode } = require( '../src/shared/prepare-encode.mjs' );
const { getLocale, setLocale } = require( '../src/shared/i18n.mjs' );
const { handleMessage } = require( '../src/web/engine-jobs.mjs' );
const { createEngine } = require( '../src/web/engine.mjs' );

const wasmDirectory = path.join( __dirname, '..', 'vendor', 'cjxl', 'wasm' );
const wasmMissing = ! fs.existsSync( path.join( wasmDirectory, 'cjxl.mjs' ) );
const wasmSkip = wasmMissing ? 'vendor/cjxl/wasm/cjxl.mjs is not available' : false;
const fixturePath = path.join( __dirname, 'fixtures', 'p3-exif.heic' );
let enginePromise = null;

async function getEngine() {

	if ( enginePromise ) return enginePromise;

	enginePromise = ( async () => {

		const [ cjxlModule, djxlModule ] = await Promise.all( [
			import( pathToFileURL( path.join( wasmDirectory, 'cjxl.mjs' ) ).href ),
			import( pathToFileURL( path.join( wasmDirectory, 'djxl.mjs' ) ).href ),
		] );
		const makeTool = ( name, module ) => ( {
			factory: module.default,
			loadModule: () => WebAssembly.compile( fs.readFileSync( path.join( wasmDirectory, `${ name }.wasm` ) ) ),
		} );

		return createEngine( {
			cjxl: makeTool( 'cjxl', cjxlModule ),
			djxl: makeTool( 'djxl', djxlModule ),
		} );

	} )();

	return enginePromise;

}

test( 'WASM cjxl encodes the HEIC fixture', { skip: wasmSkip }, async () => {

	const engine = await getEngine();
	const bytes = fs.readFileSync( fixturePath );
	const { files, args } = await prepareEncode( { inputName: 'p3-exif.heic', bytes, options: {} } );
	const result = await engine.runTool( 'cjxl', args, files, [ 'output.jxl' ] );

	assert.strictEqual( result.code, 0 );
	assert.ok( result.files.has( 'output.jxl' ) );

} );

test( 'WASM cjxl reports a corrupt PNG as a nonzero result', { skip: wasmSkip }, async () => {

	const engine = await getEngine();
	const result = await engine.runTool( 'cjxl', [ 'input.png', 'output.jxl' ], new Map( [ [ 'input.png', new Uint8Array( [ 1, 2, 3 ] ) ] ] ), [ 'output.jxl' ] );

	assert.notStrictEqual( result.code, 0 );
	assert.match( result.output, /Getting pixel data failed/ );

} );

test( 'preview message encodes and decodes to PNG bytes', { skip: wasmSkip }, async () => {

	const engine = await getEngine();
	const bytes = fs.readFileSync( fixturePath );
	const response = await handleMessage( { type: 'preview', inputName: 'p3-exif.heic', bytes, pngBytes: null, options: {} }, engine );

	assert.strictEqual( response.status, 'done' );
	assert.deepStrictEqual( Array.from( response.pngBytes.subarray( 0, 8 ) ), [ 137, 80, 78, 71, 13, 10, 26, 10 ] );

} );

test( 'instantiate memory failure returns an error response', async () => {

	const originalLocale = getLocale();
	setLocale( 'en' );
	const originalInstantiate = WebAssembly.instantiate;
	WebAssembly.instantiate = () => Promise.reject( new RangeError( 'Array buffer allocation failed' ) );
	const engine = createEngine( {
		cjxl: {
			factory: ( { instantiateWasm } ) => new Promise( ( resolve ) => {

				instantiateWasm( {}, () => resolve( {} ) );

			} ),
			loadModule: async () => ( {} ),
		},
	} );

	try {

		const response = await Promise.race( [
			handleMessage( { type: 'convert', locale: 'en', inputName: 'input.png', bytes: new Uint8Array( [ 1 ] ), options: {} }, engine ),
			new Promise( ( resolve ) => setTimeout( () => resolve( { status: 'timeout' } ), 100 ) ),
		] );

		assert.strictEqual( response.status, 'error' );
		assert.strictEqual( response.message, 'Not enough memory to convert this image. Try the desktop app for large images.' );
		assert.strictEqual( response.beforeRun, true );

	} finally {

		WebAssembly.instantiate = originalInstantiate;
		setLocale( originalLocale );

	}

} );

test( 'failed loadModule can be retried by the next runTool', async () => {

	let loadAttempts = 0;
	const filesystem = {
		mkdir() {},
		chdir() {},
		writeFile() {},
		analyzePath() {

			return { exists: false };

		},
	};
	const engine = createEngine( {
		cjxl: {
			factory: async () => ( { FS: filesystem, callMain: () => 0 } ),
			loadModule: async () => {

				loadAttempts ++;
				if ( loadAttempts === 1 ) throw new Error( 'temporary load failure' );
				return {};

			},
		},
	} );

	await assert.rejects( engine.runTool( 'cjxl', [], new Map(), [] ), /temporary load failure/ );
	const result = await engine.runTool( 'cjxl', [], new Map(), [] );

	assert.strictEqual( result.code, 0 );
	assert.strictEqual( loadAttempts, 2 );

} );

test( 'runTool passes threads to --num_threads', async () => {
	let actualArgs;
	const filesystem = {
		mkdir() {},
		chdir() {},
		writeFile() {},
		analyzePath() {
			return { exists: false };
		},
	};
	const engine = createEngine( {
		cjxl: {
			factory: async () => ( {
				FS: filesystem,
				callMain( args ) {
					actualArgs = args;
					return 0;
				},
			} ),
			loadModule: async () => ( {} ),
		},
	} );

	await engine.runTool( 'cjxl', [ 'input.png', 'output.jxl', '--num_threads', '8' ], new Map(), [], { threads: 4 } );

	assert.deepStrictEqual( actualArgs, [ 'input.png', 'output.jxl', '--num_threads=4' ] );

} );

test( 'runTool instantiates and receives the provided WebAssembly.Module', async () => {

	const compiledModule = await WebAssembly.compile( new Uint8Array( [ 0, 97, 115, 109, 1, 0, 0, 0 ] ) );
	let receivedModule;
	let receivedInstance;
	const filesystem = {
		mkdir() {},
		chdir() {},
		writeFile() {},
		analyzePath() {

			return { exists: false };

		},
	};
	const engine = createEngine( {
		cjxl: {
			factory: ( { instantiateWasm } ) => new Promise( ( resolve ) => {

				instantiateWasm( {}, ( instance, module ) => {

					receivedInstance = instance;
					receivedModule = module;
					resolve( { FS: filesystem, callMain: () => 0 } );

				} );

			} ),
			loadModule: () => compiledModule,
		},
	} );

	const result = await engine.runTool( 'cjxl', [], new Map(), [] );

	assert.strictEqual( result.code, 0 );
	assert.ok( receivedInstance instanceof WebAssembly.Instance );
	assert.strictEqual( receivedModule, compiledModule );

} );

test( 'factory abort rejects a pending runTool', async () => {

	const engine = createEngine( {
		cjxl: {
			factory: ( { onAbort } ) => {

				onAbort( 'pthread worker failed' );
				return new Promise( () => {} );

			},
		},
	} );
	const result = await Promise.race( [
		engine.runTool( 'cjxl', [], new Map(), [] ).then( () => null, ( error ) => error ),
		new Promise( ( resolve ) => setTimeout( () => resolve( null ), 100 ) ),
	] );

	assert.ok( result instanceof Error );
	assert.match( result.message, /pthread worker failed/ );
	assert.strictEqual( result.workerFatal, true );
	assert.strictEqual( result.beforeRun, true );

} );

test( 'factory timeout rejects a pending threaded runTool as fatal', async () => {

	const engine = createEngine( {
		cjxl: {
			factory: () => new Promise( () => {} ),
			factoryTimeoutMs: 10,
		},
	} );

	await assert.rejects( engine.runTool( 'cjxl', [], new Map(), [] ), ( error ) => {

		assert.strictEqual( error.message, 'The engine stopped.' );
		assert.strictEqual( error.workerFatal, true );
		assert.strictEqual( error.beforeRun, true );
		return true;

	} );

} );

test( 'runTool marks callMain exceptions as fatal', async () => {

	const fatalError = new Error( 'Aborted(OOM)' );
	const filesystem = {
		mkdir() {},
		chdir() {},
		writeFile() {},
		analyzePath() {

			return { exists: false };

		},
	};
	const engine = createEngine( {
		cjxl: {
			factory: async () => ( {
				FS: filesystem,
				callMain() {

					throw fatalError;

				},
			} ),
		},
	} );

	await assert.rejects( engine.runTool( 'cjxl', [], new Map(), [] ), ( error ) => {

		assert.strictEqual( error, fatalError );
		assert.strictEqual( error.workerFatal, true );
		assert.strictEqual( error.beforeRun, undefined );
		return true;

	} );

} );
