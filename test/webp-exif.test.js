'use strict';

const test = require( 'node:test' );
const assert = require( 'node:assert' );
const { extractWebpExif } = require( '../src/shared/webp-exif.mjs' );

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

test( 'extracts EXIF chunk and strips Exif\0\0 prefix', () => {

	const tiff = Buffer.from( [ 0x49, 0x49, 0x2a, 0, 8 ] );
	const bytes = makeWebp( [
		makeChunk( 'VP8 ', Buffer.from( [ 1, 2, 3 ] ) ),
		makeChunk( 'EXIF', Buffer.concat( [ Buffer.from( 'Exif\0\0', 'ascii' ), tiff ] ) ),
	] );
	const exif = extractWebpExif( bytes );

	assert.deepStrictEqual( Buffer.from( exif ), tiff );

} );

test( 'returns null for non-WebP', () => {

	assert.strictEqual( extractWebpExif( Buffer.from( 'not a webp file' ) ), null );

} );

test( 'returns null when no EXIF chunk', () => {

	assert.strictEqual( extractWebpExif( makeWebp( [ makeChunk( 'VP8 ', Buffer.from( [ 1, 2, 3 ] ) ) ] ) ), null );

} );
