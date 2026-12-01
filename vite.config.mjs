import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { cacheVersion, precacheEntries, renderServiceWorker } from './src/web/precache.mjs';

const repoRoot = dirname( fileURLToPath( import.meta.url ) );
const rendererRoot = resolve( repoRoot, 'src/renderer' );
const packageJson = JSON.parse( readFileSync( resolve( repoRoot, 'package.json' ), 'utf8' ) );
const wasmDirectory = resolve( repoRoot, 'vendor/cjxl/wasm' );
const wasmMtDirectory = resolve( repoRoot, 'vendor/cjxl/wasm-mt' );
const webEntry = resolve( repoRoot, 'src/web/main.js' );
const requiredWasmFiles = [ 'cjxl.mjs', 'cjxl.wasm', 'djxl.mjs', 'djxl.wasm' ];
const requiredMtWasmFiles = [ 'cjxl.js', 'cjxl.wasm', 'djxl.js', 'djxl.wasm' ];
const nodeModuleShimId = '\0jxlpress-node-module-shim';

function listFiles( directory, relativeDirectory = '' ) {

	return readdirSync( directory, { withFileTypes: true } ).flatMap( ( entry ) => {

		const relativePath = relativeDirectory ? `${ relativeDirectory }/${ entry.name }` : entry.name;
		const filePath = resolve( directory, entry.name );
		if ( entry.isDirectory() ) return listFiles( filePath, relativePath );
		if ( entry.isFile() ) return [ relativePath ];
		return [];

	} ).sort();

}

function replaceRequired( html, target, replacement, description ) {

	if ( ! html.includes( target ) ) {
		throw new Error( `Could not replace ${ description } in renderer index.html.` );
	}

	return html.replace( target, replacement );

}

function nodeModuleShimPlugin() {

	return {
		name: 'jxlpress-browser-node-module-shim',
		enforce: 'pre',
		resolveId( source ) {

			if ( source === 'node:module' ) return nodeModuleShimId;

		},
		load( id ) {

			if ( id !== nodeModuleShimId ) return;
			return "export function createRequire() { throw new Error( 'Node.js modules are unavailable in the browser.' ); }";

		},
	};

}

function webBuildPlugin() {

	let outputDirectory;
	let isServe;

	return {
		name: 'jxlpress-web-build-files',
		configResolved( config ) {

			outputDirectory = resolve( config.root, config.build.outDir );
			isServe = config.command === 'serve';

		},
		buildStart() {

			const missingFiles = requiredWasmFiles.filter( ( file ) => ! existsSync( resolve( wasmDirectory, file ) ) );
			if ( missingFiles.length > 0 ) {

				this.error( `Missing WebAssembly engine files: ${ missingFiles.join( ', ' ) }. Run npm run build-cjxl-wasm first.` );

			}

			const missingMtFiles = requiredMtWasmFiles.filter( ( file ) => ! existsSync( resolve( wasmMtDirectory, file ) ) );
			if ( missingMtFiles.length > 0 ) {

				this.error( `Missing threaded WebAssembly engine files in vendor/cjxl/wasm-mt: ${ missingMtFiles.join( ', ' ) }. Run npm run build-cjxl-wasm first.` );

			}

			const unpatchedMtFiles = [ 'cjxl.js', 'djxl.js' ].filter( ( file ) => ! readFileSync( resolve( wasmMtDirectory, file ), 'utf8' ).includes( 'pthreadWorkerUrl' ) );
			if ( unpatchedMtFiles.length > 0 ) {

				this.error( 'Threaded WebAssembly glue is not patched. Run npm run build-cjxl-wasm again.' );

			}

		},
		configureServer( server ) {

			server.middlewares.use( '/wasm-mt', ( request, response, next ) => {

				const fileName = ( request.url || '/' ).split( '?' )[ 0 ].replace( /^\/+/, '' );
				if ( ! requiredMtWasmFiles.includes( fileName ) ) {

					next();
					return;

				}

				const filePath = resolve( wasmMtDirectory, fileName );
				if ( ! existsSync( filePath ) ) {

					response.statusCode = 404;
					response.end();
					return;

				}

				response.setHeader( 'Content-Type', fileName.endsWith( '.wasm' ) ? 'application/wasm' : 'text/javascript' );
				response.end( readFileSync( filePath ) );

			} );

		},
		transformIndexHtml: {
			order: 'pre',
			handler( html ) {

				const webEntryPath = webEntry.replace( /\\/g, '/' ).replace( /^\/+/, '' );
				const webEntryUrl = isServe ? `/@fs/${ webEntryPath }` : '../web/main.js';
				let transformedHtml = replaceRequired(
					html,
					'<script type="module" src="renderer.js"></script>',
					`<script type="module" src="${ webEntryUrl }"></script>`,
					'the renderer script entry'
				);
				transformedHtml = replaceRequired(
					transformedHtml,
					"script-src 'self'",
					"script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:",
					'the Content Security Policy'
				);
				transformedHtml = replaceRequired(
					transformedHtml,
					'<title>JXLPress</title>',
					'<title>JXLPress Web</title>\n\t<link rel="manifest" href="manifest.webmanifest">\n\t<link rel="icon" href="favicon.ico" sizes="16x16 32x32 48x48">\n\t<link rel="apple-touch-icon" href="apple-touch-icon.png">',
					'the page title'
				);

				return transformedHtml;

			},

		},
		writeBundle() {

			const outputLicensesDirectory = resolve( outputDirectory, 'licenses' );
			mkdirSync( outputLicensesDirectory, { recursive: true } );
			for ( const file of [ 'THIRD_PARTY_NOTICES.txt', 'GPL-3.0.txt', 'LGPL-3.0.txt' ] ) {

				copyFileSync( resolve( repoRoot, 'licenses', file ), resolve( outputLicensesDirectory, file ) );

			}

			copyFileSync( resolve( repoRoot, 'LICENSE' ), resolve( outputLicensesDirectory, 'LICENSE.txt' ) );

			const outputMtDirectory = resolve( outputDirectory, 'wasm-mt' );
			mkdirSync( outputMtDirectory, { recursive: true } );
			for ( const file of requiredMtWasmFiles ) {

				copyFileSync( resolve( wasmMtDirectory, file ), resolve( outputMtDirectory, file ) );

			}

			const outputFiles = listFiles( outputDirectory );
			const cacheFiles = outputFiles.filter( ( file ) => file !== 'coi-sw.js' ).map( ( file ) => ( {
				path: file,
				bytes: readFileSync( resolve( outputDirectory, file ) ),
			} ) );
			const files = precacheEntries( cacheFiles );
			const template = readFileSync( resolve( repoRoot, 'src/web/service-worker.js' ), 'utf8' );
			// Hash the generated worker without its self-referential cache version.
			const serviceWorkerSource = renderServiceWorker( template, { files, version: '__VERSION__' } );
			const version = cacheVersion( [ ...cacheFiles, { path: 'coi-sw.js', bytes: Buffer.from( serviceWorkerSource, 'utf8' ) } ] );
			writeFileSync( resolve( outputDirectory, 'coi-sw.js' ), renderServiceWorker( template, { files, version } ) );

		},
	};

}

export default defineConfig( {
	root: rendererRoot,
	base: './',
	// Browser-only static files (favicons). The Electron app does not use them.
	publicDir: resolve( repoRoot, 'src/web/public' ),
	plugins: [ nodeModuleShimPlugin(), webBuildPlugin() ],
	define: {
		__APP_VERSION__: JSON.stringify( packageJson.version ),
	},
	server: {
		fs: {
			allow: [ repoRoot ],
		},
	},
	worker: {
		format: 'es',
		plugins: () => [ nodeModuleShimPlugin() ],
		rolldownOptions: {
			output: {
				codeSplitting: false,
			},
		},
	},
	build: {
		outDir: '../../dist-web',
		emptyOutDir: true,
	},
} );
