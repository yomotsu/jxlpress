'use strict';

const test = require( 'node:test' );
const assert = require( 'node:assert' );
const fs = require( 'node:fs' );
const path = require( 'node:path' );

const root = path.join( __dirname, '..' );

test( 'renderer and about pages stay hidden until translation setup completes', () => {

	for ( const file of [ 'src/renderer/style.css', 'src/renderer/about.css' ] ) {

		const source = fs.readFileSync( path.join( root, file ), 'utf8' );
		assert.match( source, /html:not\( \[data-i18n-ready\] \) body\s*\{\s*visibility:\s*hidden;\s*\}/, `${ file } should hide the page before translations are ready` );

	}

	for ( const file of [ 'src/renderer/renderer.js', 'src/renderer/about.js' ] ) {

		const source = fs.readFileSync( path.join( root, file ), 'utf8' );
		assert.match( source, /try \{[\s\S]*?applyTranslations\( document \);[\s\S]*?\} finally \{[\s\S]*?document\.documentElement\.dataset\.i18nReady = '';[\s\S]*?\}/, `${ file } should reveal the page even if translation setup throws` );

	}

} );
