import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Eye, EyeOff, FolderOpen } from 'lucide-react';
import {
  BodyProportions,
  BonePoseOffset,
  BuiltinMotionPreset,
  CachedAssetEntry,
  CameraPreset,
  CameraViewMode,
  DockTab,
  ImportedAudioTrack,
  JellyPhysicsConfig,
  LoadedMMDModel,
  ModelPartInfo,
  ParsedVMD,
  SavedModelState,
  SceneCharacterSummary,
  ShaderId,
  ShaderParams,
  StageBackdrop,
  TapJiggleZone,
  VideoExportQuality,
} from './types';
import { MMDStageEngine } from './mmd/MMDStageEngine';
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
import { audioSyncManager } from './mmd/AudioSyncManager';
import { downloadFreeWebToAPKBundle, downloadFullSourceZip } from './mmd/ZipExporter';
import { isShirtPartName, isSkirtPartName } from './mmd/AutoTranslator';

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<MMDStageEngine | null>(null);
  const stopRecordingRef = useRef<(() => void) | null>(null);
  const fpsTextRef = useRef<HTMLSpanElement>(null);
  const timelineVisibleRef = useRef(true);

  const [zenMode, setZenMode] = useState(false);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [activeTab, setActiveTab] = useState<DockTab>('editor');
  const [dragActive, setDragActive] = useState(false);
  const [contextLost, setContextLost] = useState(false);


  // Playback & Camera state
  const [isPlaying, setIsPlaying] = useState(true);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(8);
  const [playbackSpeed, setPlaybackSpeed] = useState(1.0);
  const [cameraMode, setCameraMode] = useState<CameraViewMode>('free360');
  const [autoOrbit360, setAutoOrbit360] = useState(false);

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

  // Shaders (each with independent settings) & Stage
  const [shaderId, setShaderId] = useState<ShaderId>('dlss5');
  const [shaderSettings, setShaderSettings] = useState<Record<ShaderId, ShaderParams>>(() =>
    createDefaultShaderSettingsMap()
  );
  const [backdrop, setBackdrop] = useState<StageBackdrop>('obsidian');

  // Bone & Morph Editor
  const [showSkeleton, setShowSkeleton] = useState(false);
  const [selectedBone, setSelectedBone] = useState('腰');
  const [boneOffsets, setBoneOffsets] = useState<Record<string, BonePoseOffset>>({});
  const [morphValues, setMorphValues] = useState<Record<string, number>>({});

  // Export & APK
  const [exportQuality, setExportQuality] = useState<VideoExportQuality>('mobile_720p_60');
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [transparentSnapshot, setTransparentSnapshot] = useState(false);
  const [exportStatus, setExportStatus] = useState('');

  useEffect(() => {
    timelineVisibleRef.current = !zenMode && !dockCollapsed;
  }, [zenMode, dockCollapsed]);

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
      setBackdrop(saved.backdrop);
      engine.setBackdrop(saved.backdrop);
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
        setCurrentTime(t);
        setDuration(d);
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
  }, [refreshCachedLibrary, refreshSavedModels, syncFromSlot, tryAutoApplySavedForSlot]);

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
            const loaded = engine.loadBinaryModel(mf.buffer, mf.name, mf.textures, mode, mf.cacheId);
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
          setDuration(primaryVMD.duration);
          if (primaryVMD.hasCamera) {
            engine.setCameraMode('vmd');
            setCameraMode('vmd');
          }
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
    [audioMuted, importMode, refreshCachedLibrary, tryAutoApplySavedForSlot]
  );

  const handleLoadCachedAsset = async (entry: CachedAssetEntry) => {
    const engine = engineRef.current;
    if (!engine) return;
    const payload = await getCachedAsset(entry.id);
    if (!payload) return;

    if (payload.kind === 'model') {
      const texMap = await decodeTexturesFromCache(payload.textures || []);
      const loaded = engine.loadBinaryModel(payload.buffer, payload.name, texMap, importMode, entry.id);
      setActiveBuiltinModel('custom');
      await tryAutoApplySavedForSlot(loaded.id);
      setImportStatus(`${importMode === 'add' ? 'Added' : 'Loaded'} cached model: ${payload.name}`);
    } else if (payload.kind === 'motion') {
      const vmd = parseVMD(payload.buffer, payload.name);
      vmd.cacheId = entry.id;
      engine.setVMDMotion(vmd);
      engine.isPlaying = true;
      setIsPlaying(true);
      setActiveVMD(vmd);
      setDuration(vmd.duration);
      setImportStatus(`Loaded cached motion: ${payload.name}`);
    } else if (payload.kind === 'audio') {
      const track = await audioSyncManager.loadAudioFile(payload.buffer, payload.name, payload.mimeType);
      setAudioTrack(track);
      setImportStatus(`Synced cached audio: ${payload.name}`);
    }
  };

  const handleDeleteCachedAsset = async (id: string) => {
    await deleteCachedAsset(id);
    await refreshCachedLibrary();
  };

  const handleSaveModelChanges = async () => {
    const engine = engineRef.current;
    if (!engine) return;
    const state = engine.exportCharacterSaveState(activeCharacterId);
    if (!state) return;
    state.backdrop = backdrop;
    await saveModelChanges(state);
    await refreshSavedModels();
    setSaveStatus(`Saved changes for ${state.modelName}`);
  };

  const handleExportPMX = () => {
    const engine = engineRef.current;
    if (!engine) return;
    const state = engine.exportCharacterSaveState(activeCharacterId);
    if (!state) return;
    state.backdrop = backdrop;
    state.shaderId = shaderId;
    state.shaderParams = shaderSettings[shaderId];
    state.jellyConfig = jellyConfig;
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
  };

  const handleApplySavedChanges = async (key: string) => {
    const engine = engineRef.current;
    if (!engine) return;
    const saved = await getSavedModelChanges(key);
    if (!saved) return;
    engine.applySavedModelState(saved, activeCharacterId);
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
      setBackdrop(saved.backdrop);
      engine.setBackdrop(saved.backdrop);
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
  };

  const handleDeleteSavedChanges = async (key: string) => {
    await deleteSavedModelChanges(key);
    await refreshSavedModels();
    setSaveStatus('Removed saved model preset.');
  };

  const handleTogglePlay = () => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.isPlaying = !engine.isPlaying;
    setIsPlaying(engine.isPlaying);
  };

  const handleSeek = (t: number) => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.currentTime = t;
    setCurrentTime(t);
  };

  const handleSpeedChange = (s: number) => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.playbackSpeed = s;
    setPlaybackSpeed(s);
  };

  const handleCameraModeChange = (mode: CameraViewMode) => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.setCameraMode(mode);
    setCameraMode(mode);
  };

  const handleToggleAutoOrbit360 = () => {
    const engine = engineRef.current;
    if (!engine) return;
    const next = !autoOrbit360;
    engine.setAutoOrbit360(next);
    setAutoOrbit360(next);
    if (next && cameraMode === 'vmd') {
      engine.setCameraMode(engine.freeViewMode);
      setCameraMode(engine.freeViewMode);
    }
  };

  const handleSelectCameraPreset = (preset: CameraPreset) => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.setCameraPreset(preset);
    setCameraMode(engine.cameraMode);
  };

  const handleJellyChange = (cfg: JellyPhysicsConfig) => {
    setJellyConfig(cfg);
    if (engineRef.current) {
      engineRef.current.jellyConfig = cfg;
    }
  };

  const handleSelectShader = (id: ShaderId) => {
    const nextParams = shaderSettings[id] ?? DEFAULT_PER_SHADER_PARAMS[id];
    setShaderId(id);
    engineRef.current?.setShader(id, nextParams);
  };

  const handleShaderChange = (id: ShaderId, params: ShaderParams) => {
    setShaderId(id);
    setShaderSettings((prev) => ({ ...prev, [id]: params }));
    engineRef.current?.setShader(id, params);
  };

  const handleResetShader = (id: ShaderId) => {
    const resetParams = { ...DEFAULT_PER_SHADER_PARAMS[id] };
    setShaderId(id);
    setShaderSettings((prev) => ({ ...prev, [id]: resetParams }));
    engineRef.current?.setShader(id, resetParams);
  };

  const handleBackdropChange = (b: StageBackdrop) => {
    setBackdrop(b);
    engineRef.current?.setBackdrop(b);
  };

  const handleBoneOffsetChange = (boneName: string, offset: BonePoseOffset) => {
    if (!boneName) return;
    setBoneOffsets((prev) => ({ ...prev, [boneName]: offset }));
    engineRef.current?.setBonePoseOffset(boneName, offset);
  };

  const handleApplyPosePreset = (preset: 'idle' | 'model_pose' | 'hip_sway' | 't_pose') => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.setVMDMotion(null);
    engine.isPlaying = false;
    setActiveVMD(null);
    setIsPlaying(false);
    engine.applyPosePreset(preset);
    setBoneOffsets({});
  };

  const handleResetPose = () => {
    engineRef.current?.clearPoseOverrides();
    setBoneOffsets({});
  };

  const handleTogglePart = (partId: string, visible: boolean) => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.setPartVisibility(partId, visible);
    setModelParts((prev) => prev.map((p) => (p.id === partId ? { ...p, visible } : p)));
  };

  const handleTogglePartKeyword = (keyword: 'skirt' | 'shirt', visible: boolean) => {
    const engine = engineRef.current;
    if (!engine) return;
    const matcher = keyword === 'skirt' ? isSkirtPartName : isShirtPartName;
    const slotParts = engine.activeCharacter?.model.parts || [];
    for (const p of slotParts) {
      if (matcher(p.rawName, p.name)) {
        engine.setPartVisibility(p.id, visible);
      }
    }
    setModelParts((prev) =>
      prev.map((p) => (matcher(p.rawName, p.name) ? { ...p, visible } : p))
    );
  };

  const handleRestoreAllParts = () => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.setAllPartsVisible(true);
    setModelParts((prev) => prev.map((p) => ({ ...p, visible: true })));
  };

  const handleToggleRecording = () => {
    const engine = engineRef.current;
    if (!engine) return;

    if (isRecording) {
      stopRecordingRef.current?.();
      stopRecordingRef.current = null;
      setIsRecording(false);
      return;
    }

    const qLabel =
      exportQuality === 'mobile_720p_60'
        ? '720p 60FPS'
        : exportQuality === 'lite_30'
        ? '30FPS Safe'
        : 'Native 60FPS';
    setExportStatus(`Recording ${qLabel} video + synced audio...`);
    setIsRecording(true);
    stopRecordingRef.current = engine.start60FPSRecording(
      exportQuality,
      (blob, ext) => {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `mmd-studio-${exportQuality}-${Date.now()}.${ext}`;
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
  };

  const handleCapturePNG = () => {
    const engine = engineRef.current;
    if (!engine) return;
    const dataUrl = engine.capturePNG(transparentSnapshot);
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `mmd-studio-render-${Date.now()}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setExportStatus('Saved PNG snapshot to device.');
  };

  const handleDownloadAPKBundle = async () => {
    setExportStatus('Compiling offline FreeWebToAPK HTML5 bundle...');
    try {
      const { fileCount } = await downloadFreeWebToAPKBundle();
      setExportStatus(`FreeWebToAPK .ZIP ready (${fileCount} compiled files) — upload directly to FreeWebToAPK.`);
    } catch (err) {
      setExportStatus(err instanceof Error ? err.message : 'Failed to package FreeWebToAPK bundle.');
    }
  };

  const handleDownloadSourceZip = async () => {
    setExportStatus('Packaging WebFreeAPK-ready .zip + source/ folder...');
    try {
      const { fileCount } = await downloadFullSourceZip();
      setExportStatus(`Source .ZIP ready (${fileCount} files, compiled index.html at root + source/).`);
    } catch {
      setExportStatus('Failed to package source zip.');
    }
  };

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
            Drop PMX / PMD, VMD Motion, Audio, or ZIP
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
      <header className="fixed top-0 left-0 right-0 z-20 h-12 px-3 sm:px-5 flex items-center justify-between gap-4 bg-[#05070c]/15 border-b border-cyan-400/20 pointer-events-auto neon-ui">
        <div className="flex items-center gap-3 min-w-0">
          <span className="font-display text-base font-semibold tracking-tight neon-cyan whitespace-nowrap shrink-0">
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

        <div className="flex items-center gap-2 shrink-0">
          {!zenMode && (
            <button
              onClick={() => {
                setActiveTab('import');
                setDockCollapsed(false);
              }}
              className="min-h-[34px] px-3 rounded-lg bg-[#05070c]/15 hover:bg-cyan-500/15 border border-cyan-400/30 text-xs font-medium neon-ui whitespace-nowrap"
            >
              Import
            </button>
          )}
          <button
            onClick={() => setZenMode((z) => !z)}
            className="min-h-[34px] px-3 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/40 text-xs font-medium neon-cyan flex items-center gap-1.5 whitespace-nowrap"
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
          onTabChange={(tab) => {
            setActiveTab(tab);
            setDockCollapsed(false);
          }}
          collapsed={dockCollapsed}
          onToggleCollapse={() => setDockCollapsed((c) => !c)}
          isPlaying={isPlaying}
          onTogglePlay={handleTogglePlay}
          currentTime={currentTime}
          duration={duration}
          onSeek={handleSeek}
          playbackSpeed={playbackSpeed}
          onSpeedChange={handleSpeedChange}
          cameraMode={cameraMode}
          hasVMDCamera={Boolean(activeVMD?.hasCamera)}
          onCameraModeChange={handleCameraModeChange}
          autoOrbit360={autoOrbit360}
          onToggleAutoOrbit360={handleToggleAutoOrbit360}
          onSelectCameraPreset={handleSelectCameraPreset}
          onResetCamera={() => {
            engineRef.current?.resetCameraView();
            setCameraMode(engineRef.current?.cameraMode || 'free360');
          }}
          audioTrack={audioTrack}
          audioMuted={audioMuted}
          onToggleMute={() => {
            const next = !audioMuted;
            setAudioMuted(next);
            audioSyncManager.setMuted(next);
          }}
          audioVolume={audioVolume}
          onVolumeChange={(v) => {
            setAudioVolume(v);
            audioSyncManager.setVolume(v);
          }}
          model={model}
          cast={cast}
          activeCharacterId={activeCharacterId}
          onSelectCharacter={(id) => {
            engineRef.current?.selectCharacter(id);
          }}
          onRemoveCharacter={(id) => {
            engineRef.current?.removeCharacter(id);
          }}
          importMode={importMode}
          onImportModeChange={setImportMode}
          onAddBuiltinModel={async (v) => {
            const loaded = engineRef.current?.loadBuiltinModel(v, 'add');
            if (loaded) await tryAutoApplySavedForSlot(loaded.id);
          }}
          onUploadExtraModelFiles={(files) => handleUploadFiles(files, 'add')}
          bodyProportions={activeBodyProportions}
          onBodyProportionsChange={(p) => {
            if (activeCharacterId) {
              engineRef.current?.setBodyProportions(activeCharacterId, p);
            }
          }}
          characterTransform={activeCharacterTransform}
          onCharacterTransformChange={(posX, posZ, rotationY) => {
            if (activeCharacterId) {
              engineRef.current?.setCharacterTransform(activeCharacterId, posX, posZ, rotationY);
            }
          }}
          parts={modelParts}
          onTogglePart={handleTogglePart}
          onTogglePartKeyword={handleTogglePartKeyword}
          onRestoreAllParts={handleRestoreAllParts}
          activeBuiltinModel={activeBuiltinModel}
          onSelectBuiltinModel={async (v) => {
            const loaded = engineRef.current?.loadBuiltinModel(v, importMode);
            setActiveBuiltinModel(v);
            if (loaded) await tryAutoApplySavedForSlot(loaded.id);
          }}
          activeVMD={activeVMD}
          onSelectBuiltinVMD={(preset) => {
            const vmd = createBuiltinDanceVMD(preset);
            engineRef.current?.setVMDMotion(vmd);
            if (engineRef.current) engineRef.current.isPlaying = true;
            setActiveVMD(vmd);
            setDuration(vmd.duration);
            setIsPlaying(true);
          }}
          onClearVMD={() => {
            engineRef.current?.setVMDMotion(null);
            setActiveVMD(null);
          }}
          onUploadFiles={(files) => handleUploadFiles(files)}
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
          jellyConfig={jellyConfig}
          onJellyChange={handleJellyChange}
          onTriggerImpulse={(target: TapJiggleZone) => engineRef.current?.injectImpulseAll(target, 1.35)}
          shaderId={shaderId}
          shaderParams={shaderSettings[shaderId]}
          onSelectShader={handleSelectShader}
          onShaderChange={handleShaderChange}
          onResetShader={handleResetShader}
          backdrop={backdrop}
          onBackdropChange={handleBackdropChange}
          showSkeleton={showSkeleton}
          onToggleSkeleton={() => {
            const next = !showSkeleton;
            setShowSkeleton(next);
            engineRef.current?.setShowSkeleton(next);
          }}
          selectedBone={selectedBone}
          onSelectBone={setSelectedBone}
          boneOffset={boneOffsets[selectedBone] || { rx: 0, ry: 0, rz: 0 }}
          onBoneOffsetChange={handleBoneOffsetChange}
          onApplyPosePreset={handleApplyPosePreset}
          onResetPose={handleResetPose}
          morphValues={morphValues}
          onMorphChange={(name, val) => {
            setMorphValues((prev) => ({ ...prev, [name]: val }));
            engineRef.current?.setMorphWeight(name, val);
          }}
          exportQuality={exportQuality}
          onExportQualityChange={setExportQuality}
          isRecording={isRecording}
          recordingSeconds={recordingSeconds}
          onToggleRecording={handleToggleRecording}
          transparentSnapshot={transparentSnapshot}
          onToggleTransparentSnapshot={() => setTransparentSnapshot((t) => !t)}
          onCapturePNG={handleCapturePNG}
          onDownloadAPKBundle={handleDownloadAPKBundle}
          onDownloadSourceZip={handleDownloadSourceZip}
          exportStatus={exportStatus}
        />
      )}
    </div>
  );
}
