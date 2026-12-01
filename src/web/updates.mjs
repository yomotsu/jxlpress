const activationListeners = new WeakMap();

export async function checkForWaitingWorker( registration, { timeoutMs = 60000 } = {} ) {

	if ( ! registration ) return false;

	try {

		await registration.update();

	} catch {

		return false;

	}

	if ( registration.waiting ) return true;
	const installing = registration.installing;
	if ( ! installing ) return false;
	if ( installing.state === 'installed' ) return true;
	if ( installing.state === 'redundant' ) return false;
	if ( typeof installing.addEventListener !== 'function' ) return false;

	return new Promise( ( resolve ) => {

		let timeoutId = null;
		let settled = false;
		const finish = ( result ) => {

			if ( settled ) return;
			settled = true;
			if ( timeoutId !== null ) clearTimeout( timeoutId );
			installing.removeEventListener?.( 'statechange', onStateChange );
			resolve( result );

		};
		const onStateChange = () => {

			if ( installing.state === 'installed' ) finish( true );
			else if ( installing.state === 'redundant' ) finish( false );

		};

		installing.addEventListener( 'statechange', onStateChange );
		timeoutId = setTimeout( () => finish( false ), timeoutMs );
		onStateChange();

	} );

}

export function activateWaitingWorker( registration, { serviceWorker, reload } = {} ) {

	const waiting = registration?.waiting;
	if ( ! waiting || waiting.state === 'redundant' || ! serviceWorker || typeof serviceWorker.addEventListener !== 'function' || typeof reload !== 'function' ) return false;
	if ( activationListeners.has( serviceWorker ) ) return true;

	let reloaded = false;
	const finish = () => {

		if ( reloaded ) return;
		reloaded = true;
		serviceWorker.removeEventListener?.( 'controllerchange', onControllerChange );
		waiting.removeEventListener?.( 'statechange', onWaitingStateChange );
		activationListeners.delete( serviceWorker );
		reload();

	};
	const onControllerChange = () => {

		finish();

	};
	const onWaitingStateChange = () => {

		if ( waiting.state === 'redundant' ) finish();

	};

	try {

		activationListeners.set( serviceWorker, onControllerChange );
		serviceWorker.addEventListener( 'controllerchange', onControllerChange );
		waiting.addEventListener?.( 'statechange', onWaitingStateChange );
		waiting.postMessage( 'skip-waiting' );
		return true;

	} catch {

		serviceWorker.removeEventListener?.( 'controllerchange', onControllerChange );
		waiting.removeEventListener?.( 'statechange', onWaitingStateChange );
		activationListeners.delete( serviceWorker );
		return false;

	}

}
