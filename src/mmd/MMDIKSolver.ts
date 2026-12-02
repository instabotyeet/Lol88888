import * as THREE from 'three';
import { PMXIKData } from '../types';

// Pre-allocated scratch math objects (zero GC per frame)
const _targetPos = new THREE.Vector3();
const _effectorPos = new THREE.Vector3();
const _linkPos = new THREE.Vector3();
const _linkScale = new THREE.Vector3();
const _invLinkQ = new THREE.Quaternion();
const _effectorVec = new THREE.Vector3();
const _targetVec = new THREE.Vector3();
const _axis = new THREE.Vector3();
const _stepQuat = new THREE.Quaternion();
const _swingQuat = new THREE.Quaternion();
const _twistQuat = new THREE.Quaternion();
const _invTwistQuat = new THREE.Quaternion();
const _euler = new THREE.Euler(0, 0, 0, 'XYZ');
const _eulerVec = new THREE.Vector3();
const _eulerCenter = new THREE.Vector3();
const _hipPos = new THREE.Vector3();
const _fallbackAxisX = new THREE.Vector3(1, 0, 0);
const _fallbackAxisZ = new THREE.Vector3(0, 0, 1);

function wrapAnglePi(angle: number): number {
  let a = (angle + Math.PI) % (Math.PI * 2);
  if (a < 0) a += Math.PI * 2;
  return a - Math.PI;
}

/**
 * Extracts signed twist angle theta in [-PI, PI] around a unit local axis
 * under decomposition q = q_swing * q_twist. Returns null when swing is 180 deg (w_swing ~ 0).
 */
function extractTwistAngle(q: THREE.Quaternion, axis: THREE.Vector3, outTwistQuat?: THREE.Quaternion): number | null {
  const proj = q.x * axis.x + q.y * axis.y + q.z * axis.z;
  const lenSq = proj * proj + q.w * q.w;
  if (lenSq < 1e-10) return null;
  const invLen = 1 / Math.sqrt(lenSq);
  let sinHalf = proj * invLen;
  let cosHalf = q.w * invLen;
  if (cosHalf < 0) {
    sinHalf = -sinHalf;
    cosHalf = -cosHalf;
  }
  if (outTwistQuat) {
    outTwistQuat.set(axis.x * sinHalf, axis.y * sinHalf, axis.z * sinHalf, cosHalf);
  }
  return 2 * Math.atan2(sinHalf, cosHalf);
}

interface LinkMeta {
  hingeAxis: THREE.Vector3 | null;
  isThigh: boolean;
  thighLongAxis: THREE.Vector3 | null;
  restQuat: THREE.Quaternion | null;
  invRestQuat: THREE.Quaternion | null;
}

interface ChainMeta {
  isLegChain: boolean;
  legRestLength: number;
  hipBone: THREE.Bone | null;
  kneeLinkIndex: number;
  linkMetas: LinkMeta[];
  preThighTwists: number[];
}

export class MMDIKSolver {
  mesh: THREE.SkinnedMesh;
  iks: PMXIKData[];
  private chainMetas: ChainMeta[];

  constructor(mesh: THREE.SkinnedMesh, iks: PMXIKData[] = []) {
    this.mesh = mesh;
    this.iks = iks;
    this.chainMetas = this.buildChainMetas();
  }

  private buildChainMetas(): ChainMeta[] {
    const bones = this.mesh.skeleton.bones;
    const metas: ChainMeta[] = [];

    for (const ik of this.iks) {
      const targetBone = bones[ik.target];
      const effectorBone = bones[ik.effector];
      const targetName = targetBone?.name || '';
      const isLegChain =
        ik.links.length >= 2 &&
        /足|leg|foot/i.test(targetName) &&
        !/つま先|toe/i.test(targetName);

      const linkMetas: LinkMeta[] = [];
      let kneeLinkIndex = -1;
      let hipBone: THREE.Bone | null = null;
      let legRestLength = 0;

      for (let j = 0; j < ik.links.length; j++) {
        const link = ik.links[j];
        const linkBone = bones[link.index];
        const bName = linkBone?.name || '';

        let hingeAxis: THREE.Vector3 | null = null;
        if (link.limitation && link.limitation.lengthSq() > 1e-6) {
          hingeAxis = link.limitation.clone().normalize();
        } else if (/ひざ|膝|knee/i.test(bName)) {
          hingeAxis = new THREE.Vector3(1, 0, 0);
        }

        if (isLegChain && kneeLinkIndex < 0 && (hingeAxis || /ひざ|膝|knee/i.test(bName))) {
          kneeLinkIndex = j;
        }

        const isThigh =
          isLegChain &&
          (j === ik.links.length - 1 || /^(左|右)?(足|足d|thigh_?[lr]?|leg_?[lr]?|[lr]_?(leg|thigh))$/i.test(bName.trim()));

        let thighLongAxis: THREE.Vector3 | null = null;
        if (isThigh && linkBone) {
          const childKnee = j > 0 ? bones[ik.links[j - 1].index] : null;
          if (childKnee && childKnee.position.lengthSq() > 1e-6) {
            thighLongAxis = childKnee.position.clone().normalize();
          } else {
            thighLongAxis = new THREE.Vector3(0, -1, 0);
          }
          hipBone = linkBone;
        }

        const restQuat = link.restQuat ? link.restQuat.clone() : null;
        const invRestQuat = restQuat ? restQuat.clone().invert() : null;
        linkMetas.push({ hingeAxis, isThigh, thighLongAxis, restQuat, invRestQuat });
      }

      if (isLegChain && hipBone && effectorBone && kneeLinkIndex >= 0) {
        const kneeBone = bones[ik.links[kneeLinkIndex].index];
        if (kneeBone) {
          const hipW = new THREE.Vector3();
          const kneeW = new THREE.Vector3();
          const effW = new THREE.Vector3();
          hipBone.getWorldPosition(hipW);
          kneeBone.getWorldPosition(kneeW);
          effectorBone.getWorldPosition(effW);
          legRestLength = hipW.distanceTo(kneeW) + kneeW.distanceTo(effW);
        }
      }

      metas.push({
        isLegChain,
        legRestLength,
        hipBone,
        kneeLinkIndex,
        linkMetas,
        preThighTwists: new Array(ik.links.length).fill(0),
      });
    }

    return metas;
  }

  update(): this {
    for (let i = 0; i < this.iks.length; i++) {
      this.updateOne(this.iks[i], this.chainMetas[i]);
    }
    return this;
  }

  private updateOne(ik: PMXIKData, meta: ChainMeta) {
    const links = ik.links;
    if (!links || links.length === 0 || links[0].enabled === false) return;

    const bones = this.mesh.skeleton.bones;
    const effector = bones[ik.effector];
    const target = bones[ik.target];
    if (!effector || !target) return;

    _targetPos.setFromMatrixPosition(target.matrixWorld);

    // Record pre-IK thigh longitudinal twist (from VMD/rest pose) so CCD never corkscrews the leg 180 deg
    for (let j = 0; j < links.length; j++) {
      const lm = meta.linkMetas[j];
      if (lm.isThigh && lm.thighLongAxis) {
        const linkBone = bones[links[j].index];
        const t = linkBone ? extractTwistAngle(linkBone.quaternion, lm.thighLongAxis) : 0;
        meta.preThighTwists[j] = t ?? 0;
      }
    }

    // Prevent straight-leg singularity (knee locked at <= 0 deg) before CCD starts
    if (meta.isLegChain && meta.kneeLinkIndex >= 0 && meta.hipBone && meta.legRestLength > 1e-4) {
      const kneeLink = links[meta.kneeLinkIndex];
      const kneeMeta = meta.linkMetas[meta.kneeLinkIndex];
      const kneeBone = bones[kneeLink.index];
      if (kneeBone && kneeMeta.hingeAxis) {
        _hipPos.setFromMatrixPosition(meta.hipBone.matrixWorld);
        const targetDist = _hipPos.distanceTo(_targetPos);
        if (kneeMeta.invRestQuat) {
          _stepQuat.copy(kneeMeta.invRestQuat).multiply(kneeBone.quaternion);
        } else {
          _stepQuat.copy(kneeBone.quaternion);
        }
        const curTheta = extractTwistAngle(_stepQuat, kneeMeta.hingeAxis) ?? 0;
        if (targetDist < meta.legRestLength * 0.998 && curTheta < 0.015) {
          const minX = kneeLink.rotationMin?.x ?? 0.01;
          const seed = Math.max(0.015, minX);
          _stepQuat.setFromAxisAngle(kneeMeta.hingeAxis, seed);
          if (kneeMeta.restQuat) {
            kneeBone.quaternion.copy(kneeMeta.restQuat).multiply(_stepQuat);
          } else {
            kneeBone.quaternion.copy(_stepQuat);
          }
          kneeBone.updateMatrixWorld(true);
        }
      }
    }

    const iteration = ik.iteration !== undefined ? ik.iteration : 16;
    const stepMaxAngle = Math.min(ik.maxAngle > 1e-4 ? ik.maxAngle : 1.0, 0.52);

    for (let iter = 0; iter < iteration; iter++) {
      let rotated = false;

      for (let j = 0, jl = links.length; j < jl; j++) {
        const linkCfg = links[j];
        if (linkCfg.enabled === false) break;

        const link = bones[linkCfg.index];
        if (!link) continue;

        const lm = meta.linkMetas[j];

        link.matrixWorld.decompose(_linkPos, _invLinkQ, _linkScale);
        _invLinkQ.invert();
        _effectorPos.setFromMatrixPosition(effector.matrixWorld);

        _effectorVec.subVectors(_effectorPos, _linkPos).applyQuaternion(_invLinkQ);
        _targetVec.subVectors(_targetPos, _linkPos).applyQuaternion(_invLinkQ);

        if (_effectorVec.lengthSq() < 1e-12 || _targetVec.lengthSq() < 1e-12) continue;
        _effectorVec.normalize();
        _targetVec.normalize();

        const dot = THREE.MathUtils.clamp(_effectorVec.dot(_targetVec), -1, 1);
        let angle = Math.acos(dot);
        if (angle < 1e-5) continue;
        if (angle > stepMaxAngle) angle = stepMaxAngle;

        _axis.crossVectors(_effectorVec, _targetVec);
        const axisLenSq = _axis.lengthSq();
        if (axisLenSq < 1e-10) {
          // Collinear / 180-deg opposite vectors: pick deterministic sagittal/hinge axis instead of random noise
          if (lm.hingeAxis) {
            _axis.copy(lm.hingeAxis);
          } else if (lm.isThigh) {
            _axis.copy(_fallbackAxisX);
          } else {
            _axis.crossVectors(_effectorVec, Math.abs(_effectorVec.x) < 0.9 ? _fallbackAxisX : _fallbackAxisZ);
            if (_axis.lengthSq() < 1e-10) _axis.copy(_fallbackAxisX);
            else _axis.normalize();
          }
        } else {
          _axis.multiplyScalar(1 / Math.sqrt(axisLenSq));
        }

        _stepQuat.setFromAxisAngle(_axis, angle);
        link.quaternion.multiply(_stepQuat).normalize();

        if (lm.hingeAxis) {
          // Exact swing-twist hinge projection: eliminates w<0 sign flips, sqrt NaNs, and 90-deg Euler gimbal lock
          if (lm.invRestQuat) {
            _stepQuat.copy(lm.invRestQuat).multiply(link.quaternion);
          } else {
            _stepQuat.copy(link.quaternion);
          }
          let theta = extractTwistAngle(_stepQuat, lm.hingeAxis);
          if (theta === null) theta = 0;

          if (linkCfg.rotationMin !== undefined && linkCfg.rotationMax !== undefined) {
            // Pick dominant axis bound (X for knees)
            let minA = linkCfg.rotationMin.x;
            let maxA = linkCfg.rotationMax.x;
            if (Math.abs(lm.hingeAxis.y) > 0.7) {
              minA = linkCfg.rotationMin.y;
              maxA = linkCfg.rotationMax.y;
            } else if (Math.abs(lm.hingeAxis.z) > 0.7) {
              minA = linkCfg.rotationMin.z;
              maxA = linkCfg.rotationMax.z;
            }
            const center = 0.5 * (minA + maxA);
            theta = center + wrapAnglePi(theta - center);
            theta = THREE.MathUtils.clamp(theta, minA, maxA);
          } else if (linkCfg.rotationMin !== undefined) {
            theta = Math.max(theta, linkCfg.rotationMin.x);
          } else if (linkCfg.rotationMax !== undefined) {
            theta = Math.min(theta, linkCfg.rotationMax.x);
          }

          _stepQuat.setFromAxisAngle(lm.hingeAxis, theta);
          if (lm.restQuat) {
            link.quaternion.copy(lm.restQuat).multiply(_stepQuat);
          } else {
            link.quaternion.copy(_stepQuat);
          }
        } else {
          // Prevent CCD from corkscrewing the thigh bone around its longitudinal axis
          if (lm.isThigh && lm.thighLongAxis) {
            const curTwist = extractTwistAngle(link.quaternion, lm.thighLongAxis, _twistQuat);
            if (curTwist !== null) {
              const preTwist = meta.preThighTwists[j];
              const dTwist = wrapAnglePi(curTwist - preTwist);
              const maxIkTwist = 0.48; // ~27.5 deg max IK-added twist over VMD's intended thigh rotation
              if (Math.abs(dTwist) > maxIkTwist) {
                const clampedTwist = preTwist + THREE.MathUtils.clamp(dTwist, -maxIkTwist, maxIkTwist);
                _invTwistQuat.copy(_twistQuat).invert();
                _swingQuat.multiplyQuaternions(link.quaternion, _invTwistQuat);
                _twistQuat.setFromAxisAngle(lm.thighLongAxis, clampedTwist);
                link.quaternion.multiplyQuaternions(_swingQuat, _twistQuat).normalize();
              }
            }
          }

          if (linkCfg.rotationMin !== undefined || linkCfg.rotationMax !== undefined) {
            _euler.setFromQuaternion(link.quaternion, 'XYZ');
            _eulerVec.set(_euler.x, _euler.y, _euler.z);

            if (linkCfg.rotationMin !== undefined && linkCfg.rotationMax !== undefined) {
              _eulerCenter.addVectors(linkCfg.rotationMin, linkCfg.rotationMax).multiplyScalar(0.5);
              _eulerVec.x = _eulerCenter.x + wrapAnglePi(_eulerVec.x - _eulerCenter.x);
              _eulerVec.y = _eulerCenter.y + wrapAnglePi(_eulerVec.y - _eulerCenter.y);
              _eulerVec.z = _eulerCenter.z + wrapAnglePi(_eulerVec.z - _eulerCenter.z);
            }

            if (linkCfg.rotationMin !== undefined) _eulerVec.max(linkCfg.rotationMin);
            if (linkCfg.rotationMax !== undefined) _eulerVec.min(linkCfg.rotationMax);
            _euler.set(_eulerVec.x, _eulerVec.y, _eulerVec.z, 'XYZ');
            link.quaternion.setFromEuler(_euler);
          }
        }

        link.updateMatrixWorld(true);
        rotated = true;
      }

      if (!rotated) break;
    }
  }
}
