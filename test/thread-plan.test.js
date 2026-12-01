'use strict';

const test = require( 'node:test' );
const assert = require( 'node:assert' );
const { threadPlan, usesThreadedEngine } = require( '../src/web/thread-plan.mjs' );

test( 'threadPlan( 8, false )', () => {
	assert.deepStrictEqual( threadPlan( 8, false ), { concurrency: 4, threads: 0 } );
} );

test( 'threadPlan( 8, true )', () => {
	assert.deepStrictEqual( threadPlan( 8, true ), { concurrency: 2, threads: 4 } );
} );

test( 'threadPlan( 16, true )', () => {
	assert.deepStrictEqual( threadPlan( 16, true ), { concurrency: 2, threads: 8 } );
} );

test( 'threadPlan on small machines', () => {
	assert.deepStrictEqual( threadPlan( 1, true ), { concurrency: 1, threads: 1 } );
	assert.deepStrictEqual( threadPlan( 2, true ), { concurrency: 1, threads: 2 } );
	assert.deepStrictEqual( threadPlan( 1, false ), { concurrency: 1, threads: 0 } );
	assert.deepStrictEqual( threadPlan( undefined, true ), { concurrency: 1, threads: 2 } );
} );

test( 'uses the single-thread engine when no threads are requested', () => {

	assert.strictEqual( usesThreadedEngine( 0, true ), false );
	assert.strictEqual( usesThreadedEngine( 4, true ), true );
	assert.strictEqual( usesThreadedEngine( 4, false ), false );

} );
