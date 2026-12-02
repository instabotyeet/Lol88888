import * as THREE from 'three';

function mergeGeometries(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const nonIndexed = geos.map((g) => (g.index ? g.toNonIndexed() : g));
  let totalVerts = 0;
  for (const g of nonIndexed) {
    const pos = g.getAttribute('position');
    if (pos) totalVerts += pos.count;
  }

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  let offset = 0;

  for (let gi = 0; gi < nonIndexed.length; gi++) {
    const g = nonIndexed[gi];
    if (!g.getAttribute('normal')) {
      g.computeVertexNormals();
    }
    const pos = g.getAttribute('position') as THREE.BufferAttribute;
    const norm = g.getAttribute('normal') as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const dst = (offset + i) * 3;
      positions[dst] = pos.getX(i);
      positions[dst + 1] = pos.getY(i);
      positions[dst + 2] = pos.getZ(i);
      if (norm) {
        normals[dst] = norm.getX(i);
        normals[dst + 1] = norm.getY(i);
        normals[dst + 2] = norm.getZ(i);
      }
    }
    offset += pos.count;
    if (g !== geos[gi]) {
      g.dispose();
    }
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  return merged;
}

function buildCurvedTube(
  points: THREE.Vector3[],
  radiusStart: number,
  radiusEnd: number,
  radialSegs = 8
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points);
  const segs = Math.max(8, points.length * 4);
  const frames = curve.computeFrenetFrames(segs, false);
  const pos: number[] = [];
  const norm: number[] = [];

  for (let i = 0; i < segs; i++) {
    const t0 = i / segs;
    const t1 = (i + 1) / segs;
    const c0 = curve.getPointAt(t0);
    const c1 = curve.getPointAt(t1);
    const r0 = THREE.MathUtils.lerp(radiusStart, radiusEnd, t0);
    const r1 = THREE.MathUtils.lerp(radiusStart, radiusEnd, t1);
    const n0 = frames.normals[i];
    const b0 = frames.binormals[i];
    const n1 = frames.normals[i + 1];
    const b1 = frames.binormals[i + 1];

    for (let s = 0; s < radialSegs; s++) {
      const a0 = (s / radialSegs) * Math.PI * 2;
      const a1 = ((s + 1) / radialSegs) * Math.PI * 2;
      const cos0 = Math.cos(a0);
      const sin0 = Math.sin(a0);
      const cos1 = Math.cos(a1);
      const sin1 = Math.sin(a1);

      const d00x = n0.x * cos0 + b0.x * sin0;
      const d00y = n0.y * cos0 + b0.y * sin0;
      const d00z = n0.z * cos0 + b0.z * sin0;

      const d01x = n0.x * cos1 + b0.x * sin1;
      const d01y = n0.y * cos1 + b0.y * sin1;
      const d01z = n0.z * cos1 + b0.z * sin1;

      const d10x = n1.x * cos0 + b1.x * sin0;
      const d10y = n1.y * cos0 + b1.y * sin0;
      const d10z = n1.z * cos0 + b1.z * sin0;

      const d11x = n1.x * cos1 + b1.x * sin1;
      const d11y = n1.y * cos1 + b1.y * sin1;
      const d11z = n1.z * cos1 + b1.z * sin1;

      const v00x = c0.x + d00x * r0;
      const v00y = c0.y + d00y * r0;
      const v00z = c0.z + d00z * r0;
      const v01x = c0.x + d01x * r0;
      const v01y = c0.y + d01y * r0;
      const v01z = c0.z + d01z * r0;
      const v10x = c1.x + d10x * r1;
      const v10y = c1.y + d10y * r1;
      const v10z = c1.z + d10z * r1;
      const v11x = c1.x + d11x * r1;
      const v11y = c1.y + d11y * r1;
      const v11z = c1.z + d11z * r1;

      pos.push(
        v00x, v00y, v00z,
        v10x, v10y, v10z,
        v11x, v11y, v11z,
        v00x, v00y, v00z,
        v11x, v11y, v11z,
        v01x, v01y, v01z
      );
      norm.push(
        d00x, d00y, d00z,
        d10x, d10y, d10z,
        d11x, d11y, d11z,
        d00x, d00y, d00z,
        d11x, d11y, d11z,
        d01x, d01y, d01z
      );
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
  return geo;
}

export const ROAD_LAMP_HEAD_Z = 0.56;
export const ROAD_LAMP_BULB_Y = 2.13;

export interface RoadLampGeometries {
  postGeo: THREE.BufferGeometry;
  outlineGeo: THREE.BufferGeometry;
  bulbGeo: THREE.BufferGeometry;
  beamGeo: THREE.BufferGeometry;
}

export function buildRoadLampGeometries(): RoadLampGeometries {
  // Cute kawaii Victorian-idol gooseneck road lamp facing +Z inward toward stage
  const postParts: THREE.BufferGeometry[] = [];
  const outlineParts: THREE.BufferGeometry[] = [];

  // 1. Scalloped Pedestal Base
  const plinth = new THREE.CylinderGeometry(0.145, 0.185, 0.08, 12);
  plinth.translate(0, 0.04, 0);
  postParts.push(plinth);

  const collarBase = new THREE.CylinderGeometry(0.082, 0.125, 0.22, 12);
  collarBase.translate(0, 0.19, 0);
  postParts.push(collarBase);

  const waistRing = new THREE.TorusGeometry(0.082, 0.016, 6, 16);
  waistRing.rotateX(Math.PI / 2);
  waistRing.translate(0, 0.30, 0);
  postParts.push(waistRing);

  // 2. Curved Shepherd's-Hook Gooseneck Pole (pole -> graceful arch -> lantern drop at z=0.56)
  const spinePts = [
    new THREE.Vector3(0, 0.28, 0),
    new THREE.Vector3(0, 1.05, 0),
    new THREE.Vector3(0, 1.92, 0.01),
    new THREE.Vector3(0, 2.34, 0.14),
    new THREE.Vector3(0, 2.49, 0.36),
    new THREE.Vector3(0, 2.41, ROAD_LAMP_HEAD_Z),
    new THREE.Vector3(0, 2.31, ROAD_LAMP_HEAD_Z),
  ];
  const postCurve = buildCurvedTube(spinePts, 0.044, 0.024, 9);
  postParts.push(postCurve);

  // Cute decorative collar bead near neck start
  const neckBead = new THREE.SphereGeometry(0.048, 10, 8);
  neckBead.translate(0, 1.88, 0.008);
  postParts.push(neckBead);

  // 3. Cute Bell / Parasol Lantern Hood & Bow Finial sitting at (0, 2.26, 0.56)
  const hoodRim = new THREE.CylinderGeometry(0.078, 0.195, 0.11, 14);
  hoodRim.translate(0, 2.24, ROAD_LAMP_HEAD_Z);
  postParts.push(hoodRim);

  const hoodCrown = new THREE.SphereGeometry(0.068, 10, 8);
  hoodCrown.scale(1.1, 0.85, 1.1);
  hoodCrown.translate(0, 2.31, ROAD_LAMP_HEAD_Z);
  postParts.push(hoodCrown);

  // Bottom lantern cap frame
  const lanternFoot = new THREE.CylinderGeometry(0.075, 0.036, 0.045, 10);
  lanternFoot.translate(0, 1.99, ROAD_LAMP_HEAD_Z);
  postParts.push(lanternFoot);

  const lanternDropTip = new THREE.SphereGeometry(0.026, 8, 6);
  lanternDropTip.translate(0, 1.96, ROAD_LAMP_HEAD_Z);
  postParts.push(lanternDropTip);

  // 4. Crisp Glowing Neon Silhouette Outlines (base ring, pole side neon lines, heart filigree, lantern rim & bow)
  const baseNeonRing = new THREE.TorusGeometry(0.225, 0.012, 6, 24);
  baseNeonRing.rotateX(Math.PI / 2);
  baseNeonRing.translate(0, 0.015, 0);
  outlineParts.push(baseNeonRing);

  const collarNeonRing = new THREE.TorusGeometry(0.095, 0.010, 5, 18);
  collarNeonRing.rotateX(Math.PI / 2);
  collarNeonRing.translate(0, 0.30, 0);
  outlineParts.push(collarNeonRing);

  const neckNeonRing = new THREE.TorusGeometry(0.056, 0.010, 5, 16);
  neckNeonRing.rotateX(Math.PI / 2);
  neckNeonRing.translate(0, 1.88, 0.008);
  outlineParts.push(neckNeonRing);

  // Twin luminous neon outline strips hugging the left & right edges of the curved gooseneck pole
  for (const sideX of [-0.040, 0.040]) {
    const edgePts = spinePts.map(
      (p, idx) => new THREE.Vector3(sideX * THREE.MathUtils.lerp(1.0, 0.68, idx / (spinePts.length - 1)), p.y, p.z)
    );
    outlineParts.push(buildCurvedTube(edgePts, 0.0085, 0.007, 5));
  }

  // Cute glowing kawaii neon Heart Scroll bracket nestled cleanly under the curved arm (YZ plane)
  const heartPts: THREE.Vector3[] = [];
  const heartSteps = 20;
  for (let i = 0; i <= heartSteps; i++) {
    const t = (i / heartSteps) * Math.PI * 2;
    const hx = 16 * Math.pow(Math.sin(t), 3);
    const hy = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
    heartPts.push(new THREE.Vector3(0, 2.09 + hy * 0.0095, 0.245 + hx * 0.0095));
  }
  outlineParts.push(buildCurvedTube(heartPts, 0.010, 0.010, 6));

  // Crisp glowing Neon Rings framing the scalloped lantern shade + cute bow loops on top!
  const hoodNeonRim = new THREE.TorusGeometry(0.198, 0.0115, 6, 22);
  hoodNeonRim.rotateX(Math.PI / 2);
  hoodNeonRim.translate(0, 2.19, ROAD_LAMP_HEAD_Z);
  outlineParts.push(hoodNeonRim);

  const lanternMidNeon = new THREE.TorusGeometry(0.132, 0.0085, 5, 18);
  lanternMidNeon.rotateX(Math.PI / 2);
  lanternMidNeon.translate(0, 2.10, ROAD_LAMP_HEAD_Z);
  outlineParts.push(lanternMidNeon);

  const lanternBottomNeon = new THREE.TorusGeometry(0.080, 0.0095, 5, 16);
  lanternBottomNeon.rotateX(Math.PI / 2);
  lanternBottomNeon.translate(0, 2.01, ROAD_LAMP_HEAD_Z);
  outlineParts.push(lanternBottomNeon);

  // Cute Neon Ribbon Bow crowning the top of the lantern hood
  for (const bx of [-1, 1]) {
    const bowLoop = new THREE.TorusGeometry(0.044, 0.0085, 5, 12);
    bowLoop.scale(1.25, 0.78, 0.85);
    bowLoop.rotateZ(bx * -0.45);
    bowLoop.translate(bx * 0.056, 2.385, ROAD_LAMP_HEAD_Z);
    outlineParts.push(bowLoop);
  }

  // 4 Vertical neon ribs around the lantern cage
  for (let r = 0; r < 4; r++) {
    const ra = (r / 4) * Math.PI * 2 + Math.PI / 4;
    const ribPts = [
      new THREE.Vector3(Math.cos(ra) * 0.165, 2.19, ROAD_LAMP_HEAD_Z + Math.sin(ra) * 0.165),
      new THREE.Vector3(Math.cos(ra) * 0.125, 2.10, ROAD_LAMP_HEAD_Z + Math.sin(ra) * 0.125),
      new THREE.Vector3(Math.cos(ra) * 0.075, 2.01, ROAD_LAMP_HEAD_Z + Math.sin(ra) * 0.075),
    ];
    outlineParts.push(buildCurvedTube(ribPts, 0.007, 0.007, 5));
  }

  // 5. Luminous Lantern Core Bulb (tapered faceted prism inside the neon lantern cage)
  const bulbOuter = new THREE.CylinderGeometry(0.145, 0.078, 0.175, 10);
  bulbOuter.translate(0, 2.105, ROAD_LAMP_HEAD_Z);

  // 6. Volumetric Downward Spotlight Cone (from lantern bulb y=2.04 straight down to ground y=0.0)
  // Top radius 0.11 right under lantern, widening cleanly to r=1.18 night pool on the stage floor
  const beamGeo = new THREE.CylinderGeometry(0.11, 1.18, 2.04, 24, 1, true);
  beamGeo.translate(0, 1.02, ROAD_LAMP_HEAD_Z);

  const postGeo = mergeGeometries(postParts);
  const outlineGeo = mergeGeometries(outlineParts);

  postParts.forEach((g) => g.dispose());
  outlineParts.forEach((g) => g.dispose());

  return { postGeo, outlineGeo, bulbGeo: bulbOuter, beamGeo };
}

export interface NeonBenchGeometries {
  frameGeo: THREE.BufferGeometry;
  cushionGeo: THREE.BufferGeometry;
  neonGeo: THREE.BufferGeometry;
}

export function buildNeonBenchGeometries(): NeonBenchGeometries {
  // Cute modern idol lounge bench (~1.34m wide, seat y=0.41, backrest y=0.84, facing +Z)
  const frameParts: THREE.BufferGeometry[] = [];
  const cushionParts: THREE.BufferGeometry[] = [];
  const neonParts: THREE.BufferGeometry[] = [];

  for (const sx of [-0.56, 0.56]) {
    const frontLeg = new THREE.CylinderGeometry(0.022, 0.020, 0.41, 8);
    frontLeg.translate(sx, 0.205, 0.19);
    frameParts.push(frontLeg);

    const backLeg = new THREE.CylinderGeometry(0.022, 0.020, 0.41, 8);
    backLeg.translate(sx, 0.205, -0.19);
    frameParts.push(backLeg);

    const footBar = new THREE.BoxGeometry(0.044, 0.032, 0.42);
    footBar.translate(sx, 0.022, 0.0);
    frameParts.push(footBar);

    const sideRail = new THREE.BoxGeometry(0.044, 0.042, 0.44);
    sideRail.translate(sx, 0.39, 0.0);
    frameParts.push(sideRail);

    const backPost = new THREE.BoxGeometry(0.040, 0.48, 0.038);
    backPost.rotateX(-0.18);
    backPost.translate(sx, 0.62, -0.23);
    frameParts.push(backPost);

    const armRest = new THREE.BoxGeometry(0.056, 0.036, 0.42);
    armRest.translate(sx, 0.56, -0.01);
    frameParts.push(armRest);

    const armFrontSupport = new THREE.CylinderGeometry(0.016, 0.016, 0.16, 8);
    armFrontSupport.translate(sx, 0.48, 0.17);
    frameParts.push(armFrontSupport);

    const armNeon = new THREE.BoxGeometry(0.018, 0.016, 0.36);
    armNeon.translate(sx + Math.sign(sx) * 0.026, 0.56, -0.01);
    neonParts.push(armNeon);
  }

  const underCross = new THREE.BoxGeometry(1.12, 0.032, 0.05);
  underCross.translate(0, 0.36, 0);
  frameParts.push(underCross);

  const seatZ = [0.145, 0.0, -0.145];
  for (let i = 0; i < seatZ.length; i++) {
    const slat = new THREE.BoxGeometry(1.08, 0.048, 0.125);
    slat.translate(0, 0.435, seatZ[i]);
    cushionParts.push(slat);
  }

  const backSpecs = [
    { y: 0.58, z: -0.22 },
    { y: 0.74, z: -0.25 },
  ];
  for (const bs of backSpecs) {
    const backSlat = new THREE.BoxGeometry(1.08, 0.125, 0.046);
    backSlat.rotateX(-0.18);
    backSlat.translate(0, bs.y, bs.z);
    cushionParts.push(backSlat);
  }

  const frontUnderNeon = new THREE.CylinderGeometry(0.014, 0.014, 1.12, 8);
  frontUnderNeon.rotateZ(Math.PI / 2);
  frontUnderNeon.translate(0, 0.375, 0.215);
  neonParts.push(frontUnderNeon);

  const topRailNeon = new THREE.CylinderGeometry(0.015, 0.015, 1.16, 8);
  topRailNeon.rotateZ(Math.PI / 2);
  topRailNeon.translate(0, 0.855, -0.275);
  neonParts.push(topRailNeon);

  const baseFloorNeon = new THREE.BoxGeometry(1.04, 0.012, 0.028);
  baseFloorNeon.translate(0, 0.012, 0.205);
  neonParts.push(baseFloorNeon);

  const frameGeo = mergeGeometries(frameParts);
  const cushionGeo = mergeGeometries(cushionParts);
  const neonGeo = mergeGeometries(neonParts);

  frameParts.forEach((g) => g.dispose());
  cushionParts.forEach((g) => g.dispose());
  neonParts.forEach((g) => g.dispose());

  return { frameGeo, cushionGeo, neonGeo };
}
