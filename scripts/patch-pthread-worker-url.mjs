// Lets the page choose the script that Emscripten's pthread workers start from.
// The threaded glue starts them with `new Worker( new URL( '<name>.js', import.meta.url ) )`, which
// WebKit may fetch past the service worker that adds COEP. With this patch the engine passes
// `pthreadWorkerUrl` (a blob made from the glue's source) and the glue uses it when present.
// Usage: node scripts/patch-pthread-worker-url.mjs <glue.js> <name>
import fs from 'node:fs';

const [ file, name ] = process.argv.slice( 2 );
const source = fs.readFileSync( file, 'utf8' );
const target = `new Worker(new URL("${ name }.js",import.meta.url),`;
const replacement = `new Worker(Module["pthreadWorkerUrl"]??new URL("${ name }.js",import.meta.url),`;

if ( source.includes( replacement ) ) {

	console.log( `${ file }: already patched` );

} else {

	const count = source.split( target ).length - 1;
	if ( count !== 1 ) throw new Error( `${ file }: expected one pthread worker creation, found ${ count }` );
	fs.writeFileSync( file, source.replace( target, replacement ) );
	console.log( `${ file }: patched` );

}
