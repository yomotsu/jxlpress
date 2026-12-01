'use strict';

import { NATIVE_EXTENSIONS, DECODED_EXTENSIONS, HEIF_EXTENSIONS } from '../shared/cjxl-args.mjs';

const SUPPORTED_EXTENSIONS = new Set( [ ...NATIVE_EXTENSIONS, ...DECODED_EXTENSIONS, ...HEIF_EXTENSIONS ] );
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

	if ( entry.isFile ) {

		const file = await readFileEntry( entry );
		collected.push( { file, relativeDir } );
		return;

	}

	if ( ! entry.isDirectory ) return;
	const directoryPath = relativeDir ? `${ relativeDir }/${ entry.name }` : entry.name;
	const reader = entry.createReader();
	const children = [];

	while ( true ) {

		const batch = await readEntries( reader );
		if ( batch.length === 0 ) break;
		children.push( ...batch );

	}

	for ( const child of children ) await collectEntry( child, directoryPath, collected );

}

export async function filesFromDrop( files, entries ) {

	if ( ! entries || entries.length === 0 ) return registerFiles( files );
	const collected = [];
	for ( const entry of entries ) await collectEntry( entry, '', collected );
	return registerFiles( collected.map( ( item ) => item.file ), collected.map( ( item ) => item.relativeDir ) );

}

export function getFile( path ) {

	const file = filesByPath.get( path );
	if ( ! file ) throw new Error( `Unknown web file: ${ path }` );
	return file;

}
