'use strict';

import { jxlBaseName, resolveOutputName } from '../shared/output-names.mjs';

const outputs = new Map();
let nextOutputId = 1;
let directoryHandle = null;
let databasePromise = null;
let permissionPromise = null;
const DIRECTORY_CHECK_REQUIRED = Symbol( 'directory-check-required' );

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

	async function reserveOutputName( handle, inputName, conflict ) {

		const knownNames = new Map();
		const baseName = resolveOutputName( inputName, { exists: () => false, reserved: new Set(), conflict: 'rename' } );

		while ( true ) {

			let name;
			try {

				name = resolveOutputName( inputName, {
					exists( candidate ) {

						if ( ! knownNames.has( candidate ) ) {

							const error = new Error( 'Directory existence check required.' );
							error.code = DIRECTORY_CHECK_REQUIRED;
							error.outputName = candidate;
							throw error;

						}
						return knownNames.get( candidate );

					},
					reserved: reservedNames,
					conflict,
				} );

			} catch ( error ) {

				if ( ! error || error.code !== DIRECTORY_CHECK_REQUIRED ) throw error;
				const candidate = error.outputName;
				if ( reservedNames.has( candidate ) ) continue;
				reservedNames.add( candidate );
				try {

					knownNames.set( candidate, await existsInDirectory( handle, candidate ) );

				} catch ( checkError ) {

					reservedNames.delete( candidate );
					throw checkError;

				}
				reservedNames.delete( candidate );
				continue;

			}

			if ( name === null ) return null;
			if ( conflict === 'overwrite' && name === baseName && ! knownNames.has( name ) ) {

				reservedNames.add( name );
				try {

					knownNames.set( name, await existsInDirectory( handle, name ) );

				} catch ( error ) {

					reservedNames.delete( name );
					throw error;

				}
				reservedNames.delete( name );
				continue;

			}
			if ( reservedNames.has( name ) ) continue;
			reservedNames.add( name );
			return name;

		}

	}

	async function writeToDirectory( inputName, bytes, conflict ) {

		const handle = await getHandle();
		if ( ! handle ) throw new Error( '出力先フォルダを選択してください。' );
		const name = await reserveOutputName( handle, inputName, conflict );
		if ( name === null ) return { status: 'skipped' };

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
