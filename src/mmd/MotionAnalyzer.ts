import * as THREE from 'three';
import {
  BodyProportions,
  ClippingIssue,
  ClippingIssueCategory,
  ClippingSeverity,
  LoadedMMDModel,
  MotionAnalysisReport,
  ParsedVMD,
} from '../types';
import { isBreastBone, isGluteBone } from './PMXParser';

// Pre-allocated scratch math helpers (zero GC)
const _pA = new THREE.Vector3();
const _pB = new THREE.Vector3();
const _qA = new THREE.Vector3();
const _qB = new THREE.Vector3();
const _segU = new THREE.Vector3();
const _segV = new THREE.Vector3();
const _segW = new THREE.Vector3();
const _eulerSnap = new THREE.Euler(0, 0, 0, 'YXZ');

const _chestPosL = new THREE.Vector3();
const _chestPosR = new THREE.Vector3();
const _spineUpperPos = new THREE.Vector3();
const _spineMidPos = new THREE.Vector3();
const _hipCenterPos = new THREE.Vector3();
const _hipPosL = new THREE.Vector3();
const _hipPosR = new THREE.Vector3();
const _headPos = new THREE.Vector3();
const _neckPos = new THREE.Vector3();

const _armPosL = new THREE.Vector3();
const _elbowPosL = new THREE.Vector3();
const _wristPosL = new THREE.Vector3();
const _handTipPosL = new THREE.Vector3();
const _armPosR = new THREE.Vector3();
const _elbowPosR = new THREE.Vector3();
const _wristPosR = new THREE.Vector3();
const _handTipPosR = new THREE.Vector3();

const _thighPosL = new THREE.Vector3();
const _kneePosL = new THREE.Vector3();
const _anklePosL = new THREE.Vector3();
const _thighPosR = new THREE.Vector3();
const _kneePosR = new THREE.Vector3();
const _anklePosR = new THREE.Vector3();

const _skirtPivotPos = new THREE.Vector3();
const _skirtTipPos = new THREE.Vector3();
const _hairPivotPos = new THREE.Vector3();
const _hairTipPos = new THREE.Vector3();

function closestPtPointSegment(
  p: THREE.Vector3,
  a: THREE.Vector3,
  b: THREE.Vector3,
  outClosest: THREE.Vector3
): number {
  _segU.subVectors(b, a);
  const abLenSq = _segU.lengthSq();
  if (abLenSq < 1e-9) {
    outClosest.copy(a);
    return p.distanceToSquared(a);
  }
  _segW.subVectors(p, a);
  const t = THREE.MathUtils.clamp(_segW.dot(_segU) / abLenSq, 0, 1);
  outClosest.copy(a).addScaledVector(_segU, t);
  return p.distanceToSquared(outClosest);
}

function closestPtsSegmentSegment(
  p1: THREE.Vector3,
  q1: THREE.Vector3,
  p2: THREE.Vector3,
  q2: THREE.Vector3,
  out1: THREE.Vector3,
  out2: THREE.Vector3
): number {
  _segU.subVectors(q1, p1);
  _segV.subVectors(q2, p2);
  _segW.subVectors(p1, p2);

  const a = _segU.dot(_segU);
  const e = _segV.dot(_segV);
  const f = _segV.dot(_segW);
  let s = 0;
  let t = 0;

  if (a <= 1e-8 && e <= 1e-8) {
    out1.copy(p1);
    out2.copy(p2);
    return out1.distanceToSquared(out2);
  }
  if (a <= 1e-8) {
    s = 0;
    t = THREE.MathUtils.clamp(f / e, 0, 1);
  } else {
    const c = _segU.dot(_segW);
    if (e <= 1e-8) {
      t = 0;
      s = THREE.MathUtils.clamp(-c / a, 0, 1);
    } else {
      const b = _segU.dot(_segV);
      const denom = a * e - b * b;
      s = denom !== 0 ? THREE.MathUtils.clamp((b * f - c * e) / denom, 0, 1) : 0;
      t = (b * s + f) / e;
      if (t < 0) {
        t = 0;
        s = THREE.MathUtils.clamp(-c / a, 0, 1);
      } else if (t > 1) {
        t = 1;
        s = THREE.MathUtils.clamp((b - c) / a, 0, 1);
      }
    }
  }

  out1.copy(p1).addScaledVector(_segU, s);
  out2.copy(p2).addScaledVector(_segV, t);
  return out1.distanceToSquared(out2);
}

export interface SkirtClipChainBone {
  bone: THREE.Bone;
  childBone: THREE.Bone | null;
  fallbackLen: number;
}

export interface HairClipChainBone {
  bone: THREE.Bone;
  childBone: THREE.Bone | null;
  fallbackLen: number;
}

export interface ClippingRigCache {
  modelHeight: number;
  headBone: THREE.Bone | null;
  neckBone: THREE.Bone | null;
  upperChestBone: THREE.Bone | null;
  upperBodyBone: THREE.Bone | null;
  lowerBodyBone: THREE.Bone | null;
  waistBone: THREE.Bone | null;
  breastL: THREE.Bone | null;
  breastR: THREE.Bone | null;
  gluteL: THREE.Bone | null;
  gluteR: THREE.Bone | null;

  armL: THREE.Bone | null;
  elbowL: THREE.Bone | null;
  wristL: THREE.Bone | null;
  armR: THREE.Bone | null;
  elbowR: THREE.Bone | null;
  wristR: THREE.Bone | null;

  thighL: THREE.Bone | null;
  kneeL: THREE.Bone | null;
  ankleL: THREE.Bone | null;
  footIkL: THREE.Bone | null;
  thighR: THREE.Bone | null;
  kneeR: THREE.Bone | null;
  ankleR: THREE.Bone | null;
  footIkR: THREE.Bone | null;
  legRestLenL: number;
  legRestLenR: number;

  skirtBones: SkirtClipChainBone[];
  hairBones: HairClipChainBone[];
}

export function buildClippingRigCache(model: LoadedMMDModel): ClippingRigCache {
  const bones = model.bones;
  const find = (pred: (b: THREE.Bone) => boolean): THREE.Bone | null => bones.find(pred) ?? null;

  const headBone = find((b) => /^(頭|head)$/i.test(b.name.trim()));
  const neckBone = find((b) => /^(首|neck)$/i.test(b.name.trim()));
  const upperChestBone = find((b) => /^(上半身2|upper_chest|spine2)$/i.test(b.name.trim()));
  const upperBodyBone = find((b) => /^(上半身|upper_body|spine)$/i.test(b.name.trim()));
  const lowerBodyBone = find((b) => /^(下半身|lower_body|lowerbody)$/i.test(b.name.trim()));
  const waistBone = find((b) => /^(腰|pelvis|hips)$/i.test(b.name.trim()));

  const breastL = find((b) => isBreastBone(b.name) && /(左|_l\b|\.l\b|left)/i.test(b.name));
  const breastR = find((b) => isBreastBone(b.name) && /(右|_r\b|\.r\b|right)/i.test(b.name));
  const gluteL = find((b) => isGluteBone(b.name) && /(左|_l\b|\.l\b|left)/i.test(b.name));
  const gluteR = find((b) => isGluteBone(b.name) && /(右|_r\b|\.r\b|right)/i.test(b.name));

  const armL = find((b) => /^(左腕|arm_l|upperarm_l|l_arm|left arm)$/i.test(b.name.trim()));
  const elbowL = find((b) => /^(左ひじ|左肘|elbow_l|forearm_l|l_elbow|left elbow)$/i.test(b.name.trim()));
  const wristL = find((b) => /^(左手首|wrist_l|hand_l|l_hand|left wrist)$/i.test(b.name.trim()));
  const armR = find((b) => /^(右腕|arm_r|upperarm_r|r_arm|right arm)$/i.test(b.name.trim()));
  const elbowR = find((b) => /^(右ひじ|右肘|elbow_r|forearm_r|r_elbow|right elbow)$/i.test(b.name.trim()));
  const wristR = find((b) => /^(右手首|wrist_r|hand_r|r_hand|right wrist)$/i.test(b.name.trim()));

  const thighL = find((b) => /^(左足|thigh_l|leg_l|l_leg|l_thigh)$/i.test(b.name.trim()));
  const kneeL = find((b) => /^(左ひざ|左膝|knee_l|l_knee)$/i.test(b.name.trim()));
  const ankleL = find((b) => /^(左足首|ankle_l|foot_l|l_foot)$/i.test(b.name.trim()));
  const footIkL = find((b) => /^(左足ＩＫ|左足ik|foot_ik_l|l_foot_ik)$/i.test(b.name.trim()));

  const thighR = find((b) => /^(右足|thigh_r|leg_r|r_leg|r_thigh)$/i.test(b.name.trim()));
  const kneeR = find((b) => /^(右ひざ|右膝|knee_r|r_knee)$/i.test(b.name.trim()));
  const ankleR = find((b) => /^(右足首|ankle_r|foot_r|r_foot)$/i.test(b.name.trim()));
  const footIkR = find((b) => /^(右足ＩＫ|右足ik|foot_ik_r|r_foot_ik)$/i.test(b.name.trim()));

  model.root.updateMatrixWorld(true);
  const h = model.modelHeight || 1.65;

  let legRestLenL = h * 0.48;
  if (thighL && kneeL && ankleL) {
    thighL.getWorldPosition(_pA);
    kneeL.getWorldPosition(_pB);
    ankleL.getWorldPosition(_qA);
    legRestLenL = _pA.distanceTo(_pB) + _pB.distanceTo(_qA);
  }
  let legRestLenR = h * 0.48;
  if (thighR && kneeR && ankleR) {
    thighR.getWorldPosition(_pA);
    kneeR.getWorldPosition(_pB);
    ankleR.getWorldPosition(_qA);
    legRestLenR = _pA.distanceTo(_pB) + _pB.distanceTo(_qA);
  }

  let headWorldY = h * 0.88;
  let headWorldZ = 0;
  if (headBone) {
    headBone.getWorldPosition(_headPos);
    headWorldY = _headPos.y;
    headWorldZ = _headPos.z;
  }

  const skirtBones: SkirtClipChainBone[] = [];
  const hairBones: HairClipChainBone[] = [];

  for (const b of bones) {
    const bn = b.name.trim();
    if (/先$|tip$|end$|nub$/i.test(bn)) continue;

    if (/スカート|skirt/i.test(bn)) {
      const childBone = (b.children.find((c): c is THREE.Bone => c instanceof THREE.Bone) as THREE.Bone) ?? null;
      skirtBones.push({
        bone: b,
        childBone,
        fallbackLen: h * 0.085,
      });
    } else if (/髪|hair|ツイン|twin|ポニ|pony|tail/i.test(bn)) {
      // Only include hair bones behind forehead or below chin (so front bangs naturally rest on forehead)
      b.getWorldPosition(_pA);
      if (_pA.z <= headWorldZ + h * 0.025 || _pA.y <= headWorldY - h * 0.02) {
        const childBone = (b.children.find((c): c is THREE.Bone => c instanceof THREE.Bone) as THREE.Bone) ?? null;
        hairBones.push({
          bone: b,
          childBone,
          fallbackLen: h * 0.09,
        });
      }
    }
  }

  return {
    modelHeight: h,
    headBone,
    neckBone,
    upperChestBone,
    upperBodyBone,
    lowerBodyBone,
    waistBone,
    breastL,
    breastR,
    gluteL,
    gluteR,
    armL,
    elbowL,
    wristL,
    armR,
    elbowR,
    wristR,
    thighL,
    kneeL,
    ankleL,
    footIkL,
    thighR,
    kneeR,
    ankleR,
    footIkR,
    legRestLenL,
    legRestLenR,
    skirtBones,
    hairBones,
  };
}

interface CollisionHitRecord {
  category: ClippingIssueCategory;
  boneA: string;
  boneB: string;
  title: string;
  detail: string;
  penetrationCm: number;
  worldPoint: [number, number, number];
}

function readWorldBodyZones(
  rig: ClippingRigCache,
  model: LoadedMMDModel,
  proportions: BodyProportions
) {
  const h = rig.modelHeight;
  const anat = model.anatomy;

  if (rig.upperChestBone) _spineUpperPos.setFromMatrixPosition(rig.upperChestBone.matrixWorld);
  else if (rig.upperBodyBone) _spineUpperPos.setFromMatrixPosition(rig.upperBodyBone.matrixWorld).add(_pA.set(0, h * 0.1, 0));
  else _spineUpperPos.set(0, h * 0.72, 0).applyMatrix4(model.root.matrixWorld);

  if (rig.upperBodyBone) _spineMidPos.setFromMatrixPosition(rig.upperBodyBone.matrixWorld);
  else _spineMidPos.copy(_spineUpperPos).setY(_spineUpperPos.y - h * 0.11);

  if (rig.lowerBodyBone) _hipCenterPos.setFromMatrixPosition(rig.lowerBodyBone.matrixWorld);
  else if (rig.waistBone) _hipCenterPos.setFromMatrixPosition(rig.waistBone.matrixWorld);
  else _hipCenterPos.set(0, h * 0.50, 0).applyMatrix4(model.root.matrixWorld);

  if (rig.headBone) _headPos.setFromMatrixPosition(rig.headBone.matrixWorld);
  else _headPos.copy(_spineUpperPos).setY(_spineUpperPos.y + h * 0.16);

  if (rig.neckBone) _neckPos.setFromMatrixPosition(rig.neckBone.matrixWorld);
  else _neckPos.copy(_spineUpperPos).lerp(_headPos, 0.55);

  if (rig.breastL) {
    _chestPosL.setFromMatrixPosition(rig.breastL.matrixWorld);
  } else if (rig.upperChestBone) {
    _chestPosL.set(anat.chestHalfX, h * 0.015, h * 0.045).applyMatrix4(rig.upperChestBone.matrixWorld);
  } else {
    _chestPosL.copy(_spineUpperPos).add(_pA.set(anat.chestHalfX, 0, h * 0.045));
  }

  if (rig.breastR) {
    _chestPosR.setFromMatrixPosition(rig.breastR.matrixWorld);
  } else if (rig.upperChestBone) {
    _chestPosR.set(-anat.chestHalfX, h * 0.015, h * 0.045).applyMatrix4(rig.upperChestBone.matrixWorld);
  } else {
    _chestPosR.copy(_spineUpperPos).add(_pA.set(-anat.chestHalfX, 0, h * 0.045));
  }

  if (rig.gluteL) {
    _hipPosL.setFromMatrixPosition(rig.gluteL.matrixWorld);
  } else if (rig.lowerBodyBone) {
    _hipPosL.set(anat.hipHalfX, -h * 0.025, -h * 0.028).applyMatrix4(rig.lowerBodyBone.matrixWorld);
  } else {
    _hipPosL.copy(_hipCenterPos).add(_pA.set(anat.hipHalfX, 0, -h * 0.028));
  }

  if (rig.gluteR) {
    _hipPosR.setFromMatrixPosition(rig.gluteR.matrixWorld);
  } else if (rig.lowerBodyBone) {
    _hipPosR.set(-anat.hipHalfX, -h * 0.025, -h * 0.028).applyMatrix4(rig.lowerBodyBone.matrixWorld);
  } else {
    _hipPosR.copy(_hipCenterPos).add(_pA.set(-anat.hipHalfX, 0, -h * 0.028));
  }

  const chestRad = h * 0.056 * (0.62 + 0.38 * proportions.boobSize);
  const spineRad = h * 0.068;
  const hipRad = h * 0.066 * (0.65 + 0.35 * proportions.assSize);
  const thighRad = h * 0.048 * (0.65 + 0.35 * proportions.thighSize);
  const headRad = h * 0.072;

  return { chestRad, spineRad, hipRad, thighRad, headRad };
}

/**
 * Evaluates read-only frame collisions for motion inspection without modifying any bones.
 */
export function evaluateMotionFrameHits(
  rig: ClippingRigCache,
  model: LoadedMMDModel,
  proportions: BodyProportions,
  hitsOut: CollisionHitRecord[]
): void {
  const h = rig.modelHeight;
  const { chestRad, spineRad, hipRad, thighRad, headRad } = readWorldBodyZones(rig, model, proportions);

  const hasArmL = Boolean(rig.armL && rig.elbowL);
  if (hasArmL) {
    _armPosL.setFromMatrixPosition(rig.armL!.matrixWorld);
    _elbowPosL.setFromMatrixPosition(rig.elbowL!.matrixWorld);
    if (rig.wristL) {
      _wristPosL.setFromMatrixPosition(rig.wristL.matrixWorld);
      _handTipPosL.subVectors(_wristPosL, _elbowPosL).normalize().multiplyScalar(h * 0.055).add(_wristPosL);
    } else {
      _wristPosL.copy(_elbowPosL);
      _handTipPosL.copy(_elbowPosL);
    }
  }

  const hasArmR = Boolean(rig.armR && rig.elbowR);
  if (hasArmR) {
    _armPosR.setFromMatrixPosition(rig.armR!.matrixWorld);
    _elbowPosR.setFromMatrixPosition(rig.elbowR!.matrixWorld);
    if (rig.wristR) {
      _wristPosR.setFromMatrixPosition(rig.wristR.matrixWorld);
      _handTipPosR.subVectors(_wristPosR, _elbowPosR).normalize().multiplyScalar(h * 0.055).add(_wristPosR);
    } else {
      _wristPosR.copy(_elbowPosR);
      _handTipPosR.copy(_elbowPosR);
    }
  }

  const hasThighL = Boolean(rig.thighL && rig.kneeL);
  if (hasThighL) {
    _thighPosL.setFromMatrixPosition(rig.thighL!.matrixWorld);
    _kneePosL.setFromMatrixPosition(rig.kneeL!.matrixWorld);
    if (rig.ankleL) _anklePosL.setFromMatrixPosition(rig.ankleL.matrixWorld);
  }
  const hasThighR = Boolean(rig.thighR && rig.kneeR);
  if (hasThighR) {
    _thighPosR.setFromMatrixPosition(rig.thighR!.matrixWorld);
    _kneePosR.setFromMatrixPosition(rig.kneeR!.matrixWorld);
    if (rig.ankleR) _anklePosR.setFromMatrixPosition(rig.ankleR.matrixWorld);
  }

  const armRad = h * 0.025;
  const checkArmSide = (
    sideLabel: 'Left' | 'Right',
    armBone: THREE.Bone | null,
    elbowBone: THREE.Bone | null,
    armP: THREE.Vector3,
    elbowP: THREE.Vector3,
    handP: THREE.Vector3
  ) => {
    if (!armBone || !elbowBone) return;
    const zones: [THREE.Vector3, number, ClippingIssueCategory, string, string][] = [
      [sideLabel === 'Left' ? _chestPosL : _chestPosR, chestRad, 'arm_vs_chest', `${sideLabel} Chest`, rig.breastL?.name || 'Chest'],
      [_spineUpperPos, spineRad * 0.96, 'arm_vs_torso', 'Upper Torso', rig.upperChestBone?.name || rig.upperBodyBone?.name || 'Upper Body'],
      [_spineMidPos, spineRad * 0.90, 'arm_vs_torso', 'Waist / Ribcage', rig.upperBodyBone?.name || 'Torso'],
      [sideLabel === 'Left' ? _hipPosL : _hipPosR, hipRad * 0.94, 'hand_vs_hip', `${sideLabel} Hip`, rig.gluteL?.name || 'Hip'],
    ];

    for (let zi = 0; zi < zones.length; zi++) {
      const [zCenter, zRad, cat, zLabel, zBoneName] = zones[zi];
      const safeDist = zRad + armRad;

      const dSqUp = closestPtPointSegment(zCenter, armP, elbowP, _pA);
      const penUp = (zi === 1 ? safeDist * 0.88 : safeDist) - Math.sqrt(dSqUp);
      if (penUp > 0.004) {
        hitsOut.push({
          category: cat,
          boneA: armBone.name,
          boneB: zBoneName,
          title: `${sideLabel} Upper Arm clips ${zLabel}`,
          detail: `${armBone.name} penetrates ${zLabel} by ${(penUp * 100).toFixed(1)} cm`,
          penetrationCm: penUp * 100,
          worldPoint: [_pA.x, _pA.y, _pA.z],
        });
      }

      const dSqFore = closestPtPointSegment(zCenter, elbowP, handP, _pB);
      const penFore = safeDist - Math.sqrt(dSqFore);
      if (penFore > 0.004) {
        hitsOut.push({
          category: cat,
          boneA: elbowBone.name,
          boneB: zBoneName,
          title: `${sideLabel} Forearm/Hand clips ${zLabel}`,
          detail: `${elbowBone.name} penetrates ${zLabel} by ${(penFore * 100).toFixed(1)} cm`,
          penetrationCm: penFore * 100,
          worldPoint: [_pB.x, _pB.y, _pB.z],
        });
      }
    }
  };

  if (hasArmL) checkArmSide('Left', rig.armL, rig.elbowL, _armPosL, _elbowPosL, _handTipPosL);
  if (hasArmR) checkArmSide('Right', rig.armR, rig.elbowR, _armPosR, _elbowPosR, _handTipPosR);

  if (hasThighL && hasThighR) {
    const dSq = closestPtsSegmentSegment(_thighPosL, _kneePosL, _thighPosR, _kneePosR, _pA, _pB);
    const pen = thighRad * 1.92 - Math.sqrt(dSq);
    if (pen > 0.005) {
      hitsOut.push({
        category: 'thigh_vs_thigh',
        boneA: rig.thighL!.name,
        boneB: rig.thighR!.name,
        title: 'Inner Thighs Overlapping',
        detail: `Left/Right thighs intersect by ${(pen * 100).toFixed(1)} cm`,
        penetrationCm: pen * 100,
        worldPoint: [(_pA.x + _pB.x) * 0.5, (_pA.y + _pB.y) * 0.5, (_pA.z + _pB.z) * 0.5],
      });
    }
  }

  if (rig.skirtBones.length > 0 && (hasThighL || hasThighR)) {
    const skirtPad = h * 0.018;
    for (let i = 0; i < rig.skirtBones.length; i++) {
      const sb = rig.skirtBones[i];
      _skirtPivotPos.setFromMatrixPosition(sb.bone.matrixWorld);
      if (sb.childBone) {
        _skirtTipPos.setFromMatrixPosition(sb.childBone.matrixWorld);
      } else {
        _skirtTipPos.set(0, -sb.fallbackLen, 0).applyMatrix4(sb.bone.matrixWorld);
      }

      let maxPen = 0;
      let hitThighName = '';
      let hitX = 0;
      let hitY = 0;
      let hitZ = 0;

      if (hasThighL) {
        const dSqL = closestPtsSegmentSegment(_skirtPivotPos, _skirtTipPos, _thighPosL, _kneePosL, _pA, _pB);
        const penL = thighRad + skirtPad - Math.sqrt(dSqL);
        if (penL > maxPen) {
          maxPen = penL;
          hitThighName = rig.thighL!.name;
          hitX = _pA.x;
          hitY = _pA.y;
          hitZ = _pA.z;
        }
      }
      if (hasThighR) {
        const dSqR = closestPtsSegmentSegment(_skirtPivotPos, _skirtTipPos, _thighPosR, _kneePosR, _pA, _pB);
        const penR = thighRad + skirtPad - Math.sqrt(dSqR);
        if (penR > maxPen) {
          maxPen = penR;
          hitThighName = rig.thighR!.name;
          hitX = _pA.x;
          hitY = _pA.y;
          hitZ = _pA.z;
        }
      }

      if (maxPen > 0.004) {
        hitsOut.push({
          category: 'skirt_vs_thigh',
          boneA: sb.bone.name,
          boneB: hitThighName,
          title: 'Thigh Clips Skirt',
          detail: `${hitThighName} pokes through ${sb.bone.name} by ${(maxPen * 100).toFixed(1)} cm`,
          penetrationCm: maxPen * 100,
          worldPoint: [hitX, hitY, hitZ],
        });
      }
    }
  }

  if (rig.hairBones.length > 0) {
    const hairRad = h * 0.016;
    for (let i = 0; i < rig.hairBones.length; i++) {
      const hb = rig.hairBones[i];
      _hairPivotPos.setFromMatrixPosition(hb.bone.matrixWorld);
      if (hb.childBone) {
        _hairTipPos.setFromMatrixPosition(hb.childBone.matrixWorld);
      } else {
        _hairTipPos.set(0, -hb.fallbackLen, 0).applyMatrix4(hb.bone.matrixWorld);
      }

      const bodySpheres: [THREE.Vector3, number, string][] = [
        [_headPos, headRad * 0.88, rig.headBone?.name || 'Head'],
        [_neckPos, h * 0.038, rig.neckBone?.name || 'Neck'],
        [_spineUpperPos, spineRad * 0.94, rig.upperChestBone?.name || 'Upper Chest'],
        [_chestPosL, chestRad * 0.92, rig.breastL?.name || 'Left Chest'],
        [_chestPosR, chestRad * 0.92, rig.breastR?.name || 'Right Chest'],
      ];

      let bestPen = 0;
      let bestTarget = '';
      let hitX = 0;
      let hitY = 0;
      let hitZ = 0;
      for (let bi = 0; bi < bodySpheres.length; bi++) {
        const [bCenter, bRad, bName] = bodySpheres[bi];
        const dSq = closestPtPointSegment(bCenter, _hairPivotPos, _hairTipPos, _pA);
        const pen = bRad + hairRad - Math.sqrt(dSq);
        if (pen > bestPen) {
          bestPen = pen;
          bestTarget = bName;
          hitX = _pA.x;
          hitY = _pA.y;
          hitZ = _pA.z;
        }
      }

      if (bestPen > 0.005) {
        hitsOut.push({
          category: 'hair_vs_body',
          boneA: hb.bone.name,
          boneB: bestTarget,
          title: 'Hair Clips Body',
          detail: `${hb.bone.name} penetrates ${bestTarget} by ${(bestPen * 100).toFixed(1)} cm`,
          penetrationCm: bestPen * 100,
          worldPoint: [hitX, hitY, hitZ],
        });
      }
    }
  }

  if (rig.thighL && rig.footIkL && rig.legRestLenL > 0.05) {
    _qA.setFromMatrixPosition(rig.footIkL.matrixWorld);
    const distL = _thighPosL.distanceTo(_qA);
    if (distL > rig.legRestLenL * 1.045) {
      const overCm = (distL - rig.legRestLenL) * 100;
      hitsOut.push({
        category: 'ik_hyperextend',
        boneA: rig.footIkL.name,
        boneB: rig.thighL.name,
        title: 'Left Foot IK Over-Stretched',
        detail: `${rig.footIkL.name} exceeds leg length by ${overCm.toFixed(1)} cm (causes knee pop)`,
        penetrationCm: overCm,
        worldPoint: [_qA.x, _qA.y, _qA.z],
      });
    }
  }
  if (rig.thighR && rig.footIkR && rig.legRestLenR > 0.05) {
    _qB.setFromMatrixPosition(rig.footIkR.matrixWorld);
    const distR = _thighPosR.distanceTo(_qB);
    if (distR > rig.legRestLenR * 1.045) {
      const overCm = (distR - rig.legRestLenR) * 100;
      hitsOut.push({
        category: 'ik_hyperextend',
        boneA: rig.footIkR.name,
        boneB: rig.thighR.name,
        title: 'Right Foot IK Over-Stretched',
        detail: `${rig.footIkR.name} exceeds leg length by ${overCm.toFixed(1)} cm (causes knee pop)`,
        penetrationCm: overCm,
        worldPoint: [_qB.x, _qB.y, _qB.z],
      });
    }
  }
}

export function captureBoneEulerSnapshot(rig: ClippingRigCache): Record<string, { rxDeg: number; ryDeg: number; rzDeg: number }> {
  const out: Record<string, { rxDeg: number; ryDeg: number; rzDeg: number }> = {};
  const list: (THREE.Bone | null)[] = [
    rig.upperBodyBone,
    rig.upperChestBone,
    rig.lowerBodyBone,
    rig.armL,
    rig.elbowL,
    rig.armR,
    rig.elbowR,
    rig.thighL,
    rig.kneeL,
    rig.thighR,
    rig.kneeR,
  ];
  const r2d = 180 / Math.PI;
  for (const b of list) {
    if (!b) continue;
    _eulerSnap.setFromQuaternion(b.quaternion, 'YXZ');
    out[b.name] = {
      rxDeg: Math.round(_eulerSnap.x * r2d * 10) / 10,
      ryDeg: Math.round(_eulerSnap.y * r2d * 10) / 10,
      rzDeg: Math.round(_eulerSnap.z * r2d * 10) / 10,
    };
  }
  return out;
}

export class ClippingAccumulator {
  private map = new Map<string, ClippingIssue>();

  recordFrameHits(
    frameNum: number,
    timeSec: number,
    hits: CollisionHitRecord[],
    rig: ClippingRigCache
  ) {
    for (let i = 0; i < hits.length; i++) {
      const h = hits[i];
      const key = `${h.category}::${h.boneA}::${h.boneB}`;
      const existing = this.map.get(key);
      const sev: ClippingSeverity =
        h.penetrationCm >= 3.2 ? 'high' : h.penetrationCm >= 1.5 ? 'medium' : 'low';

      if (!existing) {
        this.map.set(key, {
          id: key,
          category: h.category,
          severity: sev,
          title: h.title,
          detail: h.detail,
          boneA: h.boneA,
          boneB: h.boneB,
          worstFrame: frameNum,
          worstTimeSec: Math.round(timeSec * 100) / 100,
          penetrationCm: Math.round(h.penetrationCm * 10) / 10,
          occurrenceCount: 1,
          sampleFrames: [frameNum],
          worldPoint: h.worldPoint,
          boneSnapshot: captureBoneEulerSnapshot(rig),
        });
      } else {
        existing.occurrenceCount += 1;
        if (existing.sampleFrames.length < 8 && !existing.sampleFrames.includes(frameNum)) {
          existing.sampleFrames.push(frameNum);
        }
        if (h.penetrationCm > existing.penetrationCm) {
          existing.penetrationCm = Math.round(h.penetrationCm * 10) / 10;
          existing.severity = sev;
          existing.detail = h.detail;
          existing.worstFrame = frameNum;
          existing.worstTimeSec = Math.round(timeSec * 100) / 100;
          existing.worldPoint = h.worldPoint;
          existing.boneSnapshot = captureBoneEulerSnapshot(rig);
        }
      }
    }
  }

  getSortedIssues(): ClippingIssue[] {
    const rank = { high: 3, medium: 2, low: 1 };
    return Array.from(this.map.values()).sort(
      (a, b) => rank[b.severity] - rank[a.severity] || b.penetrationCm - a.penetrationCm
    );
  }
}

export function formatMotionReportForAI(report: MotionAnalysisReport): string {
  const lines: string[] = [
    `=== MMD STUDIO MOTION CLIPPING DIAGNOSTIC ===`,
    `Model: ${report.modelName} (${report.modelSource.toUpperCase()}, height=${report.modelHeightM.toFixed(2)}m, bones=${report.boneCount}, IKs=${report.ikCount}, grants=${report.grantCount})`,
    `Proportions: Boob=${report.proportions.boobSize.toFixed(2)}x, Ass=${report.proportions.assSize.toFixed(2)}x, Thigh=${report.proportions.thighSize.toFixed(2)}x`,
    `Motion: ${report.vmdName} (${report.durationSec.toFixed(2)}s / ${report.totalFrames} frames, FootIK=${report.hasFootIKMotion})`,
    `Scan: ${report.sampledFrames} frames sampled in ${report.scanMs.toFixed(0)}ms`,
  ];

  if (report.unmappedVMDBones.length > 0) {
    lines.push(`Unmapped VMD Bones (${report.unmappedVMDBones.length}): ${report.unmappedVMDBones.slice(0, 18).join(', ')}`);
  }

  if (report.issues.length === 0) {
    lines.push(`Issues: NONE DETECTED (clean skeleton clearance).`);
  } else {
    lines.push(`Detected Issues (${report.issues.length}):`);
    for (const iss of report.issues.slice(0, 14)) {
      lines.push(
        `- [${iss.severity.toUpperCase()}] ${iss.title} (${iss.boneA} vs ${iss.boneB}) | max=${iss.penetrationCm}cm @ frame ${iss.worstFrame} (${iss.worstTimeSec}s), hits=${iss.occurrenceCount}`
      );
      const snapPairs = Object.entries(iss.boneSnapshot)
        .slice(0, 6)
        .map(([bn, ang]) => `${bn}:(${ang.rxDeg},${ang.ryDeg},${ang.rzDeg})`)
        .join(' ');
      if (snapPairs) lines.push(`  Pose@worst: ${snapPairs}`);
    }
  }
  return lines.join('\n');
}

export function buildMotionAnalysisReport(params: {
  model: LoadedMMDModel;
  proportions: BodyProportions;
  vmd: ParsedVMD | null;
  unmappedVMDBones: string[];
  sampledFrames: number;
  scanMs: number;
  issues: ClippingIssue[];
}): MotionAnalysisReport {
  const {
    model,
    proportions,
    vmd,
    unmappedVMDBones,
    sampledFrames,
    scanMs,
    issues,
  } = params;

  const durationSec = vmd?.duration || 0;
  const totalFrames = Math.round(durationSec * 30);

  const partial: MotionAnalysisReport = {
    generatedAt: new Date().toISOString(),
    modelName: model.name,
    modelSource: model.source,
    modelHeightM: Math.round(model.modelHeight * 100) / 100,
    proportions: { ...proportions },
    boneCount: model.bones.length,
    ikCount: model.iks.length,
    grantCount: model.grants.length,
    vmdName: vmd?.name || 'Current Pose (No VMD)',
    durationSec: Math.round(durationSec * 100) / 100,
    totalFrames,
    sampledFrames,
    scanMs: Math.round(scanMs),
    hasFootIKMotion: Boolean(vmd?.hasFootIKMotion),
    unmappedVMDBones,
    issues,
    aiSummaryText: '',
  };
  partial.aiSummaryText = formatMotionReportForAI(partial);
  return partial;
}
