'use strict';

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

export function createEngine( tools ) {

	const modulePromises = new Map();

	return {
		async runTool( name, args, files, outputs ) {

			const tool = tools[ name ];
			if ( ! tool ) throw new Error( `Unknown tool: ${ name }` );

			if ( ! modulePromises.has( name ) ) {

				const modulePromise = Promise.resolve().then( () => tool.loadModule() ).catch( ( error ) => {

					if ( modulePromises.get( name ) === modulePromise ) modulePromises.delete( name );
					throw error;

				} );
				modulePromises.set( name, modulePromise );

			}

			const compiledModule = await modulePromises.get( name );
			const output = [];
			let rejectInstantiate;
			const instantiateFailure = new Promise( ( resolve, reject ) => {

				rejectInstantiate = reject;

			} );
			const factoryPromise = tool.factory( {
				print: ( line ) => output.push( String( line ) ),
				printErr: ( line ) => output.push( String( line ) ),
				instantiateWasm( imports, receiveInstance ) {

					Promise.resolve().then( () => WebAssembly.instantiate( compiledModule, imports ) ).then( ( instance ) => {

						receiveInstance( instance, compiledModule );

					} ).catch( rejectInstantiate );

					return {};

				},
			} );
			const module = await Promise.race( [ factoryPromise, instantiateFailure ] );

			const FS = module.FS;
			try {

				FS.mkdir( '/work' );

			} catch ( error ) {

				if ( error.code !== 'EEXIST' ) throw error;

			}

			FS.chdir( '/work' );
			for ( const [ fileName, bytes ] of files ) {

				FS.writeFile( fileName, bytes );

			}

			let code;
			try {

				code = module.callMain( singleThreadArgs( args ) );
				if ( typeof code !== 'number' ) code = 0;

			} catch ( error ) {

				if ( error && error.name === 'ExitStatus' && 'status' in error ) {

					code = error.status;

				} else {

					if ( error && typeof error === 'object' ) error.output = output.join( '\n' );
					throw error;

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
