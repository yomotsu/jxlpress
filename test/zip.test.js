'use strict';

const test = require( 'node:test' );
const assert = require( 'node:assert' );
const fs = require( 'node:fs/promises' );
const os = require( 'node:os' );
const path = require( 'node:path' );
const { spawnSync, execFileSync } = require( 'node:child_process' );
const { createZip, crc32 } = require( '../src/web/zip.mjs' );

// Python's zipfile reads UTF-8 names regardless of the system locale; unzip does not
// (Ubuntu runners print them as #U escapes, and macOS unzip cannot match them).
const hasPython = spawnSync( 'python3', [ '--version' ], { stdio: 'ignore' } ).status === 0;
const LIST_ZIP = 'import json, sys, zipfile\nz = zipfile.ZipFile( sys.argv[ 1 ] )\nprint( json.dumps( { "bad": z.testzip(), "entries": [ [ i.filename, i.compress_type, list( z.read( i.filename ) ) ] for i in z.infolist() ] } ) )';

test( 'createZip produces an archive zipfile can read', { skip: ! hasPython }, async () => {

	const tempDir = await fs.mkdtemp( path.join( os.tmpdir(), 'jxlpress-zip-' ) );
	const archivePath = path.join( tempDir, 'images.zip' );
	const entries = [
		{ name: 'photo.jxl', bytes: new Uint8Array( [ 1, 2, 3, 4 ] ) },
		{ name: '日本語画像.jxl', bytes: new Uint8Array( [ 5, 6, 7 ] ) },
	];

	try {

		const archive = createZip( entries );
		await fs.writeFile( archivePath, new Uint8Array( await archive.arrayBuffer() ) );
		const listing = JSON.parse( execFileSync( 'python3', [ '-I', '-c', LIST_ZIP, archivePath ], { encoding: 'utf8' } ) );
		assert.strictEqual( listing.bad, null );
		// compress_type 0 is STORE.
		assert.deepStrictEqual( listing.entries, [
			[ 'photo.jxl', 0, [ 1, 2, 3, 4 ] ],
			[ '日本語画像.jxl', 0, [ 5, 6, 7 ] ],
		] );

	} finally {

		await fs.rm( tempDir, { recursive: true, force: true } );

	}

} );

test( 'crc32 of "123456789" is 0xcbf43926', () => {

	assert.strictEqual( crc32( new TextEncoder().encode( '123456789' ) ), 0xcbf43926 );

} );
