import * as THREE from 'three';

/**
 * Custom Three.js `onBeforeCompile` shader patches for photorealistic
 * architectural weathering, ground-contact ambient occlusion, and
 * macro-scale anti-tiling variation on stucco, brick, and lawn surfaces.
 */

const GLSL_NOISE_HELPERS = /* glsl */ `
float archHash21(vec2 p) {
  p = fract(p * vec2(234.34, 435.345));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}

float archNoise2D(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(archHash21(i), archHash21(i + vec2(1.0, 0.0)), u.x),
    mix(archHash21(i + vec2(0.0, 1.0)), archHash21(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float archFbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * archNoise2D(p);
    p *= 2.03;
    a *= 0.5;
  }
  return v;
}
`;

/**
 * Applies subtle ground-splash occlusion, under-soffit crease shading, and
 * organic plaster patch variation to architectural stucco materials.
 */
export function patchStuccoMaterial(mat: THREE.MeshStandardMaterial): void {
  mat.customProgramCacheKey = () => 'arch-stucco-weathering-v2';
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vArchWorldPos;`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vec4 archWp = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          archWp = instanceMatrix * archWp;
        #endif
        archWp = modelMatrix * archWp;
        vArchWorldPos = archWp.xyz;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vArchWorldPos;
        ${GLSL_NOISE_HELPERS}`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        // Subtle world-space plaster variation (breaks up tiling on large walls)
        float plasterMacro = archFbm(vArchWorldPos.xz * 0.45 + vArchWorldPos.y * 0.25);
        diffuseColor.rgb *= mix(0.955, 1.025, plasterMacro);

        // Ground-contact dampness & subtle warm soil splash (0 .. 0.42m)
        float groundBand = 1.0 - smoothstep(0.0, 0.44, max(0.0, vArchWorldPos.y));
        float splashNoise = archNoise2D(vArchWorldPos.xz * 3.8 + vArchWorldPos.y * 6.0);
        vec3 soilTint = vec3(0.84, 0.80, 0.74);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * soilTint, groundBand * (0.45 + 0.35 * splashNoise));

        // Localized under-eave ambient occlusion near ground eave (y ~ 2.65..3.15)
        // and upper roof eave (y ~ 5.8..6.4) without darkening the upper wall body
        float groundEaveAO =
          smoothstep(2.65, 3.10, vArchWorldPos.y) * (1.0 - smoothstep(3.12, 3.35, vArchWorldPos.y));
        float upperEaveAO =
          smoothstep(5.80, 6.25, vArchWorldPos.y) * (1.0 - smoothstep(6.30, 6.45, vArchWorldPos.y));
        float eaveShadow = 1.0 - max(groundEaveAO, upperEaveAO) * 0.04;
        diffuseColor.rgb *= eaveShadow;`
      );
  };
}

/**
 * Applies kiln-fired clay brick variation and subtle mortar depth shading
 * in world space so long masonry walls never show repetitive patterns.
 */
export function patchBrickMaterial(mat: THREE.MeshStandardMaterial): void {
  mat.customProgramCacheKey = () => 'arch-brick-variation-v2';
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vBrickWorldPos;`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vec4 brickWp = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          brickWp = instanceMatrix * brickWp;
        #endif
        brickWp = modelMatrix * brickWp;
        vBrickWorldPos = brickWp.xyz;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vBrickWorldPos;
        ${GLSL_NOISE_HELPERS}`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float clayPlan = archFbm(vec2(vBrickWorldPos.x, vBrickWorldPos.z) * 0.55);
        float clayElev = archFbm(vec2(clayPlan * 5.0, vBrickWorldPos.y * 0.55));
        float clayMacro = mix(clayPlan, clayElev, 0.45);
        float warmShift = (clayMacro - 0.5) * 0.14;
        diffuseColor.rgb *= vec3(1.0 + warmShift, 1.0 + warmShift * 0.5, 1.0 - warmShift * 0.4);`
      );
  };
}

/**
 * Eliminates repeating grid artifacts on the huge site lawn by blending
 * world-space sunlit meadow patches, clover greens, and subtle soil tones.
 */
export function patchLawnMaterial(mat: THREE.MeshStandardMaterial): void {
  mat.customProgramCacheKey = () => 'arch-lawn-macro-v2';
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vLawnWorldPos;`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vec4 lawnWp = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          lawnWp = instanceMatrix * lawnWp;
        #endif
        lawnWp = modelMatrix * lawnWp;
        vLawnWorldPos = lawnWp.xyz;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vLawnWorldPos;
        ${GLSL_NOISE_HELPERS}`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float meadowMacro = archFbm(vLawnWorldPos.xz * 0.22);
        float microClump = archFbm(vLawnWorldPos.xz * 1.65);
        vec3 lushTint = vec3(0.86, 1.05, 0.78);
        vec3 dryTint = vec3(1.06, 0.98, 0.80);
        vec3 shadeTint = mix(lushTint, dryTint, smoothstep(0.32, 0.74, meadowMacro));
        diffuseColor.rgb *= mix(shadeTint, vec3(1.0), 0.32) * mix(0.88, 1.12, microClump);`
      );
  };
}
