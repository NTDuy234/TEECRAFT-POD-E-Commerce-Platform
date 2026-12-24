import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { resolveApiUrl } from "../../services/api.client";
import {
  type GarmentArtworkMeta,
  createFabricMaps,
  paintGarmentTextureCanvas,
  resolveCottonBaseHex,
} from "./shirtArtworks";
import {
  buildUnifiedGarmentGeometry,
  createBomberSleevePocket,
  createDrawstringsGroup,
  createFoldedCoachCollar,
  createFrontHardwareGroup,
  createKangarooPocketGroup,
  createSculptedHoodGeometry,
  createSplitPocketsGroup,
  resolveGarmentCut,
} from "./shirtGeometries";
import {
  FABRIC_LINES,
  type FabricLineId,
  type FitGender,
  type GarmentSilhouette,
  getGarmentSpec,
} from "./shirtTypes";

type Shirt3DViewerProps = {
  shirtColor: string;
  garment: GarmentSilhouette;
  gender: FitGender;
  fabricId: FabricLineId;
  artwork: GarmentArtworkMeta;
  printSide: "Mặt trước" | "Mặt sau";
  autoRotate?: boolean;
  frontEnabled?: boolean;
  backEnabled?: boolean;
  backArtworkSrc?: string | null;
  blankLabel?: string;
};

function disposeObjectTree(root: THREE.Object3D) {
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.geometry.dispose();
    }
  });
}

export function Shirt3DViewer({
  shirtColor,
  garment,
  gender,
  fabricId,
  artwork,
  printSide,
  autoRotate: initialAutoRotate = false,
  frontEnabled,
  backEnabled,
  backArtworkSrc,
  blankLabel,
}: Shirt3DViewerProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [webglSupported, setWebglSupported] = useState(true);
  const [autoRotate, setAutoRotate] = useState(initialAutoRotate);

  const controlsRef = useRef<OrbitControls | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const targetAzimuthRef = useRef<number | null>(null);
  const autoRotateRef = useRef(autoRotate);

  const garmentRootRef = useRef<THREE.Group | null>(null);
  const texCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const torsoTextureRef = useRef<THREE.CanvasTexture | null>(null);
  const artworkImgRef = useRef<HTMLImageElement | null>(null);
  const backArtworkImgRef = useRef<HTMLImageElement | null>(null);
  const latestStateRef = useRef({
    shirtColor,
    fabricId,
    garment,
    printSide,
    artwork,
    frontEnabled,
    backEnabled,
    backArtworkSrc,
  });
  latestStateRef.current = {
    shirtColor,
    fabricId,
    garment,
    printSide,
    artwork,
    frontEnabled,
    backEnabled,
    backArtworkSrc,
  };

  const makeDualSide = (
    f: boolean | undefined,
    b: boolean | undefined,
    side: "Mặt trước" | "Mặt sau",
  ) =>
    f !== undefined || b !== undefined
      ? {
          frontEnabled: f ?? side === "Mặt trước",
          backEnabled: b ?? side === "Mặt sau",
          backArtworkImg: backArtworkImgRef.current,
        }
      : undefined;

  const torsoMatRef = useRef<THREE.MeshPhysicalMaterial | null>(null);
  const sleeveMatRef = useRef<THREE.MeshPhysicalMaterial | null>(null);
  const ribbedMatRef = useRef<THREE.MeshPhysicalMaterial | null>(null);
  const innerDarkMatRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const hoodDoubleMatRef = useRef<THREE.MeshPhysicalMaterial | null>(null);
  const cordMatRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const metalMatRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const tapeMatRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const tonalWeltShadowMatRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const accentTagMatRef = useRef<THREE.MeshStandardMaterial | null>(null);

  const fabricMapsRef = useRef<
    Record<"knit" | "fleece" | "twill" | "ribbed", { normalMap: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture }> | null
  >(null);

  const [cssYaw, setCssYaw] = useState(0);
  const [cssPitch, setCssPitch] = useState(-4);
  const dragRef = useRef<{ active: boolean; x: number; y: number }>({ active: false, x: 0, y: 0 });

  // Load direct image first; automatically retry via same-origin SSRF-safe proxy if external domain blocks CORS
  useEffect(() => {
    if (!artwork.imageSrc) {
      artworkImgRef.current = null;
      return;
    }
    let cancelled = false;
    let triedProxy = false;
    const rawUrl = artwork.imageSrc;

    const applyLoaded = (img: HTMLImageElement) => {
      if (cancelled) return;
      artworkImgRef.current = img;
      const st = latestStateRef.current;
      const spec = getGarmentSpec(st.garment);
      if (texCanvasRef.current && torsoTextureRef.current) {
        paintGarmentTextureCanvas(
          texCanvasRef.current,
          st.shirtColor,
          FABRIC_LINES[st.fabricId],
          st.garment,
          spec.isOpenFront,
          spec.hasKangarooPocket,
          st.printSide,
          st.artwork,
          img,
          makeDualSide(st.frontEnabled, st.backEnabled, st.printSide),
        );
        torsoTextureRef.current.needsUpdate = true;
      }
    };

    const loadUrl = (url: string) => {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => applyLoaded(img);
      img.onerror = () => {
        if (cancelled) return;
        if (!triedProxy && /^https?:\/\//i.test(rawUrl)) {
          triedProxy = true;
          loadUrl(resolveApiUrl(`/api/image-proxy?url=${encodeURIComponent(rawUrl)}`));
        }
      };
      img.src = url;
    };

    loadUrl(rawUrl);
    return () => {
      cancelled = true;
    };
  }, [artwork.imageSrc]);

  useEffect(() => {
    autoRotateRef.current = autoRotate;
    if (controlsRef.current) {
      controlsRef.current.autoRotate = autoRotate;
    }
  }, [autoRotate]);

  useEffect(() => {
    targetAzimuthRef.current = printSide === "Mặt sau" ? Math.PI : 0;
  }, [printSide]);

  const rebuildGarmentMesh = (activeGarment: GarmentSilhouette, activeGender: FitGender) => {
    const root = garmentRootRef.current;
    if (
      !root ||
      !torsoMatRef.current ||
      !sleeveMatRef.current ||
      !ribbedMatRef.current ||
      !innerDarkMatRef.current ||
      !hoodDoubleMatRef.current ||
      !cordMatRef.current ||
      !metalMatRef.current ||
      !tapeMatRef.current ||
      !tonalWeltShadowMatRef.current ||
      !accentTagMatRef.current
    ) {
      return;
    }

    while (root.children.length > 0) {
      const child = root.children[0];
      disposeObjectTree(child);
      root.remove(child);
    }

    const spec = getGarmentSpec(activeGarment);
    const cut = resolveGarmentCut(activeGarment, activeGender);

    // 1. Unified Catmull-Clark Subdivided Manifold Garment Shell (Torso + Sleeves + Ribbed Trim + Inner Lining)
    const { geometry: unifiedGeo, frontSpineCurve, sampleFrontPoint, leftBicepOuterPoint } =
      buildUnifiedGarmentGeometry(cut);
    const unifiedMesh = new THREE.Mesh(unifiedGeo, [
      torsoMatRef.current, // group 0: torso body & DTG graphic
      sleeveMatRef.current, // group 1: seamless extruded sleeves
      ribbedMatRef.current, // group 2: 1x1 ribbed collar, cuffs & waistband
      innerDarkMatRef.current, // group 3: hollow dark interior tunnels
    ]);
    unifiedMesh.castShadow = true;
    unifiedMesh.receiveShadow = true;
    root.add(unifiedMesh);

    // 2. Sculpted Overlapping 2-Panel Hood / Coach Folded Shirt Collar
    if (spec.hasHood) {
      const hoodMesh = new THREE.Mesh(createSculptedHoodGeometry(cut), hoodDoubleMatRef.current);
      hoodMesh.castShadow = true;
      hoodMesh.receiveShadow = true;
      root.add(hoodMesh);

      root.add(createDrawstringsGroup(cut, cordMatRef.current, metalMatRef.current, sampleFrontPoint));
    } else if (activeGarment === "coach") {
      const foldedCollar = new THREE.Mesh(createFoldedCoachCollar(cut), hoodDoubleMatRef.current);
      foldedCollar.castShadow = true;
      foldedCollar.receiveShadow = true;
      root.add(foldedCollar);
    }

    // 3. Stitched Kangaroo Pouch Pocket / Tailored Welt Pockets
    if (spec.hasKangarooPocket) {
      root.add(createKangarooPocketGroup(cut, sleeveMatRef.current, tonalWeltShadowMatRef.current, sampleFrontPoint));
    } else if (spec.hasFrontPockets) {
      root.add(createSplitPocketsGroup(cut, sleeveMatRef.current, tonalWeltShadowMatRef.current, sampleFrontPoint));
    }

    // 4. Instanced 104-Tooth YKK Metallic Zipper Track & Puller OR Coach Jacket Storm Flap & Snaps
    if (spec.hasZipper) {
      root.add(
        createFrontHardwareGroup(
          frontSpineCurve,
          "zipper",
          metalMatRef.current,
          sleeveMatRef.current,
          tapeMatRef.current,
        ),
      );
    } else if (spec.hasSnaps) {
      root.add(
        createFrontHardwareGroup(
          frontSpineCurve,
          "snaps",
          metalMatRef.current,
          sleeveMatRef.current,
          tapeMatRef.current,
        ),
      );
    }

    // 5. Wearer Left-Bicep MA-1 Utility Zip Pocket with Woven Tag (Bomber)
    if (activeGarment === "bomber") {
      root.add(
        createBomberSleevePocket(
          cut,
          leftBicepOuterPoint,
          sleeveMatRef.current,
          metalMatRef.current,
          accentTagMatRef.current,
        ),
      );
    }
  };

  // Load direct image first; automatically retry via same-origin SSRF-safe proxy if external domain blocks CORS
  useEffect(() => {
    if (!artwork.imageSrc) {
      artworkImgRef.current = null;
      return;
    }
    let cancelled = false;
    let triedProxy = false;
    const rawUrl = artwork.imageSrc;

    const applyLoaded = (img: HTMLImageElement) => {
      if (cancelled) return;
      artworkImgRef.current = img;
      const st = latestStateRef.current;
      const spec = getGarmentSpec(st.garment);
      if (texCanvasRef.current && torsoTextureRef.current) {
        paintGarmentTextureCanvas(
          texCanvasRef.current,
          st.shirtColor,
          FABRIC_LINES[st.fabricId],
          st.garment,
          spec.isOpenFront,
          spec.hasKangarooPocket,
          st.printSide,
          st.artwork,
          img,
          makeDualSide(st.frontEnabled, st.backEnabled, st.printSide),
        );
        torsoTextureRef.current.needsUpdate = true;
      }
    };

    const loadUrl = (url: string) => {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => applyLoaded(img);
      img.onerror = () => {
        if (cancelled) return;
        if (!triedProxy && /^https?:\/\//i.test(rawUrl)) {
          triedProxy = true;
          loadUrl(resolveApiUrl(`/api/image-proxy?url=${encodeURIComponent(rawUrl)}`));
        }
      };
      img.src = url;
    };

    loadUrl(rawUrl);
    return () => {
      cancelled = true;
    };
  }, [artwork.imageSrc]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
    } catch {
      setWebglSupported(false);
      return;
    }

    const width = container.clientWidth || 520;
    const height = container.clientHeight || 500;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.14;
    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();

    // Soft diffused IBL preventing harsh plastic sheen on matte textile fabrics
    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    scene.environmentIntensity = 0.28;
    roomEnv.dispose();

    const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 30);
    camera.position.set(0, 0.04, 4.55);
    cameraRef.current = camera;

    // Diffused Photographic Editorial Key + Soft Fill + Subtle Rim
    const hemi = new THREE.HemisphereLight(0xffffff, 0xdbe2ea, 1.15);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfffcf5, 1.25);
    keyLight.position.set(2.4, 3.8, 3.6);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = 12;
    keyLight.shadow.camera.left = -2.0;
    keyLight.shadow.camera.right = 2.0;
    keyLight.shadow.camera.top = 2.0;
    keyLight.shadow.camera.bottom = -2.0;
    keyLight.shadow.bias = -0.0007;
    keyLight.shadow.normalBias = 0.015;
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0xeef6ff, 0.78);
    fillLight.position.set(-3.2, 1.2, 2.4);
    scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight(0xffffff, 0.85);
    rimLight.position.set(0.2, 2.2, -3.8);
    scene.add(rimLight);

    const maps = {
      knit: createFabricMaps("knit", 18, 18),
      fleece: createFabricMaps("fleece", 14, 14),
      twill: createFabricMaps("twill", 22, 22),
      ribbed: createFabricMaps("ribbed", 8, 4),
    };
    fabricMapsRef.current = maps;

    const texCanvas = document.createElement("canvas");
    texCanvas.width = 2048;
    texCanvas.height = 2048;
    texCanvasRef.current = texCanvas;

    const torsoTexture = new THREE.CanvasTexture(texCanvas);
    torsoTexture.colorSpace = THREE.SRGBColorSpace;
    torsoTexture.wrapS = THREE.RepeatWrapping;
    torsoTexture.anisotropy = 8;
    torsoTextureRef.current = torsoTexture;

    const baseColorHex = resolveCottonBaseHex(shirtColor);
    const fabricMeta = FABRIC_LINES[fabricId];
    const activeMaps = maps[fabricMeta.bumpType];
    const tintedSheen = new THREE.Color(baseColorHex).lerp(new THREE.Color("#ffffff"), 0.16);
    const isTwill = fabricMeta.bumpType === "twill";

    const torsoMaterial = new THREE.MeshPhysicalMaterial({
      map: torsoTexture,
      normalMap: activeMaps.normalMap,
      normalScale: new THREE.Vector2(isTwill ? 0.55 : 0.72, isTwill ? 0.55 : 0.72),
      roughnessMap: activeMaps.roughnessMap,
      roughness: isTwill ? 0.68 : 0.96,
      metalness: 0.0,
      sheen: isTwill ? 0.14 : 0.14,
      sheenRoughness: 0.88,
      sheenColor: tintedSheen,
      clearcoat: 0.0,
      envMapIntensity: isTwill ? 0.35 : 0.16,
      side: THREE.FrontSide,
    });
    torsoMatRef.current = torsoMaterial;

    const sleeveMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(baseColorHex),
      normalMap: activeMaps.normalMap,
      normalScale: new THREE.Vector2(isTwill ? 0.55 : 0.72, isTwill ? 0.55 : 0.72),
      roughnessMap: activeMaps.roughnessMap,
      roughness: isTwill ? 0.68 : 0.96,
      metalness: 0.0,
      sheen: isTwill ? 0.14 : 0.14,
      sheenRoughness: 0.88,
      sheenColor: tintedSheen,
      clearcoat: 0.0,
      envMapIntensity: isTwill ? 0.35 : 0.16,
      side: THREE.FrontSide,
    });
    sleeveMatRef.current = sleeveMat;

    const ribbedMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(baseColorHex),
      normalMap: maps.ribbed.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: maps.ribbed.roughnessMap,
      roughness: 0.97,
      metalness: 0.0,
      sheen: 0.25,
      sheenRoughness: 0.90,
      sheenColor: tintedSheen,
      clearcoat: 0.0,
      envMapIntensity: 0.14,
      side: THREE.FrontSide,
    });
    ribbedMatRef.current = ribbedMat;

    const hoodDoubleMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(baseColorHex),
      normalMap: activeMaps.normalMap,
      normalScale: new THREE.Vector2(0.7, 0.7),
      roughnessMap: activeMaps.roughnessMap,
      roughness: isTwill ? 0.68 : 0.96,
      metalness: 0.0,
      sheen: isTwill ? 0.14 : 0.14,
      sheenRoughness: 0.88,
      sheenColor: tintedSheen,
      clearcoat: 0.0,
      envMapIntensity: isTwill ? 0.35 : 0.16,
      side: THREE.DoubleSide,
    });
    hoodDoubleMatRef.current = hoodDoubleMat;

    const innerDarkMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color("#111317"),
      roughness: 0.98,
      metalness: 0.0,
      side: THREE.FrontSide,
    });
    innerDarkMatRef.current = innerDarkMat;

    const cordMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(baseColorHex).lerp(new THREE.Color("#e2e8f0"), 0.24),
      roughness: 0.94,
    });
    cordMatRef.current = cordMat;

    const metalMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color("#cbd5e1"),
      metalness: 0.90,
      roughness: 0.24,
      envMapIntensity: 0.8,
    });
    metalMatRef.current = metalMat;

    const tapeMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(baseColorHex).multiplyScalar(0.55),
      roughness: 0.94,
    });
    tapeMatRef.current = tapeMat;

    const tonalWeltShadowMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(baseColorHex).multiplyScalar(0.52),
      roughness: 0.96,
    });
    tonalWeltShadowMatRef.current = tonalWeltShadowMat;

    const accentTagMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color("#dc2626"),
      roughness: 0.78,
    });
    accentTagMatRef.current = accentTagMat;

    const garmentRoot = new THREE.Group();
    garmentRoot.position.y = 0.04;
    garmentRootRef.current = garmentRoot;
    scene.add(garmentRoot);

    const shadowCanvas = document.createElement("canvas");
    shadowCanvas.width = 256;
    shadowCanvas.height = 128;
    const sCtx = shadowCanvas.getContext("2d");
    if (sCtx) {
      const grad = sCtx.createRadialGradient(128, 64, 14, 128, 64, 120);
      grad.addColorStop(0, "rgba(15, 23, 42, 0.20)");
      grad.addColorStop(0.55, "rgba(15, 23, 42, 0.06)");
      grad.addColorStop(1, "rgba(15, 23, 42, 0.0)");
      sCtx.fillStyle = grad;
      sCtx.fillRect(0, 0, 256, 128);
    }
    const shadowTex = new THREE.CanvasTexture(shadowCanvas);
    const shadowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(2.8, 1.35),
      new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }),
    );
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = -1.24;
    scene.add(shadowPlane);

    const spec = getGarmentSpec(garment);
    paintGarmentTextureCanvas(
      texCanvas,
      shirtColor,
      fabricMeta,
      garment,
      spec.isOpenFront,
      spec.hasKangarooPocket,
      printSide,
      artwork,
      artworkImgRef.current,
      makeDualSide(frontEnabled, backEnabled, printSide),
    );
    torsoTexture.needsUpdate = true;
    rebuildGarmentMesh(garment, gender);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.075;
    controls.enablePan = false;
    controls.minDistance = 2.4;
    controls.maxDistance = 5.8;
    controls.minPolarAngle = 0.45;
    controls.maxPolarAngle = 2.35;
    controls.autoRotate = autoRotateRef.current;
    controls.autoRotateSpeed = 2.0;
    controls.target.set(0, -0.02, 0);
    controls.addEventListener("start", () => {
      targetAzimuthRef.current = null;
    });
    controlsRef.current = controls;

    const resizeObserver = new ResizeObserver(() => {
      if (!container) return;
      const w = container.clientWidth || 520;
      const h = container.clientHeight || 500;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    resizeObserver.observe(container);

    let rafId = 0;
    const animate = () => {
      rafId = window.requestAnimationFrame(animate);
      if (targetAzimuthRef.current !== null) {
        const curAz = controls.getAzimuthalAngle();
        let diff = targetAzimuthRef.current - curAz;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;

        if (Math.abs(diff) < 0.015) {
          targetAzimuthRef.current = null;
        } else {
          const offset = camera.position.clone().sub(controls.target);
          const radius = Math.hypot(offset.x, offset.z);
          const nextAz = curAz + diff * 0.14;
          camera.position.x = controls.target.x + radius * Math.sin(nextAz);
          camera.position.z = controls.target.z + radius * Math.cos(nextAz);
        }
      }
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      window.cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      controls.dispose();
      disposeObjectTree(garmentRoot);
      torsoTexture.dispose();
      shadowTex.dispose();
      envTarget.dispose();
      pmrem.dispose();
      Object.values(maps).forEach((pair) => {
        pair.normalMap.dispose();
        pair.roughnessMap.dispose();
      });
      torsoMaterial.dispose();
      sleeveMat.dispose();
      ribbedMat.dispose();
      hoodDoubleMat.dispose();
      innerDarkMat.dispose();
      cordMat.dispose();
      metalMat.dispose();
      tapeMat.dispose();
      tonalWeltShadowMat.dispose();
      accentTagMat.dispose();
      renderer.dispose();
    };
  }, []);

  // Load direct image first; automatically retry via same-origin SSRF-safe proxy if external domain blocks CORS
  useEffect(() => {
    if (!artwork.imageSrc) {
      artworkImgRef.current = null;
      return;
    }
    let cancelled = false;
    let triedProxy = false;
    const rawUrl = artwork.imageSrc;

    const applyLoaded = (img: HTMLImageElement) => {
      if (cancelled) return;
      artworkImgRef.current = img;
      const st = latestStateRef.current;
      const spec = getGarmentSpec(st.garment);
      if (texCanvasRef.current && torsoTextureRef.current) {
        paintGarmentTextureCanvas(
          texCanvasRef.current,
          st.shirtColor,
          FABRIC_LINES[st.fabricId],
          st.garment,
          spec.isOpenFront,
          spec.hasKangarooPocket,
          st.printSide,
          st.artwork,
          img,
          makeDualSide(st.frontEnabled, st.backEnabled, st.printSide),
        );
        torsoTextureRef.current.needsUpdate = true;
      }
    };

    const loadUrl = (url: string) => {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => applyLoaded(img);
      img.onerror = () => {
        if (cancelled) return;
        if (!triedProxy && /^https?:\/\//i.test(rawUrl)) {
          triedProxy = true;
          loadUrl(resolveApiUrl(`/api/image-proxy?url=${encodeURIComponent(rawUrl)}`));
        }
      };
      img.src = url;
    };

    loadUrl(rawUrl);
    return () => {
      cancelled = true;
    };
  }, [artwork.imageSrc]);

  useEffect(() => {
    rebuildGarmentMesh(garment, gender);
  }, [garment, gender]);

  // Load direct image first; automatically retry via same-origin SSRF-safe proxy if external domain blocks CORS
  useEffect(() => {
    if (!artwork.imageSrc) {
      artworkImgRef.current = null;
      return;
    }
    let cancelled = false;
    let triedProxy = false;
    const rawUrl = artwork.imageSrc;

    const applyLoaded = (img: HTMLImageElement) => {
      if (cancelled) return;
      artworkImgRef.current = img;
      const st = latestStateRef.current;
      const spec = getGarmentSpec(st.garment);
      if (texCanvasRef.current && torsoTextureRef.current) {
        paintGarmentTextureCanvas(
          texCanvasRef.current,
          st.shirtColor,
          FABRIC_LINES[st.fabricId],
          st.garment,
          spec.isOpenFront,
          spec.hasKangarooPocket,
          st.printSide,
          st.artwork,
          img,
          makeDualSide(st.frontEnabled, st.backEnabled, st.printSide),
        );
        torsoTextureRef.current.needsUpdate = true;
      }
    };

    const loadUrl = (url: string) => {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => applyLoaded(img);
      img.onerror = () => {
        if (cancelled) return;
        if (!triedProxy && /^https?:\/\//i.test(rawUrl)) {
          triedProxy = true;
          loadUrl(resolveApiUrl(`/api/image-proxy?url=${encodeURIComponent(rawUrl)}`));
        }
      };
      img.src = url;
    };

    loadUrl(rawUrl);
    return () => {
      cancelled = true;
    };
  }, [artwork.imageSrc]);

  useEffect(() => {
    const baseHex = resolveCottonBaseHex(shirtColor);
    const fabricMeta = FABRIC_LINES[fabricId];
    const spec = getGarmentSpec(garment);
    const maps = fabricMapsRef.current;

    if (maps && torsoMatRef.current && sleeveMatRef.current && hoodDoubleMatRef.current) {
      const m = maps[fabricMeta.bumpType];
      const isTwill = fabricMeta.bumpType === "twill";
      const sheenTint = new THREE.Color(baseHex).lerp(new THREE.Color("#ffffff"), 0.16);
      const normScale = new THREE.Vector2(isTwill ? 0.55 : 0.72, isTwill ? 0.55 : 0.72);

      torsoMatRef.current.normalMap = m.normalMap;
      torsoMatRef.current.normalScale = normScale;
      torsoMatRef.current.roughnessMap = m.roughnessMap;
      torsoMatRef.current.roughness = isTwill ? 0.68 : 0.96;
      torsoMatRef.current.sheen = isTwill ? 0.18 : 0.36;
      torsoMatRef.current.sheenColor = sheenTint;
      torsoMatRef.current.envMapIntensity = isTwill ? 0.35 : 0.16;
      torsoMatRef.current.needsUpdate = true;

      for (const mat of [sleeveMatRef.current, hoodDoubleMatRef.current]) {
        mat.color.set(baseHex);
        mat.normalMap = m.normalMap;
        mat.normalScale = normScale;
        mat.roughnessMap = m.roughnessMap;
        mat.roughness = isTwill ? 0.68 : 0.96;
        mat.sheen = isTwill ? 0.14 : 0.14;
        mat.sheenColor = sheenTint;
        mat.envMapIntensity = isTwill ? 0.35 : 0.16;
        mat.needsUpdate = true;
      }

      if (ribbedMatRef.current) {
        ribbedMatRef.current.color.set(baseHex);
        ribbedMatRef.current.sheenColor = sheenTint;
      }

      if (cordMatRef.current) {
        cordMatRef.current.color.set(baseHex).lerp(new THREE.Color("#e2e8f0"), 0.24);
      }

      if (tapeMatRef.current) {
        tapeMatRef.current.color.set(baseHex).multiplyScalar(0.55);
      }

      if (tonalWeltShadowMatRef.current) {
        tonalWeltShadowMatRef.current.color.set(baseHex).multiplyScalar(0.52);
      }
    }

    if (texCanvasRef.current && torsoTextureRef.current) {
      paintGarmentTextureCanvas(
        texCanvasRef.current,
        shirtColor,
        fabricMeta,
        garment,
        spec.isOpenFront,
        spec.hasKangarooPocket,
        printSide,
        artwork,
        artworkImgRef.current,
        makeDualSide(frontEnabled, backEnabled, printSide),
      );
      torsoTextureRef.current.needsUpdate = true;
    }
  }, [shirtColor, fabricId, garment, printSide, artwork, frontEnabled, backEnabled, backArtworkSrc]);

  useEffect(() => {
    if (!backArtworkSrc) {
      backArtworkImgRef.current = null;
      const st = latestStateRef.current;
      const spec = getGarmentSpec(st.garment);
      if (texCanvasRef.current && torsoTextureRef.current) {
        paintGarmentTextureCanvas(
          texCanvasRef.current,
          st.shirtColor,
          FABRIC_LINES[st.fabricId],
          st.garment,
          spec.isOpenFront,
          spec.hasKangarooPocket,
          st.printSide,
          st.artwork,
          artworkImgRef.current,
          makeDualSide(st.frontEnabled, st.backEnabled, st.printSide),
        );
        torsoTextureRef.current.needsUpdate = true;
      }
      return;
    }
    let cancelled = false;
    let triedProxy = false;
    const applyBackLoaded = (img: HTMLImageElement) => {
      if (cancelled) return;
      backArtworkImgRef.current = img;
      const st = latestStateRef.current;
      const spec = getGarmentSpec(st.garment);
      if (texCanvasRef.current && torsoTextureRef.current) {
        paintGarmentTextureCanvas(
          texCanvasRef.current,
          st.shirtColor,
          FABRIC_LINES[st.fabricId],
          st.garment,
          spec.isOpenFront,
          spec.hasKangarooPocket,
          st.printSide,
          st.artwork,
          artworkImgRef.current,
          makeDualSide(st.frontEnabled, st.backEnabled, st.printSide),
        );
        torsoTextureRef.current.needsUpdate = true;
      }
    };
    const loadBackUrl = (url: string) => {
      const img = new Image();
      if (/^https?:\/\//i.test(url)) img.crossOrigin = "anonymous";
      img.onload = () => applyBackLoaded(img);
      img.onerror = () => {
        if (cancelled) return;
        if (!triedProxy && /^https?:\/\//i.test(url)) {
          triedProxy = true;
          loadBackUrl(resolveApiUrl(`/api/image-proxy?url=${encodeURIComponent(url)}`));
        }
      };
      img.src = url;
    };
    loadBackUrl(backArtworkSrc);
    return () => {
      cancelled = true;
    };
  }, [backArtworkSrc]);

  const handleResetView = () => {
    if (cameraRef.current && controlsRef.current) {
      controlsRef.current.target.set(0, 0.02, 0);
      cameraRef.current.position.set(0, 0.04, 4.55);
      targetAzimuthRef.current = printSide === "Mặt sau" ? Math.PI : 0;
    }
    setCssYaw(printSide === "Mặt sau" ? 180 : 0);
    setCssPitch(-4);
  };

  const garmentSpec = getGarmentSpec(garment);

  return (
    <div
      className="tc-3d-stage"
      role="region"
      aria-label={`Xem 3D ${garmentSpec.label} ${artwork.name}`}
    >
      {webglSupported ? (
        <div
          ref={mountRef}
          className="tc-3d-canvas-host"
          title="Kéo chuột để xoay 360° - Cuộn để phóng to"
        />
      ) : (
        <div
          className="tc-3d-css-fallback"
          onPointerDown={(e) => {
            dragRef.current = { active: true, x: e.clientX, y: e.clientY };
          }}
          onPointerMove={(e) => {
            if (!dragRef.current.active) return;
            const dx = e.clientX - dragRef.current.x;
            const dy = e.clientY - dragRef.current.y;
            dragRef.current = { active: true, x: e.clientX, y: e.clientY };
            setCssYaw((y) => y + dx * 0.7);
            setCssPitch((p) => Math.max(-35, Math.min(35, p - dy * 0.4)));
          }}
          onPointerUp={() => {
            dragRef.current.active = false;
          }}
          onPointerLeave={() => {
            dragRef.current.active = false;
          }}
          style={{
            transform: `perspective(900px) rotateX(${cssPitch}deg) rotateY(${cssYaw}deg)`,
          }}
        >
          <div className="tc-3d-fallback-shirt" style={{ background: shirtColor }}>
            <span>{artwork.name}</span>
          </div>
        </div>
      )}

      <div className="tc-3d-hud-top">
        <span className="tc-3d-hint-badge">
          Kéo xoay 360° - {blankLabel || garmentSpec.label} - {gender}
        </span>
        <div className="tc-3d-hud-actions">
          <button
            type="button"
            className={autoRotate ? "active" : ""}
            onClick={() => setAutoRotate((v) => !v)}
            title="Bật / tắt tự xoay 360°"
          >
            {autoRotate ? "Dừng xoay" : "Tự xoay"}
          </button>
          <button type="button" onClick={handleResetView} title="Đưa về góc chính diện">
            Đặt lại góc
          </button>
        </div>
      </div>
    </div>
  );
}
