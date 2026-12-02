import React from 'react';
import { Box, Music, Plus, Trash2, Users, Video } from 'lucide-react';
import {
  BuiltinMotionPreset,
  CachedAssetEntry,
  ImportedAudioTrack,
  ParsedVMD,
  SceneCharacterSummary,
} from '../../types';
import { translateMMDName } from '../../mmd/AutoTranslator';

export interface ImportTabProps {
  cast: SceneCharacterSummary[];
  activeCharacterId: string;
  importMode: 'replace' | 'add';
  activeBuiltinModel: 'aria_idol' | 'luna_cyber' | 'custom';
  activeVMD: ParsedVMD | null;
  audioTrack: ImportedAudioTrack | null;
  audioVolume: number;
  importStatus: string;
  cachedAssets: CachedAssetEntry[];
  onImportModeChange: (mode: 'replace' | 'add') => void;
  onUploadFiles: (files: FileList | File[]) => void;
  onSelectBuiltinModel: (v: 'aria_idol' | 'luna_cyber') => void;
  onAddBuiltinModel: (v: 'aria_idol' | 'luna_cyber') => void;
  onSelectBuiltinVMD: (preset: BuiltinMotionPreset) => void;
  onClearVMD: () => void;
  onSelectCharacter: (id: string) => void;
  onRemoveCharacter: (id: string) => void;
  onVolumeChange: (v: number) => void;
  onLoadCachedAsset: (entry: CachedAssetEntry) => void;
  onDeleteCachedAsset: (id: string) => void;
}

export const ImportTab: React.FC<ImportTabProps> = React.memo((props) => {
  const {
    cast,
    activeCharacterId,
    importMode,
    activeBuiltinModel,
    activeVMD,
    audioTrack,
    audioVolume,
    importStatus,
    cachedAssets,
    onImportModeChange,
    onUploadFiles,
    onSelectBuiltinModel,
    onAddBuiltinModel,
    onSelectBuiltinVMD,
    onClearVMD,
    onSelectCharacter,
    onRemoveCharacter,
    onVolumeChange,
    onLoadCachedAsset,
    onDeleteCachedAsset,
  } = props;

  return (
    <div className="space-y-3">
      {/* Multi-Model Load Mode Switch */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-[#05070c]/25 px-3 py-2 rounded-xl border border-cyan-400/25">
        <div className="flex items-center gap-2 text-xs neon-cyan font-medium">
          <Users className="w-4 h-4 shrink-0" />
          <span>Stage Models ({cast.length})</span>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => onImportModeChange('replace')}
            className={`min-h-[32px] px-2.5 rounded-lg text-[11px] font-semibold border whitespace-nowrap ${
              importMode === 'replace'
                ? 'bg-cyan-500/20 border-cyan-400/60 neon-cyan'
                : 'bg-[#05070c]/20 border-white/15 neon-ui opacity-75'
            }`}
          >
            Replace Selected
          </button>
          <button
            onClick={() => onImportModeChange('add')}
            className={`min-h-[32px] px-2.5 rounded-lg text-[11px] font-semibold border flex items-center gap-1 whitespace-nowrap ${
              importMode === 'add'
                ? 'bg-rose-500/20 border-rose-400/60 neon-pink'
                : 'bg-[#05070c]/20 border-white/15 neon-ui opacity-75'
            }`}
          >
            <Plus className="w-3 h-3" />
            <span>Add to Scene</span>
          </button>
        </div>
      </div>

      {/* Explicit One-Tap Import Buttons */}
      <div className="grid grid-cols-3 gap-2">
        <label className="min-h-[46px] px-2.5 py-2 rounded-xl bg-[#05070c]/25 hover:bg-cyan-500/15 border border-cyan-400/35 flex items-center justify-center gap-2 cursor-pointer text-xs font-semibold neon-cyan text-center transition-colors">
          <Box className="w-4 h-4 shrink-0" />
          <span className="truncate">
            {importMode === 'add' ? '+ Add (.pmx/.vrm)' : 'Model (.pmx/.vrm)'}
          </span>
          <input
            type="file"
            multiple
            accept=".pmx,.pmd,.vrm,.zip,.png,.jpg,.jpeg,.webp,.bmp,.tga"
            onChange={(e) => {
              if (e.target.files?.length) onUploadFiles(e.target.files);
              e.target.value = '';
            }}
            className="sr-only"
          />
        </label>

        <label className="min-h-[46px] px-2.5 py-2 rounded-xl bg-[#05070c]/25 hover:bg-rose-500/15 border border-rose-400/35 flex items-center justify-center gap-2 cursor-pointer text-xs font-semibold neon-pink text-center transition-colors">
          <Video className="w-4 h-4 shrink-0" />
          <span className="truncate">Motion / Pose (.vmd/.vpd)</span>
          <input
            type="file"
            multiple
            accept=".vmd,.vpd,.zip"
            onChange={(e) => {
              if (e.target.files?.length) onUploadFiles(e.target.files);
              e.target.value = '';
            }}
            className="sr-only"
          />
        </label>

        <label className="min-h-[46px] px-2.5 py-2 rounded-xl bg-[#05070c]/25 hover:bg-amber-500/15 border border-amber-400/35 flex items-center justify-center gap-2 cursor-pointer text-xs font-semibold neon-amber text-center transition-colors">
          <Music className="w-4 h-4 shrink-0" />
          <span className="truncate">Import Audio (.mp3)</span>
          <input
            type="file"
            accept=".mp3,.wav,.ogg,.m4a,.aac"
            onChange={(e) => {
              if (e.target.files?.length) onUploadFiles(e.target.files);
              e.target.value = '';
            }}
            className="sr-only"
          />
        </label>
      </div>

      {/* Built-In Studio Models + Quick +Add */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div className="space-y-2 bg-[#05070c]/25 p-3 rounded-xl border border-white/15">
          <div className="text-xs font-medium neon-cyan">Built-In Studio Models</div>
          <div className="grid grid-cols-2 gap-2">
            <div className="flex gap-1">
              <button
                onClick={() => onSelectBuiltinModel('aria_idol')}
                className={`flex-1 min-h-[38px] px-2.5 rounded-lg text-xs font-semibold text-left truncate border transition-colors ${
                  activeBuiltinModel === 'aria_idol'
                    ? 'bg-cyan-500/20 border-cyan-400/60 neon-cyan'
                    : 'bg-[#05070c]/20 border-white/15 neon-ui hover:border-cyan-400/35'
                }`}
              >
                Aria
              </button>
              <button
                onClick={() => onAddBuiltinModel('aria_idol')}
                title="Add another Aria to stage"
                className="min-h-[38px] px-2 rounded-lg bg-rose-500/15 border border-rose-400/40 neon-pink text-xs font-semibold flex items-center gap-0.5 shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add</span>
              </button>
            </div>

            <div className="flex gap-1">
              <button
                onClick={() => onSelectBuiltinModel('luna_cyber')}
                className={`flex-1 min-h-[38px] px-2.5 rounded-lg text-xs font-semibold text-left truncate border transition-colors ${
                  activeBuiltinModel === 'luna_cyber'
                    ? 'bg-cyan-500/20 border-cyan-400/60 neon-cyan'
                    : 'bg-[#05070c]/20 border-white/15 neon-ui hover:border-cyan-400/35'
                }`}
              >
                Luna
              </button>
              <button
                onClick={() => onAddBuiltinModel('luna_cyber')}
                title="Add Luna to stage"
                className="min-h-[38px] px-2 rounded-lg bg-rose-500/15 border border-rose-400/40 neon-pink text-xs font-semibold flex items-center gap-0.5 shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add</span>
              </button>
            </div>
          </div>
        </div>

        <div className="space-y-2 bg-[#05070c]/25 p-3 rounded-xl border border-white/15">
          <div className="flex items-center justify-between text-xs neon-pink">
            <span className="truncate">
              Motion: {activeVMD ? translateMMDName(activeVMD.name, 'Motion') : 'None'}
            </span>
            {activeVMD && (
              <button onClick={onClearVMD} className="neon-pink underline shrink-0 ml-2">
                Stop
              </button>
            )}
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              onClick={() => onSelectBuiltinVMD('model_walk')}
              className={`min-h-[38px] px-2 rounded-lg text-xs font-medium truncate border ${
                activeVMD?.id === 'builtin_model_walk'
                  ? 'bg-rose-500/20 border-rose-400/60 neon-pink'
                  : 'bg-[#05070c]/20 border-white/15 neon-ui hover:border-rose-400/35'
              }`}
            >
              Model Walk
            </button>
            <button
              onClick={() => onSelectBuiltinVMD('twerk')}
              className={`min-h-[38px] px-2 rounded-lg text-xs font-medium truncate border ${
                activeVMD?.id === 'builtin_twerk'
                  ? 'bg-rose-500/20 border-rose-400/60 neon-pink'
                  : 'bg-[#05070c]/20 border-white/15 neon-ui hover:border-rose-400/35'
              }`}
            >
              Twerk
            </button>
          </div>
        </div>
      </div>

      {/* Active Stage Cast List */}
      {cast.length > 0 && (
        <div className="bg-[#05070c]/25 p-2.5 rounded-xl border border-white/15 space-y-1.5">
          <div className="text-[11px] font-medium neon-cyan">Models Currently on Stage</div>
          <div className="flex flex-wrap gap-1.5">
            {cast.map((c, idx) => {
              const isSelected = c.id === activeCharacterId;
              return (
                <div
                  key={c.id}
                  className={`flex items-center gap-1 rounded-lg border px-2 py-1 ${
                    isSelected
                      ? 'bg-cyan-500/20 border-cyan-400/60'
                      : 'bg-[#05070c]/20 border-white/15'
                  }`}
                >
                  <button
                    onClick={() => onSelectCharacter(c.id)}
                    className={`text-xs font-medium truncate max-w-[140px] ${
                      isSelected ? 'neon-cyan' : 'neon-ui'
                    }`}
                  >
                    #{idx + 1} {c.name}
                  </button>
                  {cast.length > 1 && (
                    <button
                      onClick={() => onRemoveCharacter(c.id)}
                      aria-label={`Remove ${c.name}`}
                      className="p-0.5 neon-pink hover:opacity-100 opacity-80"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 bg-[#05070c]/25 px-3 py-2 rounded-xl border border-white/15">
        <div className="flex items-center gap-2 min-w-0">
          <Music className="w-4 h-4 neon-cyan shrink-0" />
          <span className="text-xs neon-ui truncate">
            {audioTrack ? `Audio: ${audioTrack.name}` : 'Audio: Offline Studio Beat'}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-[11px] neon-cyan">Vol</span>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={audioVolume}
            onChange={(e) => onVolumeChange(parseFloat(e.target.value))}
            className="studio-slider w-24"
          />
        </div>
      </div>

      {importStatus && (
        <div className="text-xs neon-cyan bg-[#05070c]/25 border border-cyan-400/35 rounded-lg px-3 py-2">
          {importStatus}
        </div>
      )}

      {cachedAssets.length > 0 && (
        <div className="space-y-1.5">
          <div className="text-xs font-medium neon-cyan">Offline Saved Library (Instant Load)</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
            {cachedAssets.map((item) => (
              <div
                key={item.id}
                className="flex items-center justify-between gap-2 bg-[#05070c]/25 px-3 py-2 rounded-lg border border-white/15"
              >
                <button
                  onClick={() => onLoadCachedAsset(item)}
                  className="flex-1 text-left min-w-0"
                >
                  <div className="text-xs font-medium neon-ui truncate">
                    {translateMMDName(item.name, item.kind)}
                  </div>
                  <div className="text-[11px] neon-cyan opacity-80 font-mono-tabular">
                    {item.kind.toUpperCase()} · {(item.sizeBytes / (1024 * 1024)).toFixed(2)} MB
                  </div>
                </button>
                <button
                  onClick={() => onDeleteCachedAsset(item.id)}
                  aria-label={`Delete ${item.name}`}
                  className="min-w-[36px] min-h-[36px] flex items-center justify-center neon-pink"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
});
