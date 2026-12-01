import { t } from '../shared/i18n.mjs';

export function applyTranslations( root ) {

	for ( const element of root.querySelectorAll( '[data-i18n]' ) ) {

		element.textContent = t( element.dataset.i18n );

	}

	for ( const element of root.querySelectorAll( '[data-i18n-title]' ) ) {

		element.title = t( element.dataset.i18nTitle );

	}

	for ( const element of root.querySelectorAll( '[data-i18n-placeholder]' ) ) {

		element.placeholder = t( element.dataset.i18nPlaceholder );

	}

	for ( const element of root.querySelectorAll( '[data-i18n-alt]' ) ) {

		element.alt = t( element.dataset.i18nAlt );

	}

	for ( const element of root.querySelectorAll( '[data-i18n-aria-label]' ) ) {

		element.setAttribute( 'aria-label', t( element.dataset.i18nAriaLabel ) );

	}

	for ( const template of root.querySelectorAll( 'template' ) ) {

		applyTranslations( template.content );

	}

}
