'use strict';

import { getLocale, setLocale, t } from '../shared/i18n.mjs';
import { applyTranslations } from './i18n-dom.mjs';

try {

	setLocale( window.api.locale );
	document.documentElement.lang = getLocale();
	applyTranslations( document );

} finally {

	document.documentElement.dataset.i18nReady = '';

}

const elements = {
	version: document.querySelector( '#version' ),
	openLicenses: document.querySelector( '#open-licenses' ),
	openRepository: document.querySelector( '#open-repository' ),
};

window.api.appInfo().then( ( appInfo ) => {

	elements.version.textContent = t( 'about.versionValue', { version: appInfo.version } );

} );

elements.openLicenses.addEventListener( 'click', () => window.api.openLicenses() );
elements.openRepository.addEventListener( 'click', () => window.api.openRepository() );

window.addEventListener( 'keydown', ( event ) => {

	if ( event.key !== 'Escape' ) return;

	event.preventDefault();
	window.close();

} );
