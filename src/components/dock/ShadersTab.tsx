import React, { useCallback, useRef } from 'react';
import { Check, Lock, RotateCcw, Sparkles, Sun, Unlock } from 'lucide-react';
import { ShaderId, ShaderParams, StageBackdrop, TriLightingConfig, TriLightingPreset } from '../../types';
import { SHADER_PRESETS } from '../../mmd/ShaderLibrary';
import { TRI_LIGHTING_PRESETS } from '../../mmd/MMDStageEngine';
import { SliderRow } from './SliderRow';

export interface ShadersTabProps {
  shaderId: ShaderId;
  shaderParams: ShaderParams;
  backdrop: StageBackdrop;
  stageNeonColor?: string;
  stageFloorFog?: boolean;
  triLighting: TriLightingConfig;
  locked: boolean;
  onToggleLock: () => void;
  onSelectShader: (id: ShaderId) => void;
  onShaderChange: (id: ShaderId, params: ShaderParams) => void;
  onResetShader: (id: ShaderId) => void;
  onBackdropChange: (b: StageBackdrop) => void;
  onStageNeonColorChange?: (c: string) => void;
  onToggleStageFloorFog?: () => void;
  onTriLightingChange: (cfg: TriLightingConfig) => void;
}

export interface StagePresetInfo {
  id: StageBackdrop;
  name: string;
  badge: string;
  desc: string;
  icon: string;
  swatch: string;
}

export const STAGE_PRESETS: StagePresetInfo[] = [
  {
    id: 'vanilla_normal',
    name: 'Love Neon',
    badge: 'Crimson · Rose',
    desc: 'Night spotlight stage with glowing crimson-pink hearts, kawaii neon road lamps & lounge benches.',
    icon: '💖',
    swatch: '#ff0a5c',
  },
  {
    id: 'sakura_dream',
    name: 'Sakura Neon',
    badge: 'Blossom · Vivid',
    desc: 'Rich cherry-blossom night stage with neon petal outlines, kawaii lamps & glowing beam pools.',
    icon: '🌸',
    swatch: '#ff2e9e',
  },
  {
    id: 'butterfly_fairy',
    name: 'Fairy Butterfly',
    badge: 'Lavender · Magic',
    desc: 'Lavender night stage with violet-pink butterflies, kawaii neon lamps & spotlight beams.',
    icon: '🦋',
    swatch: '#c45eff',
  },
  {
    id: 'crystal_prism',
    name: 'Crystal Prism',
    badge: 'Ice · Holo',
    desc: 'Ice-holo night stage with cyan-pink crystal outlines, kawaii neon lamps & glow pools.',
    icon: '💎',
    swatch: '#4ee8ff',
  },
  {
    id: 'nothing_at_all',
    name: 'Nothing At All',
    badge: 'Void · Clean',
    desc: 'Zero floor, zero particles, clean empty backdrop for pure character focus.',
    icon: '🌌',
    swatch: '#0a0a0f',
  },
];

export const ShadersTab: React.FC<ShadersTabProps> = React.memo((props) => {
  const {
    shaderId,
    shaderParams,
    backdrop,
    stageFloorFog = true,
    triLighting,
    locked,
    onToggleLock,
    onSelectShader,
    onShaderChange,
    onResetShader,
    onBackdropChange,
    onToggleStageFloorFog,
    onTriLightingChange,
  } = props;

  const stateRef = useRef({ shaderId, shaderParams, triLighting });
  stateRef.current = { shaderId, shaderParams, triLighting };

  const updateField = useCallback(
    <K extends keyof ShaderParams>(key: K, val: ShaderParams[K]) => {
      const cur = stateRef.current;
      onShaderChange(cur.shaderId, { ...cur.shaderParams, [key]: val });
    },
    [onShaderChange]
  );

  const updateTriField = useCallback(
    <K extends keyof TriLightingConfig>(key: K, val: TriLightingConfig[K]) => {
      onTriLightingChange({
        ...stateRef.current.triLighting,
        preset: 'custom',
        [key]: val,
      });
    },
    [onTriLightingChange]
  );

  const onMetallic = useCallback((v: number) => updateField('metallic', v), [updateField]);
  const onGloss = useCallback((v: number) => updateField('glossiness', v), [updateField]);
  const onSpec = useCallback((v: number) => updateField('specularIntensity', v), [updateField]);
  const onRim = useCallback((v: number) => updateField('rimIntensity', v), [updateField]);
  const onToonSteps = useCallback((v: number) => updateField('toonSteps', v), [updateField]);
  const onToonSoft = useCallback((v: number) => updateField('toonSoftness', v), [updateField]);
  const onShadowDepth = useCallback((v: number) => updateField('shadowDepth', v), [updateField]);
  const onAnimeWarmth = useCallback((v: number) => updateField('animeWarmth', v), [updateField]);
  const onAnimeHairSpec = useCallback((v: number) => updateField('animeHairSpec', v), [updateField]);
  const onDlssSharp = useCallback((v: number) => updateField('dlssSharpness', v), [updateField]);
  const onDlssClarity = useCallback((v: number) => updateField('dlssClarity', v), [updateField]);
  const onDlssSkinGlow = useCallback((v: number) => updateField('dlssSkinGlow', v), [updateField]);
  const onSaturation = useCallback((v: number) => updateField('saturation', v), [updateField]);
  const onContrast = useCallback((v: number) => updateField('contrast', v), [updateField]);
  const onLightAzimuth = useCallback((v: number) => updateField('lightAzimuth', v), [updateField]);
  const onKeyInt = useCallback((v: number) => updateTriField('keyIntensity', v), [updateTriField]);
  const onKeyElev = useCallback((v: number) => updateTriField('keyElevation', v), [updateTriField]);
  const onFillInt = useCallback((v: number) => updateTriField('fillIntensity', v), [updateTriField]);
  const onRimTriInt = useCallback((v: number) => updateTriField('rimIntensity', v), [updateTriField]);
  const onFlatticeToggle = useCallback(() => {
    const cur = stateRef.current;
    onShaderChange(cur.shaderId, {
      ...cur.shaderParams,
      flatticeEnabled: cur.shaderParams.flatticeEnabled !== true,
    });
  }, [onShaderChange]);
  const onFlattStrength = useCallback((v: number) => updateField('flatticeStrength', v), [updateField]);
  const onFlattFalloff = useCallback((v: number) => updateField('flatticeFalloff', v), [updateField]);

  const activePresetName = SHADER_PRESETS.find((s) => s.id === shaderId)?.name;

  return (
    <div className="space-y-3">
      {/* 4 Shader Presets Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {SHADER_PRESETS.map((preset) => {
          const isSelected = shaderId === preset.id;
          return (
            <button
              key={preset.id}
              onClick={() => onSelectShader(preset.id)}
              className={`p-2.5 rounded-xl text-left border transition-colors flex flex-col justify-between gap-1.5 ${
                isSelected
                  ? 'bg-gradient-to-br from-cyan-500/20 to-blue-600/25 border-cyan-400 shadow-md ring-1 ring-cyan-400/50'
                  : 'bg-[#05070c]/25 border-white/10 hover:border-white/25'
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: preset.swatch }}
                  />
                  <span className={`text-xs font-bold truncate ${isSelected ? 'text-cyan-200' : 'text-white'}`}>
                    {preset.name}
                  </span>
                </div>
                {isSelected && <Check className="w-3.5 h-3.5 text-cyan-300 shrink-0" />}
              </div>
              <div className="text-[10px] font-semibold tracking-wider uppercase text-cyan-300/85">
                {preset.badge}
              </div>
              <div className="text-[10px] text-white/60 leading-snug line-clamp-2">{preset.summary}</div>
            </button>
          );
        })}
      </div>

      {/* Per-Shader Independent Settings */}
      <div
        className={`bg-[#05070c]/20 p-3 rounded-xl border ${
          locked ? 'border-white/15' : 'border-amber-400/60'
        } space-y-2.5`}
      >
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="text-xs font-bold text-cyan-200">{activePresetName} Settings</div>
            <div className="text-[11px] text-white/60">
              Independent settings saved separately for each shader.
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              onClick={onToggleLock}
              className={`min-h-[28px] px-2.5 rounded-lg text-[11px] font-semibold border flex items-center gap-1 ${
                locked
                  ? 'bg-cyan-500/15 border-cyan-400/40 neon-cyan'
                  : 'bg-amber-500/20 border-amber-400/60 neon-amber'
              }`}
            >
              {locked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
              <span>{locked ? 'Locked' : 'Unlocked'}</span>
            </button>
            <button
              onClick={() => onResetShader(shaderId)}
              className="min-h-[28px] px-2 rounded-lg bg-[#05070c]/25 border border-white/15 hover:border-cyan-400/45 text-[11px] font-medium neon-cyan shrink-0 flex items-center gap-1"
              title="Reset current shader settings to default"
            >
              <RotateCcw className="w-3 h-3" />
            </button>
          </div>
        </div>

        <div className={`grid grid-cols-1 md:grid-cols-2 gap-3 ${locked ? 'pointer-events-none opacity-65' : ''}`}>
          {/* Left Column: Shader-Specific Core Parameters */}
          <div className="space-y-2">
            {shaderId === 'metallic' && (
              <>
                <SliderRow
                  label="Metallic Reflectivity"
                  description="Controls chrome mirror response and metallic tint."
                  value={shaderParams.metallic}
                  min={0}
                  max={1.0}
                  step={0.02}
                  locked={locked}
                  onChange={onMetallic}
                />
                <SliderRow
                  label="Surface Gloss"
                  description="Smoothness of metal highlights and environment sheen."
                  value={shaderParams.glossiness}
                  min={0}
                  max={1.0}
                  step={0.02}
                  locked={locked}
                  onChange={onGloss}
                />
                <SliderRow
                  label="Specular Strength"
                  description="Brightness of GGX metallic reflections."
                  value={shaderParams.specularIntensity}
                  min={0.2}
                  max={2.2}
                  step={0.05}
                  locked={locked}
                  onChange={onSpec}
                />
                <SliderRow
                  label="Fresnel Rim"
                  description="Edge reflectivity along silhouette angles."
                  value={shaderParams.rimIntensity}
                  min={0}
                  max={1.5}
                  step={0.02}
                  locked={locked}
                  onChange={onRim}
                />
              </>
            )}

            {shaderId === 'toon' && (
              <>
                <SliderRow
                  label="Cel Shade Bands"
                  description="Number of discrete anime cel shading steps."
                  value={shaderParams.toonSteps}
                  min={2}
                  max={5}
                  step={1}
                  locked={locked}
                  onChange={onToonSteps}
                />
                <SliderRow
                  label="Band Edge Softness"
                  description="Sharp ink cut vs feathered transition between cel bands."
                  value={shaderParams.toonSoftness}
                  min={0.01}
                  max={0.25}
                  step={0.01}
                  locked={locked}
                  onChange={onToonSoft}
                />
                <SliderRow
                  label="Shadow Depth"
                  description="Richness of shaded cel zones."
                  value={shaderParams.shadowDepth}
                  min={0.5}
                  max={2.0}
                  step={0.05}
                  locked={locked}
                  onChange={onShadowDepth}
                />
                <SliderRow
                  label="Specular Cut Gloss"
                  description="Tightness of stylized cel specular shape."
                  value={shaderParams.glossiness}
                  min={0}
                  max={1.0}
                  step={0.02}
                  locked={locked}
                  onChange={onGloss}
                />
                <SliderRow
                  label="Specular Strength"
                  description="Brightness of cel specular cut."
                  value={shaderParams.specularIntensity}
                  min={0}
                  max={2.0}
                  step={0.05}
                  locked={locked}
                  onChange={onSpec}
                />
              </>
            )}

            {shaderId === 'simple_anime' && (
              <>
                <SliderRow
                  label="Warm Skin & Fill"
                  description="Soft warm blush shadow lift for clean anime skin."
                  value={shaderParams.animeWarmth}
                  min={0}
                  max={1.5}
                  step={0.05}
                  rose
                  locked={locked}
                  onChange={onAnimeWarmth}
                />
                <SliderRow
                  label="Anime Hair / Cloth Specular"
                  description="Anisotropic anime sheen ribbon along hair & fabric."
                  value={shaderParams.animeHairSpec}
                  min={0}
                  max={1.8}
                  step={0.05}
                  locked={locked}
                  onChange={onAnimeHairSpec}
                />
                <SliderRow
                  label="Highlight Gloss"
                  description="Focus width of the anime highlight arc."
                  value={shaderParams.glossiness}
                  min={0}
                  max={1.0}
                  step={0.02}
                  locked={locked}
                  onChange={onGloss}
                />
                <SliderRow
                  label="Specular Strength"
                  description="Overall intensity of anime highlight sheen."
                  value={shaderParams.specularIntensity}
                  min={0}
                  max={2.0}
                  step={0.05}
                  locked={locked}
                  onChange={onSpec}
                />
              </>
            )}

            {shaderId === 'dlss5' && (
              <>
                <SliderRow
                  label="DLSS5 Edge Sharpness"
                  description="Micro-detail texture & edge reconstruction crispness."
                  value={shaderParams.dlssSharpness}
                  min={0}
                  max={1.5}
                  step={0.05}
                  locked={locked}
                  onChange={onDlssSharp}
                />
                <SliderRow
                  label="Neural Micro-Clarity"
                  description="Enhances local surface curvature and fine relief."
                  value={shaderParams.dlssClarity}
                  min={0}
                  max={1.5}
                  step={0.05}
                  locked={locked}
                  onChange={onDlssClarity}
                />
                <SliderRow
                  label="Dermal Skin Glow"
                  description="Subtle warm light scatter along skin shadow edges."
                  value={shaderParams.dlssSkinGlow}
                  min={0}
                  max={1.5}
                  step={0.05}
                  rose
                  locked={locked}
                  onChange={onDlssSkinGlow}
                />
                <SliderRow
                  label="Polish Gloss"
                  description="Dual-lobe specular crispness on skin and outfit."
                  value={shaderParams.glossiness}
                  min={0}
                  max={1.0}
                  step={0.02}
                  locked={locked}
                  onChange={onGloss}
                />
                <SliderRow
                  label="Specular Strength"
                  description="Intensity of micro-surface glints & highlights."
                  value={shaderParams.specularIntensity}
                  min={0.2}
                  max={2.0}
                  step={0.05}
                  locked={locked}
                  onChange={onSpec}
                />
              </>
            )}
          </div>

          {/* Right Column: Rim, Color & Key Light Controls */}
          <div className="space-y-2">
            {shaderId !== 'metallic' && (
              <SliderRow
                label={
                  shaderId === 'toon'
                    ? 'Ink Rim Edge'
                    : shaderId === 'simple_anime'
                    ? 'Soft Rim Halo'
                    : 'Crisp Rim'
                }
                description="Silhouette separation & edge rim glow."
                value={shaderParams.rimIntensity}
                min={0}
                max={1.5}
                step={0.02}
                locked={locked}
                onChange={onRim}
              />
            )}

            <SliderRow
              label="Texture Saturation"
              description="Natural color vibrance without clipping highlights."
              value={shaderParams.saturation}
              min={0.5}
              max={2.2}
              step={0.04}
              locked={locked}
              onChange={onSaturation}
            />

            <SliderRow
              label="Filmic Contrast"
              description="Rich tonal shadow-to-highlight separation."
              value={shaderParams.contrast}
              min={0.8}
              max={1.6}
              step={0.02}
              locked={locked}
              onChange={onContrast}
            />

            <SliderRow
              label="Light Angle (Azimuth)"
              description="Rotates the key directional light around the character."
              value={shaderParams.lightAzimuth}
              min={-180}
              max={180}
              step={5}
              unit="°"
              locked={locked}
              onChange={onLightAzimuth}
            />

            {/* Stage Floor Neon Pattern Selector */}
            <div className="pt-3 border-t border-white/10 space-y-2">
              <div className="text-xs font-bold text-cyan-200">Stage Floor Neon Pattern</div>
              <div className="grid grid-cols-3 gap-1.5">
                {(['grid', 'hearts', 'stars'] as const).map((pat) => {
                  const active = (shaderParams.floorPattern || 'grid') === pat;
                  return (
                    <button
                      key={pat}
                      onClick={() => updateField('floorPattern', pat)}
                      className={`min-h-[32px] px-2 rounded-lg text-xs font-semibold border flex items-center justify-center gap-1 transition-colors ${
                        active
                          ? 'bg-cyan-500/25 border-cyan-400 text-cyan-200 shadow-sm'
                          : 'bg-[#05070c]/20 border-white/10 text-white/60 hover:text-white'
                      }`}
                    >
                      <span>{pat === 'grid' ? '🌐 Grid' : pat === 'hearts' ? '💖 Hearts' : '✨ Stars'}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

      </div>

      {/* Tri-Lighting Studio Rig (Key · Fill · Rim) */}
      <div className="bg-[#05070c]/25 p-3 rounded-xl border border-amber-400/25 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sun className="w-4 h-4 text-amber-300 shrink-0" />
            <div>
              <div className="text-xs font-bold text-amber-200">Tri-Lighting Studio (Key · Fill · Rim)</div>
              <div className="text-[11px] text-white/60">
                Cinema 3-point lighting synced into all 4 GPU shaders with zero extra shadow passes.
              </div>
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ['studio_neutral', 'Studio'],
                ['warm_idol', 'Warm Idol'],
                ['cyber_neon', 'Cyber Neon'],
                ['sunset_gold', 'Sunset Gold'],
              ] as [Exclude<TriLightingPreset, 'custom'>, string][]
            ).map(([pid, label]) => (
              <button
                key={pid}
                onClick={() => onTriLightingChange({ ...TRI_LIGHTING_PRESETS[pid] })}
                className={`min-h-[28px] px-2.5 rounded-lg text-[11px] font-semibold border transition-colors ${
                  triLighting.preset === pid
                    ? 'bg-amber-500/25 border-amber-400 text-amber-200'
                    : 'bg-[#05070c]/25 border-white/15 text-white/75 hover:border-amber-400/40'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className={`grid grid-cols-1 md:grid-cols-3 gap-2.5 ${locked ? 'pointer-events-none opacity-65' : ''}`}>
          {/* Key Light */}
          <div className="bg-[#05070c]/30 p-2.5 rounded-lg border border-white/10 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-amber-200">Key Light</span>
              <label className="relative w-6 h-5 rounded cursor-pointer border border-white/25 overflow-hidden">
                <input
                  type="color"
                  value={triLighting.keyColor}
                  onChange={(e) => updateTriField('keyColor', e.target.value)}
                  className="absolute -top-2 -left-2 w-10 h-10 opacity-0 cursor-pointer"
                />
                <div className="w-full h-full" style={{ backgroundColor: triLighting.keyColor }} />
              </label>
            </div>
            <SliderRow
              label="Intensity"
              value={triLighting.keyIntensity}
              min={0}
              max={2.0}
              step={0.05}
              unit="x"
              locked={locked}
              onChange={onKeyInt}
            />
            <SliderRow
              label="Elevation"
              value={triLighting.keyElevation}
              min={5}
              max={85}
              step={2}
              unit="°"
              locked={locked}
              onChange={onKeyElev}
            />
          </div>

          {/* Fill Light */}
          <div className="bg-[#05070c]/30 p-2.5 rounded-lg border border-white/10 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-cyan-200">Fill Light</span>
              <label className="relative w-6 h-5 rounded cursor-pointer border border-white/25 overflow-hidden">
                <input
                  type="color"
                  value={triLighting.fillColor}
                  onChange={(e) => updateTriField('fillColor', e.target.value)}
                  className="absolute -top-2 -left-2 w-10 h-10 opacity-0 cursor-pointer"
                />
                <div className="w-full h-full" style={{ backgroundColor: triLighting.fillColor }} />
              </label>
            </div>
            <SliderRow
              label="Fill Softness"
              value={triLighting.fillIntensity}
              min={0}
              max={1.5}
              step={0.04}
              unit="x"
              locked={locked}
              onChange={onFillInt}
            />
          </div>

          {/* Rim Light */}
          <div className="bg-[#05070c]/30 p-2.5 rounded-lg border border-white/10 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-fuchsia-200">Rim Backlight</span>
              <label className="relative w-6 h-5 rounded cursor-pointer border border-white/25 overflow-hidden">
                <input
                  type="color"
                  value={triLighting.rimColor}
                  onChange={(e) => updateTriField('rimColor', e.target.value)}
                  className="absolute -top-2 -left-2 w-10 h-10 opacity-0 cursor-pointer"
                />
                <div className="w-full h-full" style={{ backgroundColor: triLighting.rimColor }} />
              </label>
            </div>
            <SliderRow
              label="Rim Glow"
              value={triLighting.rimIntensity}
              min={0}
              max={1.5}
              step={0.04}
              rose
              locked={locked}
              onChange={onRimTriInt}
            />
          </div>
        </div>
      </div>

      {/* 3D Stage Changer & Lighting Environment */}
      <div className="bg-[#05070c]/25 p-3 rounded-xl border border-cyan-400/30 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-cyan-400 shrink-0" />
            <div>
              <div className="text-xs font-bold text-cyan-200">3D Stage Changer &amp; Environment</div>
              <div className="text-[11px] text-white/60">
                Switch stages instantly with zero FPS drops or lag.
              </div>
            </div>
          </div>
          <span className="text-[10px] font-mono-tabular font-semibold px-2 py-0.5 rounded bg-cyan-500/15 border border-cyan-400/30 text-cyan-300">
            60 FPS Locked
          </span>
        </div>

        {/* 6 Stage Presets Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {STAGE_PRESETS.map((stage) => {
            const isSelected = backdrop === stage.id;
            return (
              <button
                key={stage.id}
                onClick={() => onBackdropChange(stage.id)}
                className={`p-2.5 rounded-xl text-left border transition-all flex flex-col justify-between gap-1.5 ${
                  isSelected
                    ? 'bg-gradient-to-br from-cyan-500/25 to-blue-600/25 border-cyan-400 shadow-md ring-1 ring-cyan-400/50'
                    : 'bg-[#05070c]/25 border-white/10 hover:border-white/25 hover:bg-white/5'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="text-sm shrink-0">{stage.icon}</span>
                    <span className={`text-xs font-bold truncate ${isSelected ? 'text-cyan-200' : 'text-white'}`}>
                      {stage.name}
                    </span>
                  </div>
                  {isSelected && <Check className="w-3.5 h-3.5 text-cyan-300 shrink-0" />}
                </div>
                <div className="text-[10px] font-semibold tracking-wider uppercase text-cyan-300/80">
                  {stage.badge}
                </div>
                <div className="text-[10px] text-white/60 leading-snug line-clamp-2">
                  {stage.desc}
                </div>
              </button>
            );
          })}
        </div>

        {/* Experimental Zero-Lag Neon Floor Fog Toggle */}
        {backdrop !== 'nothing_at_all' && onToggleStageFloorFog && (
          <div className="pt-1 flex items-center justify-between gap-2 border-t border-white/10">
            <div className="min-w-0">
              <div className="text-[11px] font-semibold text-white">
                Experimental Neon Floor Fog
              </div>
              <div className="text-[10px] text-white/55">
                Slowly swirling themed mist around the stage &amp; neon pine trees (GPU shader, zero lag).
              </div>
            </div>
            <button
              onClick={onToggleStageFloorFog}
              className={`shrink-0 min-h-[28px] px-2.5 rounded-lg text-[11px] font-semibold border transition-colors ${
                stageFloorFog
                  ? 'bg-cyan-500/20 border-cyan-400/60 text-cyan-200'
                  : 'bg-[#05070c]/25 border-white/15 text-white/55'
              }`}
            >
              {stageFloorFog ? 'Floor Fog: ON' : 'Floor Fog: OFF'}
            </button>
          </div>
        )}
      </div>

      {/* Flattice Studio (2D Perspective Flattening) */}
      <div className="bg-[#05070c]/25 p-3 rounded-xl border border-fuchsia-400/30 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="text-xs font-bold text-fuchsia-300">Flattice Studio (2D Perspective Flattening)</div>
            <div className="text-[11px] text-white/60">
              Dillon Goo style stylized 2D projection &amp; depth flattening for anime 3D models.
            </div>
          </div>
          <button
            onClick={onFlatticeToggle}
            className={`min-h-[30px] px-3 rounded-lg text-xs font-semibold border ${
              shaderParams.flatticeEnabled === true
                ? 'bg-fuchsia-500/20 border-fuchsia-400/60 text-fuchsia-200'
                : 'bg-[#05070c]/20 border-white/15 text-white/50'
            }`}
          >
            {shaderParams.flatticeEnabled === true ? 'Flattice: ON' : 'Flattice: OFF'}
          </button>
        </div>

        {shaderParams.flatticeEnabled === true && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <SliderRow
              label="Flattening Strength"
              description="Intensity of 2D camera-facing perspective flattening."
              value={shaderParams.flatticeStrength ?? 0.35}
              min={0.0}
              max={1.5}
              step={0.05}
              unit="x"
              locked={locked}
              onChange={onFlattStrength}
            />
            <SliderRow
              label="Flattening Falloff"
              description="Radius gradient from model center where flattening applies."
              value={shaderParams.flatticeFalloff ?? 0.85}
              min={0.1}
              max={2.0}
              step={0.05}
              unit="x"
              locked={locked}
              onChange={onFlattFalloff}
            />
          </div>
        )}
      </div>
    </div>
  );
});
