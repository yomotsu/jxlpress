'use strict';

import { getFile } from './file-registry.mjs';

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

	return async ( job ) => {

		const file = getFile( job.input );
		const inputSize = file.size;

		try {

			const bytes = new Uint8Array( await file.arrayBuffer() );
			const response = await pool.run( job.id, {
				type: 'convert',
				locale: job.locale,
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
