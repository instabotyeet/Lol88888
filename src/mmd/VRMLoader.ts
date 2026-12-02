import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { LoadedMMDModel, ModelAnatomyBounds, ModelPartInfo, PMXIKData } from '../types';
import { classifyPartCategory, translateMMDName } from './AutoTranslator';
import { createMMDShaderMaterial, JiggleShaderUniforms } from './ShaderLibrary';

export function isClothFlutterMaterialName(rawName: string, englishName: string): boolean {
  const combined = `${rawName} ${englishName}`.toLowerCase();
  if (/skin|body|face|eye|iris|brow|mouth|teeth|tongue|lash|blush|sclera|肌|顔|皮膚|素体/i.test(combined)) {
    return false;
  }
  return /skirt|cape|cloak|mantle|scarf|ribbon|veil|frill|lace|hair|twin.?tail|ponytail|bangs|tail|dress|apron|sash|sleeve|furisode|coat|jacket|スカート|髪|リボン|ドレス|マント|ケープ|袖|裾|尻尾|裙|发|蝴蝶结/.test(
    combined
  );
}

// Standard VRM Humanoid Bone Name -> MMD Canonical Bone Name
const VRM_TO_MMD_BONE_MAP: Record<string, string> = {
  hips: '腰',
  spine: '上半身',
  chest: '上半身2',
  upperChest: '上半身2',
  neck: '首',
  head: '頭',
  leftEye: '左目',
  rightEye: '右目',
  leftShoulder: '左肩',
  leftUpperArm: '左腕',
  leftLowerArm: '左ひじ',
  leftHand: '左手首',
  rightShoulder: '右肩',
  rightUpperArm: '右腕',
  rightLowerArm: '右ひじ',
  rightHand: '右手首',
  leftUpperLeg: '左足',
  leftLowerLeg: '左ひざ',
  leftFoot: '左足首',
  leftToes: '左つま先',
  rightUpperLeg: '右足',
  rightLowerLeg: '右ひざ',
  rightFoot: '右足首',
  rightToes: '右つま先',
  leftThumbProximal: '左親指０',
  leftThumbIntermediate: '左親指１',
  leftThumbMetacarpal: '左親指０',
  leftThumbDistal: '左親指２',
  leftIndexProximal: '左人指１',
  leftIndexIntermediate: '左人指２',
  leftIndexDistal: '左人指３',
  leftMiddleProximal: '左中指１',
  leftMiddleIntermediate: '左中指２',
  leftMiddleDistal: '左中指３',
  leftRingProximal: '左薬指１',
  leftRingIntermediate: '左薬指２',
  leftRingDistal: '左薬指３',
  leftLittleProximal: '左小指１',
  leftLittleIntermediate: '左小指２',
  leftLittleDistal: '左小指３',
  rightThumbProximal: '右親指０',
  rightThumbIntermediate: '右親指１',
  rightThumbMetacarpal: '右親指０',
  rightThumbDistal: '右親指２',
  rightIndexProximal: '右人指１',
  rightIndexIntermediate: '右人指２',
  rightIndexDistal: '右人指３',
  rightMiddleProximal: '右中指１',
  rightMiddleIntermediate: '右中指２',
  rightMiddleDistal: '右中指３',
  rightRingProximal: '右薬指１',
  rightRingIntermediate: '右薬指２',
  rightRingDistal: '右薬指３',
  rightLittleProximal: '右小指１',
  rightLittleIntermediate: '右小指２',
  rightLittleDistal: '右小指３',
};

const VRM_MORPH_TO_MMD: Record<string, string[]> = {
  blink: ['まばたき'],
  blink_l: ['ウィンク', 'ウィンク２'],
  blink_r: ['ウィンク右', 'ウィンク２右'],
  blinkleft: ['ウィンク', 'ウィンク２'],
  blinkright: ['ウィンク右', 'ウィンク２右'],
  a: ['あ'],
  aa: ['あ'],
  i: ['い'],
  ih: ['い'],
  u: ['う'],
  ou: ['う'],
  e: ['え'],
  ee: ['え'],
  o: ['お'],
  oh: ['お'],
  joy: ['にこり', '笑い'],
  fun: ['笑い'],
  happy: ['にこり', '笑い'],
  angry: ['怒り'],
  sorrow: ['悲しい'],
  sad: ['悲しい'],
  surprised: ['びっくり'],
};

const _tmpV3A = new THREE.Vector3();
const _tmpV3B = new THREE.Vector3();
const _tmpQ1 = new THREE.Quaternion();
const _tmpQ2 = new THREE.Quaternion();
const _tmpQ3 = new THREE.Quaternion();
const _rootInvQ = new THREE.Quaternion();

function computeVRMAnatomyFromBones(
  bones: THREE.Bone[],
  root: THREE.Group,
  minY: number,
  height: number
): ModelAnatomyBounds {
  const rootPos = (b: THREE.Bone | undefined): THREE.Vector3 | null => {
    if (!b) return null;
    b.getWorldPosition(_tmpV3A);
    root.worldToLocal(_tmpV3A);
    return _tmpV3A.clone();
  };

  const find = (re: RegExp) => bones.find((b) => re.test(b.name.trim()));
  const breastL = rootPos(find(/左胸|左乳|breast.*l|bust.*l/i));
  const breastR = rootPos(find(/右胸|右乳|breast.*r|bust.*r/i));
  const upperChest = rootPos(find(/^上半身2$/)) || rootPos(find(/^上半身$/));
  const gluteL = rootPos(find(/左尻|左臀|glute.*l/i));
  const gluteR = rootPos(find(/右尻|右臀|glute.*r/i));
  const lowerBody = rootPos(find(/^下半身$/)) || rootPos(find(/^腰$/));
  const thighL = rootPos(find(/^左足$/));
  const thighR = rootPos(find(/^右足$/));
  const kneeL = rootPos(find(/^左ひざ$/));
  const kneeR = rootPos(find(/^右ひざ$/));

  const chestCenterY = breastL?.y ?? breastR?.y ?? (upperChest ? upperChest.y + height * 0.04 : minY + height * 0.72);
  const chestCenterZ = breastL?.z ?? breastR?.z ?? height * 0.044;
  const chestHalfX =
    breastL && breastR ? Math.max(0.03 * height, Math.abs(breastL.x - breastR.x) * 0.5) : height * 0.042;

  const hipCenterY = gluteL?.y ?? gluteR?.y ?? (lowerBody ? lowerBody.y - height * 0.03 : minY + height * 0.50);
  const hipCenterZ = gluteL?.z ?? gluteR?.z ?? -height * 0.029;
  const hipHalfX =
    gluteL && gluteR ? Math.max(0.03 * height, Math.abs(gluteL.x - gluteR.x) * 0.5) : height * 0.041;

  const thighTopY = thighL?.y ?? thighR?.y ?? (lowerBody ? lowerBody.y - height * 0.04 : minY + height * 0.49);
  const kneeY = kneeL?.y ?? kneeR?.y ?? (minY + height * 0.25);
  const thighHalfX =
    thighL && thighR ? Math.max(0.035 * height, Math.abs(thighL.x - thighR.x) * 0.5) : height * 0.054;
  const thighCenterZ = thighL?.z ?? thighR?.z ?? 0;

  return {
    minY,
    chestCenterY,
    chestCenterZ,
    chestHalfX,
    hipCenterY,
    hipCenterZ,
    hipHalfX,
    thighTopY,
    kneeY,
    thighHalfX,
    thighCenterZ,
  };
}

export async function loadVRMModel(
  buffer: ArrayBuffer,
  fileName: string,
  uniforms: JiggleShaderUniforms
): Promise<LoadedMMDModel> {
  const loader = new GLTFLoader();

  const gltf = await new Promise<any>((resolve, reject) => {
    loader.parse(buffer, '', resolve, reject);
  });

  const parserJson = gltf.parser?.json || {};
  const vrm0 = parserJson.extensions?.VRM;
  const vrm1 = parserJson.extensions?.VRMC_vrm;
  const isVRM0 = Boolean(vrm0) && !vrm1;

  const modelTitle =
    vrm1?.meta?.name ||
    vrm0?.meta?.title ||
    fileName.replace(/\.(vrm|glb|gltf)$/i, '');

  const root = new THREE.Group();
  root.name = modelTitle;

  const centerBone = new THREE.Bone();
  centerBone.name = 'センター';

  const orientPivot = new THREE.Group();
  orientPivot.name = 'vrm_orient_pivot';
  if (isVRM0) {
    // VRM 0.x models face -Z; rotate 180 deg around Y to match MMD +Z facing
    orientPivot.rotation.y = Math.PI;
  }

  root.add(centerBone);
  centerBone.add(orientPivot);
  orientPivot.add(gltf.scene);

  // Resolve Humanoid Bone Mapping -> canonical MMD bone names
  const humanoidBoneByMmd = new Map<string, THREE.Bone>();
  const resolvedNodeMap = new Map<string, number>();

  if (vrm0?.humanoid?.humanBones && Array.isArray(vrm0.humanoid.humanBones)) {
    for (const entry of vrm0.humanoid.humanBones) {
      if (entry.bone && typeof entry.node === 'number') {
        resolvedNodeMap.set(entry.bone, entry.node);
      }
    }
  } else if (vrm1?.humanoid?.humanBones && typeof vrm1.humanoid.humanBones === 'object') {
    for (const [boneKey, val] of Object.entries(vrm1.humanoid.humanBones as Record<string, { node?: number }>)) {
      if (val && typeof val.node === 'number') {
        resolvedNodeMap.set(boneKey, val.node);
      }
    }
  }

  const hasChest = resolvedNodeMap.has('chest');
  const hasUpperChest = resolvedNodeMap.has('upperChest');

  await Promise.all(
    Array.from(resolvedNodeMap.entries()).map(async ([vrmBoneKey, nodeIdx]) => {
      try {
        const obj = await gltf.parser.getDependency('node', nodeIdx);
        if (!obj || !(obj as THREE.Bone).isBone) return;
        const bone = obj as THREE.Bone;
        let mmdName = VRM_TO_MMD_BONE_MAP[vrmBoneKey];
        if (vrmBoneKey === 'chest' && hasChest && hasUpperChest) {
          mmdName = '上半身_chest'; // keep spine as 上半身 & upperChest as 上半身2
        }
        if (mmdName) {
          bone.userData.vrmHumanKey = vrmBoneKey;
          bone.userData.rawName = bone.name;
          if (!humanoidBoneByMmd.has(mmdName)) {
            bone.name = mmdName;
            humanoidBoneByMmd.set(mmdName, bone);
          }
        }
      } catch {
        // Ignore missing node dependency cleanly
      }
    })
  );

  // Convert Materials to Custom 60FPS MMD Shader Materials + Extract Parts & Morph Aliases
  const skinnedMeshes: THREE.SkinnedMesh[] = [];
  const allBonesSet = new Set<THREE.Bone>();
  const modelParts: ModelPartInfo[] = [];
  const originalMaterials = new Map<THREE.Material, any>();
  const morphNamesSet = new Set<string>();
  let totalVertices = 0;
  let totalMaterialSlots = 0;

  // Map VRM BlendShape expressions onto SkinnedMesh morphTargetDictionary MMD names
  const applyMorphAliases = (mesh: THREE.SkinnedMesh) => {
    const dict = mesh.morphTargetDictionary;
    if (!dict) return;
    for (const [key, idx] of Object.entries(dict)) {
      morphNamesSet.add(key);
      const lower = key.toLowerCase().replace(/[\s_-]+/g, '');
      for (const [vrmKey, mmdAliases] of Object.entries(VRM_MORPH_TO_MMD)) {
        if (lower === vrmKey || lower.includes(vrmKey)) {
          for (const alias of mmdAliases) {
            if (dict[alias] === undefined) {
              dict[alias] = idx;
              morphNamesSet.add(alias);
            }
          }
        }
      }
      if (/blink|close/i.test(lower) && !/left|right|_l|_r/i.test(lower) && dict['まばたき'] === undefined) {
        dict['まばたき'] = idx;
        morphNamesSet.add('まばたき');
      }
    }
  };

  gltf.scene.traverse((obj: THREE.Object3D) => {
    if ((obj as THREE.Bone).isBone) {
      allBonesSet.add(obj as THREE.Bone);
    }

    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;

    const sk = mesh as THREE.SkinnedMesh;
    const meshIndex = sk.isSkinnedMesh ? skinnedMeshes.length : 0;
    if (sk.isSkinnedMesh) {
      sk.castShadow = true;
      sk.receiveShadow = false;
      sk.frustumCulled = false;
      skinnedMeshes.push(sk);
      applyMorphAliases(sk);
      if (sk.skeleton) {
        for (const b of sk.skeleton.bones) {
          allBonesSet.add(b);
        }
      }
    } else {
      mesh.castShadow = true;
      mesh.receiveShadow = false;
    }

    const posAttr = mesh.geometry?.attributes?.position;
    if (posAttr) totalVertices += posAttr.count;

    const srcMats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const newMats: THREE.Material[] = [];

    srcMats.forEach((srcMat: THREE.Material, mIdx: number) => {
      const stdSrc = srcMat as THREE.MeshStandardMaterial & { map?: THREE.Texture | null; color?: THREE.Color };
      const map = stdSrc.map || null;
      const baseColor = map
        ? new THREE.Color(1, 1, 1)
        : stdSrc.color
        ? stdSrc.color.clone()
        : new THREE.Color(1, 1, 1);

      const transparent = Boolean(srcMat.transparent) && srcMat.opacity < 0.99;
      const opacity = typeof srcMat.opacity === 'number' ? srcMat.opacity : 1;
      const alphaTest =
        typeof srcMat.alphaTest === 'number' && srcMat.alphaTest > 0
          ? srcMat.alphaTest
          : map && !transparent
          ? 0.4
          : 0.0;
      const side = srcMat.side ?? THREE.DoubleSide;

      const mat = createMMDShaderMaterial(
        baseColor,
        map,
        transparent,
        opacity,
        alphaTest,
        side,
        0.55,
        0.08,
        uniforms
      );

      const rawMatName = srcMat.name || mesh.name || `Material ${totalMaterialSlots + 1}`;
      const cleanRaw = rawMatName.replace(/\s*\(instance\)\s*/gi, '').trim() || `Part ${totalMaterialSlots + 1}`;
      const englishMatName = translateMMDName(cleanRaw, 'Outfit Part', totalMaterialSlots + 1);
      const category = classifyPartCategory(cleanRaw, englishMatName);

      if (category === 'clothing') {
        mat.userData.isCloth = true;
      }
      if (isClothFlutterMaterialName(cleanRaw, englishMatName)) {
        mat.userData.isClothFlutter = true;
      }

      if (sk.isSkinnedMesh) {
        modelParts.push({
          id: `vrm_part_${meshIndex}_${mIdx}`,
          materialIndex: mIdx,
          meshIndex,
          rawName: cleanRaw,
          name: englishMatName,
          category,
          visible: true,
        });
      }

      originalMaterials.set(mat, {
        color: baseColor.clone(),
        map,
        emissive: new THREE.Color(0, 0, 0),
        transparent,
        opacity,
        alphaTest,
        side,
        roughness: 0.55,
        metalness: 0.08,
      });

      newMats.push(mat);
      totalMaterialSlots++;
      srcMat.dispose();
    });

    mesh.material = Array.isArray(mesh.material) ? newMats : newMats[0];
  });

  // Fallback for non-VRM humanoid names if VRM JSON extension wasn't populated
  if (humanoidBoneByMmd.size === 0) {
    allBonesSet.forEach((bone) => {
      const n = bone.name.toLowerCase();
      let alias: string | null = null;
      if (/hips|pelvis/i.test(n) && !humanoidBoneByMmd.has('腰')) alias = '腰';
      else if (/spine2|upperchest|chest/i.test(n) && !humanoidBoneByMmd.has('上半身2')) alias = '上半身2';
      else if (/spine/i.test(n) && !humanoidBoneByMmd.has('上半身')) alias = '上半身';
      else if (/neck/i.test(n) && !humanoidBoneByMmd.has('首')) alias = '首';
      else if (/head/i.test(n) && !humanoidBoneByMmd.has('頭')) alias = '頭';
      else if (/(left|l_).*upperarm|leftarm/i.test(n) && !humanoidBoneByMmd.has('左腕')) alias = '左腕';
      else if (/(right|r_).*upperarm|rightarm/i.test(n) && !humanoidBoneByMmd.has('右腕')) alias = '右腕';
      else if (/(left|l_).*forearm|leftlowerarm/i.test(n) && !humanoidBoneByMmd.has('左ひじ')) alias = '左ひじ';
      else if (/(right|r_).*forearm|rightlowerarm/i.test(n) && !humanoidBoneByMmd.has('右ひじ')) alias = '右ひじ';
      else if (/(left|l_).*upleg|leftthigh|leftupperleg/i.test(n) && !humanoidBoneByMmd.has('左足')) alias = '左足';
      else if (/(right|r_).*upleg|rightthigh|rightupperleg/i.test(n) && !humanoidBoneByMmd.has('右足')) alias = '右足';
      else if (/(left|l_).*leg|leftknee|leftlowerleg/i.test(n) && !humanoidBoneByMmd.has('左ひざ')) alias = '左ひざ';
      else if (/(right|r_).*leg|rightknee|rightlowerleg/i.test(n) && !humanoidBoneByMmd.has('右ひざ')) alias = '右ひざ';
      else if (/(left|l_).*foot|leftankle/i.test(n) && !humanoidBoneByMmd.has('左足首')) alias = '左足首';
      else if (/(right|r_).*foot|rightankle/i.test(n) && !humanoidBoneByMmd.has('右足首')) alias = '右足首';
      if (alias) {
        bone.userData.rawName = bone.name;
        bone.name = alias;
        humanoidBoneByMmd.set(alias, bone);
      }
    });
  }

  // Calibrate T-Pose horizontal arms -> MMD ~38° A-pose in root space so MMD dances match naturally
  root.updateMatrixWorld(true);
  _rootInvQ.copy(root.getWorldQuaternion(_tmpQ1)).invert();

  const applyAPoseArmOffset = (armBone: THREE.Bone | undefined, elbowBone: THREE.Bone | undefined, angleRad: number) => {
    if (!armBone || !elbowBone || !armBone.parent) return;
    armBone.getWorldPosition(_tmpV3A);
    elbowBone.getWorldPosition(_tmpV3B);
    _tmpV3B.sub(_tmpV3A);
    const len = _tmpV3B.length();
    if (len < 1e-4) return;
    // Check if near horizontal T-pose
    if (Math.abs(_tmpV3B.y) < 0.35 * len) {
      armBone.parent.getWorldQuaternion(_tmpQ1);
      _tmpQ1.premultiply(_rootInvQ).normalize(); // C = parent world quat in root space
      _tmpQ2.copy(_tmpQ1).invert();
      _tmpQ3.setFromAxisAngle(_tmpV3A.set(0, 0, 1), angleRad);
      // localNew = C^-1 * R_z(angle) * C * restLocal
      armBone.quaternion.premultiply(_tmpQ1).premultiply(_tmpQ3).premultiply(_tmpQ2).normalize();
    }
  };

  applyAPoseArmOffset(humanoidBoneByMmd.get('左腕'), humanoidBoneByMmd.get('左ひじ'), -0.66);
  applyAPoseArmOffset(humanoidBoneByMmd.get('右腕'), humanoidBoneByMmd.get('右ひじ'), 0.66);

  root.updateMatrixWorld(true);

  // Measure bounding box after A-pose & orientation alignment
  const box = new THREE.Box3().setFromObject(root);
  const safeMinY = Number.isFinite(box.min.y) ? box.min.y : 0;
  const maxY = Number.isFinite(box.max.y) ? box.max.y : 1.65;
  const height = maxY > safeMinY + 0.1 ? maxY - safeMinY : 1.65;
  const baseY = -safeMinY;
  root.position.y = baseY;
  root.updateMatrixWorld(true);

  // Store root-relative parent world quaternion on each VRM bone so VMD rotations apply cleanly in MMD space
  _rootInvQ.copy(root.getWorldQuaternion(_tmpQ1)).invert();
  allBonesSet.forEach((bone) => {
    if (bone.parent) {
      bone.parent.getWorldQuaternion(_tmpQ1);
      _tmpQ1.premultiply(_rootInvQ).normalize();
      bone.userData.vrmParentWorldQuat = _tmpQ1.clone();
    } else {
      bone.userData.vrmParentWorldQuat = new THREE.Quaternion();
    }
  });

  // Append Center + Virtual Foot IK bones cleanly without shifting existing SkinnedMesh bone indices
  const bones: THREE.Bone[] = skinnedMeshes[0]?.skeleton
    ? [...skinnedMeshes[0].skeleton.bones]
    : Array.from(allBonesSet);

  allBonesSet.forEach((b) => {
    if (!bones.includes(b)) bones.push(b);
  });

  const appendUtilityBone = (bone: THREE.Bone) => {
    bones.push(bone);
    if (skinnedMeshes[0]?.skeleton) {
      skinnedMeshes[0].skeleton.bones.push(bone);
      skinnedMeshes[0].skeleton.boneInverses.push(new THREE.Matrix4());
    }
  };

  appendUtilityBone(centerBone);

  const iks: PMXIKData[] = [];
  const movableBones = new Set<THREE.Bone>([centerBone]);
  const hipBone = humanoidBoneByMmd.get('腰');
  if (hipBone) movableBones.add(hipBone);

  const buildVirtualLegIK = (
    ikName: string,
    thighName: string,
    kneeName: string,
    ankleName: string
  ) => {
    const thigh = humanoidBoneByMmd.get(thighName);
    const knee = humanoidBoneByMmd.get(kneeName);
    const ankle = humanoidBoneByMmd.get(ankleName);
    if (!thigh || !knee || !ankle) return;

    const thighIdx = bones.indexOf(thigh);
    const kneeIdx = bones.indexOf(knee);
    const ankleIdx = bones.indexOf(ankle);
    if (thighIdx < 0 || kneeIdx < 0 || ankleIdx < 0) return;

    ankle.getWorldPosition(_tmpV3A);
    root.worldToLocal(_tmpV3A);

    const ikTargetBone = new THREE.Bone();
    ikTargetBone.name = ikName;
    ikTargetBone.position.copy(_tmpV3A);
    centerBone.add(ikTargetBone);
    movableBones.add(ikTargetBone);
    const targetIdx = bones.length;
    appendUtilityBone(ikTargetBone);

    // Compute local knee hinge axis corresponding to +X (sagittal knee bend) in root space
    knee.getWorldQuaternion(_tmpQ1);
    _tmpQ1.premultiply(_rootInvQ).invert();
    const localKneeHinge = new THREE.Vector3(1, 0, 0).applyQuaternion(_tmpQ1).normalize();

    iks.push({
      target: targetIdx,
      effector: ankleIdx,
      iteration: 24,
      maxAngle: 1.5,
      links: [
        {
          index: kneeIdx,
          limitation: localKneeHinge,
          rotationMin: new THREE.Vector3(0.01, 0, 0),
          rotationMax: new THREE.Vector3(2.6, 0, 0),
          restQuat: knee.quaternion.clone(),
        },
        { index: thighIdx },
      ],
    });
  };

  buildVirtualLegIK('左足ＩＫ', '左足', '左ひざ', '左足首');
  buildVirtualLegIK('右足ＩＫ', '右足', '右ひざ', '右足首');

  root.updateMatrixWorld(true);
  const anatomy = computeVRMAnatomyFromBones(bones, root, safeMinY, height);

  return {
    id: `vrm_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    name: translateMMDName(modelTitle, 'VRM Character'),
    source: 'vrm',
    root,
    skinnedMeshes,
    bones,
    boneNames: bones.map((b) => b.name),
    morphNames: Array.from(morphNamesSet),
    parts: modelParts,
    iks,
    grants: [],
    movableBones,
    vertexCount: totalVertices,
    materialCount: totalMaterialSlots,
    chestCenterY: anatomy.chestCenterY,
    hipCenterY: anatomy.hipCenterY,
    modelHeight: height,
    baseY,
    anatomy,
    originalMaterials,
  };
}
