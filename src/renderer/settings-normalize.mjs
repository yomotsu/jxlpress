export function normalizeOutputMode( saved, outputModes ) {

	return outputModes.includes( saved ) ? saved : outputModes[ 0 ];

}
