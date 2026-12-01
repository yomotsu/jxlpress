'use strict';

const test = require( 'node:test' );
const assert = require( 'node:assert' );
const fs = require( 'node:fs' );
const path = require( 'node:path' );

const root = path.join( __dirname, '..' );
const sourceDirectories = [
	{ directory: 'src/renderer', extensions: new Set( [ '.js', '.mjs', '.html' ] ) },
	{ directory: 'src/main', extensions: new Set( [ '.js' ] ) },
	{ directory: 'src/web', extensions: new Set( [ '.js', '.mjs' ] ) },
	{ directory: 'src/shared', extensions: new Set( [ '.mjs' ] ) },
];

function stripComments( source, isHtml ) {

	const commentPattern = isHtml ? /<!--[\s\S]*?-->/g : /\/\*[\s\S]*?\*\/|\/\/[^\n]*/g;
	return source.replace( commentPattern, ( comment ) => comment.replace( /[^\n]/g, ' ' ) );

}

test( 'UI sources contain no hard-coded Japanese outside the translation dictionary', () => {

	const matches = [];
	let scannedFileCount = 0;
	for ( const { directory, extensions } of sourceDirectories ) {

		for ( const entry of fs.readdirSync( path.join( root, directory ), { withFileTypes: true } ) ) {

			if ( ! entry.isFile() ) continue;
			const extension = path.extname( entry.name );
			if ( ! extensions.has( extension ) ) continue;
			if ( directory === 'src/shared' && entry.name === 'i18n.mjs' ) continue;

			scannedFileCount ++;
			const relativePath = path.join( directory, entry.name );
			const source = fs.readFileSync( path.join( root, relativePath ), 'utf8' );
			const uncommented = stripComments( source, extension === '.html' );
			const lines = uncommented.split( '\n' );
			for ( let index = 0; index < lines.length; index ++ ) {

				if ( /[ぁ-ゟァ-ヿ一-龯]/u.test( lines[ index ] ) ) matches.push( `${ relativePath }:${ index + 1 }` );

			}

		}

	}

	assert.ok( scannedFileCount > 0, 'UI source scan should examine at least one file' );
	assert.deepStrictEqual( matches, [], `Hard-coded Japanese found:\n${ matches.join( '\n' ) }` );

} );
