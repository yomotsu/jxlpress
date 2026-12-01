'use strict';

const test = require( 'node:test' );
const assert = require( 'node:assert' );
const { applyTranslations } = require( '../src/renderer/i18n-dom.mjs' );
const { getLocale, setLocale } = require( '../src/shared/i18n.mjs' );

function fakeElement( key, valueProperty ) {

	return {
		dataset: { [ valueProperty || 'i18n' ]: key },
		textContent: '',
		title: '',
		placeholder: '',
		attributes: {},
		setAttribute( name, value ) {

			this.attributes[ name ] = value;

		},
	};

}

test( 'applies text, title, placeholder, and aria-label translations', () => {

	const text = fakeElement( 'convert.button' );
	const title = fakeElement( 'row.download', 'i18nTitle' );
	const placeholder = fakeElement( 'arguments.placeholder', 'i18nPlaceholder' );
	const ariaLabel = fakeElement( 'files.selectAll', 'i18nAriaLabel' );
	const groups = new Map( [
		[ '[data-i18n]', [ text ] ],
		[ '[data-i18n-title]', [ title ] ],
		[ '[data-i18n-placeholder]', [ placeholder ] ],
		[ '[data-i18n-aria-label]', [ ariaLabel ] ],
	] );
	const root = { querySelectorAll: ( selector ) => groups.get( selector ) || [] };
	const previousLocale = getLocale();

	setLocale( 'en' );
	applyTranslations( root );

	assert.strictEqual( text.textContent, 'Convert' );
	assert.strictEqual( title.title, 'Download' );
	assert.strictEqual( placeholder.placeholder, 'Example: --codestream_level=10 -x color_space=sRGB' );
	assert.strictEqual( ariaLabel.attributes[ 'aria-label' ], 'Select all files' );
	setLocale( previousLocale );

} );
