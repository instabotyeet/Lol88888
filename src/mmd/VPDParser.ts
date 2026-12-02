import * as THREE from 'three';
import { BonePoseOffset, ParsedVPD } from '../types';

const utf8FatalDecoder = new TextDecoder('utf-8', { fatal: true });
const shiftJisDecoder = new TextDecoder('shift-jis', { fatal: false });

function decodeVPDText(input: ArrayBuffer | string): string {
  if (typeof input === 'string') return input;
  const bytes = new Uint8Array(input);
  try {
    return utf8FatalDecoder.decode(bytes);
  } catch {
    return shiftJisDecoder.decode(bytes);
  }
}

export function parseVPD(input: ArrayBuffer | string, fileName: string): ParsedVPD {
  const raw = decodeVPDText(input);
  const lines = raw
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((l) => l.replace(/\/\/.*$/, '').trim())
    .filter((l) => l.length > 0);

  if (lines.length === 0 || !lines[0].toLowerCase().includes('vocaloid pose data')) {
    throw new Error(`Invalid VPD pose file: ${fileName}`);
  }

  let modelName = 'MMD Model';
  if (lines[1] && lines[1].includes('.osm')) {
    modelName = lines[1].split(';')[0].replace(/\.osm$/i, '').trim() || modelName;
  }

  const bonePoses: ParsedVPD['bonePoses'] = [];
  const morphs: ParsedVPD['morphs'] = [];

  // Match Bone{idx}{name pos; quat;} blocks and Morph{idx}{name weight;} blocks across full text
  const cleanedText = raw
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((l) => l.replace(/\/\/.*$/, '').trim())
    .join('\n');

  const boneBlockRe = /Bone\d+\s*\{([^}]*)\}/gi;
  let bMatch: RegExpExecArray | null;
  while ((bMatch = boneBlockRe.exec(cleanedText)) !== null) {
    const body = bMatch[1]
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);
    if (body.length < 3) continue;

    const boneName = body[0].replace(/;$/, '').trim();
    const posNums = body[1]
      .replace(/;$/, '')
      .split(',')
      .map((v) => parseFloat(v.trim()));
    const quatNums = body[2]
      .replace(/;$/, '')
      .split(',')
      .map((v) => parseFloat(v.trim()));

    if (posNums.length < 3 || quatNums.length < 4) continue;

    const px = Number.isFinite(posNums[0]) ? posNums[0] * 0.08 : 0;
    const py = Number.isFinite(posNums[1]) ? posNums[1] * 0.08 : 0;
    const pz = Number.isFinite(posNums[2]) ? -posNums[2] * 0.08 : 0;

    // VPD uses MMD left-handed coordinate space (same Z-flip as VMD)
    let qx = Number.isFinite(quatNums[0]) ? -quatNums[0] : 0;
    let qy = Number.isFinite(quatNums[1]) ? -quatNums[1] : 0;
    let qz = Number.isFinite(quatNums[2]) ? quatNums[2] : 0;
    let qw = Number.isFinite(quatNums[3]) ? quatNums[3] : 1;

    const lenSq = qx * qx + qy * qy + qz * qz + qw * qw;
    if (lenSq < 1e-8) {
      qx = 0;
      qy = 0;
      qz = 0;
      qw = 1;
    } else {
      const invLen = 1 / Math.sqrt(lenSq);
      qx *= invLen;
      qy *= invLen;
      qz *= invLen;
      qw *= invLen;
    }

    bonePoses.push({
      boneName,
      position: [px, py, pz],
      quaternion: [qx, qy, qz, qw],
    });
  }

  const morphBlockRe = /Morph\d+\s*\{([^}]*)\}/gi;
  let mMatch: RegExpExecArray | null;
  while ((mMatch = morphBlockRe.exec(cleanedText)) !== null) {
    const body = mMatch[1]
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);
    if (body.length < 2) continue;
    const morphName = body[0].replace(/;$/, '').trim();
    const weight = parseFloat(body[1].replace(/;$/, '').trim());
    if (morphName && Number.isFinite(weight)) {
      morphs.push({ morphName, weight: THREE.MathUtils.clamp(weight, 0, 1) });
    }
  }

  return {
    name: fileName.replace(/\.vpd$/i, ''),
    modelName,
    bonePoses,
    morphs,
  };
}

const _invRestQ = new THREE.Quaternion();
const _deltaQ = new THREE.Quaternion();
const _parentC = new THREE.Quaternion();
const _parentCInv = new THREE.Quaternion();

export function serializeVPD(
  modelName: string,
  bones: THREE.Bone[],
  restPositions: Map<THREE.Bone, THREE.Vector3>,
  restQuaternions: Map<THREE.Bone, THREE.Quaternion>,
  poseOverrides?: Map<string, BonePoseOffset>,
  morphOverrides?: Map<string, number>
): string {
  const boneLines: string[] = [];
  let boneIdx = 0;

  for (const bone of bones) {
    const restPos = restPositions.get(bone);
    const restQuat = restQuaternions.get(bone);
    if (!restPos || !restQuat) continue;

    _invRestQ.copy(restQuat).invert();
    _deltaQ.copy(bone.quaternion).multiply(_invRestQ);

    // If VRM bone has parent world space conjugation, transform delta back into root MMD space
    const cRaw = bone.userData?.vrmParentWorldQuat as THREE.Quaternion | undefined;
    if (cRaw) {
      _parentC.copy(cRaw);
      _parentCInv.copy(cRaw).invert();
      _deltaQ.premultiply(_parentC).multiply(_parentCInv);
    }
    _deltaQ.normalize();

    const dx = bone.position.x - restPos.x;
    const dy = bone.position.y - restPos.y;
    const dz = bone.position.z - restPos.z;

    const isZeroPos = Math.abs(dx) < 1e-4 && Math.abs(dy) < 1e-4 && Math.abs(dz) < 1e-4;
    const isZeroRot = Math.abs(_deltaQ.x) < 1e-4 && Math.abs(_deltaQ.y) < 1e-4 && Math.abs(_deltaQ.z) < 1e-4;
    const hasManualOverride = poseOverrides ? poseOverrides.has(bone.name) : false;

    if (isZeroPos && isZeroRot && !hasManualOverride) continue;

    const vpdX = (dx / 0.08).toFixed(6);
    const vpdY = (dy / 0.08).toFixed(6);
    const vpdZ = (-dz / 0.08).toFixed(6);

    const vpdQx = (-_deltaQ.x).toFixed(6);
    const vpdQy = (-_deltaQ.y).toFixed(6);
    const vpdQz = _deltaQ.z.toFixed(6);
    const vpdQw = _deltaQ.w.toFixed(6);

    boneLines.push(
      `Bone${boneIdx}{${bone.name}\n  ${vpdX},${vpdY},${vpdZ};\t\t\t\t// trans x,y,z\n  ${vpdQx},${vpdQy},${vpdQz},${vpdQw};\t\t// Quaternion\n}\n`
    );
    boneIdx++;
  }

  const morphLines: string[] = [];
  if (morphOverrides) {
    let mIdx = 0;
    morphOverrides.forEach((weight, morphName) => {
      if (Math.abs(weight) > 1e-4) {
        morphLines.push(`Morph${mIdx}{${morphName}\n  ${weight.toFixed(6)};\n}\n`);
        mIdx++;
      }
    });
  }

  const safeOsm = (modelName || 'Model').replace(/[;\r\n]/g, '_');
  return [
    'Vocaloid Pose Data file',
    '',
    `${safeOsm}.osm;\t\t// Model name`,
    `${boneIdx};\t\t\t\t// Total pose bones`,
    '',
    ...boneLines,
    ...morphLines,
  ].join('\n');
}
