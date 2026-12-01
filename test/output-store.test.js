'use strict';

const test = require( 'node:test' );
const assert = require( 'node:assert' );
const { registerFiles } = require( '../src/web/file-registry.mjs' );
const { storeResult, zipEntries, discard } = require( '../src/web/output-store.mjs' );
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
