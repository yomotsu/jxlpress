'use strict';

import { NATIVE_EXTENSIONS, DECODED_EXTENSIONS, HEIF_EXTENSIONS } from '../shared/cjxl-args.mjs';

// The browser cannot show Netpbm and PGX images (no thumbnails), so the web version leaves them to the desktop app.
const DESKTOP_ONLY_EXTENSIONS = [ '.ppm', '.pnm', '.pfm', '.pam', '.pgx' ];

export const WEB_EXTENSIONS = [ ...NATIVE_EXTENSIONS, ...DECODED_EXTENSIONS, ...HEIF_EXTENSIONS ].filter( ( extension ) => ! DESKTOP_ONLY_EXTENSIONS.includes( extension ) );

const SUPPORTED_EXTENSIONS = new Set( WEB_EXTENSIONS );
const filesByPath = new Map();
let nextFileId = 1;

function normalizeRelativeDir( relativeDir ) {

	return String( relativeDir || '' ).replace( /\\/g, '/' ).replace( /^\/+|\/+$/g, '' );

}

function supportedFile( file ) {

	const name = String( file && file.name || '' );
	if ( name.startsWith( '.' ) ) return false;
	const dot = name.lastIndexOf( '.' );
	return dot > 0 && SUPPORTED_EXTENSIONS.has( name.slice( dot ).toLowerCase() );

}

export function registerFiles( files, relativeDirs = [] ) {

	const registered = [];
	for ( let index = 0; index < files.length; index ++ ) {

		const file = files[ index ];
		if ( ! supportedFile( file ) ) continue;

		const displayDir = normalizeRelativeDir( relativeDirs[ index ] );
		const relativePath = displayDir ? `${ displayDir }/${ file.name }` : file.name;
		const path = `web:${ nextFileId ++ }/${ relativePath }`;
		filesByPath.set( path, file );
		registered.push( { path, size: file.size, displayDir } );

	}

	return registered;

}

function readEntries( reader ) {

	return new Promise( ( resolve, reject ) => reader.readEntries( resolve, reject ) );

}

function readFileEntry( entry ) {

	return new Promise( ( resolve, reject ) => entry.file( resolve, reject ) );

}

async function collectEntry( entry, relativeDir, collected ) {

	if ( String( entry.name || '' ).startsWith( '.' ) ) return;

	if ( entry.isFile ) {

		try {

			const file = await readFileEntry( entry );
			collected.push( { file, relativeDir } );

		} catch {}

		return;

	}

	if ( ! entry.isDirectory ) return;
	const directoryPath = relativeDir ? `${ relativeDir }/${ entry.name }` : entry.name;
	const children = [];
	let reader;
	try {

		reader = entry.createReader();

	} catch {

		return;

	}

	while ( true ) {

		let batch;
		try {

			batch = await readEntries( reader );

		} catch {

			break;

		}
		if ( batch.length === 0 ) break;
		children.push( ...batch );

	}

	for ( const child of children ) {

		try {

			await collectEntry( child, directoryPath, collected );

		} catch {}

	}

}

export async function filesFromDrop( files, entries ) {

	if ( ! entries || entries.length === 0 ) return registerFiles( files );
	const collected = [];
	for ( const entry of entries ) {

		try {

			await collectEntry( entry, '', collected );

		} catch {}

	}
	return registerFiles( collected.map( ( item ) => item.file ), collected.map( ( item ) => item.relativeDir ) );

}

export function getFile( path ) {

	const file = filesByPath.get( path );
	if ( ! file ) throw new Error( `Unknown web file: ${ path }` );
	return file;

}
