'use strict';

const BODYLESS_STATUSES = new Set( [ 101, 103, 204, 205, 304 ] );

self.addEventListener( 'install', () => self.skipWaiting() );
self.addEventListener( 'activate', ( event ) => event.waitUntil( self.clients.claim() ) );
self.addEventListener( 'fetch', ( event ) => {

	const request = event.request;
	if ( new URL( request.url ).origin !== self.location.origin ) return;
	if ( request.cache === 'only-if-cached' && request.mode !== 'same-origin' ) return;

	event.respondWith( fetch( request ).then( async ( response ) => {

		if ( response.status === 0 ) return response;
		const headers = new Headers( response.headers );
		headers.set( 'Cross-Origin-Opener-Policy', 'same-origin' );
		headers.set( 'Cross-Origin-Embedder-Policy', 'require-corp' );
		headers.set( 'Cross-Origin-Resource-Policy', 'same-origin' );
		// A buffered body, not a stream: WebKit does not start module workers whose script arrives as a stream here.
		if ( BODYLESS_STATUSES.has( response.status ) ) return new Response( null, { status: response.status, statusText: response.statusText, headers } );
		return new Response( await response.arrayBuffer(), { status: response.status, statusText: response.statusText, headers } );

	} ) );

} );
