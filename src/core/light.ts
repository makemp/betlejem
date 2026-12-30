// Cheaper lighting for LIGHT: the same lights and the same colours, with fewer samples and no gloss where nobody would see it.
import * as THREE from 'three';
import { LIGHT } from './device.ts';

/** Changes three.js's own shader text, so it has to run before the first material is compiled. */
export function lightenShaders() {
  if (!LIGHT) return;
  const C = THREE.ShaderChunk as Record<string, string>,
    swap = (chunk: string, from: string | RegExp, to: string) => {
      const s = C[chunk].replace(from, to);
      if (s === C[chunk]) console.warn(`light: nothing to change in ${chunk}`);
      C[chunk] = s;
    };
  // one filtered shadow sample instead of five
  swap(
    'shadowmap_pars_fragment',
    /float phi = interleavedGradientNoise\( gl_FragCoord\.xy \) \* PI2;\s*shadow = \([\s\S]*?\) \* 0\.2;/,
    'shadow = texture( shadowMap, shadowCoord.xyz );',
  );
  swap(
    'shadowmap_pars_fragment',
    /float phi = interleavedGradientNoise\( gl_FragCoord\.xy \) \* PI2;\s*shadow = 0\.0;[\s\S]*?shadow \*= 0\.2;/,
    'vec3 aD_ = abs( bd3D ); shadow = texture( shadowMap, vec4( bd3D, depthA + depthB / max( max( aD_.x, aD_.y ), aD_.z ) ) );',
  );
  // flames light things but only metal, water and eyes glint in them
  swap(
    'lights_fragment_begin',
    'RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );',
    `#if defined( STANDARD ) && ! defined( SHINY )
      reflectedLight.directDiffuse += directLight.color * ( saturate( dot( geometryNormal, directLight.direction ) ) * RECIPROCAL_PI ) * material.diffuseContribution;
    #else
      RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
    #endif`,
  );
  // the sky seen in a rough surface is just its average colour
  swap(
    'lights_fragment_maps',
    'vec3 iblRadiance = getIBLRadiance( geometryViewDir, geometryNormal, material.roughness );',
    `#if defined( STANDARD ) && ! defined( SHINY )
      vec3 iblRadiance = iblIrradiance_;
    #else
      vec3 iblRadiance = getIBLRadiance( geometryViewDir, geometryNormal, material.roughness );
    #endif`,
  );
  swap(
    'lights_fragment_maps',
    'irradiance += getIBLIrradiance( geometryNormal );',
    'vec3 ibl_ = getIBLIrradiance( geometryNormal ); irradiance += ibl_; iblIrradiance_ = ibl_ * RECIPROCAL_PI;',
  );
  swap('lights_fragment_maps', '#if defined( RE_IndirectDiffuse )', 'vec3 iblIrradiance_ = vec3( 0.0 );\n#if defined( RE_IndirectDiffuse )');
}
/** marks a material whose highlights matter */
export function shiny<M extends THREE.Material>(m: M): M {
  if (LIGHT) m.defines = { ...m.defines, SHINY: '' };
  return m;
}
