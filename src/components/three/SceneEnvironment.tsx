import React, { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { ContactShadows, Environment, Lightformer, Sky } from '@react-three/drei';
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

interface SceneEnvironmentProps {
  sunPos: [number, number, number];
  isEvening: boolean;
  isNight: boolean;
  isCutaway: boolean;
}

interface ComposerBundle {
  composer: EffectComposer;
  gtaoPass: GTAOPass;
  bloomPass: UnrealBloomPass;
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
    gtao.blendIntensity = isCutaway ? 0.52 : 0.68;
    gtao.updateGtaoMaterial({
      radius: 0.48,
      distanceExponent: 1.85,
      thickness: 1.0,
      scale: 1.0,
      samples: 14,
    });
    gtao.updatePdMaterial({
      lumaPhi: 10,
      depthPhi: 2,
      normalPhi: 3,
      radius: 4,
    });
    comp.addPass(gtao);

    const bloom = new UnrealBloomPass(
      new THREE.Vector2(size.width, size.height),
      isCutaway ? 0.04 : 0.075,
      0.35,
      0.97
    );
    comp.addPass(bloom);

    const outputPass = new OutputPass();
    comp.addPass(outputPass);

    bundleRef.current = { composer: comp, gtaoPass: gtao, bloomPass: bloom };

    return () => {
      bundleRef.current = null;
      gtao.dispose();
      bloom.dispose();
      comp.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gl, scene, camera]);

  useEffect(() => {
    const bundle = bundleRef.current;
    if (!bundle) return;
    bundle.gtaoPass.blendIntensity = isCutaway ? 0.52 : 0.68;
    bundle.bloomPass.strength = isCutaway ? 0.04 : 0.075;
  }, [isCutaway]);

  useEffect(() => {
    const bundle = bundleRef.current;
    if (!bundle) return;
    bundle.composer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    bundle.composer.setSize(size.width, size.height);
    bundle.gtaoPass.setSize(size.width, size.height);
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
      {/* Physical Atmospheric Sky (Site views: Full 3D, Exterior, Walk, Interior) */}
      {!isCutaway && !isNight && (
        <Sky
          distance={4500}
          sunPosition={sunPos}
          turbidity={isEvening ? 6.0 : 1.7}
          rayleigh={isEvening ? 2.2 : 0.72}
          mieCoefficient={0.0015}
          mieDirectionalG={0.76}
        />
      )}

      {/* Procedural HDR Image-Based Lighting for true glass, metal, car paint & stucco reflections */}
      <Environment
        key={isNight ? 'night' : isEvening ? 'evening' : 'day'}
        resolution={256}
        frames={1}
        environmentIntensity={isNight ? 0.35 : isEvening ? 0.65 : 0.85}
      >
        {/* Overhead Sky Dome */}
        <Lightformer
          form="rect"
          intensity={isNight ? 0.4 : isEvening ? 1.1 : 1.8}
          color={isNight ? '#34476e' : isEvening ? '#e8b48e' : '#cfe5fa'}
          scale={[30, 30, 1]}
          position={[0, 12, 0]}
          rotation={[Math.PI / 2, 0, 0]}
        />
        {/* Primary Warm Sun Bounce Ring */}
        <Lightformer
          form="circle"
          intensity={isNight ? 0.5 : isEvening ? 3.4 : 4.2}
          color={isNight ? '#8ca8e0' : isEvening ? '#ffc480' : '#fff6e3'}
          scale={[6, 6, 1]}
          position={sunPos}
          target={[0, 2, 0]}
        />
        {/* Soft Cool Sky Fill Side */}
        <Lightformer
          form="rect"
          intensity={isNight ? 0.3 : 1.2}
          color={isNight ? '#24314a' : '#dcecf9'}
          scale={[24, 10, 1]}
          position={[-14, 5, 8]}
          target={[0, 2, 0]}
        />
        {/* Warm Tropical Ground Bounce */}
        <Lightformer
          form="rect"
          intensity={isNight ? 0.15 : 0.75}
          color="#b5a58d"
          scale={[30, 30, 1]}
          position={[0, -5, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
        />
      </Environment>

      {/* Soft Contact Shadows in Cutaway / Studio Inspection Mode */}
      {isCutaway && (
        <ContactShadows
          position={[0, 0.01, 0]}
          opacity={0.42}
          scale={20}
          blur={2.1}
          far={4.5}
          color="#24201a"
        />
      )}

      <PostProcessingRig isCutaway={isCutaway} />
    </>
  );
};
