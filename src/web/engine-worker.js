import createCjxl from '../../vendor/cjxl/wasm/cjxl.mjs';
import cjxlWasmUrl from '../../vendor/cjxl/wasm/cjxl.wasm?url';
import createDjxl from '../../vendor/cjxl/wasm/djxl.mjs';
import djxlWasmUrl from '../../vendor/cjxl/wasm/djxl.wasm?url';
import { createEngine } from './engine.mjs';
import { handleMessage } from './engine-jobs.mjs';

const engine = createEngine( {
	cjxl: {
		factory: createCjxl,
		loadModule: () => WebAssembly.compileStreaming( fetch( cjxlWasmUrl ) ),
	},
	djxl: {
		factory: createDjxl,
		loadModule: () => WebAssembly.compileStreaming( fetch( djxlWasmUrl ) ),
	},
} );

self.onmessage = async ( event ) => {

	const response = await handleMessage( event.data, engine );
	const transfer = [];
	if ( response.bytes instanceof Uint8Array ) transfer.push( response.bytes.buffer );
	if ( response.pngBytes instanceof Uint8Array ) transfer.push( response.pngBytes.buffer );
	self.postMessage( response, transfer );

};
