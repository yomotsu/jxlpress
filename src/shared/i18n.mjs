export const LOCALES = [ 'ja', 'en' ];

export const MESSAGES = {
	ja: {
		'test.greeting': 'こんにちは、{name}さん。',
		'test.status': '完了',
	},
	en: {
		'test.greeting': 'Hello, {name}.',
		'test.status': 'Done',
	},
};

let currentLocale = 'ja';

export function resolveLocale( candidates ) {

	const firstCandidate = candidates?.[ 0 ];

	if ( typeof firstCandidate === 'string' && firstCandidate.toLowerCase().startsWith( 'ja' ) ) {

		return 'ja';

	}

	return 'en';

}

export function setLocale( locale ) {

	currentLocale = LOCALES.includes( locale ) ? locale : 'en';

}

export function getLocale() {

	return currentLocale;

}

export function t( key, params = {} ) {

	let message;

	if ( Object.prototype.hasOwnProperty.call( MESSAGES[ currentLocale ], key ) ) {

		message = MESSAGES[ currentLocale ][ key ];

	} else if ( Object.prototype.hasOwnProperty.call( MESSAGES.en, key ) ) {

		message = MESSAGES.en[ key ];

	} else {

		message = key;

	}

	return message.replace( /\{(\w+)\}/g, ( placeholder, name ) => {

		if ( !Object.prototype.hasOwnProperty.call( params, name ) ) {

			return placeholder;

		}

		return String( params[ name ] );

	} );

}
