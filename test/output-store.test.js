'use strict';

const test = require( 'node:test' );
const assert = require( 'node:assert' );
const { registerFiles } = require( '../src/web/file-registry.mjs' );
const { createDirectoryOutput, storeResult, zipEntries, discard } = require( '../src/web/output-store.mjs' );
const { createConvert } = require( '../src/web/convert.mjs' );

test( 'zipEntries renames duplicates', () => {

	const ids = [
		storeResult( 'a/photo.jpg', new Uint8Array( [ 1 ] ) ),
		storeResult( 'b/photo.jpg', new Uint8Array( [ 2 ] ) ),
		storeResult( 'photo.webp', new Uint8Array( [ 3 ] ) ),
	];
	const entries = zipEntries( ids );
	assert.deepStrictEqual( entries.map( ( entry ) => entry.name ), [ 'photo.jxl', 'photo-1.jxl', 'photo-2.jxl' ] );
	discard( ids );

} );

test( 'folder mode without permission refuses', async () => {

	const [ file ] = registerFiles( [ new File( [ new Uint8Array( [ 1, 2, 3 ] ) ], 'input.png' ) ] );
	let workerCalled = false;
	const pool = {
		run() {

			workerCalled = true;
			return Promise.resolve( { status: 'done', bytes: new Uint8Array( [ 9 ] ) } );

		},
	};
	const store = {
		async ensureDirectoryPermission() {

			return false;

		},
	};
	const convert = createConvert( { pool, store } );
	const result = await convert( { id: 'job-1', input: file.path, outputMode: 'folder' } );

	assert.strictEqual( result.status, 'error' );
	assert.strictEqual( result.message, '出力先フォルダを選択してください。' );
	assert.strictEqual( workerCalled, false );

} );

test( 'folder permission errors return the selection message', async () => {

	const [ file ] = registerFiles( [ new File( [ new Uint8Array( [ 1, 2, 3 ] ) ], 'input.png' ) ] );
	let workerCalled = false;
	const pool = {
		run() {

			workerCalled = true;
			return Promise.resolve( { status: 'done', bytes: new Uint8Array( [ 9 ] ) } );

		},
	};
	const store = {
		async ensureDirectoryPermission() {

			throw new DOMException( 'permission expired', 'SecurityError' );

		},
	};
	const convert = createConvert( { pool, store } );
	const result = await convert( { id: 'job-1', input: file.path, outputMode: 'folder' } );

	assert.strictEqual( result.status, 'error' );
	assert.strictEqual( result.message, '出力先フォルダを選択してください。' );
	assert.strictEqual( workerCalled, false );

} );

test( 'concurrent folder jobs share a permission check', async () => {

	const [ file ] = registerFiles( [ new File( [ new Uint8Array( [ 1, 2, 3 ] ) ], 'input.png' ) ] );
	let permissionChecks = 0;
	let resolvePermission;
	const store = {
		ensureDirectoryPermission() {

			permissionChecks ++;
			return new Promise( ( resolve ) => resolvePermission = resolve );

		},
		writeToDirectory() {

			return Promise.resolve( { status: 'done', output: 'output/input.jxl' } );

		},
	};
	const pool = {
		run() {

			return Promise.resolve( { status: 'done', bytes: new Uint8Array( [ 9 ] ) } );

		},
	};
	const convert = createConvert( { pool, store } );
	const first = convert( { id: 'job-1', input: file.path, outputMode: 'folder' } );
	const second = convert( { id: 'job-2', input: file.path, outputMode: 'folder' } );

	assert.strictEqual( permissionChecks, 1 );
	resolvePermission( true );
	const results = await Promise.all( [ first, second ] );
	assert.deepStrictEqual( results.map( ( result ) => result.status ), [ 'done', 'done' ] );

} );

function makeDirectoryHandle( existingNames = [] ) {

	const files = new Map( existingNames.map( ( name ) => [ name, { bytes: null } ] ) );
	const writes = [];
	const aborted = [];
	let failNextWrite = false;
	const handle = {
		name: 'output',
		async getFileHandle( name, options = {} ) {

			if ( ! files.has( name ) && ! options.create ) throw new DOMException( 'missing', 'NotFoundError' );
			if ( ! files.has( name ) ) files.set( name, { bytes: null } );
			return {
				async createWritable() {

					return {
						async write( bytes ) {

							if ( failNextWrite ) {
								failNextWrite = false;
								throw new Error( 'write failed' );
							}
							files.get( name ).bytes = bytes;
							writes.push( name );

						},
						async close() {},
						async abort() {

							aborted.push( name );

						},
					};

				},
			};

		},
	};

	return {
		handle,
		files,
		writes,
		aborted,
		failWrite() {

			failNextWrite = true;

		},
	};

}

test( 'parallel directory writes rename duplicate names', async () => {

	const { handle } = makeDirectoryHandle();
	const output = createDirectoryOutput( { getHandle: () => handle } );
	const results = await Promise.all( [
		output.writeToDirectory( 'a/photo.jpg', new Uint8Array( [ 1 ] ), 'rename' ),
		output.writeToDirectory( 'b/photo.jpg', new Uint8Array( [ 2 ] ), 'rename' ),
	] );

	assert.deepStrictEqual( results.map( ( result ) => result.output ), [ 'output/photo.jxl', 'output/photo-1.jxl' ] );

} );

test( 'directory skip leaves an existing output untouched', async () => {

	const { handle, files } = makeDirectoryHandle( [ 'photo.jxl' ] );
	const output = createDirectoryOutput( { getHandle: () => handle } );
	const result = await output.writeToDirectory( 'photo.jpg', new Uint8Array( [ 2 ] ), 'skip' );

	assert.deepStrictEqual( result, { status: 'skipped' } );
	assert.strictEqual( files.get( 'photo.jxl' ).bytes, null );

} );

test( 'directory overwrite keeps the existing output name', async () => {

	const { handle, files } = makeDirectoryHandle( [ 'photo.jxl' ] );
	const output = createDirectoryOutput( { getHandle: () => handle } );
	const result = await output.writeToDirectory( 'photo.jpg', new Uint8Array( [ 9 ] ), 'overwrite' );

	assert.deepStrictEqual( result, { status: 'done', output: 'output/photo.jxl' } );
	assert.deepStrictEqual( [ ...files.get( 'photo.jxl' ).bytes ], [ 9 ] );

} );

test( 'directory write failure aborts and releases the reserved name', async () => {

	const { handle, aborted, failWrite } = makeDirectoryHandle();
	const output = createDirectoryOutput( { getHandle: () => handle } );
	failWrite();
	await assert.rejects( output.writeToDirectory( 'photo.jpg', new Uint8Array( [ 1 ] ), 'rename' ), /write failed/ );

	assert.deepStrictEqual( aborted, [ 'photo.jxl' ] );
	const result = await output.writeToDirectory( 'photo.jpg', new Uint8Array( [ 2 ] ), 'overwrite' );
	assert.deepStrictEqual( result, { status: 'done', output: 'output/photo.jxl' } );

} );
