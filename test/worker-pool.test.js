'use strict';

const test = require( 'node:test' );
const assert = require( 'node:assert' );
const { WorkerPool } = require( '../src/web/worker-pool.mjs' );
const { getLocale, setLocale } = require( '../src/shared/i18n.mjs' );

class FakeWorker extends EventTarget {

	constructor() {

		super();
		this.messages = [];
		this.terminateCount = 0;

	}

	postMessage( message ) {

		this.messages.push( message );

	}

	terminate() {

		this.terminateCount ++;

	}

	respond( data ) {

		if ( data && data.closeWorker ) this.closed = true;
		const event = new Event( 'message' );
		Object.defineProperty( event, 'data', { value: data } );
		this.dispatchEvent( event );

	}

	crash( type = 'error', message = 'worker crashed' ) {

		const event = new Event( type );
		Object.defineProperty( event, 'message', { value: message } );
		Object.defineProperty( event, 'error', { value: null } );
		this.dispatchEvent( event );

	}

}

function makePool( size ) {

	const workers = [];
	const pool = new WorkerPool( () => {

		const worker = new FakeWorker();
		workers.push( worker );
		return worker;

	}, size );

	return { pool, workers };

}

test( 'runs jobs up to pool size in parallel', async () => {

	const { pool, workers } = makePool( 2 );
	const first = pool.run( 'first', { type: 'convert', id: 'first' } );
	const second = pool.run( 'second', { type: 'convert', id: 'second' } );
	const third = pool.run( 'third', { type: 'convert', id: 'third' } );

	assert.strictEqual( workers.length, 2 );
	assert.deepStrictEqual( workers.map( ( worker ) => worker.messages.length ), [ 1, 1 ] );

	workers[ 0 ].respond( { status: 'done', id: 'first' } );
	assert.deepStrictEqual( await first, { status: 'done', id: 'first' } );
	assert.deepStrictEqual( workers.map( ( worker ) => worker.messages.length ), [ 2, 1 ] );

	workers[ 1 ].respond( { status: 'done', id: 'second' } );
	workers[ 0 ].respond( { status: 'done', id: 'third' } );
	assert.deepStrictEqual( await second, { status: 'done', id: 'second' } );
	assert.deepStrictEqual( await third, { status: 'done', id: 'third' } );

} );

test( 'worker can request single-thread resources during a job', async () => {

	const workers = [];
	const requested = [];
	const pool = new WorkerPool( () => {

		const worker = new FakeWorker();
		workers.push( worker );
		return worker;

	}, 1, async ( request ) => {

		requested.push( request );
		return { single: { cjxl: 'compiled-module' } };

	} );
	const result = pool.run( 'fallback', { type: 'convert', inputName: 'image.png' } );
	workers[ 0 ].respond( { type: 'engine-resources-needed', requestId: 1, message: { type: 'convert', inputName: 'image.png' } } );
	await new Promise( ( resolve ) => setImmediate( resolve ) );

	assert.deepStrictEqual( requested, [ { type: 'engine-resources-needed', requestId: 1, message: { type: 'convert', inputName: 'image.png' } } ] );
	assert.deepStrictEqual( workers[ 0 ].messages[ 1 ], { type: 'engine-resources-loaded', requestId: 1, resources: { single: { cjxl: 'compiled-module' } } } );

	workers[ 0 ].respond( { status: 'done', threadsUnavailable: true } );
	assert.deepStrictEqual( await result, { status: 'done', threadsUnavailable: true } );

} );

test( 'cancel terminates and next job runs', async () => {

	const { pool, workers } = makePool( 1 );
	const cancelled = pool.run( 'first', { type: 'convert', id: 'first' } );
	pool.cancel( [ 'first' ] );

	assert.deepStrictEqual( await cancelled, { status: 'cancelled' } );
	assert.strictEqual( workers[ 0 ].terminateCount, 1 );
	assert.strictEqual( workers.length, 2 );

	const next = pool.run( 'next', { type: 'convert', id: 'next' } );
	assert.deepStrictEqual( workers[ 1 ].messages, [ { type: 'convert', id: 'next' } ] );
	workers[ 1 ].respond( { status: 'done', id: 'next' } );
	assert.deepStrictEqual( await next, { status: 'done', id: 'next' } );

} );

test( 'cancel removes queued job', async () => {

	const { pool, workers } = makePool( 1 );
	const active = pool.run( 'active', { type: 'convert', id: 'active' } );
	const queued = pool.run( 'queued', { type: 'convert', id: 'queued' } );
	pool.cancel( [ 'queued' ] );

	assert.deepStrictEqual( await queued, { status: 'cancelled' } );
	assert.deepStrictEqual( workers[ 0 ].messages, [ { type: 'convert', id: 'active' } ] );

	workers[ 0 ].respond( { status: 'done', id: 'active' } );
	assert.deepStrictEqual( await active, { status: 'done', id: 'active' } );
	assert.deepStrictEqual( workers[ 0 ].messages, [ { type: 'convert', id: 'active' } ] );

} );

test( 'worker crash marks job error and replaces worker', async () => {

	const originalLocale = getLocale();
	setLocale( 'ja' );
	try {

		const { pool, workers } = makePool( 1 );
		const failed = pool.run( 'failed', { type: 'convert', id: 'failed' } );
		workers[ 0 ].crash();

		assert.deepStrictEqual( await failed, { status: 'error', message: 'エンジンが停止しました。' } );
		assert.strictEqual( workers[ 0 ].terminateCount, 1 );
		assert.strictEqual( workers.length, 2 );

		const next = pool.run( 'next', { type: 'convert', id: 'next' } );
		workers[ 1 ].respond( { status: 'done', id: 'next' } );
		assert.deepStrictEqual( await next, { status: 'done', id: 'next' } );

	} finally {

		setLocale( originalLocale );

	}

} );

test( 'closed worker is replaced after its response', async () => {

	const { pool, workers } = makePool( 1 );
	const failed = pool.run( 'failed', { type: 'convert', id: 'failed' } );
	workers[ 0 ].respond( { status: 'error', message: 'Engine stopped.', closeWorker: true } );

	assert.deepStrictEqual( await failed, { status: 'error', message: 'Engine stopped.' } );
	assert.strictEqual( workers[ 0 ].closed, true );
	assert.strictEqual( workers[ 0 ].terminateCount, 1 );
	assert.strictEqual( workers.length, 2 );

	const next = pool.run( 'next', { type: 'convert', id: 'next' } );
	assert.deepStrictEqual( workers[ 1 ].messages, [ { type: 'convert', id: 'next' } ] );
	workers[ 1 ].respond( { status: 'done', id: 'next' } );
	assert.deepStrictEqual( await next, { status: 'done', id: 'next' } );

} );

test( 'worker error message identifies memory failures', async () => {

	const originalLocale = getLocale();
	setLocale( 'en' );
	try {

		const { pool, workers } = makePool( 1 );
		const failed = pool.run( 'failed', { type: 'convert', id: 'failed' } );
		workers[ 0 ].crash( 'error', 'Uncaught RangeError: Array buffer allocation failed' );

		assert.deepStrictEqual( await failed, {
			status: 'error',
			message: 'Not enough memory to convert this image. Try the desktop app for large images.',
		} );

		setLocale( 'ja' );
		const japanese = makePool( 1 );
		const failedJapanese = japanese.pool.run( 'failed-ja', { type: 'convert', id: 'failed-ja' } );
		japanese.workers[ 0 ].crash( 'error', 'Uncaught RangeError: Array buffer allocation failed' );
		assert.deepStrictEqual( await failedJapanese, {
			status: 'error',
			message: 'メモリが足りないため変換できませんでした。大きな画像はデスクトップ版をお使いください。',
		} );

	} finally {

		setLocale( originalLocale );

	}

} );
