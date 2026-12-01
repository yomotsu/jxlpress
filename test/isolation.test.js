'use strict';

const test = require( 'node:test' );
const assert = require( 'node:assert' );
const { ensureIsolation } = require( '../src/web/isolation.mjs' );

const RELOAD_KEY = 'jxlpress-coi-reloaded';

function createStorage( initialValue = null ) {

	const values = new Map();
	if ( initialValue !== null ) values.set( RELOAD_KEY, initialValue );
	return {
		getItem( key ) {

			return values.get( key ) ?? null;

		},
		setItem( key, value ) {

			values.set( key, value );

		},
		removeItem( key ) {

			values.delete( key );

		},
	};

}

test( 'returns isolated without registering', async () => {

	const storage = createStorage( '1' );
	let registerCalls = 0;
	const result = await ensureIsolation( {
		isolated: true,
		serviceWorker: {
			register() {

				registerCalls ++;

			},
		},
		storage,
		reload() {},
		scriptUrl: '/coi-sw.js',
	} );

	assert.strictEqual( result, 'isolated' );
	assert.strictEqual( registerCalls, 0 );
	assert.strictEqual( storage.getItem( RELOAD_KEY ), null );

} );

test( 'registers, marks and reloads once', async () => {

	const storage = createStorage();
	const calls = [];
	const scriptUrl = new URL( 'https://example.test/jxlpress/coi-sw.js' );
	const serviceWorker = {
		register( actualScriptUrl ) {

			calls.push( [ 'register', actualScriptUrl ] );
			return Promise.resolve( {} );

		},
		ready: Promise.resolve( {} ),
	};
	const result = await ensureIsolation( {
		isolated: false,
		serviceWorker,
		storage,
		reload() {

			calls.push( [ 'reload' ] );

		},
		scriptUrl,
	} );

	assert.strictEqual( result, 'reloading' );
	assert.deepStrictEqual( calls, [ [ 'register', scriptUrl ], [ 'reload' ] ] );
	assert.strictEqual( storage.getItem( RELOAD_KEY ), '1' );

} );

test( 'does not reload twice', async () => {

	const storage = createStorage( '1' );
	let registerCalls = 0;
	let reloadCalls = 0;
	const result = await ensureIsolation( {
		isolated: false,
		serviceWorker: {
			register() {

				registerCalls ++;

			},
		},
		storage,
		reload() {

			reloadCalls ++;

		},
		scriptUrl: '/coi-sw.js',
	} );

	assert.strictEqual( result, 'unavailable' );
	assert.strictEqual( registerCalls, 0 );
	assert.strictEqual( reloadCalls, 0 );
	assert.strictEqual( storage.getItem( RELOAD_KEY ), null );

} );

test( 'falls back when service workers are unavailable', async () => {

	const scriptUrl = '/coi-sw.js';
	for ( const serviceWorker of [ undefined, {
		register() {

			return Promise.reject( new Error( 'registration failed' ) );

		},
		ready: Promise.resolve( {} ),
	} ] ) {

		const storage = createStorage();
		let reloadCalls = 0;
		const result = await ensureIsolation( {
			isolated: false,
			serviceWorker,
			storage,
			reload() {

				reloadCalls ++;

			},
			scriptUrl,
		} );

		assert.strictEqual( result, 'unavailable' );
		assert.strictEqual( reloadCalls, 0 );
		assert.strictEqual( storage.getItem( RELOAD_KEY ), null );

	}

} );

test( 'falls back when the service worker never becomes ready', async () => {

	const storage = createStorage();
	let reloadCalls = 0;
	const result = await Promise.race( [
		ensureIsolation( {
			isolated: false,
			serviceWorker: {
				register() {

					return new Promise( () => {} );

				},
			},
			storage,
			reload() {

				reloadCalls ++;

			},
			scriptUrl: '/coi-sw.js',
			timeoutMs: 10,
		} ),
		new Promise( ( resolve ) => setTimeout( () => resolve( 'timed out' ), 100 ) ),
	] );

	assert.strictEqual( result, 'unavailable' );
	assert.strictEqual( reloadCalls, 0 );
	assert.strictEqual( storage.getItem( RELOAD_KEY ), null );

} );
