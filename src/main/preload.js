'use strict';

const { contextBridge, ipcRenderer, webUtils } = require( 'electron' );
const localeArgument = process.argv.find( ( argument ) => argument.startsWith( '--jxlpress-locale=' ) );
const locale = localeArgument === '--jxlpress-locale=ja' ? 'ja' : 'en';

contextBridge.exposeInMainWorld( 'api', {
	locale,
	features: {
		outputModes: [ 'folder', 'same' ],
		conflictOption: true,
		threadsOption: true,
		updateCheck: true,
		zip: false,
		dropEntries: false,
		revealIcon: '↗',
		webNotice: false,
		concurrency: null,
	},
	appInfo: () => ipcRenderer.invoke( 'app:info' ),
	checkUpdate: () => ipcRenderer.invoke( 'update:check' ),
	openRelease: ( url ) => ipcRenderer.invoke( 'update:open', url ),
	add: ( position ) => ipcRenderer.invoke( 'dialog:add', position ),
	readClipboard: () => ipcRenderer.invoke( 'clipboard:read' ),
	addRecent: ( paths ) => ipcRenderer.invoke( 'files:add-recent', paths ),
	editPaste: () => ipcRenderer.invoke( 'edit:paste' ),
	editSelectAll: () => ipcRenderer.invoke( 'edit:select-all' ),
	onMenuCommand: ( callback ) => {

		const listener = ( event, command, value ) => callback( command, value );
		ipcRenderer.on( 'menu:command', listener );
		return () => ipcRenderer.removeListener( 'menu:command', listener );

	},
	findCjxl: () => ipcRenderer.invoke( 'cjxl:find' ),
	defaultOptions: () => ipcRenderer.invoke( 'options:defaults' ),
	expandPaths: ( paths ) => ipcRenderer.invoke( 'files:expand', paths ),
	pathsFromDrop: async ( files ) => files.map( ( file ) => webUtils.getPathForFile( file ) ).filter( Boolean ),
	readFile: ( filePath ) => ipcRenderer.invoke( 'files:read', filePath ),
	thumbnail: ( filePath ) => ipcRenderer.invoke( 'thumbnail', filePath ),
	open: ( kind ) => ipcRenderer.invoke( 'dialog:open', kind ),
	convert: ( job ) => ipcRenderer.invoke( 'convert', job ),
	preview: ( job ) => ipcRenderer.invoke( 'preview', job ),
	cancel: ( ids ) => ipcRenderer.invoke( 'convert:cancel', ids ),
	discard: async () => {},
	reveal: ( filePath ) => ipcRenderer.invoke( 'shell:reveal', filePath ),
	cpus: () => ipcRenderer.invoke( 'system:cpus' ),
	desktopPath: () => ipcRenderer.invoke( 'system:desktop' ),
	platform: process.platform,
} );
