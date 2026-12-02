import * as THREE from 'three';
import {
  BodyProportions,
  LoadedMMDModel,
  ModelAnatomyBounds,
  ShaderId,
  ShaderParams,
  ShaderPresetInfo,
} from '../types';

export const SHADER_PRESETS: ShaderPresetInfo[] = [
  {
    id: 'metallic',
    name: 'Metallic Shader',
    badge: 'PBR · Chrome',
    summary: 'GGX metallic reflections, Schlick Fresnel sheen & studio IBL.',
    swatch: '#facc15',
  },
  {
    id: 'toon',
    name: 'Toon Shaders',
    badge: 'Cel · Bands',
    summary: 'Multi-band cel step shading, crisp specular cut & ink rim edge.',
    swatch: '#38bdf8',
  },
  {
    id: 'simple_anime',
    name: 'Simple Anime',
    badge: 'Anime · Clean',
    summary: 'Bright wrapped anime shading, warm skin fill & hair highlight arc.',
    swatch: '#f472b6',
  },
  {
    id: 'dlss5',
    name: 'DLSS5 Shader',
    badge: 'Ultra · Crisp',
    summary: 'Micro-detail edge sharpening, neural clarity & dermal polish.',
    swatch: '#22d3ee',
  },
];

export const DEFAULT_SHADER_PARAMS: ShaderParams = {
  saturation: 1.10,
  contrast: 1.05,
  lightAzimuth: 32,
  rimIntensity: 0.42,
  glossiness: 0.55,
  specularIntensity: 0.95,
  metallic: 0.65,
  toonSteps: 3,
  toonSoftness: 0.06,
  shadowDepth: 1.05,
  animeWarmth: 0.80,
  animeHairSpec: 0.85,
  dlssSharpness: 0.75,
  dlssClarity: 0.80,
  dlssSkinGlow: 0.70,
  flatticeEnabled: false,
  flatticeStrength: 0.35,
  flatticeFalloff: 0.85,
};

export const DEFAULT_PER_SHADER_PARAMS: Record<ShaderId, ShaderParams> = {
  metallic: {
    ...DEFAULT_SHADER_PARAMS,
    saturation: 1.12,
    contrast: 1.10,
    metallic: 0.78,
    glossiness: 0.72,
    specularIntensity: 1.20,
    rimIntensity: 0.60,
    lightAzimuth: 35,
  },
  toon: {
    ...DEFAULT_SHADER_PARAMS,
    saturation: 1.16,
    contrast: 1.08,
    toonSteps: 3,
    toonSoftness: 0.04,
    shadowDepth: 1.10,
    glossiness: 0.65,
    specularIntensity: 0.90,
    rimIntensity: 0.55,
    lightAzimuth: 30,
  },
  simple_anime: {
    ...DEFAULT_SHADER_PARAMS,
    saturation: 1.14,
    contrast: 1.04,
    animeWarmth: 0.90,
    animeHairSpec: 0.95,
    glossiness: 0.58,
    specularIntensity: 0.85,
    rimIntensity: 0.40,
    lightAzimuth: 28,
  },
  dlss5: {
    ...DEFAULT_SHADER_PARAMS,
    saturation: 1.15,
    contrast: 1.10,
    dlssSharpness: 0.90,
    dlssClarity: 0.90,
    dlssSkinGlow: 0.80,
    glossiness: 0.68,
    specularIntensity: 1.10,
    rimIntensity: 0.52,
    lightAzimuth: 32,
  },
};

export function createDefaultShaderSettingsMap(): Record<ShaderId, ShaderParams> {
  return {
    metallic: { ...DEFAULT_PER_SHADER_PARAMS.metallic },
    toon: { ...DEFAULT_PER_SHADER_PARAMS.toon },
    simple_anime: { ...DEFAULT_PER_SHADER_PARAMS.simple_anime },
    dlss5: { ...DEFAULT_PER_SHADER_PARAMS.dlss5 },
  };
}

export const DEFAULT_BODY_PROPORTIONS: BodyProportions = {
  boobSize: 1.0,
  assSize: 1.0,
  thighSize: 1.0,
};

export interface JiggleShaderUniforms {
  uChestCenter: { value: THREE.Vector3 };
  uChestOffset: { value: THREE.Vector3 };
  uChestOffsetL: { value: THREE.Vector3 };
  uChestOffsetR: { value: THREE.Vector3 };
  uChestWaveL: { value: THREE.Vector3 };
  uChestWaveR: { value: THREE.Vector3 };
  uHipCenter: { value: THREE.Vector3 };
  uHipOffset: { value: THREE.Vector3 };
  uHipOffsetL: { value: THREE.Vector3 };
  uHipOffsetR: { value: THREE.Vector3 };
  uHipWaveL: { value: THREE.Vector3 };
  uHipWaveR: { value: THREE.Vector3 };
  uThighOffsetL: { value: THREE.Vector3 };
  uThighOffsetR: { value: THREE.Vector3 };
  uBellyOffset: { value: THREE.Vector3 };
  uJiggleRadius: { value: number };
  uUseVertexChest: { value: number };
  uUseVertexHip: { value: number };
  uUseVertexThigh: { value: number };
  uUseVertexBelly: { value: number };

  // Body Proportions (Boob / Ass / Thigh Size)
  uModelHeight: { value: number };
  uBoobCenter: { value: THREE.Vector3 };
  uBoobSize: { value: number };
  uAssCenter: { value: THREE.Vector3 };
  uAssSize: { value: number };
  uThighBounds: { value: THREE.Vector4 };
  uThighSize: { value: number };

  // Shader Mode & Per-Shader Controls
  uShaderMode: { value: number };
  uTime: { value: number };
  uSaturation: { value: number };
  uContrast: { value: number };
  uMetallic: { value: number };
  uGlossiness: { value: number };
  uRimIntensity: { value: number };
  uShadowDepth: { value: number };
  uSpecularIntensity: { value: number };
  uToonSteps: { value: number };
  uToonSoftness: { value: number };
  uAnimeWarmth: { value: number };
  uAnimeHairSpec: { value: number };
  uDlssSharpness: { value: number };
  uDlssClarity: { value: number };
  uDlssSkinGlow: { value: number };
  uLightDir: { value: THREE.Vector3 };
  uLightDirView: { value: THREE.Vector3 };
  uFlatticeEnabled: { value: number };
  uFlatticeStrength: { value: number };
  uFlatticeFalloff: { value: number };

  // Hybrid Cloth Simulation (Skirt / Cape / Ribbon / Loose Hair only)
  uWindStrength: { value: number };
  uWindDirection: { value: THREE.Vector2 };
  uClothFlutter: { value: number };

  // Tri-Lighting Studio (Key / Fill / Rim)
  uKeyColor: { value: THREE.Color };
  uKeyIntensity: { value: number };
  uFillColor: { value: THREE.Color };
  uFillIntensity: { value: number };
  uFillDirView: { value: THREE.Vector3 };
  uRimColor: { value: THREE.Color };
}

export function createGlobalShaderUniforms(): JiggleShaderUniforms {
  const azRad = (DEFAULT_SHADER_PARAMS.lightAzimuth * Math.PI) / 180;
  const lDir = new THREE.Vector3(Math.sin(azRad) * 0.72, 0.72, Math.cos(azRad) * 0.72).normalize();

  return {
    uChestCenter: { value: new THREE.Vector3(0, 1.18, 0.06) },
    uChestOffset: { value: new THREE.Vector3(0, 0, 0) },
    uChestOffsetL: { value: new THREE.Vector3(0, 0, 0) },
    uChestOffsetR: { value: new THREE.Vector3(0, 0, 0) },
    uChestWaveL: { value: new THREE.Vector3(0, 0, 0) },
    uChestWaveR: { value: new THREE.Vector3(0, 0, 0) },
    uHipCenter: { value: new THREE.Vector3(0, 0.84, -0.04) },
    uHipOffset: { value: new THREE.Vector3(0, 0, 0) },
    uHipOffsetL: { value: new THREE.Vector3(0, 0, 0) },
    uHipOffsetR: { value: new THREE.Vector3(0, 0, 0) },
    uHipWaveL: { value: new THREE.Vector3(0, 0, 0) },
    uHipWaveR: { value: new THREE.Vector3(0, 0, 0) },
    uThighOffsetL: { value: new THREE.Vector3(0, 0, 0) },
    uThighOffsetR: { value: new THREE.Vector3(0, 0, 0) },
    uBellyOffset: { value: new THREE.Vector3(0, 0, 0) },
    uJiggleRadius: { value: 0.24 },
    uUseVertexChest: { value: 0.0 },
    uUseVertexHip: { value: 0.0 },
    uUseVertexThigh: { value: 0.0 },
    uUseVertexBelly: { value: 0.0 },

    uModelHeight: { value: 1.66 },
    uBoobCenter: { value: new THREE.Vector3(0.070, 1.19, 0.072) },
    uBoobSize: { value: 1.0 },
    uAssCenter: { value: new THREE.Vector3(0.068, 0.83, -0.048) },
    uAssSize: { value: 1.0 },
    uThighBounds: { value: new THREE.Vector4(0.090, 0.81, 0.42, 0.0) },
    uThighSize: { value: 1.0 },

    uShaderMode: { value: 3.0 }, // Default DLSS5 Shader
    uTime: { value: 0.0 },
    uSaturation: { value: DEFAULT_PER_SHADER_PARAMS.dlss5.saturation },
    uContrast: { value: DEFAULT_PER_SHADER_PARAMS.dlss5.contrast },
    uMetallic: { value: DEFAULT_PER_SHADER_PARAMS.dlss5.metallic },
    uGlossiness: { value: DEFAULT_PER_SHADER_PARAMS.dlss5.glossiness },
    uRimIntensity: { value: DEFAULT_PER_SHADER_PARAMS.dlss5.rimIntensity },
    uShadowDepth: { value: DEFAULT_PER_SHADER_PARAMS.dlss5.shadowDepth },
    uSpecularIntensity: { value: DEFAULT_PER_SHADER_PARAMS.dlss5.specularIntensity },
    uToonSteps: { value: DEFAULT_PER_SHADER_PARAMS.toon.toonSteps },
    uToonSoftness: { value: DEFAULT_PER_SHADER_PARAMS.toon.toonSoftness },
    uAnimeWarmth: { value: DEFAULT_PER_SHADER_PARAMS.simple_anime.animeWarmth },
    uAnimeHairSpec: { value: DEFAULT_PER_SHADER_PARAMS.simple_anime.animeHairSpec },
    uDlssSharpness: { value: DEFAULT_PER_SHADER_PARAMS.dlss5.dlssSharpness },
    uDlssClarity: { value: DEFAULT_PER_SHADER_PARAMS.dlss5.dlssClarity },
    uDlssSkinGlow: { value: DEFAULT_PER_SHADER_PARAMS.dlss5.dlssSkinGlow },
    uLightDir: { value: lDir },
    uLightDirView: { value: lDir.clone() },
    uFlatticeEnabled: { value: 0.0 },
    uFlatticeStrength: { value: 0.35 },
    uFlatticeFalloff: { value: 0.85 },

    uWindStrength: { value: 0.25 },
    uWindDirection: { value: new THREE.Vector2(Math.cos((35 * Math.PI) / 180), Math.sin((35 * Math.PI) / 180)) },
    uClothFlutter: { value: 0.65 },

    uKeyColor: { value: new THREE.Color('#fff5ea') },
    uKeyIntensity: { value: 1.0 },
    uFillColor: { value: new THREE.Color('#8fa8d6') },
    uFillIntensity: { value: 0.35 },
    uFillDirView: { value: new THREE.Vector3(-0.72, 0.25, 0.55).normalize() },
    uRimColor: { value: new THREE.Color('#a5f3fc') },
  };
}

export function syncAnatomyUniforms(
  uniforms: JiggleShaderUniforms,
  anatomy: ModelAnatomyBounds,
  modelHeight: number,
  proportions: BodyProportions
) {
  uniforms.uModelHeight.value = Math.max(0.4, modelHeight);
  uniforms.uBoobCenter.value.set(anatomy.chestHalfX, anatomy.chestCenterY, anatomy.chestCenterZ);
  uniforms.uBoobSize.value = proportions.boobSize;
  uniforms.uAssCenter.value.set(anatomy.hipHalfX, anatomy.hipCenterY, anatomy.hipCenterZ);
  uniforms.uAssSize.value = proportions.assSize;
  uniforms.uThighBounds.value.set(
    anatomy.thighHalfX,
    anatomy.thighTopY,
    anatomy.kneeY,
    anatomy.thighCenterZ
  );
  uniforms.uThighSize.value = proportions.thighSize;
}

const SHADER_MODE_MAP: Record<ShaderId, number> = {
  metallic: 0.0,
  toon: 1.0,
  simple_anime: 2.0,
  dlss5: 3.0,
};

function buildFragmentKernel(shaderId: ShaderId): string {
  if (shaderId === 'metallic') {
    return `
      float wrap = clamp((NdotL + 0.28) * 0.78125, 0.0, 1.0);
      float D = mmdGGX(NdotH, max(0.06, rough * 0.72));
      float baseF0 = mix(0.04, 0.92, uMetallic);
      float oneMinusVdotH = 1.0 - clamp(dot(V, H), 0.0, 1.0);
      float v5 = oneMinusVdotH * oneMinusVdotH;
      v5 = v5 * v5 * oneMinusVdotH;
      float F = baseF0 + (1.0 - baseF0) * v5;
      float spec = min(2.8, D * F * 0.34) * uSpecularIntensity * smoothstep(-0.15, 0.3, NdotL);

      vec3 refl = reflect(-V, N);
      float horizon = smoothstep(-0.25, 0.80, refl.y);
      float studioBand = smoothstep(0.15, 0.65, abs(refl.x));
      vec3 studioEnv = mix(vec3(0.16, 0.20, 0.29), vec3(1.12, 1.04, 0.96) * keyLit, horizon) + vec3(0.14, 0.16, 0.20) * studioBand * horizon;
      vec3 metalTint = mix(vec3(1.0), albedo * 1.16, uMetallic * 0.78);
      vec3 pbrMix = albedo * (0.18 + 0.92 * wrap * keyLit) * mix(vec3(1.0), studioEnv, 0.32 + uMetallic * 0.45) + triFill;
      float fresnel = (1.0 - NdotV) * (1.0 - NdotV) * (1.0 - NdotV);
      vec3 rim = mix(metalTint, metalTint * uRimColor * 1.2, 0.55) * fresnel * (0.22 + uRimIntensity * 0.78);
      vec3 col = pbrMix + metalTint * keyLit * spec + rim;
    `;
  }

  if (shaderId === 'toon') {
    return `
      float steps = max(2.0, floor(uToonSteps + 0.5));
      float lit = clamp(NdotL * 0.5 + 0.5, 0.0, 1.0);
      float scaled = lit * steps;
      float bandIdx = floor(scaled);
      float frac = scaled - bandIdx;
      float soft = clamp(uToonSoftness, 0.02, 0.25);
      float celT = (bandIdx + smoothstep(0.5 - soft, 0.5 + soft, frac)) / steps;

      vec3 shadowTint = mix(vec3(0.68, 0.65, 0.82), vec3(0.85, 0.62, 0.60), clamp(uShadowDepth - 0.9, 0.0, 1.0));
      vec3 shadowCol = albedo * shadowTint * 0.80 + triFill * 0.85;
      vec3 litCol = albedo * 1.04 * keyLit + triFill * 0.35;
      vec3 col = mix(shadowCol, litCol, pow(celT, 0.88));

      float specThresh = 0.88 - uGlossiness * 0.24;
      float celSpec = smoothstep(specThresh - 0.04, specThresh + 0.04, NdotH) * smoothstep(0.05, 0.35, NdotL);
      col += albedo * keyLit * celSpec * 0.28 * uSpecularIntensity;

      float celRim = smoothstep(0.58, 0.68, 1.0 - NdotV) * smoothstep(-0.2, 0.4, NdotL);
      col += mix(albedo, uRimColor, 0.55) * 0.38 * celRim * uRimIntensity;
    `;
  }

  if (shaderId === 'simple_anime') {
    return `
      float animeWrap = clamp((NdotL + 0.55) * 0.64516, 0.0, 1.0);
      float bandLift = smoothstep(0.18, 0.48, animeWrap);
      vec3 warmShadow = mix(vec3(0.42, 0.40, 0.52), vec3(0.68, 0.52, 0.54), clamp(uAnimeWarmth * 0.65, 0.0, 1.0));
      vec3 animeBase = mix(albedo * warmShadow, albedo * 1.06 * keyLit, bandLift);

      vec3 hemiLift = mix(vec3(0.06, 0.05, 0.09), vec3(0.12, 0.10, 0.11), vHemiMix) * uAnimeWarmth;
      vec3 T = normalize(cross(N, vec3(0.0, 1.0, 0.001)));
      float TdotH = dot(T, H);
      float sinTH = sqrt(max(0.0, 1.0 - TdotH * TdotH));
      float aniso = pow(sinTH, mix(10.0, 38.0, uGlossiness));
      float ndh2 = NdotH * NdotH;
      float softSpec = smoothstep(0.45, 0.85, aniso) * (ndh2 * ndh2 * ndh2) * 0.26 * uAnimeHairSpec * uSpecularIntensity;
      float invNV = 1.0 - NdotV;
      vec3 animeRim = mix(vec3(1.0, 0.92, 0.94), uRimColor, 0.65) * pow(invNV, 2.8) * uRimIntensity * 0.52;

      vec3 col = animeBase + albedo * hemiLift + triFill + keyLit * softSpec + animeRim;
    `;
  }

  // Default: DLSS5 Shader (optimized quad derivatives + crisp GGX + dermal polish)
  return `
    float lumaAl = dot(albedo, vec3(0.2126, 0.7152, 0.0722));
    float lumaGrad = abs(dFdx(lumaAl)) + abs(dFdy(lumaAl));
    float edgeSharp = clamp(lumaGrad * 4.5, 0.0, 0.24) * uDlssSharpness;
    vec3 sharpAlbedo = max(vec3(0.0), albedo * (1.0 + edgeSharp - 0.12 * edgeSharp) + (albedo - vec3(lumaAl - 0.5 * lumaGrad)) * (0.22 * uDlssSharpness));

    float normCurv = clamp(abs(dFdx(N.x)) + abs(dFdy(N.y)) * 1.6, 0.0, 0.35);
    float wrapDiff = clamp((NdotL + 0.26) * 0.79365, 0.0, 1.0);
    float shadowCurve = pow(wrapDiff, mix(0.82, 1.24, clamp(uDlssClarity * 0.65, 0.0, 1.0)));

    float termArg = (NdotL + 0.05) * 2.5;
    float termGlow = exp2(-termArg * termArg * 1.442695) * (1.0 - NdotV * 0.3);
    vec3 sssTint = vec3(0.92, 0.28, 0.18) * termGlow * uDlssSkinGlow * 0.36;
    vec3 studioFill = mix(vec3(0.10, 0.12, 0.17), vec3(0.22, 0.24, 0.30), vHemiMix);

    float specSharp = mmdGGX(NdotH, max(0.07, rough * 0.62)) * 0.036;
    float nh4 = NdotH * NdotH * NdotH * NdotH;
    float nh16 = nh4 * nh4 * nh4 * nh4;
    float specSheen = nh16 * (NdotH * NdotH) * 0.08;
    float dlssSpec = (specSharp + specSheen) * uSpecularIntensity * smoothstep(-0.12, 0.3, NdotL);

    float cavity = mix(0.80, 1.0, pow(NdotV, 0.32)) * (1.0 - normCurv * 0.18 * uDlssClarity);
    float fresnel = (1.0 - NdotV) * (1.0 - NdotV) * (1.0 - NdotV);
    vec3 dlssRim = uRimColor * fresnel * uRimIntensity * (0.44 + 0.25 * uDlssClarity);

    vec3 col = sharpAlbedo * (studioFill + keyLit * shadowCurve * 0.96 + sssTint) * cavity + triFill * cavity;
    col += keyLit * dlssSpec + dlssRim;
    float cl = mix(1.0, 1.18, clamp(uDlssClarity * 0.65, 0.0, 1.0));
    col = max(vec3(0.0), (col - 0.16) * cl + 0.16);
  `;
}

export function createMMDShaderMaterial(
  baseColor: THREE.Color,
  map: THREE.Texture | null,
  transparent: boolean,
  opacity: number,
  alphaTest: number,
  side: THREE.Side,
  baseRoughness: number,
  baseMetalness: number,
  uniforms: JiggleShaderUniforms
): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    color: baseColor.clone(),
    map: map || null,
    transparent,
    opacity,
    alphaTest,
    side,
    roughness: baseRoughness,
    metalness: baseMetalness,
    envMapIntensity: 0.0,
  });

  if (map) {
    map.colorSpace = THREE.SRGBColorSpace;
  }

  mat.userData.shaderId = 'dlss5' as ShaderId;
  mat.customProgramCacheKey = () => `mmd-opt-v13-${(mat.userData.shaderId as ShaderId) || 'dlss5'}`;

  mat.onBeforeCompile = (shader) => {
    const activeShaderId: ShaderId = (mat.userData.shaderId as ShaderId) || 'dlss5';

    shader.uniforms.uClothShell = { value: mat.userData.isCloth ? 1.0 : 0.0 };
    shader.uniforms.uClothFlutterMesh = { value: mat.userData.isClothFlutter ? 1.0 : 0.0 };
    shader.uniforms.uChestCenter = uniforms.uChestCenter;
    shader.uniforms.uChestOffset = uniforms.uChestOffset;
    shader.uniforms.uChestOffsetL = uniforms.uChestOffsetL;
    shader.uniforms.uChestOffsetR = uniforms.uChestOffsetR;
    shader.uniforms.uChestWaveL = uniforms.uChestWaveL;
    shader.uniforms.uChestWaveR = uniforms.uChestWaveR;
    shader.uniforms.uHipCenter = uniforms.uHipCenter;
    shader.uniforms.uHipOffset = uniforms.uHipOffset;
    shader.uniforms.uHipOffsetL = uniforms.uHipOffsetL;
    shader.uniforms.uHipOffsetR = uniforms.uHipOffsetR;
    shader.uniforms.uHipWaveL = uniforms.uHipWaveL;
    shader.uniforms.uHipWaveR = uniforms.uHipWaveR;
    shader.uniforms.uThighOffsetL = uniforms.uThighOffsetL;
    shader.uniforms.uThighOffsetR = uniforms.uThighOffsetR;
    shader.uniforms.uBellyOffset = uniforms.uBellyOffset;
    shader.uniforms.uJiggleRadius = uniforms.uJiggleRadius;
    shader.uniforms.uUseVertexChest = uniforms.uUseVertexChest;
    shader.uniforms.uUseVertexHip = uniforms.uUseVertexHip;
    shader.uniforms.uUseVertexThigh = uniforms.uUseVertexThigh;
    shader.uniforms.uUseVertexBelly = uniforms.uUseVertexBelly;

    shader.uniforms.uModelHeight = uniforms.uModelHeight;
    shader.uniforms.uBoobCenter = uniforms.uBoobCenter;
    shader.uniforms.uBoobSize = uniforms.uBoobSize;
    shader.uniforms.uAssCenter = uniforms.uAssCenter;
    shader.uniforms.uAssSize = uniforms.uAssSize;
    shader.uniforms.uThighBounds = uniforms.uThighBounds;
    shader.uniforms.uThighSize = uniforms.uThighSize;

    shader.uniforms.uShaderMode = uniforms.uShaderMode;
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uSaturation = uniforms.uSaturation;
    shader.uniforms.uContrast = uniforms.uContrast;
    shader.uniforms.uMetallic = uniforms.uMetallic;
    shader.uniforms.uGlossiness = uniforms.uGlossiness;
    shader.uniforms.uRimIntensity = uniforms.uRimIntensity;
    shader.uniforms.uShadowDepth = uniforms.uShadowDepth;
    shader.uniforms.uSpecularIntensity = uniforms.uSpecularIntensity;
    shader.uniforms.uToonSteps = uniforms.uToonSteps;
    shader.uniforms.uToonSoftness = uniforms.uToonSoftness;
    shader.uniforms.uAnimeWarmth = uniforms.uAnimeWarmth;
    shader.uniforms.uAnimeHairSpec = uniforms.uAnimeHairSpec;
    shader.uniforms.uDlssSharpness = uniforms.uDlssSharpness;
    shader.uniforms.uDlssClarity = uniforms.uDlssClarity;
    shader.uniforms.uDlssSkinGlow = uniforms.uDlssSkinGlow;
    shader.uniforms.uLightDir = uniforms.uLightDir;
    shader.uniforms.uLightDirView = uniforms.uLightDirView;
    shader.uniforms.uFlatticeEnabled = uniforms.uFlatticeEnabled;
    shader.uniforms.uFlatticeStrength = uniforms.uFlatticeStrength;
    shader.uniforms.uFlatticeFalloff = uniforms.uFlatticeFalloff;
    shader.uniforms.uWindStrength = uniforms.uWindStrength;
    shader.uniforms.uWindDirection = uniforms.uWindDirection;
    shader.uniforms.uClothFlutter = uniforms.uClothFlutter;
    shader.uniforms.uKeyColor = uniforms.uKeyColor;
    shader.uniforms.uKeyIntensity = uniforms.uKeyIntensity;
    shader.uniforms.uFillColor = uniforms.uFillColor;
    shader.uniforms.uFillIntensity = uniforms.uFillIntensity;
    shader.uniforms.uFillDirView = uniforms.uFillDirView;
    shader.uniforms.uRimColor = uniforms.uRimColor;

    shader.vertexShader = `
      uniform float uClothShell;
      uniform float uClothFlutterMesh;
      uniform float uTime;
      uniform float uWindStrength;
      uniform vec2 uWindDirection;
      uniform float uClothFlutter;
      uniform vec3 uChestOffsetL;
      uniform vec3 uChestOffsetR;
      uniform vec3 uChestWaveL;
      uniform vec3 uChestWaveR;
      uniform vec3 uHipOffsetL;
      uniform vec3 uHipOffsetR;
      uniform vec3 uHipWaveL;
      uniform vec3 uHipWaveR;
      uniform vec3 uThighOffsetL;
      uniform vec3 uThighOffsetR;
      uniform vec3 uBellyOffset;
      uniform float uUseVertexChest;
      uniform float uUseVertexHip;
      uniform float uUseVertexThigh;
      uniform float uUseVertexBelly;
      uniform float uModelHeight;
      uniform vec3 uBoobCenter;
      uniform float uBoobSize;
      uniform vec3 uAssCenter;
      uniform float uAssSize;
      uniform vec4 uThighBounds;
      uniform float uThighSize;
      uniform float uFlatticeEnabled;
      uniform float uFlatticeStrength;
      uniform float uFlatticeFalloff;
      varying float vHemiMix;
    ` + shader.vertexShader;

    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `
      #include <begin_vertex>
      float hScale = max(0.25, uModelHeight * 0.60241);
      // 1. Live Body Proportion Sculpting (Monotonic plateau + radial tanh cap + cloth shell clearance)
      if (abs(uBoobSize - 1.0) > 0.005) {
        float sideSignB = transformed.x >= 0.0 ? 1.0 : -1.0;
        vec3 bC = vec3(sideSignB * uBoobCenter.x, uBoobCenter.y, uBoobCenter.z);
        vec3 dB = transformed - bC;
        float deltaB = uBoobSize - 1.0;
        float distB = length(dB);
        float rInnerB = 0.068 * hScale;
        float rOuterB = ((uClothShell > 0.5 && deltaB > 0.0) ? 0.195 : 0.175) * hScale;
        float radialEnvB = 1.0 - smoothstep(rInnerB, rOuterB, distB);
        float frontMask = smoothstep(-0.032 * hScale, 0.028 * hScale, dB.z);
        float wB = radialEnvB * frontMask;

        // Guard medial cleavage vertices so enlarged breasts never cross sternum center or rip bra gore
        vec3 sculptDirB = dB;
        if (deltaB > 0.0 && dB.x * sideSignB < 0.0) {
          float sternumGuard = smoothstep(0.0, 0.032 * hScale, abs(transformed.x));
          sculptDirB.x *= mix(0.28, 0.72, sternumGuard);
        }
        sculptDirB.z += max(0.0, dB.z) * 0.20;

        float clothScaleB = (uClothShell > 0.5 && deltaB < 0.0) ? 0.90 : 1.0;
        vec3 rawDispB = sculptDirB * (deltaB * 0.54 * clothScaleB * wB);
        float maxCapB = 0.115 * hScale;
        transformed += rawDispB * inversesqrt(1.0 + dot(rawDispB, rawDispB) / (maxCapB * maxCapB));

        // Clothing / Bra shell buffer: prevents tight bras/tops from tearing on cup edges or chord bridges
        if (uClothShell > 0.5 && wB > 0.001) {
          vec3 safeOutB = dB + vec3(0.0, 0.0, 0.022 * hScale);
          float outLenB = max(1e-4, length(safeOutB));
          float clearanceB = (0.0035 + 0.0052 * abs(deltaB)) * hScale * wB;
          transformed += (safeOutB / outLenB) * clearanceB;
        }
      }

      if (abs(uAssSize - 1.0) > 0.005) {
        float sideSignA = transformed.x >= 0.0 ? 1.0 : -1.0;
        vec3 aC = vec3(sideSignA * uAssCenter.x, uAssCenter.y, uAssCenter.z);
        vec3 dA = transformed - aC;
        float deltaA = uAssSize - 1.0;
        float distA = length(dA);
        float rInnerA = 0.080 * hScale;
        float rOuterA = ((uClothShell > 0.5 && deltaA > 0.0) ? 0.215 : 0.192) * hScale;
        float radialEnvA = 1.0 - smoothstep(rInnerA, rOuterA, distA);
        float backMask = smoothstep(0.038 * hScale, -0.015 * hScale, dA.z);
        float sideBias = smoothstep(0.025 * hScale, 0.085 * hScale, abs(transformed.x));
        float zoneMask = max(backMask, sideBias * 0.62);
        float wA = radialEnvA * zoneMask;

        vec3 sculptDirA = dA;
        if (deltaA > 0.0 && dA.x * sideSignA < 0.0) {
          float cleftGuard = smoothstep(0.0, 0.028 * hScale, abs(transformed.x));
          sculptDirA.x *= mix(0.30, 0.78, cleftGuard);
        }

        float clothScaleA = (uClothShell > 0.5 && deltaA < 0.0) ? 0.90 : 1.0;
        vec3 rawDispA = sculptDirA * (deltaA * 0.50 * clothScaleA * wA);
        float maxCapA = 0.12 * hScale;
        transformed += rawDispA * inversesqrt(1.0 + dot(rawDispA, rawDispA) / (maxCapA * maxCapA));

        if (uClothShell > 0.5 && wA > 0.001) {
          vec3 safeOutA = dA + vec3(0.0, 0.0, -0.024 * hScale);
          float outLenA = max(1e-4, length(safeOutA));
          float clearanceA = (0.0020 + 0.0046 * abs(deltaA)) * hScale * wA;
          transformed += (safeOutA / outLenA) * clearanceA;
        }
      }

      if (abs(uThighSize - 1.0) > 0.005) {
        float sideSign = transformed.x >= 0.0 ? 1.0 : -1.0;
        float legAxisX = sideSign * uThighBounds.x;
        float hipTopY = uThighBounds.y;
        float kneeY = uThighBounds.z;
        float thighSpan = max(0.08 * hScale, hipTopY - kneeY);
        float vMask = smoothstep(kneeY - 0.01 * hScale, kneeY + thighSpan * 0.28, transformed.y)
                    * (1.0 - smoothstep(hipTopY - thighSpan * 0.14, hipTopY + 0.05 * hScale, transformed.y));
        vec2 dT = vec2(transformed.x - legAxisX, transformed.z - uThighBounds.w);
        float deltaT = uThighSize - 1.0;
        float distT = length(dT);
        float rInnerT = 0.060 * hScale;
        float rOuterT = ((uClothShell > 0.5 && deltaT > 0.0) ? 0.190 : 0.172) * hScale;
        float wT = vMask * (1.0 - smoothstep(rInnerT, rOuterT, distT));
        float isOuter = step(0.0, dT.x * sideSign);
        float xGain = mix(0.42, 1.0, isOuter);
        float clothScaleT = (uClothShell > 0.5 && deltaT < 0.0) ? 0.90 : 1.0;
        vec2 rawDispT = vec2(dT.x * xGain, dT.y) * (deltaT * 0.50 * clothScaleT * wT);
        float maxCapT = 0.075 * hScale;
        vec2 satT = rawDispT * inversesqrt(1.0 + dot(rawDispT, rawDispT) / (maxCapT * maxCapT));
        transformed.x += satT.x;
        transformed.z += satT.y;
        if (uClothShell > 0.5 && wT > 0.001) {
          float outLenT = max(1e-4, distT);
          float clearanceT = (0.0018 + 0.0038 * abs(deltaT)) * hScale * wT;
          transformed.x += (dT.x / outLenT) * clearanceT;
          transformed.z += (dT.y / outLenT) * clearanceT;
        }
      }

      // Fallback linear translation sway (used ONLY for models without dedicated PMX bones)
      if (uUseVertexChest > 0.5) {
        float isPosX = step(0.0, transformed.x);
        vec3 bJ = vec3(isPosX > 0.5 ? uBoobCenter.x : -uBoobCenter.x, uBoobCenter.y, uBoobCenter.z);
        vec3 dC = transformed - bJ;
        float rC = 0.13 * hScale;
        float frontBias = smoothstep(-0.02 * hScale, 0.02 * hScale, dC.z);
        float wC = exp2(-dot(dC, dC) * (1.442695 / max(0.0004, rC * rC))) * frontBias;
        vec3 chestOff = mix(uChestOffsetR, uChestOffsetL, isPosX);
        transformed += clamp(chestOff * wC, -0.02 * hScale, 0.02 * hScale);
      }

      if (uUseVertexHip > 0.5) {
        float isPosX = step(0.0, transformed.x);
        vec3 aJ = vec3(isPosX > 0.5 ? uAssCenter.x : -uAssCenter.x, uAssCenter.y, uAssCenter.z);
        vec3 dH = transformed - aJ;
        float rH = 0.14 * hScale;
        float backBias = smoothstep(0.03 * hScale, -0.01 * hScale, dH.z);
        float wH = exp2(-dot(dH, dH) * (1.442695 / max(0.0004, rH * rH))) * backBias;
        vec3 hipOff = mix(uHipOffsetR, uHipOffsetL, isPosX);
        transformed += clamp(hipOff * wH, -0.02 * hScale, 0.02 * hScale);
      }

      // Safe Hybrid Cloth Simulation (STRICTLY skirts / capes / ribbons / loose hair meshes — never torso/skin/anatomical zones)
      if (uClothFlutterMesh > 0.5 && uWindStrength > 0.001) {
        float wAnchor = 1.0 - smoothstep(uAssCenter.y - 0.14 * hScale, uAssCenter.y + 0.08 * hScale, transformed.y);
        float radialPin = smoothstep(0.06 * hScale, 0.22 * hScale, length(transformed.xz));
        float hairTail = smoothstep(uBoobCenter.y + 0.12 * hScale, uModelHeight * 0.92, transformed.y);
        float clothPin = clamp(max(wAnchor, hairTail * 0.65) * max(radialPin, 0.35), 0.0, 1.0);
        if (clothPin > 0.001) {
          float wavePhase = uTime * 3.8 - transformed.y * (5.6 / hScale) + transformed.x * 4.2 + transformed.z * 3.6;
          float gust = 0.65 + 0.35 * sin(uTime * 1.4 + transformed.z * 2.1);
          float flut = (sin(wavePhase) * 0.65 + sin(wavePhase * 1.9 + 1.1) * 0.35) * uClothFlutter;
          vec2 windXZ = uWindDirection * (uWindStrength * gust);
          vec3 clothDisp = vec3(
            windXZ.x * 0.022 + flut * 0.011 * uWindDirection.y,
            abs(flut) * 0.006 * uWindStrength,
            windXZ.y * 0.022 - flut * 0.011 * uWindDirection.x
          ) * (hScale * clothPin);
          float maxClothCap = 0.045 * hScale;
          transformed += clothDisp * inversesqrt(1.0 + dot(clothDisp, clothDisp) / (maxClothCap * maxClothCap));
        }
      }
      `
    );

    shader.vertexShader = shader.vertexShader.replace(
      '#include <project_vertex>',
      `
      vec4 mvPosition = vec4( transformed, 1.0 );
      #ifdef USE_INSTANCING
        mvPosition = instanceMatrix * mvPosition;
      #endif
      mvPosition = modelViewMatrix * mvPosition;
      if (uFlatticeEnabled > 0.5) {
        vec3 viewCenter = (modelViewMatrix * vec4(0.0, uModelHeight * 0.5, 0.0, 1.0)).xyz;
        float distFromCenter = length(mvPosition.xyz - viewCenter);
        float flatticeWeight = exp2(-distFromCenter * distFromCenter * (1.442695 / max(0.01, uFlatticeFalloff * uFlatticeFalloff)));
        mvPosition.z = mix(mvPosition.z, viewCenter.z, clamp(uFlatticeStrength * flatticeWeight, 0.0, 0.85));
      }
      gl_Position = projectionMatrix * mvPosition;
      vHemiMix = clamp(normalize(mat3(modelMatrix) * objectNormal).y * 0.5 + 0.5, 0.0, 1.0);
      `
    );

    shader.fragmentShader = `
      uniform float uSaturation;
      uniform float uContrast;
      uniform float uMetallic;
      uniform float uGlossiness;
      uniform float uRimIntensity;
      uniform float uShadowDepth;
      uniform float uSpecularIntensity;
      uniform float uToonSteps;
      uniform float uToonSoftness;
      uniform float uAnimeWarmth;
      uniform float uAnimeHairSpec;
      uniform float uDlssSharpness;
      uniform float uDlssClarity;
      uniform float uDlssSkinGlow;
      uniform vec3 uLightDirView;
      uniform vec3 uKeyColor;
      uniform float uKeyIntensity;
      uniform vec3 uFillColor;
      uniform float uFillIntensity;
      uniform vec3 uFillDirView;
      uniform vec3 uRimColor;
      varying float vHemiMix;

      float mmdGGX(float NdotH, float rough) {
        float a = rough * rough;
        float a2 = a * a;
        float d = NdotH * NdotH * (a2 - 1.0) + 1.0;
        return a2 / max(0.001, 3.14159265 * d * d);
      }
    ` + shader.fragmentShader;

    // Bypass Three.js multi-light PBR + CubeUV IBL + PCF self-shadow sampling (massive mobile GPU speedup!)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <lights_physical_fragment>', '')
      .replace('#include <lights_fragment_begin>', '')
      .replace('#include <lights_fragment_maps>', '')
      .replace('#include <lights_fragment_end>', '')
      .replace('#include <aomap_fragment>', '')
      .replace('#include <transmission_fragment>', '');

    const kernelCode = buildFragmentKernel(activeShaderId);
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `
      #include <opaque_fragment>
      vec3 N = normal;
      vec3 V = normalize(vViewPosition);
      vec3 L = uLightDirView;
      vec3 H = normalize(L + V);

      float NdotV = clamp(dot(N, V), 0.001, 1.0);
      float NdotL = dot(N, L);
      float NdotH = max(dot(N, H), 0.0);

      vec3 albedo = diffuseColor.rgb;
      float rough = clamp(0.68 - uGlossiness * 0.58, 0.06, 0.88);
      vec3 keyLit = uKeyColor * uKeyIntensity;
      float fillDiff = max(dot(N, uFillDirView) * 0.5 + 0.5, 0.0);
      vec3 triFill = albedo * uFillColor * (uFillIntensity * fillDiff * 0.52);
      ${kernelCode}

      // Linear Saturation & Filmic Contrast
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(luma), col, uSaturation);
      col = max(vec3(0.0), (col - 0.18) * uContrast + 0.18);
      gl_FragColor.rgb = col;
      `
    );
  };

  return mat;
}

export function applyShaderPresetToModel(
  model: LoadedMMDModel,
  shaderId: ShaderId,
  params: ShaderParams,
  uniforms: JiggleShaderUniforms
) {
  const modeCode = SHADER_MODE_MAP[shaderId] ?? 3.0;

  const azRad = ((params.lightAzimuth ?? 32) * Math.PI) / 180;
  uniforms.uLightDir.value.set(
    Math.sin(azRad) * 0.72,
    0.72,
    Math.cos(azRad) * 0.72
  ).normalize();

  uniforms.uShaderMode.value = modeCode;
  uniforms.uSaturation.value = params.saturation;
  uniforms.uContrast.value = params.contrast;
  uniforms.uMetallic.value = params.metallic;
  uniforms.uGlossiness.value = params.glossiness;
  uniforms.uRimIntensity.value = params.rimIntensity;
  uniforms.uShadowDepth.value = params.shadowDepth;
  uniforms.uSpecularIntensity.value = params.specularIntensity;
  uniforms.uToonSteps.value = params.toonSteps;
  uniforms.uToonSoftness.value = params.toonSoftness;
  uniforms.uAnimeWarmth.value = params.animeWarmth;
  uniforms.uAnimeHairSpec.value = params.animeHairSpec;
  uniforms.uDlssSharpness.value = params.dlssSharpness;
  uniforms.uDlssClarity.value = params.dlssClarity;
  uniforms.uDlssSkinGlow.value = params.dlssSkinGlow;
  uniforms.uFlatticeEnabled.value = params.flatticeEnabled === true ? 1.0 : 0.0;
  uniforms.uFlatticeStrength.value = params.flatticeStrength ?? 0.35;
  uniforms.uFlatticeFalloff.value = params.flatticeFalloff ?? 0.85;

  const useIBL = shaderId === 'metallic';

  model.originalMaterials.forEach((orig, mat) => {
    const std = mat as THREE.MeshStandardMaterial;
    if (!std.isMeshStandardMaterial) return;

    if (std.userData.shaderId !== shaderId) {
      std.userData.shaderId = shaderId;
      std.needsUpdate = true;
    }

    if (useIBL) {
      std.metalness = Math.max(orig.metalness, params.metallic);
      std.roughness = Math.max(0.06, 0.50 - params.glossiness * 0.42);
      std.envMapIntensity = 0.0;
    } else {
      std.metalness = 0.0;
      std.roughness = Math.max(0.16, 0.64 - params.glossiness * 0.38);
      std.envMapIntensity = 0.0;
    }
  });
}
