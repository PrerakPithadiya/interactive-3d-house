import React, { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { ContactShadows, Environment, Lightformer } from '@react-three/drei';
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { SMAAPass } from 'three/examples/jsm/postprocessing/SMAAPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

interface SceneEnvironmentProps {
  sunPos: [number, number, number];
  isEvening: boolean;
  isNight: boolean;
  isCutaway: boolean;
}

const PhotographicFinishShader = {
  uniforms: {
    tDiffuse: { value: null },
    uVignette: { value: 0.22 },
    uContrast: { value: 1.06 },
    uClarity: { value: 0.2 },
    uResolution: { value: new THREE.Vector2(1280, 800) },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uVignette;
    uniform float uContrast;
    uniform float uClarity;
    uniform vec2 uResolution;
    varying vec2 vUv;

    void main() {
      vec4 tex = texture2D(tDiffuse, vUv);
      vec3 col = tex.rgb;

      // Subtle DSLR optical micro-clarity (local contrast unsharp mask)
      vec2 texel = 1.25 / max(uResolution, vec2(1.0));
      vec3 blur = (
        texture2D(tDiffuse, vUv + vec2(texel.x, 0.0)).rgb +
        texture2D(tDiffuse, vUv - vec2(texel.x, 0.0)).rgb +
        texture2D(tDiffuse, vUv + vec2(0.0, texel.y)).rgb +
        texture2D(tDiffuse, vUv - vec2(0.0, texel.y)).rgb
      ) * 0.25;
      col += (col - blur) * uClarity;
      col = max(col, vec3(0.0));

      // Architectural warm sunlit / cool shadow split-toning
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      vec3 shadowTone = col * vec3(0.96, 0.99, 1.045);
      vec3 highlightTone = col * vec3(1.03, 1.01, 0.975);
      col = mix(shadowTone, highlightTone, smoothstep(0.15, 0.78, luma));

      // Gentle photographic S-curve contrast without crushing architectural shadows
      col = mix(col, (col - 0.5) * uContrast + 0.5, 0.45);
      col = max(col, vec3(0.0));

      // Subtle full-frame architectural lens vignette
      vec2 centered = vUv - 0.5;
      float dist = dot(centered, centered);
      float vig = 1.0 - smoothstep(0.18, 0.78, dist) * uVignette;
      col *= vig;

      gl_FragColor = vec4(col, tex.a);
    }
  `,
};

/**
 * Custom GLSL Atmospheric Sky + Multi-Octave FBM Volumetric Cumulus Cloud Dome
 * matching sunlit tropical Kerala daylight, golden hour, and starry dusk/night.
 */
const VolumetricSkyDome: React.FC<{
  sunPos: [number, number, number];
  isEvening: boolean;
  isNight: boolean;
}> = ({ sunPos, isEvening, isNight }) => {
  const matRef = useRef<THREE.ShaderMaterial>(null);

  const uniforms = useMemo(
    () => ({
      uSunDir: { value: new THREE.Vector3(...sunPos).normalize() },
      uIsEvening: { value: isEvening ? 1.0 : 0.0 },
      uIsNight: { value: isNight ? 1.0 : 0.0 },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  useEffect(() => {
    if (!matRef.current) return;
    matRef.current.uniforms.uSunDir.value.set(...sunPos).normalize();
    matRef.current.uniforms.uIsEvening.value = isEvening ? 1.0 : 0.0;
    matRef.current.uniforms.uIsNight.value = isNight ? 1.0 : 0.0;
  }, [sunPos, isEvening, isNight]);

  const vertexShader = /* glsl */ `
    varying vec3 vWorldDir;
    void main() {
      vWorldDir = normalize(position);
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `;

  const fragmentShader = /* glsl */ `
    uniform vec3 uSunDir;
    uniform float uIsEvening;
    uniform float uIsNight;
    varying vec3 vWorldDir;

    float hash21(vec2 p) {
      p = fract(p * vec2(123.34, 456.21));
      p += dot(p, p + 45.32);
      return fract(p.x * p.y);
    }

    float noise(vec2 p) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      vec2 u = f * f * (3.0 - 2.0 * f);
      return mix(
        mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
        mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
        u.y
      );
    }

    float fbm(vec2 p) {
      float v = 0.0;
      float a = 0.5;
      mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
      for (int i = 0; i < 5; i++) {
        v += a * noise(p);
        p = rot * p * 2.04 + vec2(1.7, 9.2);
        a *= 0.5;
      }
      return v;
    }

    void main() {
      vec3 dir = normalize(vWorldDir);
      float h = clamp(dir.y, 0.0, 1.0);

      // Day / Golden Hour / Night sky palettes
      vec3 dayZenith = vec3(0.24, 0.50, 0.82);
      vec3 dayHorizon = vec3(0.75, 0.87, 0.96);
      vec3 eveZenith = vec3(0.22, 0.27, 0.44);
      vec3 eveHorizon = vec3(0.92, 0.63, 0.45);
      vec3 nightZenith = vec3(0.03, 0.05, 0.11);
      vec3 nightHorizon = vec3(0.08, 0.12, 0.20);

      vec3 zenith = mix(dayZenith, eveZenith, uIsEvening);
      zenith = mix(zenith, nightZenith, uIsNight);
      vec3 horizon = mix(dayHorizon, eveHorizon, uIsEvening);
      horizon = mix(horizon, nightHorizon, uIsNight);

      vec3 sky = mix(horizon, zenith, pow(h, 0.52));

      // Mie solar aureole & sun disc
      float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
      vec3 sunGlowColor = mix(vec3(1.0, 0.96, 0.86), vec3(1.0, 0.66, 0.34), uIsEvening);
      sky += sunGlowColor * pow(sunDot, 12.0) * (1.0 - uIsNight * 0.85) * 0.38;
      sky += sunGlowColor * smoothstep(0.9985, 0.9997, sunDot) * (1.0 - uIsNight) * 2.4;

      // Projected sunlit cumulus cloud deck
      if (dir.y > 0.015) {
        vec2 uv = dir.xz / (dir.y + 0.16) * 1.45;
        float n1 = fbm(uv + vec2(2.3, -1.7));
        float n2 = fbm(uv * 2.1 - vec2(4.1, 3.2));
        float density = smoothstep(0.47, 0.78, n1 * 0.72 + n2 * 0.34);

        // Directional self-shadowing inside clouds
        vec2 sunStep = normalize(uSunDir.xz + vec2(0.001)) * 0.085;
        float shadowSample = fbm(uv + sunStep + vec2(2.3, -1.7));
        float lit = clamp(0.55 + (n1 - shadowSample) * 3.4, 0.18, 1.0);

        vec3 cloudLit = mix(vec3(1.02, 1.01, 0.99), vec3(1.0, 0.80, 0.62), uIsEvening);
        cloudLit = mix(cloudLit, vec3(0.20, 0.24, 0.34), uIsNight);
        vec3 cloudShadow = mix(vec3(0.67, 0.74, 0.84), vec3(0.54, 0.44, 0.48), uIsEvening);
        cloudShadow = mix(cloudShadow, vec3(0.09, 0.11, 0.18), uIsNight);

        vec3 cloudCol = mix(cloudShadow, cloudLit, lit);
        float horizonFade = smoothstep(0.015, 0.22, dir.y);
        sky = mix(sky, cloudCol, density * horizonFade * 0.88);
      }

      // Subtle night starfield
      if (uIsNight > 0.05 && dir.y > 0.05) {
        float star = hash21(floor(dir.xz / (dir.y + 0.25) * 240.0));
        float twinkle = smoothstep(0.9965, 0.9998, star) * smoothstep(0.05, 0.35, dir.y);
        sky += vec3(0.85, 0.90, 1.0) * twinkle * uIsNight * 0.9;
      }

      gl_FragColor = vec4(sky, 1.0);
    }
  `;

  return (
    <mesh scale={[120, 120, 120]} frustumCulled={false}>
      <sphereGeometry args={[1, 48, 32]} />
      <shaderMaterial
        ref={matRef}
        uniforms={uniforms}
        vertexShader={vertexShader}
        fragmentShader={fragmentShader}
        side={THREE.BackSide}
        depthWrite={false}
      />
    </mesh>
  );
};

interface ComposerBundle {
  composer: EffectComposer;
  gtaoPass: GTAOPass;
  bloomPass: UnrealBloomPass;
  smaaPass: SMAAPass;
  lensPass: ShaderPass;
}

const PostProcessingRig: React.FC<{ isCutaway: boolean }> = ({ isCutaway }) => {
  const { gl, scene, camera, size } = useThree();
  const bundleRef = useRef<ComposerBundle | null>(null);

  useEffect(() => {
    const rt = new THREE.WebGLRenderTarget(
      Math.max(1, size.width),
      Math.max(1, size.height),
      {
        type: THREE.HalfFloatType,
        samples: 4,
      }
    );
    const comp = new EffectComposer(gl, rt);
    comp.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    comp.setSize(size.width, size.height);

    const renderPass = new RenderPass(scene, camera);
    comp.addPass(renderPass);

    const gtao = new GTAOPass(scene, camera, size.width, size.height);
    gtao.output = GTAOPass.OUTPUT.Default;
    gtao.blendIntensity = isCutaway ? 0.54 : 0.72;
    gtao.updateGtaoMaterial({
      radius: 0.56,
      distanceExponent: 1.75,
      thickness: 1.05,
      scale: 1.0,
      samples: 16,
    });
    gtao.updatePdMaterial({
      lumaPhi: 10,
      depthPhi: 2,
      normalPhi: 3.2,
      radius: 4,
    });
    comp.addPass(gtao);

    const bloom = new UnrealBloomPass(
      new THREE.Vector2(size.width, size.height),
      isCutaway ? 0.035 : 0.085,
      0.38,
      0.94
    );
    comp.addPass(bloom);

    const smaa = new SMAAPass();
    comp.addPass(smaa);

    const lens = new ShaderPass(PhotographicFinishShader);
    const initDpr = Math.min(window.devicePixelRatio || 1, 2);
    lens.uniforms.uVignette.value = isCutaway ? 0.08 : 0.22;
    lens.uniforms.uContrast.value = isCutaway ? 1.02 : 1.07;
    lens.uniforms.uClarity.value = isCutaway ? 0.08 : 0.2;
    lens.uniforms.uResolution.value.set(size.width * initDpr, size.height * initDpr);
    comp.addPass(lens);

    const outputPass = new OutputPass();
    comp.addPass(outputPass);

    bundleRef.current = {
      composer: comp,
      gtaoPass: gtao,
      bloomPass: bloom,
      smaaPass: smaa,
      lensPass: lens,
    };

    return () => {
      bundleRef.current = null;
      gtao.dispose();
      bloom.dispose();
      smaa.dispose();
      lens.dispose();
      comp.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gl, scene, camera]);

  useEffect(() => {
    const bundle = bundleRef.current;
    if (!bundle) return;
    bundle.gtaoPass.blendIntensity = isCutaway ? 0.54 : 0.72;
    bundle.bloomPass.strength = isCutaway ? 0.035 : 0.085;
    bundle.lensPass.uniforms.uVignette.value = isCutaway ? 0.08 : 0.22;
    bundle.lensPass.uniforms.uContrast.value = isCutaway ? 1.02 : 1.07;
    bundle.lensPass.uniforms.uClarity.value = isCutaway ? 0.08 : 0.2;
  }, [isCutaway]);

  useEffect(() => {
    const bundle = bundleRef.current;
    if (!bundle) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    bundle.composer.setPixelRatio(dpr);
    bundle.composer.setSize(size.width, size.height);
    bundle.gtaoPass.setSize(size.width, size.height);
    bundle.smaaPass.setSize(size.width * dpr, size.height * dpr);
    bundle.lensPass.uniforms.uResolution.value.set(size.width * dpr, size.height * dpr);
  }, [size.width, size.height]);

  useFrame(() => {
    bundleRef.current?.composer.render();
  }, 1);

  return null;
};

export const SceneEnvironment: React.FC<SceneEnvironmentProps> = ({
  sunPos,
  isEvening,
  isNight,
  isCutaway,
}) => {
  return (
    <>
      {/* Volumetric GLSL Cumulus Cloud & Atmospheric Sky Dome */}
      {!isCutaway && (
        <VolumetricSkyDome sunPos={sunPos} isEvening={isEvening} isNight={isNight} />
      )}

      {/* Rich Multi-Ring HDR IBL for Realistic Glass Sky/Canopy Reflections & Metallic Clearcoat */}
      <Environment
        key={isNight ? 'night' : isEvening ? 'evening' : 'day'}
        resolution={256}
        frames={1}
        environmentIntensity={isNight ? 0.38 : isEvening ? 0.72 : 1.02}
      >
        {/* Overhead Sky Vault */}
        <Lightformer
          form="rect"
          intensity={isNight ? 0.4 : isEvening ? 1.2 : 2.1}
          color={isNight ? '#34476e' : isEvening ? '#e8b48e' : '#bfe0fc'}
          scale={[34, 34, 1]}
          position={[0, 14, 0]}
          rotation={[Math.PI / 2, 0, 0]}
        />
        {/* Sunlit Cloud Bank Reflections (shows bright cloud patches in window glass & SUV hood!) */}
        <Lightformer
          form="circle"
          intensity={isNight ? 0.2 : isEvening ? 2.8 : 4.2}
          color={isNight ? '#586d96' : isEvening ? '#ffd3a3' : '#ffffff'}
          scale={[10, 6, 1]}
          position={[-6, 10, 12]}
          target={[0, 2, 0]}
        />
        <Lightformer
          form="circle"
          intensity={isNight ? 0.2 : isEvening ? 2.4 : 3.4}
          color={isNight ? '#4f628c' : isEvening ? '#ffbe82' : '#fffdf8'}
          scale={[9, 5, 1]}
          position={[9, 9, 10]}
          target={[0, 2, 0]}
        />
        {/* Primary Warm Sun Specular Highlight */}
        <Lightformer
          form="circle"
          intensity={isNight ? 0.55 : isEvening ? 3.8 : 5.0}
          color={isNight ? '#8ca8e0' : isEvening ? '#ffc480' : '#fff6e3'}
          scale={[6, 6, 1]}
          position={sunPos}
          target={[0, 2, 0]}
        />
        {/* Tropical Canopy Green Side Bounce (natural foliage reflection in side windows) */}
        <Lightformer
          form="rect"
          intensity={isNight ? 0.2 : 1.15}
          color={isNight ? '#1d2b24' : '#587d48'}
          scale={[28, 8, 1]}
          position={[-16, 3.5, 0]}
          target={[0, 2, 0]}
        />
        <Lightformer
          form="rect"
          intensity={isNight ? 0.2 : 1.15}
          color={isNight ? '#1d2b24' : '#5e834d'}
          scale={[28, 8, 1]}
          position={[16, 3.5, 0]}
          target={[0, 2, 0]}
        />
        {/* Warm Sandstone & Lawn Ground Bounce */}
        <Lightformer
          form="rect"
          intensity={isNight ? 0.15 : 0.85}
          color="#a89e84"
          scale={[36, 36, 1]}
          position={[0, -5, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
        />
      </Environment>

      {/* Soft Contact Shadows in Cutaway / Studio Inspection Mode */}
      {isCutaway && (
        <ContactShadows
          position={[0, 0.01, 0]}
          opacity={0.44}
          scale={24}
          blur={2.1}
          far={4.5}
          color="#24201a"
        />
      )}

      <PostProcessingRig isCutaway={isCutaway} />
    </>
  );
};
