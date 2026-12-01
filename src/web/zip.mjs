'use strict';

const CRC32_TABLE = Uint32Array.from( { length: 256 }, ( _, index ) => {

	let value = index;
	for ( let bit = 0; bit < 8; bit ++ ) value = value & 1 ? 0xedb88320 ^ ( value >>> 1 ) : value >>> 1;
	return value >>> 0;

} );

const encoder = new TextEncoder();

export function crc32( bytes ) {

	let value = 0xffffffff;
	for ( const byte of bytes ) value = CRC32_TABLE[ ( value ^ byte ) & 0xff ] ^ ( value >>> 8 );
	return ( value ^ 0xffffffff ) >>> 0;

}

function bytesOf( bytes ) {

	if ( bytes instanceof Uint8Array ) return bytes;
	return new Uint8Array( bytes );

}

function dosDateTime( date ) {

	const year = Math.max( 1980, date.getFullYear() );
	const time = ( date.getHours() << 11 ) | ( date.getMinutes() << 5 ) | Math.floor( date.getSeconds() / 2 );
	const day = ( ( year - 1980 ) << 9 ) | ( ( date.getMonth() + 1 ) << 5 ) | date.getDate();
	return { time, date: day };

}

function writeLocalHeader( view, offset, entry, name, timestamp ) {

	view.setUint32( offset, 0x04034b50, true );
	view.setUint16( offset + 4, 20, true );
	view.setUint16( offset + 6, 0x0800, true );
	view.setUint16( offset + 8, 0, true );
	view.setUint16( offset + 10, timestamp.time, true );
	view.setUint16( offset + 12, timestamp.date, true );
	view.setUint32( offset + 14, entry.crc, true );
	view.setUint32( offset + 18, entry.bytes.length, true );
	view.setUint32( offset + 22, entry.bytes.length, true );
	view.setUint16( offset + 26, name.length, true );
	view.setUint16( offset + 28, entry.extraLength, true );

}

function writeCentralHeader( view, offset, entry, name, timestamp ) {

	view.setUint32( offset, 0x02014b50, true );
	view.setUint16( offset + 4, 20, true );
	view.setUint16( offset + 6, 20, true );
	view.setUint16( offset + 8, 0x0800, true );
	view.setUint16( offset + 10, 0, true );
	view.setUint16( offset + 12, timestamp.time, true );
	view.setUint16( offset + 14, timestamp.date, true );
	view.setUint32( offset + 16, entry.crc, true );
	view.setUint32( offset + 20, entry.bytes.length, true );
	view.setUint32( offset + 24, entry.bytes.length, true );
	view.setUint16( offset + 28, name.length, true );
	view.setUint16( offset + 30, entry.extraLength, true );
	view.setUint16( offset + 32, 0, true );
	view.setUint16( offset + 34, 0, true );
	view.setUint16( offset + 36, 0, true );
	view.setUint32( offset + 38, 0, true );
	view.setUint32( offset + 42, entry.offset, true );

}

function writeUnicodePathExtra( archive, view, offset, entry ) {

	view.setUint16( offset, 0x7075, true );
	view.setUint16( offset + 2, entry.extraLength - 4, true );
	archive[ offset + 4 ] = 1;
	view.setUint32( offset + 5, entry.nameCrc, true );
	archive.set( entry.name, offset + 9 );

}

export function createZip( entries ) {

	if ( entries.length > 0xffff ) throw new RangeError( 'ZIP supports up to 65535 entries.' );
	const timestamp = dosDateTime( new Date() );
	const prepared = entries.map( ( entry ) => {

		const name = encoder.encode( entry.name );
		const bytes = bytesOf( entry.bytes );
		if ( name.length > 0xffff || bytes.length > 0xffffffff ) throw new RangeError( 'ZIP entry is too large.' );
		return { name, bytes, crc: crc32( bytes ), nameCrc: crc32( name ), extraLength: 9 + name.length, offset: 0 };

	} );

	let localSize = 0;
	for ( const entry of prepared ) {

		entry.offset = localSize;
		localSize += 30 + entry.name.length + entry.extraLength + entry.bytes.length;
		if ( localSize > 0xffffffff ) throw new RangeError( 'ZIP archive is too large.' );

	}

	const centralSize = prepared.reduce( ( size, entry ) => size + 46 + entry.name.length + entry.extraLength, 0 );
	if ( localSize + centralSize + 22 > 0xffffffff ) throw new RangeError( 'ZIP archive is too large.' );
	const archive = new Uint8Array( localSize + centralSize + 22 );
	const view = new DataView( archive.buffer );
	let offset = 0;

	for ( const entry of prepared ) {

		writeLocalHeader( view, offset, entry, entry.name, timestamp );
		offset += 30;
		archive.set( entry.name, offset );
		offset += entry.name.length;
		writeUnicodePathExtra( archive, view, offset, entry );
		offset += entry.extraLength;
		archive.set( entry.bytes, offset );
		offset += entry.bytes.length;

	}

	const centralOffset = offset;
	for ( const entry of prepared ) {

		writeCentralHeader( view, offset, entry, entry.name, timestamp );
		offset += 46;
		archive.set( entry.name, offset );
		offset += entry.name.length;
		writeUnicodePathExtra( archive, view, offset, entry );
		offset += entry.extraLength;

	}

	const centralLength = offset - centralOffset;
	view.setUint32( offset, 0x06054b50, true );
	view.setUint16( offset + 4, 0, true );
	view.setUint16( offset + 6, 0, true );
	view.setUint16( offset + 8, prepared.length, true );
	view.setUint16( offset + 10, prepared.length, true );
	view.setUint32( offset + 12, centralLength, true );
	view.setUint32( offset + 16, centralOffset, true );
	view.setUint16( offset + 20, 0, true );

	return new Blob( [ archive ], { type: 'application/zip' } );

}
