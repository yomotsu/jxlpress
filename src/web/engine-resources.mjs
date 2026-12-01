'use strict';

function extensionOf( inputName = '' ) {

	const separator = Math.max( inputName.lastIndexOf( '/' ), inputName.lastIndexOf( '\\' ) );
	const fileName = inputName.slice( separator + 1 );
	const dot = fileName.lastIndexOf( '.' );
	return dot > 0 ? fileName.slice( dot ).toLowerCase() : '';

}

export function engineNamesForRequest( message ) {

	if ( message.type === 'convert' ) return [ 'cjxl' ];
	if ( message.type === 'preview' ) return [ 'cjxl', 'djxl' ];
	if ( message.type === 'thumbnail' && extensionOf( message.inputName ) === '.jxl' ) return [ 'djxl' ];
	return [];

}

function cachedPromise( cache, key, load ) {

	if ( ! cache.has( key ) ) {
		const promise = Promise.resolve().then( load ).catch( ( error ) => {

			if ( cache.get( key ) === promise ) cache.delete( key );
			throw error;

		} );
		cache.set( key, promise );
	}

	return cache.get( key );

}

export function createEngineResourceLoader( {
	singleThreadWasm,
	threadedWasm,
	threadedGlue,
	fetchResource = ( url ) => fetch( url ),
	compileStreaming = ( response ) => WebAssembly.compileStreaming( response ),
} ) {

	const modules = new Map();
	const glue = new Map();

	function loadModule( name, threaded ) {

		const key = `${ threaded ? 'threaded' : 'single' }:${ name }`;
		const url = threaded ? threadedWasm[ name ] : singleThreadWasm[ name ];
		return cachedPromise( modules, key, () => compileStreaming( fetchResource( url ) ) );

	}

	function loadGlue( name ) {

		const url = threadedGlue[ name ];
		return cachedPromise( glue, name, async () => {

			const response = await fetchResource( url );
			if ( ! response.ok ) throw new Error( `HTTP ${ response.status }` );
			return response.text();

		} );

	}

	return async ( message, threaded ) => {

		const names = engineNamesForRequest( message );
		const singleEntries = threaded ? [] : await Promise.all( names.map( async ( name ) => [ name, await loadModule( name, false ) ] ) );
		const threadedEntries = threaded ? await Promise.all( names.map( async ( name ) => [ name, await loadModule( name, true ) ] ) ) : [];
		const glueEntries = threaded ? await Promise.all( names.map( async ( name ) => [ name, await loadGlue( name ) ] ) ) : [];

		return {
			single: Object.fromEntries( singleEntries ),
			threaded: Object.fromEntries( threadedEntries ),
			threadedGlue: Object.fromEntries( glueEntries ),
		};

	};

}

export async function loadEngineResourcesWithFallback( loadResources, message, threaded, onFallback = () => {} ) {

	if ( ! threaded ) {
		return {
			resources: await loadResources( message, false ),
			threaded: false,
			threadsUnavailable: false,
		};
	}

	try {
		return {
			resources: await loadResources( message, true ),
			threaded: true,
			threadsUnavailable: false,
		};
	} catch ( error ) {

		onFallback( error );
		return {
			resources: await loadResources( message, false ),
			threaded: false,
			threadsUnavailable: true,
		};

	}

}
