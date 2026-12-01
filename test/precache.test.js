'use strict';

const test = require( 'node:test' );
const assert = require( 'node:assert/strict' );

const precacheModule = import( '../src/web/precache.mjs' );

test( 'precacheList excludes the service worker and includes the page first', async () => {

	const { precacheList } = await precacheModule;

	assert.deepEqual( precacheList( [ 'assets/b.wasm', 'coi-sw.js', 'index.html', 'assets/a.js' ] ), [ './', 'assets/a.js', 'assets/b.wasm', 'index.html' ] );

} );

test( 'cacheVersion is stable and changes when file contents change', async () => {

	const { cacheVersion } = await precacheModule;
	const entries = [ { path: 'assets/app.js', bytes: new Uint8Array( [ 1, 2, 3 ] ) } ];

	assert.equal( cacheVersion( entries ), cacheVersion( entries ) );
	assert.notEqual( cacheVersion( entries ), cacheVersion( [ { path: 'assets/app.js', bytes: new Uint8Array( [ 1, 2, 4 ] ) } ] ) );
	assert.notEqual( cacheVersion( entries ), cacheVersion( [ { path: 'assets/other.js', bytes: new Uint8Array( [ 1, 2, 3 ] ) } ] ) );

} );

test( 'serviceWorkerInstallPlan skips precaching on first install and waits on updates', async () => {

	const { serviceWorkerInstallPlan } = await precacheModule;

	assert.deepEqual( serviceWorkerInstallPlan( false ), { cacheBeforeActivation: false, skipWaiting: true } );
	assert.deepEqual( serviceWorkerInstallPlan( true ), { cacheBeforeActivation: true, skipWaiting: false } );

} );

test( 'renderServiceWorker replaces all template values', async () => {

	const { renderServiceWorker, serviceWorkerInstallPlan } = await precacheModule;
	const template = 'const PRECACHE = self.__PRECACHE__;\nconst VERSION = self.__VERSION__;\nconst INSTALL_PLAN = self.__INSTALL_PLAN__;';
	const installPlan = `(${ serviceWorkerInstallPlan.toString() })`;

	assert.equal(
		renderServiceWorker( template, { files: [ './', 'assets/app.js' ], version: 'abc123' } ),
		`const PRECACHE = ["./","assets/app.js"];\nconst VERSION = "abc123";\nconst INSTALL_PLAN = ${ installPlan };`
	);

} );

test( 'renderServiceWorker throws when a template value is missing', async () => {

	const { renderServiceWorker } = await precacheModule;

	assert.throws( () => renderServiceWorker( 'const PRECACHE = [];', { files: [ './' ], version: 'abc123' } ), /__PRECACHE__|__VERSION__|__INSTALL_PLAN__/ );

} );
