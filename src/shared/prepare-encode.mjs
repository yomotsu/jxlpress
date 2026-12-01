'use strict';

import { buildArgs, HEIF_EXTENSIONS } from './cjxl-args.mjs';
import { decodeHeif, toPam, readHeifMetadata, resetExifOrientation, nclxToColorSpace } from './heif.mjs';
import { extractWebpExif } from './webp-exif.mjs';
import { t } from './i18n.mjs';

function extensionOf( inputName ) {

	const separator = Math.max( inputName.lastIndexOf( '/' ), inputName.lastIndexOf( '\\' ) );
	const fileName = inputName.slice( separator + 1 );
	const dot = fileName.lastIndexOf( '.' );
	return dot > 0 ? fileName.slice( dot ) : '';

}

export async function prepareEncode( { inputName, bytes, pngBytes = null, options, outputName = 'output.jxl' } ) {

	const files = new Map();
	const extension = extensionOf( inputName );
	const lowerExtension = extension.toLowerCase();
	let inputPath;
	let exifPath = null;
	let iccPath = null;
	let colorSpace = null;

	if ( pngBytes ) {

		inputPath = 'input.png';
		files.set( inputPath, pngBytes );

		// Canvas decoding drops metadata, so carry WebP EXIF over by hand.

		const exif = lowerExtension === '.webp' ? extractWebpExif( bytes ) : null;
		if ( exif ) {

			exifPath = 'exif.bin';
			files.set( exifPath, exif );

		}

	} else if ( HEIF_EXTENSIONS.includes( lowerExtension ) ) {

		let decoded;

		try {

			decoded = await decodeHeif( bytes );

		} catch ( error ) {

			const formatName = lowerExtension === '.heic' ? 'HEIC' : 'HEIF';
			throw new Error( t( 'error.decodeFailed', { format: formatName, error: error.message } ) );

		}

		const metadata = readHeifMetadata( bytes );
		inputPath = 'input.pam';
		files.set( inputPath, toPam( decoded ) );

		if ( metadata.icc ) {

			iccPath = 'icc.bin';
			files.set( iccPath, metadata.icc );

		} else {

			colorSpace = nclxToColorSpace( metadata.nclx );

		}

		if ( metadata.exif ) {

			exifPath = 'exif.bin';
			files.set( exifPath, resetExifOrientation( metadata.exif ) );

		}

	} else {

		inputPath = `input${ extension }`;
		if ( bytes !== null && bytes !== undefined ) files.set( inputPath, bytes );

	}

	const args = buildArgs( inputPath, outputName, options, { sourcePath: inputName, exifPath, iccPath, colorSpace } );
	return { files, args };

}
