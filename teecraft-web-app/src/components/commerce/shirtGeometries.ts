import * as THREE from "three";
import type { FitGender, GarmentSilhouette } from "./shirtTypes";

export type GarmentCut = {
  hemW: number;
  waistW: number;
  chestW: number;
  shoulderW: number;
  depthFront: number;
  depthBack: number;
  waistDepth: number;
  yHem: number;
  yUnderarm: number;
  yShoulder: number;
  collarHeight: number;
  frontScoop: number;
  backScoop: number;
  collarRadiusX: number;
  collarRadiusZ: number;
  collarBandH: number;
  sleeveLength: "short" | "drop-elbow" | "long" | "puffed-long";
  sleeveDropAngle: number; // angle from horizontal downward (radians)
  sleeveReach: number;
  sleeveScale: number;
  hasRibbedHem: boolean;
  hasRibbedCuffs: boolean;
  shoulderDrop: number;
};

type SubdQuad = { v: [number, number, number, number]; g: 0 | 1 | 2 | 3 };

function smoothstep(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

/** Tailored slim athletic apparel proportions with V-taper waist & slender sleeve drape (never boxy/bulky). */
export function resolveGarmentCut(garment: GarmentSilhouette, gender: FitGender): GarmentCut {
  const isBoxy = garment === "oversize-tee" || garment === "heavy-boxy";
  const isHoodieFleece = garment === "hoodie" || garment === "sweatshirt" || garment === "zip-hoodie";
  const isJacket = garment === "bomber" || garment === "coach";

  // Tailored slim regular fit base (athletic ~1:1.68 width-to-height ratio, slender 0.165 chest depth)
  let hemW = 0.555;
  let waistW = 0.515;
  let chestW = 0.585;
  let shoulderW = 0.575;
  let depthFront = 0.165;
  let depthBack = 0.15;
  let waistDepth = 0.135;
  let yHem = -1.04;

  if (isBoxy) {
    hemW = 0.64;
    waistW = 0.63;
    chestW = 0.655;
    shoulderW = 0.645;
    depthFront = 0.185;
    depthBack = 0.17;
    waistDepth = 0.165;
    yHem = -1.07;
  } else if (isHoodieFleece) {
    hemW = 0.56;
    waistW = 0.595;
    chestW = 0.635;
    shoulderW = 0.615;
    depthFront = 0.195;
    depthBack = 0.18;
    waistDepth = 0.168;
    yHem = -1.02;
  } else if (garment === "bomber") {
    hemW = 0.54;
    waistW = 0.615;
    chestW = 0.645;
    shoulderW = 0.62;
    depthFront = 0.20;
    depthBack = 0.185;
    waistDepth = 0.17;
    yHem = -0.92;
  } else if (garment === "coach") {
    hemW = 0.61;
    waistW = 0.585;
    chestW = 0.625;
    shoulderW = 0.605;
    depthFront = 0.185;
    depthBack = 0.17;
    waistDepth = 0.16;
    yHem = -1.0;
  }

  if (gender === "Nữ") {
    hemW *= 0.92;
    waistW *= 0.84;
    chestW *= 0.91;
    shoulderW *= 0.88;
    depthFront *= 0.90;
    waistDepth *= 0.85;
    yHem += 0.05;
  } else if (gender === "Nam") {
    shoulderW *= 1.04;
    chestW *= 1.03;
    waistW *= 0.98;
  }

  const sleeveLength: GarmentCut["sleeveLength"] =
    garment === "crew-tee"
      ? "short"
      : isBoxy
        ? "drop-elbow"
        : garment === "bomber" || isHoodieFleece
          ? "puffed-long"
          : "long";

  const collarBandH =
    garment === "bomber"
      ? 0.064
      : garment === "heavy-boxy"
        ? 0.048
        : isHoodieFleece
          ? 0.03
          : garment === "coach"
            ? 0.034
            : 0.038;

  return {
    hemW,
    waistW,
    chestW,
    shoulderW,
    depthFront,
    depthBack,
    waistDepth,
    yHem,
    yUnderarm: 0.30,
    yShoulder: 0.82,
    collarHeight: 0.97,
    frontScoop:
      garment === "heavy-boxy"
        ? 0.14
        : garment === "bomber" || garment === "coach"
          ? 0.13
          : isHoodieFleece
            ? 0.16
            : gender === "Nữ"
              ? 0.23
              : 0.19,
    backScoop: 0.045,
    collarRadiusX: isJacket || isHoodieFleece ? 0.265 : 0.252,
    collarRadiusZ: isJacket || isHoodieFleece ? 0.148 : 0.138,
    collarBandH,
    sleeveLength,
    sleeveDropAngle: sleeveLength === "short" ? 0.78 : sleeveLength === "drop-elbow" ? 0.88 : 1.24,
    sleeveReach: sleeveLength === "short" ? 0.35 : sleeveLength === "drop-elbow" ? 0.50 : 1.06,
    sleeveScale: gender === "Nữ" ? 0.96 : isJacket || isHoodieFleece ? 1.06 : 1.04,
    hasRibbedHem: isHoodieFleece || garment === "bomber",
    hasRibbedCuffs: sleeveLength === "long" || sleeveLength === "puffed-long",
    shoulderDrop: isBoxy ? 0.05 : isHoodieFleece ? 0.032 : 0.015,
  };
}

function neckTopY(phi: number, cut: GarmentCut): number {
  const sinP = Math.sin(phi);
  const front = Math.max(0, sinP);
  const back = Math.max(0, -sinP);
  return cut.collarHeight - Math.pow(front, 1.35) * cut.frontScoop - Math.pow(back, 1.4) * cut.backScoop;
}

/** Computes realistic torso ring point around 16 circumferential sectors using rounded squircle cross-sections. */
function evalRingPoint(
  phi: number,
  rx: number,
  rzF: number,
  rzB: number,
  y: number,
  chestLift = 0,
  spineInset = 0,
): [number, number, number] {
  const cosP = Math.cos(phi);
  const sinP = Math.sin(phi);
  // Crisp realistic front/back panels with softly curved flanks
  const sx = Math.sign(cosP) * Math.pow(Math.abs(cosP), 0.76);
  const sz = Math.sign(sinP) * Math.pow(Math.abs(sinP), 0.82);

  const rz = sinP >= 0 ? rzF : rzB;
  const x = -rx * sx;
  const frontGlow = sinP > 0 ? Math.pow(sinP, 2) * chestLift : 0;
  const spine = sinP < 0 ? -Math.pow(-sinP, 4) * spineInset : 0;
  const z = rz * sz + frontGlow + spine;

  return [x, y, z];
}

/** Exact front surface sampler for aligning pockets, zipper tracks, snap studs & drawstrings flush with chest. */
export function evalFrontSpinePoint(yFrac: number, cut: GarmentCut): THREE.Vector3 {
  const t = Math.max(0, Math.min(1, yFrac));
  const phi = Math.PI / 2;
  const yNeckFront = neckTopY(phi, cut);
  const y = cut.yHem + t * (yNeckFront - cut.yHem);
  const depth =
    t < 0.35
      ? cut.waistDepth + (t / 0.35) * (cut.depthFront - cut.waistDepth)
      : t < 0.78
        ? cut.depthFront
        : cut.depthFront * (1 - (t - 0.78) / 0.22) + cut.collarRadiusZ * ((t - 0.78) / 0.22);
  const lift = t > 0.35 && t < 0.88 ? Math.sin(((t - 0.35) / 0.53) * Math.PI) * 0.025 : 0;
  return new THREE.Vector3(0, y, depth + lift);
}

/** Evaluates front/abdomen curved surface point around center chest/waist (`uOffset` in radians around front). */
export function evalFrontSurfacePoint(phiOffset: number, yFrac: number, cut: GarmentCut): THREE.Vector3 {
  const t = Math.max(0, Math.min(1, yFrac));
  const phi = Math.PI / 2 + phiOffset;
  const yNeck = neckTopY(phi, cut);
  const y = cut.yHem + t * (yNeck - cut.yHem);

  const rx =
    t < 0.35
      ? cut.hemW * (1 - smoothstep(t / 0.35)) + cut.waistW * smoothstep(t / 0.35)
      : t < 0.78
        ? cut.waistW + smoothstep((t - 0.35) / 0.43) * (cut.chestW - cut.waistW)
        : cut.chestW * (1 - smoothstep((t - 0.78) / 0.22)) + cut.collarRadiusX * smoothstep((t - 0.78) / 0.22);

  const rz =
    t < 0.35
      ? cut.waistDepth + (t / 0.35) * (cut.depthFront - cut.waistDepth)
      : t < 0.78
        ? cut.depthFront
        : cut.depthFront * (1 - smoothstep((t - 0.78) / 0.22)) + cut.collarRadiusZ * smoothstep((t - 0.78) / 0.22);

  const lift = t > 0.35 && t < 0.88 ? Math.sin(((t - 0.35) / 0.53) * Math.PI) * 0.025 : 0;
  const p = evalRingPoint(phi, rx, rz, cut.depthBack, y, lift, 0);
  return new THREE.Vector3(p[0], p[1], p[2]);
}

/** Performs Catmull-Clark Subdivision while preserving multi-material garment groups & crisp folded borders. */
function subdivideCatmullClark(
  inVerts: [number, number, number][],
  inQuads: SubdQuad[],
  levels: number,
): { verts: [number, number, number][]; quads: SubdQuad[] } {
  let verts = inVerts;
  let quads = inQuads;

  for (let lvl = 0; lvl < levels; lvl++) {
    const facePts: [number, number, number][] = quads.map((q) => {
      const p0 = verts[q.v[0]];
      const p1 = verts[q.v[1]];
      const p2 = verts[q.v[2]];
      const p3 = verts[q.v[3]];
      return [
        (p0[0] + p1[0] + p2[0] + p3[0]) * 0.25,
        (p0[1] + p1[1] + p2[1] + p3[1]) * 0.25,
        (p0[2] + p1[2] + p2[2] + p3[2]) * 0.25,
      ];
    });

    type EdgeRec = { a: number; b: number; faces: number[]; idx: number };
    const edgeMap = new Map<string, EdgeRec>();
    const edgeList: EdgeRec[] = [];
    const vertFaces: number[][] = Array.from({ length: verts.length }, () => []);
    const vertEdges: EdgeRec[][] = Array.from({ length: verts.length }, () => []);

    const getEdge = (a: number, b: number, fIdx: number) => {
      const k = a < b ? `${a}_${b}` : `${b}_${a}`;
      let rec = edgeMap.get(k);
      if (!rec) {
        rec = { a: Math.min(a, b), b: Math.max(a, b), faces: [], idx: -1 };
        edgeMap.set(k, rec);
        edgeList.push(rec);
        vertEdges[rec.a].push(rec);
        vertEdges[rec.b].push(rec);
      }
      rec.faces.push(fIdx);
      return rec;
    };

    quads.forEach((q, fi) => {
      for (let i = 0; i < 4; i++) {
        vertFaces[q.v[i]].push(fi);
        getEdge(q.v[i], q.v[(i + 1) % 4], fi);
      }
    });

    const nextVerts: [number, number, number][] = [];

    // 1. Reposition existing vertices
    for (let vi = 0; vi < verts.length; vi++) {
      const P = verts[vi];
      const incEdges = vertEdges[vi];
      const incFaces = vertFaces[vi];
      const bndEdges = incEdges.filter((e) => e.faces.length === 1);

      if (bndEdges.length > 0 || incFaces.length === 0) {
        if (bndEdges.length === 2) {
          const n0 = bndEdges[0].a === vi ? bndEdges[0].b : bndEdges[0].a;
          const n1 = bndEdges[1].a === vi ? bndEdges[1].b : bndEdges[1].a;
          nextVerts.push([
            0.75 * P[0] + 0.125 * (verts[n0][0] + verts[n1][0]),
            0.75 * P[1] + 0.125 * (verts[n0][1] + verts[n1][1]),
            0.75 * P[2] + 0.125 * (verts[n0][2] + verts[n1][2]),
          ]);
        } else {
          nextVerts.push([P[0], P[1], P[2]]);
        }
        continue;
      }

      const n = incFaces.length;
      let qx = 0,
        qy = 0,
        qz = 0;
      for (const fi of incFaces) {
        qx += facePts[fi][0];
        qy += facePts[fi][1];
        qz += facePts[fi][2];
      }
      qx /= n;
      qy /= n;
      qz /= n;

      const en = incEdges.length;
      let rx = 0,
        ry = 0,
        rz = 0;
      for (const er of incEdges) {
        rx += (verts[er.a][0] + verts[er.b][0]) * 0.5;
        ry += (verts[er.a][1] + verts[er.b][1]) * 0.5;
        rz += (verts[er.a][2] + verts[er.b][2]) * 0.5;
      }
      rx /= en;
      ry /= en;
      rz /= en;

      nextVerts.push([
        (qx + 2 * rx + (n - 3) * P[0]) / n,
        (qy + 2 * ry + (n - 3) * P[1]) / n,
        (qz + 2 * rz + (n - 3) * P[2]) / n,
      ]);
    }

    // 2. Append face vertices
    const faceOffset = nextVerts.length;
    for (const fp of facePts) nextVerts.push(fp);

    // 3. Append edge vertices
    for (const er of edgeList) {
      er.idx = nextVerts.length;
      const va = verts[er.a];
      const vb = verts[er.b];
      if (er.faces.length >= 2) {
        const f0 = facePts[er.faces[0]];
        const f1 = facePts[er.faces[1]];
        nextVerts.push([
          (va[0] + vb[0] + f0[0] + f1[0]) * 0.25,
          (va[1] + vb[1] + f0[1] + f1[1]) * 0.25,
          (va[2] + vb[2] + f0[2] + f1[2]) * 0.25,
        ]);
      } else {
        nextVerts.push([(va[0] + vb[0]) * 0.5, (va[1] + vb[1]) * 0.5, (va[2] + vb[2]) * 0.5]);
      }
    }

    // 4. Emit subdivided quads
    const nextQuads: SubdQuad[] = [];
    const lookupEdge = (a: number, b: number) => edgeMap.get(a < b ? `${a}_${b}` : `${b}_${a}`)!.idx;

    quads.forEach((q, fi) => {
      const [a, b, c, d] = q.v;
      const fIdx = faceOffset + fi;
      const eAB = lookupEdge(a, b);
      const eBC = lookupEdge(b, c);
      const eCD = lookupEdge(c, d);
      const eDA = lookupEdge(d, a);
      nextQuads.push({ v: [a, eAB, fIdx, eDA], g: q.g });
      nextQuads.push({ v: [eAB, b, eBC, fIdx], g: q.g });
      nextQuads.push({ v: [fIdx, eBC, c, eCD], g: q.g });
      nextQuads.push({ v: [eDA, fIdx, eCD, d], g: q.g });
    });

    verts = nextVerts;
    quads = nextQuads;
  }

  return { verts, quads };
}

/** Applies organic cloth drape tension pleats & elbow folds after subdivision. */
function applyOrganicClothFolds(verts: [number, number, number][], cut: GarmentCut): void {
  const hemY = cut.yHem;
  const neckFloorY = cut.collarHeight - cut.frontScoop - 0.04;

  for (let i = 0; i < verts.length; i++) {
    const [x, y, z] = verts[i];
    const distFromCenter = Math.hypot(x, z);
    const phi = Math.atan2(z, -x);

    // Don't warp collar rim or inner cuffs/hem lips
    if (y > neckFloorY && distFromCenter < cut.collarRadiusX * 1.15) continue;

    // 1. Soft gravity hem drape flutes across lower abdomen / waist
    const lowerWeight = smoothstep(Math.max(0, Math.min(1, (-y - 0.05) / 0.85)));
    const hemFlute =
      distFromCenter < cut.shoulderW * 1.05
        ? Math.sin(phi * 5 + 0.45) * 0.0085 * lowerWeight + Math.cos(phi * 3 - 0.3) * 0.004 * lowerWeight
        : 0;

    // 2. Diagonal underarm tension folds radiating downward from armpits
    const armDistL = Math.hypot(x + cut.chestW * 0.88, y - cut.yUnderarm);
    const armDistR = Math.hypot(x - cut.chestW * 0.88, y - cut.yUnderarm);
    const armProx = Math.exp(-Math.pow(Math.min(armDistL, armDistR) / 0.32, 2));
    const armWrinkle = armProx * Math.sin(y * 16 + Math.abs(x) * 14) * 0.0065;

    // 3. Forearm / elbow crook soft fabric compression creases on long sleeves
    const isLongArm = Math.abs(x) > cut.shoulderW * 0.92 && y < 0.25 && y > -0.72;
    const elbowProx = isLongArm ? Math.exp(-Math.pow((y + 0.22) / 0.28, 2)) : 0;
    const elbowCrease = elbowProx * Math.sin(y * 22 + (z > 0 ? 0.5 : 0)) * 0.007;

    const invR = distFromCenter > 1e-4 ? 1 / distFromCenter : 0;
    const delta = hemFlute + armWrinkle + elbowCrease;
    verts[i][0] += x * invR * delta * 0.65;
    verts[i][2] += z * invR * delta * 0.85;
  }
}

export type UnifiedGarmentResult = {
  geometry: THREE.BufferGeometry;
  frontSpineCurve: THREE.CatmullRomCurve3;
  sampleFrontPoint: (targetX: number, targetY: number) => THREE.Vector3;
  leftBicepOuterPoint: THREE.Vector3;
};

/** Builds ONE unified Catmull-Clark subdivided multi-material garment shell + exact surface queries. */
export function buildUnifiedGarmentGeometry(cut: GarmentCut): UnifiedGarmentResult {
  const N = 16;
  const verts: [number, number, number][] = [];
  const pushV = (p: [number, number, number]) => {
    verts.push(p);
    return verts.length - 1;
  };

  // Vertical rows (0 = inner hem lip -> 1..2 hem/waistband -> 3 waist -> 4..6 chest/armhole -> 7 neckline -> 8..10 collar rim & lining)
  type RowDef = {
    yFn: (phi: number) => number;
    rx: number;
    rzF: number;
    rzB: number;
    lift: number;
    spine: number;
  };

  const yBandTop = cut.hasRibbedHem ? cut.yHem + 0.145 : cut.yHem + 0.055;
  const rowsDef: RowDef[] = [
    // 0: Inner hidden bottom shadow tunnel (retreats slightly up inside garment)
    { yFn: () => cut.yHem + 0.08, rx: cut.hemW * (cut.hasRibbedHem ? 0.92 : 0.97), rzF: cut.waistDepth * 0.88, rzB: cut.waistDepth * 0.88, lift: 0, spine: 0 },
    // 1: Bottom hem folded rim (elastic tucked slightly inward if ribbed)
    { yFn: () => cut.yHem, rx: cut.hemW * (cut.hasRibbedHem ? 0.93 : 0.99), rzF: cut.waistDepth * 0.94, rzB: cut.waistDepth * 0.94, lift: 0, spine: 0 },
    // 2: Support loop / top of ribbed waistband
    { yFn: () => yBandTop, rx: cut.hasRibbedHem ? cut.waistW * 1.01 : cut.hemW, rzF: cut.waistDepth * (cut.hasRibbedHem ? 1.03 : 0.98), rzB: cut.waistDepth * 0.98, lift: 0.008, spine: 0.008 },
    // 3: Mid-abdomen / waist contour
    { yFn: () => -0.34, rx: cut.waistW, rzF: cut.waistDepth * 1.04, rzB: cut.depthBack * 0.96, lift: 0.014, spine: 0.018 },
    // 4: Underarm pit floor (Armhole bottom)
    { yFn: () => cut.yUnderarm, rx: cut.chestW, rzF: cut.depthFront, rzB: cut.depthBack, lift: 0.028, spine: 0.022 },
    // 5: Mid-chest / Armhole wall center
    { yFn: () => 0.56, rx: cut.chestW * 0.97, rzF: cut.depthFront * 0.96, rzB: cut.depthBack * 0.96, lift: 0.022, spine: 0.018 },
    // 6: Outer shoulder top ridge (Armhole apex)
    { yFn: (phi) => cut.yShoulder - cut.shoulderDrop * Math.abs(Math.cos(phi)) - Math.max(0, Math.sin(phi)) * (cut.frontScoop * 0.45), rx: cut.shoulderW, rzF: cut.depthFront * 0.86, rzB: cut.depthBack * 0.86, lift: 0.01, spine: 0.01 },
    // 7: Support loop right at neckline seam
    { yFn: (phi) => neckTopY(phi, cut) - 0.018, rx: cut.collarRadiusX * 1.06, rzF: cut.collarRadiusZ * 1.08, rzB: cut.collarRadiusZ * 1.08, lift: 0, spine: 0 },
    // 8: Exact neck collar base
    { yFn: (phi) => neckTopY(phi, cut), rx: cut.collarRadiusX, rzF: cut.collarRadiusZ, rzB: cut.collarRadiusZ, lift: 0, spine: 0 },
    // 9: Collar outer top edge (tucks cleanly inward slightly)
    { yFn: (phi) => neckTopY(phi, cut) + cut.collarBandH, rx: cut.collarRadiusX * 0.94, rzF: cut.collarRadiusZ * 0.93, rzB: cut.collarRadiusZ * 0.93, lift: 0, spine: 0 },
    // 10: Collar inner turned lip -> neck shadow lining
    { yFn: (phi) => neckTopY(phi, cut) - 0.14, rx: cut.collarRadiusX * 0.90, rzF: cut.collarRadiusZ * 0.89, rzB: cut.collarRadiusZ * 0.89, lift: 0, spine: 0 },
  ];

  const rowGrid: number[][] = rowsDef.map((rd) => {
    const ring: number[] = [];
    for (let iu = 0; iu < N; iu++) {
      const phi = (iu / N) * Math.PI * 2;
      ring.push(pushV(evalRingPoint(phi, rd.rx, rd.rzF, rd.rzB, rd.yFn(phi), rd.lift, rd.spine)));
    }
    return ring;
  });

  const quads: SubdQuad[] = [];

  // Emit Torso Quads skipping the 2x2 Left & Right Armhole cutouts (rows 4..6 at sides iu=15..1 and iu=7..9)
  const isLeftArmholeFace = (r: number, iu: number) => (r === 4 || r === 5) && (iu === 15 || iu === 0);
  const isRightArmholeFace = (r: number, iu: number) => (r === 4 || r === 5) && (iu === 7 || iu === 8);

  for (let r = 0; r < rowsDef.length - 1; r++) {
    let g: 0 | 1 | 2 | 3 = 0;
    if (r === 0 || r === 9) g = 3; // Inner shadow lining (hem tunnel & collar interior)
    else if ((r === 1 && cut.hasRibbedHem) || r === 8) g = 2; // 1x1 Ribbed trim (waistband & collar rim)

    for (let iu = 0; iu < N; iu++) {
      if (isLeftArmholeFace(r, iu) || isRightArmholeFace(r, iu)) continue;
      const nextU = (iu + 1) % N;
      quads.push({
        v: [rowGrid[r][iu], rowGrid[r][nextU], rowGrid[r + 1][nextU], rowGrid[r + 1][iu]],
        g,
      });
    }
  }

  // Extrude Left (-X) and Right (+X) Sleeves continuously from the exact 8-edge Armhole Loops!
  const extrudeSleeve = (sideSign: -1 | 1) => {
    const loopIndices =
      sideSign === -1
        ? [
            rowGrid[4][0], // 0: underarm pit
            rowGrid[4][1], // 1: front lower pit
            rowGrid[5][1], // 2: front mid armscye
            rowGrid[6][1], // 3: front shoulder corner
            rowGrid[6][0], // 4: shoulder apex
            rowGrid[6][15], // 5: back shoulder corner
            rowGrid[5][15], // 6: back mid armscye
            rowGrid[4][15], // 7: back lower pit
          ]
        : [
            rowGrid[4][8],
            rowGrid[4][9],
            rowGrid[5][9],
            rowGrid[6][9],
            rowGrid[6][8],
            rowGrid[6][7],
            rowGrid[5][7],
            rowGrid[4][7],
          ];

    // Armhole geometric center & local sleeve axis curve
    const cAx =
      loopIndices.reduce((s, vi) => s + verts[vi][0], 0) / 8;
    const cAy =
      loopIndices.reduce((s, vi) => s + verts[vi][1], 0) / 8;
    const cAz =
      loopIndices.reduce((s, vi) => s + verts[vi][2], 0) / 8;

    const armDirX = Math.cos(cut.sleeveDropAngle);
    const armDirY = -Math.sin(cut.sleeveDropAngle);

    type SegDef = {
      dist: number;
      radScale: number;
      elbowBendY: number;
      forwardZ: number;
      g: 0 | 1 | 2 | 3;
      roundness: number;
    };

    const segs: SegDef[] = [];
    if (cut.sleeveLength === "short") {
      segs.push(
        { dist: 0.12, radScale: 0.95, elbowBendY: -0.015, forwardZ: 0.005, g: 1, roundness: 0.35 },
        { dist: 0.25, radScale: 0.91, elbowBendY: -0.035, forwardZ: 0.015, g: 1, roundness: 0.65 },
        { dist: cut.sleeveReach, radScale: 0.89, elbowBendY: -0.05, forwardZ: 0.025, g: 1, roundness: 0.75 },
        { dist: cut.sleeveReach + 0.006, radScale: 0.86, elbowBendY: -0.055, forwardZ: 0.025, g: 1, roundness: 0.75 },
        { dist: cut.sleeveReach - 0.14, radScale: 0.84, elbowBendY: -0.025, forwardZ: 0.015, g: 3, roundness: 0.7 },
      );
    } else if (cut.sleeveLength === "drop-elbow") {
      segs.push(
        { dist: 0.14, radScale: 0.98, elbowBendY: -0.02, forwardZ: 0.008, g: 1, roundness: 0.4 },
        { dist: 0.33, radScale: 0.95, elbowBendY: -0.05, forwardZ: 0.02, g: 1, roundness: 0.7 },
        { dist: cut.sleeveReach, radScale: 0.92, elbowBendY: -0.085, forwardZ: 0.035, g: 1, roundness: 0.8 },
        { dist: cut.sleeveReach + 0.006, radScale: 0.88, elbowBendY: -0.09, forwardZ: 0.035, g: 1, roundness: 0.8 },
        { dist: cut.sleeveReach - 0.16, radScale: 0.85, elbowBendY: -0.05, forwardZ: 0.02, g: 3, roundness: 0.75 },
      );
    } else {
      // Relaxed natural-width full sleeves with balanced bicep-to-wrist taper & ribbed cuff
      const puff = cut.sleeveLength === "puffed-long" ? 1.07 : 1.0;
      segs.push(
        { dist: 0.15, radScale: 0.94 * puff, elbowBendY: -0.02, forwardZ: 0.005, g: 1, roundness: 0.45 },
        { dist: 0.40, radScale: 0.84 * puff, elbowBendY: -0.085, forwardZ: 0.012, g: 1, roundness: 0.78 },
        { dist: 0.68, radScale: 0.74 * puff, elbowBendY: -0.18, forwardZ: 0.04, g: 1, roundness: 0.88 },
        { dist: 0.93, radScale: 0.63, elbowBendY: -0.27, forwardZ: 0.08, g: 1, roundness: 0.95 },
        // Wrist ribbed cuff start + folded matching rim + deep inner wrist tunnel
        { dist: cut.sleeveReach, radScale: 0.50, elbowBendY: -0.33, forwardZ: 0.105, g: 2, roundness: 0.98 },
        { dist: cut.sleeveReach + 0.008, radScale: 0.46, elbowBendY: -0.335, forwardZ: 0.105, g: 2, roundness: 0.98 },
        { dist: cut.sleeveReach - 0.15, radScale: 0.44, elbowBendY: -0.28, forwardZ: 0.085, g: 3, roundness: 0.95 },
      );
    }

    let prevRing = loopIndices;
    for (const seg of segs) {
      const nextRing: number[] = [];
      const targetCenterX = cAx + sideSign * armDirX * seg.dist;
      const targetCenterY = cAy + armDirY * seg.dist + seg.elbowBendY;
      const targetCenterZ = cAz + seg.forwardZ;

      for (let k = 0; k < 8; k++) {
        const ref = verts[loopIndices[k]];
        const dx = ref[0] - cAx;
        const dy = ref[1] - cAy;
        const dz = ref[2] - cAz;

        // Taper & blend elliptical cross-section smoothly into fuller natural sleeve volume
        const angle = (k / 8) * Math.PI * 2;
        const idealR = 0.215 * cut.sleeveScale;
        const perpX = Math.sin(cut.sleeveDropAngle) * (-Math.cos(angle));
        const perpY = Math.cos(cut.sleeveDropAngle) * (-Math.cos(angle));
        const perpZ = (sideSign === -1 ? 1 : -1) * Math.sin(angle);

        const rawPx = dx * seg.radScale;
        const rawPy = dy * seg.radScale;
        const rawPz = dz * seg.radScale;

        const rndPx = sideSign * perpX * idealR * seg.radScale;
        const rndPy = perpY * idealR * seg.radScale;
        const rndPz = perpZ * idealR * seg.radScale;

        const mx = rawPx * (1 - seg.roundness) + rndPx * seg.roundness;
        const my = rawPy * (1 - seg.roundness) + rndPy * seg.roundness;
        const mz = rawPz * (1 - seg.roundness) + rndPz * seg.roundness;

        nextRing.push(pushV([targetCenterX + mx, targetCenterY + my, targetCenterZ + mz]));
      }

      for (let k = 0; k < 8; k++) {
        const kn = (k + 1) % 8;
        quads.push({
          v: [prevRing[k], prevRing[kn], nextRing[kn], nextRing[k]],
          g: seg.g,
        });
      }
      prevRing = nextRing;
    }
  };

  extrudeSleeve(-1);
  extrudeSleeve(1);

  // Run 2 levels of smooth Catmull-Clark Subdivision -> single silky-smooth unified garment!
  const sub = subdivideCatmullClark(verts, quads, 2);
  applyOrganicClothFolds(sub.verts, cut);

  // Compute SMOOTH averaged normals per shared subdivided vertex BEFORE emitting quad groups
  const accumNormals: [number, number, number][] = Array.from({ length: sub.verts.length }, () => [0, 0, 0]);
  const vA = new THREE.Vector3();
  const vB = new THREE.Vector3();
  const vC = new THREE.Vector3();
  const e1 = new THREE.Vector3();
  const e2 = new THREE.Vector3();
  const fn = new THREE.Vector3();

  for (const q of sub.quads) {
    const p0 = sub.verts[q.v[0]];
    const p1 = sub.verts[q.v[1]];
    const p2 = sub.verts[q.v[2]];
    const p3 = sub.verts[q.v[3]];

    vA.set(p0[0], p0[1], p0[2]);
    vB.set(p1[0], p1[1], p1[2]);
    vC.set(p2[0], p2[1], p2[2]);
    e1.subVectors(vB, vA);
    e2.subVectors(vC, vA);
    fn.crossVectors(e1, e2);
    for (const vi of q.v) {
      accumNormals[vi][0] += fn.x;
      accumNormals[vi][1] += fn.y;
      accumNormals[vi][2] += fn.z;
    }

    vB.set(p2[0], p2[1], p2[2]);
    vC.set(p3[0], p3[1], p3[2]);
    e1.subVectors(vB, vA);
    e2.subVectors(vC, vA);
    fn.crossVectors(e1, e2);
    for (const vi of q.v) {
      accumNormals[vi][0] += fn.x;
      accumNormals[vi][1] += fn.y;
      accumNormals[vi][2] += fn.z;
    }
  }

  for (let i = 0; i < accumNormals.length; i++) {
    const [nx, ny, nz] = accumNormals[i];
    const len = Math.hypot(nx, ny, nz) || 1;
    accumNormals[i] = [nx / len, ny / len, nz / len];
  }

  // Extract true front-center subdivided spine & surface sampler for flush zipper / snaps / pockets
  const exteriorFrontPts = sub.verts
    .filter((p, vi) => p[2] > 0.08 && Math.abs(p[0]) < 0.045 && accumNormals[vi][2] > 0.35 && p[1] <= cut.collarHeight - cut.frontScoop + 0.03)
    .sort((a, b) => a[1] - b[1]);

  const sampledSpine: THREE.Vector3[] = [];
  const spineBins = 24;
  for (let b = 0; b <= spineBins; b++) {
    const binMin = cut.yHem + (b / (spineBins + 1)) * (cut.collarHeight - cut.frontScoop - cut.yHem);
    const binMax = cut.yHem + ((b + 1) / (spineBins + 1)) * (cut.collarHeight - cut.frontScoop - cut.yHem);
    const candidates = exteriorFrontPts.filter((p) => p[1] >= binMin && p[1] <= binMax);
    if (candidates.length > 0) {
      const avgY = candidates.reduce((s, p) => s + p[1], 0) / candidates.length;
      const maxZ = Math.max(...candidates.map((p) => p[2]));
      sampledSpine.push(new THREE.Vector3(0, avgY, maxZ));
    }
  }
  const frontSpineCurve =
    sampledSpine.length >= 4
      ? new THREE.CatmullRomCurve3(sampledSpine)
      : new THREE.CatmullRomCurve3([evalFrontSpinePoint(0.02, cut), evalFrontSpinePoint(0.5, cut), evalFrontSpinePoint(0.98, cut)]);

  const frontSurfaceVerts = sub.verts.filter((p, vi) => p[2] > 0.05 && accumNormals[vi][2] > 0.25 && Math.abs(p[0]) < cut.chestW);
  const sampleFrontPoint = (targetX: number, targetY: number) => {
    // Inverse-distance weighted smooth Z lookup avoiding discrete grid stairstepping
    let wSum = 0;
    let zSum = 0;
    for (const p of frontSurfaceVerts) {
      const d2 = (p[0] - targetX) ** 2 + (p[1] - targetY) ** 2;
      if (d2 < 0.0001) return new THREE.Vector3(targetX, targetY, p[2]);
      if (d2 < 0.04) {
        const w = 1 / (d2 + 0.0015);
        wSum += w;
        zSum += w * p[2];
      }
    }
    const zSmooth = wSum > 0 ? zSum / wSum : cut.depthFront;
    return new THREE.Vector3(targetX, targetY, zSmooth);
  };

  // Find actual subdivided wearer left-bicep outer surface (+X) for MA-1 Bomber sleeve pocket
  let leftBicepOuterPoint = new THREE.Vector3(cut.shoulderW + 0.16, 0.28, 0.02);
  let maxArmX = -Infinity;
  for (const p of sub.verts) {
    if (p[0] > cut.chestW && p[1] > 0.10 && p[1] < 0.45 && Math.abs(p[2]) < 0.08) {
      if (p[0] > maxArmX) {
        maxArmX = p[0];
        leftBicepOuterPoint = new THREE.Vector3(p[0], p[1], p[2]);
      }
    }
  }

  // Convert subdivided quads into Three.js multi-material BufferGeometry with UV seam unwrapping & smooth normals
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const groupsBuckets: number[][][] = [[], [], [], []];

  // Uncompressed orthographic X-projected chest/back UV mapping so DTG prints render BIG & zero-pinched
  const vRangeY = cut.collarHeight - cut.yHem;
  const halfSpan = Math.max(cut.chestW, cut.hemW) * 1.03;
  const calcTorsoU = (px: number, pz: number) => {
    const nx = Math.max(-1, Math.min(1, px / halfSpan));
    return pz >= 0 ? (nx + 1) * 0.25 : 1.0 - (nx + 1) * 0.25;
  };

  for (const q of sub.quads) {
    const idxStart = positions.length / 3;
    const rawPts = q.v.map((vi) => sub.verts[vi]);
    const rawNorms = q.v.map((vi) => accumNormals[vi]);

    if (q.g === 0) {
      const us = rawPts.map((p) => calcTorsoU(p[0], p[2]));
      const uMin = Math.min(...us);
      const uMax = Math.max(...us);
      const spansSeam = uMax - uMin > 0.5;

      for (let i = 0; i < 4; i++) {
        const p = rawPts[i];
        const n = rawNorms[i];
        positions.push(p[0], p[1], p[2]);
        normals.push(n[0], n[1], n[2]);
        const uVal = spansSeam && us[i] < 0.5 ? us[i] + 1.0 : us[i];
        const vVal = Math.max(0.01, Math.min(0.99, (p[1] - cut.yHem) / vRangeY));
        uvs.push(uVal, vVal);
      }
    } else if (q.g === 2) {
      for (let i = 0; i < 4; i++) {
        const p = rawPts[i];
        const n = rawNorms[i];
        positions.push(p[0], p[1], p[2]);
        normals.push(n[0], n[1], n[2]);
        const ang = Math.atan2(p[2], p[0]) / (Math.PI * 2) + 0.5;
        uvs.push(ang * 3.5, p[1] * 2.5);
      }
    } else {
      for (let i = 0; i < 4; i++) {
        const p = rawPts[i];
        const n = rawNorms[i];
        positions.push(p[0], p[1], p[2]);
        normals.push(n[0], n[1], n[2]);
        uvs.push(p[0] * 0.9 + p[2] * 0.5, p[1] * 0.9);
      }
    }

    groupsBuckets[q.g].push([idxStart, idxStart + 1, idxStart + 2], [idxStart, idxStart + 2, idxStart + 3]);
  }

  const finalIndices: number[] = [];
  const geo = new THREE.BufferGeometry();
  for (let gi = 0; gi < 4; gi++) {
    const start = finalIndices.length;
    for (const tri of groupsBuckets[gi]) {
      finalIndices.push(tri[0], tri[1], tri[2]);
    }
    const count = finalIndices.length - start;
    if (count > 0) geo.addGroup(start, count, gi);
  }

  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(finalIndices);

  return { geometry: geo, frontSpineCurve, sampleFrontPoint, leftBicepOuterPoint };
}

/** Builds ultra-realistic relaxed 2-panel draped Hoodie Hood wrapping snugly at collar without throat holes. */
export function createSculptedHoodGeometry(cut: GarmentCut): THREE.BufferGeometry {
  const uSegs = 60;
  const vSegs = 26;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let iv = 0; iv <= vSegs; iv++) {
    const t = iv / vSegs;
    for (let iu = 0; iu <= uSegs; iu++) {
      const u = iu / uSegs;
      // Overlap front left & right edges neatly across center front throat (`0.42*PI .. 2.58*PI`)
      const phi = Math.PI * 0.42 + u * (Math.PI * 2.16);
      const wrapOverlap = u < 0.12 ? 0.014 * (1 - u / 0.12) : u > 0.88 ? -0.012 * ((u - 0.88) / 0.12) : 0;

      const sinP = Math.sin(phi);
      const cosP = Math.cos(phi);
      const backWeight = Math.max(0, -sinP);
      const sideWeight = Math.abs(cosP);
      const neckY = neckTopY(phi, cut) - 0.015;

      const baseX = -cut.collarRadiusX * Math.sign(cosP) * Math.pow(Math.abs(cosP), 0.78);
      const baseZ = cut.collarRadiusZ * Math.sign(sinP) * Math.pow(Math.abs(sinP), 0.84);

      const arch = Math.sin(t * Math.PI);
      const rollRim = t > 0.78 ? Math.sin(((t - 0.78) / 0.22) * Math.PI) * 0.02 : 0;
      const drapeWave = Math.sin(phi * 3.5 + t * 4) * 0.012 * t * backWeight;

      // Keep front throat tucked comfortably low without tall sharp side horn ears
      const sideArchLift = arch * (0.095 - 0.025 * backWeight) * (0.35 + 0.65 * Math.max(backWeight, Math.min(1, sideWeight)));
      const expand = 1 + arch * (0.10 + 0.16 * sideWeight + 0.14 * backWeight) + rollRim;
      const x = baseX * expand;
      const y =
        neckY +
        sideArchLift -
        Math.pow(t, 1.4) * (0.35 * backWeight + 0.04 * sideWeight);
      const z =
        baseZ * expand +
        wrapOverlap -
        Math.pow(t, 0.88) * (0.04 + 0.36 * backWeight + 0.08 * sideWeight) +
        drapeWave;

      positions.push(x, y, z);
      uvs.push(u * 2, t);
    }
  }

  const stride = uSegs + 1;
  for (let iv = 0; iv < vSegs; iv++) {
    for (let iu = 0; iu < uSegs; iu++) {
      const a = iv * stride + iu;
      const b = a + 1;
      const c = (iv + 1) * stride + iu;
      const d = c + 1;
      indices.push(a, b, d);
      indices.push(a, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** Builds crisp two-piece Folded Coach Collar lapels wrapping continuously out of neckline. */
export function createFoldedCoachCollar(cut: GarmentCut): THREE.BufferGeometry {
  const uSegs = 68;
  const vSegs = 14;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let iv = 0; iv <= vSegs; iv++) {
    const t = iv / vSegs;
    for (let iu = 0; iu <= uSegs; iu++) {
      const u = iu / uSegs;
      const phi = Math.PI * 0.54 + u * (Math.PI * 1.92);
      const sinP = Math.sin(phi);
      const cosP = Math.cos(phi);
      const neckY = neckTopY(phi, cut) - 0.01;
      const baseX = -cut.collarRadiusX * Math.sign(cosP) * Math.pow(Math.abs(cosP), 0.78);
      const baseZ = cut.collarRadiusZ * Math.sign(sinP) * Math.pow(Math.abs(sinP), 0.84);

      const frontProx = Math.max(0, sinP);
      const rise = t < 0.32 ? (t / 0.32) * 0.095 : 0.095 - ((t - 0.32) / 0.68) * (0.145 + frontProx * 0.085);
      const flare = t < 0.32 ? 1.01 : 1.01 + ((t - 0.32) / 0.68) * (0.24 + frontProx * 0.12);

      const x = baseX * flare;
      const z = baseZ * flare + (t > 0.32 ? (t - 0.32) * 0.06 * frontProx : 0);
      const y = neckY + rise;

      positions.push(x, y, z);
      uvs.push(u, t);
    }
  }

  const stride = uSegs + 1;
  for (let iv = 0; iv < vSegs; iv++) {
    for (let iu = 0; iu < uSegs; iu++) {
      const a = iv * stride + iu;
      const b = a + 1;
      const c = (iv + 1) * stride + iu;
      const d = c + 1;
      indices.push(a, b, d);
      indices.push(a, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** Builds draped cotton drawstring cords flush from throat eyelets over chest surface. */
export function createDrawstringsGroup(
  cut: GarmentCut,
  cordMat: THREE.Material,
  metalMat: THREE.Material,
  sampleFrontPoint: (x: number, y: number) => THREE.Vector3,
): THREE.Group {
  const group = new THREE.Group();
  const neckY = neckTopY(Math.PI / 2, cut);
  for (const sign of [-1, 1] as const) {
    const startP = sampleFrontPoint(sign * 0.065, neckY - 0.01);
    const midP = sampleFrontPoint(sign * 0.078, neckY - 0.18);
    const tipP = sampleFrontPoint(sign * 0.068, neckY - 0.38);

    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(startP.x, neckY - 0.005, startP.z + 0.018),
      new THREE.Vector3(midP.x, midP.y, midP.z + 0.014),
      new THREE.Vector3(tipP.x, tipP.y, tipP.z + 0.011),
    ]);
    const cord = new THREE.Mesh(new THREE.TubeGeometry(curve, 20, 0.0085, 8, false), cordMat);
    cord.castShadow = true;
    group.add(cord);

    const aglet = new THREE.Mesh(new THREE.CylinderGeometry(0.010, 0.0095, 0.032, 10), metalMat);
    aglet.position.set(tipP.x, tipP.y - 0.014, tipP.z + 0.011);
    group.add(aglet);

    const eyelet = new THREE.Mesh(new THREE.TorusGeometry(0.011, 0.0035, 8, 16), metalMat);
    eyelet.position.set(startP.x, neckY - 0.01, startP.z + 0.014);
    group.add(eyelet);
  }
  return group;
}

/** Builds Stitched Kangaroo Pouch Pocket on true subdivided chest surface with subtle tonal shadow welts. */
export function createKangarooPocketGroup(
  cut: GarmentCut,
  pocketMat: THREE.Material,
  tonalWeltShadowMat: THREE.Material,
  sampleFrontPoint: (x: number, y: number) => THREE.Vector3,
): THREE.Group {
  const group = new THREE.Group();
  const nx = 24;
  const ny = 16;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const yLow = cut.yHem + 0.15;
  const yHigh = yLow + 0.44;
  const halfWBase = cut.waistW * 0.56;

  for (let iy = 0; iy <= ny; iy++) {
    const fy = iy / ny;
    const yVal = yLow + fy * (yHigh - yLow);
    const halfW = halfWBase * (1 - fy * 0.34);

    for (let ix = 0; ix <= nx; ix++) {
      const fx = ix / nx;
      const xTarget = (fx - 0.5) * 2 * halfW;
      const p = sampleFrontPoint(xTarget, yVal);
      const puff = 0.005 + Math.sin(fx * Math.PI) * Math.sin(fy * Math.PI) * 0.022;
      positions.push(p.x, p.y, p.z + puff);
      uvs.push(fx, fy);
    }
  }

  const stride = nx + 1;
  for (let iy = 0; iy < ny; iy++) {
    for (let ix = 0; ix < nx; ix++) {
      const a = iy * stride + ix;
      const b = a + 1;
      const c = (iy + 1) * stride + ix;
      const d = c + 1;
      indices.push(a, b, d);
      indices.push(a, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const pouch = new THREE.Mesh(geo, pocketMat);
  pouch.castShadow = true;
  pouch.receiveShadow = true;
  group.add(pouch);

  for (const sign of [-1, 1] as const) {
    const pBot = sampleFrontPoint(sign * halfWBase * 0.98, yLow + 0.02);
    const pTop = sampleFrontPoint(sign * halfWBase * 0.65, yHigh - 0.01);
    const slotCurve = new THREE.LineCurve3(
      new THREE.Vector3(pBot.x, pBot.y, pBot.z + 0.007),
      new THREE.Vector3(pTop.x, pTop.y, pTop.z + 0.007),
    );
    const weltEdge = new THREE.Mesh(new THREE.TubeGeometry(slotCurve, 8, 0.0045, 6, false), tonalWeltShadowMat);
    group.add(weltEdge);
  }

  return group;
}

/** Builds tailored slanted welt pockets flush on lower front surface using subtle tonal shadows (zero harsh stripes). */
export function createSplitPocketsGroup(
  cut: GarmentCut,
  fabricMat: THREE.Material,
  tonalWeltShadowMat: THREE.Material,
  sampleFrontPoint: (x: number, y: number) => THREE.Vector3,
): THREE.Group {
  const group = new THREE.Group();
  const yLow = cut.yHem + 0.22;
  const yHigh = yLow + 0.26;
  for (const sign of [-1, 1] as const) {
    const pLow = sampleFrontPoint(sign * (cut.waistW * 0.36), yLow);
    const pHigh = sampleFrontPoint(sign * (cut.waistW * 0.60), yHigh);
    const curve = new THREE.LineCurve3(
      new THREE.Vector3(pLow.x, pLow.y, pLow.z + 0.009),
      new THREE.Vector3(pHigh.x, pHigh.y, pHigh.z + 0.009),
    );
    const welt = new THREE.Mesh(new THREE.TubeGeometry(curve, 10, 0.014, 8, false), fabricMat);
    welt.scale.set(1, 1, 0.62);
    welt.castShadow = true;
    group.add(welt);

    const slit = new THREE.Mesh(new THREE.TubeGeometry(curve, 10, 0.0038, 6, false), tonalWeltShadowMat);
    slit.position.y -= 0.005;
    slit.position.z -= 0.002;
    group.add(slit);
  }
  return group;
}

/** Builds surface-locked Metallic YKK Zipper (`InstancedMesh` repeating teeth + tape + slider) OR Coach Snap Placket. */
export function createFrontHardwareGroup(
  frontSpineCurve: THREE.CatmullRomCurve3,
  mode: "zipper" | "snaps",
  metalMat: THREE.Material,
  placketMat: THREE.Material,
  tapeMat: THREE.Material,
): THREE.Group {
  const group = new THREE.Group();
  const curve = frontSpineCurve;

  if (mode === "zipper") {
    const tape = new THREE.Mesh(new THREE.TubeGeometry(curve, 44, 0.016, 6, false), tapeMat);
    tape.scale.set(1.25, 1, 0.28);
    tape.position.z += 0.006;
    group.add(tape);

    const teethCount = 104;
    const toothGeo = new THREE.BoxGeometry(0.011, 0.008, 0.012);
    const teethMesh = new THREE.InstancedMesh(toothGeo, metalMat, teethCount);
    const dummy = new THREE.Object3D();

    for (let i = 0; i < teethCount; i++) {
      const s = 0.015 + (i / teethCount) * 0.965;
      const pt = curve.getPointAt(s);
      const tang = curve.getTangentAt(s);
      dummy.position.set(pt.x + (i % 2 === 0 ? -0.0042 : 0.0042), pt.y, pt.z + 0.011);
      dummy.rotation.set(-Math.atan2(tang.z, tang.y), 0, 0);
      dummy.updateMatrix();
      teethMesh.setMatrixAt(i, dummy.matrix);
    }
    teethMesh.instanceMatrix.needsUpdate = true;
    teethMesh.castShadow = true;
    group.add(teethMesh);

    const topPos = curve.getPointAt(0.95);
    const slider = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.04, 0.02), metalMat);
    slider.position.set(topPos.x, topPos.y, topPos.z + 0.017);
    slider.castShadow = true;
    group.add(slider);

    const pull = new THREE.Mesh(new THREE.BoxGeometry(0.017, 0.052, 0.006), metalMat);
    pull.position.set(topPos.x, topPos.y - 0.036, topPos.z + 0.027);
    pull.rotation.x = -0.22;
    group.add(pull);
  } else {
    const flap = new THREE.Mesh(new THREE.TubeGeometry(curve, 36, 0.028, 6, false), placketMat);
    flap.scale.set(1.2, 1, 0.22);
    flap.position.z += 0.005;
    flap.castShadow = true;
    group.add(flap);

    for (const frac of [0.10, 0.26, 0.42, 0.58, 0.74, 0.90]) {
      const pt = curve.getPointAt(frac);
      const outerRing = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.02, 0.009, 18), metalMat);
      outerRing.rotation.x = Math.PI / 2;
      outerRing.position.set(pt.x, pt.y, pt.z + 0.012);
      outerRing.castShadow = true;
      group.add(outerRing);
    }
  }

  return group;
}

/** Builds MA-1 Utility Zip Pocket with clearly visible woven red flight tag anchored right onto subdivided left bicep. */
export function createBomberSleevePocket(
  cut: GarmentCut,
  leftBicepOuterPoint: THREE.Vector3,
  pocketMat: THREE.Material,
  metalMat: THREE.Material,
  accentTagMat: THREE.Material,
): THREE.Group {
  const group = new THREE.Group();
  const tilt = Math.PI / 2 - cut.sleeveDropAngle;
  const cx = leftBicepOuterPoint.x - 0.004;
  const cy = leftBicepOuterPoint.y;
  const cz = leftBicepOuterPoint.z + 0.012;

  const pouch = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.21, 0.12), pocketMat);
  pouch.position.set(cx, cy, cz);
  pouch.rotation.z = tilt;
  pouch.castShadow = true;
  group.add(pouch);

  const zipRail = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.165, 0.018), metalMat);
  zipRail.position.set(cx + 0.016, cy, cz + 0.028);
  zipRail.rotation.z = tilt;
  group.add(zipRail);

  const pullTag = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.105, 0.032), accentTagMat);
  pullTag.position.set(cx + 0.034, cy - 0.04, cz + 0.032);
  pullTag.rotation.z = tilt - 0.12;
  pullTag.castShadow = true;
  group.add(pullTag);

  return group;
}
