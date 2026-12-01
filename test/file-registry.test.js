'use strict';

const test = require( 'node:test' );
const assert = require( 'node:assert' );
const { WEB_EXTENSIONS, registerFiles, filesFromDrop, getFile } = require( '../src/web/file-registry.mjs' );

test( 'registerFiles filters unsupported and dot-prefixed files', () => {

	const accepted = new File( [ 'png' ], 'photo.png' );
	const unsupported = new File( [ 'text' ], 'notes.txt' );
	const hidden = new File( [ 'hidden' ], '.hidden.png' );
	const files = registerFiles( [ accepted, unsupported, hidden ] );

	assert.strictEqual( files.length, 1 );
	assert.match( files[ 0 ].path, /^web:\d+\/photo\.png$/ );
	assert.strictEqual( files[ 0 ].size, accepted.size );
	assert.strictEqual( files[ 0 ].displayDir, '' );
	assert.strictEqual( getFile( files[ 0 ].path ), accepted );

} );

test( 'registerFiles leaves Netpbm and PGX images to the desktop app', () => {

	const names = [ 'a.ppm', 'b.PNM', 'c.pfm', 'd.pam', 'e.pgx', 'f.heic', 'g.jxl' ];
	const files = registerFiles( names.map( ( name ) => new File( [ 'x' ], name ) ) );

	assert.deepStrictEqual( files.map( ( file ) => file.path.split( '/' ).pop() ), [ 'f.heic', 'g.jxl' ] );
	for ( const extension of [ '.ppm', '.pnm', '.pfm', '.pam', '.pgx' ] ) assert.ok( ! WEB_EXTENSIONS.includes( extension ) );

} );

test( 'filesFromDrop registers files when entries are null', async () => {

	const file = new File( [ 'image' ], 'image.webp' );
	const registered = await filesFromDrop( [ file ], null );

	assert.strictEqual( registered.length, 1 );
	assert.strictEqual( registered[ 0 ].displayDir, '' );
	assert.strictEqual( getFile( registered[ 0 ].path ), file );

} );

test( 'filesFromDrop reads directory entries recursively until empty', async () => {

	const nestedFile = new File( [ 'nested' ], 'nested.jpg' );
	const secondNestedFile = new File( [ 'second' ], 'second.webp' );
	const rootFile = new File( [ 'root' ], 'root.png' );
	const directory = makeDirectory( 'album', [ makeFile( nestedFile ), makeFile( secondNestedFile ) ] );
	const rootEntry = makeFile( rootFile );
	const registered = await filesFromDrop( [ rootFile ], [ directory, rootEntry ] );

	assert.deepStrictEqual( registered.map( ( file ) => file.displayDir ), [ 'album', 'album', '' ] );
	assert.deepStrictEqual( registered.map( ( file ) => file.size ), [ nestedFile.size, secondNestedFile.size, rootFile.size ] );
	assert.strictEqual( getFile( registered[ 0 ].path ), nestedFile );
	assert.strictEqual( getFile( registered[ 1 ].path ), secondNestedFile );
	assert.strictEqual( getFile( registered[ 2 ].path ), rootFile );
	assert.match( registered[ 0 ].path, /^web:\d+\/album\/nested\.jpg$/ );

} );

test( 'filesFromDrop skips dot-prefixed directories', async () => {

	const visibleFile = new File( [ 'visible' ], 'visible.png' );
	const hiddenFile = new File( [ 'hidden' ], 'hidden.png' );
	const directory = makeDirectory( 'album', [
		makeDirectory( '.thumbnails', [ makeFile( hiddenFile ) ] ),
		makeFile( visibleFile ),
	] );
	const registered = await filesFromDrop( [], [ directory ] );

	assert.strictEqual( registered.length, 1 );
	assert.strictEqual( registered[ 0 ].displayDir, 'album' );
	assert.strictEqual( getFile( registered[ 0 ].path ), visibleFile );

} );

test( 'filesFromDrop skips failed entries and continues with the rest', async () => {

	const accepted = new File( [ 'accepted' ], 'accepted.png' );
	const failedFile = {
		isFile: true,
		isDirectory: false,
		name: 'unreadable.png',
		file( success, failure ) {

			failure( new Error( 'read failed' ) );

		},
	};
	const failedDirectory = {
		isFile: false,
		isDirectory: true,
		name: 'unreadable',
		createReader() {

			return {
				readEntries( success, failure ) {

					failure( new Error( 'directory read failed' ) );

				},
			};

		},
	};
	const registered = await filesFromDrop( [], [ failedFile, failedDirectory, makeFile( accepted ) ] );

	assert.strictEqual( registered.length, 1 );
	assert.strictEqual( getFile( registered[ 0 ].path ), accepted );

} );

function makeFile( file ) {

	return {
		isFile: true,
		isDirectory: false,
		name: file.name,
		file( success ) {

			success( file );

		},
	};

}

function makeDirectory( name, entries ) {

	let reads = 0;
	return {
		isFile: false,
		isDirectory: true,
		name,
		createReader() {

			return {
				readEntries( success ) {

					reads ++;
					if ( reads === 1 ) success( entries.slice( 0, 1 ) );
					else if ( reads === 2 ) success( entries.slice( 1 ) );
					else success( [] );

				},
			};

		},
	};

}
