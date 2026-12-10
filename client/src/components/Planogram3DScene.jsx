import React, { useEffect, useRef, useState, forwardRef, useImperativeHandle } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RotateCw, Camera, Box } from 'lucide-react';

function detectShape(itemName = '', emoji = '', explicitShape = '') {
  if (explicitShape) return explicitShape;
  const s = `${itemName} ${emoji}`.toLowerCase();
  if (
    s.includes('sampun') ||
    s.includes('şampun') ||
    s.includes('head') ||
    s.includes('pantene') ||
    s.includes('gel') ||
    s.includes('maye') ||
    s.includes('🧴') ||
    s.includes('🫧')
  ) {
    return 'bottle';
  }
  if (
    s.includes('icki') ||
    s.includes('içki') ||
    s.includes('cola') ||
    s.includes('fanta') ||
    s.includes('sirə') ||
    s.includes('şirə') ||
    s.includes('banka') ||
    s.includes('🥤')
  ) {
    return 'cylinder';
  }
  return 'box';
}

function makeLabelTexture(title, sku, colorHex) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = colorHex || '#0284C7';
  ctx.fillRect(0, 0, 256, 256);

  const grad = ctx.createLinearGradient(0, 0, 256, 256);
  grad.addColorStop(0, 'rgba(255,255,255,0.28)');
  grad.addColorStop(0.5, 'rgba(255,255,255,0.0)');
  grad.addColorStop(1, 'rgba(0,0,0,0.24)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  ctx.fillStyle = 'rgba(255,255,255,0.94)';
  ctx.fillRect(16, 62, 224, 132);

  ctx.fillStyle = colorHex || '#0284C7';
  ctx.fillRect(16, 62, 224, 16);

  ctx.fillStyle = '#0F172A';
  ctx.font = 'bold 23px sans-serif';
  ctx.textAlign = 'center';
  const shortName = String(title || 'Məhsul').slice(0, 16);
  ctx.fillText(shortName, 128, 120);

  ctx.fillStyle = '#475569';
  ctx.font = 'bold 18px monospace';
  ctx.fillText(String(sku || ''), 128, 160);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const Planogram3DScene = forwardRef(function Planogram3DScene(
  { fixtureType, teshirDims, shelfDims, activeShelfIdx, placements, planogramName },
  ref
) {
  const mountRef = useRef(null);
  const rendererRef = useRef(null);
  const sceneRef = useRef(null);
  const cameraRef = useRef(null);
  const controlsRef = useRef(null);
  const autoRotateRef = useRef(false);
  const [autoRotate, setAutoRotate] = useState(false);
  const [showBounds, setShowBounds] = useState(true);

  useEffect(() => {
    autoRotateRef.current = autoRotate;
    if (controlsRef.current) {
      controlsRef.current.autoRotate = autoRotate;
    }
  }, [autoRotate]);

  const capturePng = () => {
    const renderer = rendererRef.current;
    const scene = sceneRef.current;
    const camera = cameraRef.current;
    if (!renderer || !scene || !camera) return null;
    renderer.render(scene, camera);
    return renderer.domElement.toDataURL('image/png');
  };

  useImperativeHandle(ref, () => ({
    capturePng
  }));

  const handleDownloadSnapshot = () => {
    const dataUrl = capturePng();
    if (!dataUrl) return;
    const a = document.createElement('a');
    a.href = dataUrl;
    const slug = (planogramName || fixtureType).replace(/[^a-zA-Z0-9_-]+/g, '_');
    a.download = `planogram_3d_${slug}_${new Date().toISOString().slice(0, 10)}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const setCameraPreset = (preset) => {
    const cam = cameraRef.current;
    const ctrl = controlsRef.current;
    if (!cam || !ctrl) return;

    const isShelf = fixtureType === 'shelf';
    const w = (isShelf ? shelfDims.widthCm : teshirDims.widthCm) / 100;
    const h = isShelf
      ? (shelfDims.shelfCount * shelfDims.shelfHeightCm) / 100
      : teshirDims.heightCm / 100;
    const targetY = isShelf ? h * 0.48 : Math.min(0.65, h * 0.42);
    const dist = Math.max(w, h, 1.3) * 1.45;

    ctrl.target.set(0, targetY, 0);
    if (preset === '3d') {
      cam.position.set(dist * 0.82, targetY + dist * 0.48, dist * 0.95);
    } else if (preset === 'front') {
      cam.position.set(0, targetY, dist * 1.25);
    } else if (preset === 'top') {
      cam.position.set(0, targetY + dist * 1.35, 0.01);
    } else if (preset === 'side') {
      cam.position.set(dist * 1.25, targetY + 0.15, 0);
    }
    ctrl.update();
  };

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isDark = document.documentElement.classList.contains('dark');
    const width = container.clientWidth || 720;
    const height = container.clientHeight || 460;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(isDark ? '#080E1E' : '#EEF3FF');
    scene.fog = new THREE.Fog(isDark ? '#080E1E' : '#EEF3FF', 6, 16);
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.05, 40);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance'
    });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    rendererRef.current = renderer;

    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.maxPolarAngle = Math.PI / 2 - 0.02;
    controls.minDistance = 0.45;
    controls.maxDistance = 8;
    controls.autoRotate = autoRotateRef.current;
    controls.autoRotateSpeed = 1.5;
    controlsRef.current = controls;

    // Studio Lighting
    const hemiLight = new THREE.HemisphereLight('#FFFFFF', isDark ? '#1E293B' : '#CBD5E1', 0.95);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight('#FFFFFF', 1.28);
    keyLight.position.set(2.8, 4.6, 3.3);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.width = 2048;
    keyLight.shadow.mapSize.height = 2048;
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = 14;
    const sc = 2.6;
    keyLight.shadow.camera.left = -sc;
    keyLight.shadow.camera.right = sc;
    keyLight.shadow.camera.top = sc;
    keyLight.shadow.camera.bottom = -sc;
    keyLight.shadow.bias = -0.0004;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight('#38BDF8', 0.45);
    rimLight.position.set(-2.5, 2.2, -2.5);
    scene.add(rimLight);

    // Showroom Floor & Grid
    const floorGeo = new THREE.PlaneGeometry(16, 16);
    const floorMat = new THREE.MeshStandardMaterial({
      color: isDark ? '#0D1528' : '#E2E8F0',
      roughness: 0.85,
      metalness: 0.05
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);

    const grid = new THREE.GridHelper(
      8,
      32,
      isDark ? '#38BDF8' : '#94A3B8',
      isDark ? '#1E293B' : '#CBD5E1'
    );
    grid.position.y = 0.002;
    scene.add(grid);

    const disposables = [];
    const track = (obj) => {
      disposables.push(obj);
      return obj;
    };

    const PALLET_H = 0.145;
    let shelfBaseYs = [PALLET_H];

    if (fixtureType === 'teshir') {
      const W = teshirDims.widthCm / 100;
      const D = teshirDims.depthCm / 100;
      const woodMat = track(
        new THREE.MeshStandardMaterial({ color: '#C68B59', roughness: 0.78, metalness: 0.05 })
      );
      const darkWoodMat = track(
        new THREE.MeshStandardMaterial({ color: '#9C6639', roughness: 0.82, metalness: 0.04 })
      );

      const palletGroup = new THREE.Group();

      const plankCount = 6;
      const plankDepth = (D / plankCount) * 0.82;
      const topGeo = track(new THREE.BoxGeometry(W, 0.022, plankDepth));
      for (let i = 0; i < plankCount; i++) {
        const z = -D / 2 + (D / plankCount) * (i + 0.5);
        const plank = new THREE.Mesh(topGeo, woodMat);
        plank.position.set(0, PALLET_H - 0.011, z);
        plank.castShadow = true;
        plank.receiveShadow = true;
        palletGroup.add(plank);
      }

      const stringerGeo = track(new THREE.BoxGeometry(0.09, 0.022, D));
      for (const x of [-W / 2 + 0.06, 0, W / 2 - 0.06]) {
        const st = new THREE.Mesh(stringerGeo, darkWoodMat);
        st.position.set(x, PALLET_H - 0.033, 0);
        st.castShadow = true;
        st.receiveShadow = true;
        palletGroup.add(st);
      }

      const blockGeo = track(new THREE.BoxGeometry(0.11, 0.08, 0.11));
      for (const x of [-W / 2 + 0.07, 0, W / 2 - 0.07]) {
        for (const z of [-D / 2 + 0.07, 0, D / 2 - 0.07]) {
          const blk = new THREE.Mesh(blockGeo, darkWoodMat);
          blk.position.set(x, 0.022 + 0.04, z);
          blk.castShadow = true;
          blk.receiveShadow = true;
          palletGroup.add(blk);
        }
      }

      const runnerGeo = track(new THREE.BoxGeometry(W, 0.022, 0.11));
      for (const z of [-D / 2 + 0.07, 0, D / 2 - 0.07]) {
        const rn = new THREE.Mesh(runnerGeo, woodMat);
        rn.position.set(0, 0.011, z);
        rn.castShadow = true;
        rn.receiveShadow = true;
        palletGroup.add(rn);
      }

      if (showBounds) {
        const outlineGeo = track(new THREE.EdgesGeometry(new THREE.BoxGeometry(W, teshirDims.heightCm / 100, D)));
        const outlineMat = track(
          new THREE.LineBasicMaterial({ color: '#06B6D4', transparent: true, opacity: 0.35 })
        );
        const outline = new THREE.LineSegments(outlineGeo, outlineMat);
        outline.position.set(0, PALLET_H + teshirDims.heightCm / 200, 0);
        palletGroup.add(outline);
      }

      scene.add(palletGroup);
      shelfBaseYs = [PALLET_H];
    } else {
      const W = shelfDims.widthCm / 100;
      const D = shelfDims.depthCm / 100;
      const shH = shelfDims.shelfHeightCm / 100;
      const count = shelfDims.shelfCount;
      const totalH = count * shH + 0.18;

      const metalMat = track(
        new THREE.MeshStandardMaterial({
          color: isDark ? '#334155' : '#F1F5F9',
          roughness: 0.35,
          metalness: 0.45
        })
      );
      const frameMat = track(
        new THREE.MeshStandardMaterial({
          color: isDark ? '#1E293B' : '#64748B',
          roughness: 0.4,
          metalness: 0.65
        })
      );
      const activeRailMat = track(
        new THREE.MeshStandardMaterial({
          color: '#06B6D4',
          emissive: '#06B6D4',
          emissiveIntensity: 0.55,
          roughness: 0.2
        })
      );
      const railMat = track(
        new THREE.MeshStandardMaterial({ color: '#4F46E5', roughness: 0.35 })
      );

      const gondola = new THREE.Group();

      const backGeo = track(new THREE.BoxGeometry(W + 0.04, totalH, 0.025));
      const backPanel = new THREE.Mesh(backGeo, metalMat);
      backPanel.position.set(0, totalH / 2, -D / 2 - 0.015);
      backPanel.castShadow = true;
      backPanel.receiveShadow = true;
      gondola.add(backPanel);

      const postGeo = track(new THREE.BoxGeometry(0.035, totalH, 0.06));
      for (const x of [-W / 2 - 0.015, W / 2 + 0.015]) {
        const post = new THREE.Mesh(postGeo, frameMat);
        post.position.set(x, totalH / 2, -D / 2 + 0.01);
        post.castShadow = true;
        gondola.add(post);
      }

      const plinthGeo = track(new THREE.BoxGeometry(W + 0.04, 0.12, D));
      const plinth = new THREE.Mesh(plinthGeo, frameMat);
      plinth.position.set(0, 0.06, 0);
      plinth.castShadow = true;
      plinth.receiveShadow = true;
      gondola.add(plinth);

      const deckGeo = track(new THREE.BoxGeometry(W, 0.025, D));
      const priceRailGeo = track(new THREE.BoxGeometry(W, 0.032, 0.01));

      shelfBaseYs = [];
      for (let i = 0; i < count; i++) {
        const y = 0.12 + (count - 1 - i) * shH;
        shelfBaseYs.push(y + 0.025);

        const deck = new THREE.Mesh(deckGeo, metalMat);
        deck.position.set(0, y + 0.0125, 0);
        deck.castShadow = true;
        deck.receiveShadow = true;
        gondola.add(deck);

        const rail = new THREE.Mesh(priceRailGeo, i === activeShelfIdx ? activeRailMat : railMat);
        rail.position.set(0, y + 0.012, D / 2 + 0.005);
        gondola.add(rail);
      }

      scene.add(gondola);
    }

    // =====================================================
    // BUILD 3D PRODUCTS (WITH 90° ROTATION SUPPORT)
    // =====================================================
    const fixtureW = (fixtureType === 'shelf' ? shelfDims.widthCm : teshirDims.widthCm) / 100;
    const fixtureD = (fixtureType === 'shelf' ? shelfDims.depthCm : teshirDims.depthCm) / 100;

    const byShelf = new Map();
    for (const p of placements) {
      if (p.fixtureType !== fixtureType) continue;
      const idx = fixtureType === 'shelf' ? Math.min(p.shelfIndex, shelfBaseYs.length - 1) : 0;
      if (!byShelf.has(idx)) byShelf.set(idx, []);
      byShelf.get(idx).push(p);
    }

    const unitBoxGeo = track(new THREE.BoxGeometry(0.94, 0.98, 0.94));
    const unitBottleBodyGeo = track(new THREE.CylinderGeometry(0.45, 0.42, 0.78, 16));
    const unitBottleCapGeo = track(new THREE.CylinderGeometry(0.24, 0.28, 0.20, 14));
    const unitCylBodyGeo = track(new THREE.CylinderGeometry(0.46, 0.46, 0.86, 18));
    const unitCylCapGeo = track(new THREE.CylinderGeometry(0.22, 0.25, 0.12, 14));

    const capMat = track(
      new THREE.MeshStandardMaterial({ color: '#F8FAFC', roughness: 0.25, metalness: 0.1 })
    );
    const dummy = new THREE.Object3D();

    for (const [sIdx, rowItems] of byShelf.entries()) {
      const baseY = shelfBaseYs[sIdx] ?? PALLET_H;
      let cursorX = -fixtureW / 2;

      for (const p of rowItems) {
        const rawW = Math.max(0.01, (Number(p.widthCm) || 7.5) / 100);
        const rawD = Math.max(0.01, (Number(p.depthCm) || 5.2) / 100);
        const ph = Math.max(0.01, (Number(p.heightCm) || 22.5) / 100);
        const pw = p.rotated ? rawD : rawW;
        const pd = p.rotated ? rawW : rawD;

        const facings = Math.max(1, Number(p.facings) || 1);
        const depthCount = Math.max(1, Number(p.depthCount) || 1);
        const stackCount = Math.max(1, Number(p.stackCount) || 1);
        const totalInstances = Math.min(2500, facings * depthCount * stackCount);

        const shape = detectShape(p.itemName, p.emoji, p.shape);
        const labelTex = track(makeLabelTexture(p.itemName, p.itemCode, p.color));
        const bodyMat = track(
          new THREE.MeshStandardMaterial({
            map: labelTex,
            roughness: shape === 'bottle' ? 0.28 : 0.55,
            metalness: shape === 'cylinder' ? 0.25 : 0.06
          })
        );

        const bodyGeo =
          shape === 'bottle'
            ? unitBottleBodyGeo
            : shape === 'cylinder'
            ? unitCylBodyGeo
            : unitBoxGeo;

        const bodyInst = new THREE.InstancedMesh(bodyGeo, bodyMat, totalInstances);
        bodyInst.castShadow = true;
        bodyInst.receiveShadow = true;

        let capInst = null;
        if (shape === 'bottle' || shape === 'cylinder') {
          capInst = new THREE.InstancedMesh(
            shape === 'bottle' ? unitBottleCapGeo : unitCylCapGeo,
            capMat,
            totalInstances
          );
          capInst.castShadow = true;
        }

        let idx = 0;
        for (let s = 0; s < stackCount && idx < totalInstances; s++) {
          for (let d = 0; d < depthCount && idx < totalInstances; d++) {
            for (let f = 0; f < facings && idx < totalInstances; f++) {
              const x = cursorX + (f + 0.5) * pw;
              const z = fixtureD / 2 - (d + 0.5) * pd;
              const yCenter =
                shape === 'box'
                  ? baseY + (s + 0.5) * ph
                  : baseY + s * ph + ph * 0.40;

              dummy.position.set(x, yCenter, z);
              dummy.rotation.set(0, p.rotated ? Math.PI / 2 : 0, 0);
              dummy.scale.set(rawW, ph, rawD);
              dummy.updateMatrix();
              bodyInst.setMatrixAt(idx, dummy.matrix);

              if (capInst) {
                const capY = baseY + s * ph + ph * 0.89;
                dummy.position.set(x, capY, z);
                dummy.scale.set(rawW, ph, rawD);
                dummy.updateMatrix();
                capInst.setMatrixAt(idx, dummy.matrix);
              }
              idx++;
            }
          }
        }

        bodyInst.instanceMatrix.needsUpdate = true;
        scene.add(bodyInst);
        if (capInst) {
          capInst.instanceMatrix.needsUpdate = true;
          scene.add(capInst);
        }

        cursorX += facings * pw + 0.006;
      }
    }

    setCameraPreset('3d');

    let rafId = null;
    const animate = () => {
      rafId = requestAnimationFrame(animate);
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    const ro = new ResizeObserver(() => {
      if (!container) return;
      const w = container.clientWidth || 720;
      const h = container.clientHeight || 460;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    ro.observe(container);

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      controls.dispose();
      renderer.dispose();
      for (const d of disposables) {
        if (d && typeof d.dispose === 'function') d.dispose();
      }
    };
  }, [fixtureType, teshirDims, shelfDims, activeShelfIdx, placements, showBounds]);

  return (
    <div className="relative rounded-2xl overflow-hidden border-2 border-indigo-200/80 shadow-inner">
      <div ref={mountRef} className="w-full h-[460px] cursor-grab active:cursor-grabbing" />

      {/* Top Left Camera Controls */}
      <div className="absolute top-3 left-3 flex flex-wrap items-center gap-1.5 z-10">
        {[
          { id: '3d', label: '🎥 3D' },
          { id: 'front', label: '👁️ Ön' },
          { id: 'top', label: '🗺️ Üst' },
          { id: 'side', label: '📐 Yan' }
        ].map((cam) => (
          <button
            key={cam.id}
            onClick={() => setCameraPreset(cam.id)}
            className="rounded-lg bg-slate-900/75 hover:bg-indigo-600 backdrop-blur-md px-2.5 py-1 text-[11px] font-bold text-white border border-white/15 transition-colors cursor-pointer"
          >
            {cam.label}
          </button>
        ))}

        <button
          onClick={() => setAutoRotate((v) => !v)}
          className={`inline-flex items-center gap-1 rounded-lg backdrop-blur-md px-2.5 py-1 text-[11px] font-bold border transition-colors cursor-pointer ${
            autoRotate
              ? 'bg-fuchsia-600 text-white border-fuchsia-400'
              : 'bg-slate-900/75 text-white border-white/15 hover:bg-indigo-600'
          }`}
        >
          <RotateCw className={`h-3 w-3 ${autoRotate ? 'animate-spin' : ''}`} />
          Fırlat
        </button>

        {fixtureType === 'teshir' && (
          <button
            onClick={() => setShowBounds((v) => !v)}
            className={`inline-flex items-center gap-1 rounded-lg backdrop-blur-md px-2.5 py-1 text-[11px] font-bold border transition-colors cursor-pointer ${
              showBounds
                ? 'bg-cyan-600 text-white border-cyan-400'
                : 'bg-slate-900/75 text-white border-white/15 hover:bg-indigo-600'
            }`}
          >
            <Box className="h-3 w-3" />
            Çərçivə
          </button>
        )}
      </div>

      {/* Top Right PNG Snapshot Button */}
      <div className="absolute top-3 right-3 z-10">
        <button
          onClick={handleDownloadSnapshot}
          title="3D görüntünü yüksək keyfiyyətli PNG şəkil kimi yüklə"
          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600/90 hover:bg-emerald-500 backdrop-blur-md px-3 py-1.5 text-[11px] font-bold text-white border border-emerald-300/40 shadow-md transition-colors cursor-pointer"
        >
          <Camera className="h-3.5 w-3.5" />
          📸 3D PNG Yüklə
        </button>
      </div>

      {/* Bottom Dimension & Hint Bar */}
      <div className="absolute bottom-3 left-3 right-3 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
        <span className="rounded-lg bg-slate-900/75 backdrop-blur-md px-3 py-1 text-[11px] font-mono-num font-bold text-cyan-300 border border-white/10">
          {fixtureType === 'teshir'
            ? `🏛️ Təşhir: ${(teshirDims.widthCm / 100).toFixed(2)}m × ${(teshirDims.depthCm / 100).toFixed(2)}m × ${(teshirDims.heightCm / 100).toFixed(2)}m`
            : `🗄️ Mağaza Rəfi: ${(shelfDims.widthCm / 100).toFixed(2)}m × ${(shelfDims.depthCm / 100).toFixed(2)}m · ${shelfDims.shelfCount} mərtəbə`}
        </span>
        <span className="rounded-lg bg-slate-900/70 backdrop-blur-md px-2.5 py-1 text-[10.5px] font-semibold text-slate-200 border border-white/10">
          🖱️ Sol: Fırlat · Scroll: Zoom · Sağ: Sürüşdür
        </span>
      </div>
    </div>
  );
});

export default Planogram3DScene;
