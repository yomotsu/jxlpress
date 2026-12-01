'use strict';

function withoutBeforeRun( response ) {

	if ( ! response || typeof response !== 'object' ) return response;
	const { beforeRun, ...result } = response;
	return result;

}

function markThreadsUnavailable( error ) {

	const failure = error && typeof error === 'object' ? error : new Error( String( error ) );
	failure.threadsUnavailable = true;
	return failure;

}

export async function runWithThreadFallback( message, threaded, getEngine, execute ) {

	const runSingleThread = async () => {

		try {

			const engine = await getEngine( message.baseUrl, false );
			const response = await execute( { ...message, threads: 0 }, engine );
			return { ...withoutBeforeRun( response ), threadsUnavailable: true };

		} catch ( error ) {

			throw markThreadsUnavailable( error );

		}

	};

	if ( ! threaded ) {

		const engine = await getEngine( message.baseUrl, false );
		return withoutBeforeRun( await execute( { ...message, threads: 0 }, engine ) );

	}

	let engine;
	try {

		engine = await getEngine( message.baseUrl, true );

	} catch {

		return runSingleThread();

	}

	try {

		const response = await execute( message, engine );
		if ( response && response.beforeRun === true ) return runSingleThread();
		return withoutBeforeRun( response );

	} catch ( error ) {

		if ( error && error.beforeRun === true ) return runSingleThread();
		throw error;

	}

}
