import React from 'react';
import { VoyageSummary } from '../game/types';

interface BlackBoxModalProps {
  summary: VoyageSummary;
  onRestart: () => void;
  onTitle: () => void;
}

export const BlackBoxModal: React.FC<BlackBoxModalProps> = ({
  summary,
  onRestart,
  onTitle,
}) => {
  const isVictory = summary.outcome === 'victory';

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-[#02060d]/88"
      role="dialog"
      aria-modal="true"
      aria-label="Black Box Flight Recorder Summary"
    >
      <div className="w-full max-w-2xl bg-[#07111f] border-2 border-slate-600 shadow-[0_24px_64px_rgba(0,0,0,0.92)] overflow-hidden">
        {/* Header */}
        <div
          className={`px-6 py-5 border-b ${
            isVictory
              ? 'bg-[#072620] border-emerald-600/70'
              : 'bg-[#210a0d] border-red-700/70'
          }`}
        >
          <div className="text-xs font-mono-tabular uppercase tracking-widest text-slate-300">
            Black Box Flight Recorder
          </div>
          <h2 className="font-display text-2xl sm:text-3xl font-bold uppercase tracking-wider text-white mt-1">
            {summary.headline}
          </h2>
          <p className="text-sm text-slate-300 mt-1">{summary.subtitle}</p>
        </div>

        {/* Core Voyage Telemetry Tiles */}
        <div className="p-6 space-y-5 max-h-[70vh] overflow-y-auto">
          <div className="grid grid-cols-3 gap-3">
            <div className="bg-[#0b182a] border border-slate-700 p-3">
              <div className="text-[11px] font-mono-tabular uppercase text-slate-400">
                Depth Reached
              </div>
              <div className="font-display font-bold text-xl text-sky-300 font-mono-tabular mt-0.5">
                {summary.depthReached.toLocaleString()}m
              </div>
            </div>
            <div className="bg-[#0b182a] border border-slate-700 p-3">
              <div className="text-[11px] font-mono-tabular uppercase text-slate-400">
                Breaches Welded
              </div>
              <div className="font-display font-bold text-xl text-amber-300 font-mono-tabular mt-0.5">
                {summary.breachesWelded}
              </div>
            </div>
            <div className="bg-[#0b182a] border border-slate-700 p-3">
              <div className="text-[11px] font-mono-tabular uppercase text-slate-400">
                Monsters Slain
              </div>
              <div className="font-display font-bold text-xl text-emerald-300 font-mono-tabular mt-0.5">
                {summary.monstersSlain}
              </div>
            </div>
          </div>

          {summary.saboteurName && (
            <div className="px-4 py-2.5 bg-[#121628] border border-slate-700 text-xs font-mono-tabular text-slate-200 flex items-center justify-between">
              <span>SECRET SABOTEUR IDENTITY</span>
              <span className="font-bold text-red-300">
                {summary.saboteurName} ({summary.saboteurCaught ? 'CAUGHT IN BRIG' : 'ESCAPED'})
              </span>
            </div>
          )}

          {/* Hilarious Dynamic Crew Awards */}
          <div>
            <h3 className="text-xs font-mono-tabular uppercase tracking-wider text-slate-400 mb-2.5">
              Voyage Crew Commendations
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {summary.awards.map((award) => (
                <div
                  key={award.title}
                  className="bg-[#0b1727] border border-slate-800 p-3 flex items-start gap-3"
                >
                  <span
                    className="w-3 h-9 shrink-0 mt-0.5 border border-slate-950"
                    style={{ backgroundColor: award.recipientColor }}
                  />
                  <div className="min-w-0">
                    <div className="font-display font-bold text-sm text-amber-300 truncate">
                      {award.title}
                    </div>
                    <div className="text-xs font-semibold text-slate-100">
                      {award.recipientName}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">{award.detail}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Recovered Ship Log */}
          {summary.shipLog.length > 0 && (
            <div>
              <h3 className="text-xs font-mono-tabular uppercase tracking-wider text-slate-400 mb-1.5">
                Recovered Intercom Log
              </h3>
              <div className="bg-[#040a14] border border-slate-800 p-3 space-y-1 max-h-28 overflow-y-auto font-mono-tabular text-[11px] text-slate-300">
                {summary.shipLog.slice(0, 6).map((line, i) => (
                  <div key={i}>{line}</div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Actions */}
        <div className="flex items-center justify-between px-6 py-4 bg-[#0b1829] border-t border-slate-700">
          <button
            type="button"
            onClick={onTitle}
            className="px-4 py-2.5 bg-[#0d1c30] hover:bg-[#172e4d] border border-slate-600 text-xs font-display font-bold uppercase tracking-wider text-slate-200 cursor-pointer whitespace-nowrap shrink-0"
          >
            Return to Surface
          </button>
          <button
            type="button"
            data-start="true"
            onClick={onRestart}
            className="px-6 py-2.5 bg-[#f59e0b] hover:bg-[#fbbf24] text-[#02060d] font-display font-bold text-sm uppercase tracking-wider border-2 border-[#fef08a] shadow-[0_3px_0_#92400e] cursor-pointer whitespace-nowrap shrink-0"
          >
            Dive Again
          </button>
        </div>
      </div>
    </div>
  );
};
