import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Eye, EyeOff, FolderOpen } from 'lucide-react';
import {
  BodyProportions,
  BonePoseOffset,
  BuiltinMotionPreset,
  CachedAssetEntry,
  CameraPreset,
  CameraStudioConfig,
  CameraViewMode,
  DockTab,
  ImportedAudioTrack,
  JellyPhysicsConfig,
  LoadedMMDModel,
  ModelPartInfo,
  MotionAnalysisReport,
  ParsedVMD,
  SavedModelState,
  SceneCharacterSummary,
  ShaderId,
  ShaderParams,
  StageBackdrop,
  TapJiggleZone,
  TriLightingConfig,
  VideoExportQuality,
} from './types';
import { MMDStageEngine, TRI_LIGHTING_PRESETS } from './mmd/MMDStageEngine';
import {
  createDefaultShaderSettingsMap,
  DEFAULT_BODY_PROPORTIONS,
  DEFAULT_PER_SHADER_PARAMS,
} from './mmd/ShaderLibrary';
import { DEFAULT_JELLY_CONFIG } from './mmd/JellyJiggleEngine';
import { StudioDock } from './components/StudioDock';
import { decodeTexturesFromCache, processImportedFiles } from './mmd/AssetImporter';
import {
  deleteCachedAsset,
  deleteSavedModelChanges,
  getCachedAsset,
  getSavedModelChanges,
  listCachedAssets,
  listSavedModelChanges,
  saveModelChanges,
} from './mmd/AssetCache';
import { createBuiltinDanceVMD, parseVMD } from './mmd/VMDParser';
import { parseVPD } from './mmd/VPDParser';
import { audioSyncManager } from './mmd/AudioSyncManager';
import { downloadFreeWebToAPKBundle, downloadFullSourceZip } from './mmd/ZipExporter';
import { isShirtPartName, isSkirtPartName } from './mmd/AutoTranslator';
import { STAGE_PRESETS } from './components/dock/ShadersTab';

function formatTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

const EMPTY_BONE_OFFSET: BonePoseOffset = { rx: 0, ry: 0, rz: 0 };

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<MMDStageEngine | null>(null);
  const stopRecordingRef = useRef<(() => void) | null>(null);
  const fpsTextRef = useRef<HTMLSpanElement>(null);
  const timeTextRef = useRef<HTMLSpanElement>(null);
  const durationTextRef = useRef<HTMLSpanElement>(null);
  const timeRangeRef = useRef<HTMLInputElement>(null);
  const timelineVisibleRef = useRef(true);

  const [zenMode, setZenMode] = useState(false);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [activeTab, setActiveTab] = useState<DockTab>('editor');
  const [dragActive, setDragActive] = useState(false);
  const [contextLost, setContextLost] = useState(false);


  // Playback & Camera state
  const [isPlaying, setIsPlaying] = useState(true);
  const [playbackSpeed, setPlaybackSpeed] = useState(1.0);
  const [cameraMode, setCameraMode] = useState<CameraViewMode>('free360');
  const [autoOrbit360, setAutoOrbit360] = useState(false);
  const [cameraStudio, setCameraStudio] = useState<CameraStudioConfig>({
    alwaysCenter: true,
    followTarget: 'body',
    shakePreset: 'off',
    shakeIntensity: 1.0,
  });

  // Multi-Model Cast & Motion state
  const [model, setModel] = useState<LoadedMMDModel | null>(null);
  const [cast, setCast] = useState<SceneCharacterSummary[]>([]);
  const [activeCharacterId, setActiveCharacterId] = useState('');
  const [importMode, setImportMode] = useState<'replace' | 'add'>('replace');
  const [modelParts, setModelParts] = useState<ModelPartInfo[]>([]);
  const [activeBuiltinModel, setActiveBuiltinModel] = useState<'aria_idol' | 'luna_cyber' | 'custom'>('aria_idol');
  const [activeVMD, setActiveVMD] = useState<ParsedVMD | null>(null);
  const [importStatus, setImportStatus] = useState('');
  const [cachedAssets, setCachedAssets] = useState<CachedAssetEntry[]>([]);

  // Saved Model Changes state
  const [savedModels, setSavedModels] = useState<SavedModelState[]>([]);
  const [saveStatus, setSaveStatus] = useState('');

  // Audio state
  const [audioTrack, setAudioTrack] = useState<ImportedAudioTrack | null>(null);
  const [audioMuted, setAudioMuted] = useState(false);
  const [audioVolume, setAudioVolume] = useState(0.85);

  // Motion-Aware Physics 2 + Per-Part Toggles
  const [jellyConfig, setJellyConfig] = useState<JellyPhysicsConfig>(() => ({
    ...DEFAULT_JELLY_CONFIG,
    parts: { ...DEFAULT_JELLY_CONFIG.parts },
  }));

  // Motion Studio
  const [showClipMarkers, setShowClipMarkers] = useState(false);
  const [isScanningMotion, setIsScanningMotion] = useState(false);
  const [motionScanProgress, setMotionScanProgress] = useState(0);
  const [motionReport, setMotionReport] = useState<MotionAnalysisReport | null>(null);

  useEffect(() => {
    setMotionReport(null);
  }, [activeCharacterId, activeVMD]);

  // Shaders (each with independent settings) & Stage
  const [shaderId, setShaderId] = useState<ShaderId>('dlss5');
  const [shaderSettings, setShaderSettings] = useState<Record<ShaderId, ShaderParams>>(() =>
    createDefaultShaderSettingsMap()
  );
  const [backdrop, setBackdrop] = useState<StageBackdrop>('vanilla_normal');
  const [stageNeonColor, setStageNeonColor] = useState<string>('#ff2e74');
  const [stageFloorFog, setStageFloorFog] = useState<boolean>(true);
  const [triLighting, setTriLighting] = useState<TriLightingConfig>(() => ({
    ...TRI_LIGHTING_PRESETS.studio_neutral,
  }));

  // Bone & Morph Editor
  const [showSkeleton, setShowSkeleton] = useState(false);
  const [eyeTracking, setEyeTracking] = useState(true);
  const [autoBlink, setAutoBlink] = useState(true);
  const [selectedBone, setSelectedBone] = useState('腰');
  const [boneOffsets, setBoneOffsets] = useState<Record<string, BonePoseOffset>>({});
  const [morphValues, setMorphValues] = useState<Record<string, number>>({});

  // Export & APK
  const [exportQuality, setExportQuality] = useState<VideoExportQuality>('mobile_720p_60');
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [transparentSnapshot, setTransparentSnapshot] = useState(false);
  const [exportStatus, setExportStatus] = useState('');

  const syncTimelineDOM = useCallback((t: number, d: number) => {
    if (timeTextRef.current) timeTextRef.current.textContent = formatTime(t);
    if (durationTextRef.current) durationTextRef.current.textContent = formatTime(d);
    if (timeRangeRef.current) {
      timeRangeRef.current.max = String(Math.max(0.1, d));
      timeRangeRef.current.value = String(Math.min(t, d));
    }
  }, []);

  useEffect(() => {
    timelineVisibleRef.current = !zenMode && !dockCollapsed;
    if (!zenMode && engineRef.current) {
      syncTimelineDOM(engineRef.current.currentTime, engineRef.current.activeVMD?.duration || 8.0);
    }
  }, [zenMode, dockCollapsed, syncTimelineDOM]);

  const refreshCachedLibrary = useCallback(async () => {
    const items = await listCachedAssets();
    setCachedAssets(items);
  }, []);

  const refreshSavedModels = useCallback(async () => {
    const saves = await listSavedModelChanges();
    setSavedModels(saves);
  }, []);

  const syncFromSlot = useCallback((loaded: LoadedMMDModel | null, nextCast: SceneCharacterSummary[], activeId: string) => {
    setModel(loaded);
    setCast(nextCast);
    setActiveCharacterId(activeId);
    setModelParts(loaded ? loaded.parts.map((p) => ({ ...p })) : []);
    if (loaded) {
      setSelectedBone(loaded.boneNames.find((n) => n === '腰' || n.toLowerCase().includes('hip')) || loaded.boneNames[0] || '');
    }
    const slot = engineRef.current?.activeCharacter;
    if (slot) {
      const po: Record<string, BonePoseOffset> = {};
      slot.poseOverrides.forEach((v, k) => {
        po[k] = v;
      });
      setBoneOffsets(po);
      const mo: Record<string, number> = {};
      slot.morphOverrides.forEach((v, k) => {
        mo[k] = v;
      });
      setMorphValues(mo);
    } else {
      setBoneOffsets({});
      setMorphValues({});
    }
  }, []);

  const tryAutoApplySavedForSlot = useCallback(async (charId: string) => {
    const engine = engineRef.current;
    if (!engine) return;
    const slot = engine.characters.find((c) => c.id === charId);
    if (!slot) return;
    const key = engine.getSaveKey(slot);
    const saved = await getSavedModelChanges(key);
    if (!saved) return;
    engine.applySavedModelState(saved, slot.id);
    if (saved.shaderId && saved.shaderId in DEFAULT_PER_SHADER_PARAMS) {
      const safeId = saved.shaderId;
      const mergedParams: ShaderParams = {
        ...DEFAULT_PER_SHADER_PARAMS[safeId],
        ...(saved.shaderParams || {}),
      };
      setShaderId(safeId);
      setShaderSettings((prev) => ({ ...prev, [safeId]: mergedParams }));
      engine.setShader(safeId, mergedParams);
    }
    if (saved.backdrop) {
      const normalized = engine.normalizeBackdrop(saved.backdrop);
      if (normalized !== 'nothing_at_all') {
        setBackdrop(normalized);
        engine.setBackdrop(normalized, saved.stageNeonColor);
      }
    }
    if (saved.stageNeonColor) {
      setStageNeonColor(saved.stageNeonColor);
      engine.setStageNeonColor(saved.stageNeonColor);
    }
    if (saved.jellyConfig) {
      const merged: JellyPhysicsConfig = {
        ...DEFAULT_JELLY_CONFIG,
        ...saved.jellyConfig,
        parts: { ...DEFAULT_JELLY_CONFIG.parts, ...(saved.jellyConfig.parts || {}) },
      };
      setJellyConfig(merged);
      engine.jellyConfig = merged;
    }
    setSaveStatus(`Loaded saved changes for ${saved.modelName}`);
  }, []);

  useEffect(() => {
    if (!canvasMountRef.current) return;

    const engine = new MMDStageEngine(canvasMountRef.current, {
      onTimeUpdate: (t, d) => {
        if (!timelineVisibleRef.current) return;
        syncTimelineDOM(t, d);
      },
      onFpsUpdate: (measured) => {
        if (fpsTextRef.current) {
          fpsTextRef.current.textContent = `${measured} FPS`;
        }
      },
      onModelLoaded: (loaded, nextCast, activeId) => {
        syncFromSlot(loaded, nextCast, activeId);
      },
      onCastChanged: (nextCast, activeId, activeModel) => {
        syncFromSlot(activeModel, nextCast, activeId);
      },

      onContextLost: (lost) => setContextLost(lost),
    });

    engineRef.current = engine;
    engine.setBackdrop('vanilla_normal');
    syncFromSlot(engine.model, engine.getCastSummaries(), engine.activeCharacterId || '');
    setActiveVMD(engine.activeVMD);
    refreshCachedLibrary();
    refreshSavedModels();
    if (engine.activeCharacterId) {
      tryAutoApplySavedForSlot(engine.activeCharacterId);
    }

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, [refreshCachedLibrary, refreshSavedModels, syncFromSlot, syncTimelineDOM, tryAutoApplySavedForSlot]);

  useEffect(() => {
    if (!isRecording) {
      setRecordingSeconds(0);
      return;
    }
    const id = window.setInterval(() => setRecordingSeconds((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, [isRecording]);

  const activeSummary = useMemo(
    () => cast.find((c) => c.id === activeCharacterId) ?? cast[0] ?? null,
    [cast, activeCharacterId]
  );

  const activeBodyProportions: BodyProportions = activeSummary?.proportions ?? DEFAULT_BODY_PROPORTIONS;
  const activeCharacterTransform = useMemo(
    () => ({
      posX: activeSummary?.posX ?? 0,
      posZ: activeSummary?.posZ ?? 0,
      rotationY: activeSummary?.rotationY ?? 0,
    }),
    [activeSummary]
  );

  const handleUploadFiles = useCallback(
    async (files: FileList | File[], forceMode?: 'replace' | 'add') => {
      const engine = engineRef.current;
      if (!engine) return;
      setImportStatus('Parsing MMD assets...');

      try {
        const res = await processImportedFiles(files);
        const loadMode = forceMode ?? importMode;

        if (res.modelFiles.length > 0) {
          for (let idx = 0; idx < res.modelFiles.length; idx++) {
            const mf = res.modelFiles[idx];
            const mode = idx === 0 ? loadMode : 'add';
            const isVRM = /\.vrm$/i.test(mf.name);
            const loaded = isVRM
              ? await engine.loadVRMModelFile(mf.buffer, mf.name, mode, mf.cacheId)
              : engine.loadBinaryModel(mf.buffer, mf.name, mf.textures, mode, mf.cacheId);
            await tryAutoApplySavedForSlot(loaded.id);
          }
          setActiveBuiltinModel('custom');
        }

        if (res.vmdFiles.length > 0) {
          const primaryVMD = parseVMD(res.vmdFiles[0].buffer, res.vmdFiles[0].name);
          primaryVMD.cacheId = res.vmdFiles[0].cacheId;
          for (let i = 1; i < res.vmdFiles.length; i++) {
            const extra = parseVMD(res.vmdFiles[i].buffer, res.vmdFiles[i].name);
            if (extra.hasCamera && !primaryVMD.hasCamera) {
              primaryVMD.cameraFrames = extra.cameraFrames;
              primaryVMD.hasCamera = true;
              primaryVMD.duration = Math.max(primaryVMD.duration, extra.duration);
            } else if (extra.boneFrames.size > 0 && primaryVMD.boneFrames.size === 0) {
              primaryVMD.boneFrames = extra.boneFrames;
              primaryVMD.morphFrames = extra.morphFrames;
              primaryVMD.hasFootIKMotion = extra.hasFootIKMotion;
              primaryVMD.duration = Math.max(primaryVMD.duration, extra.duration);
            }
          }
          engine.setVMDMotion(primaryVMD);
          engine.isPlaying = true;
          setIsPlaying(true);
          setActiveVMD(primaryVMD);
          syncTimelineDOM(0, primaryVMD.duration);
          if (primaryVMD.hasCamera) {
            engine.setCameraMode('vmd');
            setCameraMode('vmd');
          }
        }

        if (res.vpdFiles && res.vpdFiles.length > 0) {
          const vpd = parseVPD(res.vpdFiles[0].buffer, res.vpdFiles[0].name);
          if (res.vmdFiles.length === 0) {
            engine.setVMDMotion(null);
            engine.isPlaying = false;
            setActiveVMD(null);
            setIsPlaying(false);
          }
          engine.applyVPD(vpd);
          syncFromSlot(engine.model, engine.getCastSummaries(), engine.activeCharacterId || '');
        }

        if (res.audioFiles.length > 0) {
          const af = res.audioFiles[0];
          const track = await audioSyncManager.loadAudioFile(af.buffer, af.name, af.mimeType);
          setAudioTrack(track);
          if (audioMuted) {
            audioSyncManager.setMuted(false);
            setAudioMuted(false);
          }
          engine.currentTime = 0;
          engine.isPlaying = true;
          setIsPlaying(true);
        }

        setImportStatus(res.summary);
        await refreshCachedLibrary();
      } catch (err) {
        setImportStatus(err instanceof Error ? err.message : 'Failed to parse MMD file.');
      }
    },
    [audioMuted, importMode, refreshCachedLibrary, syncFromSlot, syncTimelineDOM, tryAutoApplySavedForSlot]
  );

  const activeCharIdRef = useRef(activeCharacterId);
  activeCharIdRef.current = activeCharacterId;
  const shaderSettingsRef = useRef(shaderSettings);
  shaderSettingsRef.current = shaderSettings;
  const backdropRef = useRef(backdrop);
  backdropRef.current = backdrop;
  const shaderIdRef = useRef(shaderId);
  shaderIdRef.current = shaderId;
  const jellyConfigRef = useRef(jellyConfig);
  jellyConfigRef.current = jellyConfig;
  const importModeRef = useRef(importMode);
  importModeRef.current = importMode;
  const exportQualityRef = useRef(exportQuality);
  exportQualityRef.current = exportQuality;
  const transparentSnapshotRef = useRef(transparentSnapshot);
  transparentSnapshotRef.current = transparentSnapshot;
  const isRecordingRef = useRef(isRecording);
  isRecordingRef.current = isRecording;

  const handleLoadCachedAsset = useCallback(
    async (entry: CachedAssetEntry) => {
      const engine = engineRef.current;
      if (!engine) return;
      const payload = await getCachedAsset(entry.id);
      if (!payload) return;

      const mode = importModeRef.current;
      if (payload.kind === 'model') {
        const texMap = await decodeTexturesFromCache(payload.textures || []);
        const isVRM = /\.vrm$/i.test(payload.name);
        const loaded = isVRM
          ? await engine.loadVRMModelFile(payload.buffer, payload.name, mode, entry.id)
          : engine.loadBinaryModel(payload.buffer, payload.name, texMap, mode, entry.id);
        setActiveBuiltinModel('custom');
        await tryAutoApplySavedForSlot(loaded.id);
        setImportStatus(`${mode === 'add' ? 'Added' : 'Loaded'} cached model: ${payload.name}`);
      } else if (payload.kind === 'motion') {
        const vmd = parseVMD(payload.buffer, payload.name);
        vmd.cacheId = entry.id;
        engine.setVMDMotion(vmd);
        engine.isPlaying = true;
        setIsPlaying(true);
        setActiveVMD(vmd);
        syncTimelineDOM(0, vmd.duration);
        setImportStatus(`Loaded cached motion: ${payload.name}`);
      } else if (payload.kind === 'audio') {
        const track = await audioSyncManager.loadAudioFile(payload.buffer, payload.name, payload.mimeType);
        setAudioTrack(track);
        setImportStatus(`Synced cached audio: ${payload.name}`);
      }
    },
    [syncTimelineDOM, tryAutoApplySavedForSlot]
  );

  const handleDeleteCachedAsset = useCallback(
    async (id: string) => {
      await deleteCachedAsset(id);
      await refreshCachedLibrary();
    },
    [refreshCachedLibrary]
  );

  const handleSaveModelChanges = useCallback(async () => {
    const engine = engineRef.current;
    if (!engine) return;
    const state = engine.exportCharacterSaveState(activeCharIdRef.current);
    if (!state) return;
    state.backdrop = backdropRef.current;
    await saveModelChanges(state);
    await refreshSavedModels();
    setSaveStatus(`Saved changes for ${state.modelName}`);
  }, [refreshSavedModels]);

  const handleExportPMX = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    const state = engine.exportCharacterSaveState(activeCharIdRef.current);
    if (!state) return;
    const curShaderId = shaderIdRef.current;
    state.backdrop = backdropRef.current;
    state.shaderId = curShaderId;
    state.shaderParams = shaderSettingsRef.current[curShaderId];
    state.jellyConfig = jellyConfigRef.current;
    const jsonStr = JSON.stringify(state, null, 2);
    const blob = new Blob([jsonStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${state.modelName || 'mmd-model'}-modified-export.pmx.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    setSaveStatus(`Exported modified PMX model package for ${state.modelName}`);
  }, []);

  const handleApplySavedChanges = useCallback(async (key: string) => {
    const engine = engineRef.current;
    if (!engine) return;
    const saved = await getSavedModelChanges(key);
    if (!saved) return;
    engine.applySavedModelState(saved, activeCharIdRef.current);
    if (saved.shaderId && saved.shaderId in DEFAULT_PER_SHADER_PARAMS) {
      const safeId = saved.shaderId;
      const mergedParams: ShaderParams = {
        ...DEFAULT_PER_SHADER_PARAMS[safeId],
        ...(saved.shaderParams || {}),
      };
      setShaderId(safeId);
      setShaderSettings((prev) => ({ ...prev, [safeId]: mergedParams }));
      engine.setShader(safeId, mergedParams);
    }
    if (saved.backdrop) {
      const normalized = engine.normalizeBackdrop(saved.backdrop);
      setBackdrop(normalized);
      engine.setBackdrop(normalized, saved.stageNeonColor);
    }
    if (saved.stageNeonColor) {
      setStageNeonColor(saved.stageNeonColor);
      engine.setStageNeonColor(saved.stageNeonColor);
    }
    if (saved.jellyConfig) {
      const merged: JellyPhysicsConfig = {
        ...DEFAULT_JELLY_CONFIG,
        ...saved.jellyConfig,
        parts: { ...DEFAULT_JELLY_CONFIG.parts, ...(saved.jellyConfig.parts || {}) },
      };
      setJellyConfig(merged);
      engine.jellyConfig = merged;
    }
    setSaveStatus(`Applied saved preset: ${saved.modelName}`);
  }, []);

  const handleDeleteSavedChanges = useCallback(
    async (key: string) => {
      await deleteSavedModelChanges(key);
      await refreshSavedModels();
      setSaveStatus('Removed saved model preset.');
    },
    [refreshSavedModels]
  );

  const handleTogglePlay = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.isPlaying = !engine.isPlaying;
    setIsPlaying(engine.isPlaying);
  }, []);

  const handleSeek = useCallback(
    (t: number) => {
      const engine = engineRef.current;
      if (!engine) return;
      engine.currentTime = t;
      syncTimelineDOM(t, engine.activeVMD?.duration || 8.0);
    },
    [syncTimelineDOM]
  );

  const handleSpeedChange = useCallback((s: number) => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.playbackSpeed = s;
    setPlaybackSpeed(s);
  }, []);

  const handleCameraModeChange = useCallback((mode: CameraViewMode) => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.setCameraMode(mode);
    setCameraMode(mode);
  }, []);

  const handleToggleAutoOrbit360 = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    setAutoOrbit360((prev) => {
      const next = !prev;
      engine.setAutoOrbit360(next);
      if (next && engine.cameraMode === 'vmd') {
        engine.setCameraMode(engine.freeViewMode);
        setCameraMode(engine.freeViewMode);
      }
      return next;
    });
  }, []);

  const handleCameraStudioChange = useCallback((cfg: CameraStudioConfig) => {
    setCameraStudio(cfg);
    engineRef.current?.setCameraStudio(cfg);
  }, []);

  const handleSelectCameraPreset = useCallback((preset: CameraPreset) => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.setCameraPreset(preset);
    setCameraMode(engine.cameraMode);
  }, []);

  const handleResetCamera = useCallback(() => {
    engineRef.current?.resetCameraView();
    setCameraMode(engineRef.current?.cameraMode || 'free360');
  }, []);

  const handleJellyChange = useCallback((cfg: JellyPhysicsConfig) => {
    setJellyConfig(cfg);
    if (engineRef.current) {
      engineRef.current.jellyConfig = cfg;
    }
  }, []);

  const handleSelectShader = useCallback((id: ShaderId) => {
    const nextParams = shaderSettingsRef.current[id] ?? DEFAULT_PER_SHADER_PARAMS[id];
    setShaderId(id);
    engineRef.current?.setShader(id, nextParams);
  }, []);

  const handleShaderChange = useCallback((id: ShaderId, params: ShaderParams) => {
    setShaderId(id);
    setShaderSettings((prev) => ({ ...prev, [id]: params }));
    engineRef.current?.setShader(id, params);
    setTriLighting((prev) => ({
      ...prev,
      keyAzimuth: params.lightAzimuth,
      rimIntensity: params.rimIntensity,
    }));
  }, []);

  const handleResetShader = useCallback((id: ShaderId) => {
    const resetParams = { ...DEFAULT_PER_SHADER_PARAMS[id] };
    setShaderId(id);
    setShaderSettings((prev) => ({ ...prev, [id]: resetParams }));
    engineRef.current?.setShader(id, resetParams);
  }, []);

  const handleBackdropChange = useCallback((b: StageBackdrop) => {
    setBackdrop(b);
    engineRef.current?.setBackdrop(b, stageNeonColor);
  }, [stageNeonColor]);

  const handleStageNeonColorChange = useCallback((c: string) => {
    setStageNeonColor(c);
    engineRef.current?.setStageNeonColor(c);
  }, []);

  const handleToggleStageFloorFog = useCallback(() => {
    setStageFloorFog((prev) => {
      const next = !prev;
      engineRef.current?.setStageFloorFog(next);
      return next;
    });
  }, []);

  const handleTriLightingChange = useCallback((cfg: TriLightingConfig) => {
    setTriLighting(cfg);
    engineRef.current?.setTriLighting(cfg);
    setShaderSettings((prev) => {
      const curId = shaderIdRef.current;
      return {
        ...prev,
        [curId]: {
          ...prev[curId],
          lightAzimuth: cfg.keyAzimuth,
          rimIntensity: cfg.rimIntensity,
        },
      };
    });
  }, []);

  const handleBoneOffsetChange = useCallback((boneName: string, offset: BonePoseOffset) => {
    if (!boneName) return;
    setBoneOffsets((prev) => ({ ...prev, [boneName]: offset }));
    engineRef.current?.setBonePoseOffset(boneName, offset);
  }, []);

  const handleApplyPosePreset = useCallback((preset: 'idle' | 'model_pose' | 'hip_sway' | 't_pose') => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.setVMDMotion(null);
    engine.isPlaying = false;
    setActiveVMD(null);
    setIsPlaying(false);
    engine.applyPosePreset(preset);
    setBoneOffsets({});
  }, []);

  const handleResetPose = useCallback(() => {
    engineRef.current?.clearPoseOverrides();
    setBoneOffsets({});
  }, []);

  const handleImportVPDPose = useCallback(
    async (files: FileList | File[]) => {
      const engine = engineRef.current;
      if (!engine) return;
      try {
        const res = await processImportedFiles(files);
        if (!res.vpdFiles || res.vpdFiles.length === 0) {
          setSaveStatus('Please select a .VPD pose file.');
          return;
        }
        const vpd = parseVPD(res.vpdFiles[0].buffer, res.vpdFiles[0].name);
        engine.setVMDMotion(null);
        engine.isPlaying = false;
        setActiveVMD(null);
        setIsPlaying(false);
        const counts = engine.applyVPD(vpd);
        syncFromSlot(engine.model, engine.getCastSummaries(), engine.activeCharacterId || '');
        setSaveStatus(`Applied VPD pose (${counts.appliedBones} bones, ${counts.appliedMorphs} morphs)`);
      } catch (err) {
        setSaveStatus(err instanceof Error ? err.message : 'Failed to parse .VPD pose.');
      }
    },
    [syncFromSlot]
  );

  const handleExportVPDPose = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    const res = engine.exportVPD();
    if (!res) return;
    const blob = new Blob([res.content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = res.fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    setSaveStatus(`Exported pose snapshot: ${res.fileName}`);
  }, []);

  const handleTogglePart = useCallback((partId: string, visible: boolean) => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.setPartVisibility(partId, visible);
    setModelParts((prev) => prev.map((p) => (p.id === partId ? { ...p, visible } : p)));
  }, []);

  const handleTogglePartKeyword = useCallback((keyword: 'skirt' | 'shirt', visible: boolean) => {
    const engine = engineRef.current;
    if (!engine) return;
    const matcher = keyword === 'skirt' ? isSkirtPartName : isShirtPartName;
    const slotParts = engine.activeCharacter?.model.parts || [];
    for (const p of slotParts) {
      if (matcher(p.rawName, p.name)) {
        engine.setPartVisibility(p.id, visible);
      }
    }
    setModelParts((prev) => prev.map((p) => (matcher(p.rawName, p.name) ? { ...p, visible } : p)));
  }, []);

  const handleRestoreAllParts = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.setAllPartsVisible(true);
    setModelParts((prev) => prev.map((p) => ({ ...p, visible: true })));
  }, []);

  const handleToggleRecording = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;

    if (isRecordingRef.current) {
      stopRecordingRef.current?.();
      stopRecordingRef.current = null;
      setIsRecording(false);
      return;
    }

    const q = exportQualityRef.current;
    const qLabel = q === 'mobile_720p_60' ? '720p 60FPS' : q === 'lite_30' ? '30FPS Safe' : 'Native 60FPS';
    setExportStatus(`Recording ${qLabel} video + synced audio...`);
    setIsRecording(true);
    stopRecordingRef.current = engine.start60FPSRecording(
      q,
      (blob, ext) => {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `mmd-studio-${q}-${Date.now()}.${ext}`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(url), 4000);
        setExportStatus(`Saved ${qLabel} ${ext.toUpperCase()} (${(blob.size / (1024 * 1024)).toFixed(2)} MB)`);
      },
      (msg) => {
        setIsRecording(false);
        setExportStatus(msg);
      }
    );
  }, []);

  const handleCapturePNG = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    const dataUrl = engine.capturePNG(transparentSnapshotRef.current);
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `mmd-studio-render-${Date.now()}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setExportStatus('Saved PNG snapshot to device.');
  }, []);

  const handleDownloadAPKBundle = useCallback(async () => {
    setExportStatus('Compiling offline FreeWebToAPK HTML5 bundle...');
    try {
      const { fileCount } = await downloadFreeWebToAPKBundle();
      setExportStatus(`FreeWebToAPK .ZIP ready (${fileCount} compiled files) — upload directly to FreeWebToAPK.`);
    } catch (err) {
      setExportStatus(err instanceof Error ? err.message : 'Failed to package FreeWebToAPK bundle.');
    }
  }, []);

  const handleDownloadSourceZip = useCallback(async () => {
    setExportStatus('Packaging WebFreeAPK-ready .zip + source/ folder...');
    try {
      const { fileCount } = await downloadFullSourceZip();
      setExportStatus(`Source .ZIP ready (${fileCount} files, compiled index.html at root + source/).`);
    } catch {
      setExportStatus('Failed to package source zip.');
    }
  }, []);

  const handleTabChange = useCallback((tab: DockTab) => {
    setActiveTab(tab);
    setDockCollapsed(false);
  }, []);

  const handleToggleCollapse = useCallback(() => setDockCollapsed((c) => !c), []);

  const handleToggleMute = useCallback(() => {
    setAudioMuted((prev) => {
      const next = !prev;
      audioSyncManager.setMuted(next);
      return next;
    });
  }, []);

  const handleVolumeChange = useCallback((v: number) => {
    setAudioVolume(v);
    audioSyncManager.setVolume(v);
  }, []);

  const handleSelectCharacter = useCallback((id: string) => {
    engineRef.current?.selectCharacter(id);
  }, []);

  const handleRemoveCharacter = useCallback((id: string) => {
    engineRef.current?.removeCharacter(id);
  }, []);

  const handleAddBuiltinModel = useCallback(
    async (v: 'aria_idol' | 'luna_cyber') => {
      const loaded = engineRef.current?.loadBuiltinModel(v, 'add');
      if (loaded) await tryAutoApplySavedForSlot(loaded.id);
    },
    [tryAutoApplySavedForSlot]
  );

  const handleUploadExtraModelFiles = useCallback(
    (files: FileList | File[]) => handleUploadFiles(files, 'add'),
    [handleUploadFiles]
  );

  const handleBodyProportionsChange = useCallback((p: BodyProportions) => {
    if (activeCharIdRef.current) {
      engineRef.current?.setBodyProportions(activeCharIdRef.current, p);
    }
  }, []);

  const handleCharacterTransformChange = useCallback((posX: number, posZ: number, rotationY: number) => {
    if (activeCharIdRef.current) {
      engineRef.current?.setCharacterTransform(activeCharIdRef.current, posX, posZ, rotationY);
    }
  }, []);

  const handleSelectBuiltinModel = useCallback(
    async (v: 'aria_idol' | 'luna_cyber') => {
      const loaded = engineRef.current?.loadBuiltinModel(v, importModeRef.current);
      setActiveBuiltinModel(v);
      if (loaded) await tryAutoApplySavedForSlot(loaded.id);
    },
    [tryAutoApplySavedForSlot]
  );

  const handleSelectBuiltinVMD = useCallback(
    (preset: BuiltinMotionPreset) => {
      const vmd = createBuiltinDanceVMD(preset);
      engineRef.current?.setVMDMotion(vmd);
      if (engineRef.current) engineRef.current.isPlaying = true;
      setActiveVMD(vmd);
      syncTimelineDOM(0, vmd.duration);
      setIsPlaying(true);
    },
    [syncTimelineDOM]
  );

  const handleClearVMD = useCallback(() => {
    engineRef.current?.setVMDMotion(null);
    setActiveVMD(null);
  }, []);

  const handleUploadDefault = useCallback((files: FileList | File[]) => handleUploadFiles(files), [handleUploadFiles]);

  const handleTriggerImpulse = useCallback((target: TapJiggleZone) => {
    engineRef.current?.injectImpulseAll(target, 1.35);
  }, []);

  const handleToggleSkeleton = useCallback(() => {
    setShowSkeleton((prev) => {
      const next = !prev;
      engineRef.current?.setShowSkeleton(next);
      return next;
    });
  }, []);

  const handleToggleEyeTracking = useCallback(() => {
    setEyeTracking((prev) => {
      const next = !prev;
      engineRef.current?.setEyeTracking(next);
      return next;
    });
  }, []);

  const handleToggleAutoBlink = useCallback(() => {
    setAutoBlink((prev) => {
      const next = !prev;
      engineRef.current?.setAutoBlink(next);
      return next;
    });
  }, []);

  const handleToggleClipMarkers = useCallback(() => {
    setShowClipMarkers((prev) => {
      const next = !prev;
      engineRef.current?.setShowClipMarkers(next);
      return next;
    });
  }, []);

  const handleScanMotion = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    setIsScanningMotion(true);
    setMotionScanProgress(0);
    engine.scanActiveMotionAsync(
      (pct) => setMotionScanProgress(pct),
      (report) => {
        setMotionReport(report);
        setIsScanningMotion(false);
      }
    );
  }, []);

  const handleInspectFrame = useCallback(() => {
    const report = engineRef.current?.inspectCurrentFrame();
    if (report) setMotionReport(report);
  }, []);

  const handleJumpToFrame = useCallback(
    (frame: number) => {
      engineRef.current?.jumpToMotionFrame(frame);
      setIsPlaying(false);
      if (engineRef.current) {
        syncTimelineDOM(engineRef.current.currentTime, engineRef.current.activeVMD?.duration || 8.0);
      }
    },
    [syncTimelineDOM]
  );

  const handleMorphChange = useCallback((name: string, val: number) => {
    setMorphValues((prev) => ({ ...prev, [name]: val }));
    engineRef.current?.setMorphWeight(name, val);
  }, []);

  const handleToggleTransparentSnapshot = useCallback(() => setTransparentSnapshot((t) => !t), []);

  const activeSaveKey = activeSummary?.saveKey || '';
  const hasSavedForActive = Boolean(activeSaveKey && savedModels.some((s) => s.key === activeSaveKey));

  return (
    <div
      className="relative w-full h-[100dvh] bg-[#0b0d12] overflow-hidden"
      onDragOver={(e) => {
        e.preventDefault();
        setDragActive(true);
      }}
      onDragLeave={() => setDragActive(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragActive(false);
        if (e.dataTransfer.files?.length) {
          setActiveTab('import');
          setDockCollapsed(false);
          handleUploadFiles(e.dataTransfer.files);
        }
      }}
    >
      {/* Isolated 3D WebGL Canvas Mount */}
      <div ref={canvasMountRef} className="absolute inset-0 w-full h-full" />

      {/* Drag & Drop Overlay */}
      {dragActive && (
        <div className="fixed inset-0 z-40 bg-[#05070c]/15 border-2 border-dashed border-cyan-400 flex flex-col items-center justify-center pointer-events-none neon-ui">
          <FolderOpen className="w-12 h-12 neon-cyan mb-3" />
          <div className="font-display text-xl font-semibold neon-cyan">
            Drop PMX / PMD / VRM, VMD Motion, VPD Pose, Audio, or ZIP
          </div>
          <div className="text-sm neon-ui opacity-85 mt-1">Instant offline loading with motion-aware jiggle physics</div>
        </div>
      )}

      {/* WebGL Context Lost Banner */}
      {contextLost && (
        <div className="fixed inset-0 z-50 bg-[#05070c]/85 flex flex-col items-center justify-center p-6 text-center neon-ui">
          <div className="font-display text-lg font-semibold neon-pink">WebGL Context Paused</div>
          <p className="text-sm neon-ui opacity-80 mt-1">Restoring 3D viewport cleanly without reloading...</p>
        </div>
      )}

      {/* Compact Top Bar with 15% Opacity Dark & Neon Fonts */}
      <header className="fixed top-0 left-0 right-0 z-20 h-12 px-2.5 sm:px-5 flex items-center justify-between gap-2 sm:gap-4 bg-[#05070c]/15 border-b border-cyan-400/20 pointer-events-auto neon-ui overflow-hidden">
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          <span className="font-display text-sm sm:text-base font-semibold tracking-tight neon-cyan whitespace-nowrap shrink-0">
            MMD Studio
          </span>
          <span ref={fpsTextRef} className="font-mono-tabular text-[11px] neon-pink whitespace-nowrap shrink-0">
            60 FPS
          </span>
        </div>

        <div className="hidden sm:flex items-center gap-2 text-xs neon-ui truncate">
          <span className="font-medium neon-cyan truncate">{model?.name || 'Loading...'}</span>
          {cast.length > 1 && (
            <>
              <span aria-hidden="true" className="opacity-60">·</span>
              <span className="font-mono-tabular neon-pink whitespace-nowrap">{cast.length} models</span>
            </>
          )}
          <span aria-hidden="true" className="opacity-60">·</span>
          <span className="font-mono-tabular whitespace-nowrap opacity-85">{model?.bones.length || 0} bones</span>
          <span aria-hidden="true" className="opacity-60">·</span>
          <span className="font-mono-tabular whitespace-nowrap opacity-85">{model?.vertexCount.toLocaleString() || 0} verts</span>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 shrink">
          {!zenMode && (
            <div className="flex items-center gap-1 bg-[#05070c]/30 border border-cyan-400/30 rounded-lg px-1.5 sm:px-2 py-0.5 min-h-[34px] min-w-0">
              <span className="text-[11px] text-cyan-300/80 font-medium hidden md:inline">Stage:</span>
              <select
                value={backdrop}
                onChange={(e) => handleBackdropChange(e.target.value as StageBackdrop)}
                className="bg-transparent text-[11px] sm:text-xs font-semibold text-cyan-200 outline-none cursor-pointer max-w-[116px] sm:max-w-[165px] truncate"
                title="Quick 3D Stage Changer"
              >
                {STAGE_PRESETS.map((stage) => (
                  <option key={stage.id} value={stage.id} className="bg-[#0b0d14] text-white">
                    {stage.icon} {stage.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {!zenMode && (
            <button
              onClick={() => {
                setActiveTab('import');
                setDockCollapsed(false);
              }}
              className="min-h-[34px] px-2.5 sm:px-3 rounded-lg bg-[#05070c]/15 hover:bg-cyan-500/15 border border-cyan-400/30 text-xs font-medium neon-ui whitespace-nowrap shrink-0"
            >
              Import
            </button>
          )}
          <button
            onClick={() => setZenMode((z) => !z)}
            className="min-h-[34px] px-2.5 sm:px-3 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/40 text-xs font-medium neon-cyan flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            {zenMode ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
            <span>{zenMode ? 'Show UI' : 'Zen'}</span>
          </button>
        </div>
      </header>



      {/* Collapsible Bottom Studio Dock */}
      {!zenMode && (
        <StudioDock
          activeTab={activeTab}
          onTabChange={handleTabChange}
          collapsed={dockCollapsed}
          onToggleCollapse={handleToggleCollapse}
          isPlaying={isPlaying}
          onTogglePlay={handleTogglePlay}
          timeTextRef={timeTextRef}
          durationTextRef={durationTextRef}
          timeRangeRef={timeRangeRef}
          initialTime={engineRef.current?.currentTime ?? 0}
          initialDuration={activeVMD?.duration ?? 8}
          onSeek={handleSeek}
          playbackSpeed={playbackSpeed}
          onSpeedChange={handleSpeedChange}
          cameraMode={cameraMode}
          hasVMDCamera={Boolean(activeVMD?.hasCamera)}
          onCameraModeChange={handleCameraModeChange}
          autoOrbit360={autoOrbit360}
          onToggleAutoOrbit360={handleToggleAutoOrbit360}
          cameraStudio={cameraStudio}
          onCameraStudioChange={handleCameraStudioChange}
          onSelectCameraPreset={handleSelectCameraPreset}
          onResetCamera={handleResetCamera}
          audioTrack={audioTrack}
          audioMuted={audioMuted}
          onToggleMute={handleToggleMute}
          audioVolume={audioVolume}
          onVolumeChange={handleVolumeChange}
          model={model}
          cast={cast}
          activeCharacterId={activeCharacterId}
          onSelectCharacter={handleSelectCharacter}
          onRemoveCharacter={handleRemoveCharacter}
          importMode={importMode}
          onImportModeChange={setImportMode}
          onAddBuiltinModel={handleAddBuiltinModel}
          onUploadExtraModelFiles={handleUploadExtraModelFiles}
          bodyProportions={activeBodyProportions}
          onBodyProportionsChange={handleBodyProportionsChange}
          characterTransform={activeCharacterTransform}
          onCharacterTransformChange={handleCharacterTransformChange}
          parts={modelParts}
          onTogglePart={handleTogglePart}
          onTogglePartKeyword={handleTogglePartKeyword}
          onRestoreAllParts={handleRestoreAllParts}
          activeBuiltinModel={activeBuiltinModel}
          onSelectBuiltinModel={handleSelectBuiltinModel}
          activeVMD={activeVMD}
          onSelectBuiltinVMD={handleSelectBuiltinVMD}
          onClearVMD={handleClearVMD}
          onUploadFiles={handleUploadDefault}
          importStatus={importStatus}
          cachedAssets={cachedAssets}
          onLoadCachedAsset={handleLoadCachedAsset}
          onDeleteCachedAsset={handleDeleteCachedAsset}
          savedModels={savedModels}
          hasSavedForActive={hasSavedForActive}
          activeSaveKey={activeSaveKey}
          saveStatus={saveStatus}
          onSaveModelChanges={handleSaveModelChanges}
          onApplySavedChanges={handleApplySavedChanges}
          onDeleteSavedChanges={handleDeleteSavedChanges}
          onExportPMX={handleExportPMX}
          showClipMarkers={showClipMarkers}
          isScanningMotion={isScanningMotion}
          motionScanProgress={motionScanProgress}
          motionReport={motionReport}
          onToggleClipMarkers={handleToggleClipMarkers}
          onScanMotion={handleScanMotion}
          onInspectFrame={handleInspectFrame}
          onJumpToFrame={handleJumpToFrame}
          jellyConfig={jellyConfig}
          onJellyChange={handleJellyChange}
          onTriggerImpulse={handleTriggerImpulse}
          shaderId={shaderId}
          shaderParams={shaderSettings[shaderId]}
          onSelectShader={handleSelectShader}
          onShaderChange={handleShaderChange}
          onResetShader={handleResetShader}
          backdrop={backdrop}
          onBackdropChange={handleBackdropChange}
          stageNeonColor={stageNeonColor}
          onStageNeonColorChange={handleStageNeonColorChange}
          stageFloorFog={stageFloorFog}
          onToggleStageFloorFog={handleToggleStageFloorFog}
          triLighting={triLighting}
          onTriLightingChange={handleTriLightingChange}
          showSkeleton={showSkeleton}
          onToggleSkeleton={handleToggleSkeleton}
          eyeTracking={eyeTracking}
          onToggleEyeTracking={handleToggleEyeTracking}
          autoBlink={autoBlink}
          onToggleAutoBlink={handleToggleAutoBlink}
          selectedBone={selectedBone}
          onSelectBone={setSelectedBone}
          boneOffset={boneOffsets[selectedBone] || EMPTY_BONE_OFFSET}
          onBoneOffsetChange={handleBoneOffsetChange}
          onApplyPosePreset={handleApplyPosePreset}
          onResetPose={handleResetPose}
          onImportVPDPose={handleImportVPDPose}
          onExportVPDPose={handleExportVPDPose}
          morphValues={morphValues}
          onMorphChange={handleMorphChange}
          exportQuality={exportQuality}
          onExportQualityChange={setExportQuality}
          isRecording={isRecording}
          recordingSeconds={recordingSeconds}
          onToggleRecording={handleToggleRecording}
          transparentSnapshot={transparentSnapshot}
          onToggleTransparentSnapshot={handleToggleTransparentSnapshot}
          onCapturePNG={handleCapturePNG}
          onDownloadAPKBundle={handleDownloadAPKBundle}
          onDownloadSourceZip={handleDownloadSourceZip}
          exportStatus={exportStatus}
        />
      )}
    </div>
  );
}
