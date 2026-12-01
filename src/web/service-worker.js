'use strict';

const PRECACHE = self.__PRECACHE__;
const VERSION = self.__VERSION__;
const INSTALL_PLAN = self.__INSTALL_PLAN__;
const PRECACHE_PATH_FOR = self.__PRECACHE_PATH_FOR__;
const SHOULD_CACHE_DIGEST = self.__SHOULD_CACHE_DIGEST__;
const HAS_NEWER_WORKER = self.__HAS_NEWER_WORKER__;
const CACHE_NAME = `jxlpress-${ VERSION }`;
const BODYLESS_STATUSES = new Set( [ 101, 103, 204, 205, 304 ] );
const PAGE_URL = new URL( './', self.registration.scope );
const PRECACHE_PATHS = PRECACHE.map( ( entry ) => new URL( entry.path, self.registration.scope ).pathname );
const PRECACHE_REQUESTS = new Map( PRECACHE.map( ( entry ) => {

	const url = new URL( entry.path, self.registration.scope );
	return [ url.pathname, { request: new Request( url.href ), digest: entry.digest } ];

} ) );

function integrityRequest( entry ) {

	return new Request( new URL( entry.path, self.registration.scope ).href, { cache: 'reload', integrity: entry.digest } );

}

function digestFor( bytes ) {

	return self.crypto.subtle.digest( 'SHA-256', bytes ).then( ( digest ) => {

		const binary = String.fromCharCode( ...new Uint8Array( digest ) );
		return `sha256-${ btoa( binary ) }`;

	} );

}

self.addEventListener( 'install', ( event ) => {

	const installPlan = INSTALL_PLAN( Boolean( self.registration.active ) );
	event.waitUntil( ( async () => {

		if ( installPlan.cacheBeforeActivation ) {

			const cache = await caches.open( CACHE_NAME );
			await cache.addAll( PRECACHE.map( integrityRequest ) );
			return;

		}

		if ( installPlan.skipWaiting ) await self.skipWaiting();

	} )() );

} );

async function precacheMissing() {

	if ( HAS_NEWER_WORKER( self.registration, self ) ) return;

	const cache = await caches.open( CACHE_NAME );
	await Promise.all( PRECACHE.map( async ( entry ) => {

		if ( HAS_NEWER_WORKER( self.registration, self ) ) return;
		const request = integrityRequest( entry );
		try {

			if ( await cache.match( new Request( new URL( entry.path, self.registration.scope ).href ), { ignoreSearch: true } ) ) return;
			if ( HAS_NEWER_WORKER( self.registration, self ) ) return;
			const response = await fetch( request );
			if ( response.status === 200 && ! HAS_NEWER_WORKER( self.registration, self ) ) await cache.put( request, response );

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

	// Read the body fully: WebKit does not run module Worker scripts returned as streams by a Service Worker.
	return response.arrayBuffer().then( ( body ) => new Response( body, { status: response.status, statusText: response.statusText, headers } ) );

}

function precacheRequestFor( request ) {

	const pathname = PRECACHE_PATH_FOR( request, PAGE_URL.origin, PRECACHE_PATHS );
	return pathname ? PRECACHE_REQUESTS.get( pathname ) || null : null;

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

			const response = await fetch( request );
			if ( cacheKey && response.status === 200 ) {

				// Clone before withIsolationHeaders() below reads the original body.
				const copy = response.clone();
				( async () => {

					try {

						const body = await copy.arrayBuffer();
						const actualDigest = await digestFor( body );
						if ( SHOULD_CACHE_DIGEST( cacheKey.digest, actualDigest, HAS_NEWER_WORKER( self.registration, self ) ) ) {

							await cache.put( cacheKey.request, new Response( body, { status: copy.status, statusText: copy.statusText, headers: copy.headers } ) );

						}

					} catch {
						// The response can still be used even when it cannot be verified for caching.
					}

					finishCacheWrite();

				} )();

			} else {

				finishCacheWrite();

			}

			return withIsolationHeaders( response );

		} catch ( error ) {

			if ( request.mode === 'navigate' ) {

				try {

					const pageEntry = PRECACHE_REQUESTS.get( PAGE_URL.pathname );
					const pageResponse = pageEntry ? await ( await caches.open( CACHE_NAME ) ).match( pageEntry.request, { ignoreSearch: true } ) : null;
					if ( pageResponse ) {

						finishCacheWrite();
						return withIsolationHeaders( pageResponse );

					}

				} catch {
					// The page fallback is optional when the cache itself is unavailable.
				}

			}

			finishCacheWrite();
			throw error;

		}

	} )() );

} );
