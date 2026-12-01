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

test( 'convert always returns a downloadable stored output', async () => {

	const [ file ] = registerFiles( [ new File( [ new Uint8Array( [ 1, 2, 3 ] ) ], 'input.png' ) ] );
	const pool = {
		run() {

			return Promise.resolve( { status: 'done', bytes: new Uint8Array( [ 9 ] ) } );

		},
	};
	const store = {
		storeResult() {

			return 'out:download';

		},
	};
	const convert = createConvert( { pool, store } );
	const result = await convert( { id: 'job-1', input: file.path, outputMode: 'folder' } );

	assert.strictEqual( result.status, 'done' );
	assert.strictEqual( result.output, 'out:download' );
	assert.strictEqual( result.revealable, true );

} );
