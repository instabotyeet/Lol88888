import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import loveNeonHeartImgUrl from '../assets/images/love_neon_outline_1796182713274.jpg';
import sakuraNeonImgUrl from '../assets/images/sakura_neon_outline_1796183022130.jpg';
import butterflyNeonImgUrl from '../assets/images/butterfly_neon_outline_1796183023208.jpg';
import crystalNeonImgUrl from '../assets/images/crystal_bow_outline_1796183024434.jpg';
import girlySparkleImgUrl from '../assets/images/girly_sparkle_glint_1796182713800.jpg';
import { buildNeonBenchGeometries, buildRoadLampGeometries, ROAD_LAMP_HEAD_Z } from './StageDecorGeometry';
import { MMDIKSolver } from './MMDIKSolver';
import {
  BodyProportions,
  BonePoseOffset,
  CameraPreset,
  CameraStudioConfig,
  CameraViewMode,
  JellyPhysicsConfig,
  LoadedMMDModel,
  MotionAnalysisReport,
  ParsedVMD,
  ParsedVPD,
  SavedModelState,
  SceneCharacterSummary,
  ShaderId,
  ShaderParams,
  StageBackdrop,
  TapJiggleZone,
  TriLightingConfig,
  TriLightingPreset,
  VideoExportQuality,
} from '../types';
import {
  applyShaderPresetToModel,
  createGlobalShaderUniforms,
  DEFAULT_BODY_PROPORTIONS,
  DEFAULT_PER_SHADER_PARAMS,
  JiggleShaderUniforms,
  syncAnatomyUniforms,
} from './ShaderLibrary';
import { DEFAULT_JELLY_CONFIG, JellyJiggleEngine } from './JellyJiggleEngine';
import { createStudioMMDCharacter, isBreastBone, isGluteBone, parsePMXOrPMD } from './PMXParser';
import { loadVRMModel } from './VRMLoader';
import { serializeVPD } from './VPDParser';
import {
  CompiledVMDBindings,
  compileVMDForCharacter,
  createBuiltinDanceVMD,
  evaluateCompiledVMDAtTime,
  evaluateVMDCameraAtTime,
  resolveBoneByVMDName,
} from './VMDParser';
import { audioSyncManager } from './AudioSyncManager';
import {
  buildClippingRigCache,
  buildMotionAnalysisReport,
  ClippingAccumulator,
  ClippingRigCache,
  evaluateMotionFrameHits,
} from './MotionAnalyzer';

export const TRI_LIGHTING_PRESETS: Record<Exclude<TriLightingPreset, 'custom'>, TriLightingConfig> = {
  studio_neutral: {
    preset: 'studio_neutral',
    keyColor: '#fff5ea',
    keyIntensity: 1.0,
    keyAzimuth: 32,
    keyElevation: 48,
    fillColor: '#8fa8d6',
    fillIntensity: 0.35,
    rimColor: '#a5f3fc',
    rimIntensity: 0.48,
  },
  warm_idol: {
    preset: 'warm_idol',
    keyColor: '#ffe8d6',
    keyIntensity: 1.12,
    keyAzimuth: 26,
    keyElevation: 44,
    fillColor: '#fda4af',
    fillIntensity: 0.42,
    rimColor: '#fef08a',
    rimIntensity: 0.62,
  },
  cyber_neon: {
    preset: 'cyber_neon',
    keyColor: '#e0f2fe',
    keyIntensity: 0.96,
    keyAzimuth: -35,
    keyElevation: 42,
    fillColor: '#a855f7',
    fillIntensity: 0.50,
    rimColor: '#00f0ff',
    rimIntensity: 0.85,
  },
  sunset_gold: {
    preset: 'sunset_gold',
    keyColor: '#ffb36b',
    keyIntensity: 1.18,
    keyAzimuth: 52,
    keyElevation: 26,
    fillColor: '#6366f1',
    fillIntensity: 0.36,
    rimColor: '#fb7185',
    rimIntensity: 0.72,
  },
};

// Pre-allocated math helpers (zero GC inside render loop & tap raycast)
const _camTarget = new THREE.Vector3(0, 0.95, 0);
const _camGoalPos = new THREE.Vector3();
const _camGoalTarget = new THREE.Vector3();
const _poseEuler = new THREE.Euler();
const _poseConjC = new THREE.Quaternion();
const _poseConjCInv = new THREE.Quaternion();
const _vpdDeltaQ = new THREE.Quaternion();
const _vpdEuler = new THREE.Euler(0, 0, 0, 'XYZ');
const _grantDeltaQ = new THREE.Quaternion();
const _grantLerpQ = new THREE.Quaternion();
const _grantVec = new THREE.Vector3();
const _raycaster = new THREE.Raycaster();
const _pointerNdc = new THREE.Vector2();
const _raySphereCenter = new THREE.Vector3();
const _rayToCenter = new THREE.Vector3();
const _hitBoneWorld = new THREE.Vector3();
const _hitBoneWorldB = new THREE.Vector3();
const _camRightVec = new THREE.Vector3();
const _camUpVec = new THREE.Vector3();
const _camLookDir = new THREE.Vector3();
const _camSwipeAccel = new THREE.Vector3();
const _holdDriveVec = new THREE.Vector3();
const _gazeHeadPos = new THREE.Vector3();
const _gazeToCam = new THREE.Vector3();
const _gazeHeadQuat = new THREE.Quaternion();
const _gazeEuler = new THREE.Euler(0, 0, 0, 'YXZ');
const _gazeDeltaQ = new THREE.Quaternion();
const _followDesiredTarget = new THREE.Vector3();
const _followBoneA = new THREE.Vector3();
const _followBoneB = new THREE.Vector3();
const _followDelta = new THREE.Vector3();
const _shakeSavedCamPos = new THREE.Vector3();
const _shakeSavedTarget = new THREE.Vector3();
const _shakeSavedCamQuat = new THREE.Quaternion();
const _shakeRollQuat = new THREE.Quaternion();
const _triFillVec = new THREE.Vector3();

interface GazeRigState {
  neckBone: THREE.Bone | null;
  headBone: THREE.Bone | null;
  bothEyesBone: THREE.Bone | null;
  leftEyeBone: THREE.Bone | null;
  rightEyeBone: THREE.Bone | null;
  blinkMorphs: { influences: number[]; index: number }[];
  blinkTimer: number;
  blinkDuration: number;
  doubleBlinkPending: boolean;
  currentBlink: number;
  headYaw: number;
  headPitch: number;
  eyeYaw: number;
  eyePitch: number;
}

interface HitBoneCache {
  headBone: THREE.Bone | null;
  chestCenterBone: THREE.Bone | null;
  chestLeftBone: THREE.Bone | null;
  chestRightBone: THREE.Bone | null;
  hipCenterBone: THREE.Bone | null;
  gluteLeftBone: THREE.Bone | null;
  gluteRightBone: THREE.Bone | null;
  thighLeftBone: THREE.Bone | null;
  thighRightBone: THREE.Bone | null;
  kneeLeftBone: THREE.Bone | null;
  kneeRightBone: THREE.Bone | null;
  armLeftBone: THREE.Bone | null;
  elbowLeftBone: THREE.Bone | null;
  armRightBone: THREE.Bone | null;
  elbowRightBone: THREE.Bone | null;
}

const _grantAxis = new THREE.Vector3();

interface CompiledGrantEntry {
  bone: THREE.Bone;
  parent: THREE.Bone;
  ratio: number;
  grantRotation: boolean;
  grantTranslation: boolean;
  localGrant: boolean;
  preGrantParentQuat: THREE.Quaternion;
  restParentPos?: THREE.Vector3;
  restParentQuat?: THREE.Quaternion;
}

interface CompiledPoseOverrideEntry {
  bone: THREE.Bone;
  quat: THREE.Quaternion;
  posOffset?: THREE.Vector3;
}

interface CompiledMorphOverrideEntry {
  influences: number[];
  index: number;
  weight: number;
}

export interface SceneCharacterSlot {
  id: string;
  model: LoadedMMDModel;
  uniforms: JiggleShaderUniforms;
  jiggleEngine: JellyJiggleEngine;
  bonesByName: Map<string, THREE.Bone>;
  restPositions: Map<THREE.Bone, THREE.Vector3>;
  restQuaternions: Map<THREE.Bone, THREE.Quaternion>;
  restPosList: (THREE.Vector3 | undefined)[];
  restQuatList: (THREE.Quaternion | undefined)[];
  compiledGrants: CompiledGrantEntry[];
  compiledPoseOverrides: CompiledPoseOverrideEntry[];
  compiledMorphOverrides: CompiledMorphOverrideEntry[];
  compiledVMD: CompiledVMDBindings | null;
  ikSolver: MMDIKSolver | null;
  ikTargetNames: string[];
  legIkLinkBones: Set<THREE.Bone>;
  hitBones: HitBoneCache;
  gazeRig: GazeRigState;
  clippingRig: ClippingRigCache;
  skeletonHelper: THREE.SkeletonHelper | null;
  contactShadow: THREE.Mesh;
  poseOverrides: Map<string, BonePoseOffset>;
  vpdPosOverrides: Map<string, THREE.Vector3>;
  morphOverrides: Map<string, number>;
  bodyProportions: BodyProportions;
  posX: number;
  posZ: number;
  rotationY: number;
  manualPositioned: boolean;
  holdSwayPos: THREE.Vector3;
  holdSwayVel: THREE.Vector3;
  holdTargetSway: THREE.Vector3;
  holdYaw: number;
  holdYawVel: number;
  holdTargetYaw: number;
}

export interface EngineSnapshotCallbacks {
  onTimeUpdate?: (time: number, duration: number) => void;
  onFpsUpdate?: (fps: number) => void;
  onModelLoaded?: (model: LoadedMMDModel, cast: SceneCharacterSummary[], activeId: string) => void;
  onCastChanged?: (cast: SceneCharacterSummary[], activeId: string, activeModel: LoadedMMDModel | null) => void;
  onPokeFeedback?: (zone: TapJiggleZone) => void;
  onHoldJiggleChange?: (active: boolean, zone?: TapJiggleZone) => void;
  onContextLost?: (lost: boolean) => void;
}

export class MMDStageEngine {
  container: HTMLDivElement;
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  controls: OrbitControls;
  isSoftwareGl = false;
  isMobileDevice = false;

  // Lighting & Stage
  keyLight: THREE.DirectionalLight;
  fillLight: THREE.DirectionalLight;
  rimLight: THREE.DirectionalLight;
  hemiLight: THREE.HemisphereLight;
  currentBackdrop: StageBackdrop = 'vanilla_normal';
  stageNeonColor = '#ff2e74';
  private vanillaStageGroup: THREE.Group;
  private vanillaFloorMat: THREE.MeshStandardMaterial;
  private vanillaBorderMat: THREE.MeshStandardMaterial;
  private vanillaNeonRingMat: THREE.MeshBasicMaterial;
  private vanillaHaloMat: THREE.MeshBasicMaterial;
  private vanillaHeartMat: THREE.ShaderMaterial;
  private vanillaSparkleMat: THREE.ShaderMaterial;
  private vanillaHeartGeo: THREE.BufferGeometry;
  private vanillaSparkleGeo: THREE.BufferGeometry;
  private vanillaHeartTex: THREE.CanvasTexture;
  private vanillaSakuraTex: THREE.CanvasTexture;
  private vanillaButterflyTex: THREE.CanvasTexture;
  private vanillaCrystalTex: THREE.CanvasTexture;
  private vanillaSparkleTex: THREE.CanvasTexture;
  private vanillaHaloTex: THREE.CanvasTexture;
  private vanillaLampPostGeo: THREE.BufferGeometry;
  private vanillaLampOutlineGeo: THREE.BufferGeometry;
  private vanillaLampBulbGeo: THREE.BufferGeometry;
  private vanillaLampBeamGeo: THREE.BufferGeometry;
  private vanillaLampPostMat: THREE.MeshStandardMaterial;
  private vanillaLampOutlineMat: THREE.MeshBasicMaterial;
  private vanillaLampBulbMat: THREE.MeshBasicMaterial;
  private vanillaLampBeamMat: THREE.ShaderMaterial;
  private vanillaBenchFrameGeo: THREE.BufferGeometry;
  private vanillaBenchCushionGeo: THREE.BufferGeometry;
  private vanillaBenchNeonGeo: THREE.BufferGeometry;
  private vanillaBenchFrameMat: THREE.MeshStandardMaterial;
  private vanillaBenchCushionMat: THREE.MeshStandardMaterial;
  private vanillaBenchNeonMat: THREE.MeshBasicMaterial;
  private floorSpotUniforms = {
    uSpotCenterXZ: { value: new THREE.Vector2(0, 0) },
    uSpotGlowColor: { value: new THREE.Color(0xff146c) },
    uLampPools: {
      value: [
        new THREE.Vector2(),
        new THREE.Vector2(),
        new THREE.Vector2(),
        new THREE.Vector2(),
        new THREE.Vector2(),
        new THREE.Vector2(),
      ],
    },
  };
  private lampSwayUniforms = {
    uLampTime: { value: 0 },
    uLampJiggle: { value: new THREE.Vector2(0, 0) },
  };
  private lampJiggle = { x: 0, z: 0, vx: 0, vz: 0 };
  private prevActiveChestY = 0;
  private activeChestYInit = false;
  private vanillaFloorFogGeo: THREE.BufferGeometry;
  private vanillaFloorFogMat: THREE.ShaderMaterial;
  private vanillaFloorFogMesh: THREE.Mesh;
  stageFloorFog = true;
  private contactShadowTex: THREE.CanvasTexture;

  // Multi-Model Scene Cast
  characters: SceneCharacterSlot[] = [];
  activeCharacterId: string | null = null;
  private fallbackJiggle = new JellyJiggleEngine();

  // Motion & Playback
  activeVMD: ParsedVMD | null = null;
  isPlaying = true;
  currentTime = 0;
  playbackSpeed = 1.0;
  useVMDCamera = false;
  cameraMode: CameraViewMode = 'free360';
  freeViewMode: 'free360' = 'free360';
  autoOrbit360 = false;
  cameraStudio: CameraStudioConfig = {
    alwaysCenter: true,
    followTarget: 'body',
    shakePreset: 'off',
    shakeIntensity: 1.0,
  };
  private followTargetInitialized = false;
  showSkeleton = false;
  eyeTracking = true;
  autoBlink = true;
  showClipMarkers = false;
  private clipMarkerGroup: THREE.Group;
  private clipMarkerMeshes: THREE.Mesh[] = [];
  private activeScanCancel: (() => void) | null = null;

  private camTransitionActive = false;

  // Motion-aware Physics 2 Jiggle Experiment Defaults
  jellyConfig: JellyPhysicsConfig = {
    ...DEFAULT_JELLY_CONFIG,
    parts: { ...DEFAULT_JELLY_CONFIG.parts },
  };

  shaderId: ShaderId = 'dlss5';
  shaderParams: ShaderParams = { ...DEFAULT_PER_SHADER_PARAMS.dlss5 };
  triLighting: TriLightingConfig = { ...TRI_LIGHTING_PRESETS.studio_neutral };

  private frameId = 0;
  private disposed = false;
  private lastTickMs = performance.now();
  private lastHudNotifyMs = 0;
  private fpsFrameCount = 0;
  private fpsWindowStart = performance.now();
  private isExportRecording = false;
  private pointerDownPos = { x: 0, y: 0, time: 0 };
  private holdGesture = {
    pointerId: -1,
    startX: 0,
    startY: 0,
    lastX: 0,
    lastY: 0,
    startTime: 0,
    lastMoveTime: 0,
    holdActive: false,
    timerId: 0,
    slotId: '',
    zone: 'all' as TapJiggleZone,
    driveX: 0,
    driveY: 0,
    driveZ: 0,
    yawDrive: 0,
  };
  private prevCamAzimuth = 0;
  private camAzimuthInitialized = false;
  private smoothOrbitYawVel = 0;
  private swipeDriveActive = false;
  private callbacks: EngineSnapshotCallbacks;

  constructor(container: HTMLDivElement, callbacks: EngineSnapshotCallbacks = {}) {
    this.container = container;
    this.callbacks = callbacks;

    const glProbe = document.createElement('canvas').getContext('webgl2');
    if (glProbe) {
      const ext = glProbe.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : glProbe.RENDERER;
      const gpu = String(glProbe.getParameter(param));
      glProbe.getExtension('WEBGL_lose_context')?.loseContext();
      this.isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    } else {
      this.isSoftwareGl = true;
    }

    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    this.isMobileDevice = w < 820 || /Android|Mobile|Mali|Helio/i.test(navigator.userAgent);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      alpha: true,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
      stencil: false,
    });
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(this.computeTargetPixelRatio());
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.04;
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.touchAction = 'none';
    container.appendChild(this.renderer.domElement);

    this.renderer.domElement.addEventListener('webglcontextlost', this.onContextLost);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.onContextRestored);
    this.renderer.domElement.addEventListener('pointerdown', this.onPointerDown);
    this.renderer.domElement.addEventListener('pointerup', this.onPointerUp);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0b0d12);
    this.scene.fog = new THREE.FogExp2(0x0b0d12, 0.045);

    this.camera = new THREE.PerspectiveCamera(40, w / h, 0.05, 80);
    this.camera.position.set(0, 1.15, 2.75);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.set(0, 0.92, 0);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.09;
    this.controls.rotateSpeed = 0.85;
    this.controls.zoomSpeed = 0.9;
    this.controls.panSpeed = 0.75;
    this.controls.enablePan = !this.cameraStudio.alwaysCenter;
    this.controls.screenSpacePanning = true;
    this.controls.minDistance = 0.35;
    this.controls.maxDistance = 16;
    this.controls.minPolarAngle = 0.04;
    this.controls.maxPolarAngle = Math.PI - 0.04;
    this.controls.minAzimuthAngle = -Infinity;
    this.controls.maxAzimuthAngle = Infinity;
    this.controls.enabled = true;

    this.controls.addEventListener('start', this.onCameraControlStart);
    this.controls.update();

    // 3-Point Tri-Lighting Studio Rig (single shadow-casting KeyLight for locked 60fps on mobile)
    this.hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x1e2230, 0.62);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xfff5ea, 1.30);
    this.keyLight.position.set(2.8, 4.5, 3.2);
    this.keyLight.castShadow = !this.isSoftwareGl;
    if (this.keyLight.castShadow) {
      const shadowRes = this.isMobileDevice ? 512 : 1024;
      this.keyLight.shadow.mapSize.set(shadowRes, shadowRes);
      this.keyLight.shadow.camera.near = 0.5;
      this.keyLight.shadow.camera.far = 11.5;
      this.keyLight.shadow.camera.left = -1.75;
      this.keyLight.shadow.camera.right = 1.75;
      this.keyLight.shadow.camera.top = 2.2;
      this.keyLight.shadow.camera.bottom = -0.3;
      this.keyLight.shadow.bias = -0.0005;
      this.keyLight.shadow.normalBias = 0.02;
    }
    this.scene.add(this.keyLight);

    this.fillLight = new THREE.DirectionalLight(0x8fa8d6, 0.38);
    this.fillLight.position.set(-3.2, 1.6, 2.2);
    this.fillLight.castShadow = false;
    this.scene.add(this.fillLight);

    this.rimLight = new THREE.DirectionalLight(0x7dd3fc, 0.78);
    this.rimLight.position.set(-2.5, 2.5, -3.0);
    this.rimLight.castShadow = false;
    this.scene.add(this.rimLight);

    // -------------------------------------------------------------
    // Pre-allocated Themed Neon Stage & GPU Particles (Helio G96 60 FPS Optimized)
    // Shared across Love Neon, Sakura Neon, Fairy Butterfly & Crystal Prism
    // -------------------------------------------------------------
    this.vanillaStageGroup = new THREE.Group();
    this.vanillaStageGroup.visible = true;

    const vanillaRimGeo = new THREE.CylinderGeometry(6.6, 6.8, 0.04, 32, 1, true);
    const vanillaTopGeo = new THREE.CircleGeometry(6.6, 32);
    this.vanillaFloorMat = new THREE.MeshStandardMaterial({
      color: 0xf4b6cd,
      roughness: 0.30,
      metalness: 0.10,
    });
    // Night-spotlight area-of-effect shader: dark outer stage, bright inside hero & road-lamp beam footprints
    this.vanillaFloorMat.customProgramCacheKey = () => 'night-floor-spotlight-v1';
    this.vanillaFloorMat.onBeforeCompile = (shader) => {
      shader.uniforms.uSpotCenterXZ = this.floorSpotUniforms.uSpotCenterXZ;
      shader.uniforms.uSpotGlowColor = this.floorSpotUniforms.uSpotGlowColor;
      shader.uniforms.uLampPools = this.floorSpotUniforms.uLampPools;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          varying vec2 vFloorXZ;`
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          vFloorXZ = (modelMatrix * vec4(transformed, 1.0)).xz;`
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform vec2 uSpotCenterXZ;
          uniform vec3 uSpotGlowColor;
          uniform vec2 uLampPools[6];
          varying vec2 vFloorXZ;`
        )
        .replace(
          '#include <opaque_fragment>',
          `float dHero = length(vFloorXZ - uSpotCenterXZ);
          float heroSpot = 1.0 - smoothstep(1.18, 1.92, dHero);
          float lampSpot = 0.0;
          float lampCore = 0.0;
          for (int k = 0; k < 6; k++) {
            float dL = length(vFloorXZ - uLampPools[k]);
            lampSpot = max(lampSpot, 1.0 - smoothstep(0.66, 1.32, dL));
            lampCore = max(lampCore, 1.0 - smoothstep(0.18, 0.88, dL));
          }
          float litArea = max(heroSpot, lampSpot);
          outgoingLight *= mix(0.065, 1.08, litArea);
          outgoingLight += uSpotGlowColor * (lampCore * 0.42 + lampSpot * 0.14 + heroSpot * 0.12);
          #include <opaque_fragment>`
        );
    };
    const vanillaRim = new THREE.Mesh(vanillaRimGeo, this.vanillaFloorMat);
    vanillaRim.position.y = 0.02;
    const vanillaFloor = new THREE.Mesh(vanillaTopGeo, this.vanillaFloorMat);
    vanillaFloor.rotation.x = -Math.PI / 2;
    vanillaFloor.position.y = 0.04;
    vanillaFloor.receiveShadow = !this.isSoftwareGl;
    this.vanillaStageGroup.add(vanillaRim);
    this.vanillaStageGroup.add(vanillaFloor);

    // Dark night metallic stage trim border (recolored per theme)
    const borderRingGeo = new THREE.RingGeometry(6.48, 6.76, 36);
    this.vanillaBorderMat = new THREE.MeshStandardMaterial({
      color: 0x3b1326,
      roughness: 0.34,
      metalness: 0.46,
    });
    const borderRing = new THREE.Mesh(borderRingGeo, this.vanillaBorderMat);
    borderRing.rotation.x = -Math.PI / 2;
    borderRing.position.y = 0.042;
    this.vanillaStageGroup.add(borderRing);

    // Crisp Neon Stage Outline Rings (Additive glow, transparent inside)
    this.vanillaNeonRingMat = new THREE.MeshBasicMaterial({
      color: 0xff0a5c,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const loveOuterRing = new THREE.Mesh(new THREE.RingGeometry(6.30, 6.45, 44), this.vanillaNeonRingMat);
    loveOuterRing.rotation.x = -Math.PI / 2;
    loveOuterRing.position.y = 0.045;
    this.vanillaStageGroup.add(loveOuterRing);

    const loveInnerRing = new THREE.Mesh(new THREE.RingGeometry(2.05, 2.13, 44), this.vanillaNeonRingMat);
    loveInnerRing.rotation.x = -Math.PI / 2;
    loveInnerRing.position.y = 0.045;
    this.vanillaStageGroup.add(loveInnerRing);

    // Subtle soft radial halo along rim (kept muted so night-spotlight contrast pops!)
    this.vanillaHaloTex = this.createRadialNeonHaloTexture();
    this.vanillaHaloMat = new THREE.MeshBasicMaterial({
      color: 0xff0858,
      map: this.vanillaHaloTex,
      transparent: true,
      opacity: 0.34,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const haloRing = new THREE.Mesh(new THREE.PlaneGeometry(14.2, 14.2), this.vanillaHaloMat);
    haloRing.rotation.x = -Math.PI / 2;
    haloRing.position.y = 0.043;
    this.vanillaStageGroup.add(haloRing);

    // Mipmapped 256px textures so thin neon outlines stay crisp & anti-aliased at all sprite sizes
    const maxAniso = Math.min(4, this.renderer.capabilities.getMaxAnisotropy?.() || 1);
    this.vanillaHeartTex = this.createKeyedNeonTexture(loveNeonHeartImgUrl, 256, 13, maxAniso, 0.12, 'heart');
    this.vanillaSakuraTex = this.createKeyedNeonTexture(sakuraNeonImgUrl, 256, 15, maxAniso, 0.04, 'ring');
    this.vanillaButterflyTex = this.createKeyedNeonTexture(butterflyNeonImgUrl, 256, 15, maxAniso, 0.04, 'ring');
    this.vanillaCrystalTex = this.createKeyedNeonTexture(crystalNeonImgUrl, 256, 15, maxAniso, 0.04, 'ring');
    this.vanillaSparkleTex = this.createKeyedNeonTexture(girlySparkleImgUrl, 128, 12, maxAniso, 0.02, 'sparkle');

    // GPU Particle Layer 1: Slowly rising themed hollow neon outlines (follows dancer + frames whole stage)
    const heartCount = this.isMobileDevice ? 48 : 64;
    const heartPos = new Float32Array(heartCount * 3);
    const heartParams = new Float32Array(heartCount * 4);
    const heartFollow = new Float32Array(heartCount);
    for (let i = 0; i < heartCount; i++) {
      const h1 = Math.sin(i * 12.9898 + 1.23) * 43758.5453;
      const r1 = h1 - Math.floor(h1);
      const h2 = Math.sin(i * 78.233 + 4.56) * 43758.5453;
      const r2 = h2 - Math.floor(h2);
      const h3 = Math.sin(i * 39.425 + 7.89) * 43758.5453;
      const r3 = h3 - Math.floor(h3);

      const isFollower = i % 2 === 0;
      const angle = i * 2.399963 + r1 * 0.48;
      const radius = isFollower ? 0.52 + r2 * 1.65 : 1.95 + r2 * 3.35;
      heartPos[i * 3] = Math.cos(angle) * radius;
      heartPos[i * 3 + 1] = 0.12;
      heartPos[i * 3 + 2] = Math.sin(angle) * radius;

      heartParams[i * 4] = i / heartCount + r1 * 0.04;
      heartParams[i * 4 + 1] = 0.24 + r2 * 0.16;
      heartParams[i * 4 + 2] = 0.46 + r3 * 0.36;
      heartParams[i * 4 + 3] = r1;
      heartFollow[i] = isFollower ? 1.0 : 0.0;
    }

    this.vanillaHeartGeo = new THREE.BufferGeometry();
    this.vanillaHeartGeo.setAttribute('position', new THREE.BufferAttribute(heartPos, 3));
    this.vanillaHeartGeo.setAttribute('aParams', new THREE.BufferAttribute(heartParams, 4));
    this.vanillaHeartGeo.setAttribute('aFollow', new THREE.BufferAttribute(heartFollow, 1));

    this.vanillaHeartMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: this.renderer.getPixelRatio() },
        uMaxPointSize: { value: this.isMobileDevice ? 86.0 : 122.0 },
        uMap: { value: this.vanillaHeartTex },
        uGlowBoost: { value: 2.15 },
        uMotionMode: { value: 0.0 },
        uFocusXZ: { value: new THREE.Vector2(0, 0) },
        uTintA: { value: new THREE.Color(0xff004c) },
        uTintB: { value: new THREE.Color(0xff1e78) },
        uTintC: { value: new THREE.Color(0xff4da6) },
      },
      vertexShader: `
        uniform float uTime;
        uniform float uPixelRatio;
        uniform float uMaxPointSize;
        uniform float uMotionMode;
        uniform vec2 uFocusXZ;
        uniform vec3 uTintA;
        uniform vec3 uTintB;
        uniform vec3 uTintC;
        attribute vec4 aParams;
        attribute float aFollow;
        varying float vAlpha;
        varying float vRot;
        varying vec3 vTint;
        void main() {
          float speedMult = uMotionMode > 1.5 ? 0.20 : 0.25;
          float life = fract(aParams.x + uTime * (aParams.y * speedMult));
          vec3 p = position;
          p.x += uFocusXZ.x * aFollow;
          p.z += uFocusXZ.y * aFollow;
          p.y += life * (aFollow > 0.5 ? 2.55 : 3.50);
          float swayT = uTime * (uMotionMode > 0.5 && uMotionMode < 1.5 ? 1.25 : 0.85) + aParams.w * 6.28318;
          float swayAmp = uMotionMode > 0.5 && uMotionMode < 1.5 ? 0.20 : 0.13;
          p.x += sin(swayT) * (swayAmp + 0.14 * life);
          p.z += cos(swayT * 0.81) * (swayAmp + 0.14 * life);
          float fadeIn = smoothstep(0.0, 0.12, life);
          float fadeOut = 1.0 - smoothstep(0.70, 1.0, life);
          float pulse = 0.92 + 0.08 * sin(uTime * 2.4 + aParams.w * 12.0);
          vAlpha = fadeIn * fadeOut * (0.90 + 0.10 * sin(uTime * 3.0 + aParams.x * 16.0));
          float tiltAmp = uMotionMode > 1.5 ? 0.14 : (uMotionMode > 0.5 ? 0.30 : 0.24);
          vRot = sin(uTime * 1.15 + aParams.w * 9.0) * tiltAmp;
          float sel = fract(aParams.w * 3.73);
          vTint = sel < 0.5 ? mix(uTintA, uTintB, sel * 2.0) : mix(uTintB, uTintC, (sel - 0.5) * 2.0);
          vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mvPos;
          float distScale = 350.0 / max(0.85, -mvPos.z);
          gl_PointSize = clamp(aParams.z * pulse * uPixelRatio * distScale, 14.0, uMaxPointSize);
        }
      `,
      fragmentShader: `
        uniform sampler2D uMap;
        uniform float uGlowBoost;
        varying float vAlpha;
        varying float vRot;
        varying vec3 vTint;
        void main() {
          vec2 uv = gl_PointCoord - 0.5;
          float c = cos(vRot);
          float s = sin(vRot);
          vec2 ruv = vec2(uv.x * c - uv.y * s, uv.x * s + uv.y * c) + 0.5;
          if (ruv.x < 0.0 || ruv.x > 1.0 || ruv.y < 0.0 || ruv.y > 1.0) discard;
          vec4 tex = texture2D(uMap, ruv);
          float strength = max(tex.a, max(tex.r, max(tex.g, tex.b)));
          if (strength < 0.02) discard;
          float lum = max(tex.r, max(tex.g, tex.b));
          vec3 vividTint = mix(vTint * max(lum, strength) * 1.35, tex.rgb * (0.78 + 0.52 * vTint), 0.56);
          vec3 col = mix(vividTint, vec3(1.0, 0.94, 0.97), smoothstep(0.68, 0.99, lum) * 0.65);
          gl_FragColor = vec4(col * uGlowBoost * vAlpha, clamp(strength * vAlpha * 1.15, 0.0, 1.0));
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const vanillaHeartPoints = new THREE.Points(this.vanillaHeartGeo, this.vanillaHeartMat);
    vanillaHeartPoints.frustumCulled = false;
    vanillaHeartPoints.renderOrder = 6;
    this.vanillaStageGroup.add(vanillaHeartPoints);

    // GPU Particle Layer 2: Delicate girly sparkles ✨ rising & twinkling around dancer and stage
    const sparkleCount = this.isMobileDevice ? 96 : 136;
    const spPos = new Float32Array(sparkleCount * 3);
    const spParams = new Float32Array(sparkleCount * 4);
    const spFollow = new Float32Array(sparkleCount);
    for (let i = 0; i < sparkleCount; i++) {
      const h1 = Math.sin(i * 41.123 + 2.71) * 43758.5453;
      const r1 = h1 - Math.floor(h1);
      const h2 = Math.sin(i * 93.719 + 5.13) * 43758.5453;
      const r2 = h2 - Math.floor(h2);
      const h3 = Math.sin(i * 19.371 + 8.42) * 43758.5453;
      const r3 = h3 - Math.floor(h3);

      const isFollower = i % 2 === 0;
      const angle = i * 2.399963 + r2 * 0.65;
      const radius = isFollower ? 0.42 + r1 * 2.15 : 1.75 + r1 * 4.05;
      spPos[i * 3] = Math.cos(angle) * radius;
      spPos[i * 3 + 1] = 0.06;
      spPos[i * 3 + 2] = Math.sin(angle) * radius;

      spParams[i * 4] = i / sparkleCount + r3 * 0.07;
      spParams[i * 4 + 1] = 0.20 + r2 * 0.22;
      spParams[i * 4 + 2] = 0.12 + r3 * 0.15;
      spParams[i * 4 + 3] = r1;
      spFollow[i] = isFollower ? 1.0 : 0.0;
    }

    this.vanillaSparkleGeo = new THREE.BufferGeometry();
    this.vanillaSparkleGeo.setAttribute('position', new THREE.BufferAttribute(spPos, 3));
    this.vanillaSparkleGeo.setAttribute('aParams', new THREE.BufferAttribute(spParams, 4));
    this.vanillaSparkleGeo.setAttribute('aFollow', new THREE.BufferAttribute(spFollow, 1));

    this.vanillaSparkleMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: this.renderer.getPixelRatio() },
        uMaxPointSize: { value: this.isMobileDevice ? 42.0 : 58.0 },
        uMap: { value: this.vanillaSparkleTex },
        uFocusXZ: { value: new THREE.Vector2(0, 0) },
        uTintA: { value: new THREE.Color(0xfff4f8) },
        uTintB: { value: new THREE.Color(0xff4295) },
        uTintC: { value: new THREE.Color(0xff0858) },
      },
      vertexShader: `
        uniform float uTime;
        uniform float uPixelRatio;
        uniform float uMaxPointSize;
        uniform vec2 uFocusXZ;
        uniform vec3 uTintA;
        uniform vec3 uTintB;
        uniform vec3 uTintC;
        attribute vec4 aParams;
        attribute float aFollow;
        varying float vAlpha;
        varying float vRot;
        varying vec3 vTint;
        void main() {
          float life = fract(aParams.x + uTime * (aParams.y * 0.26));
          vec3 p = position;
          p.x += uFocusXZ.x * aFollow;
          p.z += uFocusXZ.y * aFollow;
          p.y += life * (aFollow > 0.5 ? 2.60 : 3.45);
          float swirl = uTime * 0.6 + aParams.w * 6.28318;
          p.x += sin(swirl) * 0.15;
          p.z += cos(swirl * 0.9) * 0.15;
          float fadeIn = smoothstep(0.0, 0.12, life);
          float fadeOut = 1.0 - smoothstep(0.72, 1.0, life);
          float twinkle = 0.30 + 0.70 * pow(0.5 + 0.5 * sin(uTime * (2.8 + aParams.w * 3.4) + aParams.x * 36.0), 2.0);
          vAlpha = fadeIn * fadeOut * twinkle;
          vRot = aParams.w * 6.28318 + uTime * (0.35 - aParams.w * 0.7);
          float sel = fract(aParams.w * 5.19);
          vTint = sel < 0.5 ? mix(uTintA, uTintB, sel * 2.0) : mix(uTintB, uTintC, (sel - 0.5) * 2.0);
          vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mvPos;
          float distScale = 320.0 / max(0.85, -mvPos.z);
          gl_PointSize = clamp(aParams.z * (0.75 + 0.45 * twinkle) * uPixelRatio * distScale, 5.0, uMaxPointSize);
        }
      `,
      fragmentShader: `
        uniform sampler2D uMap;
        varying float vAlpha;
        varying float vRot;
        varying vec3 vTint;
        void main() {
          vec2 uv = gl_PointCoord - 0.5;
          float c = cos(vRot);
          float s = sin(vRot);
          vec2 ruv = vec2(uv.x * c - uv.y * s, uv.x * s + uv.y * c) + 0.5;
          if (ruv.x < 0.0 || ruv.x > 1.0 || ruv.y < 0.0 || ruv.y > 1.0) discard;
          vec4 tex = texture2D(uMap, ruv);
          float strength = max(tex.a, max(tex.r, max(tex.g, tex.b)));
          if (strength < 0.025) discard;
          vec3 col = tex.rgb * vTint * 1.62;
          gl_FragColor = vec4(col * vAlpha, strength * vAlpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const vanillaSparklePoints = new THREE.Points(this.vanillaSparkleGeo, this.vanillaSparkleMat);
    vanillaSparklePoints.frustumCulled = false;
    vanillaSparklePoints.renderOrder = 7;
    this.vanillaStageGroup.add(vanillaSparklePoints);

    // Scenic Perimeter Kawaii Neon Road Lamps with Downward Spotlight Beams (6 lamps via 4 InstancedMesh draw calls)
    const lampPlacements = [
      { angle: -2.10, radius: 5.18, scale: 1.0 },
      { angle: -1.26, radius: 5.10, scale: 1.04 },
      { angle: -0.45, radius: 5.26, scale: 1.06 },
      { angle: 0.45, radius: 5.26, scale: 1.06 },
      { angle: 1.26, radius: 5.10, scale: 1.04 },
      { angle: 2.10, radius: 5.18, scale: 1.0 },
    ];
    const lampCount = lampPlacements.length;
    const lampGeos = buildRoadLampGeometries();
    this.vanillaLampPostGeo = lampGeos.postGeo;
    this.vanillaLampOutlineGeo = lampGeos.outlineGeo;
    this.vanillaLampBulbGeo = lampGeos.bulbGeo;
    this.vanillaLampBeamGeo = lampGeos.beamGeo;

    const attachLampSway = (mat: THREE.Material, cacheKey: string, jiggleWeight: number) => {
      mat.customProgramCacheKey = () => cacheKey;
      mat.onBeforeCompile = (shader) => {
        shader.uniforms.uLampTime = this.lampSwayUniforms.uLampTime;
        shader.uniforms.uLampJiggle = this.lampSwayUniforms.uLampJiggle;
        shader.vertexShader = shader.vertexShader
          .replace(
            '#include <common>',
            `#include <common>
            uniform float uLampTime;
            uniform vec2 uLampJiggle;`
          )
          .replace(
            '#include <begin_vertex>',
            `#include <begin_vertex>
            float lampH = clamp(transformed.y / 2.40, 0.0, 1.25);
            float lampBend = lampH * lampH;
            float lampPhase = 0.0;
            #ifdef USE_INSTANCING
              lampPhase = instanceMatrix[3][0] * 0.72 + instanceMatrix[3][2] * 1.14;
            #endif
            float swayX = sin(uLampTime * 1.35 + lampPhase) * 0.024;
            float swayZ = cos(uLampTime * 1.10 + lampPhase * 0.85) * 0.020;
            float jigX = uLampJiggle.x * ${jiggleWeight.toFixed(2)};
            float jigZ = uLampJiggle.y * ${jiggleWeight.toFixed(2)};
            transformed.x += (swayX + jigX) * lampBend;
            transformed.z += (swayZ + jigZ) * lampBend;`
          );
      };
    };

    this.vanillaLampPostMat = new THREE.MeshStandardMaterial({
      color: 0x261724,
      roughness: 0.36,
      metalness: 0.52,
    });
    attachLampSway(this.vanillaLampPostMat, 'lamp-post-sway-v1', 0.24);

    this.vanillaLampOutlineMat = new THREE.MeshBasicMaterial({
      color: 0xff146c,
      transparent: true,
      opacity: 0.98,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    attachLampSway(this.vanillaLampOutlineMat, 'lamp-outline-sway-v1', 0.24);

    this.vanillaLampBulbMat = new THREE.MeshBasicMaterial({
      color: 0xffd1e6,
      transparent: true,
      opacity: 0.96,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    attachLampSway(this.vanillaLampBulbMat, 'lamp-bulb-sway-v1', 0.24);

    this.vanillaLampBeamMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uBeamColor: { value: new THREE.Color(0xff146c) },
        uIntensity: { value: 0.44 },
        uLampTime: this.lampSwayUniforms.uLampTime,
        uLampJiggle: this.lampSwayUniforms.uLampJiggle,
      },
      vertexShader: `
        uniform float uLampTime;
        uniform vec2 uLampJiggle;
        varying vec2 vBeamUv;
        varying vec3 vBeamViewNormal;
        varying vec3 vBeamViewPos;
        void main() {
          vBeamUv = uv;
          vec3 transformed = position;
          float lampH = clamp(transformed.y / 2.40, 0.0, 1.25);
          float lampBend = lampH * lampH;
          float lampPhase = 0.0;
          mat4 mv = modelViewMatrix;
          #ifdef USE_INSTANCING
            lampPhase = instanceMatrix[3][0] * 0.72 + instanceMatrix[3][2] * 1.14;
            mv = modelViewMatrix * instanceMatrix;
          #endif
          transformed.x += (sin(uLampTime * 1.35 + lampPhase) * 0.024 + uLampJiggle.x * 0.24) * lampBend;
          transformed.z += (cos(uLampTime * 1.10 + lampPhase * 0.85) * 0.020 + uLampJiggle.y * 0.24) * lampBend;
          vec4 mvPos = mv * vec4(transformed, 1.0);
          vBeamViewPos = -mvPos.xyz;
          vBeamViewNormal = normalize(mat3(mv) * normal);
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform vec3 uBeamColor;
        uniform float uIntensity;
        varying vec2 vBeamUv;
        varying vec3 vBeamViewNormal;
        varying vec3 vBeamViewPos;
        void main() {
          float ndv = abs(dot(normalize(vBeamViewNormal), normalize(vBeamViewPos)));
          float edgeSoft = pow(ndv, 1.85);
          float bottomFade = smoothstep(0.0, 0.14, vBeamUv.y);
          float beamReach = 0.24 + 0.76 * pow(vBeamUv.y, 0.78);
          float airShimmer = 0.90 + 0.10 * sin(vBeamUv.y * 10.0 - uTime * 1.6 + vBeamUv.x * 12.566);
          float alpha = edgeSoft * bottomFade * beamReach * airShimmer * uIntensity;
          vec3 col = mix(uBeamColor, vec3(1.0, 0.95, 0.98), pow(vBeamUv.y, 2.4) * 0.55);
          gl_FragColor = vec4(col * alpha, alpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });

    const lampPostInst = new THREE.InstancedMesh(this.vanillaLampPostGeo, this.vanillaLampPostMat, lampCount);
    const lampOutlineInst = new THREE.InstancedMesh(this.vanillaLampOutlineGeo, this.vanillaLampOutlineMat, lampCount);
    const lampBulbInst = new THREE.InstancedMesh(this.vanillaLampBulbGeo, this.vanillaLampBulbMat, lampCount);
    const lampBeamInst = new THREE.InstancedMesh(this.vanillaLampBeamGeo, this.vanillaLampBeamMat, lampCount);

    lampPostInst.frustumCulled = false;
    lampOutlineInst.frustumCulled = false;
    lampBulbInst.frustumCulled = false;
    lampBeamInst.frustumCulled = false;
    lampOutlineInst.renderOrder = 4;
    lampBulbInst.renderOrder = 4;
    lampBeamInst.renderOrder = 5;

    const lampDummy = new THREE.Object3D();
    for (let i = 0; i < lampCount; i++) {
      const lp = lampPlacements[i];
      const lx = Math.sin(lp.angle) * lp.radius;
      const lz = -Math.cos(lp.angle) * lp.radius;
      const rotY = Math.atan2(-lx, -lz);
      const s = lp.scale;

      lampDummy.position.set(lx, 0.04, lz);
      lampDummy.rotation.set(0, rotY, 0);
      lampDummy.scale.set(s, s, s);
      lampDummy.updateMatrix();
      lampPostInst.setMatrixAt(i, lampDummy.matrix);
      lampOutlineInst.setMatrixAt(i, lampDummy.matrix);
      lampBulbInst.setMatrixAt(i, lampDummy.matrix);
      lampBeamInst.setMatrixAt(i, lampDummy.matrix);

      // Exact floor world XZ directly beneath this lamp's downward spotlight cone
      this.floorSpotUniforms.uLampPools.value[i].set(
        lx + Math.sin(rotY) * ROAD_LAMP_HEAD_Z * s,
        lz + Math.cos(rotY) * ROAD_LAMP_HEAD_Z * s
      );
    }

    lampPostInst.instanceMatrix.needsUpdate = true;
    lampOutlineInst.instanceMatrix.needsUpdate = true;
    lampBulbInst.instanceMatrix.needsUpdate = true;
    lampBeamInst.instanceMatrix.needsUpdate = true;

    this.vanillaStageGroup.add(lampPostInst);
    this.vanillaStageGroup.add(lampOutlineInst);
    this.vanillaStageGroup.add(lampBulbInst);
    this.vanillaStageGroup.add(lampBeamInst);

    // Cute Simple Neon Stage Benches placed cozy beside the road lamps (4 benches via 3 InstancedMesh draw calls)
    const benchPlacements = [
      { angle: -1.84, radius: 4.36, scale: 1.0 },
      { angle: -1.00, radius: 4.38, scale: 1.0 },
      { angle: 1.00, radius: 4.38, scale: 1.0 },
      { angle: 1.84, radius: 4.36, scale: 1.0 },
    ];
    const benchCount = benchPlacements.length;
    const benchGeos = buildNeonBenchGeometries();
    this.vanillaBenchFrameGeo = benchGeos.frameGeo;
    this.vanillaBenchCushionGeo = benchGeos.cushionGeo;
    this.vanillaBenchNeonGeo = benchGeos.neonGeo;

    this.vanillaBenchFrameMat = new THREE.MeshStandardMaterial({
      color: 0x261724,
      roughness: 0.34,
      metalness: 0.56,
    });
    this.vanillaBenchCushionMat = new THREE.MeshStandardMaterial({
      color: 0xf7b2cc,
      roughness: 0.55,
      metalness: 0.06,
    });
    this.vanillaBenchNeonMat = new THREE.MeshBasicMaterial({
      color: 0xff0a5c,
      transparent: true,
      opacity: 0.94,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    const benchFrameInst = new THREE.InstancedMesh(this.vanillaBenchFrameGeo, this.vanillaBenchFrameMat, benchCount);
    const benchCushionInst = new THREE.InstancedMesh(this.vanillaBenchCushionGeo, this.vanillaBenchCushionMat, benchCount);
    const benchNeonInst = new THREE.InstancedMesh(this.vanillaBenchNeonGeo, this.vanillaBenchNeonMat, benchCount);

    benchFrameInst.frustumCulled = false;
    benchCushionInst.frustumCulled = false;
    benchNeonInst.frustumCulled = false;
    benchNeonInst.renderOrder = 4;

    for (let i = 0; i < benchCount; i++) {
      const bp = benchPlacements[i];
      const bx = Math.sin(bp.angle) * bp.radius;
      const bz = -Math.cos(bp.angle) * bp.radius;
      const rotY = Math.atan2(-bx, -bz);

      lampDummy.position.set(bx, 0.04, bz);
      lampDummy.rotation.set(0, rotY, 0);
      lampDummy.scale.set(bp.scale, bp.scale, bp.scale);
      lampDummy.updateMatrix();
      benchFrameInst.setMatrixAt(i, lampDummy.matrix);
      benchCushionInst.setMatrixAt(i, lampDummy.matrix);
      benchNeonInst.setMatrixAt(i, lampDummy.matrix);
    }
    benchFrameInst.instanceMatrix.needsUpdate = true;
    benchCushionInst.instanceMatrix.needsUpdate = true;
    benchNeonInst.instanceMatrix.needsUpdate = true;

    this.vanillaStageGroup.add(benchFrameInst);
    this.vanillaStageGroup.add(benchCushionInst);
    this.vanillaStageGroup.add(benchNeonInst);

    // Helio-G96 Optimized Night Neon Floor Fog (concentrated gently inside & near spotlight pools)
    this.vanillaFloorFogGeo = new THREE.RingGeometry(1.10, 7.20, 32, 1);
    this.vanillaFloorFogGeo.rotateX(-Math.PI / 2);
    this.vanillaFloorFogMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uFogColorA: { value: new THREE.Color(0xff0055) },
        uFogColorB: { value: new THREE.Color(0xff429e) },
        uIntensity: { value: 0.62 },
        uSpotCenterXZ: this.floorSpotUniforms.uSpotCenterXZ,
        uLampPools: this.floorSpotUniforms.uLampPools,
      },
      vertexShader: `
        varying vec2 vRingPos;
        varying vec2 vWorldXZ;
        void main() {
          vRingPos = position.xz / 7.20;
          vWorldXZ = (modelMatrix * vec4(position, 1.0)).xz;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform vec3 uFogColorA;
        uniform vec3 uFogColorB;
        uniform float uIntensity;
        uniform vec2 uSpotCenterXZ;
        uniform vec2 uLampPools[6];
        varying vec2 vRingPos;
        varying vec2 vWorldXZ;

        float fogHash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
        }

        float fogNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(fogHash(i), fogHash(i + vec2(1.0, 0.0)), u.x),
            mix(fogHash(i + vec2(0.0, 1.0)), fogHash(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }

        void main() {
          float rad = length(vRingPos);
          float n1 = fogNoise(vRingPos * 3.1 + vec2(uTime * 0.045, uTime * 0.028));
          float wave = 0.5 + 0.5 * sin(vRingPos.x * 5.2 - vRingPos.y * 4.4 + uTime * 0.45 + n1 * 3.0);
          float mist = smoothstep(0.22, 0.88, n1 * 0.68 + wave * 0.32);
          float innerMask = smoothstep(0.16, 0.42, rad);
          float outerMask = 1.0 - smoothstep(0.70, 1.0, rad);
          float litSpot = 1.0 - smoothstep(1.20, 1.95, length(vWorldXZ - uSpotCenterXZ));
          for (int k = 0; k < 6; k++) {
            litSpot = max(litSpot, 1.0 - smoothstep(0.65, 1.32, length(vWorldXZ - uLampPools[k])));
          }
          float spotMask = 0.14 + 0.86 * litSpot;
          float alpha = mist * innerMask * outerMask * spotMask * uIntensity;
          vec3 col = mix(uFogColorA, uFogColorB, clamp(wave * 0.55 + n1 * 0.45, 0.0, 1.0));
          gl_FragColor = vec4(col * alpha, alpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.FrontSide,
    });
    this.vanillaFloorFogMesh = new THREE.Mesh(this.vanillaFloorFogGeo, this.vanillaFloorFogMat);
    this.vanillaFloorFogMesh.position.y = 0.056;
    this.vanillaFloorFogMesh.renderOrder = 2;
    this.vanillaFloorFogMesh.frustumCulled = false;
    this.vanillaFloorFogMesh.visible = this.stageFloorFog;
    this.vanillaStageGroup.add(this.vanillaFloorFogMesh);

    this.scene.add(this.vanillaStageGroup);

    this.contactShadowTex = this.createContactShadowTexture();

    this.clipMarkerGroup = new THREE.Group();
    this.clipMarkerGroup.visible = false;
    const markerGeo = new THREE.SphereGeometry(0.022, 10, 8);
    const markerMat = new THREE.MeshBasicMaterial({
      color: 0xf43f5e,
      transparent: true,
      opacity: 0.9,
      depthTest: false,
    });
    for (let mi = 0; mi < 12; mi++) {
      const m = new THREE.Mesh(markerGeo, markerMat);
      m.visible = false;
      m.renderOrder = 999;
      this.clipMarkerGroup.add(m);
      this.clipMarkerMeshes.push(m);
    }
    this.scene.add(this.clipMarkerGroup);

    this.loadBuiltinModel('aria_idol', 'replace');
    this.setVMDMotion(createBuiltinDanceVMD('model_walk'));

    // Static stage objects & character roots sync explicitly, saving a redundant O(bones) traversal inside renderer.render()
    this.scene.updateMatrixWorld(true);
    this.scene.matrixWorldAutoUpdate = false;

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    window.addEventListener('resize', this.onWindowResize);
    this.startLoop();
  }

  private computeTargetPixelRatio(): number {
    if (this.isSoftwareGl) return 1;
    // Cap mobile DPR at 1.5x to keep Mali-G57 (Helio G96) fillrate locked at 60 FPS
    return Math.min(window.devicePixelRatio || 1, this.isMobileDevice ? 1.5 : 2);
  }

  get activeCharacter(): SceneCharacterSlot | null {
    return (
      this.characters.find((c) => c.id === this.activeCharacterId) ??
      this.characters[0] ??
      null
    );
  }

  get model(): LoadedMMDModel | null {
    return this.activeCharacter?.model ?? null;
  }

  get jiggleEngine(): JellyJiggleEngine {
    return this.activeCharacter?.jiggleEngine ?? this.fallbackJiggle;
  }

  getSaveKey(slot: SceneCharacterSlot): string {
    if (slot.model.cacheId) return slot.model.cacheId;
    if (slot.model.builtinVariant) return `builtin:${slot.model.builtinVariant}`;
    return `model:${slot.model.name}`;
  }

  getCastSummaries(): SceneCharacterSummary[] {
    return this.characters.map((c) => ({
      id: c.id,
      name: c.model.name,
      source: c.model.source,
      saveKey: this.getSaveKey(c),
      posX: c.posX,
      posZ: c.posZ,
      rotationY: c.rotationY,
      proportions: { ...c.bodyProportions },
    }));
  }

  exportCharacterSaveState(characterId?: string): SavedModelState | null {
    const slot = characterId
      ? this.characters.find((c) => c.id === characterId)
      : this.activeCharacter;
    if (!slot) return null;

    const partVisibility: Record<string, boolean> = {};
    for (const p of slot.model.parts) {
      partVisibility[p.id] = p.visible;
    }
    const poseOverrides: Record<string, BonePoseOffset> = {};
    slot.poseOverrides.forEach((v, k) => {
      poseOverrides[k] = { ...v };
    });
    const morphOverrides: Record<string, number> = {};
    slot.morphOverrides.forEach((v, k) => {
      morphOverrides[k] = v;
    });

    return {
      key: this.getSaveKey(slot),
      modelName: slot.model.name,
      proportions: { ...slot.bodyProportions },
      partVisibility,
      poseOverrides,
      morphOverrides,
      posX: slot.posX,
      posZ: slot.posZ,
      rotationY: slot.rotationY,
      shaderId: this.shaderId,
      shaderParams: { ...this.shaderParams },
      backdrop: this.currentBackdrop,
      stageNeonColor: this.stageNeonColor,
      jellyConfig: {
        ...this.jellyConfig,
        parts: { ...this.jellyConfig.parts },
      },
      savedAt: Date.now(),
    };
  }

  applySavedModelState(saved: SavedModelState, characterId?: string) {
    const slot = characterId
      ? this.characters.find((c) => c.id === characterId)
      : this.activeCharacter;
    if (!slot) return;

    slot.bodyProportions = { ...saved.proportions };
    syncAnatomyUniforms(slot.uniforms, slot.model.anatomy, slot.model.modelHeight, slot.bodyProportions);

    for (const part of slot.model.parts) {
      if (part.id in saved.partVisibility) {
        const visible = Boolean(saved.partVisibility[part.id]);
        part.visible = visible;
        const mesh = slot.model.skinnedMeshes[part.meshIndex];
        const mats = mesh ? (Array.isArray(mesh.material) ? mesh.material : [mesh.material]) : [];
        const mat = mats[part.materialIndex];
        if (mat) mat.visible = visible;
      }
    }

    slot.poseOverrides.clear();
    Object.entries(saved.poseOverrides || {}).forEach(([boneName, offset]) => {
      slot.poseOverrides.set(boneName, { ...offset });
    });
    this.syncCompiledPoseOverrides(slot);

    slot.morphOverrides.clear();
    Object.entries(saved.morphOverrides || {}).forEach(([morphName, weight]) => {
      slot.morphOverrides.set(morphName, weight);
    });
    this.syncCompiledMorphOverrides(slot);

    if (typeof saved.posX === 'number' && typeof saved.posZ === 'number') {
      slot.posX = saved.posX;
      slot.posZ = saved.posZ;
      slot.rotationY = saved.rotationY ?? slot.rotationY;
      if (saved.posX !== 0 || saved.posZ !== 0 || (saved.rotationY ?? 0) !== 0) {
        slot.manualPositioned = true;
      }
      slot.model.root.position.set(slot.posX, slot.model.baseY, slot.posZ);
      slot.model.root.rotation.y = slot.rotationY;
      slot.contactShadow.position.set(slot.posX, 0.008, slot.posZ);
    }

    this.callbacks.onCastChanged?.(
      this.getCastSummaries(),
      this.activeCharacterId || slot.id,
      this.model
    );
  }

  private createContactShadowTexture(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    const ctx = c.getContext('2d')!;
    const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
    g.addColorStop(0, 'rgba(0,0,0,0.85)');
    g.addColorStop(0.55, 'rgba(0,0,0,0.32)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  }

  private createContactShadowMesh(): THREE.Mesh {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(0.95, 0.95),
      new THREE.MeshBasicMaterial({
        map: this.contactShadowTex,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
      })
    );
    m.rotation.x = -Math.PI / 2;
    m.position.y = 0.008;
    return m;
  }

  private disposeSlot(slot: SceneCharacterSlot) {
    // Collect textures still referenced by OTHER remaining slots so shared textures stay intact
    const sharedTextures = new Set<THREE.Texture>();
    for (const other of this.characters) {
      if (other === slot) continue;
      other.model.originalMaterials.forEach((orig) => {
        if (orig.map) sharedTextures.add(orig.map);
      });
    }

    const texturesToDispose = new Set<THREE.Texture>();
    slot.model.originalMaterials.forEach((orig, mat) => {
      if (orig.map && !sharedTextures.has(orig.map)) {
        texturesToDispose.add(orig.map);
      }
      mat.dispose();
    });
    texturesToDispose.forEach((tex) => tex.dispose());

    this.scene.remove(slot.model.root);
    slot.model.skinnedMeshes.forEach((m) => {
      m.geometry.dispose();
      m.skeleton?.dispose();
    });
    if (slot.skeletonHelper) {
      this.scene.remove(slot.skeletonHelper);
      slot.skeletonHelper.dispose();
    }
    this.scene.remove(slot.contactShadow);
    slot.contactShadow.geometry.dispose();
    (slot.contactShadow.material as THREE.Material).dispose();
  }

  private autoArrangeCast() {
    const n = this.characters.length;
    this.characters.forEach((slot, idx) => {
      if (slot.manualPositioned) return;
      if (n === 1) {
        slot.posX = 0;
        slot.posZ = 0;
      } else if (n === 2) {
        slot.posX = idx === 0 ? -0.52 : 0.52;
        slot.posZ = 0;
      } else if (n === 3) {
        slot.posX = (idx - 1) * 0.84;
        slot.posZ = idx === 1 ? 0.12 : -0.14;
      } else {
        const spacing = 0.78;
        slot.posX = (idx - (n - 1) / 2) * spacing;
        slot.posZ = idx % 2 === 0 ? 0.08 : -0.18;
      }
      slot.model.root.position.set(slot.posX, slot.model.baseY, slot.posZ);
      slot.model.root.rotation.y = slot.rotationY;
      slot.contactShadow.position.set(slot.posX, 0.008, slot.posZ);
    });
  }

  private buildHitBoneCache(bones: THREE.Bone[]): HitBoneCache {
    const find = (pred: (b: THREE.Bone) => boolean): THREE.Bone | null =>
      bones.find(pred) ?? null;

    return {
      headBone: find((b) => /^(頭|head)$/i.test(b.name.trim())),
      chestCenterBone:
        find((b) => /^(上半身2|upper_chest|spine2)$/i.test(b.name.trim())) ||
        find((b) => /^(上半身|upper_body|spine)$/i.test(b.name.trim())),
      chestLeftBone: find((b) => isBreastBone(b.name) && /(左|_l\b|\.l\b|left)/i.test(b.name)),
      chestRightBone: find((b) => isBreastBone(b.name) && /(右|_r\b|\.r\b|right)/i.test(b.name)),
      hipCenterBone:
        find((b) => /^(下半身|lower_body|lowerbody)$/i.test(b.name.trim())) ||
        find((b) => /^(腰|pelvis|hips)$/i.test(b.name.trim())),
      gluteLeftBone: find((b) => isGluteBone(b.name) && /(左|_l\b|\.l\b|left)/i.test(b.name)),
      gluteRightBone: find((b) => isGluteBone(b.name) && /(右|_r\b|\.r\b|right)/i.test(b.name)),
      thighLeftBone: find((b) => /^(左足|thigh_l|leg_l|l_leg|l_thigh)$/i.test(b.name.trim())),
      thighRightBone: find((b) => /^(右足|thigh_r|leg_r|r_leg|r_thigh)$/i.test(b.name.trim())),
      kneeLeftBone: find((b) => /^(左ひざ|左膝|knee_l|l_knee)$/i.test(b.name.trim())),
      kneeRightBone: find((b) => /^(右ひざ|右膝|knee_r|r_knee)$/i.test(b.name.trim())),
      armLeftBone: find((b) => /^(左腕|arm_l|upperarm_l|l_arm)$/i.test(b.name.trim())),
      elbowLeftBone: find((b) => /^(左ひじ|elbow_l|forearm_l|l_elbow)$/i.test(b.name.trim())),
      armRightBone: find((b) => /^(右腕|arm_r|upperarm_r|r_arm)$/i.test(b.name.trim())),
      elbowRightBone: find((b) => /^(右ひじ|elbow_r|forearm_r|r_elbow)$/i.test(b.name.trim())),
    };
  }

  private buildGazeRig(model: LoadedMMDModel): GazeRigState {
    const bones = model.bones;
    const find = (pred: (b: THREE.Bone) => boolean): THREE.Bone | null =>
      bones.find(pred) ?? null;

    const blinkMorphs: { influences: number[]; index: number }[] = [];
    for (const mesh of model.skinnedMeshes) {
      const dict = mesh.morphTargetDictionary;
      const inf = mesh.morphTargetInfluences;
      if (!dict || !inf) continue;
      let foundPrimary = false;
      for (const [mName, idx] of Object.entries(dict)) {
        if (/^(まばたき|blink|eye_?close|両目閉じ)$/i.test(mName.trim())) {
          blinkMorphs.push({ influences: inf, index: idx });
          foundPrimary = true;
        }
      }
      if (!foundPrimary) {
        for (const [mName, idx] of Object.entries(dict)) {
          if (/^(ウィンク|ウィンク右|ウィンク左|wink|wink_r|wink_l)$/i.test(mName.trim())) {
            blinkMorphs.push({ influences: inf, index: idx });
          }
        }
      }
    }

    return {
      neckBone: find((b) => /^(首|neck)$/i.test(b.name.trim())),
      headBone: find((b) => /^(頭|head)$/i.test(b.name.trim())),
      bothEyesBone: find((b) => /^(両目|eyes|both_?eyes)$/i.test(b.name.trim())),
      leftEyeBone: find((b) => /^(左目|eye_l|l_eye|left_?eye|eye\.l)$/i.test(b.name.trim())),
      rightEyeBone: find((b) => /^(右目|eye_r|r_eye|right_?eye|eye\.r)$/i.test(b.name.trim())),
      blinkMorphs,
      blinkTimer: 0.7 + Math.random() * 1.8,
      blinkDuration: 0.18,
      doubleBlinkPending: Math.random() < 0.2,
      currentBlink: 0,
      headYaw: 0,
      headPitch: 0,
      eyeYaw: 0,
      eyePitch: 0,
    };
  }

  private buildCharacterSlot(
    model: LoadedMMDModel,
    uniforms: JiggleShaderUniforms,
    existingTransform?: { posX: number; posZ: number; rotationY: number; manualPositioned: boolean }
  ): SceneCharacterSlot {
    const bonesByName = new Map<string, THREE.Bone>();
    const restPositions = new Map<THREE.Bone, THREE.Vector3>();
    const restQuaternions = new Map<THREE.Bone, THREE.Quaternion>();
    const restPosList: (THREE.Vector3 | undefined)[] = new Array(model.bones.length);
    const restQuatList: (THREE.Quaternion | undefined)[] = new Array(model.bones.length);
    const legIkLinkBones = new Set<THREE.Bone>();

    for (let i = 0; i < model.bones.length; i++) {
      const b = model.bones[i];
      const rp = b.position.clone();
      const rq = b.quaternion.clone();
      bonesByName.set(b.name, b);
      bonesByName.set(b.name.toLowerCase(), b);
      restPositions.set(b, rp);
      restQuaternions.set(b, rq);
      restPosList[i] = rp;
      restQuatList[i] = rq;
    }

    const compiledGrants: CompiledGrantEntry[] = [];
    for (const grant of model.grants) {
      const bone = model.bones[grant.boneIndex];
      const parent = model.bones[grant.parentIndex];
      if (!bone || !parent) continue;
      compiledGrants.push({
        bone,
        parent,
        ratio: grant.ratio,
        grantRotation: grant.grantRotation,
        grantTranslation: grant.grantTranslation,
        localGrant: Boolean(grant.localGrant),
        preGrantParentQuat: new THREE.Quaternion(),
        restParentPos: restPosList[grant.parentIndex],
        restParentQuat: restQuatList[grant.parentIndex],
      });
    }

    for (const ik of model.iks) {
      const targetName = model.bones[ik.target]?.name || '';
      if (/足|つま先|foot|toe|leg/i.test(targetName)) {
        for (const link of ik.links) {
          const linkBone = model.bones[link.index];
          if (linkBone) legIkLinkBones.add(linkBone);
        }
      }
    }

    const bodyProportions = { ...DEFAULT_BODY_PROPORTIONS };
    syncAnatomyUniforms(uniforms, model.anatomy, model.modelHeight, bodyProportions);

    this.scene.add(model.root);
    model.root.updateMatrixWorld(true);

    const cappedIks = model.iks.map((ik) => ({
      ...ik,
      iteration: Math.min(Math.max(ik.iteration || 16, 16), 40),
      links: ik.links.map((l) => ({ ...l })),
    }));
    const ikTargetNames = cappedIks.map((ik) => model.bones[ik.target]?.name || '');
    const ikSolver =
      cappedIks.length > 0 && model.skinnedMeshes[0]
        ? new MMDIKSolver(model.skinnedMeshes[0], cappedIks)
        : null;

    const jiggleEngine = new JellyJiggleEngine();
    jiggleEngine.attachModel(model, uniforms);
    applyShaderPresetToModel(model, this.shaderId, this.shaderParams, uniforms);
    this.syncTriLightingToUniforms(uniforms);
    uniforms.uLightDirView.value
      .copy(uniforms.uLightDir.value)
      .transformDirection(this.camera.matrixWorldInverse)
      .normalize();

    const skeletonHelper = new THREE.SkeletonHelper(model.root);
    skeletonHelper.visible = this.showSkeleton;
    this.scene.add(skeletonHelper);

    const contactShadow = this.createContactShadowMesh();
    this.scene.add(contactShadow);

    const compiledVMD = this.activeVMD
      ? compileVMDForCharacter(
          this.activeVMD,
          bonesByName,
          restPositions,
          restQuaternions,
          model.skinnedMeshes,
          model.movableBones,
          this.activeVMD.hasFootIKMotion ? legIkLinkBones : undefined
        )
      : null;

    const slot: SceneCharacterSlot = {
      id: model.id,
      model,
      uniforms,
      jiggleEngine,
      bonesByName,
      restPositions,
      restQuaternions,
      restPosList,
      restQuatList,
      compiledGrants,
      compiledPoseOverrides: [],
      compiledMorphOverrides: [],
      compiledVMD,
      ikSolver,
      ikTargetNames,
      legIkLinkBones,
      hitBones: this.buildHitBoneCache(model.bones),
      gazeRig: this.buildGazeRig(model),
      clippingRig: buildClippingRigCache(model),
      skeletonHelper,
      contactShadow,
      poseOverrides: new Map(),
      vpdPosOverrides: new Map(),
      morphOverrides: new Map(),
      bodyProportions,
      posX: existingTransform?.posX ?? 0,
      posZ: existingTransform?.posZ ?? 0,
      rotationY: existingTransform?.rotationY ?? 0,
      manualPositioned: existingTransform?.manualPositioned ?? false,
      holdSwayPos: new THREE.Vector3(),
      holdSwayVel: new THREE.Vector3(),
      holdTargetSway: new THREE.Vector3(),
      holdYaw: 0,
      holdYawVel: 0,
      holdTargetYaw: 0,
    };

    model.root.position.set(slot.posX, model.baseY, slot.posZ);
    model.root.rotation.y = slot.rotationY;
    contactShadow.position.set(slot.posX, 0.008, slot.posZ);

    return slot;
  }

  private mountReadyModel(
    model: LoadedMMDModel,
    uniforms: JiggleShaderUniforms,
    mode: 'replace' | 'add'
  ): LoadedMMDModel {
    const shouldReplace = mode === 'replace' && this.characters.length > 0;

    if (shouldReplace) {
      const target = this.activeCharacter || this.characters[0];
      const idx = this.characters.indexOf(target);
      const prevTransform = {
        posX: target.posX,
        posZ: target.posZ,
        rotationY: target.rotationY,
        manualPositioned: target.manualPositioned,
      };
      this.disposeSlot(target);
      const slot = this.buildCharacterSlot(model, uniforms, prevTransform);
      this.characters[idx] = slot;
      this.activeCharacterId = slot.id;
    } else {
      const slot = this.buildCharacterSlot(model, uniforms);
      this.characters.push(slot);
      this.activeCharacterId = slot.id;
      this.autoArrangeCast();
    }

    const activeSlot = this.activeCharacter;
    const anchorX = activeSlot ? activeSlot.posX : 0;
    const anchorZ = activeSlot ? activeSlot.posZ : 0;
    const h = model.modelHeight || 1.65;
    if (this.characters.length === 1 && shouldReplace === false) {
      this.camTransitionActive = false;
      this.camera.up.set(0, 1, 0);
      this.controls.target.set(anchorX, h * 0.56, anchorZ);
      this.camera.position.set(anchorX, h * 0.68, anchorZ + h * 1.68);
    } else if (!shouldReplace && this.characters.length >= 2) {
      const spreadDist = Math.max(h * 1.85, h * (1.55 + this.characters.length * 0.42));
      this.camTransitionActive = false;
      this.controls.target.set(anchorX, h * 0.56, anchorZ);
      if (this.camera.position.length() < spreadDist) {
        this.camera.position.set(anchorX, h * 0.72, anchorZ + spreadDist);
      }
    }
    this.followTargetInitialized = false;

    if (this.cameraMode === 'free360') {
      this.controls.update();
    }

    const cast = this.getCastSummaries();
    this.callbacks.onModelLoaded?.(model, cast, this.activeCharacterId!);
    return model;
  }

  private mountModel(
    builder: (uniforms: JiggleShaderUniforms) => LoadedMMDModel,
    mode: 'replace' | 'add'
  ): LoadedMMDModel {
    const uniforms = createGlobalShaderUniforms();
    const model = builder(uniforms);
    return this.mountReadyModel(model, uniforms, mode);
  }

  loadBuiltinModel(variant: 'aria_idol' | 'luna_cyber', mode: 'replace' | 'add' = 'replace') {
    return this.mountModel((uniforms) => {
      const m = createStudioMMDCharacter(variant, uniforms);
      m.builtinVariant = variant;
      return m;
    }, mode);
  }

  loadBinaryModel(
    buffer: ArrayBuffer,
    fileName: string,
    textures: Map<string, THREE.Texture>,
    mode: 'replace' | 'add' = 'replace',
    cacheId?: string
  ) {
    return this.mountModel((uniforms) => {
      const m = parsePMXOrPMD(buffer, fileName, textures, uniforms);
      if (cacheId) m.cacheId = cacheId;
      return m;
    }, mode);
  }

  async loadVRMModelFile(
    buffer: ArrayBuffer,
    fileName: string,
    mode: 'replace' | 'add' = 'replace',
    cacheId?: string
  ): Promise<LoadedMMDModel> {
    const uniforms = createGlobalShaderUniforms();
    const m = await loadVRMModel(buffer, fileName, uniforms);
    if (cacheId) m.cacheId = cacheId;
    return this.mountReadyModel(m, uniforms, mode);
  }

  clearAllCharacters() {
    this.characters.forEach((slot) => this.disposeSlot(slot));
    this.characters = [];
    this.activeCharacterId = null;
  }

  selectCharacter(characterId: string) {
    const slot = this.characters.find((c) => c.id === characterId);
    if (!slot) return;
    this.activeCharacterId = slot.id;
    this.followTargetInitialized = false;
    this.callbacks.onCastChanged?.(this.getCastSummaries(), slot.id, slot.model);
  }

  removeCharacter(characterId: string) {
    if (this.characters.length <= 1) return;
    const idx = this.characters.findIndex((c) => c.id === characterId);
    if (idx === -1) return;
    const [removed] = this.characters.splice(idx, 1);
    this.disposeSlot(removed);
    if (this.activeCharacterId === characterId) {
      this.activeCharacterId = this.characters[Math.max(0, idx - 1)]?.id ?? this.characters[0]?.id ?? null;
    }
    this.autoArrangeCast();
    const active = this.activeCharacter;
    if (active) {
      this.callbacks.onCastChanged?.(this.getCastSummaries(), active.id, active.model);
    }
  }

  setBodyProportions(characterId: string, proportions: BodyProportions) {
    const slot = this.characters.find((c) => c.id === characterId) ?? this.activeCharacter;
    if (!slot) return;
    slot.bodyProportions = { ...proportions };
    syncAnatomyUniforms(slot.uniforms, slot.model.anatomy, slot.model.modelHeight, slot.bodyProportions);
    this.callbacks.onCastChanged?.(
      this.getCastSummaries(),
      this.activeCharacterId || slot.id,
      this.model
    );
  }

  setCharacterTransform(characterId: string, posX: number, posZ: number, rotationY: number) {
    const slot = this.characters.find((c) => c.id === characterId) ?? this.activeCharacter;
    if (!slot) return;
    slot.posX = posX;
    slot.posZ = posZ;
    slot.rotationY = rotationY;
    slot.manualPositioned = true;
    slot.model.root.position.set(posX, slot.model.baseY, posZ);
    slot.model.root.rotation.y = rotationY;
    slot.contactShadow.position.set(posX, 0.008, posZ);
    this.callbacks.onCastChanged?.(
      this.getCastSummaries(),
      this.activeCharacterId || slot.id,
      this.model
    );
  }

  private addLampJiggleImpulse(ix: number, iz: number) {
    this.lampJiggle.vx = THREE.MathUtils.clamp(this.lampJiggle.vx + ix, -4.5, 4.5);
    this.lampJiggle.vz = THREE.MathUtils.clamp(this.lampJiggle.vz + iz, -4.5, 4.5);
  }

  injectImpulseAll(target: TapJiggleZone, strength = 1.35) {
    for (const slot of this.characters) {
      slot.jiggleEngine.injectImpulse(target, strength);
    }
    const dir = target.endsWith('_r') ? -1 : 1;
    this.addLampJiggleImpulse(dir * strength * 1.45, strength * 0.95);
  }

  private onContextLost = (e: Event) => {
    e.preventDefault();
    this.callbacks.onContextLost?.(true);
  };

  private onContextRestored = () => {
    this.callbacks.onContextLost?.(false);
  };

  private onCameraControlStart = () => {
    this.camTransitionActive = false;
  };

  private onPointerDown = (e: PointerEvent) => {
    this.pointerDownPos = { x: e.clientX, y: e.clientY, time: performance.now() };
  };

  private onPointerUp = (e: PointerEvent) => {
    const dx = e.clientX - this.pointerDownPos.x;
    const dy = e.clientY - this.pointerDownPos.y;
    const elapsed = performance.now() - this.pointerDownPos.time;
    if (elapsed >= 260 || dx * dx + dy * dy >= 64 || this.characters.length === 0) {
      return;
    }

    const hit = this.findHitTarget(e.clientX, e.clientY);
    if (hit) {
      if (hit.slot.id !== this.activeCharacterId) {
        this.selectCharacter(hit.slot.id);
      }
      hit.slot.jiggleEngine.injectImpulse(hit.zone, 1.45);
      const dir = hit.zone.endsWith('_r') ? -1 : 1;
      this.addLampJiggleImpulse(dir * 1.35, 0.85);
      this.callbacks.onPokeFeedback?.(hit.zone);
    }
  };

  private testSphereHit(
    ray: THREE.Ray,
    cx: number,
    cy: number,
    cz: number,
    radius: number
  ): number {
    _raySphereCenter.set(cx, cy, cz);
    _rayToCenter.subVectors(_raySphereCenter, ray.origin);
    const proj = _rayToCenter.dot(ray.direction);
    if (proj < 0) return Infinity;
    const distSq = _rayToCenter.lengthSq() - proj * proj;
    const rSq = radius * radius;
    if (distSq > rSq) return Infinity;
    return proj - Math.sqrt(rSq - distSq);
  }

  private findHitTarget(clientX: number, clientY: number): { slot: SceneCharacterSlot; zone: TapJiggleZone } | null {
    if (this.characters.length === 0) return null;

    const rect = this.renderer.domElement.getBoundingClientRect();
    _pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    _pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    _raycaster.setFromCamera(_pointerNdc, this.camera);
    const ray = _raycaster.ray;

    let bestSlot: SceneCharacterSlot | null = null;
    let bestZone: TapJiggleZone = 'all';
    let bestDist = Infinity;

    const considerBone = (
      slot: SceneCharacterSlot,
      zone: TapJiggleZone,
      bone: THREE.Bone | null,
      radius: number,
      offsetX = 0,
      offsetY = 0,
      offsetZ = 0
    ) => {
      if (!bone) return;
      bone.getWorldPosition(_hitBoneWorld);
      const t = this.testSphereHit(
        ray,
        _hitBoneWorld.x + offsetX,
        _hitBoneWorld.y + offsetY,
        _hitBoneWorld.z + offsetZ,
        radius
      );
      if (t < bestDist) {
        bestDist = t;
        bestSlot = slot;
        bestZone = zone;
      }
    };

    const considerMidpoint = (
      slot: SceneCharacterSlot,
      zone: TapJiggleZone,
      boneA: THREE.Bone | null,
      boneB: THREE.Bone | null,
      radius: number
    ) => {
      if (!boneA) return;
      boneA.getWorldPosition(_hitBoneWorld);
      if (boneB) {
        boneB.getWorldPosition(_hitBoneWorldB);
        _hitBoneWorld.lerp(_hitBoneWorldB, 0.5);
      }
      const t = this.testSphereHit(ray, _hitBoneWorld.x, _hitBoneWorld.y, _hitBoneWorld.z, radius);
      if (t < bestDist) {
        bestDist = t;
        bestSlot = slot;
        bestZone = zone;
      }
    };

    for (const slot of this.characters) {
      const h = slot.model.modelHeight || 1.65;
      const hb = slot.hitBones;
      const anat = slot.model.anatomy;
      const props = slot.bodyProportions;

      // Priority 1: Precise Chest L / R
      const boobRad = h * 0.088 * (0.85 + 0.2 * props.boobSize);
      if (hb.chestLeftBone) {
        considerBone(slot, 'chest_l', hb.chestLeftBone, boobRad);
      } else {
        _hitBoneWorld.set(anat.chestHalfX, anat.chestCenterY, anat.chestCenterZ).applyMatrix4(slot.model.root.matrixWorld);
        const t = this.testSphereHit(ray, _hitBoneWorld.x, _hitBoneWorld.y, _hitBoneWorld.z, boobRad);
        if (t < bestDist) { bestDist = t; bestSlot = slot; bestZone = 'chest_l'; }
      }
      if (hb.chestRightBone) {
        considerBone(slot, 'chest_r', hb.chestRightBone, boobRad);
      } else {
        _hitBoneWorld.set(-anat.chestHalfX, anat.chestCenterY, anat.chestCenterZ).applyMatrix4(slot.model.root.matrixWorld);
        const t = this.testSphereHit(ray, _hitBoneWorld.x, _hitBoneWorld.y, _hitBoneWorld.z, boobRad);
        if (t < bestDist) { bestDist = t; bestSlot = slot; bestZone = 'chest_r'; }
      }

      // Priority 2: Ass / Glutes L / R
      const assRad = h * 0.102 * (0.85 + 0.22 * props.assSize);
      if (hb.gluteLeftBone) {
        considerBone(slot, 'ass_l', hb.gluteLeftBone, assRad);
      } else {
        _hitBoneWorld.set(anat.hipHalfX, anat.hipCenterY, anat.hipCenterZ).applyMatrix4(slot.model.root.matrixWorld);
        const t = this.testSphereHit(ray, _hitBoneWorld.x, _hitBoneWorld.y, _hitBoneWorld.z, assRad);
        if (t < bestDist) { bestDist = t; bestSlot = slot; bestZone = 'ass_l'; }
      }
      if (hb.gluteRightBone) {
        considerBone(slot, 'ass_r', hb.gluteRightBone, assRad);
      } else {
        _hitBoneWorld.set(-anat.hipHalfX, anat.hipCenterY, anat.hipCenterZ).applyMatrix4(slot.model.root.matrixWorld);
        const t = this.testSphereHit(ray, _hitBoneWorld.x, _hitBoneWorld.y, _hitBoneWorld.z, assRad);
        if (t < bestDist) { bestDist = t; bestSlot = slot; bestZone = 'ass_r'; }
      }

      // Priority 3: Thighs L / R
      const thighRad = h * 0.105 * (0.85 + 0.2 * props.thighSize);
      considerMidpoint(slot, 'thigh_l', hb.thighLeftBone, hb.kneeLeftBone, thighRad);
      considerMidpoint(slot, 'thigh_r', hb.thighRightBone, hb.kneeRightBone, thighRad);

      // Priority 4: Belly / Waist
      considerMidpoint(slot, 'belly', hb.chestCenterBone, hb.hipCenterBone, h * 0.115);

      // Priority 5: Arms L / R
      considerMidpoint(slot, 'arm_l', hb.armLeftBone, hb.elbowLeftBone, h * 0.095);
      considerMidpoint(slot, 'arm_r', hb.armRightBone, hb.elbowRightBone, h * 0.095);

      // Priority 6: Head & Hair
      if (hb.headBone) {
        considerBone(slot, 'head', hb.headBone, h * 0.13);
      } else {
        _hitBoneWorld.set(0, h * 0.88, 0).applyMatrix4(slot.model.root.matrixWorld);
        const t = this.testSphereHit(ray, _hitBoneWorld.x, _hitBoneWorld.y, _hitBoneWorld.z, h * 0.13);
        if (t < bestDist) { bestDist = t; bestSlot = slot; bestZone = 'head'; }
      }

      // Broad Lower-Body / Full-Body fallback (calves / skirt / shoulders)
      if (hb.hipCenterBone) {
        considerBone(slot, 'hips', hb.hipCenterBone, h * 0.16);
      }
    }

    return bestSlot ? { slot: bestSlot, zone: bestZone } : null;
  }



  private compileVMDForSlot(slot: SceneCharacterSlot) {
    slot.compiledVMD = this.activeVMD
      ? compileVMDForCharacter(
          this.activeVMD,
          slot.bonesByName,
          slot.restPositions,
          slot.restQuaternions,
          slot.model.skinnedMeshes,
          slot.model.movableBones,
          this.activeVMD.hasFootIKMotion ? slot.legIkLinkBones : undefined
        )
      : null;
  }

  private syncCompiledPoseOverrides(slot: SceneCharacterSlot) {
    const out: CompiledPoseOverrideEntry[] = [];
    slot.poseOverrides.forEach((offset, boneName) => {
      const bone = resolveBoneByVMDName(slot.bonesByName, boneName);
      if (bone) {
        _poseEuler.set(offset.rx, offset.ry, offset.rz, 'XYZ');
        const q = new THREE.Quaternion().setFromEuler(_poseEuler);
        const cRaw = bone.userData?.vrmParentWorldQuat as THREE.Quaternion | undefined;
        if (cRaw) {
          _poseConjC.copy(cRaw);
          _poseConjCInv.copy(cRaw).invert();
          q.premultiply(_poseConjCInv).multiply(_poseConjC).normalize();
        }
        const posOffset = slot.vpdPosOverrides.get(boneName);
        out.push({ bone, quat: q, posOffset });
      }
    });
    slot.compiledPoseOverrides = out;
  }

  private syncCompiledMorphOverrides(slot: SceneCharacterSlot) {
    const out: CompiledMorphOverrideEntry[] = [];
    slot.morphOverrides.forEach((weight, morphName) => {
      for (const mesh of slot.model.skinnedMeshes) {
        const idx = mesh.morphTargetDictionary?.[morphName];
        if (idx !== undefined && mesh.morphTargetInfluences) {
          out.push({ influences: mesh.morphTargetInfluences, index: idx, weight });
        }
      }
    });
    slot.compiledMorphOverrides = out;
  }

  setVMDMotion(vmd: ParsedVMD | null) {
    this.activeVMD = vmd;
    this.currentTime = 0;
    for (const slot of this.characters) {
      this.resetBonesToRest(slot);
      this.compileVMDForSlot(slot);
    }
  }

  resetBonesToRest(slot?: SceneCharacterSlot) {
    const target = slot ?? this.activeCharacter;
    if (!target) return;
    const bones = target.model.bones;
    const restPosList = target.restPosList;
    const restQuatList = target.restQuatList;
    for (let i = 0, len = bones.length; i < len; i++) {
      const b = bones[i];
      const rp = restPosList[i];
      const rq = restQuatList[i];
      if (rp) b.position.copy(rp);
      if (rq) b.quaternion.copy(rq);
      b.scale.set(1, 1, 1);
    }
  }

  private applyGrants(slot: SceneCharacterSlot) {
    const grants = slot.compiledGrants;
    const len = grants.length;
    if (len === 0) return;

    // Snapshot pre-grant parent rotations when localGrant (0x0080) is used
    for (let i = 0; i < len; i++) {
      const g = grants[i];
      if (g.localGrant) {
        g.preGrantParentQuat.copy(g.parent.quaternion);
      }
    }

    for (let i = 0; i < len; i++) {
      const grant = grants[i];
      const bone = grant.bone;
      const parent = grant.parent;

      if (grant.grantRotation) {
        const srcQuat = grant.localGrant ? grant.preGrantParentQuat : parent.quaternion;
        if (grant.restParentQuat) {
          _grantDeltaQ.copy(grant.restParentQuat).invert().multiply(srcQuat);
        } else {
          _grantDeltaQ.copy(srcQuat);
        }
        if (grant.ratio < 0) _grantDeltaQ.invert();
        if (_grantDeltaQ.w < 0) {
          _grantDeltaQ.set(-_grantDeltaQ.x, -_grantDeltaQ.y, -_grantDeltaQ.z, -_grantDeltaQ.w);
        }
        const absRatio = Math.abs(grant.ratio);
        if (absRatio <= 1.0) {
          _grantLerpQ.identity().slerp(_grantDeltaQ, absRatio);
        } else {
          const halfAngle = Math.acos(THREE.MathUtils.clamp(_grantDeltaQ.w, -1, 1));
          const sinHalf = Math.sqrt(Math.max(0, 1 - _grantDeltaQ.w * _grantDeltaQ.w));
          if (sinHalf > 1e-5) {
            _grantAxis.set(_grantDeltaQ.x / sinHalf, _grantDeltaQ.y / sinHalf, _grantDeltaQ.z / sinHalf);
            _grantLerpQ.setFromAxisAngle(_grantAxis, halfAngle * 2 * absRatio);
          } else {
            _grantLerpQ.identity();
          }
        }
        bone.quaternion.multiply(_grantLerpQ);
      }

      if (grant.grantTranslation && grant.restParentPos) {
        _grantVec.copy(parent.position).sub(grant.restParentPos).multiplyScalar(grant.ratio);
        bone.position.add(_grantVec);
      }
    }
  }

  private syncTriLightingToUniforms(uniforms: JiggleShaderUniforms) {
    const tl = this.triLighting;
    const az = THREE.MathUtils.degToRad(tl.keyAzimuth);
    const el = THREE.MathUtils.degToRad(tl.keyElevation);
    const cosEl = Math.cos(el);
    uniforms.uLightDir.value
      .set(Math.sin(az) * cosEl, Math.sin(el), Math.cos(az) * cosEl)
      .normalize();
    uniforms.uKeyColor.value.set(tl.keyColor);
    uniforms.uKeyIntensity.value = tl.keyIntensity;
    uniforms.uFillColor.value.set(tl.fillColor);
    uniforms.uFillIntensity.value = tl.fillIntensity;
    uniforms.uRimColor.value.set(tl.rimColor);
    uniforms.uRimIntensity.value = tl.rimIntensity;
  }

  setTriLighting(cfg: TriLightingConfig) {
    this.triLighting = { ...cfg };
    this.shaderParams = {
      ...this.shaderParams,
      lightAzimuth: cfg.keyAzimuth,
      rimIntensity: cfg.rimIntensity,
    };

    const az = THREE.MathUtils.degToRad(cfg.keyAzimuth);
    const el = THREE.MathUtils.degToRad(cfg.keyElevation);
    const cosEl = Math.cos(el);
    const kx = Math.sin(az) * cosEl;
    const ky = Math.sin(el);
    const kz = Math.cos(az) * cosEl;

    this.keyLight.position.set(kx * 6, ky * 6, kz * 6);
    this.keyLight.color.set(cfg.keyColor);
    this.keyLight.intensity = cfg.keyIntensity * 1.28;
    this.keyLight.updateMatrixWorld(true);

    this.fillLight.position.set(-Math.sin(az + 0.65) * 4.5, 1.6, Math.cos(az + 0.65) * 3.5);
    this.fillLight.color.set(cfg.fillColor);
    this.fillLight.intensity = cfg.fillIntensity * 1.1;

    this.rimLight.color.set(cfg.rimColor);
    this.rimLight.intensity = cfg.rimIntensity * 1.2;

    _triFillVec.set(-Math.sin(az + 0.65) * 0.9, 0.28, Math.cos(az + 0.65) * 0.7).normalize();
    this.camera.updateMatrixWorld();
    this.camera.matrixWorldInverse.copy(this.camera.matrixWorld).invert();

    for (const slot of this.characters) {
      this.syncTriLightingToUniforms(slot.uniforms);
      slot.uniforms.uLightDirView.value
        .copy(slot.uniforms.uLightDir.value)
        .transformDirection(this.camera.matrixWorldInverse)
        .normalize();
      slot.uniforms.uFillDirView.value
        .copy(_triFillVec)
        .transformDirection(this.camera.matrixWorldInverse)
        .normalize();
    }
  }

  setShader(id: ShaderId, params: ShaderParams) {
    this.shaderId = id;
    this.shaderParams = params;
    this.triLighting = {
      ...this.triLighting,
      keyAzimuth: params.lightAzimuth,
      rimIntensity: params.rimIntensity,
    };
    const az = THREE.MathUtils.degToRad(params.lightAzimuth);
    const el = THREE.MathUtils.degToRad(this.triLighting.keyElevation);
    const cosEl = Math.cos(el);
    this.keyLight.position.set(Math.sin(az) * cosEl * 6, Math.sin(el) * 6, Math.cos(az) * cosEl * 6);
    this.keyLight.updateMatrixWorld(true);
    for (const slot of this.characters) {
      applyShaderPresetToModel(slot.model, id, params, slot.uniforms);
      this.syncTriLightingToUniforms(slot.uniforms);
      slot.uniforms.uLightDirView.value
        .copy(slot.uniforms.uLightDir.value)
        .transformDirection(this.camera.matrixWorldInverse)
        .normalize();
    }
  }

  normalizeBackdrop(b?: StageBackdrop | string | null): StageBackdrop {
    if (!b || b === 'celestial_moon') return 'vanilla_normal';
    if (b === 'nothing_at_all' || b === 'transparent_dark') return 'nothing_at_all';
    if (b === 'sakura_dream' || b === 'sakura_shrine') return 'sakura_dream';
    if (b === 'butterfly_fairy') return 'butterfly_fairy';
    if (b === 'crystal_prism') return 'crystal_prism';
    return 'vanilla_normal';
  }

  setBackdrop(backdrop: StageBackdrop, neonColor?: string) {
    if (neonColor) {
      this.stageNeonColor = neonColor;
    }
    const normalized = this.normalizeBackdrop(backdrop);
    this.currentBackdrop = normalized;

    if (normalized === 'nothing_at_all') {
      // "Nothing at all" - Clean isolated space with balanced studio light
      this.vanillaStageGroup.visible = false;
      this.scene.background = null;
      this.scene.fog = null;
      this.keyLight.color.setHex(0xffffff);
      this.keyLight.intensity = 1.32;
      this.rimLight.color.setHex(0x93c5fd);
      this.rimLight.intensity = 0.72;
      this.hemiLight.color.setHex(0xffffff);
      this.hemiLight.groundColor.setHex(0x3a4256);
      this.hemiLight.intensity = 0.68;
      return;
    }

    this.vanillaStageGroup.visible = true;
    this.vanillaStageGroup.updateMatrixWorld(true);

    if (normalized === 'sakura_dream') {
      // 🌸 Sakura Blossom Night Spotlight Stage (Rich saturated cherry blossom)
      this.scene.background = new THREE.Color(0x0f060e);
      this.scene.fog = new THREE.FogExp2(0x0f060e, 0.028);
      this.vanillaFloorMat.color.setHex(0xf7bfd9);
      this.vanillaBorderMat.color.setHex(0x3f122a);
      this.vanillaNeonRingMat.color.setHex(0xff2497);
      this.vanillaHaloMat.color.setHex(0xff2e9e);
      this.vanillaLampPostMat.color.setHex(0x2d1727);
      this.vanillaLampOutlineMat.color.setHex(0xff2497);
      this.vanillaLampBulbMat.color.setHex(0xffd6ec);
      (this.vanillaLampBeamMat.uniforms.uBeamColor.value as THREE.Color).setHex(0xff2e9e);
      (this.floorSpotUniforms.uSpotGlowColor.value as THREE.Color).setHex(0xff2497);
      this.vanillaBenchFrameMat.color.setHex(0x281524);
      this.vanillaBenchCushionMat.color.setHex(0xffb5da);
      this.vanillaBenchNeonMat.color.setHex(0xff2497);
      (this.vanillaFloorFogMat.uniforms.uFogColorA.value as THREE.Color).setHex(0xff148d);
      (this.vanillaFloorFogMat.uniforms.uFogColorB.value as THREE.Color).setHex(0xff75c3);
      this.vanillaHeartMat.uniforms.uMap.value = this.vanillaSakuraTex;
      this.vanillaHeartMat.uniforms.uGlowBoost.value = 2.15;
      this.vanillaHeartMat.uniforms.uMotionMode.value = 0.0;
      (this.vanillaHeartMat.uniforms.uTintA.value as THREE.Color).setHex(0xff148d);
      (this.vanillaHeartMat.uniforms.uTintB.value as THREE.Color).setHex(0xff42a6);
      (this.vanillaHeartMat.uniforms.uTintC.value as THREE.Color).setHex(0xff78c2);
      (this.vanillaSparkleMat.uniforms.uTintA.value as THREE.Color).setHex(0xfff0f8);
      (this.vanillaSparkleMat.uniforms.uTintB.value as THREE.Color).setHex(0xff5cb3);
      (this.vanillaSparkleMat.uniforms.uTintC.value as THREE.Color).setHex(0xff148d);
      this.keyLight.color.setHex(0xfff4f8);
      this.keyLight.intensity = 1.34;
      this.rimLight.color.setHex(0xff4fb0);
      this.rimLight.intensity = 0.96;
      this.hemiLight.color.setHex(0xffeaf4);
      this.hemiLight.groundColor.setHex(0x2e1222);
      this.hemiLight.intensity = 0.48;
    } else if (normalized === 'butterfly_fairy') {
      // 🦋 Fairy Butterfly Night Spotlight Stage
      this.scene.background = new THREE.Color(0x0a0614);
      this.scene.fog = new THREE.FogExp2(0x0a0614, 0.028);
      this.vanillaFloorMat.color.setHex(0xe0d8ee);
      this.vanillaBorderMat.color.setHex(0x24173d);
      this.vanillaNeonRingMat.color.setHex(0xc45eff);
      this.vanillaHaloMat.color.setHex(0xb854ff);
      this.vanillaLampPostMat.color.setHex(0x211936);
      this.vanillaLampOutlineMat.color.setHex(0xc45eff);
      this.vanillaLampBulbMat.color.setHex(0xf1d6ff);
      (this.vanillaLampBeamMat.uniforms.uBeamColor.value as THREE.Color).setHex(0xc45eff);
      (this.floorSpotUniforms.uSpotGlowColor.value as THREE.Color).setHex(0xc45eff);
      this.vanillaBenchFrameMat.color.setHex(0x1d162e);
      this.vanillaBenchCushionMat.color.setHex(0xdcbffa);
      this.vanillaBenchNeonMat.color.setHex(0xc45eff);
      (this.vanillaFloorFogMat.uniforms.uFogColorA.value as THREE.Color).setHex(0xa63dff);
      (this.vanillaFloorFogMat.uniforms.uFogColorB.value as THREE.Color).setHex(0xf07aff);
      this.vanillaHeartMat.uniforms.uMap.value = this.vanillaButterflyTex;
      this.vanillaHeartMat.uniforms.uGlowBoost.value = 1.95;
      this.vanillaHeartMat.uniforms.uMotionMode.value = 1.0;
      (this.vanillaHeartMat.uniforms.uTintA.value as THREE.Color).setHex(0xb44cff);
      (this.vanillaHeartMat.uniforms.uTintB.value as THREE.Color).setHex(0xd875ff);
      (this.vanillaHeartMat.uniforms.uTintC.value as THREE.Color).setHex(0xff6ec7);
      (this.vanillaSparkleMat.uniforms.uTintA.value as THREE.Color).setHex(0xfaf5ff);
      (this.vanillaSparkleMat.uniforms.uTintB.value as THREE.Color).setHex(0xd580ff);
      (this.vanillaSparkleMat.uniforms.uTintC.value as THREE.Color).setHex(0xff6ec7);
      this.keyLight.color.setHex(0xf7f2ff);
      this.keyLight.intensity = 1.32;
      this.rimLight.color.setHex(0xd07aff);
      this.rimLight.intensity = 0.94;
      this.hemiLight.color.setHex(0xf2ebff);
      this.hemiLight.groundColor.setHex(0x1f1433);
      this.hemiLight.intensity = 0.46;
    } else if (normalized === 'crystal_prism') {
      // 💎 Crystal Prism Night Spotlight Stage
      this.scene.background = new THREE.Color(0x060b14);
      this.scene.fog = new THREE.FogExp2(0x060b14, 0.028);
      this.vanillaFloorMat.color.setHex(0xdbe9f2);
      this.vanillaBorderMat.color.setHex(0x142c3d);
      this.vanillaNeonRingMat.color.setHex(0x4ee8ff);
      this.vanillaHaloMat.color.setHex(0x42d9ff);
      this.vanillaLampPostMat.color.setHex(0x172433);
      this.vanillaLampOutlineMat.color.setHex(0x4ee8ff);
      this.vanillaLampBulbMat.color.setHex(0xd9f9ff);
      (this.vanillaLampBeamMat.uniforms.uBeamColor.value as THREE.Color).setHex(0x4ee8ff);
      (this.floorSpotUniforms.uSpotGlowColor.value as THREE.Color).setHex(0x4ee8ff);
      this.vanillaBenchFrameMat.color.setHex(0x15202e);
      this.vanillaBenchCushionMat.color.setHex(0xc4f2ff);
      this.vanillaBenchNeonMat.color.setHex(0x4ee8ff);
      (this.vanillaFloorFogMat.uniforms.uFogColorA.value as THREE.Color).setHex(0x29d9ff);
      (this.vanillaFloorFogMat.uniforms.uFogColorB.value as THREE.Color).setHex(0xff94dc);
      this.vanillaHeartMat.uniforms.uMap.value = this.vanillaCrystalTex;
      this.vanillaHeartMat.uniforms.uGlowBoost.value = 1.95;
      this.vanillaHeartMat.uniforms.uMotionMode.value = 0.0;
      (this.vanillaHeartMat.uniforms.uTintA.value as THREE.Color).setHex(0x3ce2ff);
      (this.vanillaHeartMat.uniforms.uTintB.value as THREE.Color).setHex(0x9cefff);
      (this.vanillaHeartMat.uniforms.uTintC.value as THREE.Color).setHex(0xff9ee0);
      (this.vanillaSparkleMat.uniforms.uTintA.value as THREE.Color).setHex(0xf5fcff);
      (this.vanillaSparkleMat.uniforms.uTintB.value as THREE.Color).setHex(0x70ecff);
      (this.vanillaSparkleMat.uniforms.uTintC.value as THREE.Color).setHex(0xff9ee0);
      this.keyLight.color.setHex(0xf2fbff);
      this.keyLight.intensity = 1.34;
      this.rimLight.color.setHex(0x6ef0ff);
      this.rimLight.intensity = 0.94;
      this.hemiLight.color.setHex(0xeaf8ff);
      this.hemiLight.groundColor.setHex(0x132233);
      this.hemiLight.intensity = 0.46;
    } else {
      // 💖 Love Neon (vanilla_normal — Dramatic Night Spotlight & Saturated Crimson Neon)
      this.scene.background = new THREE.Color(0x0d050b);
      this.scene.fog = new THREE.FogExp2(0x0d050b, 0.028);
      this.vanillaFloorMat.color.setHex(0xf4b6cd);
      this.vanillaBorderMat.color.setHex(0x3b1326);
      this.vanillaNeonRingMat.color.setHex(0xff0a5c);
      this.vanillaHaloMat.color.setHex(0xff0858);
      this.vanillaLampPostMat.color.setHex(0x291522);
      this.vanillaLampOutlineMat.color.setHex(0xff0a5c);
      this.vanillaLampBulbMat.color.setHex(0xffcfe0);
      (this.vanillaLampBeamMat.uniforms.uBeamColor.value as THREE.Color).setHex(0xff146c);
      (this.floorSpotUniforms.uSpotGlowColor.value as THREE.Color).setHex(0xff146c);
      this.vanillaBenchFrameMat.color.setHex(0x261522);
      this.vanillaBenchCushionMat.color.setHex(0xf7b2cc);
      this.vanillaBenchNeonMat.color.setHex(0xff0a5c);
      (this.vanillaFloorFogMat.uniforms.uFogColorA.value as THREE.Color).setHex(0xff0055);
      (this.vanillaFloorFogMat.uniforms.uFogColorB.value as THREE.Color).setHex(0xff429e);
      this.vanillaHeartMat.uniforms.uMap.value = this.vanillaHeartTex;
      this.vanillaHeartMat.uniforms.uGlowBoost.value = 2.20;
      this.vanillaHeartMat.uniforms.uMotionMode.value = 0.0;
      (this.vanillaHeartMat.uniforms.uTintA.value as THREE.Color).setHex(0xff004c);
      (this.vanillaHeartMat.uniforms.uTintB.value as THREE.Color).setHex(0xff1e78);
      (this.vanillaHeartMat.uniforms.uTintC.value as THREE.Color).setHex(0xff4da6);
      (this.vanillaSparkleMat.uniforms.uTintA.value as THREE.Color).setHex(0xfff0f6);
      (this.vanillaSparkleMat.uniforms.uTintB.value as THREE.Color).setHex(0xff4295);
      (this.vanillaSparkleMat.uniforms.uTintC.value as THREE.Color).setHex(0xff0858);
      this.keyLight.color.setHex(0xfff2f4);
      this.keyLight.intensity = 1.34;
      this.rimLight.color.setHex(0xff2e7a);
      this.rimLight.intensity = 0.98;
      this.hemiLight.color.setHex(0xffe6ef);
      this.hemiLight.groundColor.setHex(0x2e1020);
      this.hemiLight.intensity = 0.48;
    }
  }

  setStageFloorFog(enabled: boolean) {
    this.stageFloorFog = enabled;
    this.vanillaFloorFogMesh.visible = enabled;
  }

  setStageNeonColor(colorHex: string) {
    this.stageNeonColor = colorHex;
  }

  setShowSkeleton(show: boolean) {
    this.showSkeleton = show;
    for (const slot of this.characters) {
      if (slot.skeletonHelper) {
        slot.skeletonHelper.visible = show;
      }
    }
  }

  setEyeTracking(enabled: boolean) {
    this.eyeTracking = enabled;
  }

  setAutoBlink(enabled: boolean) {
    this.autoBlink = enabled;
  }

  setShowClipMarkers(show: boolean) {
    this.showClipMarkers = show;
    this.clipMarkerGroup.visible = show;
    if (!show) {
      for (let i = 0; i < this.clipMarkerMeshes.length; i++) {
        this.clipMarkerMeshes[i].visible = false;
      }
    } else {
      this.refreshLiveClipMarkers();
    }
  }

  private applyMarkerPoints(points: [number, number, number][]) {
    if (!this.showClipMarkers) return;
    this.clipMarkerGroup.visible = points.length > 0;
    for (let i = 0; i < this.clipMarkerMeshes.length; i++) {
      const m = this.clipMarkerMeshes[i];
      if (i < points.length) {
        m.position.set(points[i][0], points[i][1], points[i][2]);
        m.visible = true;
        m.updateMatrix();
        m.matrixWorld.copy(m.matrix);
      } else {
        m.visible = false;
      }
    }
  }

  private evaluateRawKinematicPoseAtTime(slot: SceneCharacterSlot, timeSec: number) {
    this.resetBonesToRest(slot);
    slot.model.root.position.set(slot.posX, slot.model.baseY, slot.posZ);
    slot.model.root.rotation.y = slot.rotationY;

    if (slot.compiledVMD) {
      evaluateCompiledVMDAtTime(slot.compiledVMD, timeSec);
    }

    const cPoses = slot.compiledPoseOverrides;
    for (let pIdx = 0, pLen = cPoses.length; pIdx < pLen; pIdx++) {
      cPoses[pIdx].bone.quaternion.multiply(cPoses[pIdx].quat);
      if (cPoses[pIdx].posOffset) {
        cPoses[pIdx].bone.position.add(cPoses[pIdx].posOffset!);
      }
    }

    const hasFootIK = Boolean(this.activeVMD?.hasFootIKMotion);
    if (slot.ikSolver && hasFootIK) {
      slot.model.root.updateMatrixWorld(true);
      const ikEnables = this.activeVMD?.ikEnableFrames;
      const frameNow = (timeSec % Math.max(0.1, this.activeVMD?.duration || 1)) * 30;
      const iks = slot.ikSolver.iks;
      for (let k = 0; k < iks.length; k++) {
        const ik = iks[k];
        if (!ik.links || ik.links.length === 0) continue;
        let enabled = true;
        if (ikEnables) {
          const targetName = slot.ikTargetNames[k];
          const track =
            ikEnables.get(targetName) ||
            ikEnables.get(targetName.replace(/ＩＫ/g, 'IK')) ||
            ikEnables.get(targetName.replace(/IK/gi, 'ＩＫ'));
          if (track && track.length > 0) {
            enabled = track[0].enabled;
            for (let ti = 0; ti < track.length; ti++) {
              if (track[ti].frame <= frameNow) enabled = track[ti].enabled;
              else break;
            }
          }
        }
        ik.links[0].enabled = enabled;
      }
      slot.ikSolver.update();
    }

    this.applyGrants(slot);
    slot.model.root.updateMatrixWorld(true);
  }

  refreshLiveClipMarkers() {
    const slot = this.activeCharacter;
    if (!slot || !this.showClipMarkers) return;
    const hits: Parameters<typeof evaluateMotionFrameHits>[3] = [];
    slot.model.root.updateMatrixWorld(true);
    evaluateMotionFrameHits(slot.clippingRig, slot.model, slot.bodyProportions, hits);
    hits.sort((a, b) => b.penetrationCm - a.penetrationCm);
    this.applyMarkerPoints(hits.slice(0, 12).map((h) => h.worldPoint));
  }

  inspectCurrentFrame(): MotionAnalysisReport | null {
    const slot = this.activeCharacter;
    if (!slot) return null;
    const t0 = performance.now();
    this.evaluateRawKinematicPoseAtTime(slot, this.currentTime);
    const hits: Parameters<typeof evaluateMotionFrameHits>[3] = [];
    evaluateMotionFrameHits(slot.clippingRig, slot.model, slot.bodyProportions, hits);
    const acc = new ClippingAccumulator();
    const frameNow = Math.round(this.currentTime * 30);
    acc.recordFrameHits(frameNow, this.currentTime, hits, slot.clippingRig);
    const issues = acc.getSortedIssues();
    this.applyMarkerPoints(issues.slice(0, 12).map((i) => i.worldPoint));
    return buildMotionAnalysisReport({
      model: slot.model,
      proportions: slot.bodyProportions,
      vmd: this.activeVMD,
      unmappedVMDBones: slot.compiledVMD?.unmappedBoneNames || [],
      sampledFrames: 1,
      scanMs: performance.now() - t0,
      issues,
    });
  }

  jumpToMotionFrame(frame: number) {
    this.isPlaying = false;
    this.currentTime = Math.max(0, frame / 30);
    const slot = this.activeCharacter;
    if (slot) {
      this.evaluateRawKinematicPoseAtTime(slot, this.currentTime);
      if (this.showClipMarkers) this.refreshLiveClipMarkers();
    }
    this.callbacks.onTimeUpdate?.(this.currentTime, this.activeVMD?.duration || 8.0);
  }

  scanActiveMotionAsync(
    onProgress: (pct: number) => void,
    onComplete: (report: MotionAnalysisReport) => void
  ): () => void {
    this.activeScanCancel?.();
    const slot = this.activeCharacter;
    if (!slot) {
      return () => {};
    }

    if (!this.activeVMD || !slot.compiledVMD) {
      const snap = this.inspectCurrentFrame();
      if (snap) {
        onProgress(100);
        onComplete(snap);
      }
      return () => {};
    }

    const vmd = this.activeVMD;
    const duration = Math.max(0.1, vmd.duration);
    const totalFrames = Math.max(1, Math.round(duration * 30));
    const sampleCount = Math.min(220, Math.max(24, Math.ceil(totalFrames / 2)));
    const savedTime = this.currentTime;
    const savedPlaying = this.isPlaying;
    this.isPlaying = false;

    const acc = new ClippingAccumulator();
    const scanStart = performance.now();
    let idx = 0;
    let rafId = 0;
    let cancelled = false;

    const trackedBones: THREE.Bone[] = [
      slot.clippingRig.armL,
      slot.clippingRig.armR,
      slot.clippingRig.thighL,
      slot.clippingRig.thighR,
      slot.clippingRig.kneeL,
      slot.clippingRig.kneeR,
    ].filter((b): b is THREE.Bone => b !== null);
    const prevQuats = trackedBones.map((b) => b.quaternion.clone());
    const tmpHits: Parameters<typeof evaluateMotionFrameHits>[3] = [];

    const finishScan = () => {
      this.currentTime = savedTime;
      this.evaluateRawKinematicPoseAtTime(slot, savedTime);
      this.isPlaying = savedPlaying;
      const issues = acc.getSortedIssues();
      this.applyMarkerPoints(issues.slice(0, 12).map((i) => i.worldPoint));
      const report = buildMotionAnalysisReport({
        model: slot.model,
        proportions: slot.bodyProportions,
        vmd,
        unmappedVMDBones: slot.compiledVMD?.unmappedBoneNames || [],
        sampledFrames: sampleCount,
        scanMs: performance.now() - scanStart,
        issues,
      });
      this.activeScanCancel = null;
      onProgress(100);
      onComplete(report);
    };

    const runChunk = () => {
      if (cancelled || this.disposed) return;
      const chunkStart = performance.now();
      while (idx < sampleCount) {
        const tSec = (idx / sampleCount) * duration;
        const frameNum = Math.round(tSec * 30);
        this.evaluateRawKinematicPoseAtTime(slot, tSec);

        tmpHits.length = 0;
        evaluateMotionFrameHits(slot.clippingRig, slot.model, slot.bodyProportions, tmpHits);

        // Check sudden 1-step joint snap spikes (> 78 deg in one sample step)
        if (idx > 0) {
          for (let bi = 0; bi < trackedBones.length; bi++) {
            const b = trackedBones[bi];
            const angDeg = (prevQuats[bi].angleTo(b.quaternion) * 180) / Math.PI;
            if (angDeg > 78) {
              const wp = _raySphereCenter.setFromMatrixPosition(b.matrixWorld);
              tmpHits.push({
                category: 'joint_spike',
                boneA: b.name,
                boneB: 'Previous Frame',
                title: `Sudden Joint Snap (${b.name})`,
                detail: `${b.name} jumped ${angDeg.toFixed(0)}° in a single step`,
                penetrationCm: Math.round((angDeg - 60) * 0.1 * 10) / 10,
                worldPoint: [wp.x, wp.y, wp.z],
              });
            }
            prevQuats[bi].copy(b.quaternion);
          }
        } else {
          for (let bi = 0; bi < trackedBones.length; bi++) {
            prevQuats[bi].copy(trackedBones[bi].quaternion);
          }
        }

        acc.recordFrameHits(frameNum, tSec, tmpHits, slot.clippingRig);
        idx++;
        if (performance.now() - chunkStart >= 8.5) break;
      }

      onProgress(Math.min(99, Math.round((idx / sampleCount) * 100)));
      if (idx < sampleCount) {
        rafId = requestAnimationFrame(runChunk);
      } else {
        finishScan();
      }
    };

    const cancel = () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
      this.currentTime = savedTime;
      this.isPlaying = savedPlaying;
      this.activeScanCancel = null;
    };
    this.activeScanCancel = cancel;
    rafId = requestAnimationFrame(runChunk);
    return cancel;
  }

  setPartVisibility(partId: string, visible: boolean) {
    const slot = this.activeCharacter;
    if (!slot) return;
    const part = slot.model.parts.find((p) => p.id === partId);
    if (!part) return;
    part.visible = visible;
    const mesh = slot.model.skinnedMeshes[part.meshIndex];
    if (!mesh) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const mat = mats[part.materialIndex];
    if (mat) mat.visible = visible;
  }

  setAllPartsVisible(visible: boolean) {
    const slot = this.activeCharacter;
    if (!slot) return;
    for (const part of slot.model.parts) {
      part.visible = visible;
      const mesh = slot.model.skinnedMeshes[part.meshIndex];
      const mats = mesh ? (Array.isArray(mesh.material) ? mesh.material : [mesh.material]) : [];
      const mat = mats[part.materialIndex];
      if (mat) mat.visible = visible;
    }
  }

  setBonePoseOffset(boneName: string, offset: BonePoseOffset) {
    const slot = this.activeCharacter;
    if (!slot) return;
    slot.poseOverrides.set(boneName, offset);
    this.syncCompiledPoseOverrides(slot);
  }

  clearPoseOverrides() {
    const slot = this.activeCharacter;
    if (!slot) return;
    slot.poseOverrides.clear();
    slot.vpdPosOverrides.clear();
    slot.compiledPoseOverrides = [];
    this.resetBonesToRest(slot);
  }

  applyVPD(vpd: ParsedVPD): { appliedBones: number; appliedMorphs: number } {
    const slot = this.activeCharacter;
    if (!slot) return { appliedBones: 0, appliedMorphs: 0 };

    slot.poseOverrides.clear();
    slot.vpdPosOverrides.clear();

    let appliedBones = 0;
    for (const bp of vpd.bonePoses) {
      const bone = resolveBoneByVMDName(slot.bonesByName, bp.boneName);
      if (!bone) continue;
      _vpdDeltaQ.set(bp.quaternion[0], bp.quaternion[1], bp.quaternion[2], bp.quaternion[3]).normalize();
      _vpdEuler.setFromQuaternion(_vpdDeltaQ, 'XYZ');
      slot.poseOverrides.set(bp.boneName, {
        rx: _vpdEuler.x,
        ry: _vpdEuler.y,
        rz: _vpdEuler.z,
      });
      if (
        Math.abs(bp.position[0]) > 1e-4 ||
        Math.abs(bp.position[1]) > 1e-4 ||
        Math.abs(bp.position[2]) > 1e-4
      ) {
        slot.vpdPosOverrides.set(
          bp.boneName,
          new THREE.Vector3(bp.position[0], bp.position[1], bp.position[2])
        );
      }
      appliedBones++;
    }

    let appliedMorphs = 0;
    if (vpd.morphs.length > 0) {
      for (const m of vpd.morphs) {
        for (const mesh of slot.model.skinnedMeshes) {
          if (mesh.morphTargetDictionary && m.morphName in mesh.morphTargetDictionary) {
            slot.morphOverrides.set(m.morphName, m.weight);
            appliedMorphs++;
            break;
          }
        }
      }
      this.syncCompiledMorphOverrides(slot);
    }

    this.syncCompiledPoseOverrides(slot);
    this.evaluateRawKinematicPoseAtTime(slot, this.currentTime);
    return { appliedBones, appliedMorphs };
  }

  exportVPD(): { fileName: string; content: string } | null {
    const slot = this.activeCharacter;
    if (!slot) return null;
    this.evaluateRawKinematicPoseAtTime(slot, this.currentTime);
    const content = serializeVPD(
      slot.model.name,
      slot.model.bones,
      slot.restPositions,
      slot.restQuaternions,
      slot.poseOverrides,
      slot.morphOverrides
    );
    const safeName = (slot.model.name || 'pose').replace(/[^a-z0-9_\-]+/gi, '_');
    return {
      fileName: `${safeName}.vpd`,
      content,
    };
  }

  setMorphWeight(morphName: string, weight: number) {
    const slot = this.activeCharacter;
    if (!slot) return;
    slot.morphOverrides.set(morphName, weight);
    this.syncCompiledMorphOverrides(slot);
  }

  applyPosePreset(preset: 'idle' | 'model_pose' | 'hip_sway' | 't_pose') {
    const slot = this.activeCharacter;
    if (!slot) return;
    slot.poseOverrides.clear();
    slot.vpdPosOverrides.clear();
    if (preset === 't_pose') {
      slot.compiledPoseOverrides = [];
      return;
    }

    if (preset === 'model_pose') {
      slot.poseOverrides.set('腰', { rx: 0, ry: 0.22, rz: 0.08 });
      slot.poseOverrides.set('上半身', { rx: -0.05, ry: -0.18, rz: -0.06 });
      slot.poseOverrides.set('頭', { rx: 0.05, ry: -0.08, rz: 0.08 });
      slot.poseOverrides.set('左腕', { rx: 0.15, ry: 0, rz: 0.95 });
      slot.poseOverrides.set('左ひじ', { rx: 0, ry: 0, rz: 0.55 });
      slot.poseOverrides.set('右腕', { rx: 0.2, ry: 0, rz: -1.1 });
      slot.poseOverrides.set('右ひじ', { rx: -0.3, ry: 0, rz: -0.45 });
      slot.poseOverrides.set('左足', { rx: -0.08, ry: 0, rz: -0.04 });
      slot.poseOverrides.set('右足', { rx: 0.08, ry: 0, rz: 0.07 });
    } else if (preset === 'hip_sway') {
      slot.poseOverrides.set('腰', { rx: 0.06, ry: -0.25, rz: -0.22 });
      slot.poseOverrides.set('上半身', { rx: -0.06, ry: 0.22, rz: 0.18 });
      slot.poseOverrides.set('左腕', { rx: 0.25, ry: 0, rz: 0.85 });
      slot.poseOverrides.set('右腕', { rx: -0.1, ry: 0, rz: -0.95 });
      slot.jiggleEngine.injectImpulse('all', 1.35);
    } else {
      slot.poseOverrides.set('左腕', { rx: 0.05, ry: 0, rz: -1.05 });
      slot.poseOverrides.set('右腕', { rx: 0.05, ry: 0, rz: 1.05 });
    }
    this.syncCompiledPoseOverrides(slot);
  }

  setCameraMode(mode: CameraViewMode) {
    this.camTransitionActive = false;
    this.cameraMode = mode;
    this.useVMDCamera = mode === 'vmd';

    if (mode === 'free360') {
      this.camera.up.set(0, 1, 0);
      this.controls.enabled = true;
      this.controls.enablePan = !this.cameraStudio.alwaysCenter;
      this.controls.update();
    } else {
      this.controls.enabled = false;
    }
  }

  setAutoOrbit360(enabled: boolean) {
    this.autoOrbit360 = enabled;
    this.controls.autoRotate = enabled;
    this.controls.autoRotateSpeed = 2.0;
  }

  setCameraStudio(cfg: CameraStudioConfig) {
    this.cameraStudio = { ...cfg };
    this.controls.enablePan = !cfg.alwaysCenter;
    if (!cfg.alwaysCenter && cfg.followTarget === 'off') {
      this.followTargetInitialized = false;
    }
  }

  private computeActiveFollowAnchor(out: THREE.Vector3): boolean {
    const active = this.activeCharacter;
    if (!active) return false;

    const h = active.model.modelHeight || 1.65;
    const baseX = active.posX + active.holdSwayPos.x;
    const baseZ = active.posZ + active.holdSwayPos.z;
    const hb = active.hitBones;
    const targetMode = this.cameraStudio.followTarget;

    if (targetMode === 'head' && hb.headBone) {
      hb.headBone.getWorldPosition(out);
      return true;
    }
    if (targetMode === 'chest' && hb.chestCenterBone) {
      hb.chestCenterBone.getWorldPosition(out);
      return true;
    }
    if (targetMode === 'hips' && hb.hipCenterBone) {
      hb.hipCenterBone.getWorldPosition(out);
      return true;
    }

    if (targetMode === 'body') {
      if (hb.hipCenterBone && hb.chestCenterBone) {
        hb.hipCenterBone.getWorldPosition(_followBoneA);
        hb.chestCenterBone.getWorldPosition(_followBoneB);
        out.set(
          _followBoneA.x * 0.65 + _followBoneB.x * 0.35,
          _followBoneA.y * 0.55 + _followBoneB.y * 0.45,
          _followBoneA.z * 0.65 + _followBoneB.z * 0.35
        );
        return true;
      }
      if (hb.hipCenterBone) {
        hb.hipCenterBone.getWorldPosition(out);
        out.y += h * 0.08;
        return true;
      }
      out.set(baseX, h * 0.56, baseZ);
      return true;
    }

    // followTarget === 'off' with alwaysCenter === true: keep X/Z centered on active hips/root
    if (hb.hipCenterBone) {
      hb.hipCenterBone.getWorldPosition(_followBoneA);
      out.set(_followBoneA.x, this.controls.target.y, _followBoneA.z);
    } else {
      out.set(baseX, this.controls.target.y, baseZ);
    }
    return true;
  }

  setCameraPreset(preset: CameraPreset) {
    const active = this.activeCharacter;
    const anchorX = active ? active.posX + active.holdSwayPos.x : 0;
    const anchorZ = active ? active.posZ + active.holdSwayPos.z : 0;
    const h = this.model?.modelHeight || 1.65;
    const spread = this.characters.length > 1 ? 1 + (this.characters.length - 1) * 0.24 : 1;
    const dist = h * 1.68 * spread;
    const targetY = h * 0.56;

    if (this.cameraMode === 'vmd') {
      this.setCameraMode('free360');
    }

    _camGoalTarget.set(anchorX, targetY, anchorZ);
    this.camera.up.set(0, 1, 0);

    switch (preset) {
      case 'front':
        _camGoalPos.set(anchorX, h * 0.68, anchorZ + dist);
        break;
      case 'back':
        _camGoalPos.set(anchorX, h * 0.68, anchorZ - dist);
        break;
      case 'left':
        _camGoalPos.set(anchorX + dist, h * 0.68, anchorZ);
        break;
      case 'right':
        _camGoalPos.set(anchorX - dist, h * 0.68, anchorZ);
        break;
      case 'top':
        _camGoalPos.set(anchorX, targetY + dist, anchorZ + 0.12);
        break;
      case 'under':
        _camGoalPos.set(anchorX, Math.max(-0.4, targetY - dist * 0.72), anchorZ + dist * 0.58);
        break;
    }
    this.camTransitionActive = true;
  }

  resetCameraView() {
    const active = this.activeCharacter;
    const anchorX = active ? active.posX + active.holdSwayPos.x : 0;
    const anchorZ = active ? active.posZ + active.holdSwayPos.z : 0;
    const h = this.model?.modelHeight || 1.65;
    const spread = this.characters.length > 1 ? 1 + (this.characters.length - 1) * 0.24 : 1;
    this.camTransitionActive = false;
    this.setCameraMode('free360');
    this.camera.fov = 40;
    this.camera.up.set(0, 1, 0);
    this.camera.updateProjectionMatrix();
    this.controls.target.set(anchorX, h * 0.56, anchorZ);
    this.camera.position.set(anchorX, h * 0.68, anchorZ + h * 1.68 * spread);
    this.controls.update();
  }

  capturePNG(transparentBg: boolean): string {
    const prevBg = this.scene.background;
    const prevFog = this.scene.fog;
    const prevVanilla = this.vanillaStageGroup.visible;
    const prevShadows = this.characters.map((c) => c.contactShadow.visible);

    if (transparentBg) {
      this.scene.background = null;
      this.scene.fog = null;
      this.vanillaStageGroup.visible = false;
      this.characters.forEach((c) => {
        c.contactShadow.visible = false;
      });
    }

    this.renderer.render(this.scene, this.camera);
    const dataUrl = this.renderer.domElement.toDataURL('image/png');

    if (transparentBg) {
      this.scene.background = prevBg;
      this.scene.fog = prevFog;
      this.vanillaStageGroup.visible = prevVanilla;
      this.characters.forEach((c, idx) => {
        c.contactShadow.visible = prevShadows[idx];
      });
    }
    return dataUrl;
  }

  start60FPSRecording(
    quality: VideoExportQuality,
    onComplete: (blob: Blob, ext: string) => void,
    onError: (msg: string) => void
  ): () => void {
    const canvas = this.renderer.domElement;
    if (typeof canvas.captureStream !== 'function' || typeof MediaRecorder === 'undefined') {
      onError('Video MediaRecorder capture is not supported in this browser.');
      return () => {};
    }

    // Optimize buffer dimensions for weak mobile encoders (Helio G96 / Mali-G57) without touching CSS layout
    const origWidth = this.container.clientWidth || window.innerWidth;
    const origHeight = this.container.clientHeight || window.innerHeight;
    let recW = origWidth;
    let recH = origHeight;
    let targetFps = 60;
    let bitrate = 4_800_000;

    if (quality === 'mobile_720p_60') {
      const maxEdge = 1280;
      if (Math.max(origWidth, origHeight) > maxEdge) {
        const s = maxEdge / Math.max(origWidth, origHeight);
        recW = Math.max(320, Math.round(origWidth * s));
        recH = Math.max(320, Math.round(origHeight * s));
      }
      targetFps = 60;
      bitrate = 4_500_000;
    } else if (quality === 'lite_30') {
      const maxEdge = 960;
      if (Math.max(origWidth, origHeight) > maxEdge) {
        const s = maxEdge / Math.max(origWidth, origHeight);
        recW = Math.max(320, Math.round(origWidth * s));
        recH = Math.max(320, Math.round(origHeight * s));
      }
      targetFps = 30;
      bitrate = 2_600_000;
    } else {
      targetFps = 60;
      bitrate = 9_000_000;
    }

    this.isExportRecording = true;
    if (quality !== 'native_60') {
      this.renderer.setPixelRatio(1);
      this.renderer.setSize(recW, recH, false);
    }

    const canvasStream = canvas.captureStream(targetFps);
    const audioTracks = audioSyncManager.getRecordingAudioTracks();
    const combinedStream = new MediaStream([
      ...canvasStream.getVideoTracks(),
      ...audioTracks,
    ]);

    // Prefer VP8 / H.264 hardware-accelerated codecs on MediaTek Helio G96 over heavy software VP9
    const mimeCandidates =
      quality === 'native_60'
        ? [
            'video/mp4;codecs=avc1',
            'video/webm;codecs=vp9,opus',
            'video/webm;codecs=vp8,opus',
            'video/webm',
          ]
        : [
            'video/mp4;codecs=avc1',
            'video/webm;codecs=vp8,opus',
            'video/webm;codecs=vp8',
            'video/webm',
          ];

    const mimeType = mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || '';
    const ext = mimeType.includes('mp4') ? 'mp4' : 'webm';

    const restoreRenderer = () => {
      this.isExportRecording = false;
      canvasStream.getTracks().forEach((t) => t.stop());
      if (!this.disposed) {
        const w = this.container.clientWidth || window.innerWidth;
        const h = this.container.clientHeight || window.innerHeight;
        this.renderer.setPixelRatio(this.computeTargetPixelRatio());
        this.renderer.setSize(w, h);
      }
    };

    let recorder: MediaRecorder;
    try {
      recorder = new MediaRecorder(combinedStream, {
        ...(mimeType ? { mimeType } : {}),
        videoBitsPerSecond: bitrate,
      });
    } catch {
      restoreRenderer();
      onError('Could not initialize video encoder on this device.');
      return () => {};
    }

    const chunks: Blob[] = [];
    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) chunks.push(ev.data);
    };
    recorder.onstop = () => {
      restoreRenderer();
      const blob = new Blob(chunks, { type: mimeType || 'video/webm' });
      onComplete(blob, ext);
    };

    recorder.start(400);
    return () => {
      if (recorder.state !== 'inactive') {
        recorder.stop();
      }
    };
  }

  private startLoop() {
    const tick = () => {
      if (this.disposed) return;

      const now = performance.now();
      const rawDt = Math.min((now - this.lastTickMs) / 1000, 0.05);
      this.lastTickMs = now;
      const dt = rawDt * this.playbackSpeed;

      // Measure real FPS smoothly every ~500ms (zero resolution scaling)
      this.fpsFrameCount++;
      const fpsElapsed = now - this.fpsWindowStart;
      if (fpsElapsed >= 500) {
        const measuredFps = Math.round((this.fpsFrameCount * 1000) / fpsElapsed);
        this.callbacks.onFpsUpdate?.(measuredFps);
        this.fpsFrameCount = 0;
        this.fpsWindowStart = now;
      }

      if (this.isPlaying && this.activeVMD) {
        this.currentTime = (this.currentTime + dt) % Math.max(0.1, this.activeVMD.duration);
      }

      const nowSec = now / 1000;
      const swayK = 145;
      const swayC = 17;
      if (this.holdGesture.holdActive) {
        const driveDecay = Math.exp(-9 * rawDt);
        this.holdGesture.driveX *= driveDecay;
        this.holdGesture.driveY *= driveDecay;
        this.holdGesture.driveZ *= driveDecay;
        this.holdGesture.yawDrive *= driveDecay;
      }

      // Update Camera & Free Look Orbit Dynamics first so jiggle engine reads current frame look velocity
      if (this.useVMDCamera && this.activeVMD && this.activeVMD.hasCamera) {
        evaluateVMDCameraAtTime(this.activeVMD, this.currentTime, this.camera, _camTarget);
      } else {
        this.camera.up.set(0, 1, 0);
        if (this.camTransitionActive) {
          const dampAlpha = 1 - Math.exp(-9 * rawDt);
          this.controls.target.lerp(_camGoalTarget, dampAlpha);
          this.camera.position.lerp(_camGoalPos, dampAlpha);
          if (
            this.camera.position.distanceToSquared(_camGoalPos) < 0.0004 &&
            this.controls.target.distanceToSquared(_camGoalTarget) < 0.0004
          ) {
            this.camera.position.copy(_camGoalPos);
            this.controls.target.copy(_camGoalTarget);
            this.camTransitionActive = false;
          }
        } else if (this.cameraStudio.alwaysCenter || this.cameraStudio.followTarget !== 'off') {
          this.controls.enablePan = !this.cameraStudio.alwaysCenter;
          if (this.computeActiveFollowAnchor(_followDesiredTarget)) {
            if (!this.followTargetInitialized) {
              this.followTargetInitialized = true;
              _followDelta.subVectors(_followDesiredTarget, this.controls.target);
              if (this.cameraStudio.followTarget === 'off') {
                _followDelta.y = 0;
              }
              this.controls.target.add(_followDelta);
              this.camera.position.add(_followDelta);
            } else {
              const followAlpha = 1 - Math.exp(-10 * rawDt);
              _followDelta.subVectors(_followDesiredTarget, this.controls.target).multiplyScalar(followAlpha);
              if (this.cameraStudio.followTarget === 'off') {
                _followDelta.y = 0;
              }
              this.controls.target.add(_followDelta);
              this.camera.position.add(_followDelta);
            }
          }
        }
        this.controls.update();

        // Track horizontal camera orbit velocity around target for free look swipe jiggle
        const camTarget = this.controls.target;
        const camRelX = this.camera.position.x - camTarget.x;
        const camRelZ = this.camera.position.z - camTarget.z;
        const currentCamAzimuth = Math.atan2(camRelX, camRelZ);

        if (!this.camAzimuthInitialized || this.camTransitionActive) {
          this.prevCamAzimuth = currentCamAzimuth;
          this.camAzimuthInitialized = true;
          this.smoothOrbitYawVel = 0;
        }

        let dAzimuth = currentCamAzimuth - this.prevCamAzimuth;
        while (dAzimuth > Math.PI) dAzimuth -= Math.PI * 2;
        while (dAzimuth < -Math.PI) dAzimuth += Math.PI * 2;

        if (Math.abs(dAzimuth) > 0.45) {
          this.prevCamAzimuth = currentCamAzimuth;
          this.smoothOrbitYawVel = 0;
          dAzimuth = 0;
        }

        const rawOrbitYawVel = rawDt > 0.001 ? dAzimuth / rawDt : 0;
        const orbitAlpha = 1 - Math.exp(-22 * rawDt);
        this.smoothOrbitYawVel += (rawOrbitYawVel - this.smoothOrbitYawVel) * orbitAlpha;
        this.prevCamAzimuth = currentCamAzimuth;
      }

      // Swiping left and right in free look triggers inertial jiggle on all soft-body parts
      const isFreeLookSwipe =
        !this.useVMDCamera &&
        this.cameraMode === 'free360' &&
        Math.abs(this.smoothOrbitYawVel) > 0.035;

      if (isFreeLookSwipe) {
        this.swipeDriveActive = true;
        this.camera.getWorldDirection(_camLookDir);
        _camRightVec.crossVectors(_camLookDir, this.camera.up).normalize();

        // Tangential acceleration opposite to orbit direction
        _camSwipeAccel.copy(_camRightVec).multiplyScalar(-this.smoothOrbitYawVel * 8.2);
        const swipeYaw = -this.smoothOrbitYawVel * 5.4;

        for (const slot of this.characters) {
          if (!this.holdGesture.holdActive) {
            slot.jiggleEngine.setExternalHoldDrive(
              true,
              'all',
              _camSwipeAccel.x,
              _camSwipeAccel.y,
              _camSwipeAccel.z,
              swipeYaw
            );
            slot.holdTargetYaw = THREE.MathUtils.clamp(-this.smoothOrbitYawVel * 0.065, -0.22, 0.22);
          }
        }
      } else if (this.swipeDriveActive) {
        this.swipeDriveActive = false;
        for (const slot of this.characters) {
          if (!this.holdGesture.holdActive) {
            slot.jiggleEngine.setExternalHoldDrive(false, 'all', 0, 0, 0, 0);
            slot.holdTargetYaw = 0;
          }
        }
      }

      // Sync camera world matrix inverse once per frame so GPU shaders skip per-fragment viewMatrix math
      this.camera.updateMatrixWorld();
      this.camera.matrixWorldInverse.copy(this.camera.matrixWorld).invert();

      const triAz = THREE.MathUtils.degToRad(this.triLighting.keyAzimuth);
      _triFillVec.set(-Math.sin(triAz + 0.65) * 0.9, 0.28, Math.cos(triAz + 0.65) * 0.7).normalize();

      const hasFootIK = Boolean(this.activeVMD?.hasFootIKMotion);

      for (let cIdx = 0; cIdx < this.characters.length; cIdx++) {
        const slot = this.characters[cIdx];
        slot.uniforms.uTime.value = nowSec;
        slot.uniforms.uLightDirView.value
          .copy(slot.uniforms.uLightDir.value)
          .transformDirection(this.camera.matrixWorldInverse)
          .normalize();
        slot.uniforms.uFillDirView.value
          .copy(_triFillVec)
          .transformDirection(this.camera.matrixWorldInverse)
          .normalize();
        this.resetBonesToRest(slot);
        const gr = slot.gazeRig;
        for (let bi = 0; bi < gr.blinkMorphs.length; bi++) {
          const bm = gr.blinkMorphs[bi];
          bm.influences[bm.index] = 0;
        }

        // Hold-on-model left/right sway + look spring (works even when motion playback is paused)
        if (this.holdGesture.holdActive && slot.id === this.holdGesture.slotId) {
          slot.jiggleEngine.setExternalHoldDrive(
            true,
            this.holdGesture.zone,
            this.holdGesture.driveX,
            this.holdGesture.driveY,
            this.holdGesture.driveZ,
            this.holdGesture.yawDrive
          );
        }
        const axSway = swayK * (slot.holdTargetSway.x - slot.holdSwayPos.x) - swayC * slot.holdSwayVel.x;
        const aySway = swayK * (slot.holdTargetSway.y - slot.holdSwayPos.y) - swayC * slot.holdSwayVel.y;
        const azSway = swayK * (slot.holdTargetSway.z - slot.holdSwayPos.z) - swayC * slot.holdSwayVel.z;
        slot.holdSwayVel.x += axSway * rawDt;
        slot.holdSwayVel.y += aySway * rawDt;
        slot.holdSwayVel.z += azSway * rawDt;
        slot.holdSwayPos.addScaledVector(slot.holdSwayVel, rawDt);

        const ayYaw = swayK * (slot.holdTargetYaw - slot.holdYaw) - swayC * slot.holdYawVel;
        slot.holdYawVel += ayYaw * rawDt;
        slot.holdYaw += slot.holdYawVel * rawDt;

        slot.model.root.position.set(
          slot.posX + slot.holdSwayPos.x,
          slot.model.baseY + slot.holdSwayPos.y,
          slot.posZ + slot.holdSwayPos.z
        );
        slot.model.root.rotation.y = slot.rotationY + slot.holdYaw;
        slot.contactShadow.position.set(
          slot.posX + slot.holdSwayPos.x,
          0.008,
          slot.posZ + slot.holdSwayPos.z
        );
        slot.contactShadow.updateMatrix();
        slot.contactShadow.matrixWorld.copy(slot.contactShadow.matrix);

        if (slot.compiledVMD) {
          evaluateCompiledVMDAtTime(slot.compiledVMD, this.currentTime);
        }

        const cPoses = slot.compiledPoseOverrides;
        for (let pIdx = 0, pLen = cPoses.length; pIdx < pLen; pIdx++) {
          const entry = cPoses[pIdx];
          entry.bone.quaternion.multiply(entry.quat);
          if (entry.posOffset) {
            entry.bone.position.add(entry.posOffset);
          }
        }

        const cMorphs = slot.compiledMorphOverrides;
        for (let mIdx = 0, mLen = cMorphs.length; mIdx < mLen; mIdx++) {
          const entry = cMorphs[mIdx];
          entry.influences[entry.index] = entry.weight;
        }

        // Natural irregular Auto-Blink (layered softly over VMD/manual expressions)
        let blinkVal = 0;
        if (this.autoBlink) {
          gr.blinkTimer -= rawDt;
          if (gr.blinkTimer <= 0) {
            const u = -gr.blinkTimer / gr.blinkDuration;
            if (u >= 1.0) {
              if (gr.doubleBlinkPending) {
                gr.blinkTimer = 0.065;
                gr.doubleBlinkPending = false;
              } else {
                gr.blinkTimer = 2.3 + Math.random() * 2.9;
                gr.doubleBlinkPending = Math.random() < 0.2;
              }
              blinkVal = 0;
            } else if (u < 0.34) {
              const s = u / 0.34;
              blinkVal = s * s * (3 - 2 * s);
            } else if (u < 0.48) {
              blinkVal = 1.0;
            } else {
              const s = (u - 0.48) / 0.52;
              blinkVal = 1.0 - s * s * (3 - 2 * s);
            }
          }
          gr.currentBlink = blinkVal;
          for (let bi = 0; bi < gr.blinkMorphs.length; bi++) {
            const bm = gr.blinkMorphs[bi];
            if (blinkVal > bm.influences[bm.index]) {
              bm.influences[bm.index] = blinkVal;
            }
          }
        } else {
          gr.currentBlink = 0;
        }

        const needsGazeSolve =
          this.eyeTracking ||
          Math.abs(gr.headYaw) > 1e-4 ||
          Math.abs(gr.headPitch) > 1e-4 ||
          Math.abs(gr.eyeYaw) > 1e-4 ||
          Math.abs(gr.eyePitch) > 1e-4;

        if ((slot.ikSolver && hasFootIK) || slot.compiledGrants.length > 0 || needsGazeSolve) {
          slot.model.root.updateMatrixWorld(true);
          if (slot.ikSolver && hasFootIK) {
            const ikEnables = this.activeVMD?.ikEnableFrames;
            const frameNow = (this.currentTime % Math.max(0.1, this.activeVMD?.duration || 1)) * 30;
            const iks = slot.ikSolver.iks;
            for (let k = 0; k < iks.length; k++) {
              const ik = iks[k];
              if (!ik.links || ik.links.length === 0) continue;
              let enabled = true;
              if (ikEnables) {
                const targetName = slot.ikTargetNames[k];
                const track =
                  ikEnables.get(targetName) ||
                  ikEnables.get(targetName.replace(/ＩＫ/g, 'IK')) ||
                  ikEnables.get(targetName.replace(/IK/gi, 'ＩＫ'));
                if (track && track.length > 0) {
                  enabled = track[0].enabled;
                  for (let ti = 0; ti < track.length; ti++) {
                    if (track[ti].frame <= frameNow) enabled = track[ti].enabled;
                    else break;
                  }
                }
              }
              ik.links[0].enabled = enabled;
            }
            slot.ikSolver.update();
          }

          // Camera Look-At Gaze ("Look at Me"): head + neck lead smoothly, eyes lock onto camera
          if (needsGazeSolve) {
            const aimRef = gr.headBone || gr.neckBone;
            let targetHeadYaw = 0;
            let targetHeadPitch = 0;
            let targetEyeYaw = 0;
            let targetEyePitch = 0;
            let vis = 0;

            if (this.eyeTracking && aimRef) {
              aimRef.getWorldPosition(_gazeHeadPos);
              aimRef.getWorldQuaternion(_gazeHeadQuat);
              _gazeToCam.subVectors(this.camera.position, _gazeHeadPos);
              if (_gazeToCam.lengthSq() > 1e-5) {
                _gazeToCam.normalize().applyQuaternion(_gazeHeadQuat.invert());
                vis = THREE.MathUtils.smoothstep(_gazeToCam.z, -0.18, 0.32);
                const rawYaw = Math.atan2(_gazeToCam.x, _gazeToCam.z);
                const rawPitch = -Math.asin(THREE.MathUtils.clamp(_gazeToCam.y, -1, 1));
                targetHeadYaw = THREE.MathUtils.clamp(rawYaw * 0.56 * vis, -0.38, 0.38);
                targetHeadPitch = THREE.MathUtils.clamp(rawPitch * 0.50 * vis, -0.22, 0.22);
              }
            }

            const headAlpha = 1 - Math.exp(-8.5 * rawDt);
            gr.headYaw += (targetHeadYaw - gr.headYaw) * headAlpha;
            gr.headPitch += (targetHeadPitch - gr.headPitch) * headAlpha;

            if (gr.neckBone && (Math.abs(gr.headYaw) > 1e-4 || Math.abs(gr.headPitch) > 1e-4)) {
              _gazeEuler.set(gr.headPitch * 0.30, gr.headYaw * 0.30, 0, 'YXZ');
              _gazeDeltaQ.setFromEuler(_gazeEuler);
              gr.neckBone.quaternion.multiply(_gazeDeltaQ);
            }
            if (gr.headBone && (Math.abs(gr.headYaw) > 1e-4 || Math.abs(gr.headPitch) > 1e-4)) {
              _gazeEuler.set(gr.headPitch * 0.70, gr.headYaw * 0.70, 0, 'YXZ');
              _gazeDeltaQ.setFromEuler(_gazeEuler);
              gr.headBone.quaternion.multiply(_gazeDeltaQ);
            }

            if (this.eyeTracking && aimRef) {
              (gr.neckBone || aimRef).updateMatrixWorld(true);
              aimRef.getWorldPosition(_gazeHeadPos);
              aimRef.getWorldQuaternion(_gazeHeadQuat);
              _gazeToCam.subVectors(this.camera.position, _gazeHeadPos);
              if (_gazeToCam.lengthSq() > 1e-5) {
                _gazeToCam.normalize().applyQuaternion(_gazeHeadQuat.invert());
                const eyeVis = THREE.MathUtils.smoothstep(_gazeToCam.z, -0.15, 0.28);
                const remYaw = Math.atan2(_gazeToCam.x, _gazeToCam.z);
                const remPitch = -Math.asin(THREE.MathUtils.clamp(_gazeToCam.y, -1, 1));
                targetEyeYaw = THREE.MathUtils.clamp(remYaw * eyeVis, -0.19, 0.19);
                targetEyePitch = THREE.MathUtils.clamp(remPitch * eyeVis, -0.13, 0.13);
              }
            }

            const eyeAlpha = 1 - Math.exp(-22 * rawDt);
            gr.eyeYaw += (targetEyeYaw - gr.eyeYaw) * eyeAlpha;
            gr.eyePitch += (targetEyePitch - gr.eyePitch) * eyeAlpha;

            if (
              gr.bothEyesBone &&
              !gr.leftEyeBone &&
              !gr.rightEyeBone &&
              (Math.abs(gr.eyeYaw) > 1e-4 || Math.abs(gr.eyePitch) > 1e-4)
            ) {
              _gazeEuler.set(gr.eyePitch, gr.eyeYaw, 0, 'YXZ');
              _gazeDeltaQ.setFromEuler(_gazeEuler);
              gr.bothEyesBone.quaternion.multiply(_gazeDeltaQ);
            }
          }

          this.applyGrants(slot);

          if (Math.abs(gr.eyeYaw) > 1e-4 || Math.abs(gr.eyePitch) > 1e-4) {
            _gazeEuler.set(gr.eyePitch, gr.eyeYaw, 0, 'YXZ');
            _gazeDeltaQ.setFromEuler(_gazeEuler);
            if (gr.leftEyeBone) gr.leftEyeBone.quaternion.multiply(_gazeDeltaQ);
            if (gr.rightEyeBone) gr.rightEyeBone.quaternion.multiply(_gazeDeltaQ);
          }
        } else {
          // Ensure chestRefBone & hipRefBone world matrices are current for JellyJiggleEngine when IK/Gaze skipped
          slot.model.root.updateMatrixWorld(true);
        }

        const updateFace = slot.model.root.userData.updateProceduralFace as
          | ((b: number, gx: number, gy: number) => void)
          | undefined;
        if (updateFace) {
          updateFace(
            gr.currentBlink,
            this.eyeTracking ? THREE.MathUtils.clamp(gr.eyeYaw / 0.19, -1, 1) : 0,
            this.eyeTracking ? THREE.MathUtils.clamp(-gr.eyePitch / 0.13, -1, 1) : 0
          );
        }

        // Sync post-IK/gaze world matrices once for jiggle, run jiggle, then sync once for GPU skinning
        if ((slot.ikSolver && hasFootIK) || slot.compiledGrants.length > 0 || needsGazeSolve) {
          slot.model.root.updateMatrixWorld(true);
        }
        slot.jiggleEngine.update(rawDt, this.jellyConfig, slot.uniforms, slot.model.modelHeight);
        slot.model.root.updateMatrixWorld(true);

        if (slot.skeletonHelper && slot.skeletonHelper.visible) {
          slot.skeletonHelper.updateMatrixWorld(true);
        }
      }

      if (this.vanillaStageGroup.visible) {
        const active = this.activeCharacter;
        let focusX = 0;
        let focusZ = 0;
        let bounceImpulseX = 0;
        let bounceImpulseZ = 0;

        if (active) {
          if (active.hitBones.hipCenterBone) {
            active.hitBones.hipCenterBone.getWorldPosition(_followBoneA);
            focusX = _followBoneA.x;
            focusZ = _followBoneA.z;
          } else {
            focusX = active.posX + active.holdSwayPos.x;
            focusZ = active.posZ + active.holdSwayPos.z;
          }
          if (!Number.isFinite(focusX)) focusX = 0;
          if (!Number.isFinite(focusZ)) focusZ = 0;

          // Couple character jiggle bounce, hip sway & camera swipe directly into palm tree jiggle spring
          const chestOff = active.uniforms.uChestOffset.value;
          const hipOff = active.uniforms.uHipOffset.value;
          if (this.activeChestYInit) {
            const dy = chestOff.y - this.prevActiveChestY;
            bounceImpulseX += (chestOff.x + hipOff.x) * 32.0 + Math.abs(dy) * 18.0;
            bounceImpulseZ += (chestOff.z + hipOff.z) * 32.0 + dy * 24.0;
          } else {
            this.activeChestYInit = true;
          }
          this.prevActiveChestY = chestOff.y;
          bounceImpulseX += active.holdSwayVel.x * 1.15;
          bounceImpulseZ += active.holdSwayVel.z * 1.15;
        }

        if (isFreeLookSwipe) {
          bounceImpulseX += _camSwipeAccel.x * 0.28;
          bounceImpulseZ += _camSwipeAccel.z * 0.28;
        }
        if (this.holdGesture.holdActive) {
          bounceImpulseX += this.holdGesture.driveX * 0.35;
          bounceImpulseZ += this.holdGesture.driveZ * 0.35;
        }

        // Solve 2nd-order underdamped road-lamp jiggle spring
        const lampK = 92;
        const lampC = 5.4;
        const axLamp = lampK * -this.lampJiggle.x - lampC * this.lampJiggle.vx + bounceImpulseX;
        const azLamp = lampK * -this.lampJiggle.z - lampC * this.lampJiggle.vz + bounceImpulseZ;
        this.lampJiggle.vx += axLamp * rawDt;
        this.lampJiggle.vz += azLamp * rawDt;
        this.lampJiggle.x = THREE.MathUtils.clamp(this.lampJiggle.x + this.lampJiggle.vx * rawDt, -0.35, 0.35);
        this.lampJiggle.z = THREE.MathUtils.clamp(this.lampJiggle.z + this.lampJiggle.vz * rawDt, -0.35, 0.35);

        this.lampSwayUniforms.uLampTime.value = nowSec;
        this.lampSwayUniforms.uLampJiggle.value.set(this.lampJiggle.x, this.lampJiggle.z);
        this.vanillaLampBeamMat.uniforms.uTime.value = nowSec;
        this.floorSpotUniforms.uSpotCenterXZ.value.set(focusX, focusZ);

        (this.vanillaHeartMat.uniforms.uFocusXZ.value as THREE.Vector2).set(focusX, focusZ);
        (this.vanillaSparkleMat.uniforms.uFocusXZ.value as THREE.Vector2).set(focusX, focusZ);
        this.vanillaHeartMat.uniforms.uTime.value = nowSec;
        this.vanillaHeartMat.uniforms.uPixelRatio.value = this.renderer.getPixelRatio();
        this.vanillaSparkleMat.uniforms.uTime.value = nowSec;
        this.vanillaSparkleMat.uniforms.uPixelRatio.value = this.renderer.getPixelRatio();
        this.vanillaNeonRingMat.opacity = 0.68 + 0.14 * Math.sin(nowSec * 2.2);
        this.vanillaLampOutlineMat.opacity = 0.90 + 0.10 * Math.sin(nowSec * 2.2 + 0.8);
        this.vanillaLampBeamMat.uniforms.uIntensity.value = 0.42 + 0.05 * Math.sin(nowSec * 2.0 + 0.4);
        this.vanillaBenchNeonMat.opacity = 0.86 + 0.12 * Math.sin(nowSec * 2.2 + 1.6);
        if (this.vanillaFloorFogMesh.visible) {
          this.vanillaFloorFogMat.uniforms.uTime.value = nowSec;
        }
      }

      audioSyncManager.syncPlayback(this.isPlaying, this.currentTime, this.playbackSpeed);

      if (now - this.lastHudNotifyMs > 85) {
        this.lastHudNotifyMs = now;
        this.callbacks.onTimeUpdate?.(this.currentTime, this.activeVMD?.duration || 8.0);
      }

      const shakePreset = this.cameraStudio.shakePreset;
      const shakeInt = this.cameraStudio.shakeIntensity;
      if (!this.useVMDCamera && shakePreset !== 'off' && shakeInt > 0.005) {
        _shakeSavedCamPos.copy(this.camera.position);
        _shakeSavedTarget.copy(this.controls.target);
        _shakeSavedCamQuat.copy(this.camera.quaternion);

        _camLookDir.subVectors(this.controls.target, this.camera.position).normalize();
        _camRightVec.crossVectors(_camLookDir, this.camera.up).normalize();
        _camUpVec.crossVectors(_camRightVec, _camLookDir).normalize();

        let ox = 0;
        let oy = 0;
        let roll = 0;
        if (shakePreset === 'subtle_breathing') {
          ox = Math.sin(nowSec * 1.35) * 0.006;
          oy = Math.sin(nowSec * 2.1) * 0.009 + Math.cos(nowSec * 0.9) * 0.004;
          roll = Math.sin(nowSec * 1.1) * 0.003;
        } else if (shakePreset === 'concert_sway') {
          ox = Math.sin(nowSec * 2.4) * 0.022 + Math.sin(nowSec * 4.8) * 0.008;
          oy = Math.abs(Math.sin(nowSec * 4.4)) * -0.016 + Math.cos(nowSec * 2.2) * 0.012;
          roll = Math.sin(nowSec * 2.4) * 0.012;
        } else if (shakePreset === 'bass_beat') {
          const beat = (nowSec * 2.066) % 1.0;
          const decay = Math.exp(-beat * 8.5);
          ox = Math.sin(nowSec * 11.5) * 0.015 * decay;
          oy = -Math.sin(beat * Math.PI * 3.0) * 0.032 * decay + Math.sin(nowSec * 3.1) * 0.006;
          roll = Math.sin(nowSec * 6.2) * 0.016 * decay;
        } else {
          // handheld_chase
          ox = Math.sin(nowSec * 3.7) * 0.024 + Math.cos(nowSec * 7.9) * 0.010;
          oy = Math.sin(nowSec * 4.9) * 0.020 + Math.sin(nowSec * 9.3) * 0.008;
          roll = (Math.sin(nowSec * 3.1) + Math.cos(nowSec * 6.4) * 0.4) * 0.016;
        }

        this.camera.position.addScaledVector(_camRightVec, ox * shakeInt);
        this.camera.position.addScaledVector(_camUpVec, oy * shakeInt);
        _shakeRollQuat.setFromAxisAngle(_camLookDir, roll * shakeInt);
        this.camera.quaternion.premultiply(_shakeRollQuat);
        this.camera.updateMatrixWorld(true);

        this.renderer.render(this.scene, this.camera);

        this.camera.position.copy(_shakeSavedCamPos);
        this.controls.target.copy(_shakeSavedTarget);
        this.camera.quaternion.copy(_shakeSavedCamQuat);
        this.camera.updateMatrixWorld(true);
      } else {
        this.renderer.render(this.scene, this.camera);
      }

      if (this.isSoftwareGl) {
        this.afterDraw(tick);
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };

    this.frameId = requestAnimationFrame(tick);
  }

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private onWindowResize = () => {
    if (!this.container || this.disposed || this.isExportRecording) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(this.computeTargetPixelRatio());
    this.renderer.setSize(w, h);
  };

  dispose() {
    this.disposed = true;
    this.activeScanCancel?.();
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    window.removeEventListener('resize', this.onWindowResize);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.onContextLost);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.onContextRestored);
    this.renderer.domElement.removeEventListener('pointerdown', this.onPointerDown);
    this.renderer.domElement.removeEventListener('pointerup', this.onPointerUp);
    this.controls.removeEventListener('start', this.onCameraControlStart);
    this.controls.dispose();
    const allSlots = [...this.characters];
    this.characters = [];
    allSlots.forEach((slot) => this.disposeSlot(slot));
    if (this.clipMarkerMeshes.length > 0) {
      this.clipMarkerMeshes[0].geometry.dispose();
      (this.clipMarkerMeshes[0].material as THREE.Material).dispose();
    }
    this.vanillaStageGroup.clear();
    this.vanillaFloorMat.dispose();
    this.vanillaBorderMat.dispose();
    this.vanillaNeonRingMat.dispose();
    this.vanillaHaloMat.dispose();
    this.vanillaHeartGeo.dispose();
    this.vanillaHeartMat.dispose();
    this.vanillaSparkleGeo.dispose();
    this.vanillaSparkleMat.dispose();
    this.vanillaLampPostGeo.dispose();
    this.vanillaLampOutlineGeo.dispose();
    this.vanillaLampBulbGeo.dispose();
    this.vanillaLampBeamGeo.dispose();
    this.vanillaLampPostMat.dispose();
    this.vanillaLampOutlineMat.dispose();
    this.vanillaLampBulbMat.dispose();
    this.vanillaLampBeamMat.dispose();
    this.vanillaBenchFrameGeo.dispose();
    this.vanillaBenchCushionGeo.dispose();
    this.vanillaBenchNeonGeo.dispose();
    this.vanillaBenchFrameMat.dispose();
    this.vanillaBenchCushionMat.dispose();
    this.vanillaBenchNeonMat.dispose();
    this.vanillaFloorFogGeo.dispose();
    this.vanillaFloorFogMat.dispose();
    this.vanillaHeartTex.dispose();
    this.vanillaSakuraTex.dispose();
    this.vanillaButterflyTex.dispose();
    this.vanillaCrystalTex.dispose();
    this.vanillaSparkleTex.dispose();
    this.vanillaHaloTex.dispose();
    this.contactShadowTex.dispose();
    audioSyncManager.stopProceduralGroove();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }

  private createKeyedNeonTexture(
    url: string,
    targetSize: number,
    blackThreshold: number,
    maxAnisotropy: number,
    cropInset = 0.04,
    seedKind: 'heart' | 'ring' | 'sparkle' = 'ring'
  ): THREE.CanvasTexture {
    // Immediate procedural neon seed so particles render visibly on frame 0 while JPG decodes
    const seed = document.createElement('canvas');
    seed.width = 128;
    seed.height = 128;
    const sctx = seed.getContext('2d');
    if (sctx) {
      sctx.clearRect(0, 0, 128, 128);
      if (seedKind === 'heart') {
        sctx.save();
        sctx.translate(64, 68);
        sctx.beginPath();
        sctx.moveTo(0, 32);
        sctx.bezierCurveTo(-48, 4, -50, -34, -22, -40);
        sctx.bezierCurveTo(-6, -43, 0, -24, 0, -20);
        sctx.bezierCurveTo(0, -24, 6, -43, 22, -40);
        sctx.bezierCurveTo(50, -34, 48, 4, 0, 32);
        sctx.closePath();
        sctx.strokeStyle = 'rgba(255, 24, 102, 0.55)';
        sctx.lineWidth = 14;
        sctx.lineJoin = 'round';
        sctx.stroke();
        sctx.strokeStyle = 'rgba(255, 196, 224, 0.95)';
        sctx.lineWidth = 5;
        sctx.stroke();
        sctx.restore();
      } else if (seedKind === 'sparkle') {
        sctx.fillStyle = '#ffffff';
        sctx.beginPath();
        sctx.moveTo(64, 14);
        sctx.quadraticCurveTo(64, 64, 114, 64);
        sctx.quadraticCurveTo(64, 64, 64, 114);
        sctx.quadraticCurveTo(64, 64, 14, 64);
        sctx.quadraticCurveTo(64, 64, 64, 14);
        sctx.fill();
      } else {
        sctx.strokeStyle = 'rgba(255, 150, 215, 0.85)';
        sctx.lineWidth = 8;
        sctx.beginPath();
        sctx.arc(64, 64, 38, 0, Math.PI * 2);
        sctx.stroke();
      }
    }

    const tex = new THREE.CanvasTexture(seed);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.anisotropy = maxAnisotropy;
    tex.needsUpdate = true;

    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (this.disposed) return;
      const canvas = document.createElement('canvas');
      canvas.width = targetSize;
      canvas.height = targetSize;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const sw = img.naturalWidth || img.width;
      const sh = img.naturalHeight || img.height;
      const padX = sw * cropInset;
      const padY = sh * cropInset;
      ctx.drawImage(
        img,
        padX,
        padY,
        Math.max(1, sw - padX * 2),
        Math.max(1, sh - padY * 2),
        0,
        0,
        targetSize,
        targetSize
      );

      const imgData = ctx.getImageData(0, 0, targetSize, targetSize);
      const d = imgData.data;
      const half = targetSize * 0.5;
      for (let y = 0; y < targetSize; y++) {
        const ny = (y - half) / half;
        for (let x = 0; x < targetSize; x++) {
          const nx = (x - half) / half;
          const idx = (y * targetSize + x) * 4;
          const r = d[idx];
          const g = d[idx + 1];
          const b = d[idx + 2];
          const peak = Math.max(r, g, b);
          let k = Math.max(0, Math.min(1, (peak - blackThreshold) / 34));
          k = Math.pow(k * k * (3 - 2 * k), 0.74);
          // Smooth square-border fade so no quad edges ever show
          const edgeDist = Math.max(Math.abs(nx), Math.abs(ny));
          let edgeFade = 1;
          if (edgeDist > 0.86) {
            const t = Math.max(0, Math.min(1, (1.0 - edgeDist) / 0.14));
            edgeFade = t * t * (3 - 2 * t);
          }
          const alpha = k * edgeFade;
          const rgbBoost = alpha > 0.02 ? 1.12 * edgeFade : 0;
          d[idx] = Math.min(255, Math.round(r * rgbBoost));
          d[idx + 1] = Math.min(255, Math.round(g * rgbBoost));
          d[idx + 2] = Math.min(255, Math.round(b * rgbBoost));
          d[idx + 3] = Math.min(255, Math.round(alpha * 255));
        }
      }
      ctx.putImageData(imgData, 0, 0);
      tex.image = canvas;
      tex.needsUpdate = true;
    };
    img.src = url;
    return tex;
  }

  private createRadialNeonHaloTexture(): THREE.CanvasTexture {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const half = size * 0.5;
      const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
      grad.addColorStop(0.0, 'rgba(255, 255, 255, 0.16)');
      grad.addColorStop(0.32, 'rgba(255, 255, 255, 0.34)');
      grad.addColorStop(0.42, 'rgba(255, 255, 255, 0.08)');
      grad.addColorStop(0.80, 'rgba(255, 255, 255, 0.05)');
      grad.addColorStop(0.89, 'rgba(255, 255, 255, 0.64)');
      grad.addColorStop(0.95, 'rgba(255, 255, 255, 0.22)');
      grad.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }
}
