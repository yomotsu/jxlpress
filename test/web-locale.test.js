'use strict';

const test = require( 'node:test' );
const assert = require( 'node:assert' );
const { webLocale } = require( '../src/web/locale.mjs' );

test( 'query language overrides browser languages when supported', () => {

	assert.strictEqual( webLocale( '?lang=en', [ 'ja-JP' ] ), 'en' );
	assert.strictEqual( webLocale( '?lang=EN', [ 'ja' ] ), 'en' );
	assert.strictEqual( webLocale( '?lang=fr', [ 'ja-JP' ] ), 'ja' );
	assert.strictEqual( webLocale( '?lang=', [ 'en-US' ] ), 'en' );
	assert.strictEqual( webLocale( '', [ 'ja' ] ), 'ja' );
	assert.strictEqual( webLocale( '', [] ), 'en' );

} );
