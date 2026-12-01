'use strict';

export function createLimiter( size ) {

	const concurrency = Math.max( 1, Math.floor( size ) );
	const queue = [];
	let active = 0;

	return ( task ) => new Promise( ( resolve, reject ) => {

		const run = async () => {

			active ++;
			try {

				resolve( await task() );

			} catch ( error ) {

				reject( error );

			} finally {

				active --;
				if ( queue.length > 0 ) queue.shift()();

			}

		};

		if ( active < concurrency ) run();
		else queue.push( run );

	} );

}
