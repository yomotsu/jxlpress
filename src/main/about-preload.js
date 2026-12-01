'use strict';

const { contextBridge, ipcRenderer } = require( 'electron' );
const localeArgument = process.argv.find( ( argument ) => argument.startsWith( '--jxlpress-locale=' ) );
const locale = localeArgument === '--jxlpress-locale=ja' ? 'ja' : 'en';

contextBridge.exposeInMainWorld( 'api', {
	locale,
	appInfo: () => ipcRenderer.invoke( 'app:info' ),
	openLicenses: () => ipcRenderer.invoke( 'licenses:open' ),
	openRepository: () => ipcRenderer.invoke( 'about:repository' ),
} );
