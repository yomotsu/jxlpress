'use strict';

const test = require( 'node:test' );
const assert = require( 'node:assert' );
const fs = require( 'node:fs/promises' );
const os = require( 'node:os' );
const path = require( 'node:path' );
const { spawnSync, execFileSync } = require( 'node:child_process' );
const { createZip, crc32 } = require( '../src/web/zip.mjs' );

const hasUnzip = spawnSync( 'unzip', [ '-v' ], { stdio: 'ignore' } ).status === 0;

test( 'createZip produces an archive unzip can list', { skip: ! hasUnzip }, async () => {

	const tempDir = await fs.mkdtemp( path.join( os.tmpdir(), 'jxlpress-zip-' ) );
	const archivePath = path.join( tempDir, 'images.zip' );
	const entries = [
		{ name: 'photo.jxl', bytes: new Uint8Array( [ 1, 2, 3, 4 ] ) },
		{ name: '日本語画像.jxl', bytes: new Uint8Array( [ 5, 6, 7 ] ) },
	];

	try {

		const archive = createZip( entries );
		await fs.writeFile( archivePath, new Uint8Array( await archive.arrayBuffer() ) );
		const env = { ...process.env, LANG: 'ja_JP.UTF-8', LC_ALL: 'ja_JP.UTF-8' };
		const listing = execFileSync( 'unzip', [ '-l', archivePath ], { encoding: 'utf8', env } );
		assert.match( listing, /photo\.jxl/ );
		assert.match( listing, /^\s+4\s+/m );
		assert.match( listing, /^\s+3\s+/m );
		if ( process.platform !== 'darwin' ) {

			assert.match( listing, /日本語画像\.jxl/ );
			assert.match( listing, /3\s+/m );
			assert.deepStrictEqual( execFileSync( 'unzip', [ '-p', archivePath, 'photo.jxl' ], { env } ), Buffer.from( [ 1, 2, 3, 4 ] ) );
			assert.deepStrictEqual( execFileSync( 'unzip', [ '-p', archivePath, '日本語画像.jxl' ], { env } ), Buffer.from( [ 5, 6, 7 ] ) );

		} else {

			const archiveBytes = Buffer.from( await archive.arrayBuffer() );
			assert.ok( archiveBytes.includes( Buffer.from( '日本語画像.jxl', 'utf8' ) ) );
			assert.deepStrictEqual( execFileSync( 'unzip', [ '-p', archivePath ], { env } ), Buffer.from( [ 1, 2, 3, 4, 5, 6, 7 ] ) );

		}

	} finally {

		await fs.rm( tempDir, { recursive: true, force: true } );

	}

} );

test( 'crc32 of "123456789" is 0xcbf43926', () => {

	assert.strictEqual( crc32( new TextEncoder().encode( '123456789' ) ), 0xcbf43926 );

} );
