import { createHash } from 'node:crypto';

export function precacheList( files ) {

	return [ './', ...new Set( files.filter( ( file ) => file !== 'coi-sw.js' ) ) ].sort( ( a, b ) => {

		if ( a === './' ) return -1;
		if ( b === './' ) return 1;
		return a < b ? -1 : a > b ? 1 : 0;

	} );

}

export function precacheEntries( entries ) {

	const filesByPath = new Map( entries.map( ( entry ) => [ entry.path, entry.bytes ] ) );
	const files = precacheList( entries.map( ( entry ) => entry.path ) );

	return files.map( ( path ) => {

		const bytes = path === './' ? filesByPath.get( 'index.html' ) : filesByPath.get( path );
		if ( ! bytes ) throw new Error( `Missing precache file: ${ path }` );
		const digest = createHash( 'sha256' ).update( Buffer.from( bytes.buffer, bytes.byteOffset, bytes.byteLength ) ).digest( 'base64' );
		return { path, digest: `sha256-${ digest }` };

	} );

}

export function precachePathFor( request, origin, pathnames ) {

	if ( request.method !== 'GET' ) return null;
	const url = new URL( request.url );
	if ( url.origin !== origin || ! pathnames.includes( url.pathname ) ) return null;
	return url.pathname;

}

export function shouldCacheDigest( expectedDigest, actualDigest, hasNewerWorker ) {

	return ! hasNewerWorker && expectedDigest === actualDigest;

}

export function hasNewerWorker( registration, currentWorker ) {

	return Boolean( registration && ( registration.waiting && registration.waiting !== currentWorker || registration.installing && registration.installing !== currentWorker ) );

}

export function cacheVersion( entries ) {

	const hash = createHash( 'sha256' );
	const sortedEntries = [ ...entries ].sort( ( a, b ) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0 );

	for ( const entry of sortedEntries ) {

		const pathBytes = Buffer.from( entry.path, 'utf8' );
		const bytes = Buffer.from( entry.bytes.buffer, entry.bytes.byteOffset, entry.bytes.byteLength );
		hash.update( Buffer.from( `${ pathBytes.byteLength }:`, 'utf8' ) );
		hash.update( pathBytes );
		hash.update( Buffer.from( `${ bytes.byteLength }:`, 'utf8' ) );
		hash.update( bytes );

	}

	return hash.digest( 'hex' ).slice( 0, 16 );

}

export function serviceWorkerInstallPlan( hasActiveWorker ) {

	return {
		cacheBeforeActivation: Boolean( hasActiveWorker ),
		skipWaiting: ! hasActiveWorker,
	};

}

export function renderServiceWorker( template, { files, version } ) {

	if ( ! template.includes( 'self.__PRECACHE__' ) ) {

		throw new Error( 'Service worker template is missing self.__PRECACHE__.' );

	}

	if ( ! template.includes( 'self.__VERSION__' ) ) {

		throw new Error( 'Service worker template is missing self.__VERSION__.' );

	}
	if ( ! template.includes( 'self.__INSTALL_PLAN__' ) ) {

		throw new Error( 'Service worker template is missing self.__INSTALL_PLAN__.' );

	}
	if ( ! template.includes( 'self.__PRECACHE_PATH_FOR__' ) ) throw new Error( 'Service worker template is missing self.__PRECACHE_PATH_FOR__.' );
	if ( ! template.includes( 'self.__SHOULD_CACHE_DIGEST__' ) ) throw new Error( 'Service worker template is missing self.__SHOULD_CACHE_DIGEST__.' );
	if ( ! template.includes( 'self.__HAS_NEWER_WORKER__' ) ) throw new Error( 'Service worker template is missing self.__HAS_NEWER_WORKER__.' );

	return template
		.replaceAll( 'self.__PRECACHE__', JSON.stringify( files ) )
		.replaceAll( 'self.__VERSION__', JSON.stringify( version ) )
		.replaceAll( 'self.__INSTALL_PLAN__', `(${ serviceWorkerInstallPlan.toString() })` )
		.replaceAll( 'self.__PRECACHE_PATH_FOR__', `(${ precachePathFor.toString() })` )
		.replaceAll( 'self.__SHOULD_CACHE_DIGEST__', `(${ shouldCacheDigest.toString() })` )
		.replaceAll( 'self.__HAS_NEWER_WORKER__', `(${ hasNewerWorker.toString() })` );

}
