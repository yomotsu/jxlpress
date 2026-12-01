'use strict';

export function threadPlan( cores, isolated ) {

	const availableCores = Number.isFinite( cores ) && cores > 0 ? Math.floor( cores ) : 2;
	if ( ! isolated ) return { concurrency: Math.min( 4, Math.max( 1, availableCores - 1 ) ), threads: 0 };

	const concurrency = availableCores >= 4 ? 2 : 1;
	const threads = Math.max( 1, Math.min( 8, Math.floor( availableCores / concurrency ) ) );
	return { concurrency, threads };

}

export function usesThreadedEngine( threads, isolated ) {

	return isolated && Math.max( 0, Math.floor( Number( threads ) || 0 ) ) > 0;

}
