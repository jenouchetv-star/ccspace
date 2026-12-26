// CCS 3D kit: softer sun shadows that stay sharp where they touch. three.js's adjustable shadow filter
// (PCFShadowMap + light.shadow.radius) blurs every shadow the same, in a fixed grid that shows as stepped bands once
// the blur is wide, and a wide blur washes out small contact shadows such as a car's. This replaces it with:
//   1. a quick look around the pixel (8 reads) for what is casting the shadow and how far above it is; nothing there
//      means fully lit and it stops (most sunny ground stops here, cheaper than three's 17 reads);
//   2. a blur whose width grows with that distance (sharp at a wall's foot or under a car, soft at the far end of a
//      tree's shadow), from 16 reads on a scattered (Poisson) disk, turned a different way at every pixel so the blur
//      reads as one smooth edge.
// light.shadow.radius is the widest blur, in shadow-map texels.

/* 16 points spread evenly over a unit disk */
const DISK = [
  [-0.94201624, -0.39906216], [0.94558609, -0.76890725], [-0.09418410, -0.92938870], [0.34495938, 0.29387760],
  [-0.91588581, 0.45771432], [-0.81544232, -0.87912464], [-0.38277543, 0.27676845], [0.97484398, 0.75648379],
  [0.44323325, -0.97511554], [0.53742981, -0.47373420], [-0.26496911, -0.41893023], [0.79197514, 0.19090188],
  [-0.24188840, 0.99706507], [-0.81409955, 0.91437590], [0.19984126, 0.78641367], [0.14383161, -0.14100790],
];
export const SOFT_TAPS = DISK.length;

/** Blur width in texels for a shadow `dist` metres from what casts it (spread: texels per metre on a 2048 map). */
export function penumbra(dist, maxRadius, { spread = 0.6, mapSize = 2048, min = 0.75 } = {}) {
  return Math.min(maxRadius, Math.max(min, dist * spread * mapSize / 2048));
}

const START = "vec2 texelSize = vec2( 1.0 ) / shadowMapSize;\n\t\t\tfloat dx0", END = "( 1.0 / 17.0 );";
const f = (n) => Number(n).toFixed(4);

/**
 * Returns three's shadowmap_pars_fragment with the PCF grid replaced (unchanged if the grid isn't found).
 * @param opts depthRange: the sun shadow camera's far - near, in metres (turns shadow depth into metres);
 *             spread, min: as in penumbra()
 */
export function softShadowChunk(chunk, { depthRange = 600, spread = 0.6, min = 0.75 } = {}) {
  const i = chunk.indexOf(START), j = i < 0 ? -1 : chunk.indexOf(END, i);
  if (i < 0 || j < 0) return chunk;
  const disk = DISK.map(([x, y]) => `vec2( ${x.toFixed(5)}, ${y.toFixed(5)} )`).join(", ");
  const glsl = `vec2 texelSize = vec2( 1.0 ) / shadowMapSize;
			const vec2 ccsDisk[ ${DISK.length} ] = vec2[ ${DISK.length} ]( ${disk} );
			float ccsAng = 6.2831853 * fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) );
			mat2 ccsRot = mat2( cos( ccsAng ), sin( ccsAng ), - sin( ccsAng ), cos( ccsAng ) );
			float ccsBlk = 0.0, ccsN = 0.0;
			for ( int k = 0; k < ${DISK.length}; k += 2 ) {
				float ccsD = unpackRGBAToDepth( texture2D( shadowMap, shadowCoord.xy + ccsRot * ccsDisk[ k ] * texelSize * shadowRadius ) );
				if ( ccsD < shadowCoord.z ) { ccsBlk += ccsD; ccsN += 1.0; }
			}
			if ( ccsN > 0.0 ) {
				float ccsDist = ( shadowCoord.z - ccsBlk / ccsN ) * ${f(depthRange)};
				float ccsR = clamp( ccsDist * ${f(spread)} * shadowMapSize.x / 2048.0, ${f(min)}, max( shadowRadius, ${f(min)} ) );
				shadow = 0.0;
				for ( int k = 0; k < ${DISK.length}; k ++ ) shadow += texture2DCompare( shadowMap, shadowCoord.xy + ccsRot * ccsDisk[ k ] * texelSize * ccsR, shadowCoord.z );
				shadow *= ${f(1 / DISK.length)};
			}`;
  return chunk.slice(0, i) + glsl + chunk.slice(j + END.length);
}

/** Installs the softer filter for every material compiled afterwards (call before the first render). */
export function useSoftShadows(THREE, opts) {
  const c = THREE.ShaderChunk.shadowmap_pars_fragment, next = softShadowChunk(c, opts);
  THREE.ShaderChunk.shadowmap_pars_fragment = next;
  return next !== c;
}
