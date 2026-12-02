import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Camera,
  ChevronDown,
  ChevronUp,
  Download,
  FolderOpen,
  Layers,
  Pause,
  Play,
  Shield,
  Sparkles,
  Unlock,
  User,
  Volume2,
  VolumeX,
} from 'lucide-react';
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
} from '../types';
import { ImportTab } from './dock/ImportTab';
import { MotionTab } from './dock/MotionTab';
import { PhysicsTab } from './dock/PhysicsTab';
import { ShadersTab } from './dock/ShadersTab';
import { EditorTab } from './dock/EditorTab';
import { ExportTab } from './dock/ExportTab';

export interface StudioDockProps {
  activeTab: DockTab;
  onTabChange: (tab: DockTab) => void;
  collapsed: boolean;
  onToggleCollapse: () => void;

  // Playback & timeline (DOM-ref driven to eliminate 60fps React re-renders)
  isPlaying: boolean;
  onTogglePlay: () => void;
  timeTextRef: React.RefObject<HTMLSpanElement | null>;
  durationTextRef: React.RefObject<HTMLSpanElement | null>;
  timeRangeRef: React.RefObject<HTMLInputElement | null>;
  initialTime?: number;
  initialDuration?: number;
  onSeek: (time: number) => void;
  playbackSpeed: number;
  onSpeedChange: (speed: number) => void;
  cameraMode: CameraViewMode;
  hasVMDCamera: boolean;
  onCameraModeChange: (mode: CameraViewMode) => void;
  autoOrbit360: boolean;
  onToggleAutoOrbit360: () => void;
  cameraStudio: CameraStudioConfig;
  onCameraStudioChange: (cfg: CameraStudioConfig) => void;
  onSelectCameraPreset: (preset: CameraPreset) => void;
  onResetCamera: () => void;

  // Audio
  audioTrack: ImportedAudioTrack | null;
  audioMuted: boolean;
  onToggleMute: () => void;
  audioVolume: number;
  onVolumeChange: (v: number) => void;

  // Multi-Model Scene Cast & Import
  model: LoadedMMDModel | null;
  cast: SceneCharacterSummary[];
  activeCharacterId: string;
  onSelectCharacter: (id: string) => void;
  onRemoveCharacter: (id: string) => void;
  importMode: 'replace' | 'add';
  onImportModeChange: (mode: 'replace' | 'add') => void;
  onAddBuiltinModel: (v: 'aria_idol' | 'luna_cyber') => void;
  onUploadExtraModelFiles: (files: FileList | File[]) => void;

  // Model Proportions, Transform & Parts
  bodyProportions: BodyProportions;
  onBodyProportionsChange: (p: BodyProportions) => void;
  characterTransform: { posX: number; posZ: number; rotationY: number };
  onCharacterTransformChange: (posX: number, posZ: number, rotationY: number) => void;
  parts: ModelPartInfo[];
  onTogglePart: (partId: string, visible: boolean) => void;
  onTogglePartKeyword: (keyword: 'skirt' | 'shirt', visible: boolean) => void;
  onRestoreAllParts: () => void;

  activeBuiltinModel: 'aria_idol' | 'luna_cyber' | 'custom';
  onSelectBuiltinModel: (v: 'aria_idol' | 'luna_cyber') => void;
  activeVMD: ParsedVMD | null;
  onSelectBuiltinVMD: (preset: BuiltinMotionPreset) => void;
  onClearVMD: () => void;
  onUploadFiles: (files: FileList | File[]) => void;
  importStatus: string;
  cachedAssets: CachedAssetEntry[];
  onLoadCachedAsset: (entry: CachedAssetEntry) => void;
  onDeleteCachedAsset: (id: string) => void;

  // Save Changes on Models
  savedModels: SavedModelState[];
  hasSavedForActive: boolean;
  activeSaveKey: string;
  saveStatus: string;
  onSaveModelChanges: () => void;
  onApplySavedChanges: (key: string) => void;
  onDeleteSavedChanges: (key: string) => void;
  onExportPMX: () => void;

  // Motion Studio
  showClipMarkers: boolean;
  isScanningMotion: boolean;
  motionScanProgress: number;
  motionReport: MotionAnalysisReport | null;
  onToggleClipMarkers: () => void;
  onScanMotion: () => void;
  onInspectFrame: () => void;
  onJumpToFrame: (frame: number) => void;

  // Physics
  jellyConfig: JellyPhysicsConfig;
  onJellyChange: (cfg: JellyPhysicsConfig) => void;
  onTriggerImpulse: (target: TapJiggleZone) => void;

  // Shaders & Stage
  shaderId: ShaderId;
  shaderParams: ShaderParams;
  onSelectShader: (id: ShaderId) => void;
  onShaderChange: (id: ShaderId, params: ShaderParams) => void;
  onResetShader: (id: ShaderId) => void;
  backdrop: StageBackdrop;
  onBackdropChange: (b: StageBackdrop) => void;
  stageNeonColor?: string;
  onStageNeonColorChange?: (c: string) => void;
  stageFloorFog?: boolean;
  onToggleStageFloorFog?: () => void;
  triLighting: TriLightingConfig;
  onTriLightingChange: (cfg: TriLightingConfig) => void;

  // Pose & Bone Editor
  showSkeleton: boolean;
  onToggleSkeleton: () => void;
  eyeTracking: boolean;
  onToggleEyeTracking: () => void;
  autoBlink: boolean;
  onToggleAutoBlink: () => void;
  selectedBone: string;
  onSelectBone: (boneName: string) => void;
  boneOffset: BonePoseOffset;
  onBoneOffsetChange: (boneName: string, offset: BonePoseOffset) => void;
  onApplyPosePreset: (preset: 'idle' | 'model_pose' | 'hip_sway' | 't_pose') => void;
  onResetPose: () => void;
  onImportVPDPose: (files: FileList | File[]) => void;
  onExportVPDPose: () => void;
  morphValues: Record<string, number>;
  onMorphChange: (name: string, val: number) => void;

  // Export & APK
  exportQuality: VideoExportQuality;
  onExportQualityChange: (q: VideoExportQuality) => void;
  isRecording: boolean;
  recordingSeconds: number;
  onToggleRecording: () => void;
  transparentSnapshot: boolean;
  onToggleTransparentSnapshot: () => void;
  onCapturePNG: () => void;
  onDownloadAPKBundle: () => void;
  onDownloadSourceZip: () => void;
  exportStatus: string;
}

function formatTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

const TAB_ITEMS: { id: DockTab; label: string; icon: React.ReactNode }[] = [
  { id: 'import', label: 'Import', icon: <FolderOpen className="w-4 h-4" /> },
  { id: 'motion', label: 'Motion', icon: <Activity className="w-4 h-4" /> },
  { id: 'physics', label: 'Physics', icon: <Sparkles className="w-4 h-4" /> },
  { id: 'shaders', label: 'Shaders', icon: <Layers className="w-4 h-4" /> },
  { id: 'editor', label: 'Editor', icon: <User className="w-4 h-4" /> },
  { id: 'export', label: 'Export', icon: <Download className="w-4 h-4" /> },
];

export const StudioDock: React.FC<StudioDockProps> = React.memo((props) => {
  const {
    activeTab,
    onTabChange,
    collapsed,
    onToggleCollapse,
    isPlaying,
    onTogglePlay,
    timeTextRef,
    durationTextRef,
    timeRangeRef,
    initialTime = 0,
    initialDuration = 8,
    onSeek,
    playbackSpeed,
    onSpeedChange,
    cameraMode,
    hasVMDCamera,
    onCameraModeChange,
    autoOrbit360,
    onToggleAutoOrbit360,
    cameraStudio,
    onCameraStudioChange,
    onSelectCameraPreset,
    onResetCamera,
    audioTrack,
    audioMuted,
    onToggleMute,
    audioVolume,
    onVolumeChange,
    model,
    cast,
    activeCharacterId,
    onSelectCharacter,
    onRemoveCharacter,
    importMode,
    onImportModeChange,
    onAddBuiltinModel,
    onUploadExtraModelFiles,
    bodyProportions,
    onBodyProportionsChange,
    characterTransform,
    onCharacterTransformChange,
    parts,
    onTogglePart,
    onTogglePartKeyword,
    onRestoreAllParts,
    activeBuiltinModel,
    onSelectBuiltinModel,
    activeVMD,
    onSelectBuiltinVMD,
    onClearVMD,
    onUploadFiles,
    importStatus,
    cachedAssets,
    onLoadCachedAsset,
    onDeleteCachedAsset,
    savedModels,
    hasSavedForActive,
    activeSaveKey,
    saveStatus,
    onSaveModelChanges,
    onApplySavedChanges,
    onDeleteSavedChanges,
    onExportPMX,
    showClipMarkers,
    isScanningMotion,
    motionScanProgress,
    motionReport,
    onToggleClipMarkers,
    onScanMotion,
    onInspectFrame,
    onJumpToFrame,
    jellyConfig,
    onJellyChange,
    onTriggerImpulse,
    shaderId,
    shaderParams,
    onSelectShader,
    onShaderChange,
    onResetShader,
    backdrop,
    onBackdropChange,
    stageNeonColor = '#00f0ff',
    onStageNeonColorChange,
    stageFloorFog = true,
    onToggleStageFloorFog,
    triLighting,
    onTriLightingChange,
    showSkeleton,
    onToggleSkeleton,
    eyeTracking,
    onToggleEyeTracking,
    autoBlink,
    onToggleAutoBlink,
    selectedBone,
    onSelectBone,
    boneOffset,
    onBoneOffsetChange,
    onApplyPosePreset,
    onResetPose,
    onImportVPDPose,
    onExportVPDPose,
    morphValues,
    onMorphChange,
    exportQuality,
    onExportQualityChange,
    isRecording,
    recordingSeconds,
    onToggleRecording,
    transparentSnapshot,
    onToggleTransparentSnapshot,
    onCapturePNG,
    onDownloadAPKBundle,
    onDownloadSourceZip,
    exportStatus,
  } = props;

  // Lazy-mount each tab on first visit, then keep warm in DOM via hidden CSS class for <4ms tab switching
  const [visitedTabs, setVisitedTabs] = useState<Record<DockTab, boolean>>(() => ({
    import: activeTab === 'import',
    motion: activeTab === 'motion',
    physics: activeTab === 'physics',
    shaders: activeTab === 'shaders',
    editor: activeTab === 'editor',
    export: activeTab === 'export',
  }));

  useEffect(() => {
    setVisitedTabs((prev) => (prev[activeTab] ? prev : { ...prev, [activeTab]: true }));
  }, [activeTab]);

  // Per-section scroll-safe precautions against accidental touch dragging while scrolling
  const [chestLocked, setChestLocked] = useState(true);
  const [hipLocked, setHipLocked] = useState(true);
  const [swayLocked, setSwayLocked] = useState(true);
  const [shaderControlsLocked, setShaderControlsLocked] = useState(true);
  const [shapeLocked, setShapeLocked] = useState(true);
  const [poseLocked, setPoseLocked] = useState(true);
  const [morphsLocked, setMorphsLocked] = useState(true);

  const toggleChestLock = useCallback(() => setChestLocked((l) => !l), []);
  const toggleHipLock = useCallback(() => setHipLocked((l) => !l), []);
  const toggleSwayLock = useCallback(() => setSwayLocked((l) => !l), []);
  const toggleShaderLock = useCallback(() => setShaderControlsLocked((l) => !l), []);
  const toggleShapeLock = useCallback(() => setShapeLocked((l) => !l), []);
  const togglePoseLock = useCallback(() => setPoseLocked((l) => !l), []);
  const toggleMorphsLock = useCallback(() => setMorphsLocked((l) => !l), []);

  const anySliderUnlocked =
    !chestLocked ||
    !hipLocked ||
    !swayLocked ||
    !shaderControlsLocked ||
    !shapeLocked ||
    !poseLocked ||
    !morphsLocked;

  const toggleAllSliderLocks = useCallback(() => {
    const nextLocked = anySliderUnlocked;
    setChestLocked(nextLocked);
    setHipLocked(nextLocked);
    setSwayLocked(nextLocked);
    setShaderControlsLocked(nextLocked);
    setShapeLocked(nextLocked);
    setPoseLocked(nextLocked);
    setMorphsLocked(nextLocked);
  }, [anySliderUnlocked]);

  return (
    <div className="fixed bottom-0 left-0 right-0 z-20 flex flex-col items-center pointer-events-none px-2 pb-[max(8px,env(safe-area-inset-bottom))] neon-ui">
      {/* Collapse / Expand Toggle Handle docked top-right above dock */}
      <div className="w-full max-w-[920px] flex justify-end pr-2 pointer-events-auto">
        <button
          onClick={onToggleCollapse}
          className="mb-1 flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#05070c]/85 border border-cyan-400/40 text-xs font-medium neon-cyan hover:border-cyan-400/70 transition-colors min-h-[32px] shadow-lg"
        >
          {collapsed ? <ChevronUp className="w-3.5 h-3.5 text-cyan-300" /> : <ChevronDown className="w-3.5 h-3.5 text-cyan-300" />}
          <span>{collapsed ? 'Show Studio' : 'Hide Panel'}</span>
        </button>
      </div>

      {/* Main Dock Container */}
      <div
        className={`pointer-events-auto w-full max-w-[920px] bg-[#05070c]/20 border border-cyan-400/20 rounded-2xl overflow-hidden transition-transform duration-200 ease-out ${
          collapsed ? 'translate-y-[calc(100%+20px)] pointer-events-none' : 'translate-y-0'
        }`}
      >
        {/* Compact Playback & Timeline Bar */}
        <div className="px-2.5 sm:px-3 py-2 border-b border-cyan-400/15 flex flex-wrap items-center gap-1.5 sm:gap-2 bg-[#05070c]/20">
          <button
            onClick={onTogglePlay}
            aria-label={isPlaying ? 'Pause' : 'Play'}
            className="min-w-[38px] min-h-[38px] sm:min-w-[40px] sm:min-h-[40px] rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/50 neon-cyan flex items-center justify-center transition-colors shrink-0"
          >
            {isPlaying ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current ml-0.5" />}
          </button>

          <div className="flex-1 min-w-[130px] flex items-center gap-2">
            <span ref={timeTextRef} className="font-mono-tabular text-[11px] neon-cyan shrink-0">
              {formatTime(initialTime)}
            </span>
            <input
              ref={timeRangeRef}
              type="range"
              min={0}
              max={Math.max(0.1, initialDuration)}
              step={0.01}
              defaultValue={Math.min(initialTime, initialDuration)}
              onChange={(e) => onSeek(parseFloat(e.target.value))}
              className="studio-slider flex-1"
            />
            <span ref={durationTextRef} className="font-mono-tabular text-[11px] neon-ui opacity-80 shrink-0">
              {formatTime(initialDuration)}
            </span>
          </div>

          <div className="w-full sm:w-auto flex flex-wrap items-center justify-end gap-1.5">
            <button
              onClick={() => onSpeedChange(playbackSpeed === 1 ? 0.5 : playbackSpeed === 0.5 ? 1.5 : 1)}
              className="min-h-[34px] px-2 rounded-lg bg-[#05070c]/20 border border-white/15 text-xs font-mono-tabular neon-ui hover:border-cyan-400/40 whitespace-nowrap"
              title="Playback speed"
            >
              {playbackSpeed}x
            </button>

            <button
              onClick={() => {
                if (cameraMode === 'vmd') onCameraModeChange('free360');
                else if (hasVMDCamera) onCameraModeChange('vmd');
                else onResetCamera();
              }}
              className={`min-h-[34px] px-2 rounded-lg text-xs font-medium flex items-center gap-1 whitespace-nowrap transition-colors border ${
                cameraMode === 'vmd'
                  ? 'bg-rose-500/15 neon-pink border-rose-400/45'
                  : 'bg-cyan-500/15 neon-cyan border-cyan-400/45'
              }`}
              title={hasVMDCamera ? 'Switch 360° Free View or VMD Camera' : 'Reset 360° Camera'}
            >
              <Camera className="w-3.5 h-3.5" />
              <span>{cameraMode === 'vmd' ? 'VMD' : '360°'}</span>
            </button>

            <button
              onClick={() =>
                onCameraStudioChange({ ...cameraStudio, alwaysCenter: !cameraStudio.alwaysCenter })
              }
              title="Lock model centered in screen so swiping never pans model off-screen"
              className={`min-h-[34px] px-2 rounded-lg text-[11px] font-semibold border whitespace-nowrap transition-colors ${
                cameraStudio.alwaysCenter
                  ? 'bg-cyan-500/20 border-cyan-400/60 neon-cyan'
                  : 'bg-[#05070c]/20 border-white/15 neon-ui opacity-75'
              }`}
            >
              {cameraStudio.alwaysCenter ? 'Center' : 'Free Pan'}
            </button>

            <button
              onClick={onToggleMute}
              aria-label={audioMuted ? 'Unmute audio' : 'Mute audio'}
              className="min-w-[34px] min-h-[34px] rounded-lg bg-[#05070c]/20 border border-white/15 hover:border-cyan-400/40 flex items-center justify-center"
            >
              {audioMuted ? <VolumeX className="w-4 h-4 neon-pink" /> : <Volume2 className="w-4 h-4 neon-cyan" />}
            </button>

            <button
              onClick={toggleAllSliderLocks}
              title={anySliderUnlocked ? 'Lock all settings sliders so scrolling cannot move them' : 'Unlock all settings sliders'}
              className={`min-h-[34px] px-2 rounded-lg text-[11px] sm:text-xs font-semibold border flex items-center gap-1 whitespace-nowrap transition-colors ${
                anySliderUnlocked
                  ? 'bg-amber-500/20 border-amber-400/55 neon-amber'
                  : 'bg-cyan-500/15 border-cyan-400/40 neon-cyan'
              }`}
            >
              {anySliderUnlocked ? <Unlock className="w-3.5 h-3.5" /> : <Shield className="w-3.5 h-3.5" />}
              <span>{anySliderUnlocked ? 'Lock Sliders' : 'Scroll Safe'}</span>
            </button>

            <button
              onClick={() => onTriggerImpulse('all')}
              className="min-h-[34px] px-2.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/45 neon-pink text-xs font-semibold whitespace-nowrap active:scale-95 transition-transform"
            >
              Bounce
            </button>
          </div>
        </div>

        {/* Warm Cached Tab Content Body (zero teardown/remount framerate spikes) */}
        {!collapsed && (
          <div className="p-3 max-h-[43dvh] overflow-y-auto studio-scroll bg-[#05070c]/20">
            {visitedTabs.import && (
              <div className={activeTab === 'import' ? 'block dock-tab-panel' : 'hidden'}>
                <ImportTab
                  cast={cast}
                  activeCharacterId={activeCharacterId}
                  importMode={importMode}
                  activeBuiltinModel={activeBuiltinModel}
                  activeVMD={activeVMD}
                  audioTrack={audioTrack}
                  audioVolume={audioVolume}
                  importStatus={importStatus}
                  cachedAssets={cachedAssets}
                  onImportModeChange={onImportModeChange}
                  onUploadFiles={onUploadFiles}
                  onSelectBuiltinModel={onSelectBuiltinModel}
                  onAddBuiltinModel={onAddBuiltinModel}
                  onSelectBuiltinVMD={onSelectBuiltinVMD}
                  onClearVMD={onClearVMD}
                  onSelectCharacter={onSelectCharacter}
                  onRemoveCharacter={onRemoveCharacter}
                  onVolumeChange={onVolumeChange}
                  onLoadCachedAsset={onLoadCachedAsset}
                  onDeleteCachedAsset={onDeleteCachedAsset}
                />
              </div>
            )}

            {visitedTabs.motion && (
              <div className={activeTab === 'motion' ? 'block dock-tab-panel' : 'hidden'}>
                <MotionTab
                  model={model}
                  activeVMD={activeVMD}
                  showClipMarkers={showClipMarkers}
                  isScanning={isScanningMotion}
                  scanProgress={motionScanProgress}
                  report={motionReport}
                  onToggleClipMarkers={onToggleClipMarkers}
                  onScanMotion={onScanMotion}
                  onInspectFrame={onInspectFrame}
                  onJumpToFrame={onJumpToFrame}
                />
              </div>
            )}

            {visitedTabs.physics && (
              <div className={activeTab === 'physics' ? 'block dock-tab-panel' : 'hidden'}>
                <PhysicsTab
                  jellyConfig={jellyConfig}
                  chestLocked={chestLocked}
                  hipLocked={hipLocked}
                  swayLocked={swayLocked}
                  onToggleChestLock={toggleChestLock}
                  onToggleHipLock={toggleHipLock}
                  onToggleSwayLock={toggleSwayLock}
                  onJellyChange={onJellyChange}
                  onTriggerImpulse={onTriggerImpulse}
                />
              </div>
            )}

            {visitedTabs.shaders && (
              <div className={activeTab === 'shaders' ? 'block dock-tab-panel' : 'hidden'}>
                <ShadersTab
                  shaderId={shaderId}
                  shaderParams={shaderParams}
                  backdrop={backdrop}
                  stageNeonColor={stageNeonColor}
                  stageFloorFog={stageFloorFog}
                  triLighting={triLighting}
                  locked={shaderControlsLocked}
                  onToggleLock={toggleShaderLock}
                  onSelectShader={onSelectShader}
                  onShaderChange={onShaderChange}
                  onResetShader={onResetShader}
                  onBackdropChange={onBackdropChange}
                  onStageNeonColorChange={onStageNeonColorChange}
                  onToggleStageFloorFog={onToggleStageFloorFog}
                  onTriLightingChange={onTriLightingChange}
                />
              </div>
            )}

            {visitedTabs.editor && (
              <div className={activeTab === 'editor' ? 'block dock-tab-panel' : 'hidden'}>
                <EditorTab
                  model={model}
                  cast={cast}
                  activeCharacterId={activeCharacterId}
                  bodyProportions={bodyProportions}
                  characterTransform={characterTransform}
                  parts={parts}
                  cameraMode={cameraMode}
                  hasVMDCamera={hasVMDCamera}
                  autoOrbit360={autoOrbit360}
                  cameraStudio={cameraStudio}
                  showSkeleton={showSkeleton}
                  eyeTracking={eyeTracking}
                  autoBlink={autoBlink}
                  selectedBone={selectedBone}
                  boneOffset={boneOffset}
                  morphValues={morphValues}
                  savedModels={savedModels}
                  hasSavedForActive={hasSavedForActive}
                  activeSaveKey={activeSaveKey}
                  saveStatus={saveStatus}
                  shapeLocked={shapeLocked}
                  poseLocked={poseLocked}
                  morphsLocked={morphsLocked}
                  onToggleShapeLock={toggleShapeLock}
                  onTogglePoseLock={togglePoseLock}
                  onToggleMorphsLock={toggleMorphsLock}
                  onSaveModelChanges={onSaveModelChanges}
                  onExportPMX={onExportPMX}
                  onApplySavedChanges={onApplySavedChanges}
                  onDeleteSavedChanges={onDeleteSavedChanges}
                  onAddBuiltinModel={onAddBuiltinModel}
                  onUploadExtraModelFiles={onUploadExtraModelFiles}
                  onSelectCharacter={onSelectCharacter}
                  onRemoveCharacter={onRemoveCharacter}
                  onBodyProportionsChange={onBodyProportionsChange}
                  onCharacterTransformChange={onCharacterTransformChange}
                  onTogglePart={onTogglePart}
                  onTogglePartKeyword={onTogglePartKeyword}
                  onRestoreAllParts={onRestoreAllParts}
                  onCameraModeChange={onCameraModeChange}
                  onToggleAutoOrbit360={onToggleAutoOrbit360}
                  onCameraStudioChange={onCameraStudioChange}
                  onSelectCameraPreset={onSelectCameraPreset}
                  onResetCamera={onResetCamera}
                  onApplyPosePreset={onApplyPosePreset}
                  onResetPose={onResetPose}
                  onImportVPDPose={onImportVPDPose}
                  onExportVPDPose={onExportVPDPose}
                  onToggleSkeleton={onToggleSkeleton}
                  onToggleEyeTracking={onToggleEyeTracking}
                  onToggleAutoBlink={onToggleAutoBlink}
                  onSelectBone={onSelectBone}
                  onBoneOffsetChange={onBoneOffsetChange}
                  onMorphChange={onMorphChange}
                />
              </div>
            )}

            {visitedTabs.export && (
              <div className={activeTab === 'export' ? 'block dock-tab-panel' : 'hidden'}>
                <ExportTab
                  exportQuality={exportQuality}
                  isRecording={isRecording}
                  recordingSeconds={recordingSeconds}
                  transparentSnapshot={transparentSnapshot}
                  exportStatus={exportStatus}
                  onExportQualityChange={onExportQualityChange}
                  onToggleRecording={onToggleRecording}
                  onToggleTransparentSnapshot={onToggleTransparentSnapshot}
                  onCapturePNG={onCapturePNG}
                  onDownloadAPKBundle={onDownloadAPKBundle}
                  onDownloadSourceZip={onDownloadSourceZip}
                />
              </div>
            )}
          </div>
        )}

        {/* Bottom 6-Tab Bar */}
        <div className="grid grid-cols-6 border-t border-cyan-400/15 bg-[#05070c]/20">
          {TAB_ITEMS.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => onTabChange(tab.id)}
                className={`min-h-[50px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors ${
                  active ? 'neon-cyan bg-cyan-500/15' : 'neon-ui opacity-70 hover:opacity-100'
                }`}
              >
                {tab.icon}
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
});
