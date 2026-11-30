'use strict';

const test = require( 'node:test' );
const assert = require( 'node:assert' );
const { normalizeOutputMode } = require( '../src/renderer/settings-normalize.mjs' );

test( 'normalizeOutputMode keeps a supported mode', () => {

	assert.strictEqual( normalizeOutputMode( 'same', [ 'folder', 'same' ] ), 'same' );

} );

test( 'normalizeOutputMode falls back to first mode', () => {

	assert.strictEqual( normalizeOutputMode( 'folder', [ 'download' ] ), 'download' );
	assert.strictEqual( normalizeOutputMode( undefined, [ 'folder', 'same' ] ), 'folder' );

} );
