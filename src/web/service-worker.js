'use strict';

const PRECACHE = self.__PRECACHE__;
const VERSION = self.__VERSION__;
const INSTALL_PLAN = self.__INSTALL_PLAN__;
const CACHE_NAME = `jxlpress-${ VERSION }`;
const BODYLESS_STATUSES = new Set( [ 101, 103, 204, 205, 304 ] );
const PAGE_URL = new URL( './', self.registration.scope );
const PRECACHE_REQUESTS = new Map( PRECACHE.map( ( path ) => {

	const url = new URL( path, self.registration.scope );
	return [ url.pathname, new Request( url.href ) ];

} ) );

self.addEventListener( 'install', ( event ) => {

	const installPlan = INSTALL_PLAN( Boolean( self.registration.active ) );
	event.waitUntil( ( async () => {

		if ( installPlan.cacheBeforeActivation ) {

			const cache = await caches.open( CACHE_NAME );
			await cache.addAll( PRECACHE.map( ( path ) => new Request( new URL( path, self.registration.scope ).href, { cache: 'reload' } ) ) );
			return;

		}

		if ( installPlan.skipWaiting ) await self.skipWaiting();

	} )() );

} );

async function precacheMissing() {

	const cache = await caches.open( CACHE_NAME );
	await Promise.all( PRECACHE.map( async ( path ) => {

		const request = new Request( new URL( path, self.registration.scope ).href, { cache: 'reload' } );
		try {

			if ( await cache.match( request, { ignoreSearch: true } ) ) return;
			const response = await fetch( request );
			if ( response.status === 200 ) await cache.put( request, response );

		} catch {
			// Retry failed resources the next time the page asks for precaching.
		}

	} ) );

}

self.addEventListener( 'message', ( event ) => {

	if ( event.data === 'skip-waiting' ) event.waitUntil( self.skipWaiting() );
	if ( event.data === 'precache' ) event.waitUntil( precacheMissing().catch( () => {} ) );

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

function precacheRequestFor( request ) {

	if ( request.method !== 'GET' ) return null;
	if ( request.mode === 'navigate' ) return PRECACHE_REQUESTS.get( PAGE_URL.pathname ) || null;

	const url = new URL( request.url );
	if ( url.origin !== PAGE_URL.origin ) return null;
	return PRECACHE_REQUESTS.get( url.pathname ) || null;

}

self.addEventListener( 'fetch', ( event ) => {

	const request = event.request;
	if ( new URL( request.url ).origin !== self.location.origin ) return;
	if ( request.cache === 'only-if-cached' && request.mode !== 'same-origin' ) return;

	const cacheKey = precacheRequestFor( request );
	let finishCacheWrite = () => {};
	if ( cacheKey ) {

		let resolveCacheWrite;
		let cacheWriteFinished = false;
		const cacheWrite = new Promise( ( resolve ) => {

			resolveCacheWrite = resolve;

		} );
		finishCacheWrite = () => {

			if ( cacheWriteFinished ) return;
			cacheWriteFinished = true;
			resolveCacheWrite();

		};
		event.waitUntil( cacheWrite );

	}

	event.respondWith( ( async () => {

		try {

			const cache = await caches.open( CACHE_NAME );
			const cachedResponse = await cache.match( request, { ignoreSearch: true } );
			if ( cachedResponse ) {

				finishCacheWrite();
				return withIsolationHeaders( cachedResponse );

			}

			if ( request.mode === 'navigate' ) {

				const pageRequest = PRECACHE_REQUESTS.get( PAGE_URL.pathname );
				const pageResponse = pageRequest ? await cache.match( pageRequest, { ignoreSearch: true } ) : null;
				if ( pageResponse ) {

					finishCacheWrite();
					return withIsolationHeaders( pageResponse );

				}

			}

			const response = await fetch( request );
			if ( cacheKey && response.status === 200 ) {

				cache.put( cacheKey, response.clone() ).catch( () => {} ).then( finishCacheWrite );

			} else {

				finishCacheWrite();

			}

			return withIsolationHeaders( response );

		} catch ( error ) {

			finishCacheWrite();
			throw error;

		}

	} )() );

} );
