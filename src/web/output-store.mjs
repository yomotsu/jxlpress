'use strict';

import { jxlBaseName, resolveOutputName } from '../shared/output-names.mjs';

const outputs = new Map();
let nextOutputId = 1;
let directoryHandle = null;
let databasePromise = null;
let permissionPromise = null;

function openDatabase() {

	if ( databasePromise ) return databasePromise;
	databasePromise = new Promise( ( resolve, reject ) => {

		const request = indexedDB.open( 'jxlpress-web', 1 );
		request.onupgradeneeded = () => {

			const database = request.result;
			if ( ! database.objectStoreNames.contains( 'handles' ) ) database.createObjectStore( 'handles' );

		};
		request.onsuccess = () => resolve( request.result );
		request.onerror = () => reject( request.error );

	} );
	return databasePromise;

}

async function writeHandle( handle ) {

	const database = await openDatabase();
	return new Promise( ( resolve, reject ) => {

		const transaction = database.transaction( 'handles', 'readwrite' );
		transaction.objectStore( 'handles' ).put( handle, 'output' );
		transaction.oncomplete = resolve;
		transaction.onerror = () => reject( transaction.error );
		transaction.onabort = () => reject( transaction.error );

	} );

}

async function readHandle() {

	const database = await openDatabase();
	return new Promise( ( resolve, reject ) => {

		const request = database.transaction( 'handles', 'readonly' ).objectStore( 'handles' ).get( 'output' );
		request.onsuccess = () => resolve( request.result || null );
		request.onerror = () => reject( request.error );

	} );

}

function outputCandidate( inputName, index ) {

	const base = jxlBaseName( inputName );
	return index === 0 ? `${ base }.jxl` : `${ base }-${ index }.jxl`;

}

function triggerDownload( blob, name ) {

	const url = URL.createObjectURL( blob );
	const anchor = document.createElement( 'a' );
	anchor.href = url;
	anchor.download = name;
	document.body.append( anchor );
	anchor.click();
	anchor.remove();
	setTimeout( () => URL.revokeObjectURL( url ), 1000 );

}

export function createDirectoryOutput( { getHandle } ) {

	const reservedNames = new Set();

	async function existsInDirectory( handle, name ) {

		return handle.getFileHandle( name ).then( () => true, ( error ) => {

			if ( error && error.name === 'NotFoundError' ) return false;
			throw error;

		} );

	}

	async function writeToDirectory( inputName, bytes, conflict ) {

		const handle = await getHandle();
		if ( ! handle ) throw new Error( '出力先フォルダを選択してください。' );
		const base = outputCandidate( inputName, 0 );
		let name = null;

		if ( conflict === 'skip' && ! reservedNames.has( base ) ) {
			reservedNames.add( base );
			try {

				if ( await existsInDirectory( handle, base ) ) {
					reservedNames.delete( base );
					return { status: 'skipped' };
				}
				name = base;

			} catch ( error ) {

				reservedNames.delete( base );
				throw error;

			}
		} else if ( conflict === 'overwrite' && ! reservedNames.has( base ) ) {
			reservedNames.add( base );
			try {

				await existsInDirectory( handle, base );

			} catch ( error ) {

				reservedNames.delete( base );
				throw error;

			}
			name = base;
		} else {

			for ( let index = 0; ; index ++ ) {

				const candidate = outputCandidate( inputName, index );
				if ( reservedNames.has( candidate ) ) continue;
				reservedNames.add( candidate );
				let exists;
				try {

					exists = await existsInDirectory( handle, candidate );

				} catch ( error ) {

					reservedNames.delete( candidate );
					throw error;

				}
				if ( ! exists ) {
					name = candidate;
					break;
				}
				reservedNames.delete( candidate );

			}

		}

		try {

			const fileHandle = await handle.getFileHandle( name, { create: true } );
			const writable = await fileHandle.createWritable();
			try {

				await writable.write( bytes );
				await writable.close();

			} catch ( error ) {

				if ( typeof writable.abort === 'function' ) {
					try {

						await writable.abort();

					} catch {}
				}
				throw error;

			}
			return { status: 'done', output: `${ handle.name }/${ name }` };

		} finally {

			reservedNames.delete( name );

		}

	}

	return { writeToDirectory };

}

export function storeResult( inputPath, bytes ) {

	const id = `out:${ nextOutputId ++ }`;
	outputs.set( id, { inputName: inputPath, bytes } );
	return id;

}

export function discard( ids ) {

	for ( const id of ids || [] ) outputs.delete( id );

}

export function download( id ) {

	const output = outputs.get( id );
	if ( ! output ) return;
	const name = `${ jxlBaseName( output.inputName ) }.jxl`;
	triggerDownload( new Blob( [ output.bytes ], { type: 'image/jxl' } ), name );

}

export function zipEntries( ids ) {

	const reserved = new Set();
	const entries = [];
	for ( const id of ids || [] ) {

		const output = outputs.get( id );
		if ( ! output ) continue;
		const name = resolveOutputName( output.inputName, { exists: () => false, reserved, conflict: 'rename' } );
		reserved.add( name );
		entries.push( { name, bytes: output.bytes } );

	}

	return entries;

}

export async function chooseDirectory() {

	if ( ! ( 'showDirectoryPicker' in window ) ) return null;
	try {

		directoryHandle = await window.showDirectoryPicker( { mode: 'readwrite' } );
		await writeHandle( directoryHandle );
		return directoryHandle.name;

	} catch ( error ) {

		if ( error && error.name === 'AbortError' ) return null;
		throw error;

	}

}

export async function restoreDirectory() {

	if ( ! directoryHandle ) directoryHandle = await readHandle();
	return directoryHandle ? directoryHandle.name : null;

}

export function ensureDirectoryPermission() {

	if ( permissionPromise ) return permissionPromise;
	const promise = ( async () => {

		try {

			if ( ! directoryHandle ) await restoreDirectory();
			if ( ! directoryHandle ) return false;
			const options = { mode: 'readwrite' };
			if ( await directoryHandle.queryPermission( options ) === 'granted' ) return true;
			if ( typeof directoryHandle.requestPermission !== 'function' ) return false;
			return await directoryHandle.requestPermission( options ) === 'granted';

		} catch {

			return false;

		}

	} )();
	permissionPromise = promise;
	promise.then( () => {

		if ( permissionPromise === promise ) permissionPromise = null;

	} );
	return promise;

}

const defaultDirectoryOutput = createDirectoryOutput( { getHandle: () => directoryHandle } );

export async function writeToDirectory( inputName, bytes, conflict ) {

	return defaultDirectoryOutput.writeToDirectory( inputName, bytes, conflict );

}
