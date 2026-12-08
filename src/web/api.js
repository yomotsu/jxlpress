import cjxlWasmUrl from '../../vendor/cjxl/wasm/cjxl.wasm?url';
import djxlWasmUrl from '../../vendor/cjxl/wasm/djxl.wasm?url';
import { getLocale, setLocale, t } from '../shared/i18n.mjs';
import { DEFAULT_OPTIONS } from '../shared/cjxl-args.mjs';
import { webLocale } from './locale.mjs';
import { WEB_EXTENSIONS, registerFiles, filesFromDrop, getFile } from './file-registry.mjs';
import { createLimiter } from './limit.mjs';
import { WorkerPool } from './worker-pool.mjs';
import { createConvert } from './convert.mjs';
import { threadPlan } from './thread-plan.mjs';
import { createEngineResourceLoader, loadEngineResourcesWithFallback } from './engine-resources.mjs';
import { createZip } from './zip.mjs';
import { discard, download, storeResult, zipEntries } from './output-store.mjs';
import { ensureIsolation } from './isolation.mjs';
import { activateWaitingWorker, checkForWaitingWorker } from './updates.mjs';

let isolationStorage = null;

try {

	isolationStorage = sessionStorage;

} catch {
	// Storage may be disabled by the browser.
}

let serviceWorker = null;

try {

	serviceWorker = navigator.serviceWorker;

} catch {
	// Service workers may be unavailable in the current context.
}

let lastServiceWorkerController = serviceWorker?.controller || null;
let updateActivationRequested = false;
let updateWasAdvertised = false;

if ( serviceWorker ) serviceWorker.addEventListener( 'controllerchange', () => {

	const controller = serviceWorker.controller;
	if ( controller === lastServiceWorkerController ) return;
	const hadController = Boolean( lastServiceWorkerController );
	lastServiceWorkerController = controller;
	if ( ! hadController || updateActivationRequested ) {
		updateActivationRequested = false;
		return;
	}

	updateWasAdvertised = true;
	window.dispatchEvent( new CustomEvent( 'jxlpress:update-available' ) );

} );

const isDevelopment = import.meta.env.DEV;
const isolated = ! isDevelopment && globalThis.crossOriginIsolated === true;
const isolationStatus = isDevelopment ? 'unavailable' : await ensureIsolation( {
	isolated,
	serviceWorker,
	storage: isolationStorage,
	reload: () => location.reload(),
	scriptUrl: new URL( 'coi-sw.js', document.baseURI ),
} );

if ( isolationStatus === 'reloading' ) await new Promise( () => {} );

setLocale( webLocale( location.search, navigator.languages ) );

const TEXT_ENTRY_SELECTOR = 'textarea, input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=button])';
let threadSettings = threadPlan( navigator.hardwareConcurrency, isolated );
// In dev, Vite serves the renderer root at '/', so document.baseURI resolves there. In builds, base: './' keeps it relative to the deployed page, including GitHub Pages subpaths.
const workerBaseUrl = new URL( './', document.baseURI ).href;
const appVersion = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '';

function versionedResourceUrl( path ) {

	const url = new URL( path, workerBaseUrl );
	if ( appVersion ) url.searchParams.set( 'v', appVersion );
	return url.href;

}

const loadEngineResources = createEngineResourceLoader( {
	singleThreadWasm: { cjxl: cjxlWasmUrl, djxl: djxlWasmUrl },
	threadedWasm: {
		cjxl: versionedResourceUrl( 'wasm-mt/cjxl.wasm' ),
		djxl: versionedResourceUrl( 'wasm-mt/djxl.wasm' ),
	},
	threadedGlue: {
		cjxl: versionedResourceUrl( 'wasm-mt/cjxl.js' ),
		djxl: versionedResourceUrl( 'wasm-mt/djxl.js' ),
	},
} );

const features = {
	outputModes: [ 'download' ],
	conflictOption: false,
	threadsOption: false,
	updateCheck: ! isDevelopment && Boolean( serviceWorker ),
	zip: true,
	revealTitle: t( 'row.download' ),
	revealIcon: '↓',
	webNotice: true,
	concurrency: threadSettings.concurrency,
	dropEntries: true,
	emptySubtitleKey: 'empty.subtitleWeb',
	desktopSpeedKey: threadSettings.threads > 0 ? 'webNotice.desktopSpeedThreaded' : 'webNotice.desktopSpeed',
};

function useSingleThreadEngine() {

	if ( threadSettings.threads === 0 ) return;
	threadSettings = threadPlan( navigator.hardwareConcurrency, false );
	features.desktopSpeedKey = 'webNotice.desktopSpeed';
	window.dispatchEvent( new Event( 'jxlpress:threads-unavailable' ) );

}

const acceptedExtensions = WEB_EXTENSIONS;
const convertStore = { storeResult };
let convertPool = null;
let previewPool = null;
let thumbnailPool = null;
let convertFunction = null;
const pendingEngineJobs = new Map();
const limitThumbnail = createLimiter( 4 );
let previewSerial = 0;
let thumbnailSerial = 0;
let clipboardFiles = [];
let clipboardSerial = 0;

function createPool( size ) {

	return new WorkerPool( () => new Worker( new URL( './engine-worker.js', import.meta.url ), { type: 'module' } ), size, ( request ) => loadEngineResources( request.message, false ) );

}

function engineResourceError( error ) {

	const message = error && error.message ? error.message : String( error );
	if ( ( error && error.name === 'RangeError' ) || /RangeError|memory|Aborted\(OOM\)/i.test( message ) ) return new Error( t( 'error.memory' ) );
	return error && typeof error === 'object' ? error : new Error( message );

}

async function runEngineJob( pool, id, message, transfer, threads ) {

	let cancelJob;
	const job = { cancelled: false };
	const cancelled = new Promise( ( resolve ) => {

		cancelJob = () => {
			job.cancelled = true;
			resolve( { status: 'cancelled' } );
		};

	} );
	job.cancel = cancelJob;
	pendingEngineJobs.set( id, job );
	try {
		return await Promise.race( [ runEngineJobRequest( pool, id, message, transfer, threads, job ), cancelled ] );
	} finally {
		if ( pendingEngineJobs.get( id ) === job ) pendingEngineJobs.delete( id );
	}

}

async function runEngineJobRequest( pool, id, message, transfer, threads, job ) {

	let loaded;
	try {

		loaded = await loadEngineResourcesWithFallback( loadEngineResources, message, threads > 0, useSingleThreadEngine );

	} catch ( error ) {

		throw engineResourceError( error );

	}
	const requestThreads = loaded.threaded ? threads : 0;
	if ( job.cancelled ) return { status: 'cancelled' };

	const response = await pool.run( id, {
		...message,
		threads: requestThreads,
		baseUrl: workerBaseUrl,
		engineResources: loaded.resources,
	}, transfer );
	return loaded.threadsUnavailable ? { ...response, threadsUnavailable: true } : response;

}

function cancelEngineJobs( ids ) {

	for ( const id of ids ) {
		const job = pendingEngineJobs.get( id );
		if ( job ) job.cancel();
	}
	for ( const pool of [ convertPool, previewPool, thumbnailPool ] ) if ( pool ) pool.cancel( ids );

}

function getConvertPool() {

	if ( ! convertPool ) convertPool = createPool( features.concurrency );
	return convertPool;

}

function getPreviewPool() {

	if ( ! previewPool ) previewPool = createPool( 1 );
	return previewPool;

}

function getThumbnailPool() {

	if ( ! thumbnailPool ) thumbnailPool = createPool( 4 );
	return thumbnailPool;

}

function getConvertFunction() {

	if ( ! convertFunction ) {

		const pool = getConvertPool();
		const requestPool = {
			run( id, message, transfer ) {

				return runEngineJob( pool, id, message, transfer, threadSettings.threads ).then( ( response ) => {

					if ( response && response.threadsUnavailable ) useSingleThreadEngine();
					return response;

				} );

			},
		};
		convertFunction = createConvert( { pool: requestPool, store: convertStore } );

	}
	return convertFunction;

}

function registeredInfo( path ) {

	const file = getFile( path );
	const relativePath = path.slice( path.indexOf( '/' ) + 1 );
	const separator = relativePath.lastIndexOf( '/' );
	return { path, size: file.size, displayDir: separator < 0 ? '' : relativePath.slice( 0, separator ) };

}

function downloadBlob( blob, name ) {

	const url = URL.createObjectURL( blob );
	const anchor = document.createElement( 'a' );
	anchor.href = url;
	anchor.download = name;
	document.body.append( anchor );
	anchor.click();
	anchor.remove();
	setTimeout( () => URL.revokeObjectURL( url ), 1000 );

}

// Also used as the folder inside the ZIP, so extracting it does not scatter files.
function zipBaseName() {

	const date = new Date();
	const pad = ( value ) => String( value ).padStart( 2, '0' );
	const timestamp = `${ date.getFullYear() }${ pad( date.getMonth() + 1 ) }${ pad( date.getDate() ) }-${ pad( date.getHours() ) }${ pad( date.getMinutes() ) }${ pad( date.getSeconds() ) }`;
	return `jxlpress-${ timestamp }`;

}

function textEntryTarget( target ) {

	return target instanceof Element && target.matches( TEXT_ENTRY_SELECTOR );

}

function imageFilesFromPaste( event ) {

	const items = event.clipboardData && event.clipboardData.items ? [ ...event.clipboardData.items ] : [];
	const itemFiles = items.filter( ( item ) => item.kind === 'file' && item.type.startsWith( 'image/' ) ).map( ( item ) => item.getAsFile() ).filter( Boolean );
	if ( itemFiles.length > 0 ) return itemFiles;
	return [ ...( event.clipboardData && event.clipboardData.files || [] ) ].filter( ( file ) => file.type.startsWith( 'image/' ) );

}

function menuCommandFor( event ) {

	if ( textEntryTarget( event.target ) ) return null;
	const commandKey = event.metaKey || event.ctrlKey;
	if ( ! commandKey ) return null;
	const key = event.key.toLowerCase();
	if ( key === 'o' ) return 'add';
	if ( key === 'a' ) return 'select-all';
	if ( key === 'backspace' && event.shiftKey ) return 'remove-all';
	if ( key === 'backspace' || key === 'delete' ) return 'remove-selected';
	return null;

}

const api = {
	features,
	async appInfo() {

		return { name: 'JXLPress Web', version: typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '' };

	},
	async checkUpdate() {

		if ( ! serviceWorker || ! serviceWorker.controller ) return { status: 'latest' };

		try {

			const registration = await serviceWorker.getRegistration();
			if ( await checkForWaitingWorker( registration ) ) {

				updateWasAdvertised = true;
				return { status: 'available', version: '', url: '' };

			}

		} catch {

			// Offline or unavailable: say nothing.

		}

		return { status: 'latest' };

	},
	async openRelease() {

		if ( ! serviceWorker ) return false;

		try {

			const registration = await serviceWorker.getRegistration();
			if ( ! registration?.waiting || registration.waiting.state === 'redundant' ) {

				if ( updateWasAdvertised ) {

					location.reload();
					return true;

				}

				return false;

			}

			updateActivationRequested = true;
			const activated = activateWaitingWorker( registration, { serviceWorker, reload: () => location.reload() } );
			if ( ! activated ) {

				updateActivationRequested = false;
				if ( updateWasAdvertised && ( ! registration?.waiting || registration.waiting.state === 'redundant' ) ) {

					location.reload();
					return true;

				}

			}
			return activated;

		} catch {

			return false;

		}

	},
	async add() {

		return new Promise( ( resolve ) => {

			const input = document.createElement( 'input' );
			input.type = 'file';
			input.multiple = true;
			input.accept = acceptedExtensions.join( ',' );
			input.hidden = true;
			document.body.append( input );
			let settled = false;
			let focusTimeout = null;
			const supportsCancel = 'oncancel' in input;

			const finish = ( paths ) => {

				if ( settled ) return;
				settled = true;
				if ( focusTimeout !== null ) clearTimeout( focusTimeout );
				window.removeEventListener( 'focus', onFocus );
				input.removeEventListener( 'change', onChange );
				input.removeEventListener( 'cancel', onCancel );
				input.remove();
				resolve( paths );

			};
			const onChange = () => finish( registerFiles( [ ...input.files ] ).map( ( file ) => file.path ) );
			const onCancel = () => finish( [] );
			const onFocus = () => {

				focusTimeout = setTimeout( () => {

					if ( ! settled ) finish( input.files && input.files.length ? registerFiles( [ ...input.files ] ).map( ( file ) => file.path ) : [] );

				}, 500 );

			};

			input.addEventListener( 'change', onChange, { once: true } );
			input.addEventListener( 'cancel', onCancel, { once: true } );
			if ( ! supportsCancel ) window.addEventListener( 'focus', onFocus, { once: true } );
			input.click();

		} );

	},
	async readClipboard() {

		const copiedFiles = clipboardFiles;
		clipboardFiles = [];
		const files = copiedFiles.map( ( file ) => {

			if ( file.name !== 'image.png' ) return file;
			clipboardSerial ++;
			return new File( [ file ], `clipboard-${ clipboardSerial }.png`, { type: file.type, lastModified: file.lastModified } );

		} );
		return { paths: registerFiles( files ).map( ( file ) => file.path ), fromClipboard: false };

	},
	async addRecent() {},
	async editPaste() {},
	async editSelectAll() {},
	onMenuCommand( callback ) {

		const onKeydown = ( event ) => {

			const command = menuCommandFor( event );
			if ( ! command ) return;
			event.preventDefault();
			callback( command );

		};
		const onPaste = ( event ) => {

			clipboardFiles = imageFilesFromPaste( event );
			if ( clipboardFiles.length > 0 ) callback( 'paste' );

		};

		window.addEventListener( 'keydown', onKeydown );
		window.addEventListener( 'paste', onPaste );
		return () => {

			window.removeEventListener( 'keydown', onKeydown );
			window.removeEventListener( 'paste', onPaste );

		};

	},
	async findCjxl() {

		try {

			const [ cjxlResponse, djxlResponse ] = await Promise.all( [ fetch( cjxlWasmUrl ), fetch( djxlWasmUrl ) ] );
			const responses = [ cjxlResponse, djxlResponse ];
			if ( ! cjxlResponse.ok || ! djxlResponse.ok ) {

				await Promise.allSettled( responses.map( ( response ) => response.body?.cancel() ) );
				return null;

			}
			await Promise.allSettled( responses.map( ( response ) => response.body?.cancel() ) );
			return { path: 'cjxl.wasm', djxlPath: 'djxl.wasm' };

		} catch {

			return null;

		}

	},
	async defaultOptions() {

		return { ...DEFAULT_OPTIONS };

	},
	async expandPaths( paths ) {

		return paths.map( registeredInfo );

	},
	async pathsFromDrop( files, entries ) {

		return ( await filesFromDrop( files, entries ) ).map( ( file ) => file.path );

	},
	async readFile( path ) {

		return new Uint8Array( await getFile( path ).arrayBuffer() );

	},
	async thumbnail( path ) {

		return limitThumbnail( async () => {

			const file = getFile( path );
			const bytes = new Uint8Array( await file.arrayBuffer() );
			const id = `thumbnail-${ ++ thumbnailSerial }`;
			let response;
			try {

				response = await runEngineJob( getThumbnailPool(), id, { type: 'thumbnail', locale: getLocale(), inputName: path, bytes, size: 160 }, [ bytes.buffer ], 0 );

			} catch {

				return null;

			}
			return response.status === 'done' ? { dataUrl: response.dataUrl, width: response.width, height: response.height } : null;

		} );

	},
	async open() {

		return [];

	},
	async convert( job ) {

		return getConvertFunction()( { ...job, locale: getLocale() } );

	},
	async preview( job ) {

		const pool = getPreviewPool();
		const request = ++ previewSerial;
		cancelEngineJobs( [ 'preview' ] );
		try {

			const file = getFile( job.input );
			const bytes = new Uint8Array( await file.arrayBuffer() );
			if ( request !== previewSerial ) return { status: 'cancelled' };
			const response = await runEngineJob( pool, 'preview', {
				type: 'preview',
				locale: getLocale(),
				inputName: job.input,
				bytes,
				pngBytes: job.pngBytes || null,
				options: job.options || {},
			}, [ bytes.buffer ], threadSettings.threads );
			if ( response && response.threadsUnavailable ) useSingleThreadEngine();
			if ( response.status !== 'done' ) return response.status === 'cancelled' ? { status: 'cancelled' } : response;
			return {
				status: 'done',
				inputSize: file.size,
				outputSize: response.jxlSize,
				elapsed: response.elapsed,
				command: response.command,
				pngBytes: response.pngBytes,
			};

		} catch ( error ) {

			return { status: 'error', message: error && error.message ? error.message : String( error ) };

		}

	},
	async cancel( ids ) {

		cancelEngineJobs( ids );

	},
	async discard( ids ) {

		discard( ids );

	},
	async reveal( output ) {

		download( output );

	},
	async saveZip( ids ) {

		const entries = zipEntries( ids );
		if ( entries.length === 0 ) return;
		const baseName = zipBaseName();
		const folderEntries = entries.map( ( entry ) => ( { ...entry, name: `${ baseName }/${ entry.name }` } ) );
		downloadBlob( createZip( folderEntries ), `${ baseName }.zip` );

	},
	async cpus() {

		return navigator.hardwareConcurrency;

	},
	async desktopPath() {

		return '';

	},
	platform: 'web',
};

window.api = api;
window.api.locale = getLocale();
window.addEventListener( 'jxlpress:initialized', () => {

	if ( serviceWorker && serviceWorker.controller ) serviceWorker.controller.postMessage( 'precache' );

}, { once: true } );
