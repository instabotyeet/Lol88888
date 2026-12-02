import * as THREE from 'three';
import { JellyPhysicsConfig, JigglePartToggles, LoadedMMDModel, TapJiggleZone } from '../types';
import { JiggleShaderUniforms } from './ShaderLibrary';
import { isBreastBone, isGluteBone } from './PMXParser';

// Pre-allocated math scratch objects (zero GC per frame)
const _chestWorldPos = new THREE.Vector3();
const _hipWorldPos = new THREE.Vector3();
const _chestWorldQuat = new THREE.Quaternion();
const _hipWorldQuat = new THREE.Quaternion();
const _invQuat = new THREE.Quaternion();
const _deltaQuat = new THREE.Quaternion();
const _rootPos = new THREE.Vector3();
const _rawVel = new THREE.Vector3();
const _rawAccel = new THREE.Vector3();
const _transientVec = new THREE.Vector3();
const _rawAngVel = new THREE.Vector3();
const _rawAngAccel = new THREE.Vector3();
const _localGrav = new THREE.Vector3();
const _worldUp = new THREE.Vector3(0, 1, 0);
const _jiggleEuler = new THREE.Euler();
const _jiggleQuat = new THREE.Quaternion();
const _hipEuler = new THREE.Euler(0, 0, 0, 'YXZ');
const _thighEulerL = new THREE.Euler(0, 0, 0, 'XYZ');
const _thighEulerR = new THREE.Euler(0, 0, 0, 'XYZ');

export const DEFAULT_JIGGLE_PART_TOGGLES: JigglePartToggles = {
  boobs: true,
  ass: true,
  thighs: true,
  belly: false,
  arms: true,
  hair: true,
  skirt: true,
  head: true,
};

export const DEFAULT_JELLY_CONFIG: JellyPhysicsConfig = {
  enabled: true,
  engineMode: 'experiment_v2',
  // Default Boob Physics: 4.70 Hz spring speed & 2.30x bounce gain with 0.135 smooth damping
  chestFrequency: 4.70,
  chestDamping: 0.135,
  chestAmplitude: 2.30,
  chestSoftness: 1.65,
  // Tight-Snap Fluid Jelly Ass Physics: fast crisp return on rapid motion + fluid surface ripple
  hipFrequency: 3.65,
  hipDamping: 0.160,
  hipAmplitude: 1.85,
  hipSoftness: 1.55,
  thighAmplitude: 1.10,
  gravity: 0.72,
  hairSkirtSway: 0.72,
  jellySoftness: 1.35,
  centrifugalWhip: 1.25,
  windStrength: 0.25,
  windDirection: 35,
  clothFlutter: 0.65,
  parts: { ...DEFAULT_JIGGLE_PART_TOGGLES },
};

interface SpringBoneNode {
  bone: THREE.Bone;
  restPos: THREE.Vector3;
  angle: THREE.Vector3;
  angVel: THREE.Vector3;
  rippleAngle: THREE.Vector3;
  rippleVel: THREE.Vector3;
  kind: 'chest' | 'hip' | 'hair' | 'skirt' | 'arm' | 'head';
  side: number; // -1 left (+X in MMD), 1 right (-X in MMD), 0 center
  chainDepth: number;
  parentNode: SpringBoneNode | null;
}

/**
 * Unconditionally stable XPBD compliance constraint step + exact exponential Rayleigh damping.
 * Eliminates Euler energy injection at high spring frequencies (4-6 Hz) and mobile frame spikes.
 */
function stepXPBDAxis(
  x: number,
  v: number,
  xEq: number,
  kEff: number,
  omega: number,
  zetaEff: number,
  extAccel: number,
  h: number
): [number, number] {
  const xPred = x + h * v + h * h * extAccel;
  const alphaTilde = 1.0 / (Math.max(1e-3, kEff) * h * h);
  const delta = -(xPred - xEq) / (1.0 + alphaTilde);
  const xNext = xPred + delta;
  const decay = Math.exp(-Math.max(0.01, zetaEff) * omega * h);
  const vNext = ((xNext - x) / h) * decay;
  return [xNext, vNext];
}

/**
 * Extracts crisp impact transients above 30fps VMD step noise so ZZZ hit-snap & Jelly recoil stay lively
 * without introducing walk-cycle buzz.
 */
function extractImpactTransient(raw: number, carrier: number, threshold: number, gain: number): number {
  const diff = raw - carrier;
  const absDiff = Math.abs(diff);
  if (absDiff <= threshold) return 0;
  const excess = (absDiff - threshold) * Math.sign(diff);
  return THREE.MathUtils.clamp(excess * gain, -14, 14);
}

export class JellyJiggleEngine {
  private nodes: SpringBoneNode[] = [];
  private chestRefBone: THREE.Bone | null = null;
  private hipRefBone: THREE.Bone | null = null;
  private pelvisRotBone: THREE.Bone | null = null;
  private leftThighBone: THREE.Bone | null = null;
  private rightThighBone: THREE.Bone | null = null;
  private leftElbowRefBone: THREE.Bone | null = null;
  private rightElbowRefBone: THREE.Bone | null = null;
  private rootRef: THREE.Object3D | null = null;

  private hasChestBones = false;
  private hasHipBones = false;

  // Transient-aware motion tracking state
  private prevChestWorld = new THREE.Vector3();
  private prevHipWorld = new THREE.Vector3();
  private prevChestQuat = new THREE.Quaternion();
  private prevHipQuat = new THREE.Quaternion();
  private smoothChestVel = new THREE.Vector3();
  private smoothHipVel = new THREE.Vector3();
  private smoothChestAngVel = new THREE.Vector3();
  private smoothHipAngVel = new THREE.Vector3();

  private localChestAccel = new THREE.Vector3();
  private localChestTransient = new THREE.Vector3();
  private localHipAccel = new THREE.Vector3();
  private localHipTransient = new THREE.Vector3();
  private localChestAngVel = new THREE.Vector3();
  private localHipAngVel = new THREE.Vector3();
  private localChestAngAccel = new THREE.Vector3();
  private localHipAngAccel = new THREE.Vector3();

  // Interactive Hold & Move/Look Right-Left External Impulse Drive
  private holdZone: TapJiggleZone = 'all';
  private holdActive = false;
  private holdWorldAccel = new THREE.Vector3();
  private holdYawAccel = 0;

  // Stride / Pelvic alternating walk phase tracking (Left-Up / Right-Down glute biomechanics)
  private prevThighPitchL = 0;
  private prevThighPitchR = 0;
  private smoothThighVelL = 0;
  private smoothThighVelR = 0;
  private smoothThighAccelL = 0;
  private smoothThighAccelR = 0;
  private prevHipRoll = 0;
  private smoothHipRollVel = 0;

  private initializedTracking = false;

  // Layer A: Core Soft-Tissue XPBD Vertex Springs (boneless primary + boned volume squish)
  private fallbackChestDispL = new THREE.Vector3();
  private fallbackChestVelL = new THREE.Vector3();
  private fallbackChestDispR = new THREE.Vector3();
  private fallbackChestVelR = new THREE.Vector3();

  // Layer B: Quarter-Wave Phase-Lagged Apex Ripple Springs (S-curve tip follow-through)
  private chestWaveDispL = new THREE.Vector3();
  private chestWaveVelL = new THREE.Vector3();
  private chestWaveDispR = new THREE.Vector3();
  private chestWaveVelR = new THREE.Vector3();

  private fallbackHipDispL = new THREE.Vector3();
  private fallbackHipVelL = new THREE.Vector3();
  private fallbackHipDispR = new THREE.Vector3();
  private fallbackHipVelR = new THREE.Vector3();

  private hipWaveDispL = new THREE.Vector3();
  private hipWaveVelL = new THREE.Vector3();
  private hipWaveDispR = new THREE.Vector3();
  private hipWaveVelR = new THREE.Vector3();

  // Dedicated Thigh & Belly soft-flesh XPBD springs
  private thighDispL = new THREE.Vector3();
  private thighVelL = new THREE.Vector3();
  private thighDispR = new THREE.Vector3();
  private thighVelR = new THREE.Vector3();
  private bellyDisp = new THREE.Vector3();
  private bellyVel = new THREE.Vector3();

  setExternalHoldDrive(
    active: boolean,
    zone: TapJiggleZone,
    worldAccelX: number,
    worldAccelY: number,
    worldAccelZ: number,
    yawAccel: number
  ) {
    this.holdActive = active;
    this.holdZone = zone;
    if (active) {
      this.holdWorldAccel.set(worldAccelX, worldAccelY, worldAccelZ);
      this.holdYawAccel = yawAccel;
    } else {
      this.holdWorldAccel.set(0, 0, 0);
      this.holdYawAccel = 0;
    }
  }

  attachModel(model: LoadedMMDModel, uniforms: JiggleShaderUniforms) {
    this.nodes = [];
    this.chestRefBone = null;
    this.hipRefBone = null;
    this.pelvisRotBone = null;
    this.leftThighBone = null;
    this.rightThighBone = null;
    this.leftElbowRefBone = null;
    this.rightElbowRefBone = null;
    this.rootRef = model.root;
    this.initializedTracking = false;
    this.hasChestBones = false;
    this.hasHipBones = false;
    this.holdActive = false;
    this.holdWorldAccel.set(0, 0, 0);
    this.holdYawAccel = 0;

    this.localChestAccel.set(0, 0, 0);
    this.localChestTransient.set(0, 0, 0);
    this.localHipAccel.set(0, 0, 0);
    this.localHipTransient.set(0, 0, 0);
    this.localChestAngVel.set(0, 0, 0);
    this.localHipAngVel.set(0, 0, 0);
    this.localChestAngAccel.set(0, 0, 0);
    this.localHipAngAccel.set(0, 0, 0);
    this.smoothChestVel.set(0, 0, 0);
    this.smoothHipVel.set(0, 0, 0);
    this.smoothChestAngVel.set(0, 0, 0);
    this.smoothHipAngVel.set(0, 0, 0);
    this.prevThighPitchL = 0;
    this.prevThighPitchR = 0;
    this.smoothThighVelL = 0;
    this.smoothThighVelR = 0;
    this.smoothThighAccelL = 0;
    this.smoothThighAccelR = 0;
    this.prevHipRoll = 0;
    this.smoothHipRollVel = 0;

    this.fallbackChestDispL.set(0, 0, 0);
    this.fallbackChestVelL.set(0, 0, 0);
    this.fallbackChestDispR.set(0, 0, 0);
    this.fallbackChestVelR.set(0, 0, 0);
    this.chestWaveDispL.set(0, 0, 0);
    this.chestWaveVelL.set(0, 0, 0);
    this.chestWaveDispR.set(0, 0, 0);
    this.chestWaveVelR.set(0, 0, 0);

    this.fallbackHipDispL.set(0, 0, 0);
    this.fallbackHipVelL.set(0, 0, 0);
    this.fallbackHipDispR.set(0, 0, 0);
    this.fallbackHipVelR.set(0, 0, 0);
    this.hipWaveDispL.set(0, 0, 0);
    this.hipWaveVelL.set(0, 0, 0);
    this.hipWaveDispR.set(0, 0, 0);
    this.hipWaveVelR.set(0, 0, 0);

    this.thighDispL.set(0, 0, 0);
    this.thighVelL.set(0, 0, 0);
    this.thighDispR.set(0, 0, 0);
    this.thighVelR.set(0, 0, 0);
    this.bellyDisp.set(0, 0, 0);
    this.bellyVel.set(0, 0, 0);

    uniforms.uChestCenter.value.set(0, model.anatomy.chestCenterY, model.anatomy.chestCenterZ);
    uniforms.uHipCenter.value.set(0, model.anatomy.hipCenterY, model.anatomy.hipCenterZ);
    uniforms.uJiggleRadius.value = Math.max(0.22, model.modelHeight * 0.16);

    let chestPrio = 99;
    let hipPrio = 99;
    const boneNodeMap = new Map<THREE.Object3D, SpringBoneNode>();

    for (const bone of model.bones) {
      const n = bone.name.toLowerCase();

      if (n.includes('上半身2') || n.includes('upper_chest') || n === 'spine2') {
        if (chestPrio > 1) {
          this.chestRefBone = bone;
          chestPrio = 1;
        }
      } else if (n === '上半身' || n === 'upper_body' || n === 'spine') {
        if (chestPrio > 2) {
          this.chestRefBone = bone;
          chestPrio = 2;
        }
      }

      if (n.includes('下半身') || n.includes('lower_body') || n.includes('lowerbody')) {
        if (hipPrio > 1) {
          this.hipRefBone = bone;
          hipPrio = 1;
        }
      } else if (n.includes('腰') || n.includes('pelvis') || n.includes('hips')) {
        this.pelvisRotBone = bone;
        if (hipPrio > 2) {
          this.hipRefBone = bone;
          hipPrio = 2;
        }
      } else if (n === 'センター' || n === 'center') {
        if (hipPrio > 3) {
          this.hipRefBone = bone;
          hipPrio = 3;
        }
      }

      if (!this.leftThighBone && /^(左足|thigh_l|leg_l|l_leg|l_thigh)$/i.test(bone.name.trim())) {
        this.leftThighBone = bone;
      }
      if (!this.rightThighBone && /^(右足|thigh_r|leg_r|r_leg|r_thigh)$/i.test(bone.name.trim())) {
        this.rightThighBone = bone;
      }
      if (!this.leftElbowRefBone && /^(左ひじ|elbow_l|l_elbow)$/i.test(bone.name.trim())) {
        this.leftElbowRefBone = bone;
      }
      if (!this.rightElbowRefBone && /^(右ひじ|elbow_r|r_elbow)$/i.test(bone.name.trim())) {
        this.rightElbowRefBone = bone;
      }

      const isBreast = isBreastBone(bone.name);
      const isAss = isGluteBone(bone.name);
      const isSkirt = /スカート|skirt/i.test(bone.name);
      const isHairOrAcc =
        /髪|hair|ツイン|twin|tail|ribbon|リボン|アクセ|acc|ear|耳|wing|羽|マント|cape|ネクタイ|tie/i.test(bone.name);
      const isArm = /^(左腕|右腕|左ひじ|右ひじ|arm_l|arm_r|upperarm_l|upperarm_r|elbow_l|elbow_r)$/i.test(
        bone.name.trim()
      );
      const isHead = /^(頭|首|head|neck)$/i.test(bone.name.trim());

      if (isBreast || isAss || isSkirt || isHairOrAcc || isArm || isHead) {
        if (isBreast) this.hasChestBones = true;
        if (isAss) this.hasHipBones = true;

        const side = /左|_l\b|\.l\b|left/i.test(bone.name)
          ? -1
          : /右|_r\b|\.r\b|right/i.test(bone.name)
          ? 1
          : 0;

        const node: SpringBoneNode = {
          bone,
          restPos: bone.position.clone(),
          angle: new THREE.Vector3(),
          angVel: new THREE.Vector3(),
          rippleAngle: new THREE.Vector3(),
          rippleVel: new THREE.Vector3(),
          kind: isBreast
            ? 'chest'
            : isAss
            ? 'hip'
            : isSkirt
            ? 'skirt'
            : isArm
            ? 'arm'
            : isHead
            ? 'head'
            : 'hair',
          side,
          chainDepth: 0,
          parentNode: null,
        };
        this.nodes.push(node);
        boneNodeMap.set(bone, node);
      }
    }

    // Resolve proximal-to-distal parent-child spring chains (Blender Wiggle 2 / ZZZ S-curve follow-through)
    for (const node of this.nodes) {
      let depth = 0;
      let cursor: THREE.Object3D | null = node.bone.parent;
      let directParent: SpringBoneNode | null = null;
      while (cursor) {
        const candidate = boneNodeMap.get(cursor);
        if (candidate && candidate.kind === node.kind) {
          if (!directParent) directParent = candidate;
          depth++;
        }
        cursor = cursor.parent;
      }
      node.chainDepth = depth;
      node.parentNode = directParent;
    }

    // Sort root-to-tip so parent nodes always step before child nodes
    this.nodes.sort((a, b) => a.chainDepth - b.chainDepth);

    if (!this.pelvisRotBone) this.pelvisRotBone = this.hipRefBone;

    uniforms.uUseVertexChest.value = this.hasChestBones ? 0.0 : 1.0;
    uniforms.uUseVertexHip.value = this.hasHipBones ? 0.0 : 1.0;
    uniforms.uUseVertexThigh.value = 0.0;
    uniforms.uUseVertexBelly.value = 0.0;
  }

  injectImpulse(target: TapJiggleZone, strength = 1.0) {
    const hitChestL = target === 'chest_l' || target === 'chest' || target === 'all';
    const hitChestR = target === 'chest_r' || target === 'chest' || target === 'all';
    const hitAssL = target === 'ass_l' || target === 'hips' || target === 'all';
    const hitAssR = target === 'ass_r' || target === 'hips' || target === 'all';
    const hitThighL = target === 'thigh_l' || target === 'all';
    const hitThighR = target === 'thigh_r' || target === 'all';
    const hitBelly = target === 'belly' || target === 'all';
    const hitArmL = target === 'arm_l' || target === 'all';
    const hitArmR = target === 'arm_r' || target === 'all';
    const hitHead = target === 'head' || target === 'all';

    // Core + phase-lagged apex impulses (high initial snap + trailing ripple wave)
    if (hitChestL) {
      this.fallbackChestVelL.y -= 0.46 * strength;
      this.fallbackChestVelL.z += 0.38 * strength;
      this.fallbackChestVelL.x -= 0.20 * strength;
      this.chestWaveVelL.y -= 0.34 * strength;
      this.chestWaveVelL.z += 0.30 * strength;
    }
    if (hitChestR) {
      this.fallbackChestVelR.y -= 0.46 * strength;
      this.fallbackChestVelR.z += 0.38 * strength;
      this.fallbackChestVelR.x += 0.20 * strength;
      this.chestWaveVelR.y -= 0.34 * strength;
      this.chestWaveVelR.z += 0.30 * strength;
    }
    if (hitAssL) {
      this.fallbackHipVelL.y -= 0.74 * strength;
      this.fallbackHipVelL.z -= 0.64 * strength;
      this.hipWaveVelL.y -= 0.48 * strength;
      this.hipWaveVelL.z -= 0.42 * strength;
    }
    if (hitAssR) {
      this.fallbackHipVelR.y -= 0.74 * strength;
      this.fallbackHipVelR.z -= 0.64 * strength;
      this.hipWaveVelR.y -= 0.48 * strength;
      this.hipWaveVelR.z -= 0.42 * strength;
    }
    if (hitThighL) {
      this.thighVelL.y -= 0.46 * strength;
      this.thighVelL.x += 0.30 * strength;
      this.thighVelL.z += 0.28 * strength;
    }
    if (hitThighR) {
      this.thighVelR.y -= 0.46 * strength;
      this.thighVelR.x -= 0.30 * strength;
      this.thighVelR.z += 0.28 * strength;
    }
    if (hitBelly) {
      this.bellyVel.z -= 0.40 * strength;
      this.bellyVel.y -= 0.28 * strength;
    }

    for (const node of this.nodes) {
      if (node.kind === 'chest') {
        const match =
          target === 'chest' ||
          target === 'all' ||
          (target === 'chest_l' && node.side <= 0) ||
          (target === 'chest_r' && node.side >= 0);
        if (match) {
          node.angVel.x += 6.6 * strength;
          node.angVel.y += (node.side !== 0 ? -node.side * 4.2 : 0) * strength;
          node.angVel.z += (node.side !== 0 ? node.side * 3.2 : 0) * strength;
          node.rippleVel.x += 5.8 * strength;
          node.rippleVel.y += (node.side !== 0 ? -node.side * 4.0 : 0) * strength;
          node.rippleVel.z += (node.side !== 0 ? node.side * 3.0 : 0) * strength;
        }
      } else if (node.kind === 'hip') {
        const match =
          target === 'hips' ||
          target === 'all' ||
          (target === 'ass_l' && node.side <= 0) ||
          (target === 'ass_r' && node.side >= 0) ||
          (target === 'thigh_l' && node.side <= 0) ||
          (target === 'thigh_r' && node.side >= 0);
        const mult = target === 'thigh_l' || target === 'thigh_r' ? 0.65 : 1.0;
        if (match) {
          node.angVel.x -= 8.4 * strength * mult;
          node.angVel.y += (node.side !== 0 ? node.side * 4.8 : 0) * strength * mult;
          node.angVel.z += (node.side !== 0 ? -node.side * 3.5 : 0) * strength * mult;
          node.rippleVel.x -= 7.6 * strength * mult;
          node.rippleVel.y += (node.side !== 0 ? node.side * 4.5 : 0) * strength * mult;
        }
      } else if (node.kind === 'arm') {
        const match =
          target === 'all' || (hitArmL && node.side <= 0) || (hitArmR && node.side >= 0);
        if (match) {
          node.angVel.z += (node.side !== 0 ? node.side * 3.2 : 2.5) * strength;
          node.angVel.x += 2.5 * strength;
        }
      } else if (node.kind === 'head' && hitHead) {
        node.angVel.x += 2.8 * strength;
        node.angVel.z += 1.8 * strength;
      } else if (node.kind === 'hair' || node.kind === 'skirt') {
        if (target === 'all' || hitHead || hitAssL || hitAssR) {
          node.angVel.x += 3.5 * strength;
          node.angVel.z += (node.side !== 0 ? node.side * 2.7 : 1.8) * strength;
        }
      }
    }
  }

  update(dt: number, config: JellyPhysicsConfig, uniforms: JiggleShaderUniforms, modelHeight = 1.65) {
    const parts: JigglePartToggles = config.parts || DEFAULT_JIGGLE_PART_TOGGLES;

    if (!config.enabled) {
      uniforms.uUseVertexChest.value = 0;
      uniforms.uUseVertexHip.value = 0;
      uniforms.uUseVertexThigh.value = 0;
      uniforms.uUseVertexBelly.value = 0;
      uniforms.uWindStrength.value = 0;
      uniforms.uClothFlutter.value = 0;
      uniforms.uChestOffsetL.value.set(0, 0, 0);
      uniforms.uChestOffsetR.value.set(0, 0, 0);
      uniforms.uChestWaveL.value.set(0, 0, 0);
      uniforms.uChestWaveR.value.set(0, 0, 0);
      uniforms.uHipOffsetL.value.set(0, 0, 0);
      uniforms.uHipOffsetR.value.set(0, 0, 0);
      uniforms.uHipWaveL.value.set(0, 0, 0);
      uniforms.uHipWaveR.value.set(0, 0, 0);
      uniforms.uThighOffsetL.value.set(0, 0, 0);
      uniforms.uThighOffsetR.value.set(0, 0, 0);
      uniforms.uBellyOffset.value.set(0, 0, 0);
      return;
    }

    uniforms.uUseVertexChest.value = (!this.hasChestBones && parts.boobs) ? 1.0 : 0.0;
    uniforms.uUseVertexHip.value = (!this.hasHipBones && parts.ass) ? 1.0 : 0.0;
    uniforms.uUseVertexThigh.value = 0.0;
    uniforms.uUseVertexBelly.value = 0.0;

    const windStrength = Math.max(0.22, config.windStrength ?? 0.35);
    const windRad = ((config.windDirection ?? 35) * Math.PI) / 180;
    const windCos = Math.cos(windRad);
    const windSin = Math.sin(windRad);
    const clothFlutter = config.clothFlutter ?? 0.65;
    const clothEnabled = parts.skirt || parts.hair;
    uniforms.uWindStrength.value = clothEnabled ? windStrength : 0.0;
    uniforms.uWindDirection.value.set(windCos, windSin);
    uniforms.uClothFlutter.value = clothEnabled ? clothFlutter : 0.0;

    // XPBD compliance is unconditionally stable even with 1-2 substeps
    const clampedDt = Math.max(0.002, Math.min(dt, 0.033));
    const subSteps = clampedDt > 0.017 ? 2 : 1;
    const h = clampedDt / subSteps;

    if (this.chestRefBone) {
      this.chestRefBone.getWorldPosition(_chestWorldPos);
      this.chestRefBone.getWorldQuaternion(_chestWorldQuat);
    } else if (this.rootRef) {
      this.rootRef.getWorldPosition(_rootPos);
      this.rootRef.getWorldQuaternion(_chestWorldQuat);
      _chestWorldPos.set(_rootPos.x, _rootPos.y + modelHeight * 0.72, _rootPos.z);
    }

    if (this.hipRefBone) {
      this.hipRefBone.getWorldPosition(_hipWorldPos);
      this.hipRefBone.getWorldQuaternion(_hipWorldQuat);
    } else if (this.rootRef) {
      this.rootRef.getWorldPosition(_rootPos);
      this.rootRef.getWorldQuaternion(_hipWorldQuat);
      _hipWorldPos.set(_rootPos.x, _rootPos.y + modelHeight * 0.50, _rootPos.z);
    }

    let thighPitchL = 0;
    let thighPitchR = 0;
    if (this.leftThighBone) {
      _thighEulerL.setFromQuaternion(this.leftThighBone.quaternion, 'XYZ');
      thighPitchL = _thighEulerL.x;
    }
    if (this.rightThighBone) {
      _thighEulerR.setFromQuaternion(this.rightThighBone.quaternion, 'XYZ');
      thighPitchR = _thighEulerR.x;
    }
    let hipRoll = 0;
    if (this.pelvisRotBone) {
      _hipEuler.setFromQuaternion(this.pelvisRotBone.quaternion, 'YXZ');
      hipRoll = _hipEuler.z;
    }

    if (!this.initializedTracking) {
      this.prevChestWorld.copy(_chestWorldPos);
      this.prevHipWorld.copy(_hipWorldPos);
      this.prevChestQuat.copy(_chestWorldQuat);
      this.prevHipQuat.copy(_hipWorldQuat);
      this.smoothChestVel.set(0, 0, 0);
      this.smoothHipVel.set(0, 0, 0);
      this.smoothChestAngVel.set(0, 0, 0);
      this.smoothHipAngVel.set(0, 0, 0);
      this.prevThighPitchL = thighPitchL;
      this.prevThighPitchR = thighPitchR;
      this.prevHipRoll = hipRoll;
      this.initializedTracking = true;
    }

    const chestJump = _chestWorldPos.distanceTo(this.prevChestWorld);
    const hipJump = _hipWorldPos.distanceTo(this.prevHipWorld);
    if (chestJump > 0.25 || hipJump > 0.25 || dt > 0.1 || dt <= 0) {
      this.prevChestWorld.copy(_chestWorldPos);
      this.prevHipWorld.copy(_hipWorldPos);
      this.prevChestQuat.copy(_chestWorldQuat);
      this.prevHipQuat.copy(_hipWorldQuat);
      this.smoothChestVel.set(0, 0, 0);
      this.smoothHipVel.set(0, 0, 0);
      this.smoothChestAngVel.set(0, 0, 0);
      this.smoothHipAngVel.set(0, 0, 0);
      this.localChestTransient.set(0, 0, 0);
      this.localHipTransient.set(0, 0, 0);
      this.fallbackChestDispL.set(0, 0, 0);
      this.fallbackChestDispR.set(0, 0, 0);
      this.fallbackChestVelL.set(0, 0, 0);
      this.fallbackChestVelR.set(0, 0, 0);
      this.fallbackHipDispL.set(0, 0, 0);
      this.fallbackHipDispR.set(0, 0, 0);
      this.fallbackHipVelL.set(0, 0, 0);
      this.fallbackHipVelR.set(0, 0, 0);
      this.thighDispL.set(0, 0, 0);
      this.thighDispR.set(0, 0, 0);
      this.thighVelL.set(0, 0, 0);
      this.thighVelR.set(0, 0, 0);
      this.bellyDisp.set(0, 0, 0);
      this.bellyVel.set(0, 0, 0);
      return;
    }

    const invDt = 1 / clampedDt;
    const velAlpha = 1 - Math.exp(-15 * clampedDt);
    const accAlpha = 1 - Math.exp(-12 * clampedDt);
    const hipAccAlpha = 1 - Math.exp(-16 * clampedDt);
    const transientDecay = Math.exp(-18 * clampedDt);

    // --- Thigh & Pelvic Roll Stride Signals ---
    const rawThighVelL = THREE.MathUtils.clamp((thighPitchL - this.prevThighPitchL) * invDt, -12, 12);
    const rawThighVelR = THREE.MathUtils.clamp((thighPitchR - this.prevThighPitchR) * invDt, -12, 12);
    const prevSmoothVelL = this.smoothThighVelL;
    const prevSmoothVelR = this.smoothThighVelR;
    this.smoothThighVelL += (rawThighVelL - this.smoothThighVelL) * velAlpha;
    this.smoothThighVelR += (rawThighVelR - this.smoothThighVelR) * velAlpha;
    const rawThighAccL = THREE.MathUtils.clamp((this.smoothThighVelL - prevSmoothVelL) * invDt, -50, 50);
    const rawThighAccR = THREE.MathUtils.clamp((this.smoothThighVelR - prevSmoothVelR) * invDt, -50, 50);
    this.smoothThighAccelL += (rawThighAccL - this.smoothThighAccelL) * accAlpha;
    this.smoothThighAccelR += (rawThighAccR - this.smoothThighAccelR) * accAlpha;
    this.prevThighPitchL = thighPitchL;
    this.prevThighPitchR = thighPitchR;

    const rawHipRollVel = THREE.MathUtils.clamp((hipRoll - this.prevHipRoll) * invDt, -10, 10);
    this.smoothHipRollVel += (rawHipRollVel - this.smoothHipRollVel) * velAlpha;
    this.prevHipRoll = hipRoll;

    // --- Chest transient-preserving inertia ---
    _rawVel.subVectors(_chestWorldPos, this.prevChestWorld).multiplyScalar(invDt);
    _rawAccel.subVectors(_rawVel, this.smoothChestVel).multiplyScalar(invDt);
    this.smoothChestVel.lerp(_rawVel, velAlpha);
    this.prevChestWorld.copy(_chestWorldPos);

    if (this.holdActive) {
      const chestHoldWeight =
        this.holdZone === 'chest' || this.holdZone === 'chest_l' || this.holdZone === 'chest_r'
          ? 1.55
          : 1.0;
      _rawAccel.addScaledVector(this.holdWorldAccel, chestHoldWeight);
    }

    _rawAccel.y = Math.tanh(_rawAccel.y / 6.5) * 6.5;
    _rawAccel.clampLength(0, 24);

    _invQuat.copy(this.prevChestQuat).invert();
    _deltaQuat.multiplyQuaternions(_chestWorldQuat, _invQuat);
    if (_deltaQuat.w < 0) _deltaQuat.set(-_deltaQuat.x, -_deltaQuat.y, -_deltaQuat.z, -_deltaQuat.w);
    _rawAngVel.set(_deltaQuat.x, _deltaQuat.y, _deltaQuat.z).multiplyScalar(2 * invDt);
    _rawAngAccel.subVectors(_rawAngVel, this.smoothChestAngVel).multiplyScalar(invDt);
    this.smoothChestAngVel.lerp(_rawAngVel, velAlpha);
    _rawAngAccel.clampLength(0, 62);
    this.prevChestQuat.copy(_chestWorldQuat);

    _invQuat.copy(_chestWorldQuat).invert();
    _rawAccel.applyQuaternion(_invQuat);
    _rawAngAccel.applyQuaternion(_invQuat);
    this.localChestAngVel.copy(this.smoothChestAngVel).applyQuaternion(_invQuat);
    this.localChestAccel.lerp(_rawAccel, accAlpha);
    this.localChestAngAccel.lerp(_rawAngAccel, accAlpha);

    // Impact transient separation (catches direction-reversal spikes without 30fps buzz)
    _transientVec.set(
      extractImpactTransient(_rawAccel.x, this.localChestAccel.x, 2.6, 0.72),
      extractImpactTransient(_rawAccel.y, this.localChestAccel.y, 2.8, 0.75),
      extractImpactTransient(_rawAccel.z, this.localChestAccel.z, 2.6, 0.72)
    );
    this.localChestTransient.multiplyScalar(transientDecay).addScaledVector(_transientVec, 0.45);

    _localGrav.copy(_worldUp).applyQuaternion(_invQuat);

    // --- Hip / Pelvis transient-preserving inertia ---
    _rawVel.subVectors(_hipWorldPos, this.prevHipWorld).multiplyScalar(invDt);
    _rawAccel.subVectors(_rawVel, this.smoothHipVel).multiplyScalar(invDt);
    this.smoothHipVel.lerp(_rawVel, velAlpha);
    this.prevHipWorld.copy(_hipWorldPos);

    if (this.holdActive) {
      const hipHoldWeight =
        this.holdZone === 'hips' || this.holdZone === 'ass_l' || this.holdZone === 'ass_r' ? 1.55 : 1.0;
      _rawAccel.addScaledVector(this.holdWorldAccel, hipHoldWeight);
    }
    _rawAccel.clampLength(0, 34);

    _invQuat.copy(this.prevHipQuat).invert();
    _deltaQuat.multiplyQuaternions(_hipWorldQuat, _invQuat);
    if (_deltaQuat.w < 0) _deltaQuat.set(-_deltaQuat.x, -_deltaQuat.y, -_deltaQuat.z, -_deltaQuat.w);
    _rawAngVel.set(_deltaQuat.x, _deltaQuat.y, _deltaQuat.z).multiplyScalar(2 * invDt);
    _rawAngAccel.subVectors(_rawAngVel, this.smoothHipAngVel).multiplyScalar(invDt);
    this.smoothHipAngVel.lerp(_rawAngVel, velAlpha);
    _rawAngAccel.clampLength(0, 88);
    this.prevHipQuat.copy(_hipWorldQuat);

    _invQuat.copy(_hipWorldQuat).invert();
    _rawAccel.applyQuaternion(_invQuat);
    _rawAngAccel.applyQuaternion(_invQuat);
    this.localHipAngVel.copy(this.smoothHipAngVel).applyQuaternion(_invQuat);
    this.localHipAccel.lerp(_rawAccel, hipAccAlpha);
    this.localHipAngAccel.lerp(_rawAngAccel, hipAccAlpha);

    _transientVec.set(
      extractImpactTransient(_rawAccel.x, this.localHipAccel.x, 2.8, 0.78),
      extractImpactTransient(_rawAccel.y, this.localHipAccel.y, 3.0, 0.80),
      extractImpactTransient(_rawAccel.z, this.localHipAccel.z, 2.8, 0.78)
    );
    this.localHipTransient.multiplyScalar(transientDecay).addScaledVector(_transientVec, 0.48);

    // Mode configuration
    const isExperimentV2 = config.engineMode === 'experiment_v2';
    const isZZZ = config.engineMode === 'zzz_impact';
    const hasSecondaryDynamics = isExperimentV2 || isZZZ;
    const chestSoft = config.chestSoftness ?? config.jellySoftness ?? 1.65;
    const hipSoft = config.hipSoftness ?? config.jellySoftness ?? 1.65;
    const whipGain = config.centrifugalWhip ?? 1.25;
    const transientGain = isZZZ ? 0.82 : isExperimentV2 ? 0.56 : 0.25;

    const omegaChest = Math.PI * 2 * config.chestFrequency;
    const kChest = omegaChest * omegaChest;
    const zetaChest = config.chestDamping;

    const omegaHip = Math.PI * 2 * config.hipFrequency;
    const kHip = omegaHip * omegaHip;
    const zetaHip = config.hipDamping;

    const omegaChestRipple = omegaChest * (isZZZ ? 1.72 : 1.26);
    const kChestRipple = omegaChestRipple * omegaChestRipple;
    const zetaChestRipple = Math.max(isZZZ ? 0.36 : 0.10, zetaChest * (isZZZ ? 2.15 : 1.12));
    const chestCouplingK = kChest * (isZZZ ? 0.66 : 0.58);

    const omegaHipRipple = omegaHip * (isZZZ ? 1.82 : 1.48);
    const kHipRipple = omegaHipRipple * omegaHipRipple;
    const zetaHipRipple = Math.max(isZZZ ? 0.30 : 0.115, zetaHip * (isZZZ ? 2.02 : 1.04));
    const hipCouplingK = kHip * (isZZZ ? 0.64 : 0.62);

    const omegaSway = Math.PI * 2 * 1.85;
    const kSway = omegaSway * omegaSway;
    const zetaSway = 0.36;

    const spinSpeedSq =
      this.smoothHipAngVel.x * this.smoothHipAngVel.x +
      this.smoothHipAngVel.y * this.smoothHipAngVel.y +
      this.smoothHipAngVel.z * this.smoothHipAngVel.z;

    const chestSpinSpeedSq =
      this.smoothChestAngVel.x * this.smoothChestAngVel.x +
      this.smoothChestAngVel.y * this.smoothChestAngVel.y +
      this.smoothChestAngVel.z * this.smoothChestAngVel.z;

    const thighAngleDiff = thighPitchL - thighPitchR;
    const thighVelDiff = this.smoothThighVelL - this.smoothThighVelR;

    const effChestAccX = this.localChestAccel.x + this.localChestTransient.x * transientGain;
    const effChestAccY = this.localChestAccel.y + this.localChestTransient.y * transientGain;
    const effChestAccZ = this.localChestAccel.z + this.localChestTransient.z * transientGain;

    const effHipAccX = this.localHipAccel.x + this.localHipTransient.x * transientGain;
    const effHipAccY = this.localHipAccel.y + this.localHipTransient.y * transientGain;
    const effHipAccZ = this.localHipAccel.z + this.localHipTransient.z * transientGain;

    let chestBoneAvgX = 0;
    let chestBoneAvgY = 0;
    let chestBoneAvgZ = 0;
    let chestBoneCount = 0;
    let hipBoneAvgX = 0;
    let hipBoneAvgY = 0;
    let hipBoneAvgZ = 0;
    let hipBoneCount = 0;

    const windTime = uniforms.uTime.value * (2.6 + windStrength * 1.4);

    // 1. Proximal-to-Distal XPBD Bone Chain Solver
    for (const node of this.nodes) {
      const chainScale = 1.0 / (1.0 + 0.18 * node.chainDepth);

      if (node.kind === 'hair' || node.kind === 'skirt') {
        const enabled = node.kind === 'hair' ? parts.hair : parts.skirt;
        if (!enabled) {
          node.angle.set(0, 0, 0);
          node.angVel.set(0, 0, 0);
          node.bone.position.copy(node.restPos);
          continue;
        }
        const acc = node.kind === 'skirt' ? this.localHipAccel : this.localChestAccel;
        const angAcc = node.kind === 'skirt' ? this.localHipAngAccel : this.localChestAngAccel;
        const gain = config.hairSkirtSway;
        const maxSway = (node.kind === 'skirt' ? 0.24 : 0.18) * (1 + 0.15 * node.chainDepth);

        let torqueX = (acc.z * 1.85 + acc.y * 0.62 + angAcc.x * 0.32) * gain;
        let torqueY = (-acc.x * 1.65 - this.localChestAngVel.y * 1.2 + angAcc.y * 0.32) * gain;
        let torqueZ = (-acc.x * 2.05 - angAcc.z * 0.42) * gain;

        // Blender Wiggle 2 + Cloth Wind Gusts & Flutter Turbulence
        if (windStrength > 0.005) {
          const phase = windTime + node.chainDepth * 0.95 + node.side * 0.8;
          const gust = 0.65 + 0.35 * Math.sin(phase * 0.55);
          const flutter = Math.sin(phase * 2.15 + node.side * 1.4) * clothFlutter * 1.85;
          const windPow = windStrength * gust * (node.kind === 'skirt' ? 3.1 : 2.5);
          torqueX += windSin * windPow + flutter * windStrength;
          torqueZ += -windCos * windPow + Math.cos(phase * 1.75) * clothFlutter * windStrength * 1.45;
        }

        // S-curve parent chain lag (Blender Wiggle 2 follow-through)
        if (node.parentNode) {
          torqueX += (node.parentNode.angVel.x - node.angVel.x) * 4.5 + (node.parentNode.angle.x - node.angle.x) * kSway * 0.25;
          torqueY += (node.parentNode.angVel.y - node.angVel.y) * 4.5 + (node.parentNode.angle.y - node.angle.y) * kSway * 0.25;
          torqueZ += (node.parentNode.angVel.z - node.angVel.z) * 4.5 + (node.parentNode.angle.z - node.angle.z) * kSway * 0.25;
        }

        const kEff = kSway * chainScale;
        const omegaEff = omegaSway * Math.sqrt(chainScale);

        for (let s = 0; s < subSteps; s++) {
          const speed = node.angVel.length();
          const zEff = zetaSway + 0.012 * speed;
          [node.angle.x, node.angVel.x] = stepXPBDAxis(
            node.angle.x,
            node.angVel.x,
            0,
            kEff * (1 + 4.5 * node.angle.x * node.angle.x),
            omegaEff,
            zEff,
            torqueX,
            h
          );
          [node.angle.y, node.angVel.y] = stepXPBDAxis(
            node.angle.y,
            node.angVel.y,
            0,
            kEff * (1 + 4.5 * node.angle.y * node.angle.y),
            omegaEff,
            zEff,
            torqueY,
            h
          );
          [node.angle.z, node.angVel.z] = stepXPBDAxis(
            node.angle.z,
            node.angVel.z,
            0,
            kEff * (1 + 4.5 * node.angle.z * node.angle.z),
            omegaEff,
            zEff,
            torqueZ,
            h
          );
        }

        node.bone.position.copy(node.restPos);
        _jiggleEuler.set(
          maxSway * Math.tanh(node.angle.x / maxSway),
          maxSway * 0.85 * Math.tanh(node.angle.y / (maxSway * 0.85)),
          maxSway * Math.tanh(node.angle.z / maxSway),
          'XYZ'
        );
        _jiggleQuat.setFromEuler(_jiggleEuler);
        node.bone.quaternion.multiply(_jiggleQuat);
        continue;
      }

      if (node.kind === 'arm' || node.kind === 'head') {
        const enabled = node.kind === 'arm' ? parts.arms : parts.head;
        if (!enabled) {
          node.angle.set(0, 0, 0);
          node.angVel.set(0, 0, 0);
          node.bone.position.copy(node.restPos);
          continue;
        }
        const omegaPart = Math.PI * 2 * (node.kind === 'arm' ? 2.2 : 2.5);
        const kPart = omegaPart * omegaPart;
        const maxPart = node.kind === 'arm' ? 0.08 : 0.055;
        const driveGain = node.kind === 'arm' ? 0.45 : 0.30;

        const torqueX = (this.localChestAccel.z * 0.60 + this.localChestAngAccel.x * 0.22) * driveGain;
        const torqueY = (-this.localChestAccel.x * 0.55 - this.localChestAngVel.y * 1.2) * driveGain;
        const torqueZ =
          (-this.localChestAccel.x * 0.65 + (node.side !== 0 ? node.side * this.localChestAccel.y * 0.30 : 0)) *
          driveGain;

        for (let s = 0; s < subSteps; s++) {
          [node.angle.x, node.angVel.x] = stepXPBDAxis(node.angle.x, node.angVel.x, 0, kPart, omegaPart, 0.42, torqueX, h);
          [node.angle.y, node.angVel.y] = stepXPBDAxis(node.angle.y, node.angVel.y, 0, kPart, omegaPart, 0.42, torqueY, h);
          [node.angle.z, node.angVel.z] = stepXPBDAxis(node.angle.z, node.angVel.z, 0, kPart, omegaPart, 0.42, torqueZ, h);
        }


        node.bone.position.copy(node.restPos);
        _jiggleEuler.set(
          maxPart * Math.tanh(node.angle.x / maxPart),
          maxPart * Math.tanh(node.angle.y / maxPart),
          maxPart * Math.tanh(node.angle.z / maxPart),
          'XYZ'
        );
        _jiggleQuat.setFromEuler(_jiggleEuler);
        node.bone.quaternion.multiply(_jiggleQuat);
        continue;
      }

      if (node.kind === 'chest') {
        if (!parts.boobs) {
          node.angle.set(0, 0, 0);
          node.angVel.set(0, 0, 0);
          node.rippleAngle.set(0, 0, 0);
          node.rippleVel.set(0, 0, 0);
          node.bone.position.copy(node.restPos);
          continue;
        }

        const gain = config.chestAmplitude;
        const effGain = Math.min(isExperimentV2 ? 2.90 : 2.55, gain * (isZZZ ? 1.06 : isExperimentV2 ? 1.14 : 0.90));
        const eqPitch = config.gravity * (0.044 + _localGrav.z * 0.052) * effGain;
        const eqRoll = config.gravity * _localGrav.x * 0.045 * effGain;
        const side = node.side;

        const lagMultiplier = isZZZ ? 1.28 : isExperimentV2 ? 1.16 : 1.0;
        const lagAngX =
          (-this.localChestAngVel.x * 1.48 -
            this.localChestAngAccel.x * 0.78 -
            side * this.localChestAngAccel.z * 0.56) *
          lagMultiplier;
        const lagAngY =
          (-this.localChestAngVel.y * 2.65 - this.localChestAngAccel.y * 1.18 - this.holdYawAccel * 1.85) * lagMultiplier;
        const lagAngZ = (-this.localChestAngVel.z * 1.68 - this.localChestAngAccel.z * 0.88) * lagMultiplier;

        let torqueX =
          (effChestAccY * (isZZZ ? 4.0 : isExperimentV2 ? 3.85 : 3.4) +
            effChestAccZ * (isZZZ ? 4.9 : isExperimentV2 ? 4.75 : 4.2) +
            lagAngX) *
          effGain;

        const lateralYaw = -effChestAccX * (isZZZ ? 5.3 : isExperimentV2 ? 5.45 : 4.8) + lagAngY;
        const dropSpreadY = Math.max(0, -effChestAccY) * 1.40 * (side !== 0 ? -side : 0);
        let torqueY = (lateralYaw + dropSpreadY) * effGain;

        const lateralRoll = side !== 0 ? side * effChestAccX * 3.55 : 0;
        const bounceRoll = side !== 0 ? side * Math.abs(effChestAccY) * 1.10 : 0;
        let torqueZ = (lateralRoll + bounceRoll + lagAngZ) * effGain;

        if (node.parentNode) {
          torqueX += (node.parentNode.angVel.x - node.angVel.x) * 6.5;
          torqueY += (node.parentNode.angVel.y - node.angVel.y) * 6.5;
          torqueZ += (node.parentNode.angVel.z - node.angVel.z) * 5.5;
        }

        if (hasSecondaryDynamics) {
          const centrifugalPitch = -chestSpinSpeedSq * 0.044 * whipGain;
          const centrifugalRoll = (side !== 0 ? side * chestSpinSpeedSq * 0.056 : 0) * whipGain;
          torqueX += centrifugalPitch;
          torqueZ += centrifugalRoll;

          // Unilateral Outward Sternum & Ribcage Wall Collision SDF: strictly prevent L/R crossing center sternum or sinking inward
          if (side === -1) {
            if (node.angle.y < -0.01) {
              torqueY += (-0.01 - node.angle.y) * 110.0;
              node.angle.y = Math.max(-0.01, node.angle.y);
            }
          } else if (side === 1) {
            if (node.angle.y > 0.01) {
              torqueY -= (node.angle.y - 0.01) * 110.0;
              node.angle.y = Math.min(0.01, node.angle.y);
            }
          }
          if (node.angle.x < -0.08) {
            const wallPen = -0.08 - node.angle.x;
            torqueX += wallPen * 125.0;
            node.angle.x = Math.max(-0.08, node.angle.x);
            if (side !== 0) torqueY += -side * wallPen * 35.0;
          }
        }

        const kChestNode = kChest * chainScale;
        const omegaChestNode = omegaChest * Math.sqrt(chainScale);

        for (let s = 0; s < subSteps; s++) {
          const speed = node.angVel.length();
          const zEff = zetaChest + (isZZZ ? 0.016 : isExperimentV2 ? 0.005 : 0.009) * speed;

          const deltaX = node.angle.x - eqPitch;
          const deltaZ = node.angle.z - eqRoll;
          const asymX = isZZZ ? (deltaX < 0 ? 1.65 : 0.72) : deltaX < 0 ? 1.35 : 0.82;
          const hardX = asymX * (1 + (isZZZ ? 18.0 : isExperimentV2 ? 6.5 : 4.2) * deltaX * deltaX);
          const hardY = 1 + (isZZZ ? 16.0 : isExperimentV2 ? 7.0 : 4.5) * node.angle.y * node.angle.y;
          const hardZ = 1 + (isZZZ ? 16.0 : isExperimentV2 ? 7.0 : 4.5) * deltaZ * deltaZ;

          [node.angle.x, node.angVel.x] = stepXPBDAxis(
            node.angle.x,
            node.angVel.x,
            eqPitch,
            kChestNode * hardX,
            omegaChestNode,
            zEff,
            torqueX,
            h
          );
          [node.angle.y, node.angVel.y] = stepXPBDAxis(
            node.angle.y,
            node.angVel.y,
            0,
            kChestNode * hardY,
            omegaChestNode,
            zEff,
            torqueY,
            h
          );
          [node.angle.z, node.angVel.z] = stepXPBDAxis(
            node.angle.z,
            node.angVel.z,
            eqRoll,
            kChestNode * hardZ,
            omegaChestNode,
            zEff,
            torqueZ,
            h
          );

          // Post-step unilateral positional projection (never allow inward clipping)
          if (side === -1) node.angle.y = Math.max(-0.005, node.angle.y);
          if (side === 1) node.angle.y = Math.min(0.005, node.angle.y);
          node.angle.x = Math.max(-0.07, node.angle.x);

          if (hasSecondaryDynamics) {
            const driveRipX =
              effChestAccY * (isExperimentV2 ? 1.12 : 0.80) +
              effChestAccZ * (isExperimentV2 ? 1.32 : 1.00) -
              node.angVel.x * (isZZZ ? 2.85 : 1.90) +
              chestCouplingK * (deltaX - node.rippleAngle.x);
            const driveRipY =
              -effChestAccX * (isExperimentV2 ? 1.50 : 1.20) -
              node.angVel.y * (isZZZ ? 2.85 : 1.90) +
              chestCouplingK * (node.angle.y - node.rippleAngle.y);
            const driveRipZ =
              (side !== 0 ? side * effChestAccX * (isExperimentV2 ? 1.15 : 0.88) : 0) -
              node.angVel.z * (isZZZ ? 2.55 : 1.80) +
              chestCouplingK * (deltaZ - node.rippleAngle.z);

            [node.rippleAngle.x, node.rippleVel.x] = stepXPBDAxis(
              node.rippleAngle.x,
              node.rippleVel.x,
              0,
              kChestRipple,
              omegaChestRipple,
              zetaChestRipple,
              driveRipX,
              h
            );
            [node.rippleAngle.y, node.rippleVel.y] = stepXPBDAxis(
              node.rippleAngle.y,
              node.rippleVel.y,
              0,
              kChestRipple,
              omegaChestRipple,
              zetaChestRipple,
              driveRipY,
              h
            );
            [node.rippleAngle.z, node.rippleVel.z] = stepXPBDAxis(
              node.rippleAngle.z,
              node.rippleVel.z,
              0,
              kChestRipple,
              omegaChestRipple,
              zetaChestRipple,
              driveRipZ,
              h
            );
          }
        }

        const maxAngle = isZZZ ? 0.39 : isExperimentV2 ? 0.46 : 0.30;
        let totalX = node.angle.x;
        let totalY = node.angle.y;
        let totalZ = node.angle.z;
        if (isZZZ) {
          totalX += node.rippleAngle.x * (chestSoft * 0.29);
          totalY += node.rippleAngle.y * (chestSoft * 0.29);
          totalZ += node.rippleAngle.z * (chestSoft * 0.26);
        } else if (isExperimentV2) {
          totalX += node.rippleAngle.x * (chestSoft * 0.58);
          totalY += node.rippleAngle.y * (chestSoft * 0.58);
          totalZ += node.rippleAngle.z * (chestSoft * 0.54);
        }

        node.bone.position.copy(node.restPos);
        _jiggleEuler.set(
          maxAngle * Math.tanh(totalX / maxAngle),
          maxAngle * 0.78 * Math.tanh(totalY / (maxAngle * 0.78)),
          maxAngle * 0.66 * Math.tanh(totalZ / (maxAngle * 0.66)),
          'XYZ'
        );
        _jiggleQuat.setFromEuler(_jiggleEuler);
        node.bone.quaternion.multiply(_jiggleQuat);

        chestBoneAvgX += node.rippleAngle.x;
        chestBoneAvgY += node.rippleAngle.y;
        chestBoneAvgZ += node.rippleAngle.z;
        chestBoneCount++;
        continue;
      }

      // HIP / GLUTES: Biomechanical Left-Up / Right-Down stride + XPBD pelvic SDF
      if (!parts.ass) {
        node.angle.set(0, 0, 0);
        node.angVel.set(0, 0, 0);
        node.rippleAngle.set(0, 0, 0);
        node.rippleVel.set(0, 0, 0);
        node.bone.position.copy(node.restPos);
        continue;
      }

      const gain = config.hipAmplitude;
      const effGain = Math.min(isExperimentV2 ? 3.15 : 2.85, gain * (isZZZ ? 1.06 : isExperimentV2 ? 1.15 : 0.92));
      const eqPitch = -config.gravity * 0.048 * effGain;

      const angAcc = this.localHipAngAccel;
      const angVel = this.localHipAngVel;
      const side = node.side;

      const myThighVel = side < 0 ? this.smoothThighVelL : side > 0 ? this.smoothThighVelR : 0;
      const myThighAcc = side < 0 ? this.smoothThighAccelL : side > 0 ? this.smoothThighAccelR : 0;
      const walkAlternatingPitch =
        side !== 0
          ? side *
              (thighVelDiff * (isZZZ ? 3.65 : 3.45) +
                this.smoothHipRollVel * (isZZZ ? 4.85 : 4.55) +
                thighAngleDiff * (isZZZ ? 14.2 : 13.6) +
                hipRoll * (isZZZ ? 15.6 : 14.9)) +
            myThighVel * 2.0 -
            myThighAcc * 0.18
          : 0;
      const walkAlternatingRoll =
        side !== 0
          ? -side * (this.smoothHipRollVel * (isZZZ ? 3.45 : 3.25) + thighVelDiff * 2.25 + hipRoll * 10.6)
          : 0;

      const softHipAccY = Math.tanh(effHipAccY / 7.5) * 7.5;
      let torqueX =
        (-softHipAccY * (isZZZ ? 8.3 : isExperimentV2 ? 8.5 : 7.4) +
          effHipAccZ * (isZZZ ? 6.3 : isExperimentV2 ? 6.5 : 5.6) -
          angAcc.x * 1.9 -
          angVel.x * 2.2 +
          walkAlternatingPitch) *
        effGain;

      const lateralYaw =
        -effHipAccX * (isZZZ ? 5.9 : isExperimentV2 ? 6.1 : 5.2) +
        angAcc.y * 1.3 -
        angVel.y * 2.2 -
        this.holdYawAccel * 2.0;
      const verticalSpreadY = Math.max(0, -softHipAccY) * 2.05 * side;
      let torqueY = (lateralYaw + verticalSpreadY) * effGain;

      const lateralRoll = side !== 0 ? -side * effHipAccX * 3.85 : 0;
      const bounceRoll = side !== 0 ? -side * Math.abs(softHipAccY) * 1.55 : 0;
      const pelvicRoll = -angAcc.z * 0.95 + walkAlternatingRoll;
      let torqueZ = (lateralRoll + bounceRoll + pelvicRoll) * effGain;

      if (hasSecondaryDynamics) {
        const centrifugalPitch = -spinSpeedSq * 0.049 * whipGain;
        const centrifugalRoll = (side !== 0 ? -side * spinSpeedSq * 0.059 : 0) * whipGain;
        torqueX += centrifugalPitch;
        torqueZ += centrifugalRoll;

        // Pelvis & medial glute cleft collision SDF
        if (side === -1 && node.angle.y > 0.05) {
          torqueY -= (node.angle.y - 0.05) * 40.0;
        } else if (side === 1 && node.angle.y < -0.05) {
          torqueY -= (node.angle.y + 0.05) * 40.0;
        }
        if (node.angle.x > 0.16) {
          const wallPen = node.angle.x - 0.16;
          torqueX -= wallPen * 44.0;
          if (side !== 0) torqueY += side * wallPen * 16.0;
        }
      }

      const kHipNode = kHip * chainScale;
      const omegaHipNode = omegaHip * Math.sqrt(chainScale);
      const hipTransientShock = Math.min(1.2, this.localHipTransient.length() * 0.075);

      for (let s = 0; s < subSteps; s++) {
        const speed = node.angVel.length();
        const snapDrive = Math.min(1.35, speed * 0.13 + hipTransientShock * 0.45);
        const zEff = zetaHip + (isZZZ ? 0.020 : isExperimentV2 ? 0.011 : 0.014) * speed;

        const deltaX = node.angle.x - eqPitch;
        // Progressive hyperelastic tight-snap: soft fluid jelly at small sway, fast tight recoil at peak/high speed
        const asymX = deltaX > 0 ? 1.36 : 0.90;
        const recoilX = deltaX * node.angVel.x < 0 ? 1.18 : 1.0;
        const recoilY = node.angle.y * node.angVel.y < 0 ? 1.16 : 1.0;
        const recoilZ = node.angle.z * node.angVel.z < 0 ? 1.16 : 1.0;
        const dX2 = deltaX * deltaX;
        const dY2 = node.angle.y * node.angle.y;
        const dZ2 = node.angle.z * node.angle.z;
        const hardX = asymX * recoilX * (0.78 + (isZZZ ? 15.0 : 12.5) * dX2 + 85.0 * dX2 * dX2) * (1.0 + 0.48 * snapDrive);
        const hardY = recoilY * (0.80 + (isZZZ ? 15.0 : 12.5) * dY2 + 85.0 * dY2 * dY2) * (1.0 + 0.45 * snapDrive);
        const hardZ = recoilZ * (0.80 + (isZZZ ? 15.0 : 12.5) * dZ2 + 85.0 * dZ2 * dZ2) * (1.0 + 0.45 * snapDrive);

        [node.angle.x, node.angVel.x] = stepXPBDAxis(
          node.angle.x,
          node.angVel.x,
          eqPitch,
          kHipNode * hardX,
          omegaHipNode,
          zEff,
          torqueX,
          h
        );
        [node.angle.y, node.angVel.y] = stepXPBDAxis(
          node.angle.y,
          node.angVel.y,
          0,
          kHipNode * hardY,
          omegaHipNode,
          zEff,
          torqueY,
          h
        );
        [node.angle.z, node.angVel.z] = stepXPBDAxis(
          node.angle.z,
          node.angVel.z,
          0,
          kHipNode * hardZ,
          omegaHipNode,
          zEff,
          torqueZ,
          h
        );

        if (hasSecondaryDynamics) {
          const driveRipX =
            -softHipAccY * (isExperimentV2 ? 1.42 : 1.05) +
            effHipAccZ * (isExperimentV2 ? 1.28 : 0.94) -
            node.angVel.x * (isZZZ ? 2.95 : 2.30) +
            walkAlternatingPitch * 0.18 +
            hipCouplingK * (deltaX - node.rippleAngle.x);
          const driveRipY =
            -effHipAccX * (isExperimentV2 ? 1.56 : 1.24) -
            node.angVel.y * (isZZZ ? 2.75 : 2.15) +
            hipCouplingK * (node.angle.y - node.rippleAngle.y);
          const driveRipZ =
            walkAlternatingRoll * 0.18 -
            node.angVel.z * (isZZZ ? 2.55 : 2.00) +
            hipCouplingK * (node.angle.z - node.rippleAngle.z);

          [node.rippleAngle.x, node.rippleVel.x] = stepXPBDAxis(
            node.rippleAngle.x,
            node.rippleVel.x,
            0,
            kHipRipple,
            omegaHipRipple,
            zetaHipRipple,
            driveRipX,
            h
          );
          [node.rippleAngle.y, node.rippleVel.y] = stepXPBDAxis(
            node.rippleAngle.y,
            node.rippleVel.y,
            0,
            kHipRipple,
            omegaHipRipple,
            zetaHipRipple,
            driveRipY,
            h
          );
          [node.rippleAngle.z, node.rippleVel.z] = stepXPBDAxis(
            node.rippleAngle.z,
            node.rippleVel.z,
            0,
            kHipRipple,
            omegaHipRipple,
            zetaHipRipple,
            driveRipZ,
            h
          );
        }
      }

      const maxAngle = isZZZ ? 0.40 : isExperimentV2 ? 0.48 : 0.34;
      let totalX = node.angle.x;
      let totalY = node.angle.y;
      let totalZ = node.angle.z;
      if (isZZZ) {
        totalX += node.rippleAngle.x * (hipSoft * 0.32);
        totalY += node.rippleAngle.y * (hipSoft * 0.32);
        totalZ += node.rippleAngle.z * (hipSoft * 0.29);
      } else if (isExperimentV2) {
        totalX += node.rippleAngle.x * (hipSoft * 0.62);
        totalY += node.rippleAngle.y * (hipSoft * 0.62);
        totalZ += node.rippleAngle.z * (hipSoft * 0.56);
      }

      node.bone.position.copy(node.restPos);
      _jiggleEuler.set(
        maxAngle * Math.tanh(totalX / maxAngle),
        maxAngle * 0.80 * Math.tanh(totalY / (maxAngle * 0.80)),
        maxAngle * 0.70 * Math.tanh(totalZ / (maxAngle * 0.70)),
        'XYZ'
      );
      _jiggleQuat.setFromEuler(_jiggleEuler);
      node.bone.quaternion.multiply(_jiggleQuat);

      hipBoneAvgX += node.rippleAngle.x;
      hipBoneAvgY += node.rippleAngle.y;
      hipBoneAvgZ += node.rippleAngle.z;
      hipBoneCount++;
    }

    // 2. Dual-Layer Bilateral Chest Vertex Springs (Core Mass + Quarter-Wave Apex Ripple)
    if (parts.boobs) {
      const fGain = config.chestAmplitude * (this.hasChestBones ? (isExperimentV2 ? 0.62 : 0.44) : 1.12);
      const baseFx = (-effChestAccX * 0.54 + this.localChestAngVel.y * 0.32) * fGain;
      const baseFy = (-effChestAccY * 0.48 + this.localChestAngVel.x * 0.30) * fGain;
      const baseFz = (-effChestAccZ * 0.62 - this.localChestAngVel.x * 0.28) * fGain;

      for (let sideIdx = 0; sideIdx < 2; sideIdx++) {
        const disp = sideIdx === 0 ? this.fallbackChestDispL : this.fallbackChestDispR;
        const vel = sideIdx === 0 ? this.fallbackChestVelL : this.fallbackChestVelR;
        const wave = sideIdx === 0 ? this.chestWaveDispL : this.chestWaveDispR;
        const waveVel = sideIdx === 0 ? this.chestWaveVelL : this.chestWaveVelR;
        const sideSign = sideIdx === 0 ? -1 : 1;
        const rippleSquish = chestBoneCount > 0 ? (chestBoneAvgX / chestBoneCount) * 0.022 * chestSoft : 0;

        const fxDrive = baseFx + sideSign * this.localChestAngVel.z * 0.25 * fGain - sideSign * rippleSquish * 9.5;
        const fyDrive = baseFy - sideSign * this.localChestAngVel.z * 0.23 * fGain;
        const fzDrive = baseFz + Math.abs(rippleSquish) * 7.8;

        for (let s = 0; s < subSteps; s++) {
          const zEff = zetaChest + (isZZZ ? 0.032 : isExperimentV2 ? 0.012 : 0.018) * vel.length();
          [disp.x, vel.x] = stepXPBDAxis(
            disp.x,
            vel.x,
            0,
            kChest * (1 + 20 * disp.x * disp.x),
            omegaChest,
            zEff,
            fxDrive,
            h
          );
          [disp.y, vel.y] = stepXPBDAxis(
            disp.y,
            vel.y,
            0,
            kChest * (1 + 20 * disp.y * disp.y),
            omegaChest,
            zEff,
            fyDrive,
            h
          );
          [disp.z, vel.z] = stepXPBDAxis(
            disp.z,
            vel.z,
            0,
            kChest * (1 + 20 * disp.z * disp.z),
            omegaChest,
            zEff,
            fzDrive,
            h
          );

          // Phase-lagged apex surface wave driven by core velocity shear
          const waveGain = hasSecondaryDynamics ? chestSoft * (isZZZ ? 0.42 : 0.68) : 0.18;
          const wFx = (disp.x - wave.x) * kChestRipple * 0.35 - vel.x * 2.2 * waveGain;
          const wFy = (disp.y - wave.y) * kChestRipple * 0.35 - vel.y * 2.2 * waveGain;
          const wFz = (disp.z - wave.z) * kChestRipple * 0.35 - vel.z * 2.2 * waveGain;

          [wave.x, waveVel.x] = stepXPBDAxis(wave.x, waveVel.x, 0, kChestRipple, omegaChestRipple, zetaChestRipple, wFx, h);
          [wave.y, waveVel.y] = stepXPBDAxis(wave.y, waveVel.y, 0, kChestRipple, omegaChestRipple, zetaChestRipple, wFy, h);
          [wave.z, waveVel.z] = stepXPBDAxis(wave.z, waveVel.z, 0, kChestRipple, omegaChestRipple, zetaChestRipple, wFz, h);
        }

        disp.clampLength(0, modelHeight * (this.hasChestBones ? (isExperimentV2 ? 0.025 : 0.017) : 0.039));
        wave.clampLength(0, modelHeight * (isExperimentV2 ? 0.018 : 0.011));
      }
      uniforms.uChestOffsetL.value.copy(this.fallbackChestDispL);
      uniforms.uChestOffsetR.value.copy(this.fallbackChestDispR);
      uniforms.uChestWaveL.value.copy(this.chestWaveDispL);
      uniforms.uChestWaveR.value.copy(this.chestWaveDispR);
    } else {
      uniforms.uChestOffsetL.value.set(0, 0, 0);
      uniforms.uChestOffsetR.value.set(0, 0, 0);
      uniforms.uChestWaveL.value.set(0, 0, 0);
      uniforms.uChestWaveR.value.set(0, 0, 0);
    }

    // 3. Dual-Layer Bilateral Glute Vertex Springs (Fluid Jelly + Fast Tight Hyperelastic Snap-Back)
    if (parts.ass) {
      const hGain = config.hipAmplitude * (this.hasHipBones ? (isExperimentV2 ? 0.64 : 0.44) : 1.24);
      const hipShock = Math.min(1.0, this.localHipTransient.length() * 0.065);
      for (let sideIdx = 0; sideIdx < 2; sideIdx++) {
        const disp = sideIdx === 0 ? this.fallbackHipDispL : this.fallbackHipDispR;
        const vel = sideIdx === 0 ? this.fallbackHipVelL : this.fallbackHipVelR;
        const wave = sideIdx === 0 ? this.hipWaveDispL : this.hipWaveDispR;
        const waveVel = sideIdx === 0 ? this.hipWaveVelL : this.hipWaveVelR;
        const side = sideIdx === 0 ? -1 : 1;
        const walkShiftY = side * (thighVelDiff * 0.52 + this.smoothHipRollVel * 0.70 + thighAngleDiff * 1.75);
        const rippleSquish = hipBoneCount > 0 ? (hipBoneAvgX / hipBoneCount) * 0.024 * hipSoft : 0;

        const fxDrive = (-effHipAccX * 1.12 + this.localHipAngVel.y * 0.46 - side * rippleSquish * 8.2) * hGain;
        const fyDrive = (-effHipAccY * 1.18 - this.localHipAngAccel.x * 0.34 + walkShiftY) * hGain;
        const fzDrive =
          (-effHipAccZ * 1.18 + this.localHipAngAccel.x * 0.32 + side * this.localHipAngVel.y * 0.38) * hGain;

        for (let s = 0; s < subSteps; s++) {
          const velMag = vel.length();
          const zEff = zetaHip + (isZZZ ? 0.032 : isExperimentV2 ? 0.018 : 0.022) * velMag;
          const velSnap = 1.0 + Math.min(0.65, velMag * 1.15 + hipShock * 0.45);
          const rx = disp.x * vel.x < 0 ? 1.18 : 1.0;
          const ry = disp.y * vel.y < 0 ? 1.18 : 1.0;
          const rz = disp.z * vel.z < 0 ? 1.18 : 1.0;

          [disp.x, vel.x] = stepXPBDAxis(
            disp.x,
            vel.x,
            0,
            kHip * (0.76 + 2100 * disp.x * disp.x) * rx * velSnap,
            omegaHip,
            zEff,
            fxDrive,
            h
          );
          [disp.y, vel.y] = stepXPBDAxis(
            disp.y,
            vel.y,
            0,
            kHip * (0.76 + 2100 * disp.y * disp.y) * ry * velSnap,
            omegaHip,
            zEff,
            fyDrive,
            h
          );
          [disp.z, vel.z] = stepXPBDAxis(
            disp.z,
            vel.z,
            0,
            kHip * (0.76 + 2100 * disp.z * disp.z) * rz * velSnap,
            omegaHip,
            zEff,
            fzDrive,
            h
          );

          const waveGain = hasSecondaryDynamics ? hipSoft * (isZZZ ? 0.45 : 0.72) : 0.18;
          const wFx = (disp.x - wave.x) * kHipRipple * 0.38 - vel.x * 2.5 * waveGain;
          const wFy = (disp.y - wave.y) * kHipRipple * 0.38 - vel.y * 2.5 * waveGain;
          const wFz = (disp.z - wave.z) * kHipRipple * 0.38 - vel.z * 2.5 * waveGain;

          [wave.x, waveVel.x] = stepXPBDAxis(wave.x, waveVel.x, 0, kHipRipple, omegaHipRipple, zetaHipRipple, wFx, h);
          [wave.y, waveVel.y] = stepXPBDAxis(wave.y, waveVel.y, 0, kHipRipple, omegaHipRipple, zetaHipRipple, wFy, h);
          [wave.z, waveVel.z] = stepXPBDAxis(wave.z, waveVel.z, 0, kHipRipple, omegaHipRipple, zetaHipRipple, wFz, h);
        }

        disp.clampLength(0, modelHeight * (this.hasHipBones ? (isExperimentV2 ? 0.026 : 0.019) : 0.052));
        wave.clampLength(0, modelHeight * (isExperimentV2 ? 0.022 : 0.013));
      }
      uniforms.uHipOffsetL.value.copy(this.fallbackHipDispL);
      uniforms.uHipOffsetR.value.copy(this.fallbackHipDispR);
      uniforms.uHipWaveL.value.copy(this.hipWaveDispL);
      uniforms.uHipWaveR.value.copy(this.hipWaveDispR);
    } else {
      uniforms.uHipOffsetL.value.set(0, 0, 0);
      uniforms.uHipOffsetR.value.set(0, 0, 0);
      uniforms.uHipWaveL.value.set(0, 0, 0);
      uniforms.uHipWaveR.value.set(0, 0, 0);
    }

    // 4. Dedicated Thigh Soft-Flesh XPBD Jiggle
    if (parts.thighs) {
      const tGain = (config.thighAmplitude ?? 1.15) * (isExperimentV2 ? 1.10 : 0.88);
      const omegaThigh = Math.PI * 2 * 2.15;
      const kThigh = omegaThigh * omegaThigh;
      const zetaThigh = isExperimentV2 ? 0.13 : 0.17;
      const hipSympY = hipBoneCount > 0 ? (hipBoneAvgX / hipBoneCount) * 0.45 : 0;

      for (let sideIdx = 0; sideIdx < 2; sideIdx++) {
        const disp = sideIdx === 0 ? this.thighDispL : this.thighDispR;
        const vel = sideIdx === 0 ? this.thighVelL : this.thighVelR;
        const side = sideIdx === 0 ? -1 : 1;
        const myThighAcc = sideIdx === 0 ? this.smoothThighAccelL : this.smoothThighAccelR;
        const myThighVel = sideIdx === 0 ? this.smoothThighVelL : this.smoothThighVelR;

        const fxDrive = (-effHipAccX * 0.58 - side * Math.abs(myThighAcc) * 0.08) * tGain;
        const fyDrive = (-effHipAccY * 0.65 - myThighAcc * 0.12 - hipSympY) * tGain;
        const fzDrive = (-effHipAccZ * 0.58 - myThighVel * 0.32) * tGain;

        for (let s = 0; s < subSteps; s++) {
          const zEff = zetaThigh + 0.012 * vel.length();
          [disp.x, vel.x] = stepXPBDAxis(disp.x, vel.x, 0, kThigh * (1 + 22 * disp.x * disp.x), omegaThigh, zEff, fxDrive, h);
          [disp.y, vel.y] = stepXPBDAxis(disp.y, vel.y, 0, kThigh * (1 + 22 * disp.y * disp.y), omegaThigh, zEff, fyDrive, h);
          [disp.z, vel.z] = stepXPBDAxis(disp.z, vel.z, 0, kThigh * (1 + 22 * disp.z * disp.z), omegaThigh, zEff, fzDrive, h);
        }
        disp.clampLength(0, modelHeight * (isExperimentV2 ? 0.025 : 0.019));
      }
      uniforms.uThighOffsetL.value.copy(this.thighDispL);
      uniforms.uThighOffsetR.value.copy(this.thighDispR);
    } else {
      uniforms.uThighOffsetL.value.set(0, 0, 0);
      uniforms.uThighOffsetR.value.set(0, 0, 0);
    }

    // 5. Dedicated Belly / Waist Soft-Tissue XPBD Jiggle
    if (parts.belly) {
      const bGain = Math.min(2.4, (config.chestAmplitude + config.hipAmplitude) * (isExperimentV2 ? 0.40 : 0.32));
      const omegaBelly = Math.PI * 2 * 2.05;
      const kBelly = omegaBelly * omegaBelly;
      const zetaBelly = isExperimentV2 ? 0.14 : 0.18;

      const chestBellyTransfer = chestBoneCount > 0 ? (chestBoneAvgX / chestBoneCount) * 0.28 : 0;
      const fxDrive = -effHipAccX * 0.44 * bGain;
      const fyDrive = (-effHipAccY * 0.44 - effChestAccY * 0.22) * bGain;
      const fzDrive = (-effHipAccZ * 0.50 - effChestAccZ * 0.30 + chestBellyTransfer) * bGain;

      for (let s = 0; s < subSteps; s++) {
        const zEff = zetaBelly + 0.012 * this.bellyVel.length();
        [this.bellyDisp.x, this.bellyVel.x] = stepXPBDAxis(
          this.bellyDisp.x,
          this.bellyVel.x,
          0,
          kBelly * (1 + 24 * this.bellyDisp.x * this.bellyDisp.x),
          omegaBelly,
          zEff,
          fxDrive,
          h
        );
        [this.bellyDisp.y, this.bellyVel.y] = stepXPBDAxis(
          this.bellyDisp.y,
          this.bellyVel.y,
          0,
          kBelly * (1 + 24 * this.bellyDisp.y * this.bellyDisp.y),
          omegaBelly,
          zEff,
          fyDrive,
          h
        );
        [this.bellyDisp.z, this.bellyVel.z] = stepXPBDAxis(
          this.bellyDisp.z,
          this.bellyVel.z,
          0,
          kBelly * (1 + 24 * this.bellyDisp.z * this.bellyDisp.z),
          omegaBelly,
          zEff,
          fzDrive,
          h
        );
      }
      this.bellyDisp.clampLength(0, modelHeight * (isExperimentV2 ? 0.020 : 0.015));
      uniforms.uBellyOffset.value.copy(this.bellyDisp);
    } else {
      uniforms.uBellyOffset.value.set(0, 0, 0);
    }
  }
}
