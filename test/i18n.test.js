'use strict';

const test = require( 'node:test' );
const assert = require( 'node:assert' );
const { LOCALES, MESSAGES, getLocale, resolveLocale, setLocale, t } = require( '../src/shared/i18n.mjs' );

test( 'defaults to ja', () => {

	assert.strictEqual( getLocale(), 'ja' );

} );

test( 'resolves locale from the first candidate', () => {

	assert.strictEqual( resolveLocale( [ 'ja' ] ), 'ja' );
	assert.strictEqual( resolveLocale( [ 'ja-JP', 'en' ] ), 'ja' );
	assert.strictEqual( resolveLocale( [ 'JA' ] ), 'ja' );
	assert.strictEqual( resolveLocale( [ 'en-US' ] ), 'en' );
	assert.strictEqual( resolveLocale( [ 'fr', 'ja' ] ), 'en' );
	assert.strictEqual( resolveLocale( [] ), 'en' );
	assert.strictEqual( resolveLocale( [ '' ] ), 'en' );

} );

test( 'sets only supported locales', () => {

	setLocale( 'en' );
	assert.strictEqual( getLocale(), 'en' );
	setLocale( 'fr' );
	assert.strictEqual( getLocale(), 'en' );
	setLocale( 'ja' );
	assert.strictEqual( getLocale(), 'ja' );

} );

test( 'translates messages and replaces params', () => {

	setLocale( 'ja' );
	assert.strictEqual( t( 'about.versionValue', { version: '1.2.3' } ), 'バージョン 1.2.3' );
	assert.strictEqual( t( 'convert.count', { count: 2 } ), '変換（2）' );
	setLocale( 'en' );
	assert.strictEqual( t( 'about.versionValue', { version: '1.2.3' } ), 'Version 1.2.3' );
	assert.strictEqual( t( 'convert.count', { count: 42 } ), 'Convert (42)' );
	assert.strictEqual( t( 'convert.count', null ), 'Convert ({count})' );
	setLocale( 'ja' );

} );

test( 'falls back to English and then the key', () => {

	setLocale( 'ja' );
	MESSAGES.en[ 'test.en-only' ] = 'English only';

	try {

		assert.strictEqual( t( 'test.en-only' ), 'English only' );

	} finally {

		delete MESSAGES.en[ 'test.en-only' ];

	}

	assert.strictEqual( t( 'test.missing' ), 'test.missing' );

} );

test( 'locales have the same keys', () => {

	assert.deepStrictEqual( Object.keys( MESSAGES.ja ).sort(), Object.keys( MESSAGES.en ).sort() );
	assert.deepStrictEqual( LOCALES, [ 'ja', 'en' ] );

} );

test( 'placeholders match across locales', () => {

	for ( const key of Object.keys( MESSAGES.ja ) ) {

		const jaPlaceholders = [ ...new Set( [ ...MESSAGES.ja[ key ].matchAll( /\{(\w+)\}/g ) ].map( ( match ) => match[ 1 ] ) ) ].sort();
		const enPlaceholders = [ ...new Set( [ ...MESSAGES.en[ key ].matchAll( /\{(\w+)\}/g ) ].map( ( match ) => match[ 1 ] ) ) ].sort();
		assert.deepStrictEqual( jaPlaceholders, enPlaceholders, `placeholder mismatch for ${ key }` );

	}

} );
