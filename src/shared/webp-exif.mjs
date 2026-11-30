'use strict';

function asciiEquals( bytes, offset, value ) {

	if ( offset < 0 || offset + value.length > bytes.length ) return false;

	for ( let index = 0; index < value.length; index ++ ) {

		if ( bytes[ offset + index ] !== value.charCodeAt( index ) ) return false;

	}

	return true;

}

function readUInt32LE( bytes, offset ) {

	return bytes[ offset ] + bytes[ offset + 1 ] * 0x100 + bytes[ offset + 2 ] * 0x10000 + bytes[ offset + 3 ] * 0x1000000;

}

export function extractWebpExif( bytes ) {

	if ( ! ( bytes instanceof Uint8Array ) || bytes.length < 12 || ! asciiEquals( bytes, 0, 'RIFF' ) || ! asciiEquals( bytes, 8, 'WEBP' ) ) return null;

	let offset = 12;

	while ( offset + 8 <= bytes.length ) {

		const size = readUInt32LE( bytes, offset + 4 );

		if ( asciiEquals( bytes, offset, 'EXIF' ) ) {

			let exif = bytes.subarray( offset + 8, offset + 8 + size );
			if ( asciiEquals( exif, 0, 'Exif\0\0' ) ) exif = exif.subarray( 6 );
			return new Uint8Array( exif );

		}

		offset += 8 + size + ( size % 2 );

	}

	return null;

}
