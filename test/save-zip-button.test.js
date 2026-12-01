'use strict';

const test = require( 'node:test' );
const assert = require( 'node:assert' );
const fs = require( 'node:fs' );
const path = require( 'node:path' );

const root = path.join( __dirname, '..' );
const html = fs.readFileSync( path.join( root, 'src/renderer/index.html' ), 'utf8' );
const renderer = fs.readFileSync( path.join( root, 'src/renderer/renderer.js' ), 'utf8' );

test( 'places the initially hidden wide ZIP button in the output section', () => {

	const outputHeading = html.indexOf( 'data-i18n="output.title">Output</h2>' );
	const outputSectionStart = html.lastIndexOf( '<section class="Settings__Section">', outputHeading );
	const outputSectionEnd = html.indexOf( '</section>', outputHeading );
	const outputSection = html.slice( outputSectionStart, outputSectionEnd );
	const footerStart = html.indexOf( '<div class="Files__Footer">' );
	const footerEnd = html.indexOf( '\n\t\t\t</div>', footerStart );
	const footer = html.slice( footerStart, footerEnd );

	assert.match( outputSection, /<div[^>]*class="Segmented"[^>]*>[\s\S]*?<\/div>\s*<button class="Button -primary -wide" id="save-zip" type="button" hidden data-i18n="output\.saveZip">/ );
	assert.doesNotMatch( footer, /id="save-zip"/ );

} );

test( 'keeps the ZIP button visible for the web feature and disables it when unavailable', () => {

	const updateFunction = renderer.match( /function updateSaveZipButton\(\) \{([\s\S]*?)\n\}/ );
	assert.ok( updateFunction );
	assert.match( updateFunction[ 1 ], /elements\.saveZip\.hidden = ! features\.zip;/ );
	assert.match( updateFunction[ 1 ], /elements\.saveZip\.disabled = ! elements\.previewModal\.hidden \|\| settings\.outputMode !== 'download' \|\| ! hasOutputs;/ );

} );

test( 'sets ZIP visibility before initialization reaches its first await', () => {

	const initializeFunction = renderer.match( /async function initialize\(\) \{([\s\S]*?)\n\}/ );
	assert.ok( initializeFunction );
	const beforeFirstAwait = initializeFunction[ 1 ].split( /\bawait\b/, 1 )[ 0 ];
	assert.match( beforeFirstAwait, /elements\.saveZip\.hidden = ! features\.zip;/ );
	assert.match( beforeFirstAwait, /elements\.outputModeSelector\.hidden = features\.outputModes\.length === 1;/ );
	assert.match( beforeFirstAwait, /elements\.conflictOption\.hidden = ! features\.conflictOption;/ );
	assert.match( beforeFirstAwait, /elements\.outputModeRow\.hidden = features\.outputModes\.length === 1/ );

} );

test( 'defines browser output and conflict features without directory access', () => {

	const api = fs.readFileSync( path.join( root, 'src/web/api.js' ), 'utf8' );
	assert.match( api, /outputModes: \[ 'download' \]/ );
	assert.match( api, /conflictOption: false/ );
	assert.doesNotMatch( api, /showDirectoryPicker/ );

} );

test( 'keeps native output modes and conflict option available', () => {

	const preload = fs.readFileSync( path.join( root, 'src/main/preload.js' ), 'utf8' );
	const styles = fs.readFileSync( path.join( root, 'src/renderer/style.css' ), 'utf8' );
	assert.match( preload, /outputModes: \[ 'folder', 'same' \]/ );
	assert.match( preload, /conflictOption: true/ );
	assert.match( styles, /\.LabeledInput \{(?:(?!\n\})[\s\S])*&\[hidden\]\s*\{\s*display: none;/ );
	assert.match( styles, /\.Segmented \{(?:(?!\n\})[\s\S])*&\[hidden\]\s*\{\s*display: none;/ );

} );
