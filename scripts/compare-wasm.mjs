'use strict';

import { spawn } from 'node:child_process';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { DECODED_EXTENSIONS } from '../src/shared/cjxl-args.mjs';
import { prepareEncode } from '../src/shared/prepare-encode.mjs';

const projectDirectory = path.resolve( path.dirname( fileURLToPath( import.meta.url ) ), '..' );
const wasmModulePath = path.join( projectDirectory, 'vendor/cjxl/wasm/cjxl.mjs' );
const browserDecodedExtensions = new Set( DECODED_EXTENSIONS );
let createWasmModulePromise;

function commandPath( command ) {

	if ( command.includes( '/' ) || command.includes( '\\' ) ) return path.resolve( command );
	return command;

}

function showProcessOutput( label, { stdout, stderr, error } ) {

	if ( stdout?.trim() ) console.error( `${ label } stdout:\n${ stdout.trimEnd() }` );
	if ( stderr?.trim() ) console.error( `${ label } stderr:\n${ stderr.trimEnd() }` );
	if ( error ) console.error( `${ label }: ${ error.message }` );

}

function runCommand( command, args, cwd, label ) {

	return new Promise( ( resolve, reject ) => {

		const child = spawn( command, args, { cwd, windowsHide: true } );
		let stdout = '';
		let stderr = '';
		let error = null;

		child.stdout.setEncoding( 'utf8' );
		child.stderr.setEncoding( 'utf8' );
		child.stdout.on( 'data', ( chunk ) => stdout += chunk );
		child.stderr.on( 'data', ( chunk ) => stderr += chunk );
		child.on( 'error', ( value ) => error = value );
		child.on( 'close', ( status, signal ) => {

			if ( error || status !== 0 ) {

				showProcessOutput( label, { stdout, stderr, error } );
				reject( new Error( `${ label } failed (status ${ status ?? signal ?? 'unknown' })` ) );
				return;

			}

			resolve();

		} );

	} );

}

function reportWasmOutput( stdout, stderr ) {

	if ( stdout.length > 0 ) console.error( `WASM stdout:\n${ stdout.join( '\n' ) }` );
	if ( stderr.length > 0 ) console.error( `WASM stderr:\n${ stderr.join( '\n' ) }` );

}

async function getWasmModuleFactory() {

	if ( ! createWasmModulePromise ) {

		createWasmModulePromise = import( pathToFileURL( wasmModulePath ).href ).then( ( module ) => module.default );

	}

	return createWasmModulePromise;

}

async function writePreparedFiles( directory, files ) {

	await mkdir( directory, { recursive: true } );

	for ( const [ name, bytes ] of files ) {

		const filePath = path.join( directory, name );
		await mkdir( path.dirname( filePath ), { recursive: true } );
		await writeFile( filePath, bytes );

	}

}

async function runNativeEncode( cjxlPath, directory, files, args ) {

	await writePreparedFiles( directory, files );
	await runCommand( cjxlPath, args, directory, 'native cjxl' );
	return readFile( path.join( directory, args[ 1 ] ) );

}

async function runWasmEncode( files, args ) {

	const stdout = [];
	const stderr = [];
	let module;

	try {

		const createModule = await getWasmModuleFactory();
		module = await createModule( {
			print: ( message ) => stdout.push( String( message ) ),
			printErr: ( message ) => stderr.push( String( message ) ),
		} );
		module.FS.mkdir( '/work' );
		module.FS.chdir( '/work' );

		for ( const [ name, bytes ] of files ) {

			module.FS.writeFile( name, bytes );

		}

		let status;
		try {

			status = module.callMain( [ ...args, '--num_threads=0' ] );

		} catch ( error ) {

			if ( error?.status === 0 ) status = 0;
			else throw error;

		}

		if ( status !== 0 ) throw new Error( `WASM cjxl failed (status ${ status ?? 'unknown' })` );
		return Buffer.from( module.FS.readFile( args[ 1 ] ) );

	} catch ( error ) {

		reportWasmOutput( stdout, stderr );
		throw new Error( `WASM cjxl failed: ${ error.message }` );

	}

}

function isJpeg( inputPath ) {

	return [ '.jpg', '.jpeg' ].includes( path.extname( inputPath ).toLowerCase() );

}

async function decodeJxl( djxlPath, directory, outputName, decodedName ) {

	await runCommand( djxlPath, [ outputName, decodedName ], directory, 'native djxl' );
	return readFile( path.join( directory, decodedName ) );

}

function equalBytes( first, second ) {

	return Buffer.compare( first, second ) === 0;

}

function escapeCell( value ) {

	return String( value ).replaceAll( '|', '\\|' ).replaceAll( /\r?\n/g, ' ' );

}

function printTable( rows ) {

	console.log( '| file | mode | bytes equal | decoded equal |' );
	console.log( '| --- | --- | --- | --- |' );

	for ( const row of rows ) {

		console.log( `| ${ escapeCell( row.file ) } | ${ escapeCell( row.mode ) } | ${ row.bytesEqual } | ${ row.decodedEqual } |` );

	}

}

async function compareMode( { cjxlPath, djxlPath, inputPath, inputBytes, options, mode, jpeg } ) {

	const outputName = 'output.jxl';
	const prepared = await prepareEncode( {
		inputName: inputPath,
		bytes: inputBytes,
		pngBytes: null,
		options,
		outputName,
	} );
	const temporaryDirectory = await mkdtemp( path.join( tmpdir(), 'jxlpress-compare-' ) );

	try {

		const nativeDirectory = path.join( temporaryDirectory, 'native' );
		const wasmDirectory = path.join( temporaryDirectory, 'wasm' );
		const nativeJxl = await runNativeEncode( cjxlPath, nativeDirectory, prepared.files, prepared.args );
		const wasmJxl = await runWasmEncode( prepared.files, prepared.args );
		await mkdir( wasmDirectory, { recursive: true } );
		await writeFile( path.join( wasmDirectory, outputName ), wasmJxl );
		const decodedName = jpeg ? 'decoded.jpg' : 'decoded.png';
		const nativeDecoded = await decodeJxl( djxlPath, nativeDirectory, outputName, decodedName );
		const wasmDecoded = await decodeJxl( djxlPath, wasmDirectory, outputName, decodedName );
		const decoderEqual = equalBytes( nativeDecoded, wasmDecoded );
		const jpegReconstructionEqual = ! jpeg || ( equalBytes( nativeDecoded, inputBytes ) && equalBytes( wasmDecoded, inputBytes ) );

		return {
			file: inputPath,
			mode,
			bytesEqual: equalBytes( nativeJxl, wasmJxl ) ? 'yes' : 'no',
			decodedEqual: decoderEqual && jpegReconstructionEqual ? 'yes' : 'no',
		};

	} finally {

		await rm( temporaryDirectory, { recursive: true, force: true } );

	}

}

async function main() {

	const [ nativeCjxl, nativeDjxl, ...inputPaths ] = process.argv.slice( 2 );
	if ( ! nativeCjxl || ! nativeDjxl || inputPaths.length === 0 ) {

		console.error( 'Usage: node scripts/compare-wasm.mjs <native cjxl> <native djxl> <files...>' );
		process.exitCode = 1;
		return;

	}

	const cjxlPath = commandPath( nativeCjxl );
	const djxlPath = commandPath( nativeDjxl );
	const modes = [
		{ label: 'distance=0', options: { distance: 0 }, mustDecodeEqual: true },
		{ label: 'default', options: {}, mustDecodeEqual: false },
	];
	const rows = [];
	const errors = [];
	let criticalMismatch = false;
	let comparisonFailed = false;

	for ( const inputPath of inputPaths ) {

		let inputBytes;
		try {

			inputBytes = await readFile( inputPath );

		} catch ( error ) {

			for ( const mode of modes ) {

				rows.push( {
					file: inputPath,
					mode: mode.label,
					bytesEqual: 'error',
					decodedEqual: 'error',
				} );

			}

			errors.push( error.message );
			comparisonFailed = true;
			continue;

		}

		const extension = path.extname( inputPath ).toLowerCase();

		if ( browserDecodedExtensions.has( extension ) ) {

			rows.push( {
				file: inputPath,
				mode: 'skipped（ブラウザでデコードする形式）',
				bytesEqual: '—',
				decodedEqual: '—',
			} );
			continue;

		}

		const jpeg = isJpeg( inputPath );

		for ( const mode of modes ) {

			try {

				const row = await compareMode( {
					cjxlPath,
					djxlPath,
					inputPath,
					inputBytes,
					options: mode.options,
					mode: mode.label,
					jpeg,
				} );
				rows.push( row );

				if ( row.decodedEqual === 'no' && ( mode.mustDecodeEqual || jpeg ) ) criticalMismatch = true;

			} catch ( error ) {

				rows.push( {
					file: inputPath,
					mode: mode.label,
					bytesEqual: 'error',
					decodedEqual: 'error',
				} );
				errors.push( `${ inputPath } (${ mode.label }): ${ error.message }` );
				comparisonFailed = true;

			}

		}

	}

	for ( const error of errors ) console.error( error );
	printTable( rows );
	if ( criticalMismatch || comparisonFailed ) process.exitCode = 1;

}

main().catch( ( error ) => {

	console.error( error.message );
	process.exitCode = 1;

} );
