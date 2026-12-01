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
  uHipCenter: { value: THREE.Vector3 };
  uHipOffset: { value: THREE.Vector3 };
  uHipOffsetL: { value: THREE.Vector3 };
  uHipOffsetR: { value: THREE.Vector3 };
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
}

export function createGlobalShaderUniforms(): JiggleShaderUniforms {
  const azRad = (DEFAULT_SHADER_PARAMS.lightAzimuth * Math.PI) / 180;
  const lDir = new THREE.Vector3(Math.sin(azRad) * 0.72, 0.72, Math.cos(azRad) * 0.72).normalize();

  return {
    uChestCenter: { value: new THREE.Vector3(0, 1.18, 0.06) },
    uChestOffset: { value: new THREE.Vector3(0, 0, 0) },
    uChestOffsetL: { value: new THREE.Vector3(0, 0, 0) },
    uChestOffsetR: { value: new THREE.Vector3(0, 0, 0) },
    uHipCenter: { value: new THREE.Vector3(0, 0.84, -0.04) },
    uHipOffset: { value: new THREE.Vector3(0, 0, 0) },
    uHipOffsetL: { value: new THREE.Vector3(0, 0, 0) },
    uHipOffsetR: { value: new THREE.Vector3(0, 0, 0) },
    uThighOffsetL: { value: new THREE.Vector3(0, 0, 0) },
    uThighOffsetR: { value: new THREE.Vector3(0, 0, 0) },
    uBellyOffset: { value: new THREE.Vector3(0, 0, 0) },
    uJiggleRadius: { value: 0.24 },
    uUseVertexChest: { value: 0.0 },
    uUseVertexHip: { value: 0.0 },
    uUseVertexThigh: { value: 1.0 },
    uUseVertexBelly: { value: 1.0 },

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

  mat.customProgramCacheKey = () => 'mmd-studio-4shader-suite-v8';

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uChestCenter = uniforms.uChestCenter;
    shader.uniforms.uChestOffset = uniforms.uChestOffset;
    shader.uniforms.uChestOffsetL = uniforms.uChestOffsetL;
    shader.uniforms.uChestOffsetR = uniforms.uChestOffsetR;
    shader.uniforms.uHipCenter = uniforms.uHipCenter;
    shader.uniforms.uHipOffset = uniforms.uHipOffset;
    shader.uniforms.uHipOffsetL = uniforms.uHipOffsetL;
    shader.uniforms.uHipOffsetR = uniforms.uHipOffsetR;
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

    shader.vertexShader = `
      uniform vec3 uChestCenter;
      uniform vec3 uChestOffset;
      uniform vec3 uChestOffsetL;
      uniform vec3 uChestOffsetR;
      uniform vec3 uHipCenter;
      uniform vec3 uHipOffset;
      uniform vec3 uHipOffsetL;
      uniform vec3 uHipOffsetR;
      uniform vec3 uThighOffsetL;
      uniform vec3 uThighOffsetR;
      uniform vec3 uBellyOffset;
      uniform float uJiggleRadius;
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
      varying vec3 vCustomNormal;
      varying vec3 vCustomViewDir;
      varying vec3 vWorldNormal;
      varying vec3 vModelPosition;
      varying vec3 vWorldPosition;
    ` + shader.vertexShader;

    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `
      #include <begin_vertex>
      float hScale = max(0.25, uModelHeight / 1.66);

      // 1. Live Body Proportion Sculpting (Boob Size, Ass Size, Thigh Size)
      if (abs(uBoobSize - 1.0) > 0.005) {
        vec3 bC = vec3(transformed.x >= 0.0 ? uBoobCenter.x : -uBoobCenter.x, uBoobCenter.y, uBoobCenter.z);
        vec3 dB = transformed - bC;
        float rB = 0.115 * hScale;
        float frontMask = smoothstep(-0.03 * hScale, 0.035 * hScale, dB.z);
        float wB = exp(-dot(dB, dB) / max(0.0004, rB * rB)) * frontMask;
        float deltaB = uBoobSize - 1.0;
        transformed += clamp(dB * (deltaB * 0.55 * wB), -0.055, 0.055);
      }

      if (abs(uAssSize - 1.0) > 0.005) {
        vec3 aC = vec3(transformed.x >= 0.0 ? uAssCenter.x : -uAssCenter.x, uAssCenter.y, uAssCenter.z);
        vec3 dA = transformed - aC;
        float rA = 0.135 * hScale;
        float backMask = smoothstep(0.038 * hScale, -0.015 * hScale, dA.z);
        float sideBias = smoothstep(0.025 * hScale, 0.085 * hScale, abs(transformed.x));
        float zoneMask = max(backMask, sideBias * 0.6);
        float wA = exp(-dot(dA, dA) / max(0.0004, rA * rA)) * zoneMask;
        float deltaA = uAssSize - 1.0;
        transformed += clamp(dA * (deltaA * 0.50 * wA), -0.065, 0.065);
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
        float rT = 0.135 * hScale;
        float radialMask = exp(-dot(dT, dT) / max(0.0004, rT * rT));
        float wT = vMask * radialMask;
        float deltaT = uThighSize - 1.0;
        float isOuter = step(0.0, dT.x * sideSign);
        float xGain = mix(0.38, 1.0, isOuter);
        transformed.x += clamp(dT.x * (deltaT * 0.50 * xGain * wT), -0.04, 0.04);
        transformed.z += clamp(dT.y * (deltaT * 0.50 * wT), -0.04, 0.04);
      }

      // 2. Bilateral Soft-Body Jiggle (independent Left/Right for Chest, Glutes, Thighs, Belly)
      if (uUseVertexChest > 0.5) {
        float isPosX = step(0.0, transformed.x);
        vec3 bJ = vec3(isPosX > 0.5 ? uBoobCenter.x : -uBoobCenter.x, uBoobCenter.y, uBoobCenter.z);
        vec3 dC = transformed - bJ;
        float rC = 0.135 * hScale * mix(1.0, uBoobSize, 0.45);
        float frontBias = smoothstep(-0.03 * hScale, 0.03 * hScale, dC.z);
        float wC = exp(-dot(dC, dC) / max(0.0004, rC * rC)) * frontBias;
        vec3 chestOff = mix(uChestOffsetR, uChestOffsetL, isPosX);
        transformed += clamp(chestOff * wC, -0.04, 0.04);
      }

      if (uUseVertexHip > 0.5) {
        float isPosX = step(0.0, transformed.x);
        vec3 aJ = vec3(isPosX > 0.5 ? uAssCenter.x : -uAssCenter.x, uAssCenter.y, uAssCenter.z);
        vec3 dH = transformed - aJ;
        float rH = 0.15 * hScale * mix(1.0, uAssSize, 0.45);
        float backBias = smoothstep(0.04 * hScale, -0.015 * hScale, dH.z);
        float wH = exp(-dot(dH, dH) / max(0.0004, rH * rH)) * backBias;
        vec3 hipOff = mix(uHipOffsetR, uHipOffsetL, isPosX);
        transformed += clamp(hipOff * wH, -0.055, 0.055);
      }

      if (uUseVertexThigh > 0.5) {
        float isPosX = step(0.0, transformed.x);
        float sideSign = isPosX > 0.5 ? 1.0 : -1.0;
        float legAxisX = sideSign * uThighBounds.x;
        float hipTopY = uThighBounds.y;
        float kneeY = uThighBounds.z;
        float thighSpan = max(0.08 * hScale, hipTopY - kneeY);
        float vMask = smoothstep(kneeY + thighSpan * 0.08, kneeY + thighSpan * 0.40, transformed.y)
                    * (1.0 - smoothstep(hipTopY - thighSpan * 0.12, hipTopY + 0.03 * hScale, transformed.y));
        vec2 dT = vec2(transformed.x - legAxisX, transformed.z - uThighBounds.w);
        float rT = 0.13 * hScale;
        float wT = vMask * exp(-dot(dT, dT) / max(0.0004, rT * rT));
        vec3 tOff = mix(uThighOffsetR, uThighOffsetL, isPosX);
        transformed += clamp(tOff * wT, -0.028, 0.028);
      }

      if (uUseVertexBelly > 0.5) {
        float bellyY = mix(uAssCenter.y, uBoobCenter.y, 0.42);
        vec3 bellyCenter = vec3(0.0, bellyY, 0.045 * hScale);
        vec3 dBelly = transformed - bellyCenter;
        float rBelly = 0.125 * hScale;
        float frontBelly = smoothstep(-0.02 * hScale, 0.035 * hScale, dBelly.z);
        float wBelly = exp(-dot(dBelly, dBelly) / max(0.0004, rBelly * rBelly)) * frontBelly;
        transformed += clamp(uBellyOffset * wBelly, -0.025, 0.025);
      }
      `
    );

    shader.vertexShader = shader.vertexShader.replace(
      '#include <project_vertex>',
      `
      #include <project_vertex>
      vCustomNormal = normalize(normalMatrix * objectNormal);
      vCustomViewDir = normalize(-mvPosition.xyz);
      vWorldNormal = normalize(mat3(modelMatrix) * objectNormal);
      vModelPosition = transformed;
      vWorldPosition = (modelMatrix * vec4(transformed, 1.0)).xyz;
      `
    );

    shader.fragmentShader = `
      uniform float uShaderMode;
      uniform float uTime;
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
      uniform vec3 uLightDir;
      varying vec3 vCustomNormal;
      varying vec3 vCustomViewDir;
      varying vec3 vWorldNormal;
      varying vec3 vModelPosition;
      varying vec3 vWorldPosition;

      float mmdGGX(float NdotH, float rough) {
        float a = rough * rough;
        float a2 = a * a;
        float d = NdotH * NdotH * (a2 - 1.0) + 1.0;
        return a2 / max(0.001, 3.14159265 * d * d);
      }
    ` + shader.fragmentShader;

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `
      #include <opaque_fragment>
      vec3 N = normalize(vCustomNormal);
      vec3 WN = normalize(vWorldNormal);
      vec3 V = normalize(vCustomViewDir);
      vec3 L = normalize((viewMatrix * vec4(normalize(uLightDir), 0.0)).xyz);
      vec3 H = normalize(L + V);

      float NdotV = clamp(dot(N, V), 0.001, 1.0);
      float NdotL = dot(N, L);
      float NdotH = max(dot(N, H), 0.0);
      float VdotH = clamp(dot(V, H), 0.0, 1.0);
      float fresnel = pow(1.0 - NdotV, 3.0);

      vec3 albedo = diffuseColor.rgb;
      float hemiMix = clamp(WN.y * 0.5 + 0.5, 0.0, 1.0);
      float rough = clamp(0.68 - uGlossiness * 0.58, 0.06, 0.88);
      vec3 col = albedo;

      if (uShaderMode < 0.5) {
        // 0: METALLIC SHADER (Studio IBL + GGX Chrome & Satin + Schlick Fresnel)
        float wrap = clamp((NdotL + 0.28) / 1.28, 0.0, 1.0);
        float D = mmdGGX(NdotH, max(0.06, rough * 0.72));
        float F = mix(0.04, 0.92, uMetallic) + (1.0 - mix(0.04, 0.92, uMetallic)) * pow(1.0 - VdotH, 5.0);
        float spec = min(2.8, D * F * 0.34) * uSpecularIntensity * smoothstep(-0.15, 0.3, NdotL);

        vec3 refl = reflect(-V, N);
        float horizon = smoothstep(-0.25, 0.80, refl.y);
        vec3 studioEnv = mix(vec3(0.14, 0.18, 0.26), vec3(1.08, 1.00, 0.92), horizon);
        vec3 metalTint = mix(vec3(1.0), albedo * 1.15, uMetallic * 0.78);
        vec3 pbrMix = mix(albedo * (0.18 + 0.90 * wrap), gl_FragColor.rgb, 0.40 + uMetallic * 0.42);
        vec3 rim = metalTint * fresnel * (0.20 + uRimIntensity * 0.75);

        col = mix(pbrMix, pbrMix * studioEnv, 0.25 + uMetallic * 0.40) + metalTint * spec + rim;

      } else if (uShaderMode < 1.5) {
        // 1: TOON SHADER (Clean Anime Cel Shading + Warm Shadow Tone + Subtle Rim)
        float steps = max(2.0, floor(uToonSteps + 0.5));
        float lit = clamp(NdotL * 0.5 + 0.5, 0.0, 1.0);
        float scaled = lit * steps;
        float bandIdx = floor(scaled);
        float frac = scaled - bandIdx;
        float soft = clamp(uToonSoftness, 0.02, 0.25);
        float celT = (bandIdx + smoothstep(0.5 - soft, 0.5 + soft, frac)) / steps;

        vec3 shadowTint = mix(vec3(0.68, 0.65, 0.82), vec3(0.85, 0.62, 0.60), clamp(uShadowDepth - 0.9, 0.0, 1.0));
        vec3 shadowCol = albedo * shadowTint * 0.82;
        vec3 litCol = albedo * 1.04;
        col = mix(shadowCol, litCol, pow(celT, 0.88));

        // Refined stylized specular highlight
        float specThresh = 0.88 - uGlossiness * 0.24;
        float celSpec = smoothstep(specThresh - 0.04, specThresh + 0.04, NdotH) * smoothstep(0.05, 0.35, NdotL);
        col += albedo * celSpec * 0.28 * uSpecularIntensity;

        // Clean subtle rim edge
        float celRim = smoothstep(0.58, 0.68, 1.0 - NdotV) * smoothstep(-0.2, 0.4, NdotL);
        col += albedo * 0.35 * celRim * uRimIntensity;

      } else if (uShaderMode < 2.5) {
        // 2: SIMPLE ANIME SHADER (Soft luminous anime wrap + warm skin fill + hair/cloth spec arc)
        float animeWrap = clamp((NdotL + 0.55) / 1.55, 0.0, 1.0);
        float bandLift = smoothstep(0.18, 0.48, animeWrap);
        vec3 warmShadow = mix(vec3(0.42, 0.40, 0.52), vec3(0.68, 0.52, 0.54), clamp(uAnimeWarmth * 0.65, 0.0, 1.0));
        vec3 animeBase = mix(albedo * warmShadow, albedo * 1.06, bandLift);

        // Soft warm skin/ambient fill
        vec3 hemiLift = mix(vec3(0.06, 0.05, 0.09), vec3(0.12, 0.10, 0.11), hemiMix) * uAnimeWarmth;
        // Stylized anisotropic anime highlight arc
        vec3 T = normalize(cross(N, vec3(0.0, 1.0, 0.001)));
        float TdotH = dot(T, H);
        float aniso = pow(max(0.0, sqrt(max(0.0, 1.0 - TdotH * TdotH))), mix(10.0, 38.0, uGlossiness));
        float softSpec = smoothstep(0.45, 0.85, aniso) * pow(NdotH, 6.0) * 0.26 * uAnimeHairSpec * uSpecularIntensity;
        vec3 animeRim = vec3(1.0, 0.92, 0.94) * pow(1.0 - NdotV, 2.8) * uRimIntensity * 0.48;

        col = animeBase + albedo * hemiLift + vec3(1.0, 0.97, 0.95) * softSpec + animeRim;

      } else {
        // 3: DLSS5 SHADER (Micro-detail derivative sharpening + local neural clarity + dermal polish)
        // Derivative unsharp detail recovery from texture & normal micro-curvature
        float lumaAl = dot(albedo, vec3(0.2126, 0.7152, 0.0722));
        float texDetail = lumaAl - (lumaAl - 0.5 * (abs(dFdx(lumaAl)) + abs(dFdy(lumaAl))));
        float edgeSharp = clamp((abs(dFdx(lumaAl)) + abs(dFdy(lumaAl))) * 4.5, 0.0, 0.24) * uDlssSharpness;
        vec3 sharpAlbedo = albedo * (1.0 + edgeSharp - 0.12 * edgeSharp) + (albedo - vec3(texDetail)) * (0.22 * uDlssSharpness);
        sharpAlbedo = max(vec3(0.0), sharpAlbedo);

        // Micro-normal curvature enhancement
        float normCurv = clamp(length(fwidth(N)) * 1.8, 0.0, 0.35);
        float wrapDiff = clamp((NdotL + 0.26) / 1.26, 0.0, 1.0);
        float shadowCurve = pow(wrapDiff, mix(0.82, 1.24, clamp(uDlssClarity * 0.65, 0.0, 1.0)));

        // Subtle warm dermal glow along shadow terminator
        float termGlow = exp(-pow((NdotL + 0.05) * 2.5, 2.0)) * (1.0 - NdotV * 0.3);
        vec3 sssTint = vec3(0.92, 0.28, 0.18) * termGlow * uDlssSkinGlow * 0.36;
        vec3 studioFill = mix(vec3(0.11, 0.13, 0.18), vec3(0.24, 0.26, 0.32), hemiMix);

        // Dual-lobe crisp GGX specular
        float specSharp = mmdGGX(NdotH, max(0.07, rough * 0.62)) * 0.036;
        float specSheen = pow(NdotH, 18.0) * 0.08;
        float dlssSpec = (specSharp + specSheen) * uSpecularIntensity * smoothstep(-0.12, 0.3, NdotL);

        // Local clarity & crisp Fresnel separation
        float cavity = mix(0.80, 1.0, pow(NdotV, 0.32)) * (1.0 - normCurv * 0.18 * uDlssClarity);
        vec3 dlssRim = vec3(0.75, 0.90, 1.0) * fresnel * uRimIntensity * (0.40 + 0.25 * uDlssClarity);

        col = sharpAlbedo * (studioFill + vec3(1.02, 0.99, 0.96) * shadowCurve * 0.96 + sssTint) * cavity;
        col += vec3(1.0, 0.98, 0.96) * dlssSpec + dlssRim;
        // Micro-clarity local S-curve
        float cl = mix(1.0, 1.18, clamp(uDlssClarity * 0.65, 0.0, 1.0));
        col = max(vec3(0.0), (col - 0.16) * cl + 0.16);
      }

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

  const useIBL = shaderId === 'metallic';

  model.originalMaterials.forEach((orig, mat) => {
    const std = mat as THREE.MeshStandardMaterial;
    if (!std.isMeshStandardMaterial) return;

    if (useIBL) {
      std.metalness = Math.max(orig.metalness, params.metallic);
      std.roughness = Math.max(0.06, 0.50 - params.glossiness * 0.42);
      std.envMapIntensity = 0.25 + params.metallic * 0.75;
    } else {
      std.metalness = 0.0;
      std.roughness = Math.max(0.16, 0.64 - params.glossiness * 0.38);
      std.envMapIntensity = 0.0;
    }
  });
}
