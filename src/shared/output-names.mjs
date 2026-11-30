'use strict';

function basename( inputName ) {

	const separator = Math.max( inputName.lastIndexOf( '/' ), inputName.lastIndexOf( '\\' ) );
	return inputName.slice( separator + 1 );

}

export function jxlBaseName( inputName ) {

	const fileName = basename( inputName );
	const dot = fileName.lastIndexOf( '.' );
	return dot > 0 ? fileName.slice( 0, dot ) : fileName;

}

export function resolveOutputName( inputName, { exists, reserved, conflict } ) {

	const baseName = jxlBaseName( inputName );
	const candidate = `${ baseName }.jxl`;

	if ( ! reserved.has( candidate ) ) {

		if ( conflict === 'overwrite' || ! exists( candidate ) ) return candidate;
		if ( conflict === 'skip' ) return null;

	}

	for ( let i = 1; ; i ++ ) {

		const renamedCandidate = `${ baseName }-${ i }.jxl`;
		if ( ! reserved.has( renamedCandidate ) && ! exists( renamedCandidate ) ) return renamedCandidate;

	}

}
