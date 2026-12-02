import * as THREE from 'three';
import { BuiltinMotionPreset, ParsedVMD, VMDBoneKeyframe, VMDCameraKeyframe, VMDMorphKeyframe } from '../types';

const shiftJisDecoder = new TextDecoder('shift-jis', { fatal: false });

function readShiftJis(view: DataView, offset: number, length: number): string {
  const bytes = new Uint8Array(view.buffer, view.byteOffset + offset, length);
  let end = bytes.indexOf(0);
  if (end === -1) end = length;
  return shiftJisDecoder.decode(bytes.subarray(0, end)).trim();
}

export function parseVMD(buffer: ArrayBuffer, fileName: string): ParsedVMD {
  const view = new DataView(buffer);
  let offset = 0;

  const header = readShiftJis(view, 0, 30);
  if (!header.startsWith('Vocaloid Motion Data')) {
    throw new Error(`Invalid VMD file header: ${fileName}`);
  }
  offset = 30;

  const modelName = readShiftJis(view, offset, 20);
  offset += 20;

  const boneFrames = new Map<string, VMDBoneKeyframe[]>();
  const morphFrames = new Map<string, VMDMorphKeyframe[]>();
  const cameraFrames: VMDCameraKeyframe[] = [];

  let maxFrame = 0;

  // 1. Bone keyframes (111 bytes each)
  if (offset + 4 <= view.byteLength) {
    const boneCount = view.getUint32(offset, true);
    offset += 4;

    for (let i = 0; i < boneCount && offset + 111 <= view.byteLength; i++) {
      const boneName = readShiftJis(view, offset, 15);
      offset += 15;
      const frame = view.getUint32(offset, true);
      offset += 4;

      // VMD -> Three.js right-handed space: invert Z position and X/Y quaternion
      const rpx = view.getFloat32(offset, true) * 0.08; // MMD unit (~8cm) -> meters
      const rpy = view.getFloat32(offset + 4, true) * 0.08;
      const rpz = -view.getFloat32(offset + 8, true) * 0.08;
      const px = Number.isFinite(rpx) ? rpx : 0;
      const py = Number.isFinite(rpy) ? rpy : 0;
      const pz = Number.isFinite(rpz) ? rpz : 0;
      offset += 12;

      let qx = -view.getFloat32(offset, true);
      let qy = -view.getFloat32(offset + 4, true);
      let qz = view.getFloat32(offset + 8, true);
      let qw = view.getFloat32(offset + 12, true);
      offset += 16;

      // Sanitize zero / denormalized quaternions so bones never collapse to singular matrices
      const qLenSq = qx * qx + qy * qy + qz * qz + qw * qw;
      if (!Number.isFinite(qLenSq) || qLenSq < 1e-8) {
        qx = 0;
        qy = 0;
        qz = 0;
        qw = 1;
      } else if (Math.abs(qLenSq - 1.0) > 1e-4) {
        const invLen = 1 / Math.sqrt(qLenSq);
        qx *= invLen;
        qy *= invLen;
        qz *= invLen;
        qw *= invLen;
      }

      // Skip 64-byte Bezier interpolation table (we interpolate smoothly via slerp/lerp)
      offset += 64;

      if (frame > maxFrame) maxFrame = frame;

      let list = boneFrames.get(boneName);
      if (!list) {
        list = [];
        boneFrames.set(boneName, list);
      }
      list.push({
        boneName,
        frame,
        position: [px, py, pz],
        quaternion: [qx, qy, qz, qw],
      });
    }
  }

  // Sort bone keyframes by frame
  boneFrames.forEach((list) => list.sort((a, b) => a.frame - b.frame));

  // 2. Morph keyframes (23 bytes each)
  if (offset + 4 <= view.byteLength) {
    const morphCount = view.getUint32(offset, true);
    offset += 4;

    for (let i = 0; i < morphCount && offset + 23 <= view.byteLength; i++) {
      const morphName = readShiftJis(view, offset, 15);
      offset += 15;
      const frame = view.getUint32(offset, true);
      offset += 4;
      const weight = view.getFloat32(offset, true);
      offset += 4;

      if (frame > maxFrame) maxFrame = frame;

      let list = morphFrames.get(morphName);
      if (!list) {
        list = [];
        morphFrames.set(morphName, list);
      }
      list.push({ morphName, frame, weight });
    }
  }
  morphFrames.forEach((list) => list.sort((a, b) => a.frame - b.frame));

  // 3. Camera keyframes (61 bytes each)
  if (offset + 4 <= view.byteLength) {
    const cameraCount = view.getUint32(offset, true);
    offset += 4;

    for (let i = 0; i < cameraCount && offset + 61 <= view.byteLength; i++) {
      const frame = view.getUint32(offset, true);
      offset += 4;
      const rawDist = view.getFloat32(offset, true) * 0.08;
      offset += 4;

      const rawTx = view.getFloat32(offset, true) * 0.08;
      const rawTy = view.getFloat32(offset + 4, true) * 0.08;
      const rawTz = -view.getFloat32(offset + 8, true) * 0.08;
      offset += 12;

      const rawRx = view.getFloat32(offset, true);
      const rawRy = view.getFloat32(offset + 4, true);
      const rawRz = view.getFloat32(offset + 8, true);
      offset += 12;

      // 24 bytes interpolation
      offset += 24;

      const fov = view.getUint32(offset, true);
      offset += 4;
      const perspective = view.getUint8(offset) === 0;
      offset += 1;

      const distance = Number.isFinite(rawDist) ? rawDist : 3.2;
      const tx = Number.isFinite(rawTx) ? rawTx : 0;
      const ty = Number.isFinite(rawTy) ? rawTy : 0.95;
      const tz = Number.isFinite(rawTz) ? rawTz : 0;
      const rx = Number.isFinite(rawRx) ? rawRx : 0;
      const ry = Number.isFinite(rawRy) ? rawRy : 0;
      const rz = Number.isFinite(rawRz) ? rawRz : 0;

      if (frame > maxFrame) maxFrame = frame;

      cameraFrames.push({
        frame,
        distance,
        position: [tx, ty, tz],
        rotation: [rx, ry, rz],
        fov: Math.max(15, Math.min(110, Number.isFinite(fov) && fov > 0 ? fov : 40)),
        perspective,
      });
    }
  }
  cameraFrames.sort((a, b) => a.frame - b.frame);

  // 4. Light keyframes (skip safely, 28 bytes each)
  if (offset + 4 <= view.byteLength) {
    const lightCount = view.getUint32(offset, true);
    offset += 4;
    const bytes = lightCount * 28;
    if (lightCount <= 100000 && offset + bytes <= view.byteLength) {
      offset += bytes;
    } else {
      offset = view.byteLength;
    }
  }

  // 5. Self-shadow keyframes (skip safely, 9 bytes each)
  if (offset + 4 <= view.byteLength) {
    const shadowCount = view.getUint32(offset, true);
    offset += 4;
    const bytes = shadowCount * 9;
    if (shadowCount <= 100000 && offset + bytes <= view.byteLength) {
      offset += bytes;
    } else {
      offset = view.byteLength;
    }
  }

  // 6. Model Show & IK Enable/Disable keyframes (critical when dances turn Foot IK off for jumps/kicks)
  const ikEnableFrames = new Map<string, { frame: number; enabled: boolean }[]>();
  if (offset + 4 <= view.byteLength) {
    const showIkCount = view.getUint32(offset, true);
    offset += 4;
    for (let i = 0; i < showIkCount && offset + 9 <= view.byteLength; i++) {
      const frame = view.getUint32(offset, true);
      offset += 4;
      offset += 1; // model show flag
      const ikCount = view.getUint32(offset, true);
      offset += 4;
      if (ikCount > 256 || offset + ikCount * 21 > view.byteLength) break;
      for (let j = 0; j < ikCount; j++) {
        const ikName = readShiftJis(view, offset, 20);
        offset += 20;
        const enabled = view.getUint8(offset) !== 0;
        offset += 1;
        if (ikName) {
          let list = ikEnableFrames.get(ikName);
          if (!list) {
            list = [];
            ikEnableFrames.set(ikName, list);
          }
          list.push({ frame, enabled });
        }
      }
    }
  }
  ikEnableFrames.forEach((list) => list.sort((a, b) => a.frame - b.frame));

  let hasFootIKMotion = false;
  let hasNonZeroFootIK = false;
  let hasFootIKFrames = false;
  boneFrames.forEach((list, name) => {
    if (/^(左足ＩＫ|左足ik|右足ＩＫ|右足ik|左つま先ＩＫ|左つま先ik|右つま先ＩＫ|右つま先ik)$/i.test(name)) {
      if (list.length > 0) hasFootIKFrames = true;
      for (let i = 0; i < list.length; i++) {
        const k = list[i];
        const posMag = Math.abs(k.position[0]) + Math.abs(k.position[1]) + Math.abs(k.position[2]);
        const rotMag = Math.abs(k.quaternion[0]) + Math.abs(k.quaternion[1]) + Math.abs(k.quaternion[2]);
        if (posMag > 1e-4 || rotMag > 1e-4) {
          hasNonZeroFootIK = true;
          break;
        }
      }
    }
  });

  if (hasNonZeroFootIK) {
    hasFootIKMotion = true;
  } else if (hasFootIKFrames) {
    // Enable planted-foot IK only if root/center moves vertically and legs don't have independent FK animation
    let hasCenterVerticalMove = false;
    let hasLegFK = false;
    boneFrames.forEach((list, name) => {
      if (/^(センター|グルーブ|腰|center|groove)$/i.test(name)) {
        for (let i = 0; i < list.length; i++) {
          if (Math.abs(list[i].position[1]) > 0.015) {
            hasCenterVerticalMove = true;
            break;
          }
        }
      } else if (/^(左足|右足|左ひざ|右ひざ|左膝|右膝)$/i.test(name) && list.length > 2) {
        hasLegFK = true;
      }
    });
    hasFootIKMotion = hasCenterVerticalMove && !hasLegFK;
  }

  return {
    id: `vmd_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    name: fileName.replace(/\.vmd$/i, ''),
    modelName,
    duration: Math.max(4.0, maxFrame / 30),
    boneFrames,
    morphFrames,
    cameraFrames,
    ikEnableFrames: ikEnableFrames.size > 0 ? ikEnableFrames : undefined,
    hasCamera: cameraFrames.length > 0,
    hasFootIKMotion,
  };
}

// Evaluate parsed VMD or procedural choreography onto bones & camera
const _qA = new THREE.Quaternion();
const _qB = new THREE.Quaternion();
const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _eulerCam = new THREE.Euler(0, 0, 0, 'YXZ');
const _camOffset = new THREE.Vector3();

// Map Japanese MMD bone aliases -> normalized lookup keys (including full/half-width IK & kanji)
const BONE_ALIAS_GROUPS: string[][] = [
  ['全ての親', 'mother', 'master', 'all_parent'],
  ['センター', 'center', 'root', 'hips_center'],
  ['グルーブ', 'groove'],
  ['腰', 'hips', 'pelvis', 'waist'],
  ['下半身', 'lower_body', 'lowerbody', 'lower body'],
  ['上半身', 'upper_body', 'spine', 'torso', 'upper body'],
  ['上半身2', 'upper_body2', 'upper_body_2', 'upper chest', 'chest', 'spine2'],
  ['首', 'neck'],
  ['頭', 'head'],
  ['左肩', 'shoulder_l', 'l_shoulder', 'left shoulder'],
  ['左腕', 'arm_l', 'upperarm_l', 'l_arm', 'left arm', 'left upper arm'],
  ['左腕捩', 'arm_twist_l', 'l_arm_twist'],
  ['左ひじ', '左肘', 'elbow_l', 'forearm_l', 'l_elbow', 'left elbow'],
  ['左手捩', 'wrist_twist_l', 'l_wrist_twist'],
  ['左手首', 'wrist_l', 'hand_l', 'l_hand', 'left wrist'],
  ['右肩', 'shoulder_r', 'r_shoulder', 'right shoulder'],
  ['右腕', 'arm_r', 'upperarm_r', 'r_arm', 'right arm', 'right upper arm'],
  ['右腕捩', 'arm_twist_r', 'r_arm_twist'],
  ['右ひじ', '右肘', 'elbow_r', 'forearm_r', 'r_elbow', 'right elbow'],
  ['右手捩', 'wrist_twist_r', 'r_wrist_twist'],
  ['右手首', 'wrist_r', 'hand_r', 'r_hand', 'right wrist'],
  ['左足', 'leg_l', 'thigh_l', 'l_leg', 'l_thigh', 'left leg', 'left thigh'],
  ['左ひざ', '左膝', 'knee_l', 'calf_l', 'l_knee', 'left knee'],
  ['左足首', 'ankle_l', 'foot_l', 'l_foot', 'left ankle', 'left foot'],
  ['右足', 'leg_r', 'thigh_r', 'r_leg', 'r_thigh', 'right leg', 'right thigh'],
  ['右ひざ', '右膝', 'knee_r', 'calf_r', 'r_knee', 'right knee'],
  ['右足首', 'ankle_r', 'foot_r', 'r_foot', 'right ankle', 'right foot'],
  ['左足ＩＫ', '左足ik', 'foot_ik_l', 'leg_ik_l', 'l_foot_ik', 'left foot ik'],
  ['右足ＩＫ', '右足ik', 'foot_ik_r', 'leg_ik_r', 'r_foot_ik', 'right foot ik'],
  ['左つま先ＩＫ', '左つま先ik', 'toe_ik_l', 'l_toe_ik', 'left toe ik'],
  ['右つま先ＩＫ', '右つま先ik', 'toe_ik_r', 'r_toe_ik', 'right toe ik'],
];

function isDefaultMovableBoneName(name: string): boolean {
  return /全ての親|センター|グルーブ|腰|ik|ｉｋ|center|groove|root|hips|pelvis/i.test(name);
}

// Standard FK joint bones must NEVER translate out of their sockets even if a converted PMX left 0x0004 set
function isFixedSocketLimbJoint(name: string): boolean {
  return /^(左|右)?(肩|腕|腕捩\d*|ひじ|肘|手捩\d*|手首|足|足d|ひざ|膝|ひざd|膝d|足首|足首d|つま先|上半身\d*|下半身|首|頭|(親|人差|中|薬|小)指\d*)$/i.test(
    name.trim()
  );
}

const resolvedBoneCache = new WeakMap<Map<string, THREE.Bone>, Map<string, THREE.Bone | null>>();

export function resolveBoneByVMDName(bonesByName: Map<string, THREE.Bone>, vmdName: string): THREE.Bone | undefined {
  let cache = resolvedBoneCache.get(bonesByName);
  if (!cache) {
    cache = new Map();
    resolvedBoneCache.set(bonesByName, cache);
  }
  const cached = cache.get(vmdName);
  if (cached !== undefined) return cached ?? undefined;

  let resolved = bonesByName.get(vmdName);
  if (!resolved) {
    const lower = vmdName.toLowerCase();
    for (const group of BONE_ALIAS_GROUPS) {
      if (group.some((alias) => alias.toLowerCase() === lower)) {
        for (const alias of group) {
          const match = bonesByName.get(alias) || bonesByName.get(alias.toLowerCase());
          if (match) {
            resolved = match;
            break;
          }
        }
        if (resolved) break;
      }
    }
  }
  cache.set(vmdName, resolved ?? null);
  return resolved;
}

export interface CompiledVMDBoneTrack {
  bone: THREE.Bone;
  keyframes: VMDBoneKeyframe[];
  canTranslate: boolean;
  restPos?: THREE.Vector3;
  restQuat?: THREE.Quaternion;
  parentWorldQuat?: THREE.Quaternion;
  parentWorldQuatInv?: THREE.Quaternion;
  lastIdx: number;
}

export interface CompiledVMDMorphTrack {
  keyframes: VMDMorphKeyframe[];
  targets: { influences: number[]; index: number }[];
  lastIdx: number;
}

export interface CompiledVMDBindings {
  vmdId: string;
  duration: number;
  boneTracks: CompiledVMDBoneTrack[];
  morphTracks: CompiledVMDMorphTrack[];
  unmappedBoneNames: string[];
}

export function compileVMDForCharacter(
  vmd: ParsedVMD,
  bonesByName: Map<string, THREE.Bone>,
  restPositions: Map<THREE.Bone, THREE.Vector3>,
  restQuaternions: Map<THREE.Bone, THREE.Quaternion>,
  skinnedMeshes: THREE.SkinnedMesh[],
  movableBones?: Set<THREE.Bone>,
  _ikLinkBones?: Set<THREE.Bone>
): CompiledVMDBindings {
  const boneTracks: CompiledVMDBoneTrack[] = [];
  const morphTracks: CompiledVMDMorphTrack[] = [];
  const unmappedBoneNames: string[] = [];

  vmd.boneFrames.forEach((keyframes, boneName) => {
    if (keyframes.length === 0) return;
    const bone = resolveBoneByVMDName(bonesByName, boneName);
    if (!bone) {
      unmappedBoneNames.push(boneName);
      return;
    }

    // Preserve FK keyframes on thigh/knee bones even when Foot IK is active:
    // MMD applies FK rotations first to define thigh twist & knee-pole direction, then MMDIKSolver refines the chain.
    const canTranslate =
      !isFixedSocketLimbJoint(bone.name) &&
      (movableBones ? movableBones.has(bone) : isDefaultMovableBoneName(bone.name));
    const parentWorldQuat = bone.userData?.vrmParentWorldQuat as THREE.Quaternion | undefined;
    boneTracks.push({
      bone,
      keyframes,
      canTranslate,
      restPos: restPositions.get(bone),
      restQuat: restQuaternions.get(bone),
      parentWorldQuat: parentWorldQuat ? parentWorldQuat.clone() : undefined,
      parentWorldQuatInv: parentWorldQuat ? parentWorldQuat.clone().invert() : undefined,
      lastIdx: 0,
    });
  });

  vmd.morphFrames.forEach((keyframes, morphName) => {
    if (keyframes.length === 0) return;
    const targets: { influences: number[]; index: number }[] = [];
    for (const mesh of skinnedMeshes) {
      if (mesh.morphTargetDictionary && mesh.morphTargetInfluences) {
        const idx = mesh.morphTargetDictionary[morphName];
        if (idx !== undefined) {
          targets.push({ influences: mesh.morphTargetInfluences, index: idx });
        }
      }
    }
    if (targets.length > 0) {
      morphTracks.push({ keyframes, targets, lastIdx: 0 });
    }
  });

  return {
    vmdId: vmd.id,
    duration: vmd.duration,
    boneTracks,
    morphTracks,
    unmappedBoneNames,
  };
}

export function evaluateCompiledVMDAtTime(
  compiled: CompiledVMDBindings,
  timeSeconds: number
) {
  const frame = (timeSeconds % Math.max(0.1, compiled.duration)) * 30;
  const boneTracks = compiled.boneTracks;

  for (let i = 0, len = boneTracks.length; i < len; i++) {
    const track = boneTracks[i];
    const keyframes = track.keyframes;
    const kfLen = keyframes.length;
    const hiMax = kfLen - 1;
    const bone = track.bone;
    const canTranslate = track.canTranslate;
    const restPos = track.restPos;
    const restQuat = track.restQuat;
    const pWQ = track.parentWorldQuat;
    const pWQInv = track.parentWorldQuatInv;

    if (frame <= keyframes[0].frame) {
      track.lastIdx = 0;
      const kf = keyframes[0];
      if (canTranslate && restPos) {
        _vA.set(kf.position[0], kf.position[1], kf.position[2]);
        if (pWQInv) _vA.applyQuaternion(pWQInv);
        bone.position.copy(restPos).add(_vA);
      }
      _qA.set(kf.quaternion[0], kf.quaternion[1], kf.quaternion[2], kf.quaternion[3]);
      if (pWQ && pWQInv) {
        _qA.premultiply(pWQInv).multiply(pWQ);
      }
      if (restQuat) bone.quaternion.copy(_qA).multiply(restQuat);
      else bone.quaternion.copy(_qA);
      continue;
    }

    if (frame >= keyframes[hiMax].frame) {
      track.lastIdx = Math.max(0, hiMax - 1);
      const kf = keyframes[hiMax];
      if (canTranslate && restPos) {
        _vA.set(kf.position[0], kf.position[1], kf.position[2]);
        if (pWQInv) _vA.applyQuaternion(pWQInv);
        bone.position.copy(restPos).add(_vA);
      }
      _qA.set(kf.quaternion[0], kf.quaternion[1], kf.quaternion[2], kf.quaternion[3]);
      if (pWQ && pWQInv) {
        _qA.premultiply(pWQInv).multiply(pWQ);
      }
      if (restQuat) bone.quaternion.copy(_qA).multiply(restQuat);
      else bone.quaternion.copy(_qA);
      continue;
    }

    let lo = track.lastIdx;
    if (lo >= hiMax) lo = hiMax - 1;
    if (lo < 0) lo = 0;

    // Fast O(1) sequential frame advance check
    if (frame < keyframes[lo].frame) {
      // Looped or scrubbed backward: binary search
      lo = 0;
      let hi = hiMax;
      while (lo + 1 < hi) {
        const mid = (lo + hi) >> 1;
        if (keyframes[mid].frame <= frame) lo = mid;
        else hi = mid;
      }
    } else if (frame > keyframes[lo + 1].frame) {
      // Step forward up to 4 keys linearly, otherwise binary search
      if (lo + 5 < hiMax && frame <= keyframes[lo + 5].frame) {
        while (lo + 1 < hiMax && keyframes[lo + 1].frame <= frame) lo++;
      } else {
        let hi = hiMax;
        while (lo + 1 < hi) {
          const mid = (lo + hi) >> 1;
          if (keyframes[mid].frame <= frame) lo = mid;
          else hi = mid;
        }
      }
    }

    track.lastIdx = lo;
    const k0 = keyframes[lo];
    const k1 = keyframes[lo + 1];
    const span = k1.frame - k0.frame;
    const t = span > 1e-5 ? THREE.MathUtils.clamp((frame - k0.frame) / span, 0, 1) : 0;

    if (canTranslate && restPos) {
      _vA.set(
        k0.position[0] + (k1.position[0] - k0.position[0]) * t,
        k0.position[1] + (k1.position[1] - k0.position[1]) * t,
        k0.position[2] + (k1.position[2] - k0.position[2]) * t
      );
      if (pWQInv) _vA.applyQuaternion(pWQInv);
      bone.position.copy(restPos).add(_vA);
    }

    _qA.set(k0.quaternion[0], k0.quaternion[1], k0.quaternion[2], k0.quaternion[3]);
    _qB.set(k1.quaternion[0], k1.quaternion[1], k1.quaternion[2], k1.quaternion[3]);
    _qA.slerp(_qB, t);
    if (pWQ && pWQInv) {
      _qA.premultiply(pWQInv).multiply(pWQ);
    }
    if (restQuat) bone.quaternion.copy(_qA).multiply(restQuat);
    else bone.quaternion.copy(_qA);
  }

  const morphTracks = compiled.morphTracks;
  for (let i = 0, len = morphTracks.length; i < len; i++) {
    const track = morphTracks[i];
    const keyframes = track.keyframes;
    const hiMax = keyframes.length - 1;
    let weight = keyframes[0].weight;

    if (frame <= keyframes[0].frame) {
      track.lastIdx = 0;
    } else if (frame >= keyframes[hiMax].frame) {
      track.lastIdx = Math.max(0, hiMax - 1);
      weight = keyframes[hiMax].weight;
    } else {
      let lo = track.lastIdx;
      if (lo >= hiMax) lo = hiMax - 1;
      if (lo < 0) lo = 0;

      if (frame < keyframes[lo].frame) {
        lo = 0;
        let hi = hiMax;
        while (lo + 1 < hi) {
          const mid = (lo + hi) >> 1;
          if (keyframes[mid].frame <= frame) lo = mid;
          else hi = mid;
        }
      } else if (frame > keyframes[lo + 1].frame) {
        if (lo + 5 < hiMax && frame <= keyframes[lo + 5].frame) {
          while (lo + 1 < hiMax && keyframes[lo + 1].frame <= frame) lo++;
        } else {
          let hi = hiMax;
          while (lo + 1 < hi) {
            const mid = (lo + hi) >> 1;
            if (keyframes[mid].frame <= frame) lo = mid;
            else hi = mid;
          }
        }
      }
      track.lastIdx = lo;
      const k0 = keyframes[lo];
      const k1 = keyframes[lo + 1];
      const span = k1.frame - k0.frame;
      const t = span > 1e-5 ? (frame - k0.frame) / span : 0;
      weight = k0.weight + (k1.weight - k0.weight) * t;
    }

    const targets = track.targets;
    for (let j = 0, tLen = targets.length; j < tLen; j++) {
      const tgt = targets[j];
      tgt.influences[tgt.index] = weight;
    }
  }
}

export function evaluateVMDAtTime(
  vmd: ParsedVMD,
  timeSeconds: number,
  bonesByName: Map<string, THREE.Bone>,
  restPositions: Map<THREE.Bone, THREE.Vector3>,
  restQuaternions: Map<THREE.Bone, THREE.Quaternion>,
  skinnedMeshes: THREE.SkinnedMesh[],
  movableBones?: Set<THREE.Bone>,
  ikLinkBones?: Set<THREE.Bone>
) {
  const frame = (timeSeconds % vmd.duration) * 30;

  vmd.boneFrames.forEach((keyframes, boneName) => {
    const bone = resolveBoneByVMDName(bonesByName, boneName);
    if (!bone || keyframes.length === 0) return;

    const canTranslate =
      !isFixedSocketLimbJoint(bone.name) &&
      (movableBones ? movableBones.has(bone) : isDefaultMovableBoneName(bone.name));
    const restPos = restPositions.get(bone);
    const restQuat = restQuaternions.get(bone);

    // Binary search surrounding keyframes
    let lo = 0;
    let hi = keyframes.length - 1;
    if (frame <= keyframes[0].frame) {
      const kf = keyframes[0];
      if (canTranslate && restPos) {
        bone.position.set(restPos.x + kf.position[0], restPos.y + kf.position[1], restPos.z + kf.position[2]);
      }
      _qA.set(kf.quaternion[0], kf.quaternion[1], kf.quaternion[2], kf.quaternion[3]);
      if (restQuat) bone.quaternion.copy(restQuat).multiply(_qA);
      else bone.quaternion.copy(_qA);
      return;
    }
    if (frame >= keyframes[hi].frame) {
      const kf = keyframes[hi];
      if (canTranslate && restPos) {
        bone.position.set(restPos.x + kf.position[0], restPos.y + kf.position[1], restPos.z + kf.position[2]);
      }
      _qA.set(kf.quaternion[0], kf.quaternion[1], kf.quaternion[2], kf.quaternion[3]);
      if (restQuat) bone.quaternion.copy(restQuat).multiply(_qA);
      else bone.quaternion.copy(_qA);
      return;
    }

    while (lo + 1 < hi) {
      const mid = (lo + hi) >> 1;
      if (keyframes[mid].frame <= frame) lo = mid;
      else hi = mid;
    }

    const k0 = keyframes[lo];
    const k1 = keyframes[hi];
    const span = Math.max(1e-5, k1.frame - k0.frame);
    const t = THREE.MathUtils.clamp((frame - k0.frame) / span, 0, 1);

    if (canTranslate && restPos) {
      _vA.set(k0.position[0], k0.position[1], k0.position[2]);
      _vB.set(k1.position[0], k1.position[1], k1.position[2]);
      _vA.lerp(_vB, t);
      bone.position.copy(restPos).add(_vA);
    }

    _qA.set(k0.quaternion[0], k0.quaternion[1], k0.quaternion[2], k0.quaternion[3]);
    _qB.set(k1.quaternion[0], k1.quaternion[1], k1.quaternion[2], k1.quaternion[3]);
    _qA.slerp(_qB, t);
    if (restQuat) bone.quaternion.copy(restQuat).multiply(_qA);
    else bone.quaternion.copy(_qA);
  });

  // Morph targets
  vmd.morphFrames.forEach((keyframes, morphName) => {
    if (keyframes.length === 0) return;
    let lo = 0;
    let hi = keyframes.length - 1;
    let weight = keyframes[0].weight;

    if (frame >= keyframes[hi].frame) {
      weight = keyframes[hi].weight;
    } else if (frame > keyframes[0].frame) {
      while (lo + 1 < hi) {
        const mid = (lo + hi) >> 1;
        if (keyframes[mid].frame <= frame) lo = mid;
        else hi = mid;
      }
      const k0 = keyframes[lo];
      const k1 = keyframes[hi];
      const t = (frame - k0.frame) / Math.max(1e-5, k1.frame - k0.frame);
      weight = THREE.MathUtils.lerp(k0.weight, k1.weight, t);
    }

    for (const mesh of skinnedMeshes) {
      if (mesh.morphTargetDictionary && mesh.morphTargetInfluences) {
        const idx = mesh.morphTargetDictionary[morphName];
        if (idx !== undefined) {
          mesh.morphTargetInfluences[idx] = weight;
        }
      }
    }
  });
}

export function evaluateVMDCameraAtTime(
  vmd: ParsedVMD,
  timeSeconds: number,
  camera: THREE.PerspectiveCamera,
  targetOut: THREE.Vector3
) {
  const frames = vmd.cameraFrames;
  if (frames.length === 0) return;

  const frame = (timeSeconds % vmd.duration) * 30;
  let lo = 0;
  let hi = frames.length - 1;

  let dist = frames[0].distance;
  let fov = frames[0].fov;
  let rx = frames[0].rotation[0];
  let ry = frames[0].rotation[1];
  let rz = frames[0].rotation[2];
  targetOut.set(frames[0].position[0], frames[0].position[1], frames[0].position[2]);

  if (frame >= frames[hi].frame) {
    const k = frames[hi];
    dist = k.distance;
    fov = k.fov;
    rx = k.rotation[0];
    ry = k.rotation[1];
    rz = k.rotation[2];
    targetOut.set(k.position[0], k.position[1], k.position[2]);
  } else if (frame > frames[0].frame) {
    while (lo + 1 < hi) {
      const mid = (lo + hi) >> 1;
      if (frames[mid].frame <= frame) lo = mid;
      else hi = mid;
    }
    const k0 = frames[lo];
    const k1 = frames[hi];
    const t = THREE.MathUtils.clamp((frame - k0.frame) / Math.max(1e-5, k1.frame - k0.frame), 0, 1);
    targetOut.set(
      THREE.MathUtils.lerp(k0.position[0], k1.position[0], t),
      THREE.MathUtils.lerp(k0.position[1], k1.position[1], t),
      THREE.MathUtils.lerp(k0.position[2], k1.position[2], t)
    );
    dist = THREE.MathUtils.lerp(k0.distance, k1.distance, t);
    fov = THREE.MathUtils.lerp(k0.fov, k1.fov, t);
    rx = THREE.MathUtils.lerp(k0.rotation[0], k1.rotation[0], t);
    ry = THREE.MathUtils.lerp(k0.rotation[1], k1.rotation[1], t);
    rz = THREE.MathUtils.lerp(k0.rotation[2], k1.rotation[2], t);
  }

  // Convert MMD camera distance & Euler to Three.js camera position
  const safeDist = Number.isFinite(dist) ? THREE.MathUtils.clamp(Math.abs(dist), 0.25, 24) : 3.2;
  _eulerCam.set(
    Number.isFinite(rx) ? -rx : 0,
    Number.isFinite(ry) ? ry : 0,
    Number.isFinite(rz) ? rz : 0,
    'YXZ'
  );
  _camOffset.set(0, 0, safeDist).applyEuler(_eulerCam);
  camera.position.copy(targetOut).add(_camOffset);
  camera.lookAt(targetOut);
  const safeFov = Number.isFinite(fov) ? THREE.MathUtils.clamp(fov, 15, 100) : 40;
  if (Math.abs(camera.fov - safeFov) > 0.25) {
    camera.fov = safeFov;
    camera.updateProjectionMatrix();
  }
}

// Generate Built-In Studio VMD Motions (with Camera Motion)
export function createBuiltinDanceVMD(
  preset: BuiltinMotionPreset
): ParsedVMD {
  const fps = 30;
  const duration = 8.0;
  const totalFrames = fps * duration;

  const boneFrames = new Map<string, VMDBoneKeyframe[]>();
  const cameraFrames: VMDCameraKeyframe[] = [];

  const pushBone = (
    name: string,
    frame: number,
    pos: [number, number, number],
    rx: number,
    ry: number,
    rz: number
  ) => {
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'XYZ'));
    let arr = boneFrames.get(name);
    if (!arr) {
      arr = [];
      boneFrames.set(name, arr);
    }
    arr.push({ boneName: name, frame, position: pos, quaternion: [q.x, q.y, q.z, q.w] });
  };

  for (let f = 0; f <= totalFrames; f += 2) {
    const t = f / fps;
    const beat = t * Math.PI * 2.0; // Seamless 120 BPM 8-second loop

    if (preset === 'model_walk') {
      // 01. Seductive Runway Model Walk — clean thigh clearance + wide arms swaying front & back
      const stride = Math.sin(beat);
      const liftPhase = Math.cos(beat);
      const hipDropY = -0.032 + Math.abs(liftPhase) * 0.026;
      // Shift weight gently over the planted stance leg (-liftPhase) without collapsing hip separation
      const hipSwayX = -liftPhase * 0.024;
      // Pop the stance hip UP and drop the swinging hip gently (capped so thighs never tilt together)
      const hipRoll = -liftPhase * 0.14;
      // Forward leg's hip reaches slightly forward (ry < 0 pushes +X left hip toward +Z)
      const hipYaw = -stride * 0.18;

      pushBone('センター', f, [hipSwayX, hipDropY, 0], 0, 0, 0);
      pushBone('腰', f, [0, 0, 0], 0.045 + Math.sin(beat * 2) * 0.025, hipYaw, hipRoll);
      pushBone('下半身', f, [0, 0, 0], 0, hipYaw * 0.35, hipRoll * 0.18);
      pushBone('上半身', f, [0, 0, 0], -0.04, -hipYaw * 0.88, -hipRoll * 0.85);
      pushBone('上半身2', f, [0, 0, 0], -0.03 + Math.sin(beat * 2) * 0.025, hipYaw * 0.22, -hipRoll * 0.22);
      pushBone('頭', f, [0, 0, 0], 0.04, -hipYaw * 0.36, -hipRoll * 0.15);

      // Arms angled far away from torso (abducted wide) swinging smoothly front (+Z) and back (-Z) via ry
      const armSwingY = stride * 0.46;
      pushBone('左肩', f, [0, 0, 0], 0, armSwingY * 0.18, -0.06);
      pushBone('右肩', f, [0, 0, 0], 0, armSwingY * 0.18, 0.06);
      pushBone('左腕', f, [0, 0, 0], 0.06, armSwingY, -0.28 + Math.cos(beat * 2) * 0.05);
      pushBone('右腕', f, [0, 0, 0], 0.06, armSwingY, 0.28 - Math.cos(beat * 2) * 0.05);
      pushBone('左ひじ', f, [0, 0, 0], 0, -0.18 - Math.max(0, -stride) * 0.14, -0.10);
      pushBone('右ひじ', f, [0, 0, 0], 0, 0.18 + Math.max(0, stride) * 0.14, 0.10);
      pushBone('左手首', f, [0, 0, 0], 0, 0.10 * liftPhase, -0.12);
      pushBone('右手首', f, [0, 0, 0], 0, -0.10 * liftPhase, 0.12);

      // Clean Foot IK stride with slight outward passing offset relative to restPos (+0.09 / -0.09)
      const stepL = Math.max(0, liftPhase);
      const stepR = Math.max(0, -liftPhase);
      const passOffsetL = stepL * 0.018;
      const passOffsetR = -stepR * 0.018;
      pushBone('左足ＩＫ', f, [passOffsetL, stepL * 0.085, stride * 0.19], 0, 0, 0);
      pushBone('右足ＩＫ', f, [passOffsetR, stepR * 0.085, -stride * 0.19], 0, 0, 0);

      cameraFrames.push({
        frame: f,
        distance: 2.6 + Math.sin(beat * 0.25) * 0.26,
        position: [hipSwayX * 0.35, 0.94 + hipDropY * 0.35, 0],
        rotation: [0.06 + Math.sin(beat * 0.25) * 0.05, Math.sin(beat * 0.25) * 0.44, 0],
        fov: 38,
        perspective: true,
      });
    } else {
      // 02. Twerk Dance — low wide athletic squat with snappy double-beat pelvis/hip pop
      const doubleBeat = beat * 2.0;
      const pop = Math.tanh(Math.sin(doubleBeat) * 2.1);
      const cheekRoll = Math.sin(beat) * 0.13;
      const squatBounceY = -0.165 + Math.max(0, pop) * 0.032;

      pushBone('センター', f, [Math.sin(beat) * 0.025, squatBounceY, -0.04], 0, 0, 0);
      pushBone('腰', f, [0, 0, 0], 0.15 + pop * 0.36, Math.sin(beat) * 0.08, cheekRoll);
      pushBone('下半身', f, [0, 0, 0], 0.10 + pop * 0.22, 0, cheekRoll * 0.4);
      pushBone('上半身', f, [0, 0, 0], 0.44 - pop * 0.15, 0, -cheekRoll * 0.45);
      pushBone('上半身2', f, [0, 0, 0], 0.18 - pop * 0.08, 0, -cheekRoll * 0.25);
      pushBone('頭', f, [0, 0, 0], -0.42 + pop * 0.06, Math.sin(beat * 0.5) * 0.12, 0);

      // Hands braced downward & forward past outer thighs toward knees
      pushBone('左腕', f, [0, 0, 0], 0.22, -0.28, -0.68);
      pushBone('右腕', f, [0, 0, 0], 0.22, 0.28, 0.68);
      pushBone('左ひじ', f, [0, 0, 0], 0, -0.35, -0.15);
      pushBone('右ひじ', f, [0, 0, 0], 0, 0.35, 0.15);

      // Wide planted squat stance relative to Foot IK restPos
      pushBone('左足ＩＫ', f, [0.035, 0, 0.03], 0, 0.18, 0);
      pushBone('右足ＩＫ', f, [-0.035, 0, 0.03], 0, -0.18, 0);

      cameraFrames.push({
        frame: f,
        distance: 2.35,
        position: [0, 0.78 + squatBounceY * 0.35, 0],
        rotation: [0.14, Math.PI * 0.82 + Math.sin(beat * 0.25) * 0.32, 0],
        fov: 40,
        perspective: true,
      });
    }
  }

  const labelMap: Record<BuiltinMotionPreset, string> = {
    model_walk: '01. Seductive Model Walk',
    twerk: '02. Twerk Hip Pop',
  };

  return {
    id: `builtin_${preset}`,
    name: labelMap[preset],
    modelName: 'Studio Character',
    builtinPreset: preset,
    duration,
    boneFrames,
    morphFrames: new Map(),
    cameraFrames,
    hasCamera: true,
    hasFootIKMotion: true,
  };
}
