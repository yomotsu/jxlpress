'use strict';

const test = require( 'node:test' );
const assert = require( 'node:assert/strict' );
const { createHash } = require( 'node:crypto' );

const precacheModule = import( '../src/web/precache.mjs' );

test( 'precacheList excludes the service worker and includes the page first', async () => {

	const { precacheList } = await precacheModule;

	assert.deepEqual( precacheList( [ 'assets/b.wasm', 'coi-sw.js', 'index.html', 'assets/a.js' ] ), [ './', 'assets/a.js', 'assets/b.wasm', 'index.html' ] );

} );

test( 'precache entries include the SRI digest for the page and every file', async () => {

	const { precacheEntries } = await precacheModule;
	const indexBytes = Buffer.from( 'index' );
	const assetBytes = Buffer.from( 'asset' );
	const entries = precacheEntries( [ { path: 'index.html', bytes: indexBytes }, { path: 'assets/app.js', bytes: assetBytes } ] );

	assert.deepEqual( entries, [
		{ path: './', digest: `sha256-${ createHash( 'sha256' ).update( indexBytes ).digest( 'base64' ) }` },
		{ path: 'assets/app.js', digest: `sha256-${ createHash( 'sha256' ).update( assetBytes ).digest( 'base64' ) }` },
		{ path: 'index.html', digest: `sha256-${ createHash( 'sha256' ).update( indexBytes ).digest( 'base64' ) }` },
	] );

} );

test( 'page navigation is matched to its own precache path', async () => {

	const { precachePathFor } = await precacheModule;
	const request = { method: 'GET', mode: 'navigate', url: 'https://example.test/app/licenses/THIRD_PARTY_NOTICES.txt' };

	assert.equal( precachePathFor( request, 'https://example.test', [ '/app/', '/app/licenses/THIRD_PARTY_NOTICES.txt' ] ), '/app/licenses/THIRD_PARTY_NOTICES.txt' );

} );

test( 'digest mismatch prevents a resource from being cached', async () => {

	const { shouldCacheDigest } = await precacheModule;
	assert.equal( shouldCacheDigest( 'sha256-expected', 'sha256-actual', false ), false );

} );

test( 'a waiting newer worker prevents a resource from being cached', async () => {

	const { hasNewerWorker, shouldCacheDigest } = await precacheModule;
	const currentWorker = {};
	const registration = { waiting: {} };

	assert.equal( hasNewerWorker( registration, currentWorker ), true );
	assert.equal( shouldCacheDigest( 'sha256-same', 'sha256-same', hasNewerWorker( registration, currentWorker ) ), false );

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

	const { hasNewerWorker, precachePathFor, renderServiceWorker, serviceWorkerInstallPlan, shouldCacheDigest } = await precacheModule;
	const template = 'const PRECACHE = self.__PRECACHE__;\nconst VERSION = self.__VERSION__;\nconst INSTALL_PLAN = self.__INSTALL_PLAN__;\nconst PATH_FOR = self.__PRECACHE_PATH_FOR__;\nconst SHOULD_CACHE = self.__SHOULD_CACHE_DIGEST__;\nconst HAS_NEWER = self.__HAS_NEWER_WORKER__;';
	const installPlan = `(${ serviceWorkerInstallPlan.toString() })`;
	const pathFor = `(${ precachePathFor.toString() })`;
	const shouldCache = `(${ shouldCacheDigest.toString() })`;
	const hasNewer = `(${ hasNewerWorker.toString() })`;
	const files = [ { path: './', digest: 'sha256-page' }, { path: 'assets/app.js', digest: 'sha256-app' } ];

	assert.equal(
		renderServiceWorker( template, { files, version: 'abc123' } ),
		`const PRECACHE = ${ JSON.stringify( files ) };\nconst VERSION = "abc123";\nconst INSTALL_PLAN = ${ installPlan };\nconst PATH_FOR = ${ pathFor };\nconst SHOULD_CACHE = ${ shouldCache };\nconst HAS_NEWER = ${ hasNewer };`
	);

} );

test( 'renderServiceWorker throws when a template value is missing', async () => {

	const { renderServiceWorker } = await precacheModule;

	assert.throws( () => renderServiceWorker( 'const PRECACHE = [];', { files: [ './' ], version: 'abc123' } ), /__PRECACHE__|__VERSION__|__INSTALL_PLAN__/ );

} );
