import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';

export default function RoboticCat3D() {
  const mountRef = useRef(null);
  const pointerRef = useRef({ x: 0, y: 0 });
  const happyTimerRef = useRef(0);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const width = container.clientWidth || 204;
    const height = container.clientHeight || 220;

    const scene = new THREE.Scene();

    const camera = new THREE.PerspectiveCamera(35, width / height, 0.1, 100);
    camera.position.set(0, 0.72, 4.45);
    camera.lookAt(0, 0.12, 0);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setClearColor(0x000000, 0);
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.18;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    // Balanced Studio Lighting (looks crisp on both Light & Dark sidebar!)
    scene.add(new THREE.AmbientLight(0xdbeafe, 1.05));

    const keyLight = new THREE.DirectionalLight(0xffffff, 1.9);
    keyLight.position.set(3, 5, 4);
    scene.add(keyLight);

    const cyanRim = new THREE.PointLight(0x06b6d4, 3.6, 12);
    cyanRim.position.set(-2.4, 1.5, 2.2);
    scene.add(cyanRim);

    const pinkRim = new THREE.PointLight(0xec4899, 2.8, 12);
    pinkRim.position.set(2.4, 0.2, 2.0);
    scene.add(pinkRim);

    const backLight = new THREE.DirectionalLight(0x60a5fa, 1.2);
    backLight.position.set(0, 2, -4);
    scene.add(backLight);

    // Sleek High-Contrast Robotic Cat Materials (visible on both white & dark!)
    const shellMat = new THREE.MeshStandardMaterial({
      color: 0xdbe4f0,
      metalness: 0.45,
      roughness: 0.22
    });
    const slateJointMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      metalness: 0.8,
      roughness: 0.28
    });
    const visorMat = new THREE.MeshStandardMaterial({
      color: 0x090f1f,
      metalness: 0.9,
      roughness: 0.1
    });
    const neonCyanMat = new THREE.MeshStandardMaterial({
      color: 0x22d3ee,
      emissive: 0x06b6d4,
      emissiveIntensity: 2.0,
      roughness: 0.15
    });
    const neonPinkMat = new THREE.MeshStandardMaterial({
      color: 0xf472b6,
      emissive: 0xec4899,
      emissiveIntensity: 1.7,
      roughness: 0.2
    });
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      metalness: 0.9,
      roughness: 0.18,
      emissive: 0xb45309,
      emissiveIntensity: 0.35
    });

    const catRoot = new THREE.Group();
    catRoot.position.y = -0.18;
    scene.add(catRoot);

    // 1. Sitting Robotic Body
    const bodyGeo = new THREE.SphereGeometry(0.56, 24, 24);
    bodyGeo.scale(0.92, 1.08, 0.88);
    const body = new THREE.Mesh(bodyGeo, shellMat);
    body.position.set(0, -0.04, 0);
    catRoot.add(body);

    // Belly chest armor plate
    const bellyGeo = new THREE.SphereGeometry(0.39, 20, 20);
    bellyGeo.scale(0.88, 0.95, 0.42);
    const belly = new THREE.Mesh(bellyGeo, slateJointMat);
    belly.position.set(0, -0.05, 0.36);
    catRoot.add(belly);

    // Glowing Chest Heart / Core
    const chestCore = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.11, 0),
      neonCyanMat
    );
    chestCore.position.set(0, 0.0, 0.52);
    catRoot.add(chestCore);

    // Neon Collar + Golden Bell
    const collar = new THREE.Mesh(
      new THREE.TorusGeometry(0.37, 0.045, 12, 32),
      neonCyanMat
    );
    collar.position.set(0, 0.42, 0.04);
    collar.rotation.x = Math.PI / 2 + 0.12;
    catRoot.add(collar);

    const bell = new THREE.Mesh(new THREE.SphereGeometry(0.1, 16, 16), goldMat);
    bell.position.set(0, 0.34, 0.41);
    catRoot.add(bell);

    // 2. Articulated Front & Back Paws
    const leftPawGroup = new THREE.Group();
    leftPawGroup.position.set(-0.34, 0.14, 0.34);
    catRoot.add(leftPawGroup);

    const leftArm = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.11, 0.34, 8, 12),
      shellMat
    );
    leftArm.position.set(0, -0.22, 0.06);
    leftArm.rotation.x = -0.18;
    leftPawGroup.add(leftArm);

    const leftPad = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 12), slateJointMat);
    leftPad.scale.set(1, 0.65, 1.15);
    leftPad.position.set(0, -0.44, 0.12);
    leftPawGroup.add(leftPad);

    const rightPawGroup = new THREE.Group();
    rightPawGroup.position.set(0.34, 0.14, 0.34);
    catRoot.add(rightPawGroup);

    const rightArm = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.11, 0.34, 8, 12),
      shellMat
    );
    rightArm.position.set(0, -0.22, 0.06);
    rightArm.rotation.x = -0.18;
    rightPawGroup.add(rightArm);

    const rightPad = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 12), slateJointMat);
    rightPad.scale.set(1, 0.65, 1.15);
    rightPad.position.set(0, -0.44, 0.12);
    rightPawGroup.add(rightPad);

    // Sitting Back Feet
    [-0.38, 0.38].forEach((xPos) => {
      const foot = new THREE.Mesh(new THREE.SphereGeometry(0.18, 14, 14), shellMat);
      foot.scale.set(0.85, 0.58, 1.35);
      foot.position.set(xPos, -0.54, 0.12);
      catRoot.add(foot);

      const toeGlow = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.03, 0.06), neonCyanMat);
      toeGlow.position.set(xPos, -0.54, 0.33);
      catRoot.add(toeGlow);
    });

    // 3. Articulated Expressive Robot Cat Head
    const headGroup = new THREE.Group();
    headGroup.position.set(0, 0.84, 0.04);
    catRoot.add(headGroup);

    const headGeo = new THREE.SphereGeometry(0.54, 28, 28);
    headGeo.scale(1.12, 0.94, 0.96);
    const headShell = new THREE.Mesh(headGeo, shellMat);
    headGroup.add(headShell);

    // Glossy Dark Visor Face Screen
    const visorGeo = new THREE.SphereGeometry(0.46, 24, 24);
    visorGeo.scale(1.06, 0.78, 0.52);
    const visor = new THREE.Mesh(visorGeo, visorMat);
    visor.position.set(0, -0.02, 0.3);
    headGroup.add(visor);

    // Glowing Digital Cat Eyes (Left & Right)
    const eyeGeo = new THREE.CapsuleGeometry(0.068, 0.09, 8, 12);
    const leftEye = new THREE.Mesh(eyeGeo, neonCyanMat);
    leftEye.position.set(-0.2, 0.04, 0.52);
    leftEye.rotation.z = 0.08;
    headGroup.add(leftEye);

    const rightEye = new THREE.Mesh(eyeGeo, neonCyanMat);
    rightEye.position.set(0.2, 0.04, 0.52);
    rightEye.rotation.z = -0.08;
    headGroup.add(rightEye);

    // Cute Glowing Pink Nose
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.06, 3), neonPinkMat);
    nose.position.set(0, -0.09, 0.55);
    nose.rotation.x = Math.PI;
    headGroup.add(nose);

    // Glowing Neon Whiskers (2 per side)
    [-1, 1].forEach((side) => {
      [-0.06, -0.14].forEach((yOff, idx) => {
        const whisker = new THREE.Mesh(
          new THREE.BoxGeometry(0.24, 0.018, 0.018),
          neonCyanMat
        );
        whisker.position.set(side * 0.56, yOff, 0.34);
        whisker.rotation.z = side * (idx === 0 ? 0.14 : -0.12);
        whisker.rotation.y = side * -0.25;
        headGroup.add(whisker);
      });
    });

    // Pointed Robotic Cat Ears (Left & Right, articulated!)
    function buildEar(side) {
      const earPivot = new THREE.Group();
      earPivot.position.set(side * 0.36, 0.42, 0.02);
      earPivot.rotation.z = side * -0.26;

      const outerEar = new THREE.Mesh(
        new THREE.ConeGeometry(0.22, 0.46, 4),
        shellMat
      );
      outerEar.rotation.y = Math.PI / 4;
      outerEar.position.y = 0.18;
      earPivot.add(outerEar);

      const innerEar = new THREE.Mesh(
        new THREE.ConeGeometry(0.11, 0.28, 3),
        neonPinkMat
      );
      innerEar.position.set(0, 0.15, 0.085);
      earPivot.add(innerEar);

      return earPivot;
    }

    const leftEar = buildEar(-1);
    const rightEar = buildEar(1);
    headGroup.add(leftEar);
    headGroup.add(rightEar);

    // 4. Curved Articulated Robotic Tail (Swishes smoothly!)
    const tailPivot = new THREE.Group();
    tailPivot.position.set(0, -0.34, -0.44);
    catRoot.add(tailPivot);

    const tailSegments = 6;
    for (let i = 0; i < tailSegments; i++) {
      const seg = new THREE.Mesh(
        new THREE.SphereGeometry(0.085 - i * 0.006, 12, 12),
        i % 2 === 0 ? slateJointMat : shellMat
      );
      const frac = i / tailSegments;
      seg.position.set(
        0,
        frac * 0.85,
        -0.14 - Math.sin(frac * Math.PI * 0.85) * 0.32
      );
      tailPivot.add(seg);
    }
    const tailTip = new THREE.Mesh(new THREE.SphereGeometry(0.08, 12, 12), neonCyanMat);
    tailTip.position.set(0, 0.88, -0.28);
    tailPivot.add(tailTip);

    // 5. Subtle Floating Holographic Shadow Ring (no box!)
    const baseRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.68, 0.016, 10, 48),
      neonCyanMat
    );
    baseRing.rotation.x = Math.PI / 2;
    baseRing.position.y = -0.82;
    scene.add(baseRing);

    // Smooth 60fps Animation Loop
    let rafId = 0;
    const clock = new THREE.Clock();

    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const t = clock.getElapsedTime();

      // Gentle breathing / hover
      catRoot.position.y = -0.18 + Math.sin(t * 2.1) * 0.045;

      // Happy reaction on click
      if (happyTimerRef.current > 0) {
        happyTimerRef.current = Math.max(0, happyTimerRef.current - 0.018);
        const h = happyTimerRef.current;
        catRoot.position.y += Math.sin(h * Math.PI * 3) * 0.14;
        rightPawGroup.rotation.x = -1.6 + Math.sin(t * 16) * 0.35;
        rightPawGroup.rotation.z = 0.35 + Math.sin(t * 16) * 0.25;
      } else {
        rightPawGroup.rotation.x += (0 - rightPawGroup.rotation.x) * 0.1;
        rightPawGroup.rotation.z += (0 - rightPawGroup.rotation.z) * 0.1;
      }

      // Smooth interactive body & head tracking toward pointer
      const targetBodyYaw = Math.sin(t * 0.55) * 0.22 + pointerRef.current.x * 0.32;
      catRoot.rotation.y += (targetBodyYaw - catRoot.rotation.y) * 0.06;

      const targetHeadYaw = pointerRef.current.x * 0.42 + Math.sin(t * 0.9) * 0.14;
      const targetHeadPitch = -pointerRef.current.y * 0.24 + Math.sin(t * 1.3) * 0.05;
      headGroup.rotation.y += (targetHeadYaw - headGroup.rotation.y) * 0.1;
      headGroup.rotation.x += (targetHeadPitch - headGroup.rotation.x) * 0.1;
      headGroup.rotation.z = Math.sin(t * 0.85) * 0.06;

      // Cute periodic eye blink
      const blinkCycle = t % 3.8;
      const eyeScaleY = blinkCycle > 3.64 && blinkCycle < 3.78 ? 0.14 : 1.0;
      leftEye.scale.y = eyeScaleY;
      rightEye.scale.y = eyeScaleY;

      // Ear twitch
      const twitch = Math.sin(t * 4.5) > 0.94 ? 0.14 : 0;
      leftEar.rotation.z = 0.26 + twitch;
      rightEar.rotation.z = -0.26 - (Math.cos(t * 3.7) > 0.95 ? 0.14 : 0);

      // Tail swish
      tailPivot.rotation.z = Math.sin(t * 2.6) * 0.36;
      tailPivot.rotation.y = Math.cos(t * 2.6) * 0.22;

      // Subtle core pulse & ring spin
      chestCore.rotation.y = t * 1.6;
      neonCyanMat.emissiveIntensity = 1.85 + Math.sin(t * 3.5) * 0.4;
      baseRing.rotation.z = t * 0.5;

      renderer.render(scene, camera);
    };
    animate();

    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth || 204;
      const h = container.clientHeight || 220;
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
    happyTimerRef.current = 1.0;
  };

  return (
    <div
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      onClick={handleClick}
      title="3D Robot Pişik — Klikləyin!"
      className="relative w-full bg-transparent cursor-pointer select-none"
      style={{ height: '220px' }}
    >
      <div ref={mountRef} className="w-full h-full" />
    </div>
  );
}
