import React, { useCallback, useRef } from 'react';
import { Check, Lock, Minus, Sparkles, Unlock } from 'lucide-react';
import { JellyPhysicsConfig, JigglePartToggles, TapJiggleZone } from '../../types';
import { DEFAULT_JIGGLE_PART_TOGGLES } from '../../mmd/JellyJiggleEngine';
import { SliderRow } from './SliderRow';

export interface PhysicsTabProps {
  jellyConfig: JellyPhysicsConfig;
  chestLocked: boolean;
  hipLocked: boolean;
  swayLocked: boolean;
  onToggleChestLock: () => void;
  onToggleHipLock: () => void;
  onToggleSwayLock: () => void;
  onJellyChange: (cfg: JellyPhysicsConfig) => void;
  onTriggerImpulse: (target: TapJiggleZone) => void;
}

const PART_OPTIONS: { key: keyof JigglePartToggles; label: string; tag: string; accent: 'rose' | 'amber' | 'cyan' }[] = [
  { key: 'boobs', label: 'Boobs', tag: 'Core', accent: 'rose' },
  { key: 'ass', label: 'Ass / Glutes', tag: 'Core', accent: 'rose' },
  { key: 'thighs', label: 'Thighs', tag: 'Flesh', accent: 'amber' },
  { key: 'belly', label: 'Belly / Waist', tag: 'Soft', accent: 'cyan' },
  { key: 'arms', label: 'Arms', tag: 'Limb', accent: 'cyan' },
  { key: 'hair', label: 'Hair & Ribbons', tag: 'Bone', accent: 'cyan' },
  { key: 'skirt', label: 'Skirt / Cloth', tag: 'Bone', accent: 'cyan' },
  { key: 'head', label: 'Head Sway', tag: 'Bone', accent: 'cyan' },
];

export const PhysicsTab: React.FC<PhysicsTabProps> = React.memo((props) => {
  const {
    jellyConfig,
    chestLocked,
    hipLocked,
    swayLocked,
    onToggleChestLock,
    onToggleHipLock,
    onToggleSwayLock,
    onJellyChange,
    onTriggerImpulse,
  } = props;

  const cfgRef = useRef(jellyConfig);
  cfgRef.current = jellyConfig;

  const updateField = useCallback(
    <K extends keyof JellyPhysicsConfig>(key: K, val: JellyPhysicsConfig[K]) => {
      onJellyChange({ ...cfgRef.current, [key]: val });
    },
    [onJellyChange]
  );

  const onChestAmp = useCallback((v: number) => updateField('chestAmplitude', v), [updateField]);
  const onChestFreq = useCallback((v: number) => updateField('chestFrequency', v), [updateField]);
  const onChestDamp = useCallback((v: number) => updateField('chestDamping', v), [updateField]);
  const onChestSoft = useCallback((v: number) => updateField('chestSoftness', v), [updateField]);

  const onHipAmp = useCallback((v: number) => updateField('hipAmplitude', v), [updateField]);
  const onHipFreq = useCallback((v: number) => updateField('hipFrequency', v), [updateField]);
  const onHipDamp = useCallback((v: number) => updateField('hipDamping', v), [updateField]);
  const onHipSoft = useCallback((v: number) => updateField('hipSoftness', v), [updateField]);

  const onThighAmp = useCallback((v: number) => updateField('thighAmplitude', v), [updateField]);
  const onCentrifugal = useCallback((v: number) => updateField('centrifugalWhip', v), [updateField]);
  const onGravity = useCallback((v: number) => updateField('gravity', v), [updateField]);
  const onHairSkirt = useCallback((v: number) => updateField('hairSkirtSway', v), [updateField]);
  const onWindStrength = useCallback((v: number) => updateField('windStrength', v), [updateField]);
  const onWindDirection = useCallback((v: number) => updateField('windDirection', v), [updateField]);
  const onClothFlutter = useCallback((v: number) => updateField('clothFlutter', v), [updateField]);

  const testChestAction = React.useMemo(
    () => ({ label: 'Test Jiggle', onClick: () => onTriggerImpulse('chest') }),
    [onTriggerImpulse]
  );
  const testHipsAction = React.useMemo(
    () => ({ label: 'Test Jiggle', onClick: () => onTriggerImpulse('hips') }),
    [onTriggerImpulse]
  );

  const showRippleSliders = jellyConfig.engineMode === 'experiment_v2' || jellyConfig.engineMode === 'zzz_impact';

  return (
    <div className="space-y-3">
      {/* 1. Engine Switcher + On/Off */}
      <div className="bg-[#05070c]/25 p-3 rounded-xl border border-purple-400/30 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-fuchsia-400 shrink-0" />
            <div>
              <div className="text-xs font-bold text-white">Hybrid Pro Physics Engine</div>
              <div className="text-[11px] text-white/60">
                {jellyConfig.engineMode === 'zzz_impact'
                  ? 'Zenless Zone Zero: XPBD directional squash & stretch, tight-fabric snap & ribcage/pelvis SDF bounce.'
                  : jellyConfig.engineMode === 'experiment_v2'
                  ? 'Physics 2: XPBD dual-harmonic apex wave, Jacobian volume preservation & centrifugal dance whip.'
                  : 'Classic XPBD viscoelastic single-spring bounce with volume preservation.'}
              </div>
            </div>
          </div>
          <button
            onClick={() => updateField('enabled', !jellyConfig.enabled)}
            className={`min-h-[32px] px-3 rounded-lg text-xs font-semibold border ${
              jellyConfig.enabled
                ? 'bg-cyan-500/20 border-cyan-400/60 neon-cyan'
                : 'bg-[#05070c]/20 border-white/15 neon-ui opacity-70'
            }`}
          >
            {jellyConfig.enabled ? 'Physics: ON' : 'Physics: OFF'}
          </button>
        </div>

        <div className="grid grid-cols-3 gap-1.5 p-1 bg-black/40 rounded-lg border border-white/10">
          <button
            onClick={() => updateField('engineMode', 'classic')}
            className={`min-h-[34px] px-2 rounded-md text-[11px] font-semibold transition-colors ${
              jellyConfig.engineMode === 'classic'
                ? 'bg-cyan-500/25 border border-cyan-400 text-cyan-300 shadow-sm'
                : 'text-white/60 hover:text-white'
            }`}
          >
            Classic Spring
          </button>
          <button
            onClick={() => updateField('engineMode', 'experiment_v2')}
            className={`min-h-[34px] px-2 rounded-md text-[11px] font-semibold flex items-center justify-center gap-1 transition-colors ${
              jellyConfig.engineMode === 'experiment_v2'
                ? 'bg-gradient-to-r from-fuchsia-600/35 to-rose-600/35 border border-fuchsia-400 text-fuchsia-200 shadow-sm'
                : 'text-white/60 hover:text-white'
            }`}
          >
            <span className="w-1.5 h-1.5 rounded-full bg-fuchsia-400 inline-block shrink-0" />
            <span className="truncate">Physics 2: Jelly</span>
          </button>
          <button
            onClick={() => updateField('engineMode', 'zzz_impact')}
            className={`min-h-[34px] px-2 rounded-md text-[11px] font-semibold flex items-center justify-center gap-1 transition-colors ${
              jellyConfig.engineMode === 'zzz_impact'
                ? 'bg-gradient-to-r from-amber-500/35 to-orange-600/35 border border-amber-400 text-amber-200 shadow-sm'
                : 'text-white/60 hover:text-white'
            }`}
          >
            <span className="w-1.5 h-1.5 rounded-full bg-amber-400 inline-block shrink-0" />
            <span className="truncate">⚡ ZZZ: Impact</span>
          </button>
        </div>
      </div>

      {/* 2. Quick Presets & Bounce Tests */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-[#05070c]/20 p-2.5 rounded-xl border border-white/10">
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="text-[11px] font-semibold text-white/60 mr-1">Presets:</span>
          <button
            onClick={() =>
              onJellyChange({
                ...jellyConfig,
                enabled: true,
                engineMode: 'zzz_impact',
                chestFrequency: 4.40,
                chestDamping: 0.20,
                chestAmplitude: 2.10,
                chestSoftness: 1.25,
                hipFrequency: 2.30,
                hipDamping: 0.19,
                hipAmplitude: 2.05,
                hipSoftness: 1.20,
                thighAmplitude: 1.15,
                centrifugalWhip: 1.40,
                gravity: 0.70,
              })
            }
            className="min-h-[32px] px-2.5 rounded-lg bg-gradient-to-r from-amber-500/25 to-orange-500/25 border border-amber-400/60 text-amber-200 text-xs font-semibold shadow-sm"
          >
            ⚡ ZZZ Athletic
          </button>
          <button
            onClick={() =>
              onJellyChange({
                ...jellyConfig,
                enabled: true,
                engineMode: 'experiment_v2',
                chestFrequency: 3.40,
                chestDamping: 0.095,
                chestAmplitude: 2.50,
                chestSoftness: 2.25,
                hipFrequency: 1.55,
                hipDamping: 0.090,
                hipAmplitude: 2.40,
                hipSoftness: 2.25,
                thighAmplitude: 1.85,
                centrifugalWhip: 1.95,
                gravity: 0.85,
              })
            }
            className="min-h-[32px] px-2.5 rounded-lg bg-gradient-to-r from-pink-500/30 to-fuchsia-600/30 border border-pink-400/70 text-pink-100 text-xs font-bold shadow-sm"
          >
            🍮 Ultra Jelly Max
          </button>
          <button
            onClick={() =>
              onJellyChange({
                ...jellyConfig,
                enabled: true,
                engineMode: 'experiment_v2',
                chestFrequency: 4.70,
                chestDamping: 0.135,
                chestAmplitude: 2.30,
                chestSoftness: 1.65,
                hipFrequency: 1.80,
                hipDamping: 0.125,
                hipAmplitude: 2.40,
                hipSoftness: 1.65,
                thighAmplitude: 1.20,
                centrifugalWhip: 1.35,
                gravity: 0.72,
              })
            }
            className="min-h-[32px] px-2.5 rounded-lg bg-fuchsia-500/20 border border-fuchsia-400/50 text-fuchsia-200 text-xs font-semibold"
          >
            ✨ Voluptuous Jelly
          </button>
          <button
            onClick={() =>
              onJellyChange({
                ...jellyConfig,
                enabled: true,
                engineMode: 'experiment_v2',
                chestFrequency: 1.75,
                chestDamping: 0.15,
                chestAmplitude: 1.25,
                chestSoftness: 1.45,
                hipFrequency: 2.00,
                hipDamping: 0.13,
                hipAmplitude: 2.00,
                hipSoftness: 1.50,
                thighAmplitude: 1.10,
                centrifugalWhip: 1.25,
                gravity: 0.68,
              })
            }
            className="min-h-[32px] px-2.5 rounded-lg bg-rose-500/15 border border-rose-400/45 neon-pink text-xs font-semibold"
          >
            Dance Rhythm
          </button>
          <button
            onClick={() =>
              onJellyChange({
                ...jellyConfig,
                enabled: true,
                chestFrequency: 2.65,
                chestDamping: 0.24,
                chestAmplitude: 0.85,
                chestSoftness: 0.85,
                hipFrequency: 2.75,
                hipDamping: 0.22,
                hipAmplitude: 1.15,
                hipSoftness: 0.90,
                thighAmplitude: 0.85,
                centrifugalWhip: 0.80,
                gravity: 0.50,
              })
            }
            className="min-h-[32px] px-2.5 rounded-lg bg-[#05070c]/20 border border-white/15 neon-ui text-xs font-medium hover:border-cyan-400/40"
          >
            Firm / Sport
          </button>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            onClick={() => onTriggerImpulse('chest')}
            className="min-h-[32px] px-2.5 rounded-lg bg-[#05070c]/20 border border-cyan-400/35 text-xs font-medium neon-cyan"
          >
            Test Boobs
          </button>
          <button
            onClick={() => onTriggerImpulse('hips')}
            className="min-h-[32px] px-2.5 rounded-lg bg-[#05070c]/20 border border-rose-400/35 text-xs font-medium neon-pink"
          >
            Test Ass
          </button>
          <button
            onClick={() => onTriggerImpulse('thigh_l')}
            className="min-h-[32px] px-2.5 rounded-lg bg-[#05070c]/20 border border-amber-400/35 text-xs font-medium neon-amber"
          >
            Test Thighs
          </button>
          <button
            onClick={() => onTriggerImpulse('belly')}
            className="min-h-[32px] px-2.5 rounded-lg bg-[#05070c]/20 border border-white/20 text-xs font-medium neon-ui"
          >
            Test Belly
          </button>
        </div>
      </div>

      {/* 2b. Per-Body-Part Jiggle Settings */}
      <div className="bg-[#05070c]/20 p-3 rounded-xl border border-cyan-400/25 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-xs font-bold neon-cyan">Body Part Jiggle (Add / Remove)</div>
            <div className="text-[11px] text-white/60">
              Tap a body part to poke, or hold on the model &amp; move left/right to trigger live jelly jiggle.
            </div>
          </div>
          <button
            onClick={() =>
              onJellyChange({
                ...jellyConfig,
                parts: {
                  boobs: true,
                  ass: true,
                  thighs: true,
                  belly: true,
                  arms: true,
                  hair: true,
                  skirt: true,
                  head: true,
                },
              })
            }
            className="min-h-[28px] px-2.5 rounded-lg bg-cyan-500/15 border border-cyan-400/40 text-[11px] font-semibold neon-cyan shrink-0"
          >
            Enable All
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
          {PART_OPTIONS.map((item) => {
            const partMap = jellyConfig.parts || DEFAULT_JIGGLE_PART_TOGGLES;
            const isOn = partMap[item.key] !== false;
            return (
              <button
                key={item.key}
                onClick={() =>
                  onJellyChange({
                    ...jellyConfig,
                    parts: {
                      ...partMap,
                      [item.key]: !isOn,
                    },
                  })
                }
                className={`min-h-[38px] px-2.5 py-1.5 rounded-lg border text-left flex items-center justify-between gap-1.5 transition-colors ${
                  isOn
                    ? item.accent === 'rose'
                      ? 'bg-rose-500/15 border-rose-400/50 text-rose-100'
                      : item.accent === 'amber'
                      ? 'bg-amber-500/15 border-amber-400/50 text-amber-100'
                      : 'bg-cyan-500/15 border-cyan-400/50 text-cyan-100'
                    : 'bg-[#05070c]/20 border-white/10 text-white/45'
                }`}
              >
                <div className="min-w-0">
                  <div className="text-[11px] font-semibold truncate">{item.label}</div>
                  <div className="text-[9px] opacity-65">
                    {item.tag} · {isOn ? 'ON' : 'OFF'}
                  </div>
                </div>
                {isOn ? (
                  <Check className="w-3.5 h-3.5 shrink-0 text-cyan-300" />
                ) : (
                  <Minus className="w-3.5 h-3.5 shrink-0 opacity-60" />
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* 3. Boobs & Ass Individual Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {/* BOOBS / CHEST */}
        <div
          className={`bg-[#05070c]/20 p-3 rounded-xl border ${
            chestLocked ? 'border-cyan-400/20' : 'border-amber-400/60'
          } space-y-2.5`}
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="text-xs font-bold neon-cyan">Boobs / Chest Physics</div>
              <div className="text-[11px] text-white/60">
                Volume-preserving jelly waves with ribcage &amp; sternum anti-clip.
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                onClick={() => onTriggerImpulse('chest')}
                className="min-h-[28px] px-2.5 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/50 text-[11px] font-semibold neon-cyan active:scale-95 transition-transform"
              >
                Test Jiggle
              </button>
              <button
                onClick={onToggleChestLock}
                className={`min-h-[28px] px-2.5 rounded-lg text-[11px] font-semibold border flex items-center gap-1 ${
                  chestLocked
                    ? 'bg-cyan-500/15 border-cyan-400/40 neon-cyan'
                    : 'bg-amber-500/20 border-amber-400/60 neon-amber'
                }`}
              >
                {chestLocked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                <span>{chestLocked ? 'Locked' : 'Unlocked'}</span>
              </button>
            </div>
          </div>

          <div className={`space-y-2.5 ${chestLocked ? 'pointer-events-none opacity-65' : ''}`}>
            <SliderRow
              label="Bounce Gain"
              description="How strongly boobs bounce & swing on every move."
              value={jellyConfig.chestAmplitude}
              min={0.2}
              max={2.5}
              step={0.05}
              unit="x"
              locked={chestLocked}
              testAction={testChestAction}
              onChange={onChestAmp}
            />
            <SliderRow
              label="Spring Speed"
              description="Lower Hz = slow heavy wobble. Higher Hz = fast snappy bounce."
              value={jellyConfig.chestFrequency}
              min={1.1}
              max={6.0}
              step={0.05}
              unit=" Hz"
              locked={chestLocked}
              onChange={onChestFreq}
            />
            <SliderRow
              label="Damping (After-Jiggle)"
              description="Lower = keeps wobbling longer after stopping."
              value={jellyConfig.chestDamping}
              min={0.04}
              max={0.7}
              step={0.01}
              locked={chestLocked}
              onChange={onChestDamp}
            />
            {showRippleSliders && (
              <SliderRow
                label="Jelly Ripple Softness"
                description="Extra secondary soft-flesh wave & beat snap."
                value={jellyConfig.chestSoftness ?? jellyConfig.jellySoftness ?? 1.35}
                min={0.2}
                max={2.5}
                step={0.05}
                unit="x"
                locked={chestLocked}
                onChange={onChestSoft}
              />
            )}
          </div>
        </div>

        {/* ASS / GLUTES */}
        <div
          className={`bg-[#05070c]/20 p-3 rounded-xl border ${
            hipLocked ? 'border-rose-400/20' : 'border-amber-400/60'
          } space-y-2.5`}
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="text-xs font-bold neon-pink">Ass / Glutes Physics</div>
              <div className="text-[11px] text-white/60">
                Alternating Left-Up / Right-Down walk stride + twerk cheek ripple.
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                onClick={() => onTriggerImpulse('hips')}
                className="min-h-[28px] px-2.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/50 text-[11px] font-semibold neon-pink active:scale-95 transition-transform"
              >
                Test Jiggle
              </button>
              <button
                onClick={onToggleHipLock}
                className={`min-h-[28px] px-2.5 rounded-lg text-[11px] font-semibold border flex items-center gap-1 ${
                  hipLocked
                    ? 'bg-rose-500/15 border-rose-400/40 neon-pink'
                    : 'bg-amber-500/20 border-amber-400/60 neon-amber'
                }`}
              >
                {hipLocked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                <span>{hipLocked ? 'Locked' : 'Unlocked'}</span>
              </button>
            </div>
          </div>

          <div className={`space-y-2.5 ${hipLocked ? 'pointer-events-none opacity-65' : ''}`}>
            <SliderRow
              label="Bounce Gain"
              description="How strongly cheeks bounce & alternate on walks/impacts."
              value={jellyConfig.hipAmplitude}
              min={0.2}
              max={2.5}
              step={0.05}
              unit="x"
              rose
              locked={hipLocked}
              testAction={testHipsAction}
              onChange={onHipAmp}
            />
            <SliderRow
              label="Spring Speed"
              description="Lower Hz = slow heavy wobble. Higher Hz = fast snappy bounce."
              value={jellyConfig.hipFrequency}
              min={1.1}
              max={6.0}
              step={0.05}
              unit=" Hz"
              rose
              locked={hipLocked}
              onChange={onHipFreq}
            />
            <SliderRow
              label="Damping (After-Jiggle)"
              description="Lower = keeps wobbling longer after stopping."
              value={jellyConfig.hipDamping}
              min={0.04}
              max={0.7}
              step={0.01}
              rose
              locked={hipLocked}
              onChange={onHipDamp}
            />
            {showRippleSliders && (
              <SliderRow
                label="Jelly Ripple Softness"
                description="Extra secondary soft-flesh wave & beat snap."
                value={jellyConfig.hipSoftness ?? jellyConfig.jellySoftness ?? 1.35}
                min={0.2}
                max={2.5}
                step={0.05}
                unit="x"
                rose
                locked={hipLocked}
                onChange={onHipSoft}
              />
            )}
          </div>
        </div>
      </div>

      {/* 4. Global Dance Whip, Thighs, Gravity & Hair/Skirt Sway */}
      <div
        className={`bg-[#05070c]/20 p-3 rounded-xl border ${
          swayLocked ? 'border-white/15' : 'border-amber-400/60'
        } space-y-2.5`}
      >
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="text-xs font-bold neon-ui">Thighs, Global Dynamics, Gravity &amp; Sway</div>
            <div className="text-[11px] text-white/60">
              Controls thigh flesh bounce, spin whip, gravity sag, and hair/skirt chain inertia.
            </div>
          </div>
          <button
            onClick={onToggleSwayLock}
            className={`min-h-[28px] px-2.5 rounded-lg text-[11px] font-semibold border flex items-center gap-1 shrink-0 ${
              swayLocked
                ? 'bg-cyan-500/15 border-cyan-400/40 neon-cyan'
                : 'bg-amber-500/20 border-amber-400/60 neon-amber'
            }`}
          >
            {swayLocked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
            <span>{swayLocked ? 'Locked' : 'Unlocked'}</span>
          </button>
        </div>

        <div className={`grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 ${swayLocked ? 'pointer-events-none opacity-65' : ''}`}>
          <SliderRow
            label="Thigh Flesh Bounce"
            description="Soft outer/inner thigh jiggle on footsteps."
            value={jellyConfig.thighAmplitude ?? 1.15}
            min={0.2}
            max={2.4}
            step={0.05}
            unit="x"
            rose
            locked={swayLocked}
            onChange={onThighAmp}
          />
          {showRippleSliders && (
            <SliderRow
              label="Centrifugal Dance Whip"
              description="Outward fling when spinning or grinding hips."
              value={jellyConfig.centrifugalWhip ?? 1.25}
              min={0.0}
              max={2.5}
              step={0.05}
              unit="x"
              rose
              locked={swayLocked}
              onChange={onCentrifugal}
            />
          )}
          <SliderRow
            label="Gravity Sag"
            description="Natural downward weight pull on soft tissue."
            value={jellyConfig.gravity}
            min={0}
            max={1.5}
            step={0.05}
            unit="x"
            locked={swayLocked}
            onChange={onGravity}
          />
          <SliderRow
            label="Hair &amp; Skirt Sway"
            description="Secondary inertia swing on hair, ribbons &amp; skirt."
            value={jellyConfig.hairSkirtSway}
            min={0}
            max={2.0}
            step={0.05}
            unit="x"
            locked={swayLocked}
            onChange={onHairSkirt}
          />
        </div>

        {/* 5. Wiggle 2 Wind & Safe Hybrid Cloth Simulation */}
        <div className="pt-2.5 border-t border-white/10 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-xs font-bold neon-cyan">Wiggle 2 Wind &amp; Hybrid Cloth Sim</div>
              <div className="text-[11px] text-white/60">
                Breeze &amp; cloth ripple exclusively on skirts, capes, ribbons &amp; hair (safe on torso).
              </div>
            </div>
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                onClick={() =>
                  onJellyChange({
                    ...jellyConfig,
                    windStrength: 0.28,
                    clothFlutter: 0.55,
                  })
                }
                className="min-h-[26px] px-2 rounded-md bg-[#05070c]/30 border border-cyan-400/30 text-[10px] font-medium neon-cyan hover:border-cyan-400/55"
              >
                Soft Breeze
              </button>
              <button
                onClick={() =>
                  onJellyChange({
                    ...jellyConfig,
                    windStrength: 0.50,
                    windDirection: 35,
                    clothFlutter: 0.85,
                  })
                }
                className="min-h-[26px] px-2 rounded-md bg-cyan-500/15 border border-cyan-400/40 text-[10px] font-semibold neon-cyan"
              >
                Live Breeze
              </button>
              <button
                onClick={() =>
                  onJellyChange({
                    ...jellyConfig,
                    windStrength: 1.15,
                    windDirection: 25,
                    clothFlutter: 1.35,
                  })
                }
                className="min-h-[26px] px-2 rounded-md bg-rose-500/15 border border-rose-400/40 text-[10px] font-semibold neon-pink"
              >
                Stage Fan
              </button>
            </div>
          </div>

          <div className={`grid grid-cols-1 sm:grid-cols-3 gap-3 ${swayLocked ? 'pointer-events-none opacity-65' : ''}`}>
            <SliderRow
              label="Stage Wind Speed"
              description="Directional breeze pushing skirts, hair &amp; ribbons."
              value={jellyConfig.windStrength ?? 0.35}
              min={0.15}
              max={2.5}
              step={0.05}
              locked={swayLocked}
              onChange={onWindStrength}
            />
            <SliderRow
              label="Wind Direction"
              description="Rotates airflow angle around stage."
              value={jellyConfig.windDirection ?? 35}
              min={0}
              max={360}
              step={5}
              unit="°"
              locked={swayLocked}
              onChange={onWindDirection}
            />
            <SliderRow
              label="Cloth Flutter Ripple"
              description="Vertex wave + bone turbulence intensity on loose fabric."
              value={jellyConfig.clothFlutter ?? 0.65}
              min={0}
              max={2.0}
              step={0.05}
              unit="x"
              locked={swayLocked}
              onChange={onClothFlutter}
            />
          </div>
        </div>
      </div>
    </div>
  );
});
