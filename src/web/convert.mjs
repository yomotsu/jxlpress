'use strict';

import { getFile } from './file-registry.mjs';

const DIRECTORY_PERMISSION_MESSAGE = '出力先フォルダを選択してください。';

function result( status, inputSize, values = {} ) {

	return {
		status,
		output: null,
		inputSize,
		outputSize: null,
		elapsed: null,
		log: '',
		command: '',
		message: '',
		revealable: false,
		...values,
	};

}

export function createConvert( { pool, store } ) {

	let permissionPromise = null;
	const ensureDirectoryPermission = () => {

		if ( permissionPromise ) return permissionPromise;
		let check;
		try {

			check = Promise.resolve( store.ensureDirectoryPermission() );

		} catch {

			check = Promise.resolve( false );

		}
		permissionPromise = check.catch( () => false ).finally( () => permissionPromise = null );
		return permissionPromise;

	};

	return async ( job ) => {

		const file = getFile( job.input );
		const inputSize = file.size;
		if ( job.outputMode === 'folder' && ! await ensureDirectoryPermission() ) {

			return result( 'error', inputSize, { message: DIRECTORY_PERMISSION_MESSAGE } );

		}

		try {

			const bytes = new Uint8Array( await file.arrayBuffer() );
			const response = await pool.run( job.id, {
				type: 'convert',
				inputName: job.input,
				bytes,
				pngBytes: job.pngBytes || null,
				options: job.options || {},
			}, [ bytes.buffer ] );

			if ( response.status !== 'done' ) {

				return result( response.status, inputSize, {
					message: response.message || '',
					log: response.log || '',
					command: response.command || '',
					elapsed: response.elapsed ?? null,
				} );

			}

			if ( job.outputMode === 'folder' ) {

				const saved = await store.writeToDirectory( file.name, response.bytes, job.conflict );
				if ( saved.status === 'skipped' ) return result( 'skipped', inputSize, { message: 'Output already exists' } );
				return result( 'done', inputSize, {
					output: saved.output,
					outputSize: response.bytes.length,
					elapsed: response.elapsed ?? null,
					log: response.log || '',
					command: response.command || '',
					revealable: false,
				} );

			}

			const output = store.storeResult( job.input, response.bytes );
			return result( 'done', inputSize, {
				output,
				outputSize: response.bytes.length,
				elapsed: response.elapsed ?? null,
				log: response.log || '',
				command: response.command || '',
				revealable: true,
			} );

		} catch ( error ) {

			return result( 'error', inputSize, {
				message: error && error.message ? error.message : String( error ),
				log: error && error.output ? error.output : '',
				command: error && error.command ? error.command : '',
			} );

		}

	};

}
