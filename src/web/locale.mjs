import { resolveLocale } from '../shared/i18n.mjs';

export function webLocale( search, languages ) {

	const requestedLocale = new URLSearchParams( search ).get( 'lang' )?.toLowerCase();

	if ( requestedLocale === 'ja' || requestedLocale === 'en' ) {

		return requestedLocale;

	}

	return resolveLocale( languages );

}
