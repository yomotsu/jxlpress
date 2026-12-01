'use strict';

import { prepareEncode } from '../shared/prepare-encode.mjs';
import { decodeHeif } from '../shared/heif.mjs';
import { setLocale, t } from '../shared/i18n.mjs';

const HEIF_EXTENSIONS = [ '.heic', '.heif' ];
const MIME_TYPES = {
	'.avif': 'image/avif',
	'.bmp': 'image/bmp',
	'.gif': 'image/gif',
	'.ico': 'image/x-icon',
	'.jpeg': 'image/jpeg',
	'.jpg': 'image/jpeg',
	'.png': 'image/png',
	'.webp': 'image/webp',
};

function extensionOf( inputName ) {

	const separator = Math.max( inputName.lastIndexOf( '/' ), inputName.lastIndexOf( '\\' ) );
	const fileName = inputName.slice( separator + 1 );
	const dot = fileName.lastIndexOf( '.' );
	return dot > 0 ? fileName.slice( dot ).toLowerCase() : '';

}

function singleThreadArgs( args ) {

	const result = [];

	for ( let index = 0; index < args.length; index ++ ) {

		const arg = args[ index ];
		if ( arg === '--num_threads' ) {

			index ++;
			continue;

		}

		if ( arg.startsWith( '--num_threads=' ) ) continue;
		result.push( arg );

	}

	result.push( '--num_threads=0' );
	return result;

}

function commandFor( args ) {

	return `cjxl ${ singleThreadArgs( args ).join( ' ' ) }`;

}

function outputMessage( output ) {

	const lines = output.trim().split( /\r?\n/ );
	return lines.pop() || t( 'error.convertFailed' );

}

function errorMessage( error ) {

	if ( error && ( error.name === 'RangeError' || /memory|Aborted\(OOM\)/i.test( error.message || '' ) ) ) return t( 'error.memory' );
	return error && error.message ? error.message : String( error );

}

function encodeRequest( message, engine ) {

	return prepareEncode( {
		inputName: message.inputName,
		bytes: message.bytes,
		pngBytes: message.pngBytes || null,
		options: message.options || {},
		outputName: 'output.jxl',
	} ).then( async ( prepared ) => {

		const started = Date.now();
		const args = singleThreadArgs( prepared.args );
		const command = `cjxl ${ args.join( ' ' ) }`;
		let result;
		try {

			result = await engine.runTool( 'cjxl', args, prepared.files, [ 'output.jxl' ] );

		} catch ( error ) {

			if ( error && typeof error === 'object' ) error.command = command;
			throw error;

		}

		return { args, command, result, started };

	} );

}

async function convert( message, engine ) {

	const { command, result, started } = await encodeRequest( message, engine );
	const elapsed = Date.now() - started;
	if ( result.code !== 0 ) return { status: 'error', message: outputMessage( result.output ), log: result.output, command };

	const bytes = result.files.get( 'output.jxl' );
	if ( ! bytes ) return { status: 'error', message: t( 'error.outputMissing' ), log: result.output, command };
	return { status: 'done', bytes, elapsed, log: result.output, command };

}

async function preview( message, engine ) {

	const encoded = await encodeRequest( message, engine );
	const elapsed = Date.now() - encoded.started;
	if ( encoded.result.code !== 0 ) return { status: 'error', message: outputMessage( encoded.result.output ), log: encoded.result.output, command: encoded.command };

	const jxlBytes = encoded.result.files.get( 'output.jxl' );
	if ( ! jxlBytes ) return { status: 'error', message: t( 'error.outputMissing' ), log: encoded.result.output, command: encoded.command };

	let decoded;
	try {

		decoded = await engine.runTool( 'djxl', [ 'output.jxl', 'preview.png', '--num_threads=0' ], new Map( [ [ 'output.jxl', jxlBytes ] ] ), [ 'preview.png' ] );

	} catch ( error ) {

		if ( error && typeof error === 'object' ) error.command = encoded.command;
		throw error;

	}

	if ( decoded.code !== 0 ) return { status: 'error', message: outputMessage( decoded.output ), log: decoded.output, command: encoded.command };
	const pngBytes = decoded.files.get( 'preview.png' );
	if ( ! pngBytes ) return { status: 'error', message: t( 'error.previewImageMissing' ), log: decoded.output, command: encoded.command };

	return { status: 'done', jxlSize: jxlBytes.length, pngBytes, elapsed, command: encoded.command };

}

function imageDataForHeif( decoded ) {

	if ( decoded.hasAlpha ) return new Uint8ClampedArray( decoded.pixels );

	const rgba = new Uint8ClampedArray( decoded.width * decoded.height * 4 );
	for ( let source = 0, target = 0; source < decoded.pixels.length; source += 3, target += 4 ) {

		rgba[ target ] = decoded.pixels[ source ];
		rgba[ target + 1 ] = decoded.pixels[ source + 1 ];
		rgba[ target + 2 ] = decoded.pixels[ source + 2 ];
		rgba[ target + 3 ] = 255;

	}

	return rgba;

}

function dataUrlFor( blob ) {

	return blob.arrayBuffer().then( ( buffer ) => {

		const bytes = new Uint8Array( buffer );
		let binary = '';
		for ( let offset = 0; offset < bytes.length; offset += 0x8000 ) {

			binary += String.fromCharCode( ...bytes.subarray( offset, offset + 0x8000 ) );

		}

		return `data:${ blob.type };base64,${ btoa( binary ) }`;

	} );

}

async function thumbnail( message, engine ) {

	let source;
	let closeSource = false;
	const extension = extensionOf( message.inputName );
	const bytes = message.bytes;

	try {

		if ( HEIF_EXTENSIONS.includes( extension ) ) {

			const decoded = await decodeHeif( bytes );
			source = new OffscreenCanvas( decoded.width, decoded.height );
			source.getContext( '2d' ).putImageData( new ImageData( imageDataForHeif( decoded ), decoded.width, decoded.height ), 0, 0 );

		} else if ( extension === '.jxl' ) {

			const decoded = await engine.runTool( 'djxl', [ 'input.jxl', 'thumbnail.png', '--num_threads=0' ], new Map( [ [ 'input.jxl', bytes ] ] ), [ 'thumbnail.png' ] );
			if ( decoded.code !== 0 ) throw new Error( outputMessage( decoded.output ) );
			const pngBytes = decoded.files.get( 'thumbnail.png' );
			if ( ! pngBytes ) throw new Error( t( 'error.thumbnailImageMissing' ) );
			source = await createImageBitmap( new Blob( [ pngBytes ], { type: 'image/png' } ) );
			closeSource = true;

		} else {

			source = await createImageBitmap( new Blob( [ bytes ], { type: MIME_TYPES[ extension ] || '' } ) );
			closeSource = true;

		}

		const size = Number( message.size ) > 0 ? Number( message.size ) : 160;
		const scale = Math.min( 1, size / source.width, size / source.height );
		const width = Math.max( 1, Math.round( source.width * scale ) );
		const height = Math.max( 1, Math.round( source.height * scale ) );
		const canvas = new OffscreenCanvas( width, height );
		const context = canvas.getContext( '2d' );
		context.drawImage( source, 0, 0, width, height );
		const blob = await canvas.convertToBlob( { type: 'image/png' } );
		return { status: 'done', dataUrl: await dataUrlFor( blob ) };

	} finally {

		if ( closeSource && source && typeof source.close === 'function' ) source.close();

	}

}

export async function handleMessage( message, engine ) {

	// Direct callers need their own locale setup; the worker also sets it for outer errors.
	setLocale( message.locale );

	try {

		if ( message.type === 'convert' ) return await convert( message, engine );
		if ( message.type === 'preview' ) return await preview( message, engine );
		if ( message.type === 'thumbnail' ) return await thumbnail( message, engine );
		return { status: 'error', message: t( 'error.unsupportedJob' ) };

	} catch ( error ) {

		if ( message.type === 'thumbnail' ) return { status: 'error' };
		return {
			status: 'error',
			message: errorMessage( error ),
			log: error && error.output ? error.output : '',
			command: error && error.command ? error.command : '',
		};

	}

}
