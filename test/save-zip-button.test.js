'use strict';

const test = require( 'node:test' );
const assert = require( 'node:assert' );
const fs = require( 'node:fs' );
const path = require( 'node:path' );

const root = path.join( __dirname, '..' );
const html = fs.readFileSync( path.join( root, 'src/renderer/index.html' ), 'utf8' );
const renderer = fs.readFileSync( path.join( root, 'src/renderer/renderer.js' ), 'utf8' );

test( 'places the initially hidden ZIP button after Convert in the footer', () => {

	const footerStart = html.indexOf( '<div class="footer">' );
	const footerEnd = html.indexOf( '\n\t\t\t</div>', footerStart );
	const footer = html.slice( footerStart, footerEnd );
	const toolbar = html.slice( html.indexOf( '<div class="toolbar">' ), html.indexOf( '\n\t\t\t</div>', html.indexOf( '<div class="toolbar">' ) ) );

	assert.doesNotMatch( toolbar, /id="save-zip"/ );
	assert.match( footer, /<button id="convert"[^>]*>[\s\S]*?<\/button>\s*<button id="save-zip"[^>]*\bhidden\b/ );

} );

test( 'keeps the ZIP button visible for the web feature and disables it when unavailable', () => {

	const updateFunction = renderer.match( /function updateSaveZipButton\(\) \{([\s\S]*?)\n\}/ );
	assert.ok( updateFunction );
	assert.match( updateFunction[ 1 ], /elements\.saveZip\.hidden = ! features\.zip;/ );
	assert.match( updateFunction[ 1 ], /elements\.saveZip\.disabled = settings\.outputMode !== 'download' \|\| ! hasOutputs;/ );

} );

test( 'sets ZIP visibility before initialization reaches its first await', () => {

	const initializeFunction = renderer.match( /async function initialize\(\) \{([\s\S]*?)\n\}/ );
	assert.ok( initializeFunction );
	const beforeFirstAwait = initializeFunction[ 1 ].split( /\bawait\b/, 1 )[ 0 ];
	assert.match( beforeFirstAwait, /elements\.saveZip\.hidden = ! features\.zip;/ );

} );
