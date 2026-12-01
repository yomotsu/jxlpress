'use strict';

import { t } from '../shared/i18n.mjs';

function beforeRunError( error ) {

	const failure = error && typeof error === 'object' ? error : new Error( String( error ) );
	failure.beforeRun = true;
	return failure;

}

export function threadArgs( args, threads = 0 ) {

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

	const threadCount = Math.max( 0, Math.floor( Number( threads ) || 0 ) );
	result.push( `--num_threads=${ threadCount }` );
	return result;

}

export function createEngine( tools ) {

	const modulePromises = new Map();

	return {
		async runTool( name, args, files, outputs, { threads = 0 } = {} ) {

			const tool = tools[ name ];
			if ( ! tool ) throw new Error( `Unknown tool: ${ name }` );

			let compiledModule = null;
			if ( tool.loadModule && ! modulePromises.has( name ) ) {

				const modulePromise = Promise.resolve().then( () => tool.loadModule() ).catch( ( error ) => {

					if ( modulePromises.get( name ) === modulePromise ) modulePromises.delete( name );
					throw error;

				} );
				modulePromises.set( name, modulePromise );

			}

			if ( tool.loadModule ) {

				try {

					compiledModule = await modulePromises.get( name );

				} catch ( error ) {

					throw beforeRunError( error );

				}

			}
			const output = [];
			let rejectInstantiate;
			const instantiateFailure = new Promise( ( resolve, reject ) => {

				rejectInstantiate = reject;

			} );
			let rejectAbort;
			const abortFailure = new Promise( ( resolve, reject ) => {

				rejectAbort = reject;

			} );
			const factoryOptions = {
				...tool.factoryOptions,
				print: ( line ) => output.push( String( line ) ),
				printErr: ( line ) => output.push( String( line ) ),
				onAbort: ( reason ) => {

					const error = new Error( `Aborted(${ reason })` );
					error.workerFatal = true;
					rejectAbort( error );

				},
			};
			if ( compiledModule ) factoryOptions.instantiateWasm = ( imports, receiveInstance ) => {

				Promise.resolve().then( () => WebAssembly.instantiate( compiledModule, imports ) ).then( ( instance ) => {

					receiveInstance( instance, compiledModule );

				} ).catch( rejectInstantiate );

				return {};

			};
			const factoryPromise = Promise.resolve().then( () => tool.factory( factoryOptions ) );
			const factoryTimeoutMs = tool.factoryTimeoutMs ?? ( tool.factoryOptions?.pthreadWorkerUrl ? 30_000 : 0 );
			let factoryTimeoutId = null;
			const factoryPromises = [ factoryPromise, instantiateFailure, abortFailure ];
			if ( factoryTimeoutMs > 0 ) factoryPromises.push( new Promise( ( resolve, reject ) => {

				factoryTimeoutId = setTimeout( () => {

					const error = new Error( t( 'error.engineStopped' ) );
					error.workerFatal = true;
					reject( error );

				}, factoryTimeoutMs );

			} ) );

			let module;
			try {

				module = await Promise.race( factoryPromises );

			} catch ( error ) {

				throw beforeRunError( error );

			} finally {

				if ( factoryTimeoutId !== null ) clearTimeout( factoryTimeoutId );

			}

			let FS;
			try {

				FS = module.FS;
				try {

					FS.mkdir( '/work' );

				} catch ( error ) {

					if ( error.code !== 'EEXIST' ) throw error;

				}

				FS.chdir( '/work' );
				for ( const [ fileName, bytes ] of files ) {

					FS.writeFile( fileName, bytes );

				}

			} catch ( error ) {

				throw beforeRunError( error );

			}

			let code;
			try {

				code = module.callMain( threadArgs( args, threads ) );
				if ( typeof code !== 'number' ) code = 0;

			} catch ( error ) {

				if ( error && error.name === 'ExitStatus' && 'status' in error ) {

					code = error.status;

				} else {

					const fatalError = error && typeof error === 'object' ? error : new Error( String( error ) );
					fatalError.output = output.join( '\n' );
					fatalError.workerFatal = true;
					throw fatalError;

				}

			}

			const resultFiles = new Map();
			for ( const fileName of outputs ) {

				const filePath = fileName.startsWith( '/' ) ? fileName : `/work/${ fileName }`;
				if ( FS.analyzePath( filePath ).exists ) resultFiles.set( fileName, FS.readFile( filePath ) );

			}

			return { code, output: output.join( '\n' ), files: resultFiles };

		},
	};

}
