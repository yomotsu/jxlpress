'use strict';

const test = require( 'node:test' );
const assert = require( 'node:assert' );
const fs = require( 'node:fs' );
const path = require( 'node:path' );
const { MESSAGES } = require( '../src/shared/i18n.mjs' );

const root = path.join( __dirname, '..' );
const htmlFiles = [ 'index.html', 'about.html' ];
const voidElements = new Set( [ 'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr' ] );

function decodeEntities( value ) {

	return value.replace( /&(?:amp|lt|gt|quot|#39);/g, ( entity ) => ( {
		'&amp;': '&',
		'&lt;': '<',
		'&gt;': '>',
		'&quot;': '"',
		'&#39;': '\'',
	} )[ entity ] );

}

test( 'renderer HTML starts with English translations', () => {

	for ( const fileName of htmlFiles ) {

		const filePath = path.join( root, 'src/renderer', fileName );
		const html = fs.readFileSync( filePath, 'utf8' );
		const sourceName = `src/renderer/${ fileName }`;
		assert.ok( /<html\b[^>]*\blang="en"/.test( html ), `${ sourceName } should declare English as its initial language` );
		const openingTagPattern = /<([a-z][\w:-]*)\b([^>]*)>/gi;
		let openingTag;
		let checked = 0;

		while ( ( openingTag = openingTagPattern.exec( html ) ) !== null ) {

			const [ , tagName, rawAttributes ] = openingTag;
			const attributes = Object.fromEntries( [ ...rawAttributes.matchAll( /([^\s=]+)\s*=\s*"([^"]*)"/g ) ].map( ( match ) => [ match[ 1 ], decodeEntities( match[ 2 ] ) ] ) );
			const translationAttributes = Object.entries( attributes ).filter( ( [ name ] ) => name === 'data-i18n' || name.startsWith( 'data-i18n-' ) );

			for ( const [ dataAttribute, key ] of translationAttributes ) {

				checked ++;
				assert.ok( Object.prototype.hasOwnProperty.call( MESSAGES.en, key ), `${ sourceName }: ${ dataAttribute } references unknown English key ${ key }` );

				if ( dataAttribute === 'data-i18n' ) {

					if ( voidElements.has( tagName.toLowerCase() ) ) continue;

					const closingTagPattern = new RegExp( `<\\/${ tagName }\\s*>`, 'ig' );
					closingTagPattern.lastIndex = openingTagPattern.lastIndex;
					const closingTag = closingTagPattern.exec( html );
					assert.ok( closingTag, `${ sourceName }: missing closing tag for ${ tagName }` );
					const initialText = html.slice( openingTagPattern.lastIndex, closingTag.index );
					if ( /<[a-z][\w:-]*\b/i.test( initialText ) ) continue;
					assert.strictEqual( decodeEntities( initialText.trim() ), MESSAGES.en[ key ], `${ sourceName }: initial text for ${ key } should match MESSAGES.en` );
					continue;

				}

				const attributeName = dataAttribute.slice( 'data-i18n-'.length );
				assert.ok( Object.prototype.hasOwnProperty.call( attributes, attributeName ), `${ sourceName }: ${ dataAttribute } has no ${ attributeName } attribute` );
				assert.strictEqual( attributes[ attributeName ], MESSAGES.en[ key ], `${ sourceName }: initial ${ attributeName } for ${ key } should match MESSAGES.en` );

			}

		}

		assert.ok( checked > 0, `${ sourceName } should contain translatable elements` );

	}

} );
