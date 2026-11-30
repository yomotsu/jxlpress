'use strict';

const test = require( 'node:test' );
const assert = require( 'node:assert' );
const { jxlBaseName, resolveOutputName } = require( '../src/shared/output-names.mjs' );

test( 'uses base name when free', () => {

	assert.strictEqual( resolveOutputName( 'photo.jpg', { exists: () => false, reserved: new Set(), conflict: 'rename' } ), 'photo.jxl' );

} );

test( 'renames when exists', () => {

	assert.strictEqual( resolveOutputName( 'photo.jpg', { exists: ( name ) => name === 'photo.jxl', reserved: new Set(), conflict: 'rename' } ), 'photo-1.jxl' );

} );

test( 'renames past reserved names', () => {

	const reserved = new Set( [ 'photo.jxl', 'photo-1.jxl' ] );
	assert.strictEqual( resolveOutputName( 'photo.jpg', { exists: () => false, reserved, conflict: 'rename' } ), 'photo-2.jxl' );

} );

test( 'overwrite keeps base name unless reserved', () => {

	assert.strictEqual( resolveOutputName( 'photo.jpg', { exists: () => true, reserved: new Set(), conflict: 'overwrite' } ), 'photo.jxl' );
	assert.strictEqual( resolveOutputName( 'photo.jpg', { exists: ( name ) => name === 'photo.jxl', reserved: new Set( [ 'photo.jxl' ] ), conflict: 'overwrite' } ), 'photo-1.jxl' );

} );

test( 'skip returns null when exists', () => {

	assert.strictEqual( resolveOutputName( 'photo.jpg', { exists: () => true, reserved: new Set(), conflict: 'skip' } ), null );

} );

test( 'different extensions collide', () => {

	const reserved = new Set();
	reserved.add( resolveOutputName( 'photo.jpg', { exists: () => false, reserved, conflict: 'rename' } ) );
	assert.strictEqual( resolveOutputName( 'photo.webp', { exists: () => false, reserved, conflict: 'rename' } ), 'photo-1.jxl' );

} );

test( 'jxlBaseName handles no extension and dotted names', () => {

	assert.strictEqual( jxlBaseName( 'a' ), 'a' );
	assert.strictEqual( jxlBaseName( 'a.b.png' ), 'a.b' );
	assert.strictEqual( jxlBaseName( 'C:\\images\\a.b.png' ), 'a.b' );

} );
