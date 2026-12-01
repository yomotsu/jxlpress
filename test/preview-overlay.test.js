'use strict';

const test = require( 'node:test' );
const assert = require( 'node:assert/strict' );
const fs = require( 'node:fs' );
const path = require( 'node:path' );

const root = path.join( __dirname, '..' );
const html = fs.readFileSync( path.join( root, 'src/renderer/index.html' ), 'utf8' );
const renderer = fs.readFileSync( path.join( root, 'src/renderer/renderer.js' ), 'utf8' );
const styles = fs.readFileSync( path.join( root, 'src/renderer/style.css' ), 'utf8' );

test( 'places a dismissible overlay below the preview and above the files area', () => {

	const overlayIndex = html.indexOf( 'id="preview-overlay"' );
	const previewIndex = html.indexOf( 'id="preview-modal"' );
	assert.ok( overlayIndex >= 0 && overlayIndex < previewIndex );
	assert.match( html, /class="PreviewOverlay" id="preview-overlay"[^>]*hidden/ );
	assert.match( styles, /--z-preview-overlay:\s*4;/ );
	assert.match( styles, /--z-preview:\s*5;/ );
	assert.match( styles, /\.PreviewOverlay\s*\{[^}]*z-index:\s*var\( --z-preview-overlay \);/ );
	assert.match( styles, /\.Preview\s*\{[^}]*z-index:\s*var\( --z-preview \);/ );
	assert.match( styles, /\.PreviewOverlay \{(?:(?!\n\})[\s\S])*&\[hidden\]\s*\{\s*display:\s*none;/ );
	assert.match( renderer, /elements\.previewOverlay\.addEventListener\( 'click', \(\) => closePreview\(\) \)/ );

} );

test( 'disables file actions while previewing and recalculates convert and ZIP state', () => {

	const updateFunction = renderer.match( /function updatePreviewActionStates\(\) \{([\s\S]*?)\n\}/ );
	assert.ok( updateFunction );
	assert.match( updateFunction[ 1 ], /elements\.add\.disabled = previewOpen;/ );
	assert.match( updateFunction[ 1 ], /elements\.clearDone\.disabled = previewOpen;/ );
	assert.match( updateFunction[ 1 ], /elements\.clearAll\.disabled = previewOpen;/ );
	assert.match( updateFunction[ 1 ], /updateSelectionUI\(\);/ );
	assert.match( updateFunction[ 1 ], /updateSaveZipButton\(\);/ );
	assert.match( renderer, /elements\.convert\.disabled = ! elements\.previewModal\.hidden \|\| ! cjxlInfo \|\| checkedCount === 0 \|\| convertRunning;/ );
	assert.match( renderer, /elements\.saveZip\.disabled = ! elements\.previewModal\.hidden \|\| settings\.outputMode !== 'download' \|\| ! hasOutputs;/ );
	assert.match( renderer, /elements\.previewModal\.hidden = false;\s*updatePreviewActionStates\(\);/ );
	assert.match( renderer, /elements\.previewModal\.hidden = true;\s*updatePreviewActionStates\(\);/ );

} );

test( 'keeps Enter and menu shortcuts from acting on files during preview', () => {

	const keydownStart = renderer.indexOf( "document.addEventListener( 'keydown'" );
	const resizeStart = renderer.indexOf( "window.addEventListener( 'resize', handlePreviewResize )", keydownStart );
	const keydown = renderer.slice( keydownStart, resizeStart );
	assert.ok( keydownStart >= 0 && resizeStart > keydownStart );
	assert.ok( keydown.indexOf( 'if ( ! elements.previewModal.hidden )' ) < keydown.indexOf( "if ( event.key === 'Enter' )" ) );
	assert.match( renderer, /if \( \[ 'add', 'paste', 'select-all', 'remove-selected', 'remove-all' \]\.includes\( command \) && ! elements\.previewModal\.hidden \) return;/ );

} );
