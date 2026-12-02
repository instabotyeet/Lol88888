import React from 'react';
import { FileArchive, Image as ImageIcon, Video } from 'lucide-react';
import { VideoExportQuality } from '../../types';

export interface ExportTabProps {
  exportQuality: VideoExportQuality;
  isRecording: boolean;
  recordingSeconds: number;
  transparentSnapshot: boolean;
  exportStatus: string;
  onExportQualityChange: (q: VideoExportQuality) => void;
  onToggleRecording: () => void;
  onToggleTransparentSnapshot: () => void;
  onCapturePNG: () => void;
  onDownloadAPKBundle: () => void;
  onDownloadSourceZip: () => void;
}

function formatTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export const ExportTab: React.FC<ExportTabProps> = React.memo((props) => {
  const {
    exportQuality,
    isRecording,
    recordingSeconds,
    transparentSnapshot,
    exportStatus,
    onExportQualityChange,
    onToggleRecording,
    onToggleTransparentSnapshot,
    onCapturePNG,
    onDownloadAPKBundle,
    onDownloadSourceZip,
  } = props;

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        <div className="bg-[#05070c]/25 p-3 rounded-xl border border-white/15 flex flex-col justify-between gap-2">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-sm font-semibold neon-pink">
              <Video className="w-4 h-4" />
              <span>Video Export</span>
            </div>
            <p className="text-[11px] neon-ui opacity-75">
              Mobile-tuned hardware encoding with synced audio.
            </p>
            <div className="grid grid-cols-3 gap-1">
              {(
                [
                  ['mobile_720p_60', '720p 60'],
                  ['native_60', 'Native 60'],
                  ['lite_30', 'Lite 30'],
                ] as const
              ).map(([qId, qLabel]) => (
                <button
                  key={qId}
                  disabled={isRecording}
                  onClick={() => onExportQualityChange(qId)}
                  className={`min-h-[26px] px-1.5 rounded text-[10px] font-semibold border whitespace-nowrap ${
                    exportQuality === qId
                      ? 'bg-rose-500/20 border-rose-400 neon-pink'
                      : 'bg-[#05070c]/20 border-white/15 text-white/65'
                  }`}
                >
                  {qLabel}
                </button>
              ))}
            </div>
          </div>
          <button
            onClick={onToggleRecording}
            className={`min-h-[42px] w-full rounded-xl text-xs font-semibold border flex items-center justify-center gap-2 transition-colors ${
              isRecording
                ? 'bg-rose-500/30 border-rose-400 neon-pink'
                : 'bg-rose-500/15 hover:bg-rose-500/25 border-rose-400/45 neon-pink'
            }`}
          >
            {isRecording ? `Stop & Save (${formatTime(recordingSeconds)})` : 'Start Video Record'}
          </button>
        </div>

        <div className="bg-[#05070c]/25 p-3 rounded-xl border border-white/15 flex flex-col justify-between gap-2">
          <div>
            <div className="flex items-center gap-2 text-sm font-semibold neon-cyan">
              <ImageIcon className="w-4 h-4" />
              <span>PNG Render Capture</span>
            </div>
            <label className="flex items-center gap-2 text-xs neon-ui mt-2 cursor-pointer">
              <input
                type="checkbox"
                checked={transparentSnapshot}
                onChange={onToggleTransparentSnapshot}
                className="accent-cyan-400 w-4 h-4"
              />
              <span>Transparent Background</span>
            </label>
          </div>
          <button
            onClick={onCapturePNG}
            className="min-h-[42px] w-full rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/45 neon-cyan text-xs font-semibold"
          >
            Save PNG to Device
          </button>
        </div>

        <div className="bg-[#05070c]/25 p-3 rounded-xl border border-amber-400/25 flex flex-col justify-between gap-2">
          <div>
            <div className="flex items-center gap-2 text-sm font-semibold neon-amber">
              <FileArchive className="w-4 h-4" />
              <span>WebFreeAPK &amp; Source</span>
            </div>
            <p className="text-xs neon-ui opacity-80 mt-1">
              Both ZIPs include compiled index.html + PNG icon at root. Use FreeWebToAPK .ZIP for fastest APK builds.
            </p>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              onClick={onDownloadAPKBundle}
              className="min-h-[42px] rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/55 neon-amber text-[11px] font-semibold px-2"
            >
              FreeWebToAPK .ZIP
            </button>
            <button
              onClick={onDownloadSourceZip}
              className="min-h-[42px] rounded-xl bg-[#05070c]/20 hover:bg-cyan-500/15 border border-white/15 neon-ui text-[11px] font-semibold px-2"
            >
              Full Source .ZIP
            </button>
          </div>
        </div>
      </div>

      {exportStatus && (
        <div className="text-xs neon-cyan bg-[#05070c]/25 border border-cyan-400/35 rounded-lg px-3 py-2">
          {exportStatus}
        </div>
      )}
    </div>
  );
});
