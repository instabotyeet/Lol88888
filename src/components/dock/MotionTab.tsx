import React, { useCallback, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Check,
  CheckCircle2,
  ClipboardCopy,
  Crosshair,
  Download,
  Play,
  ScanLine,
} from 'lucide-react';
import {
  LoadedMMDModel,
  MotionAnalysisReport,
  ParsedVMD,
} from '../../types';

export interface MotionTabProps {
  model: LoadedMMDModel | null;
  activeVMD: ParsedVMD | null;
  showClipMarkers: boolean;
  isScanning: boolean;
  scanProgress: number;
  report: MotionAnalysisReport | null;
  onToggleClipMarkers: () => void;
  onScanMotion: () => void;
  onInspectFrame: () => void;
  onJumpToFrame: (frame: number) => void;
}

export const MotionTab: React.FC<MotionTabProps> = React.memo((props) => {
  const {
    model,
    activeVMD,
    showClipMarkers,
    isScanning,
    scanProgress,
    report,
    onToggleClipMarkers,
    onScanMotion,
    onInspectFrame,
    onJumpToFrame,
  } = props;

  const [copied, setCopied] = useState(false);

  const handleCopyForAI = useCallback(async () => {
    if (!report) return;
    const payload = `${report.aiSummaryText}\n\n--- RAW JSON DIAGNOSTIC ---\n${JSON.stringify(
      {
        model: report.modelName,
        heightM: report.modelHeightM,
        proportions: report.proportions,
        vmd: report.vmdName,
        durationSec: report.durationSec,
        hasFootIKMotion: report.hasFootIKMotion,
        unmappedVMDBones: report.unmappedVMDBones.slice(0, 24),
        issues: report.issues.slice(0, 14).map((i) => ({
          cat: i.category,
          sev: i.severity,
          bones: [i.boneA, i.boneB],
          cm: i.penetrationCm,
          frame: i.worstFrame,
          time: i.worstTimeSec,
          hits: i.occurrenceCount,
          pose: i.boneSnapshot,
        })),
      },
      null,
      0
    )}`;
    try {
      await navigator.clipboard.writeText(payload);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      // Fallback download if clipboard blocked in iframe
      const blob = new Blob([payload], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `motion_report_${Date.now()}.txt`;
      a.click();
      URL.revokeObjectURL(url);
    }
  }, [report]);

  const handleDownloadJSON = useCallback(() => {
    if (!report) return;
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `clipping_report_${(report.vmdName || 'pose').replace(/[^a-z0-9_-]/gi, '_')}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }, [report]);

  const highCount = report ? report.issues.filter((i) => i.severity === 'high').length : 0;
  const medCount = report ? report.issues.filter((i) => i.severity === 'medium').length : 0;

  return (
    <div className="space-y-2.5">
      {/* Header & Scan Controls */}
      <div className="bg-[#05070c]/25 p-2.5 rounded-xl border border-cyan-400/30 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-xs font-semibold neon-cyan">
              <Activity className="w-3.5 h-3.5 shrink-0" />
              <span>Motion Studio & Clipping Analyzer</span>
            </div>
            <div className="text-[11px] text-white/65 truncate mt-0.5">
              {model?.name || 'Model'} · {activeVMD ? `${activeVMD.name} (${activeVMD.duration.toFixed(1)}s)` : 'Pose Mode'}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              onClick={onScanMotion}
              disabled={isScanning}
              className="min-h-[34px] px-3 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/60 neon-cyan text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap disabled:opacity-60"
            >
              <ScanLine className="w-3.5 h-3.5" />
              <span>{isScanning ? `Scanning ${scanProgress}%` : 'Scan Motion'}</span>
            </button>

            <button
              onClick={onInspectFrame}
              disabled={isScanning}
              className="min-h-[34px] px-2.5 rounded-lg bg-[#05070c]/25 hover:bg-cyan-500/15 border border-white/20 hover:border-cyan-400/50 text-xs font-medium neon-ui flex items-center gap-1 whitespace-nowrap"
              title="Analyze clipping on the current frame"
            >
              <Crosshair className="w-3.5 h-3.5 neon-cyan" />
              <span>This Frame</span>
            </button>

            <button
              onClick={onToggleClipMarkers}
              className={`min-h-[34px] px-2.5 rounded-lg text-xs font-semibold border flex items-center gap-1 whitespace-nowrap ${
                showClipMarkers
                  ? 'bg-rose-500/20 border-rose-400/60 neon-pink'
                  : 'bg-[#05070c]/25 border-white/15 neon-ui opacity-80'
              }`}
              title="Show 3D clipping hotspot spheres on character"
            >
              <span>3D Markers: {showClipMarkers ? 'ON' : 'OFF'}</span>
            </button>
          </div>
        </div>

        {isScanning && (
          <div className="w-full h-1.5 rounded bg-white/10 overflow-hidden">
            <div
              className="h-full bg-cyan-400 transition-all duration-100"
              style={{ width: `${scanProgress}%` }}
            />
          </div>
        )}
      </div>

      {/* Diagnostic Report & AI Export */}
      {report ? (
        <div className="bg-[#05070c]/20 p-2.5 rounded-xl border border-white/15 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              {report.issues.length === 0 ? (
                <span className="flex items-center gap-1 font-semibold text-emerald-300">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Clean Motion (0 Clipping)
                </span>
              ) : (
                <span className="flex items-center gap-1 font-semibold neon-pink">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  {report.issues.length} Clipping {report.issues.length === 1 ? 'Zone' : 'Zones'}
                  {highCount > 0 ? ` (${highCount} high)` : medCount > 0 ? ` (${medCount} med)` : ''}
                </span>
              )}
              <span className="font-mono-tabular text-[11px] text-white/60">
                {report.sampledFrames} frames · {report.scanMs}ms
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                onClick={handleCopyForAI}
                className="min-h-[32px] px-2.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/60 neon-amber text-[11px] font-semibold flex items-center gap-1 whitespace-nowrap"
                title="Copy compact diagnostic report to paste in chat for AI root-cause analysis"
              >
                {copied ? <Check className="w-3.5 h-3.5" /> : <ClipboardCopy className="w-3.5 h-3.5" />}
                <span>{copied ? 'Copied! Paste in Chat' : 'Copy Report for AI'}</span>
              </button>

              <button
                onClick={handleDownloadJSON}
                className="min-h-[32px] px-2.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/50 neon-cyan text-[11px] font-semibold flex items-center gap-1 whitespace-nowrap"
                title="Download full JSON report"
              >
                <Download className="w-3.5 h-3.5" />
                <span>.JSON</span>
              </button>
            </div>
          </div>

          {report.unmappedVMDBones.length > 0 && (
            <div className="px-2.5 py-1.5 rounded-lg bg-amber-500/10 border border-amber-400/35 text-[11px] neon-amber">
              Unmapped VMD tracks ({report.unmappedVMDBones.length}):{' '}
              <span className="text-white/80">
                {report.unmappedVMDBones.slice(0, 8).join(', ')}
                {report.unmappedVMDBones.length > 8 ? '…' : ''}
              </span>
            </div>
          )}

          {report.issues.length > 0 && (
            <div className="space-y-1.5 max-h-44 overflow-y-auto studio-scroll pr-0.5">
              {report.issues.map((iss) => {
                const badgeCls =
                  iss.severity === 'high'
                    ? 'bg-rose-500/20 border-rose-400/60 neon-pink'
                    : iss.severity === 'medium'
                    ? 'bg-amber-500/20 border-amber-400/55 neon-amber'
                    : 'bg-cyan-500/15 border-cyan-400/45 neon-cyan';
                return (
                  <div
                    key={iss.id}
                    className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-[#05070c]/30 border border-white/10"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-1.5">
                        <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase border ${badgeCls}`}>
                          {iss.severity}
                        </span>
                        <span className="text-xs font-semibold neon-ui truncate">{iss.title}</span>
                      </div>
                      <div className="text-[11px] text-white/65 truncate">
                        {iss.detail} · Frame {iss.worstFrame} ({iss.worstTimeSec.toFixed(2)}s) · {iss.occurrenceCount} hits
                      </div>
                    </div>

                    <button
                      onClick={() => onJumpToFrame(iss.worstFrame)}
                      className="min-h-[30px] px-2.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/50 neon-cyan text-[11px] font-semibold flex items-center gap-1 shrink-0 whitespace-nowrap"
                    >
                      <Play className="w-3 h-3" />
                      <span>Jump</span>
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <div className="bg-[#05070c]/20 p-3 rounded-xl border border-white/10 text-xs text-white/70">
          Load a PMX model and VMD motion, then tap <span className="neon-cyan font-semibold">Scan Motion</span> to detect clipping causes and export an exact AI diagnostic report.
        </div>
      )}
    </div>
  );
});
