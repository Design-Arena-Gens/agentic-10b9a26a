"use client";

import { Canvas, useFrame } from "@react-three/fiber";
import { OrbitControls, Stars } from "@react-three/drei";
import { EffectComposer, Bloom, Noise, Vignette, ChromaticAberration } from "@react-three/postprocessing";
import { BlendFunction } from "postprocessing";
import * as THREE from "three";
import { useMemo, useRef } from "react";

function CinematicLighting() {
  const dirLight = useRef<THREE.DirectionalLight>(null);
  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    if (dirLight.current) {
      dirLight.current.intensity = 2 + Math.sin(t * 0.25) * 0.15; // subtle flicker
    }
  });
  return (
    <>
      <hemisphereLight intensity={0.6} groundColor={new THREE.Color("#3a2b1a")} color={new THREE.Color("#ffe3b5")} />
      <directionalLight
        ref={dirLight}
        position={[50, 80, -30]}
        castShadow
        color={new THREE.Color("#ffd18b")}
        intensity={2.2}
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
      />
      <fog attach="fog" args={["#6b5843", 40, 400]} />
    </>
  );
}

function DustParticles({ count = 5000 }: { count?: number }) {
  const positions = useMemo(() => {
    const p = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const x = (Math.random() - 0.5) * 800;
      const y = Math.random() * 8 + 1;
      const z = (Math.random() - 0.5) * 800;
      p.set([x, y, z], i * 3);
    }
    return p;
  }, [count]);

  const pointsRef = useRef<THREE.Points>(null);
  useFrame((state, delta) => {
    const pts = pointsRef.current;
    if (!pts) return;
    const arr = (pts.geometry.attributes.position as THREE.BufferAttribute).array as Float32Array;
    for (let i = 0; i < arr.length; i += 3) {
      arr[i + 1] += delta * 0.5 + Math.random() * 0.02;
      if (arr[i + 1] > 12) arr[i + 1] = 0.5 + Math.random() * 2;
    }
    (pts.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
  });

  return (
    <points ref={pointsRef} frustumCulled={false}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
      </bufferGeometry>
      <pointsMaterial size={1.2} sizeAttenuation color="#c4a373" transparent opacity={0.25} depthWrite={false} />
    </points>
  );
}

function Ground() {
  const texture = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 256;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#6b5843";
    ctx.fillRect(0, 0, 256, 256);
    ctx.globalAlpha = 0.1;
    for (let i = 0; i < 4000; i++) {
      ctx.fillStyle = i % 2 ? "#8a745b" : "#5a4936";
      ctx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
    }
    const t = new THREE.CanvasTexture(canvas);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(200, 200);
    return t;
  }, []);
  return (
    <mesh rotation-x={-Math.PI / 2} receiveShadow>
      <planeGeometry args={[2000, 2000, 1, 1]} />
      <meshStandardMaterial map={texture} roughness={1} metalness={0} />
    </mesh>
  );
}

function Army({ side = 1, columns = 150, rows = 40, spacing = 2.5, seed = 1 }: { side?: 1 | -1; columns?: number; rows?: number; spacing?: number; seed?: number; }) {
  const count = columns * rows;
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const velocities = useMemo(() => new Float32Array(count), [count]);
  const offsets = useMemo(() => {
    const arr: [number, number, number][] = [];
    let idx = 0;
    const startX = side * -rows * spacing * 0.5;
    const startZ = side * 160; // distance from center
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < columns; c++) {
        const x = (c - columns / 2) * spacing + (Math.random() - 0.5) * 0.6;
        const z = startZ + r * (spacing * 1.2) + (Math.random() - 0.5) * 0.6;
        const y = 0.9;
        arr[idx++] = [x, y, z];
      }
    }
    return arr;
  }, [columns, rows, spacing, side]);

  const bodyGeo = useMemo(() => new THREE.BoxGeometry(0.5, 1.8, 0.5), []);
  const mat = useMemo(() => new THREE.MeshStandardMaterial({ color: side === 1 ? new THREE.Color("#a28d7a") : new THREE.Color("#7f92a5"), roughness: 0.9, metalness: 0.2 }), [side]);

  useFrame(({ clock }, delta) => {
    const t = clock.getElapsedTime();
    const horn = t > 3.0; // horn at 3s
    for (let i = 0; i < count; i++) {
      const [x, y, z0] = offsets[i];
      const toward = side * -1;
      // accelerate after horn
      const v = horn ? THREE.MathUtils.clamp(velocities[i] + delta * (0.5 + Math.random() * 0.1), 0, 12) : 0;
      velocities[i] = v;
      const z = z0 + toward * v * t * 0.05; // advance toward center
      const bob = Math.sin((t + i * 0.01) * 10) * 0.05;
      dummy.position.set(x, y + bob, z);
      dummy.rotation.y = toward > 0 ? 0 : Math.PI; // face center
      dummy.updateMatrix();
      meshRef.current!.setMatrixAt(i, dummy.matrix);
    }
    meshRef.current!.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh ref={meshRef} args={[bodyGeo, mat, count]} castShadow receiveShadow />
  );
}

function Explosions({ lights = 6 }: { lights?: number }) {
  const group = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    group.current?.children.forEach((child, i) => {
      const l = child as THREE.PointLight;
      l.intensity = 0.0 + Math.max(0, Math.sin(t * 2 + i) * 6);
      l.position.x = Math.sin(t * 0.1 + i) * 120;
      l.position.z = Math.cos(t * 0.12 + i) * 140;
    });
  });
  return (
    <group ref={group}>
      {Array.from({ length: lights }).map((_, i) => (
        <pointLight key={i} color="#ff8f3a" intensity={0} distance={120} decay={2} position={[i * 10 - 30, 6 + (i % 3), -60 - i * 20]} />
      ))}
    </group>
  );
}

function BattlefieldScene() {
  const cameraTarget = useRef(new THREE.Vector3(0, 6, 0));
  const cam = useRef<THREE.PerspectiveCamera>(null);
  useFrame(({ camera, clock }) => {
    // cinematic dolly + pan
    const t = clock.getElapsedTime();
    const radius = 180;
    const angle = t * 0.07;
    const height = 30 + Math.sin(t * 0.4) * 6;
    camera.position.set(Math.cos(angle) * radius, height, Math.sin(angle) * radius);
    camera.lookAt(cameraTarget.current);
    camera.updateProjectionMatrix();
  });

  return (
    <>
      <CinematicLighting />
      <Ground />
      <Army side={1} columns={160} rows={55} spacing={2.2} />
      <Army side={-1} columns={160} rows={55} spacing={2.2} />
      <DustParticles count={7000} />
      <Explosions lights={8} />
      <Stars radius={500} depth={10} count={500} factor={10} saturation={0} fade speed={0.2} />
      <EffectComposer>
        <Bloom intensity={1.1} mipmapBlur luminanceThreshold={0.2} luminanceSmoothing={0.3} />
        <ChromaticAberration offset={[0.0015, 0.001]} radialModulation={true} modulationOffset={0.6} />
        <Noise premultiply blendFunction={BlendFunction.SCREEN} opacity={0.12} />
        <Vignette eskil={false} offset={0.25} darkness={0.8} />
      </EffectComposer>
      <OrbitControls enablePan={false} enableRotate={false} enableZoom={false} />
    </>
  );
}

export default function BattlefieldCanvas() {
  return (
    <Canvas
      shadows
      dpr={[1, 2]}
      gl={{ antialias: true, toneMapping: THREE.ACESFilmicToneMapping }}
      camera={{ fov: 50, position: [90, 30, 90] }}
    >
      <BattlefieldScene />
    </Canvas>
  );
}
