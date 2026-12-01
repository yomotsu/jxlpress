'use strict';

const PRECACHE = self.__PRECACHE__;
const VERSION = self.__VERSION__;
const CACHE_NAME = `jxlpress-${ VERSION }`;
const BODYLESS_STATUSES = new Set( [ 101, 103, 204, 205, 304 ] );

self.addEventListener( 'install', ( event ) => {

	event.waitUntil( ( async () => {

		const cache = await caches.open( CACHE_NAME );
		await cache.addAll( PRECACHE.map( ( path ) => new Request( path, { cache: 'reload' } ) ) );
		if ( ! self.registration.active ) await self.skipWaiting();

	} )() );

} );

self.addEventListener( 'message', ( event ) => {

	if ( event.data === 'skip-waiting' ) event.waitUntil( self.skipWaiting() );

} );

self.addEventListener( 'activate', ( event ) => {

	event.waitUntil( ( async () => {

		const cacheNames = await caches.keys();
		await Promise.all( cacheNames
			.filter( ( cacheName ) => cacheName.startsWith( 'jxlpress-' ) && cacheName !== CACHE_NAME )
			.map( ( cacheName ) => caches.delete( cacheName ) ) );
		await self.clients.claim();

	} )() );

} );

function withIsolationHeaders( response ) {

	if ( response.status === 0 ) return Promise.resolve( response );

	const headers = new Headers( response.headers );
	headers.set( 'Cross-Origin-Opener-Policy', 'same-origin' );
	headers.set( 'Cross-Origin-Embedder-Policy', 'require-corp' );
	headers.set( 'Cross-Origin-Resource-Policy', 'same-origin' );

	if ( BODYLESS_STATUSES.has( response.status ) ) return Promise.resolve( new Response( null, { status: response.status, statusText: response.statusText, headers } ) );

	return response.arrayBuffer().then( ( body ) => new Response( body, { status: response.status, statusText: response.statusText, headers } ) );

}

self.addEventListener( 'fetch', ( event ) => {

	const request = event.request;
	if ( new URL( request.url ).origin !== self.location.origin ) return;
	if ( request.cache === 'only-if-cached' && request.mode !== 'same-origin' ) return;

	event.respondWith( ( async () => {

		const cache = await caches.open( CACHE_NAME );
		const cachedResponse = await cache.match( request, { ignoreSearch: true } );
		if ( cachedResponse ) return withIsolationHeaders( cachedResponse );

		if ( request.mode === 'navigate' ) {

			const pageResponse = await cache.match( new Request( './' ), { ignoreSearch: true } );
			if ( pageResponse ) return withIsolationHeaders( pageResponse );

		}

		return withIsolationHeaders( await fetch( request ) );

	} )() );

} );
