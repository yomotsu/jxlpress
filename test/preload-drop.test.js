'use strict';

const test = require( 'node:test' );
const assert = require( 'node:assert/strict' );
const Module = require( 'node:module' );

let exposedApi;
const electron = {
	contextBridge: {
		exposeInMainWorld: ( name, api ) => {
			assert.equal( name, 'api' );
			exposedApi = api;
		},
	},
	ipcRenderer: {
		invoke: async () => undefined,
		on: () => {},
		removeListener: () => {},
	},
	webUtils: {
		getPathForFile: ( file ) => file.path,
	},
};
const originalLoad = Module._load;
Module._load = function ( request, ...args ) {
	if ( request === 'electron' ) return electron;
	return originalLoad.call( this, request, ...args );
};

try {
	require( '../src/main/preload.js' );
} finally {
	Module._load = originalLoad;
}

test( 'pathsFromDrop maps renderer file arrays to native paths', async () => {
	const files = [ { path: '/tmp/one.png' }, { path: '' }, {} ];

	assert.deepEqual( await exposedApi.pathsFromDrop( files, null ), [ '/tmp/one.png' ] );
	assert.equal( exposedApi.features.dropEntries, false );
} );
