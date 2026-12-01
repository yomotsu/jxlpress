import { createHash } from 'node:crypto';

export function precacheList( files ) {

	return [ './', ...new Set( files.filter( ( file ) => file !== 'coi-sw.js' ) ) ].sort( ( a, b ) => {

		if ( a === './' ) return -1;
		if ( b === './' ) return 1;
		return a < b ? -1 : a > b ? 1 : 0;

	} );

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

	return template
		.replaceAll( 'self.__PRECACHE__', JSON.stringify( files ) )
		.replaceAll( 'self.__VERSION__', JSON.stringify( version ) )
		.replaceAll( 'self.__INSTALL_PLAN__', `(${ serviceWorkerInstallPlan.toString() })` );

}
