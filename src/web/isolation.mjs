const RELOAD_KEY = 'jxlpress-coi-reloaded';

function clearReloadMark( storage ) {

	try {

		storage?.removeItem( RELOAD_KEY );

	} catch {
		// Storage may be disabled by the browser.
	}

}

export async function ensureIsolation( { isolated, serviceWorker, storage, reload, scriptUrl } ) {

	if ( isolated ) {

		clearReloadMark( storage );
		return 'isolated';

	}

	if ( ! serviceWorker || ! storage ) {

		clearReloadMark( storage );
		return 'unavailable';

	}

	try {

		if ( storage.getItem( RELOAD_KEY ) !== null ) {

			clearReloadMark( storage );
			return 'unavailable';

		}

		await serviceWorker.register( scriptUrl );
		await serviceWorker.ready;
		storage.setItem( RELOAD_KEY, '1' );
		reload();
		return 'reloading';

	} catch {

		clearReloadMark( storage );
		return 'unavailable';

	}

}
