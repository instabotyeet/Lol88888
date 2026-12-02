import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Download,
  Eye,
  Lock,
  Minus,
  Plus,
  RotateCcw,
  Save,
  Sliders,
  Sparkles,
  Trash2,
  Unlock,
  Users,
} from 'lucide-react';
import {
  BodyProportions,
  BonePoseOffset,
  CameraFollowTarget,
  CameraPreset,
  CameraShakePreset,
  CameraStudioConfig,
  CameraViewMode,
  LoadedMMDModel,
  ModelPartInfo,
  SavedModelState,
  SceneCharacterSummary,
} from '../../types';
import { DEFAULT_BODY_PROPORTIONS } from '../../mmd/ShaderLibrary';
import { isShirtPartName, isSkirtPartName, translateMMDName } from '../../mmd/AutoTranslator';
import { SliderRow } from './SliderRow';

export type EditorSection = 'shape' | 'parts' | 'camera' | 'pose' | 'morphs' | null;

export interface EditorTabProps {
  model: LoadedMMDModel | null;
  cast: SceneCharacterSummary[];
  activeCharacterId: string;
  bodyProportions: BodyProportions;
  characterTransform: { posX: number; posZ: number; rotationY: number };
  parts: ModelPartInfo[];
  cameraMode: CameraViewMode;
  hasVMDCamera: boolean;
  autoOrbit360: boolean;
  cameraStudio: CameraStudioConfig;
  showSkeleton: boolean;
  eyeTracking: boolean;
  autoBlink: boolean;
  selectedBone: string;
  boneOffset: BonePoseOffset;
  morphValues: Record<string, number>;
  savedModels: SavedModelState[];
  hasSavedForActive: boolean;
  activeSaveKey: string;
  saveStatus: string;
  shapeLocked: boolean;
  poseLocked: boolean;
  morphsLocked: boolean;
  onToggleShapeLock: () => void;
  onTogglePoseLock: () => void;
  onToggleMorphsLock: () => void;
  onSaveModelChanges: () => void;
  onExportPMX: () => void;
  onApplySavedChanges: (key: string) => void;
  onDeleteSavedChanges: (key: string) => void;
  onAddBuiltinModel: (v: 'aria_idol' | 'luna_cyber') => void;
  onUploadExtraModelFiles: (files: FileList | File[]) => void;
  onSelectCharacter: (id: string) => void;
  onRemoveCharacter: (id: string) => void;
  onBodyProportionsChange: (p: BodyProportions) => void;
  onCharacterTransformChange: (posX: number, posZ: number, rotationY: number) => void;
  onTogglePart: (partId: string, visible: boolean) => void;
  onTogglePartKeyword: (keyword: 'skirt' | 'shirt', visible: boolean) => void;
  onRestoreAllParts: () => void;
  onCameraModeChange: (mode: CameraViewMode) => void;
  onToggleAutoOrbit360: () => void;
  onCameraStudioChange: (cfg: CameraStudioConfig) => void;
  onSelectCameraPreset: (preset: CameraPreset) => void;
  onResetCamera: () => void;
  onApplyPosePreset: (preset: 'idle' | 'model_pose' | 'hip_sway' | 't_pose') => void;
  onResetPose: () => void;
  onImportVPDPose: (files: FileList | File[]) => void;
  onExportVPDPose: () => void;
  onToggleSkeleton: () => void;
  onToggleEyeTracking: () => void;
  onToggleAutoBlink: () => void;
  onSelectBone: (boneName: string) => void;
  onBoneOffsetChange: (boneName: string, offset: BonePoseOffset) => void;
  onMorphChange: (name: string, val: number) => void;
}

const CAMERA_PRESETS: readonly [CameraPreset, string][] = [
  ['front', 'Front'],
  ['back', 'Back'],
  ['left', 'Left'],
  ['right', 'Right'],
  ['top', 'Top'],
  ['under', 'Under'],
];

const POSE_PRESETS: readonly ['idle' | 'model_pose' | 'hip_sway' | 't_pose', string][] = [
  ['idle', 'Idle'],
  ['model_pose', 'Model Pose'],
  ['hip_sway', 'Hip Sway'],
  ['t_pose', 'T-Pose'],
];

export const EditorTab: React.FC<EditorTabProps> = React.memo((props) => {
  const {
    model,
    cast,
    activeCharacterId,
    bodyProportions,
    characterTransform,
    parts,
    cameraMode,
    hasVMDCamera,
    autoOrbit360,
    cameraStudio,
    showSkeleton,
    eyeTracking,
    autoBlink,
    selectedBone,
    boneOffset,
    morphValues,
    savedModels,
    hasSavedForActive,
    activeSaveKey,
    saveStatus,
    shapeLocked,
    poseLocked,
    morphsLocked,
    onToggleShapeLock,
    onTogglePoseLock,
    onToggleMorphsLock,
    onSaveModelChanges,
    onExportPMX,
    onApplySavedChanges,
    onDeleteSavedChanges,
    onAddBuiltinModel,
    onUploadExtraModelFiles,
    onSelectCharacter,
    onRemoveCharacter,
    onBodyProportionsChange,
    onCharacterTransformChange,
    onTogglePart,
    onTogglePartKeyword,
    onRestoreAllParts,
    onCameraModeChange,
    onToggleAutoOrbit360,
    onCameraStudioChange,
    onSelectCameraPreset,
    onResetCamera,
    onApplyPosePreset,
    onResetPose,
    onImportVPDPose,
    onExportVPDPose,
    onToggleSkeleton,
    onToggleEyeTracking,
    onToggleAutoBlink,
    onSelectBone,
    onBoneOffsetChange,
    onMorphChange,
  } = props;

  const [boneQuery, setBoneQuery] = useState('');
  const [openSection, setOpenSection] = useState<EditorSection>('shape');

  const toggleSection = useCallback((sec: EditorSection) => {
    setOpenSection((prev) => (prev === sec ? null : sec));
  }, []);

  const propRef = useRef(bodyProportions);
  propRef.current = bodyProportions;
  const xformRef = useRef(characterTransform);
  xformRef.current = characterTransform;
  const boneRef = useRef({ selectedBone, boneOffset });
  boneRef.current = { selectedBone, boneOffset };
  const camStudioRef = useRef(cameraStudio);
  camStudioRef.current = cameraStudio;

  const onShakeIntensity = useCallback(
    (v: number) => onCameraStudioChange({ ...camStudioRef.current, shakeIntensity: v }),
    [onCameraStudioChange]
  );

  const onBoobSize = useCallback(
    (v: number) => onBodyProportionsChange({ ...propRef.current, boobSize: v }),
    [onBodyProportionsChange]
  );
  const onAssSize = useCallback(
    (v: number) => onBodyProportionsChange({ ...propRef.current, assSize: v }),
    [onBodyProportionsChange]
  );
  const onThighSize = useCallback(
    (v: number) => onBodyProportionsChange({ ...propRef.current, thighSize: v }),
    [onBodyProportionsChange]
  );

  const onStageX = useCallback(
    (v: number) => onCharacterTransformChange(v, xformRef.current.posZ, xformRef.current.rotationY),
    [onCharacterTransformChange]
  );
  const onStageZ = useCallback(
    (v: number) => onCharacterTransformChange(xformRef.current.posX, v, xformRef.current.rotationY),
    [onCharacterTransformChange]
  );
  const onTurnAngle = useCallback(
    (deg: number) =>
      onCharacterTransformChange(xformRef.current.posX, xformRef.current.posZ, (deg * Math.PI) / 180),
    [onCharacterTransformChange]
  );

  const onBonePitch = useCallback(
    (deg: number) => {
      const { selectedBone: sb, boneOffset: bo } = boneRef.current;
      onBoneOffsetChange(sb, { ...bo, rx: (deg * Math.PI) / 180 });
    },
    [onBoneOffsetChange]
  );
  const onBoneYaw = useCallback(
    (deg: number) => {
      const { selectedBone: sb, boneOffset: bo } = boneRef.current;
      onBoneOffsetChange(sb, { ...bo, ry: (deg * Math.PI) / 180 });
    },
    [onBoneOffsetChange]
  );
  const onBoneRoll = useCallback(
    (deg: number) => {
      const { selectedBone: sb, boneOffset: bo } = boneRef.current;
      onBoneOffsetChange(sb, { ...bo, rz: (deg * Math.PI) / 180 });
    },
    [onBoneOffsetChange]
  );

  const translatedBones = useMemo(() => {
    const list = model?.boneNames || [];
    return list.map((raw, idx) => ({
      raw,
      en: translateMMDName(raw, 'Bone', idx + 1),
    }));
  }, [model]);

  const filteredBones = useMemo(() => {
    if (!boneQuery.trim()) return translatedBones.slice(0, 48);
    const q = boneQuery.toLowerCase();
    return translatedBones
      .filter((b) => b.en.toLowerCase().includes(q) || b.raw.toLowerCase().includes(q))
      .slice(0, 48);
  }, [translatedBones, boneQuery]);

  const selectedBoneLabel = useMemo(() => {
    if (!selectedBone) return 'Select a bone';
    return translateMMDName(selectedBone, 'Bone');
  }, [selectedBone]);

  const skirtParts = useMemo(
    () => parts.filter((p) => isSkirtPartName(p.rawName, p.name)),
    [parts]
  );
  const shirtParts = useMemo(
    () => parts.filter((p) => isShirtPartName(p.rawName, p.name)),
    [parts]
  );
  const hasVisibleSkirt = skirtParts.some((p) => p.visible);
  const hasVisibleShirt = shirtParts.some((p) => p.visible);

  const morphItems = useMemo(() => {
    const list = model?.morphNames.slice(0, 14) || [];
    return list.map((mn, idx) => ({
      raw: mn,
      label: translateMMDName(mn, 'Expression', idx + 1),
    }));
  }, [model]);

  return (
    <div className="space-y-2.5">
      {/* Save Changes on Models Bar */}
      <div className="bg-[#05070c]/25 p-2.5 rounded-xl border border-amber-400/30 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold neon-amber">
            <Save className="w-3.5 h-3.5 shrink-0" />
            <span>Model Save Changes</span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              onClick={onSaveModelChanges}
              className="min-h-[32px] px-3 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/60 neon-amber text-[11px] font-semibold flex items-center gap-1 whitespace-nowrap"
            >
              <Save className="w-3 h-3" />
              <span>Save Changes</span>
            </button>
            <button
              onClick={onExportPMX}
              className="min-h-[32px] px-3 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/60 neon-cyan text-[11px] font-semibold flex items-center gap-1 whitespace-nowrap"
              title="Export modified model as PMX / JSON package"
            >
              <Download className="w-3 h-3" />
              <span>Export PMX</span>
            </button>
            {hasSavedForActive && (
              <>
                <button
                  onClick={() => onApplySavedChanges(activeSaveKey)}
                  className="min-h-[32px] px-2.5 rounded-lg bg-cyan-500/15 border border-cyan-400/50 neon-cyan text-[11px] font-semibold whitespace-nowrap"
                >
                  Load Saved
                </button>
                <button
                  onClick={() => onDeleteSavedChanges(activeSaveKey)}
                  aria-label="Delete saved model changes"
                  className="min-h-[32px] px-2 rounded-lg bg-rose-500/15 border border-rose-400/45 neon-pink text-[11px]"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </>
            )}
          </div>
        </div>
        <div className="text-[11px] text-white/65">
          {saveStatus ||
            'Saves body proportions, removed/added clothes, bone pose, facial morphs, stage placement, physics & shader for this model.'}
        </div>
        {savedModels.length > 0 && (
          <div className="flex flex-wrap gap-1.5 pt-0.5">
            {savedModels.slice(0, 6).map((sv) => (
              <div
                key={sv.key}
                className="flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#05070c]/25 border border-white/15 text-[10px]"
              >
                <button
                  onClick={() => onApplySavedChanges(sv.key)}
                  className="neon-cyan hover:underline truncate max-w-[120px]"
                  title="Apply saved preset to active model"
                >
                  Apply: {sv.modelName}
                </button>
                <button
                  onClick={() => onDeleteSavedChanges(sv.key)}
                  aria-label={`Delete saved preset for ${sv.modelName}`}
                  className="neon-pink opacity-75 hover:opacity-100"
                >
                  <Trash2 className="w-2.5 h-2.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Multi-Model Cast Switcher & Add Model Bar */}
      <div className="bg-[#05070c]/20 p-2.5 rounded-xl border border-cyan-400/25 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold neon-cyan">
            <Users className="w-3.5 h-3.5" />
            <span>Stage Cast ({cast.length})</span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              onClick={() => onAddBuiltinModel('aria_idol')}
              className="min-h-[30px] px-2 rounded-lg bg-cyan-500/15 border border-cyan-400/40 neon-cyan text-[11px] font-semibold flex items-center gap-1 whitespace-nowrap"
            >
              <Plus className="w-3 h-3" /> Aria
            </button>
            <button
              onClick={() => onAddBuiltinModel('luna_cyber')}
              className="min-h-[30px] px-2 rounded-lg bg-cyan-500/15 border border-cyan-400/40 neon-cyan text-[11px] font-semibold flex items-center gap-1 whitespace-nowrap"
            >
              <Plus className="w-3 h-3" /> Luna
            </button>
            <label className="min-h-[30px] px-2 rounded-lg bg-rose-500/15 border border-rose-400/45 neon-pink text-[11px] font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap">
              <Plus className="w-3 h-3" /> Add .PMX/.VRM
              <input
                type="file"
                multiple
                accept=".pmx,.pmd,.vrm,.zip,.png,.jpg,.jpeg,.webp,.bmp,.tga"
                onChange={(e) => {
                  if (e.target.files?.length) onUploadExtraModelFiles(e.target.files);
                  e.target.value = '';
                }}
                className="sr-only"
              />
            </label>
          </div>
        </div>

        {cast.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {cast.map((c, idx) => {
              const active = c.id === activeCharacterId;
              return (
                <div
                  key={c.id}
                  className={`flex items-center gap-1 rounded-lg border px-2 py-1 ${
                    active ? 'bg-cyan-500/20 border-cyan-400/60' : 'bg-[#05070c]/20 border-white/15'
                  }`}
                >
                  <button
                    onClick={() => onSelectCharacter(c.id)}
                    className={`text-xs font-medium truncate max-w-[130px] ${
                      active ? 'neon-cyan' : 'neon-ui'
                    }`}
                  >
                    #{idx + 1} {c.name}
                  </button>
                  {cast.length > 1 && (
                    <button
                      onClick={() => onRemoveCharacter(c.id)}
                      aria-label={`Remove ${c.name}`}
                      className="p-0.5 neon-pink"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Quick One-Tap Outfit Toggles (Skirt & Shirt) */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-[#05070c]/20 p-2.5 rounded-xl border border-white/15">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            onClick={() => onTogglePartKeyword('skirt', !hasVisibleSkirt)}
            disabled={skirtParts.length === 0}
            className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold border flex items-center gap-1.5 whitespace-nowrap transition-colors ${
              skirtParts.length === 0
                ? 'bg-[#05070c]/20 border-white/10 opacity-40 cursor-not-allowed'
                : hasVisibleSkirt
                ? 'bg-rose-500/15 border-rose-400/50 neon-pink hover:bg-rose-500/25'
                : 'bg-cyan-500/15 border-cyan-400/50 neon-cyan hover:bg-cyan-500/25'
            }`}
          >
            {hasVisibleSkirt ? <Minus className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
            <span>{hasVisibleSkirt ? 'Remove Skirt' : 'Add Skirt'}</span>
          </button>

          <button
            onClick={() => onTogglePartKeyword('shirt', !hasVisibleShirt)}
            disabled={shirtParts.length === 0}
            className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold border flex items-center gap-1.5 whitespace-nowrap transition-colors ${
              shirtParts.length === 0
                ? 'bg-[#05070c]/20 border-white/10 opacity-40 cursor-not-allowed'
                : hasVisibleShirt
                ? 'bg-rose-500/15 border-rose-400/50 neon-pink hover:bg-rose-500/25'
                : 'bg-cyan-500/15 border-cyan-400/50 neon-cyan hover:bg-cyan-500/25'
            }`}
          >
            {hasVisibleShirt ? <Minus className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
            <span>{hasVisibleShirt ? 'Remove Shirt' : 'Add Shirt'}</span>
          </button>
        </div>

        <button
          onClick={onRestoreAllParts}
          className="min-h-[34px] px-3 rounded-lg bg-[#05070c]/20 border border-cyan-400/35 hover:border-cyan-400/60 text-xs font-medium neon-cyan whitespace-nowrap flex items-center gap-1"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Show All</span>
        </button>
      </div>

      {/* Natural Eye Contact & Auto Blink Toggles */}
      <div className="flex flex-wrap items-center gap-1.5 bg-[#05070c]/20 p-2 rounded-xl border border-cyan-400/20">
        <button
          onClick={onToggleEyeTracking}
          className={`flex-1 min-w-[130px] min-h-[34px] px-3 rounded-lg text-xs font-semibold border flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors ${
            eyeTracking
              ? 'bg-cyan-500/20 border-cyan-400/60 neon-cyan'
              : 'bg-[#05070c]/20 border-white/15 neon-ui opacity-70 hover:opacity-100'
          }`}
        >
          <Eye className="w-3.5 h-3.5" />
          <span>Look at Me: {eyeTracking ? 'ON' : 'OFF'}</span>
        </button>

        <button
          onClick={onToggleAutoBlink}
          className={`flex-1 min-w-[130px] min-h-[34px] px-3 rounded-lg text-xs font-semibold border flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors ${
            autoBlink
              ? 'bg-rose-500/20 border-rose-400/60 neon-pink'
              : 'bg-[#05070c]/20 border-white/15 neon-ui opacity-70 hover:opacity-100'
          }`}
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span>Auto Blink: {autoBlink ? 'ON' : 'OFF'}</span>
        </button>
      </div>

      {/* Slide-Down 1: Body Shape */}
      <div className="bg-[#05070c]/20 rounded-xl border border-rose-400/25 overflow-hidden">
        <button
          onClick={() => toggleSection('shape')}
          className="w-full min-h-[40px] px-3 py-2 flex items-center justify-between text-left hover:bg-rose-500/10 transition-colors"
        >
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold neon-pink">Body Shape (Boob · Ass · Thigh)</span>
            <span className="font-mono-tabular text-[11px] neon-ui opacity-75">
              {bodyProportions.boobSize.toFixed(2)}x / {bodyProportions.assSize.toFixed(2)}x / {bodyProportions.thighSize.toFixed(2)}x
            </span>
          </div>
          {openSection === 'shape' ? (
            <ChevronUp className="w-4 h-4 neon-pink" />
          ) : (
            <ChevronDown className="w-4 h-4 neon-pink" />
          )}
        </button>

        {openSection === 'shape' && (
          <div className="px-3 pb-3 pt-2 border-t border-white/10 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] text-white/60">
                Unlock sliders to sculpt proportions or move model.
              </span>
              <button
                onClick={onToggleShapeLock}
                className={`min-h-[26px] px-2.5 rounded-lg text-[11px] font-semibold border flex items-center gap-1 shrink-0 ${
                  shapeLocked
                    ? 'bg-rose-500/15 border-rose-400/40 neon-pink'
                    : 'bg-amber-500/20 border-amber-400/60 neon-amber'
                }`}
              >
                {shapeLocked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                <span>{shapeLocked ? 'Locked' : 'Unlocked'}</span>
              </button>
            </div>

            <div className={`grid grid-cols-1 md:grid-cols-3 gap-2.5 ${shapeLocked ? 'pointer-events-none opacity-65' : ''}`}>
              <SliderRow
                label="Boob Size"
                value={bodyProportions.boobSize}
                min={0.5}
                max={2.2}
                step={0.05}
                unit="x"
                rose
                locked={shapeLocked}
                onChange={onBoobSize}
              />
              <SliderRow
                label="Ass Size"
                value={bodyProportions.assSize}
                min={0.5}
                max={2.2}
                step={0.05}
                unit="x"
                rose
                locked={shapeLocked}
                onChange={onAssSize}
              />
              <SliderRow
                label="Thigh Size"
                value={bodyProportions.thighSize}
                min={0.5}
                max={2.0}
                step={0.05}
                unit="x"
                rose
                locked={shapeLocked}
                onChange={onThighSize}
              />
            </div>

            <div className={`grid grid-cols-1 md:grid-cols-3 gap-2.5 pt-1 border-t border-white/10 ${shapeLocked ? 'pointer-events-none opacity-65' : ''}`}>
              <SliderRow
                label="Stage X"
                value={characterTransform.posX}
                min={-2.5}
                max={2.5}
                step={0.05}
                unit="m"
                locked={shapeLocked}
                onChange={onStageX}
              />
              <SliderRow
                label="Stage Depth Z"
                value={characterTransform.posZ}
                min={-2.5}
                max={2.5}
                step={0.05}
                unit="m"
                locked={shapeLocked}
                onChange={onStageZ}
              />
              <SliderRow
                label="Turn Angle"
                value={Math.round((characterTransform.rotationY * 180) / Math.PI)}
                min={-180}
                max={180}
                step={5}
                unit="°"
                locked={shapeLocked}
                onChange={onTurnAngle}
              />
            </div>

            <div className="flex justify-end">
              <button
                onClick={() => onBodyProportionsChange({ ...DEFAULT_BODY_PROPORTIONS })}
                className="min-h-[30px] px-2.5 rounded-lg bg-[#05070c]/20 border border-white/15 hover:border-rose-400/45 text-[11px] font-medium neon-pink flex items-center gap-1"
              >
                <RotateCcw className="w-3 h-3" /> Reset Proportions
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Slide-Down 2: Parts (Add / Remove) */}
      <div className="bg-[#05070c]/20 rounded-xl border border-white/15 overflow-hidden">
        <button
          onClick={() => toggleSection('parts')}
          className="w-full min-h-[40px] px-3 py-2 flex items-center justify-between text-left hover:bg-cyan-500/10 transition-colors"
        >
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold neon-cyan">Parts (Add / Remove)</span>
            <span className="font-mono-tabular text-[11px] neon-ui opacity-75">
              {parts.filter((p) => p.visible).length}/{parts.length} active
            </span>
          </div>
          {openSection === 'parts' ? (
            <ChevronUp className="w-4 h-4 neon-cyan" />
          ) : (
            <ChevronDown className="w-4 h-4 neon-cyan" />
          )}
        </button>

        {openSection === 'parts' && (
          <div className="px-3 pb-3 pt-1 border-t border-white/10 space-y-1.5 max-h-48 overflow-y-auto studio-scroll">
            {parts.length === 0 ? (
              <div className="text-xs neon-ui opacity-70 py-2">No editable parts found on model.</div>
            ) : (
              parts.map((part) => (
                <div
                  key={part.id}
                  className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-[#05070c]/20 border border-white/10"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className={`text-xs font-medium truncate ${
                        part.visible ? 'neon-ui' : 'neon-ui opacity-45 line-through'
                      }`}
                    >
                      {part.name}
                    </span>
                    <span className="text-[10px] uppercase tracking-wider text-cyan-300/80 shrink-0">
                      · {part.category}
                    </span>
                  </div>

                  <button
                    onClick={() => onTogglePart(part.id, !part.visible)}
                    className={`min-h-[32px] min-w-[78px] px-2.5 rounded-lg text-xs font-semibold border flex items-center justify-center gap-1 shrink-0 transition-colors ${
                      part.visible
                        ? 'bg-rose-500/15 border-rose-400/45 neon-pink hover:bg-rose-500/25'
                        : 'bg-cyan-500/15 border-cyan-400/45 neon-cyan hover:bg-cyan-500/25'
                    }`}
                  >
                    {part.visible ? <Minus className="w-3 h-3" /> : <Plus className="w-3 h-3" />}
                    <span>{part.visible ? 'Remove' : 'Add'}</span>
                  </button>
                </div>
              ))
            )}
          </div>
        )}
      </div>

      {/* Slide-Down 3: Camera Tracking, Center Lock & Shakify */}
      <div className="bg-[#05070c]/20 rounded-xl border border-white/15 overflow-hidden">
        <button
          onClick={() => toggleSection('camera')}
          className="w-full min-h-[40px] px-3 py-2 flex items-center justify-between text-left hover:bg-cyan-500/10 transition-colors"
        >
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold neon-cyan">Free 360° Camera &amp; Tracking</span>
            {cameraStudio.alwaysCenter && (
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-cyan-500/20 border border-cyan-400/40 text-cyan-200 font-semibold">
                Centered
              </span>
            )}
          </div>
          {openSection === 'camera' ? (
            <ChevronUp className="w-4 h-4 neon-cyan" />
          ) : (
            <ChevronDown className="w-4 h-4 neon-cyan" />
          )}
        </button>

        {openSection === 'camera' && (
          <div className="px-3 pb-3 pt-2 border-t border-white/10 space-y-2.5">
            <div className="flex flex-wrap gap-1.5">
              <button
                onClick={() => onCameraModeChange('free360')}
                className={`min-h-[34px] px-2.5 rounded-lg text-[11px] font-semibold border whitespace-nowrap ${
                  cameraMode === 'free360'
                    ? 'bg-cyan-500/20 border-cyan-400/60 neon-cyan'
                    : 'bg-[#05070c]/20 border-white/15 neon-ui'
                }`}
              >
                360° Free
              </button>
              {hasVMDCamera && (
                <button
                  onClick={() => onCameraModeChange('vmd')}
                  className={`min-h-[34px] px-2.5 rounded-lg text-[11px] font-semibold border whitespace-nowrap ${
                    cameraMode === 'vmd'
                      ? 'bg-rose-500/20 border-rose-400/60 neon-pink'
                      : 'bg-[#05070c]/20 border-white/15 neon-ui'
                  }`}
                >
                  VMD Cam
                </button>
              )}
              <button
                onClick={() =>
                  onCameraStudioChange({ ...cameraStudio, alwaysCenter: !cameraStudio.alwaysCenter })
                }
                className={`min-h-[34px] px-2.5 rounded-lg text-[11px] font-semibold border whitespace-nowrap ${
                  cameraStudio.alwaysCenter
                    ? 'bg-cyan-500/25 border-cyan-400 text-cyan-200'
                    : 'bg-[#05070c]/20 border-white/15 neon-ui opacity-75'
                }`}
              >
                Always Center: {cameraStudio.alwaysCenter ? 'ON' : 'OFF'}
              </button>
              <button
                onClick={onToggleAutoOrbit360}
                className={`min-h-[34px] px-2.5 rounded-lg text-[11px] font-semibold border whitespace-nowrap ${
                  autoOrbit360
                    ? 'bg-rose-500/20 border-rose-400/60 neon-pink'
                    : 'bg-[#05070c]/20 border-white/15 neon-ui'
                }`}
              >
                Auto 360°
              </button>
              <button
                onClick={onResetCamera}
                className="min-h-[34px] px-2.5 rounded-lg bg-[#05070c]/20 border border-white/15 neon-cyan text-[11px] font-medium whitespace-nowrap"
              >
                Reset Cam
              </button>
            </div>

            {/* Camera Tracking Follow Rig */}
            <div className="space-y-1">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-cyan-300/80">
                Camera Tracking Target (Follow Dance)
              </div>
              <div className="grid grid-cols-5 gap-1.5">
                {(
                  [
                    ['body', 'Body'],
                    ['chest', 'Chest'],
                    ['head', 'Head'],
                    ['hips', 'Hips'],
                    ['off', 'Off'],
                  ] as [CameraFollowTarget, string][]
                ).map(([id, label]) => (
                  <button
                    key={id}
                    onClick={() => onCameraStudioChange({ ...cameraStudio, followTarget: id })}
                    className={`min-h-[30px] px-2 rounded-lg text-[11px] font-semibold border transition-colors ${
                      cameraStudio.followTarget === id
                        ? 'bg-cyan-500/25 border-cyan-400 text-cyan-200'
                        : 'bg-[#05070c]/25 border-white/10 neon-ui opacity-75'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {/* Camera Shakify Procedural Handheld Shake */}
            <div className="space-y-1.5">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-rose-300/85">
                Camera Shakify (Cinema Motion)
              </div>
              <div className="grid grid-cols-5 gap-1.5">
                {(
                  [
                    ['off', 'Off'],
                    ['subtle_breathing', 'Breath'],
                    ['concert_sway', 'Concert'],
                    ['bass_beat', 'Bass'],
                    ['handheld_chase', 'Chase'],
                  ] as [CameraShakePreset, string][]
                ).map(([sid, label]) => (
                  <button
                    key={sid}
                    onClick={() => onCameraStudioChange({ ...cameraStudio, shakePreset: sid })}
                    className={`min-h-[30px] px-1.5 rounded-lg text-[11px] font-semibold border transition-colors ${
                      cameraStudio.shakePreset === sid
                        ? 'bg-rose-500/25 border-rose-400 text-rose-200'
                        : 'bg-[#05070c]/25 border-white/10 neon-ui opacity-75'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {cameraStudio.shakePreset !== 'off' && (
                <SliderRow
                  label="Shake Intensity"
                  value={cameraStudio.shakeIntensity}
                  min={0.1}
                  max={2.0}
                  step={0.05}
                  unit="x"
                  rose
                  onChange={onShakeIntensity}
                />
              )}
            </div>

            <div className="grid grid-cols-6 gap-1.5">
              {CAMERA_PRESETS.map(([presetId, label]) => (
                <button
                  key={presetId}
                  onClick={() => onSelectCameraPreset(presetId)}
                  className="min-h-[34px] px-2 rounded-lg bg-[#05070c]/20 border border-white/15 hover:border-cyan-400/45 text-[11px] font-medium neon-ui whitespace-nowrap"
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Slide-Down 4: Pose & Bones */}
      <div className="bg-[#05070c]/20 rounded-xl border border-white/15 overflow-hidden">
        <button
          onClick={() => toggleSection('pose')}
          className="w-full min-h-[40px] px-3 py-2 flex items-center justify-between text-left hover:bg-cyan-500/10 transition-colors"
        >
          <span className="text-xs font-semibold neon-cyan">Pose &amp; Bones (.VPD)</span>
          {openSection === 'pose' ? (
            <ChevronUp className="w-4 h-4 neon-cyan" />
          ) : (
            <ChevronDown className="w-4 h-4 neon-cyan" />
          )}
        </button>

        {openSection === 'pose' && (
          <div className="px-3 pb-3 pt-2 border-t border-white/10 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-1.5">
                {POSE_PRESETS.map(([id, label]) => (
                  <button
                    key={id}
                    onClick={() => onApplyPosePreset(id)}
                    className="min-h-[34px] px-2.5 rounded-lg bg-[#05070c]/20 border border-white/15 hover:border-cyan-400/45 text-xs font-medium neon-ui"
                  >
                    {label}
                  </button>
                ))}
                <button
                  onClick={onResetPose}
                  className="min-h-[34px] px-2.5 rounded-lg bg-rose-500/15 border border-rose-400/40 neon-pink text-xs font-medium flex items-center gap-1"
                >
                  <RotateCcw className="w-3.5 h-3.5" /> Reset
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <label className="min-h-[34px] px-2.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/45 text-xs font-semibold neon-cyan flex items-center gap-1 cursor-pointer">
                  <span>Import .VPD</span>
                  <input
                    type="file"
                    accept=".vpd,.zip"
                    onChange={(e) => {
                      if (e.target.files?.length) onImportVPDPose(e.target.files);
                      e.target.value = '';
                    }}
                    className="sr-only"
                  />
                </label>
                <button
                  onClick={onExportVPDPose}
                  className="min-h-[34px] px-2.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/45 text-xs font-semibold neon-amber flex items-center gap-1"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export .VPD</span>
                </button>
                <button
                  onClick={onToggleSkeleton}
                  className={`min-h-[34px] px-2.5 rounded-lg text-xs font-medium border flex items-center gap-1.5 ${
                    showSkeleton
                      ? 'bg-cyan-500/20 border-cyan-400/60 neon-cyan'
                      : 'bg-[#05070c]/20 border-white/15 neon-ui'
                  }`}
                >
                  <Sliders className="w-3.5 h-3.5" /> Bones
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="bg-[#05070c]/20 p-2.5 rounded-xl border border-white/10 space-y-2">
                <input
                  type="text"
                  value={boneQuery}
                  onChange={(e) => setBoneQuery(e.target.value)}
                  placeholder="Search bones in English (Breast, Glute, Waist, Head)..."
                  className="w-full px-3 py-1.5 rounded-lg bg-[#05070c]/20 border border-cyan-400/30 text-xs neon-ui placeholder-cyan-200/45 focus:outline-none focus:border-cyan-400"
                />
                <div className="flex flex-wrap gap-1 max-h-24 overflow-y-auto studio-scroll">
                  {filteredBones.map((b) => (
                    <button
                      key={b.raw}
                      onClick={() => onSelectBone(b.raw)}
                      className={`px-2 py-1 rounded text-[11px] font-medium border ${
                        selectedBone === b.raw
                          ? 'bg-cyan-500/20 border-cyan-400/60 neon-cyan'
                          : 'bg-[#05070c]/20 border-white/15 neon-ui hover:border-cyan-400/40'
                      }`}
                    >
                      {b.en}
                    </button>
                  ))}
                </div>
              </div>

              <div
                className={`bg-[#05070c]/20 p-2.5 rounded-xl border ${
                  poseLocked ? 'border-white/10' : 'border-amber-400/50'
                } space-y-2`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-semibold neon-ui truncate">
                    Bone: <span className="neon-cyan">{selectedBoneLabel}</span>
                  </div>
                  <button
                    onClick={onTogglePoseLock}
                    className={`min-h-[24px] px-2 rounded-md text-[10px] font-semibold border flex items-center gap-1 shrink-0 ${
                      poseLocked
                        ? 'bg-cyan-500/15 border-cyan-400/40 neon-cyan'
                        : 'bg-amber-500/20 border-amber-400/60 neon-amber'
                    }`}
                  >
                    {poseLocked ? <Lock className="w-2.5 h-2.5" /> : <Unlock className="w-2.5 h-2.5" />}
                    <span>{poseLocked ? 'Locked' : 'Unlocked'}</span>
                  </button>
                </div>
                <div className={`space-y-2 ${poseLocked ? 'pointer-events-none opacity-65' : ''}`}>
                  <SliderRow
                    label="Rotate X (Pitch)"
                    value={Math.round((boneOffset.rx * 180) / Math.PI)}
                    min={-120}
                    max={120}
                    step={1}
                    unit="°"
                    locked={poseLocked}
                    onChange={onBonePitch}
                  />
                  <SliderRow
                    label="Rotate Y (Yaw)"
                    value={Math.round((boneOffset.ry * 180) / Math.PI)}
                    min={-120}
                    max={120}
                    step={1}
                    unit="°"
                    locked={poseLocked}
                    onChange={onBoneYaw}
                  />
                  <SliderRow
                    label="Rotate Z (Roll)"
                    value={Math.round((boneOffset.rz * 180) / Math.PI)}
                    min={-120}
                    max={120}
                    step={1}
                    unit="°"
                    locked={poseLocked}
                    onChange={onBoneRoll}
                  />
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Slide-Down 5: Facial Morphs */}
      {morphItems.length > 0 && (
        <div className="bg-[#05070c]/20 rounded-xl border border-white/15 overflow-hidden">
          <button
            onClick={() => toggleSection('morphs')}
            className="w-full min-h-[40px] px-3 py-2 flex items-center justify-between text-left hover:bg-cyan-500/10 transition-colors"
          >
            <span className="text-xs font-semibold neon-pink">Facial Expressions</span>
            {openSection === 'morphs' ? (
              <ChevronUp className="w-4 h-4 neon-pink" />
            ) : (
              <ChevronDown className="w-4 h-4 neon-pink" />
            )}
          </button>

          {openSection === 'morphs' && (
            <div className="px-3 pb-3 pt-2 border-t border-white/10 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-white/60">
                  Unlock sliders to adjust facial expressions.
                </span>
                <button
                  onClick={onToggleMorphsLock}
                  className={`min-h-[26px] px-2.5 rounded-lg text-[11px] font-semibold border flex items-center gap-1 shrink-0 ${
                    morphsLocked
                      ? 'bg-rose-500/15 border-rose-400/40 neon-pink'
                      : 'bg-amber-500/20 border-amber-400/60 neon-amber'
                  }`}
                >
                  {morphsLocked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                  <span>{morphsLocked ? 'Locked' : 'Unlocked'}</span>
                </button>
              </div>
              <div className={`grid grid-cols-1 sm:grid-cols-2 gap-2 ${morphsLocked ? 'pointer-events-none opacity-65' : ''}`}>
                {morphItems.map((m) => (
                  <MorphSliderItem
                    key={m.raw}
                    morphName={m.raw}
                    label={m.label}
                    value={morphValues[m.raw] ?? 0}
                    locked={morphsLocked}
                    onMorphChange={onMorphChange}
                  />
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
});

const MorphSliderItem: React.FC<{
  morphName: string;
  label: string;
  value: number;
  locked: boolean;
  onMorphChange: (name: string, val: number) => void;
}> = React.memo(({ morphName, label, value, locked, onMorphChange }) => {
  const handleChange = useCallback((v: number) => onMorphChange(morphName, v), [morphName, onMorphChange]);
  return (
    <SliderRow
      label={label}
      value={value}
      min={0}
      max={1}
      step={0.05}
      rose
      locked={locked}
      onChange={handleChange}
    />
  );
});
