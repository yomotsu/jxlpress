'use strict';

const test = require( 'node:test' );
const assert = require( 'node:assert/strict' );
const fs = require( 'node:fs' );
const path = require( 'node:path' );

const root = path.join( __dirname, '..' );
const updatesModule = import( '../src/web/updates.mjs' );

class FakeWorker {
	constructor( state ) {

		this.state = state;
		this.listeners = new Set();
		this.messages = [];

	}

	addEventListener( type, listener ) {

		if ( type === 'statechange' ) this.listeners.add( listener );

	}

	removeEventListener( type, listener ) {

		if ( type === 'statechange' ) this.listeners.delete( listener );

	}

	setState( state ) {

		this.state = state;
		for ( const listener of this.listeners ) listener();

	}

	postMessage( message ) {

		this.messages.push( message );

	}

}

test( 'checkForWaitingWorker returns false without a registration', async () => {

	const { checkForWaitingWorker } = await updatesModule;
	assert.equal( await checkForWaitingWorker( null ), false );

} );

test( 'checkForWaitingWorker returns false when update fails', async () => {

	const { checkForWaitingWorker } = await updatesModule;
	const registration = {
		async update() {

			throw new Error( 'offline' );

		},
	};

	assert.equal( await checkForWaitingWorker( registration ), false );

} );

test( 'checkForWaitingWorker returns true when a worker is waiting', async () => {

	const { checkForWaitingWorker } = await updatesModule;
	const waiting = new FakeWorker( 'installed' );
	const registration = {
		waiting,
		async update() {},
	};

	assert.equal( await checkForWaitingWorker( registration ), true );

} );

test( 'checkForWaitingWorker returns true when installing becomes installed', async () => {

	const { checkForWaitingWorker } = await updatesModule;
	const installing = new FakeWorker( 'installing' );
	const registration = {
		installing,
		async update() {

			setTimeout( () => {

				registration.waiting = installing;
				installing.setState( 'installed' );

			}, 0 );

		},
	};

	assert.equal( await checkForWaitingWorker( registration ), true );

} );

test( 'checkForWaitingWorker returns false when installing becomes redundant', async () => {

	const { checkForWaitingWorker } = await updatesModule;
	const installing = new FakeWorker( 'installing' );
	const registration = {
		installing,
		async update() {

			setTimeout( () => installing.setState( 'redundant' ), 0 );

		},
	};

	assert.equal( await checkForWaitingWorker( registration ), false );

} );

test( 'checkForWaitingWorker returns false when installing does not settle before the timeout', async () => {

	const { checkForWaitingWorker } = await updatesModule;
	const registration = {
		installing: new FakeWorker( 'installing' ),
		async update() {},
	};

	assert.equal( await checkForWaitingWorker( registration, { timeoutMs: 5 } ), false );

} );

test( 'activateWaitingWorker posts skip-waiting and reloads once after controllerchange', async () => {

	const { activateWaitingWorker } = await updatesModule;
	const waiting = new FakeWorker( 'installed' );
	const registration = { waiting };
	const listeners = new Map();
	let controllerListenerAdds = 0;
	const serviceWorker = {
		addEventListener( type, listener ) {

			controllerListenerAdds ++;
			listeners.set( type, listener );

		},
		removeEventListener( type, listener ) {

			if ( listeners.get( type ) === listener ) listeners.delete( type );

		},
	};
	let reloadCalls = 0;

	assert.equal( activateWaitingWorker( registration, { serviceWorker, reload() {

		reloadCalls ++;

	} } ), true );
	assert.equal( activateWaitingWorker( registration, { serviceWorker, reload() {

		reloadCalls ++;

	} } ), true );
	assert.deepEqual( waiting.messages, [ 'skip-waiting' ] );
	assert.equal( controllerListenerAdds, 1 );
	assert.equal( reloadCalls, 0 );
	const controllerChange = listeners.get( 'controllerchange' );
	controllerChange();
	controllerChange();
	assert.equal( reloadCalls, 1 );
	assert.equal( listeners.has( 'controllerchange' ), false );

} );

test( 'activateWaitingWorker ignores a redundant waiting worker', async () => {

	const { activateWaitingWorker } = await updatesModule;
	const waiting = new FakeWorker( 'redundant' );
	let listenerAdds = 0;
	const serviceWorker = {
		addEventListener() {

			listenerAdds ++;

		},
	};

	assert.equal( activateWaitingWorker( { waiting }, { serviceWorker, reload() {} } ), false );
	assert.equal( listenerAdds, 0 );
	assert.deepEqual( waiting.messages, [] );

} );

test( 'activateWaitingWorker returns false without a waiting worker', async () => {

	const { activateWaitingWorker } = await updatesModule;
	let listenerCalls = 0;
	const serviceWorker = {
		addEventListener() {

			listenerCalls ++;

		},
	};

	assert.equal( activateWaitingWorker( {}, { serviceWorker, reload() {} } ), false );
	assert.equal( listenerCalls, 0 );

} );

test( 'checkUpdate does not treat an uncontrolled first visit as an update', () => {

	const source = fs.readFileSync( path.join( root, 'src/web/api.js' ), 'utf8' );
	const guard = source.indexOf( 'if ( ! serviceWorker || ! serviceWorker.controller ) return { status: \'latest\' };' );
	const registrationLookup = source.indexOf( 'serviceWorker.getRegistration()', guard );

	assert.notEqual( guard, -1, 'checkUpdate should return latest when there is no controlling service worker' );
	assert.ok( registrationLookup > guard, 'the controller guard should run before looking up a registration' );

} );

test( 'renderer omits the update title when version and URL are empty', () => {

	const source = fs.readFileSync( path.join( root, 'src/renderer/renderer.js' ), 'utf8' );
	assert.equal( /if \( availableUpdate\.version \|\| availableUpdate\.url \) \{[\s\S]*?elements\.updateLink\.title = t\( 'update\.title'/.test( source ), true );
	assert.equal( /else elements\.updateLink\.removeAttribute\( 'title' \);/.test( source ), true );

} );

test( 'web update action reloads when an advertised worker is no longer waiting', () => {

	const source = fs.readFileSync( path.join( root, 'src/web/api.js' ), 'utf8' );
	assert.match( source, /if \( ! registration\?\.waiting \|\| registration\.waiting\.state === 'redundant' \) \{[\s\S]*?if \( updateWasAdvertised \) \{[\s\S]*?location\.reload\(\);/ );
	assert.match( source, /dispatchEvent\( new CustomEvent\( 'jxlpress:update-available' \) \)/ );

} );

test( 'update control is disabled during conversion', () => {

	const renderer = fs.readFileSync( path.join( root, 'src/renderer/renderer.js' ), 'utf8' );
	const translations = fs.readFileSync( path.join( root, 'src/shared/i18n.mjs' ), 'utf8' );
	assert.match( renderer, /elements\.updateLink\.disabled = convertRunning/ );
	assert.match( translations, /'update\.conversionRunning': '変換が終わってから更新してください。'/ );
	assert.match( translations, /'update\.conversionRunning': 'Finish converting before updating\.'/ );

} );
