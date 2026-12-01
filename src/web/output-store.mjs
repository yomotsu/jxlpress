'use strict';

import { jxlBaseName, resolveOutputName } from '../shared/output-names.mjs';

const outputs = new Map();
let nextOutputId = 1;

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
