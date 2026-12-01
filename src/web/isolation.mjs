const RELOAD_KEY = 'jxlpress-coi-reloaded';

function clearReloadMark( storage ) {

	try {

		storage?.removeItem( RELOAD_KEY );

	} catch {
		// Storage may be disabled by the browser.
	}

}

export async function ensureIsolation( { isolated, serviceWorker, storage, reload, scriptUrl, timeoutMs = 3000 } ) {

	if ( isolated ) {

		clearReloadMark( storage );
		return 'isolated';

	}

	if ( ! serviceWorker || ! storage ) {

		clearReloadMark( storage );
		return 'unavailable';

	}

	let timeoutId = null;
	try {

		if ( storage.getItem( RELOAD_KEY ) !== null ) {

			clearReloadMark( storage );
			return 'unavailable';

		}

		const ready = await Promise.race( [
			Promise.resolve().then( () => serviceWorker.register( scriptUrl ) ).then( () => serviceWorker.ready ).then( () => true ),
			new Promise( ( resolve ) => {

				timeoutId = setTimeout( () => resolve( false ), timeoutMs );

			} ),
		] );
		if ( timeoutId !== null ) clearTimeout( timeoutId );
		if ( ! ready ) {

			clearReloadMark( storage );
			return 'unavailable';

		}

		storage.setItem( RELOAD_KEY, '1' );
		reload();
		return 'reloading';

	} catch {

		if ( timeoutId !== null ) clearTimeout( timeoutId );
		clearReloadMark( storage );
		return 'unavailable';

	}

}
