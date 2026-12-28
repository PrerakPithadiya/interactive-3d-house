import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal, useFrame, useThree } from '@react-three/fiber';
import { ContactShadows, Lightformer } from '@react-three/drei';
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
  dawnWeight?: number;
  duskWeight?: number;
  nightWeight?: number;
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
      vec3 col = clamp(tex.rgb, 0.0, 1.0);

      // Subtle DSLR optical micro-clarity in tone-mapped sRGB space (no HDR ringing)
      vec2 texel = 1.25 / max(uResolution, vec2(1.0));
      vec3 blur = (
        texture2D(tDiffuse, vUv + vec2(texel.x, 0.0)).rgb +
        texture2D(tDiffuse, vUv - vec2(texel.x, 0.0)).rgb +
        texture2D(tDiffuse, vUv + vec2(0.0, texel.y)).rgb +
        texture2D(tDiffuse, vUv - vec2(0.0, texel.y)).rgb
      ) * 0.25;
      col = clamp(col + (col - clamp(blur, 0.0, 1.0)) * uClarity, 0.0, 1.0);

      // Architectural warm sunlit / cool shadow split-toning in perceptual sRGB
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      vec3 shadowTone = col * vec3(0.96, 0.99, 1.045);
      vec3 highlightTone = col * vec3(1.03, 1.01, 0.975);
      col = mix(shadowTone, highlightTone, smoothstep(0.15, 0.78, luma));

      // Gentle photographic contrast around sRGB mid-gray (0.5)
      col = mix(col, (col - 0.5) * uContrast + 0.5, 0.45);
      col = clamp(col, 0.0, 1.0);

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
  goldenWeight: number;
  dawnMix: number;
  nightWeight: number;
}> = ({ sunPos, goldenWeight, dawnMix, nightWeight }) => {
  const matRef = useRef<THREE.ShaderMaterial>(null);
  const clampedEvening = goldenWeight * (1 - nightWeight);

  const uniforms = useMemo(
    () => ({
      uSunDir: { value: new THREE.Vector3(...sunPos).normalize() },
      uIsEvening: { value: clampedEvening },
      uDawnMix: { value: dawnMix },
      uIsNight: { value: nightWeight },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  useEffect(() => {
    if (!matRef.current) return;
    matRef.current.uniforms.uSunDir.value.set(...sunPos).normalize();
    matRef.current.uniforms.uIsEvening.value = clampedEvening;
    matRef.current.uniforms.uDawnMix.value = dawnMix;
    matRef.current.uniforms.uIsNight.value = nightWeight;
  }, [sunPos, clampedEvening, dawnMix, nightWeight]);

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
    uniform float uDawnMix;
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

      float wNight = clamp(uIsNight, 0.0, 1.0);
      float wEve = clamp(uIsEvening, 0.0, 1.0) * (1.0 - wNight);
      float wDay = max(0.0, 1.0 - wNight - wEve);
      float wSum = max(wDay + wEve + wNight, 0.0001);
      wDay /= wSum;
      wEve /= wSum;
      wNight /= wSum;
      float dawnBlend = clamp(uDawnMix, 0.0, 1.0);

      // Day / Dawn / Dusk / Night sky palettes
      vec3 dayZenith = vec3(0.24, 0.50, 0.82);
      vec3 dayHorizon = vec3(0.75, 0.87, 0.96);
      vec3 dawnZenith = vec3(0.28, 0.44, 0.72);
      vec3 dawnHorizon = vec3(0.93, 0.74, 0.62);
      vec3 duskZenith = vec3(0.22, 0.27, 0.44);
      vec3 duskHorizon = vec3(0.92, 0.63, 0.45);
      vec3 nightZenith = vec3(0.03, 0.05, 0.11);
      vec3 nightHorizon = vec3(0.08, 0.12, 0.20);

      vec3 twilightZenith = mix(duskZenith, dawnZenith, dawnBlend);
      vec3 twilightHorizon = mix(duskHorizon, dawnHorizon, dawnBlend);

      vec3 zenith = dayZenith * wDay + twilightZenith * wEve + nightZenith * wNight;
      vec3 horizon = dayHorizon * wDay + twilightHorizon * wEve + nightHorizon * wNight;

      vec3 sky = mix(horizon, zenith, pow(h, 0.52));

      // Mie solar aureole & sun disc (cool moonlight halo at night, never orange sunset glow)
      float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
      vec3 twilightGlow = mix(vec3(1.0, 0.66, 0.34), vec3(1.0, 0.78, 0.56), dawnBlend);
      vec3 sunGlowColor = vec3(1.0, 0.96, 0.86) * wDay + twilightGlow * wEve + vec3(0.72, 0.82, 1.0) * wNight;
      sky += sunGlowColor * pow(sunDot, 12.0) * (1.0 - wNight * 0.85) * 0.38;
      sky += sunGlowColor * smoothstep(0.9985, 0.9997, sunDot) * (1.0 - wNight) * 2.4;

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

        vec3 twilightCloudLit = mix(vec3(1.0, 0.80, 0.62), vec3(1.0, 0.86, 0.74), dawnBlend);
        vec3 twilightCloudShadow = mix(vec3(0.54, 0.44, 0.48), vec3(0.58, 0.54, 0.62), dawnBlend);
        vec3 cloudLit = vec3(1.02, 1.01, 0.99) * wDay + twilightCloudLit * wEve + vec3(0.20, 0.24, 0.34) * wNight;
        vec3 cloudShadow = vec3(0.67, 0.74, 0.84) * wDay + twilightCloudShadow * wEve + vec3(0.09, 0.11, 0.18) * wNight;

        vec3 cloudCol = mix(cloudShadow, cloudLit, lit);
        float horizonFade = smoothstep(0.015, 0.22, dir.y);
        sky = mix(sky, cloudCol, density * horizonFade * 0.88);
      }

      // Subtle night starfield
      if (wNight > 0.05 && dir.y > 0.05) {
        float star = hash21(floor(dir.xz / (dir.y + 0.25) * 240.0));
        float twinkle = smoothstep(0.9965, 0.9998, star) * smoothstep(0.05, 0.35, dir.y);
        sky += vec3(0.85, 0.90, 1.0) * twinkle * wNight * 0.9;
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
  renderPass: RenderPass;
  gtaoPass: GTAOPass;
  bloomPass: UnrealBloomPass;
  outputPass: OutputPass;
  smaaPass: SMAAPass;
  lensPass: ShaderPass;
}

const isMaterialTransparentForAO = (mat: THREE.Material | THREE.Material[]): boolean => {
  const check = (m: THREE.Material): boolean =>
    m.transparent ||
    m.opacity < 1 ||
    !m.depthWrite ||
    ((m as THREE.MeshPhysicalMaterial).transmission ?? 0) > 0;
  return Array.isArray(mat) ? mat.every(check) : Boolean(mat && check(mat));
};

const PostProcessingRig: React.FC<{ isCutaway: boolean }> = ({ isCutaway }) => {
  const { gl, scene, camera, size } = useThree();
  const bundleRef = useRef<ComposerBundle | null>(null);

  useEffect(() => {
    const initDpr = Math.min(window.devicePixelRatio || 1, 2);
    const effectiveW = Math.max(1, Math.round(size.width * initDpr));
    const effectiveH = Math.max(1, Math.round(size.height * initDpr));

    const rt = new THREE.WebGLRenderTarget(effectiveW, effectiveH, {
      type: THREE.HalfFloatType,
      samples: 4,
    });
    const comp = new EffectComposer(gl, rt);
    comp.setPixelRatio(initDpr);
    comp.setSize(size.width, size.height);

    const renderPass = new RenderPass(scene, camera);
    comp.addPass(renderPass);

    const gtao = new GTAOPass(scene, camera, effectiveW, effectiveH);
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

    // Exclude transparent meshes (glass, curtains, light cones, sky dome) from GTAO normal/depth G-buffer
    const originalGtaoRender = gtao.render.bind(gtao);
    const hiddenForAo: THREE.Object3D[] = [];
    gtao.render = (renderer, writeBuffer, readBuffer, deltaTime, maskActive) => {
      hiddenForAo.length = 0;
      scene.traverse((obj) => {
        if (!obj.visible) return;
        const mesh = obj as THREE.Mesh;
        if (mesh.isMesh && isMaterialTransparentForAO(mesh.material)) {
          obj.visible = false;
          hiddenForAo.push(obj);
        }
      });
      try {
        originalGtaoRender(renderer, writeBuffer, readBuffer, deltaTime, maskActive);
      } finally {
        for (let i = 0; i < hiddenForAo.length; i++) {
          hiddenForAo[i].visible = true;
        }
        hiddenForAo.length = 0;
      }
    };
    comp.addPass(gtao);

    const bloom = new UnrealBloomPass(
      new THREE.Vector2(effectiveW, effectiveH),
      isCutaway ? 0.035 : 0.085,
      0.38,
      0.94
    );
    comp.addPass(bloom);

    // Tone-map (AgX) and convert to sRGB before SMAA & photographic finish
    const outputPass = new OutputPass();
    comp.addPass(outputPass);

    const smaa = new SMAAPass();
    comp.addPass(smaa);

    const lens = new ShaderPass(PhotographicFinishShader);
    lens.uniforms.uVignette.value = isCutaway ? 0.08 : 0.22;
    lens.uniforms.uContrast.value = isCutaway ? 1.02 : 1.06;
    lens.uniforms.uClarity.value = isCutaway ? 0.06 : 0.14;
    lens.uniforms.uResolution.value.set(effectiveW, effectiveH);
    comp.addPass(lens);

    bundleRef.current = {
      composer: comp,
      renderPass,
      gtaoPass: gtao,
      bloomPass: bloom,
      outputPass,
      smaaPass: smaa,
      lensPass: lens,
    };

    return () => {
      bundleRef.current = null;
      renderPass.dispose();
      gtao.dispose();
      gtao.gtaoMaterial.dispose();
      gtao.blendMaterial.dispose();
      bloom.dispose();
      outputPass.dispose();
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
    bundle.lensPass.uniforms.uContrast.value = isCutaway ? 1.02 : 1.06;
    bundle.lensPass.uniforms.uClarity.value = isCutaway ? 0.06 : 0.14;
  }, [isCutaway]);

  useEffect(() => {
    const bundle = bundleRef.current;
    if (!bundle) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const effectiveW = Math.max(1, Math.round(size.width * dpr));
    const effectiveH = Math.max(1, Math.round(size.height * dpr));
    bundle.composer.setPixelRatio(dpr);
    bundle.composer.setSize(size.width, size.height);
    bundle.gtaoPass.setSize(effectiveW, effectiveH);
    bundle.smaaPass.setSize(effectiveW, effectiveH);
    bundle.lensPass.uniforms.uResolution.value.set(effectiveW, effectiveH);
  }, [size.width, size.height]);

  useFrame(() => {
    bundleRef.current?.composer.render();
  }, 1);

  return null;
};

function setSceneEnvironment(
  targetScene: THREE.Scene,
  env: THREE.Texture | null,
  intensity?: number
): void {
  targetScene.environment = env;
  if (intensity !== undefined) {
    targetScene.environmentIntensity = intensity;
  }
}

function updateCubeEnvironment(
  renderer: THREE.WebGLRenderer,
  cubeCam: THREE.CubeCamera,
  virtualScene: THREE.Scene
): void {
  const autoClear = renderer.autoClear;
  renderer.autoClear = true;
  cubeCam.update(renderer, virtualScene);
  renderer.autoClear = autoClear;
}

const _scratchColorDay = new THREE.Color();
const _scratchColorDawn = new THREE.Color();
const _scratchColorDusk = new THREE.Color();
const _scratchColorNight = new THREE.Color();
const _scratchColorOut = new THREE.Color();
const _scratchSunDir = new THREE.Vector3();

function blendTimeColor(
  dayHex: string,
  dawnHex: string,
  duskHex: string,
  nightHex: string,
  dayWeight: number,
  dawnWeight: number,
  duskWeight: number,
  nightWeight: number
): string {
  _scratchColorDay.set(dayHex);
  _scratchColorDawn.set(dawnHex);
  _scratchColorDusk.set(duskHex);
  _scratchColorNight.set(nightHex);
  _scratchColorOut.setRGB(
    _scratchColorDay.r * dayWeight +
      _scratchColorDawn.r * dawnWeight +
      _scratchColorDusk.r * duskWeight +
      _scratchColorNight.r * nightWeight,
    _scratchColorDay.g * dayWeight +
      _scratchColorDawn.g * dawnWeight +
      _scratchColorDusk.g * duskWeight +
      _scratchColorNight.g * nightWeight,
    _scratchColorDay.b * dayWeight +
      _scratchColorDawn.b * dawnWeight +
      _scratchColorDusk.b * duskWeight +
      _scratchColorNight.b * nightWeight
  );
  return `#${_scratchColorOut.getHexString()}`;
}

/**
 * Persistent HDR IBL environment portal: keeps a single WebGLCubeRenderTarget
 * and scene.environment texture across time-of-day changes, updating cubemap
 * lighting in-place (throttled when sun angle or phase weights move significantly)
 * to prevent IBL teardown and WebGL shader recompiles.
 */
const PersistentEnvironment: React.FC<{
  sunPos: [number, number, number];
  dayWeight: number;
  dawnWeight: number;
  duskWeight: number;
  nightWeight: number;
}> = ({ sunPos, dayWeight, dawnWeight, duskWeight, nightWeight }) => {
  const { gl, scene } = useThree();
  const cubeCamRef = useRef<THREE.CubeCamera>(null);
  const [virtualScene] = useState(() => new THREE.Scene());
  const fbo = useMemo(() => {
    const rt = new THREE.WebGLCubeRenderTarget(256);
    rt.texture.type = THREE.HalfFloatType;
    return rt;
  }, []);

  const lastSnapshotRef = useRef({
    sunDir: new THREE.Vector3(0, 1, 0),
    dawn: -1,
    dusk: -1,
    night: -1,
    lastUpdateMs: 0,
    initialized: false,
  });
  const pendingCubeUpdateRef = useRef(true);

  useEffect(() => {
    return () => {
      fbo.dispose();
    };
  }, [fbo]);

  useLayoutEffect(() => {
    const prevEnv = scene.environment;
    const prevIntensity = scene.environmentIntensity;
    setSceneEnvironment(scene, fbo.texture);
    return () => {
      setSceneEnvironment(scene, prevEnv, prevIntensity);
    };
  }, [scene, fbo]);

  const envIntensity =
    dayWeight * 1.02 + dawnWeight * 0.82 + duskWeight * 0.72 + nightWeight * 0.38;

  useLayoutEffect(() => {
    setSceneEnvironment(scene, fbo.texture, envIntensity);
  }, [scene, fbo, envIntensity]);

  useEffect(() => {
    const snap = lastSnapshotRef.current;
    _scratchSunDir.set(...sunPos).normalize();
    const sunMoved = !snap.initialized || snap.sunDir.dot(_scratchSunDir) < 0.996;
    const weightsMoved =
      Math.abs(snap.dawn - dawnWeight) >= 0.06 ||
      Math.abs(snap.dusk - duskWeight) >= 0.06 ||
      Math.abs(snap.night - nightWeight) >= 0.06;
    const endpointChanged =
      (dawnWeight === 0 && snap.dawn !== 0) ||
      (duskWeight === 0 && snap.dusk !== 0) ||
      (nightWeight === 0 && snap.night !== 0) ||
      (nightWeight === 1 && snap.night !== 1);

    if (sunMoved || weightsMoved || endpointChanged) {
      pendingCubeUpdateRef.current = true;
    }
  }, [sunPos, dawnWeight, duskWeight, nightWeight]);

  useFrame(() => {
    if (!pendingCubeUpdateRef.current || !cubeCamRef.current) return;
    const now = performance.now();
    const snap = lastSnapshotRef.current;
    if (snap.initialized && now - snap.lastUpdateMs < 80) return;

    updateCubeEnvironment(gl, cubeCamRef.current, virtualScene);
    snap.sunDir.set(...sunPos).normalize();
    snap.dawn = dawnWeight;
    snap.dusk = duskWeight;
    snap.night = nightWeight;
    snap.lastUpdateMs = now;
    snap.initialized = true;
    pendingCubeUpdateRef.current = false;
  });

  const skyVaultColor = useMemo(
    () =>
      blendTimeColor(
        '#bfe0fc',
        '#d2def5',
        '#e8b48e',
        '#34476e',
        dayWeight,
        dawnWeight,
        duskWeight,
        nightWeight
      ),
    [dayWeight, dawnWeight, duskWeight, nightWeight]
  );
  const cloud1Color = useMemo(
    () =>
      blendTimeColor(
        '#ffffff',
        '#ffe1c2',
        '#ffd3a3',
        '#586d96',
        dayWeight,
        dawnWeight,
        duskWeight,
        nightWeight
      ),
    [dayWeight, dawnWeight, duskWeight, nightWeight]
  );
  const cloud2Color = useMemo(
    () =>
      blendTimeColor(
        '#fffdf8',
        '#ffd2b0',
        '#ffbe82',
        '#4f628c',
        dayWeight,
        dawnWeight,
        duskWeight,
        nightWeight
      ),
    [dayWeight, dawnWeight, duskWeight, nightWeight]
  );
  const sunSpecColor = useMemo(
    () =>
      blendTimeColor(
        '#fff6e3',
        '#ffd4a6',
        '#ffc480',
        '#8ca8e0',
        dayWeight,
        dawnWeight,
        duskWeight,
        nightWeight
      ),
    [dayWeight, dawnWeight, duskWeight, nightWeight]
  );
  const canopyLeftColor = useMemo(
    () =>
      blendTimeColor(
        '#587d48',
        '#527546',
        '#4d6940',
        '#1d2b24',
        dayWeight,
        dawnWeight,
        duskWeight,
        nightWeight
      ),
    [dayWeight, dawnWeight, duskWeight, nightWeight]
  );
  const canopyRightColor = useMemo(
    () =>
      blendTimeColor(
        '#5e834d',
        '#587b4b',
        '#526e44',
        '#1d2b24',
        dayWeight,
        dawnWeight,
        duskWeight,
        nightWeight
      ),
    [dayWeight, dawnWeight, duskWeight, nightWeight]
  );

  const skyVaultIntensity =
    dayWeight * 2.1 + dawnWeight * 1.45 + duskWeight * 1.2 + nightWeight * 0.4;
  const cloud1Intensity =
    dayWeight * 4.2 + dawnWeight * 3.1 + duskWeight * 2.8 + nightWeight * 0.2;
  const cloud2Intensity =
    dayWeight * 3.4 + dawnWeight * 2.6 + duskWeight * 2.4 + nightWeight * 0.2;
  const sunSpecIntensity =
    dayWeight * 5.0 + dawnWeight * 4.0 + duskWeight * 3.8 + nightWeight * 0.55;
  const canopyIntensity = (1 - nightWeight) * 1.15 + nightWeight * 0.2;
  const groundIntensity = (1 - nightWeight) * 0.85 + nightWeight * 0.15;

  return (
    <>
      {createPortal(
        <>
          <cubeCamera ref={cubeCamRef} args={[0.1, 1000, fbo]} />
          {/* Overhead Sky Vault */}
          <Lightformer
            form="rect"
            intensity={skyVaultIntensity}
            color={skyVaultColor}
            scale={[34, 34, 1]}
            position={[0, 14, 0]}
            rotation={[Math.PI / 2, 0, 0]}
          />
          {/* Sunlit Cloud Bank Reflections (shows bright cloud patches in window glass & SUV hood!) */}
          <Lightformer
            form="circle"
            intensity={cloud1Intensity}
            color={cloud1Color}
            scale={[10, 6, 1]}
            position={[-6, 10, 12]}
            target={[0, 2, 0]}
          />
          <Lightformer
            form="circle"
            intensity={cloud2Intensity}
            color={cloud2Color}
            scale={[9, 5, 1]}
            position={[9, 9, 10]}
            target={[0, 2, 0]}
          />
          {/* Primary Warm Sun Specular Highlight */}
          <Lightformer
            form="circle"
            intensity={sunSpecIntensity}
            color={sunSpecColor}
            scale={[6, 6, 1]}
            position={sunPos}
            target={[0, 2, 0]}
          />
          {/* Tropical Canopy Green Side Bounce (natural foliage reflection in side windows) */}
          <Lightformer
            form="rect"
            intensity={canopyIntensity}
            color={canopyLeftColor}
            scale={[28, 8, 1]}
            position={[-16, 3.5, 0]}
            target={[0, 2, 0]}
          />
          <Lightformer
            form="rect"
            intensity={canopyIntensity}
            color={canopyRightColor}
            scale={[28, 8, 1]}
            position={[16, 3.5, 0]}
            target={[0, 2, 0]}
          />
          {/* Warm Sandstone & Lawn Ground Bounce */}
          <Lightformer
            form="rect"
            intensity={groundIntensity}
            color="#a89e84"
            scale={[36, 36, 1]}
            position={[0, -5, 0]}
            rotation={[-Math.PI / 2, 0, 0]}
          />
        </>,
        virtualScene
      )}
    </>
  );
};

export const SceneEnvironment: React.FC<SceneEnvironmentProps> = ({
  sunPos,
  isEvening,
  isNight,
  isCutaway,
  dawnWeight,
  duskWeight,
  nightWeight,
}) => {
  const effNight = nightWeight ?? (isNight ? 1 : 0);
  const effDawn = dawnWeight ?? 0;
  const effDusk = duskWeight ?? (isEvening && !isNight ? 1 : 0);
  const effGolden = Math.min(1, effDawn + effDusk);
  const effDay = Math.max(0, 1 - effNight - effGolden);
  const dawnMix = effGolden > 1e-4 ? effDawn / effGolden : 0;

  return (
    <>
      {/* Volumetric GLSL Cumulus Cloud & Atmospheric Sky Dome */}
      {!isCutaway && (
        <VolumetricSkyDome
          sunPos={sunPos}
          goldenWeight={effGolden}
          dawnMix={dawnMix}
          nightWeight={effNight}
        />
      )}

      {/* Rich Multi-Ring HDR IBL for Realistic Glass Sky/Canopy Reflections & Metallic Clearcoat */}
      <PersistentEnvironment
        sunPos={sunPos}
        dayWeight={effDay}
        dawnWeight={effDawn}
        duskWeight={effDusk}
        nightWeight={effNight}
      />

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
