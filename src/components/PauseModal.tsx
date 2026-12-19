import React from 'react';

interface PauseModalProps {
  depth: number;
  hullIntegrity: number;
  crtEnabled: boolean;
  muted: boolean;
  onResume: () => void;
  onRestart: () => void;
  onToggleCrt: () => void;
  onToggleMute: () => void;
  onTitle: () => void;
}

export const PauseModal: React.FC<PauseModalProps> = ({
  depth,
  hullIntegrity,
  crtEnabled,
  muted,
  onResume,
  onRestart,
  onToggleCrt,
  onToggleMute,
  onTitle,
}) => {
  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-[#02060d]/80"
      role="dialog"
      aria-modal="true"
      aria-label="Game Paused"
    >
      <div className="w-full max-w-md bg-[#07111f] border-2 border-slate-600 shadow-[0_24px_64px_rgba(0,0,0,0.9)]">
        <div className="px-6 py-4 bg-[#0c1a2e] border-b border-slate-700">
          <h2 className="font-display text-xl font-bold uppercase tracking-wider text-slate-100">
            Mission Paused
          </h2>
          <div className="text-xs font-mono-tabular text-slate-400 mt-1 flex items-center gap-2">
            <span>Depth {depth.toLocaleString()}m</span>
            <span aria-hidden="true">·</span>
            <span>Hull {hullIntegrity}%</span>
          </div>
        </div>

        <div className="p-6 space-y-3">
          <button
            type="button"
            onClick={onResume}
            className="w-full py-3 bg-[#f59e0b] hover:bg-[#fbbf24] text-[#02060d] font-display font-bold text-sm uppercase tracking-wider border-2 border-[#fef08a] cursor-pointer"
          >
            Resume Dive
          </button>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={onToggleCrt}
              className="py-2.5 bg-[#0c1b2e] hover:bg-[#142a46] border border-slate-700 text-xs font-mono-tabular uppercase text-slate-200 cursor-pointer"
            >
              CRT Scanlines: {crtEnabled ? 'ON' : 'OFF'}
            </button>
            <button
              type="button"
              onClick={onToggleMute}
              className="py-2.5 bg-[#0c1b2e] hover:bg-[#142a46] border border-slate-700 text-xs font-mono-tabular uppercase text-slate-200 cursor-pointer"
            >
              Audio: {muted ? 'MUTED' : 'ON'}
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-slate-800">
            <button
              type="button"
              onClick={onRestart}
              className="py-2.5 bg-[#0e2138] hover:bg-[#173152] border border-slate-600 text-xs font-display font-bold uppercase tracking-wider text-slate-100 cursor-pointer"
            >
              Restart Dive
            </button>
            <button
              type="button"
              onClick={onTitle}
              className="py-2.5 bg-[#121622] hover:bg-[#1d2233] border border-slate-700 text-xs font-display font-bold uppercase tracking-wider text-slate-300 cursor-pointer"
            >
              Return to Surface
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
