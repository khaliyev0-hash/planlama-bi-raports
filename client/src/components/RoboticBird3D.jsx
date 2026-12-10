import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';

export default function RoboticBird3D() {
  const mountRef = useRef(null);
  const pointerRef = useRef({ x: 0, y: 0 });
  const spinBoostRef = useRef(0);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const width = container.clientWidth || 200;
    const height = container.clientHeight || 210;

    const scene = new THREE.Scene();

    const camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 100);
    camera.position.set(0, 0.65, 5.1);
    camera.lookAt(0, 0.15, 0);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.25;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    // Neon Cyber Studio Lighting
    scene.add(new THREE.AmbientLight(0x88aaff, 0.75));

    const keyLight = new THREE.DirectionalLight(0xe0f2fe, 2.0);
    keyLight.position.set(3, 5, 4);
    scene.add(keyLight);

    const cyanLight = new THREE.PointLight(0x06b6d4, 4.5, 12);
    cyanLight.position.set(-2.4, 1.4, 2.5);
    scene.add(cyanLight);

    const magentaLight = new THREE.PointLight(0xe879f9, 3.8, 12);
    magentaLight.position.set(2.5, -0.5, 2.2);
    scene.add(magentaLight);

    const rimLight = new THREE.PointLight(0x38bdf8, 3.0, 10);
    rimLight.position.set(0, 2.5, -3);
    scene.add(rimLight);

    // Shared Robotic Materials
    const darkArmorMat = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      metalness: 0.88,
      roughness: 0.22
    });
    const chromeArmorMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      metalness: 0.92,
      roughness: 0.18
    });
    const silverMat = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      metalness: 0.95,
      roughness: 0.14
    });
    const goldBeakMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      metalness: 0.9,
      roughness: 0.2,
      emissive: 0x78350f,
      emissiveIntensity: 0.35
    });
    const neonCyanMat = new THREE.MeshStandardMaterial({
      color: 0x22d3ee,
      emissive: 0x06b6d4,
      emissiveIntensity: 2.2,
      roughness: 0.15,
      metalness: 0.2
    });
    const neonMagentaMat = new THREE.MeshStandardMaterial({
      color: 0xf0abfc,
      emissive: 0xd946ef,
      emissiveIntensity: 1.9,
      roughness: 0.15,
      metalness: 0.2
    });

    // Root bird group
    const birdGroup = new THREE.Group();
    birdGroup.position.y = 0.22;
    scene.add(birdGroup);

    // 1. Armored Torso
    const torsoGeo = new THREE.OctahedronGeometry(0.58, 1);
    torsoGeo.scale(0.72, 0.92, 1.35);
    const torso = new THREE.Mesh(torsoGeo, darkArmorMat);
    birdGroup.add(torso);

    // Dorsal armor plate
    const backPlate = new THREE.Mesh(
      new THREE.BoxGeometry(0.56, 0.22, 0.95),
      chromeArmorMat
    );
    backPlate.position.set(0, 0.34, -0.05);
    backPlate.rotation.x = -0.18;
    birdGroup.add(backPlate);

    // Glowing Arc-Reactor Chest Core
    const chestRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.17, 0.03, 12, 24),
      silverMat
    );
    chestRing.position.set(0, 0.04, 0.72);
    chestRing.rotation.x = 0.25;
    birdGroup.add(chestRing);

    const chestCore = new THREE.Mesh(
      new THREE.SphereGeometry(0.12, 16, 16),
      neonCyanMat
    );
    chestCore.position.set(0, 0.04, 0.71);
    birdGroup.add(chestCore);

    // 2. Articulated Neck & Head Group
    const headGroup = new THREE.Group();
    headGroup.position.set(0, 0.56, 0.44);
    birdGroup.add(headGroup);

    const neck = new THREE.Mesh(
      new THREE.CylinderGeometry(0.16, 0.24, 0.32, 8),
      chromeArmorMat
    );
    neck.position.set(0, -0.06, -0.04);
    neck.rotation.x = 0.22;
    headGroup.add(neck);

    // Sculpted Cyber Helmet Head
    const skullGeo = new THREE.OctahedronGeometry(0.34, 1);
    skullGeo.scale(0.82, 0.84, 1.18);
    const skull = new THREE.Mesh(skullGeo, darkArmorMat);
    skull.position.set(0, 0.16, 0.06);
    headGroup.add(skull);

    // Neon Head Crest
    const crest = new THREE.Mesh(
      new THREE.BoxGeometry(0.055, 0.14, 0.52),
      neonCyanMat
    );
    crest.position.set(0, 0.42, -0.04);
    crest.rotation.x = -0.28;
    headGroup.add(crest);

    // Glowing Cyber Visor Eyes (Left & Right)
    const eyeGeo = new THREE.BoxGeometry(0.12, 0.065, 0.16);
    const leftEye = new THREE.Mesh(eyeGeo, neonCyanMat);
    leftEye.position.set(-0.21, 0.21, 0.26);
    leftEye.rotation.y = -0.35;
    headGroup.add(leftEye);

    const rightEye = new THREE.Mesh(eyeGeo, neonCyanMat);
    rightEye.position.set(0.21, 0.21, 0.26);
    rightEye.rotation.y = 0.35;
    headGroup.add(rightEye);

    // Sharp Metallic Cyber-Beak (Upper + Lower)
    const upperBeakGeo = new THREE.ConeGeometry(0.13, 0.44, 4);
    upperBeakGeo.rotateX(Math.PI / 2 + 0.12);
    upperBeakGeo.rotateZ(Math.PI / 4);
    const upperBeak = new THREE.Mesh(upperBeakGeo, goldBeakMat);
    upperBeak.position.set(0, 0.12, 0.52);
    headGroup.add(upperBeak);

    const lowerBeakGeo = new THREE.ConeGeometry(0.08, 0.24, 4);
    lowerBeakGeo.rotateX(Math.PI / 2 - 0.08);
    lowerBeakGeo.rotateZ(Math.PI / 4);
    const lowerBeak = new THREE.Mesh(lowerBeakGeo, silverMat);
    lowerBeak.position.set(0, 0.03, 0.43);
    headGroup.add(lowerBeak);

    // 3. Articulated Layered Cyber-Wings (Left & Right)
    function buildWing(side) {
      const wingPivot = new THREE.Group();
      wingPivot.position.set(side * 0.36, 0.24, 0.06);

      // Shoulder mechanical joint
      const shoulder = new THREE.Mesh(
        new THREE.SphereGeometry(0.15, 12, 12),
        silverMat
      );
      wingPivot.add(shoulder);

      // Primary armored wing spar
      const spar = new THREE.Mesh(
        new THREE.BoxGeometry(1.12, 0.09, 0.34),
        chromeArmorMat
      );
      spar.position.set(side * 0.58, 0.05, 0.04);
      spar.rotation.z = side * 0.14;
      wingPivot.add(spar);

      // Glowing leading-edge neon strip
      const leadEdge = new THREE.Mesh(
        new THREE.BoxGeometry(1.16, 0.035, 0.05),
        neonCyanMat
      );
      leadEdge.position.set(side * 0.6, 0.08, 0.21);
      leadEdge.rotation.z = side * 0.14;
      wingPivot.add(leadEdge);

      // Layered mechanical cyber-feathers
      const featherCount = 5;
      for (let i = 0; i < featherCount; i++) {
        const len = 0.52 + i * 0.11;
        const feather = new THREE.Mesh(
          new THREE.BoxGeometry(0.24, 0.032, len),
          i % 2 === 0 ? darkArmorMat : chromeArmorMat
        );
        feather.position.set(
          side * (0.28 + i * 0.22),
          0.02 + i * 0.035,
          -0.14 - i * 0.045
        );
        feather.rotation.y = side * (-0.12 - i * 0.05);
        feather.rotation.z = side * 0.12;
        wingPivot.add(feather);

        // Neon feather tip accent
        const tip = new THREE.Mesh(
          new THREE.BoxGeometry(0.16, 0.038, 0.09),
          i >= 3 ? neonMagentaMat : neonCyanMat
        );
        tip.position.set(
          side * (0.28 + i * 0.22),
          0.02 + i * 0.035,
          -0.14 - i * 0.045 - len / 2
        );
        tip.rotation.y = side * (-0.12 - i * 0.05);
        tip.rotation.z = side * 0.12;
        wingPivot.add(tip);
      }

      return wingPivot;
    }

    const leftWing = buildWing(-1);
    const rightWing = buildWing(1);
    birdGroup.add(leftWing);
    birdGroup.add(rightWing);

    // 4. Mechanical Tail Fan
    const tailGroup = new THREE.Group();
    tailGroup.position.set(0, -0.02, -0.72);
    birdGroup.add(tailGroup);

    [-0.28, 0, 0.28].forEach((angle, idx) => {
      const blade = new THREE.Mesh(
        new THREE.BoxGeometry(0.16, 0.03, 0.68),
        idx === 1 ? chromeArmorMat : darkArmorMat
      );
      blade.position.set(Math.sin(angle) * 0.22, -0.05, -0.32);
      blade.rotation.y = angle;
      blade.rotation.x = -0.18;
      tailGroup.add(blade);

      const bladeGlow = new THREE.Mesh(
        new THREE.BoxGeometry(0.1, 0.035, 0.12),
        idx === 1 ? neonCyanMat : neonMagentaMat
      );
      bladeGlow.position.set(Math.sin(angle) * 0.34, -0.11, -0.62);
      bladeGlow.rotation.y = angle;
      bladeGlow.rotation.x = -0.18;
      tailGroup.add(bladeGlow);
    });

    // 5. Holographic Neon Pedestal Rings below the bird
    const holoGroup = new THREE.Group();
    holoGroup.position.y = -1.18;
    scene.add(holoGroup);

    const outerRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.05, 0.02, 10, 48),
      neonCyanMat
    );
    outerRing.rotation.x = Math.PI / 2;
    holoGroup.add(outerRing);

    const innerRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.72, 0.015, 10, 36),
      neonMagentaMat
    );
    innerRing.rotation.x = Math.PI / 2;
    holoGroup.add(innerRing);

    // Floating Neon Data Particles
    const particleCount = 22;
    const pPositions = new Float32Array(particleCount * 3);
    for (let i = 0; i < particleCount; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 0.55 + Math.random() * 0.9;
      pPositions[i * 3] = Math.cos(a) * r;
      pPositions[i * 3 + 1] = -1.1 + Math.random() * 2.2;
      pPositions[i * 3 + 2] = Math.sin(a) * r;
    }
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.BufferAttribute(pPositions, 3));
    const pMat = new THREE.PointsMaterial({
      color: 0x38bdf8,
      size: 0.055,
      transparent: true,
      opacity: 0.85
    });
    const particles = new THREE.Points(pGeo, pMat);
    scene.add(particles);

    // Smooth 60fps Animation Loop
    let rafId = 0;
    const clock = new THREE.Clock();

    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const t = clock.getElapsedTime();

      // Smooth hover bobbing
      birdGroup.position.y = 0.2 + Math.sin(t * 2.2) * 0.14;
      birdGroup.rotation.x = 0.08 + Math.sin(t * 2.2) * 0.05;

      // Spin boost on click + gentle interactive yaw
      if (spinBoostRef.current > 0.005) {
        birdGroup.rotation.y += spinBoostRef.current;
        spinBoostRef.current *= 0.93;
      } else {
        const targetYaw = Math.sin(t * 0.7) * 0.42 + pointerRef.current.x * 0.55;
        birdGroup.rotation.y += (targetYaw - birdGroup.rotation.y) * 0.06;
      }

      // Articulated cyber-wing flapping
      const flap = Math.sin(t * 3.8) * 0.42 + 0.12;
      leftWing.rotation.z = -flap;
      rightWing.rotation.z = flap;
      leftWing.rotation.y = Math.cos(t * 3.8) * 0.1;
      rightWing.rotation.y = -Math.cos(t * 3.8) * 0.1;

      // Expressive robotic head scan
      headGroup.rotation.y = Math.sin(t * 1.4) * 0.24 + pointerRef.current.x * 0.35;
      headGroup.rotation.x = Math.sin(t * 1.9) * 0.08 - pointerRef.current.y * 0.2;

      // Tail stabilizer
      tailGroup.rotation.x = -0.15 + Math.sin(t * 3.8 + 0.8) * 0.12;

      // Pulsing neon core
      neonCyanMat.emissiveIntensity = 1.9 + Math.sin(t * 4.5) * 0.55;
      neonMagentaMat.emissiveIntensity = 1.6 + Math.cos(t * 3.6) * 0.45;

      // Rotating holographic rings
      holoGroup.rotation.y = t * 0.65;
      innerRing.rotation.z = -t * 1.1;

      // Rising particles
      particles.rotation.y = -t * 0.25;
      const posArr = pGeo.attributes.position.array;
      for (let i = 0; i < particleCount; i++) {
        posArr[i * 3 + 1] += 0.006;
        if (posArr[i * 3 + 1] > 1.25) posArr[i * 3 + 1] = -1.15;
      }
      pGeo.attributes.position.needsUpdate = true;

      renderer.render(scene, camera);
    };
    animate();

    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth || 200;
      const h = container.clientHeight || 210;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', handleResize);
      renderer.dispose();
    };
  }, []);

  const handleMouseMove = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = -(((e.clientY - rect.top) / rect.height) * 2 - 1);
    pointerRef.current = { x: nx, y: ny };
  };

  const handleMouseLeave = () => {
    pointerRef.current = { x: 0, y: 0 };
  };

  const handleClick = () => {
    spinBoostRef.current = 0.36;
  };

  return (
    <div
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      onClick={handleClick}
      title="3D Cyber Bird — Klikləyin və ya mausla hərəkət etdirin"
      className="relative overflow-hidden rounded-2xl border border-cyan-500/30 bg-gradient-to-b from-[#0A142B]/90 via-[#070F22]/95 to-[#050A18]/95 shadow-[0_0_28px_-8px_rgba(6,182,212,0.4)] cursor-pointer select-none"
      style={{ height: '215px' }}
    >
      {/* Ambient Neon Backlight */}
      <div className="pointer-events-none absolute -top-8 left-1/2 -translate-x-1/2 h-24 w-24 rounded-full bg-cyan-500/20 blur-2xl" />
      <div className="pointer-events-none absolute -bottom-8 right-2 h-24 w-24 rounded-full bg-fuchsia-500/20 blur-2xl" />

      {/* Three.js WebGL Mount */}
      <div ref={mountRef} className="w-full h-full" />
    </div>
  );
}
