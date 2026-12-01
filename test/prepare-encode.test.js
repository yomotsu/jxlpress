'use strict';

const test = require( 'node:test' );
const assert = require( 'node:assert' );
const fs = require( 'node:fs/promises' );
const path = require( 'node:path' );
const { prepareEncode } = require( '../src/shared/prepare-encode.mjs' );
const { getLocale, setLocale } = require( '../src/shared/i18n.mjs' );

function makeChunk( type, bytes ) {

	const header = Buffer.alloc( 8 );
	header.write( type, 0, 'ascii' );
	header.writeUInt32LE( bytes.length, 4 );
	return Buffer.concat( [ header, bytes, bytes.length % 2 === 0 ? Buffer.alloc( 0 ) : Buffer.alloc( 1 ) ] );

}

function makeWebp( chunks ) {

	const payload = Buffer.concat( [ Buffer.from( 'WEBP', 'ascii' ), ...chunks ] );
	const header = Buffer.alloc( 8 );
	header.write( 'RIFF', 0, 'ascii' );
	header.writeUInt32LE( payload.length, 4 );
	return Buffer.concat( [ header, payload ] );

}

test( 'jpeg input is passed through with lossless_jpeg', async () => {

	const bytes = new Uint8Array( [ 1, 2, 3 ] );
	const { files, args } = await prepareEncode( { inputName: 'a.JPG', bytes, options: {} } );

	assert.strictEqual( files.get( 'input.JPG' ), bytes );
	assert.ok( args.includes( '--lossless_jpeg=1' ) );
	assert.ok( ! args.some( ( arg ) => arg.startsWith( '--distance=' ) ) );
	assert.strictEqual( args[ 0 ], 'input.JPG' );
	assert.strictEqual( args[ 1 ], 'output.jxl' );

} );

test( 'native input can omit bytes and keeps its extension', async () => {

	const { files, args } = await prepareEncode( { inputName: 'a.JPG', bytes: null, options: {} } );

	assert.strictEqual( files.size, 0 );
	assert.strictEqual( args[ 0 ], 'input.JPG' );
	assert.ok( args.includes( '--lossless_jpeg=1' ) );

} );

test( 'webp with pngBytes writes input.png and exif.bin', async () => {

	const webp = makeWebp( [
		makeChunk( 'VP8 ', Buffer.from( [ 1, 2, 3 ] ) ),
		makeChunk( 'EXIF', Buffer.concat( [ Buffer.from( 'Exif\0\0', 'ascii' ), Buffer.from( [ 0x49, 0x49, 0x2a, 0, 8 ] ) ] ) ),
	] );
	const pngBytes = new Uint8Array( [ 4, 5, 6 ] );
	const { files, args } = await prepareEncode( { inputName: 'a.webp', bytes: webp, pngBytes, options: {} } );

	assert.strictEqual( files.get( 'input.png' ), pngBytes );
	assert.deepStrictEqual( Buffer.from( files.get( 'exif.bin' ) ), Buffer.from( [ 0x49, 0x49, 0x2a, 0, 8 ] ) );
	assert.ok( args.includes( '-x' ) );
	assert.ok( args.includes( 'exif=exif.bin' ) );

} );

test( 'webp exif is omitted when stripExif', async () => {

	const webp = makeWebp( [ makeChunk( 'EXIF', Buffer.from( [ 1, 2, 3 ] ) ) ] );
	const { args } = await prepareEncode( { inputName: 'a.webp', bytes: webp, pngBytes: new Uint8Array( [ 4 ] ), options: { stripExif: true } } );

	assert.ok( ! args.some( ( arg ) => arg.includes( 'exif=exif.bin' ) ) );

} );

test( 'heic fixture yields pam, icc and orientation-reset exif', async () => {

	const bytes = await fs.readFile( path.join( __dirname, 'fixtures', 'p3-exif.heic' ) );
	const { files, args } = await prepareEncode( { inputName: 'sample.heic', bytes, options: {} } );

	assert.ok( files.has( 'input.pam' ) );
	assert.ok( files.has( 'icc.bin' ) );
	assert.ok( files.has( 'exif.bin' ) );
	assert.ok( args.includes( 'icc_pathname=icc.bin' ) );

} );

test( 'heic decode failure message', async () => {

	const originalLocale = getLocale();
	setLocale( 'ja' );

	try {

		await assert.rejects(
			prepareEncode( { inputName: 'x.heic', bytes: new Uint8Array( [ 1, 2, 3 ] ), options: {} } ),
			( error ) => error.message.startsWith( 'HEIC のデコードに失敗しました: ' ),
		);

	} finally {

		setLocale( originalLocale );

	}

} );

test( 'heic decode failure message is translated', async () => {

	const originalLocale = getLocale();
	setLocale( 'en' );

	try {

		await assert.rejects(
			prepareEncode( { inputName: 'x.heic', bytes: new Uint8Array( [ 1, 2, 3 ] ), options: {} } ),
			( error ) => error.message.startsWith( 'Failed to decode HEIC: ' ),
		);

	} finally {

		setLocale( originalLocale );

	}

} );
