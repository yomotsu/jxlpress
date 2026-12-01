'use strict';

import { t } from '../shared/i18n.mjs';

function isMemoryError( error ) {

	const message = typeof error === 'string' ? error : error && error.message;
	return Boolean( error && error.name === 'RangeError' ) || /RangeError|memory|Aborted\(OOM\)/i.test( message || '' );

}

function workerErrorMessage( error ) {

	return isMemoryError( error ) ? t( 'error.memory' ) : t( 'error.engineStopped' );

}

export class WorkerPool {

	constructor( createWorker, size, handleRequest = null ) {

		this.createWorker = createWorker;
		this.handleRequest = handleRequest;
		this.slots = Array.from( { length: Math.max( 1, Math.floor( Number( size ) || 1 ) ) }, () => ( { worker: null, job: null, listeners: null } ) );
		this.queue = [];
		this.jobs = new Map();

		for ( const slot of this.slots ) this.replaceWorker( slot );

	}

	get size() {

		return this.slots.length;

	}

	run( id, message, transfer = [] ) {

		return new Promise( ( resolve ) => {

			const job = { id, message, transfer, resolve, slot: null };
			this.jobs.set( id, job );
			this.queue.push( job );
			this.pump();

		} );

	}

	cancel( ids ) {

		for ( const id of ids ) {

			const job = this.jobs.get( id );
			if ( ! job ) continue;

			if ( job.slot ) {

				const slot = job.slot;
				this.removeWorker( slot );
				this.finishJob( slot, job, { status: 'cancelled' } );
				this.replaceWorker( slot );

			} else {

				this.queue = this.queue.filter( ( queued ) => queued !== job );
				this.jobs.delete( id );
				job.resolve( { status: 'cancelled' } );

			}

		}

		this.pump();

	}

	replaceWorker( slot ) {

		const worker = this.createWorker();
		const listeners = {
			message: ( event ) => {

				if ( slot.worker !== worker || ! slot.job ) return;
				const response = event.data;
				if ( response && response.type === 'engine-resources-needed' && this.handleRequest ) {

					Promise.resolve().then( () => this.handleRequest( response ) ).then( ( resources ) => {

						if ( slot.worker === worker ) worker.postMessage( { type: 'engine-resources-loaded', requestId: response.requestId, resources } );

					}, ( error ) => {

						if ( slot.worker === worker ) worker.postMessage( { type: 'engine-resources-error', requestId: response.requestId, message: error && error.message ? error.message : String( error ) } );

					} ).catch( () => {} );
					return;

				}

				if ( response && response.closeWorker === true ) {

					const { closeWorker, ...jobResponse } = response;
					this.finishJob( slot, slot.job, jobResponse );
					this.removeWorker( slot );
					this.replaceWorker( slot );
					this.pump();
					return;

				}

				this.finishJob( slot, slot.job, response );
				this.pump();

			},
			error: ( event ) => this.failWorker( slot, worker, event.error || event ),
			messageerror: ( event ) => this.failWorker( slot, worker, event.error || event ),
		};

		slot.worker = worker;
		slot.listeners = listeners;
		worker.addEventListener( 'message', listeners.message );
		worker.addEventListener( 'error', listeners.error );
		worker.addEventListener( 'messageerror', listeners.messageerror );

	}

	removeWorker( slot ) {

		const worker = slot.worker;
		if ( ! worker ) return;

		const listeners = slot.listeners;
		slot.worker = null;
		slot.listeners = null;
		if ( listeners ) {

			worker.removeEventListener( 'message', listeners.message );
			worker.removeEventListener( 'error', listeners.error );
			worker.removeEventListener( 'messageerror', listeners.messageerror );

		}

		worker.terminate();

	}

	failWorker( slot, worker, error ) {

		if ( slot.worker !== worker ) return;
		const job = slot.job;
		this.removeWorker( slot );

		if ( job ) this.finishJob( slot, job, { status: 'error', message: workerErrorMessage( error ) } );

		this.replaceWorker( slot );
		this.pump();

	}

	finishJob( slot, job, response ) {

		if ( this.jobs.get( job.id ) === job ) this.jobs.delete( job.id );
		if ( slot.job === job ) slot.job = null;
		job.slot = null;
		job.resolve( response );

	}

	pump() {

		for ( const slot of this.slots ) {

			if ( ! slot.worker || slot.job || this.queue.length === 0 ) continue;

			const job = this.queue.shift();
			job.slot = slot;
			slot.job = job;

			try {

				slot.worker.postMessage( job.message, job.transfer );

			} catch ( error ) {

				this.failWorker( slot, slot.worker, error );

			}

		}

	}

}
