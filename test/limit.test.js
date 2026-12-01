'use strict';

const test = require( 'node:test' );
const assert = require( 'node:assert' );
const { createLimiter } = require( '../src/web/limit.mjs' );

test( 'limiter does not exceed its concurrency size', async () => {

	const limit = createLimiter( 2 );
	let active = 0;
	let peak = 0;
	const results = await Promise.all( Array.from( { length: 8 }, ( _, index ) => limit( async () => {

		active ++;
		peak = Math.max( peak, active );
		await new Promise( ( resolve ) => setTimeout( resolve, 5 ) );
		active --;
		return index;

	} ) ) );

	assert.strictEqual( peak, 2 );
	assert.deepStrictEqual( results, [ 0, 1, 2, 3, 4, 5, 6, 7 ] );

} );

test( 'limiter releases its slot after a task throws', async () => {

	const limit = createLimiter( 1 );
	await assert.rejects( limit( async () => {

		throw new Error( 'task failed' );

	} ), /task failed/ );

	assert.strictEqual( await limit( async () => 'completed' ), 'completed' );

} );
