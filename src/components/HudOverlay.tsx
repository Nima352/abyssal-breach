import React from 'react';
import { EmoteType, HudSnapshot, ToolType } from '../game/types';

interface HudOverlayProps {
  hud: HudSnapshot;
  onSelectTool: (tool: ToolType) => void;
  onEmote: (emote: EmoteType) => void;
  onQuickSonar: () => void;
  onToggleMiniSonar: () => void;
  onToggleCrt: () => void;
  onToggleMute: () => void;
  onPause: () => void;
}

const TOOL_META: Array<{ id: ToolType; key: string; name: string; role: string }> = [
  { id: 'welder', key: '1', name: 'Welder', role: 'Seal Breaches' },
  { id: 'wrench', key: '2', name: 'Wrench', role: 'Fix Systems' },
  { id: 'extinguisher', key: '3', name: 'CO2 Foam', role: 'Douse Fires' },
  { id: 'baton', key: '4', name: 'Stun Baton', role: 'Zap Suspect' },
];

const ToolIcon: React.FC<{ id: ToolType; active: boolean }> = ({ id, active }) => {
  const stroke = active ? '#f8fafc' : '#94a3b8';
  if (id === 'welder') {
    return (
      <svg viewBox="0 0 24 24" className="w-5 h-5" aria-hidden="true">
        <path d="M4 15 L14 7 L18 11 L8 19 Z" fill="#1e293b" stroke={stroke} strokeWidth="1.5" />
        <path d="M16 9 L20 5" stroke="#22d3ee" strokeWidth="2.5" strokeLinecap="round" />
        <circle cx="20" cy="5" r="2" fill="#e0f2fe" />
      </svg>
    );
  }
  if (id === 'wrench') {
    return (
      <svg viewBox="0 0 24 24" className="w-5 h-5" aria-hidden="true">
        <path
          d="M14.5 6.5a4 4 0 0 0 4.8 4.8l-7.8 7.8a1.8 1.8 0 0 1-2.6-2.6l7.8-7.8a4 4 0 0 0-2.2-2.2Z"
          fill="#334155"
          stroke={stroke}
          strokeWidth="1.5"
        />
      </svg>
    );
  }
  if (id === 'extinguisher') {
    return (
      <svg viewBox="0 0 24 24" className="w-5 h-5" aria-hidden="true">
        <rect x="8" y="8" width="8" height="12" rx="2" fill="#dc2626" stroke={stroke} strokeWidth="1.4" />
        <path d="M10 8 V5 H15 M12 5 L18 4" stroke="#e2e8f0" strokeWidth="1.6" fill="none" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" className="w-5 h-5" aria-hidden="true">
      <path d="M5 19 L15 9" stroke="#475569" strokeWidth="3.2" strokeLinecap="round" />
      <path d="M15 9 L19 5" stroke="#facc15" strokeWidth="2.5" strokeLinecap="round" />
      <path d="M14 4 L12 8 L16 8 L14 12" stroke="#38bdf8" strokeWidth="1.4" fill="none" />
    </svg>
  );
};

export const HudOverlay: React.FC<HudOverlayProps> = ({
  hud,
  onSelectTool,
  onEmote,
  onQuickSonar,
  onToggleMiniSonar,
  onToggleCrt,
  onToggleMute,
  onPause,
}) => {
  const local = hud.localCrew;

  return (
    <div className="fixed inset-0 z-10 pointer-events-none flex flex-col justify-between p-3 sm:p-4">
      {/* Subtle underwater blue peripheral tint when local player's head is submerged */}
      {hud.localSubmerged && (
        <div
          aria-hidden="true"
          className="fixed inset-0 pointer-events-none z-0 transition-opacity duration-300"
          style={{
            background:
              'radial-gradient(circle at center, rgba(14, 116, 144, 0.08) 45%, rgba(7, 89, 133, 0.42) 100%)',
          }}
        />
      )}
      {/* TOP BAR: Compact Corner Telemetry Clusters (zero overlap with submarine interior) */}
      <div className="flex items-start justify-between gap-3">
        {/* Top-Left: Diegetic Depth, Hull, Power, O2 Strip */}
        <div className="bg-[#050e1b]/88 border border-slate-700/90 px-3 py-2 shadow-[0_4px_16px_rgba(0,0,0,0.65)]">
          <div className="flex items-baseline gap-4">
            <div>
              <div className="text-[10px] font-mono-tabular uppercase tracking-wider text-slate-400">
                Depth
              </div>
              <div className="font-display font-bold text-xl leading-none text-sky-300 font-mono-tabular">
                {hud.depth.toLocaleString()}m
                <span className="text-[11px] font-normal text-slate-400 ml-1">
                  / {hud.targetDepth.toLocaleString()}m
                </span>
              </div>
            </div>

            {/* Compact Telemetry Meters */}
            <div className="flex items-center gap-3">
              {/* Hull */}
              <div className="w-20">
                <div className="flex justify-between text-[10px] font-mono-tabular">
                  <span className="text-slate-400">HULL</span>
                  <span className={hud.hullIntegrity < 35 ? 'text-red-400 font-bold' : 'text-slate-200'}>
                    {hud.hullIntegrity}%
                  </span>
                </div>
                <div className="h-2 bg-slate-900 border border-slate-700 mt-0.5">
                  <div
                    className={`h-full transition-all duration-150 ${
                      hud.hullIntegrity < 35 ? 'bg-red-500' : hud.hullIntegrity < 65 ? 'bg-amber-400' : 'bg-emerald-400'
                    }`}
                    style={{ width: `${hud.hullIntegrity}%` }}
                  />
                </div>
              </div>

              {/* Power kW */}
              <div className="w-18">
                <div className="flex justify-between text-[10px] font-mono-tabular">
                  <span className="text-slate-400">PWR</span>
                  <span className={hud.blackout ? 'text-red-400 font-bold' : 'text-amber-300'}>
                    {hud.powerKw}kW
                  </span>
                </div>
                <div className="h-2 bg-slate-900 border border-slate-700 mt-0.5">
                  <div
                    className={`h-full transition-all duration-150 ${hud.blackout ? 'bg-red-600' : 'bg-amber-400'}`}
                    style={{ width: `${Math.round(hud.powerRatio * 100)}%` }}
                  />
                </div>
              </div>

              {/* Oxygen */}
              <div className="w-16">
                <div className="flex justify-between text-[10px] font-mono-tabular">
                  <span className="text-slate-400">O2</span>
                  <span className={hud.oxygenAvg < 45 ? 'text-red-400 font-bold' : 'text-cyan-300'}>
                    {hud.oxygenAvg}%
                  </span>
                </div>
                <div className="h-2 bg-slate-900 border border-slate-700 mt-0.5">
                  <div
                    className={`h-full transition-all duration-150 ${hud.oxygenAvg < 45 ? 'bg-red-500' : 'bg-cyan-400'}`}
                    style={{ width: `${hud.oxygenAvg}%` }}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Voyage progress hairline */}
          <div className="mt-1.5 h-1 bg-slate-900 w-full overflow-hidden">
            <div
              className="h-full bg-sky-400 transition-all duration-200"
              style={{ width: `${Math.round(hud.distanceProgress * 100)}%` }}
            />
          </div>
        </div>

        {/* Center Top: Leviathan Boss Bar OR Active Crisis Alerts */}
        <div className="flex flex-col items-center gap-1.5 max-w-xs">
          {hud.leviathanActive && (
            <div className="bg-[#1a0508]/92 border border-red-500 px-3 py-1.5 w-60 text-center">
              <div className="text-[10px] font-display font-bold tracking-widest uppercase text-red-300">
                Abyssal Leviathan
              </div>
              <div className="h-2 bg-black border border-red-900 mt-1">
                <div
                  className="h-full bg-red-500 transition-all duration-100"
                  style={{ width: `${Math.round(hud.leviathanHpRatio * 100)}%` }}
                />
              </div>
            </div>
          )}

          {hud.alerts.length > 0 && (
            <div className="text-[11px] font-mono-tabular font-bold uppercase tracking-wider text-amber-300 hud-stroke text-center">
              {hud.alerts.join(' · ')}
            </div>
          )}
        </div>

        {/* Top-Right: Compact Square Utility Controls */}
        <div className="pointer-events-auto flex items-center gap-1.5">
          <button
            type="button"
            tabIndex={-1}
            aria-label="Fire Active Sonar Ping"
            onClick={(e) => {
              e.currentTarget.blur();
              onQuickSonar();
            }}
            disabled={hud.sonarCooldown > 0 || hud.blackout}
            className="h-9 px-2.5 bg-[#061322]/90 hover:bg-[#0d243d] disabled:opacity-45 border border-emerald-600/70 text-emerald-300 text-xs font-mono-tabular uppercase whitespace-nowrap shrink-0 cursor-pointer"
          >
            Sonar {hud.sonarCooldown > 0 ? `${hud.sonarCooldown}s` : ''}
          </button>

          <button
            type="button"
            tabIndex={-1}
            aria-label="Toggle Mini-Sonar Scope"
            aria-pressed={hud.miniSonarOpen}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleMiniSonar();
            }}
            className={`w-9 h-9 flex items-center justify-center border cursor-pointer ${
              hud.miniSonarOpen
                ? 'bg-emerald-950/90 border-emerald-400 text-emerald-300'
                : 'bg-[#061322]/90 border-slate-700 text-slate-300 hover:border-slate-500'
            }`}
          >
            <svg viewBox="0 0 24 24" className="w-4 h-4" aria-hidden="true">
              <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="1.6" />
              <circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" strokeWidth="1" />
              <line x1="12" y1="12" x2="18" y2="7" stroke="currentColor" strokeWidth="1.8" />
            </svg>
          </button>

          <button
            type="button"
            tabIndex={-1}
            aria-label="Toggle CRT Scanlines"
            aria-pressed={hud.crtEnabled}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleCrt();
            }}
            className={`h-9 px-2 text-[11px] font-mono-tabular border cursor-pointer ${
              hud.crtEnabled
                ? 'bg-[#0b1f36]/90 border-sky-500/70 text-sky-200'
                : 'bg-[#061322]/90 border-slate-700 text-slate-400'
            }`}
          >
            CRT
          </button>

          <button
            type="button"
            tabIndex={-1}
            aria-label={hud.muted ? 'Unmute Audio' : 'Mute Audio'}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleMute();
            }}
            className="w-9 h-9 flex items-center justify-center bg-[#061322]/90 hover:bg-[#0f2136] border border-slate-700 text-slate-200 cursor-pointer"
          >
            {hud.muted ? (
              <svg viewBox="0 0 24 24" className="w-4 h-4" aria-hidden="true">
                <path d="M5 9v6h4l5 4V5L9 9H5Z" fill="currentColor" />
                <line x1="17" y1="9" x2="21" y2="15" stroke="#ef4444" strokeWidth="2" />
                <line x1="21" y1="9" x2="17" y2="15" stroke="#ef4444" strokeWidth="2" />
              </svg>
            ) : (
              <svg viewBox="0 0 24 24" className="w-4 h-4" aria-hidden="true">
                <path d="M5 9v6h4l5 4V5L9 9H5Z" fill="currentColor" />
                <path d="M17 9a4 4 0 0 1 0 6" fill="none" stroke="currentColor" strokeWidth="1.8" />
              </svg>
            )}
          </button>

          <button
            type="button"
            tabIndex={-1}
            aria-label="Pause Game"
            onClick={(e) => {
              e.currentTarget.blur();
              onPause();
            }}
            className="w-9 h-9 flex items-center justify-center bg-[#061322]/90 hover:bg-[#0f2136] border border-slate-700 text-slate-200 cursor-pointer"
          >
            <svg viewBox="0 0 24 24" className="w-4 h-4" aria-hidden="true">
              <rect x="6" y="5" width="4" height="14" fill="currentColor" />
              <rect x="14" y="5" width="4" height="14" fill="currentColor" />
            </svg>
          </button>
        </div>
      </div>

      {/* BOTTOM BAR: Compact Active Tool Dock, Crew Vitals & Quick Crisis Emotes */}
      <div className="flex items-end justify-between gap-3">
        {/* Bottom-Left: Local Crew Vitals & Secret Role Clue */}
        {local && (
          <div className="bg-[#050e1b]/88 border border-slate-700/90 px-3 py-2 flex items-center gap-3">
            <div
              className="w-3 h-8 shrink-0 border border-slate-900"
              style={{ backgroundColor: local.hasDivingSuit ? '#facc15' : local.color.primary }}
            />
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs font-mono-tabular">
                <span className="font-bold text-slate-100">{local.name}</span>
                {hud.mode === 'saboteur' && (
                  <span
                    className={
                      local.role === 'saboteur' ? 'text-red-400 font-bold' : 'text-sky-300'
                    }
                  >
                    · {local.role === 'saboteur' ? 'SABOTEUR [X]' : 'CREW'}
                  </span>
                )}
                {local.hasDivingSuit && <span className="text-amber-300">· DIVING SUIT</span>}
                {local.caffeineTimer > 0 && <span className="text-orange-300">· CAFFEINATED</span>}
              </div>
              <div className="flex items-center gap-3 text-[11px] font-mono-tabular text-slate-300">
                <span>HP {local.hp}</span>
                <span className={local.oxygen < 45 ? 'text-red-400 font-bold' : 'text-cyan-300'}>
                  O2 {local.oxygen}%
                </span>
                {local.role === 'saboteur' && (
                  <span className="text-red-300">
                    SABOTAGE {local.sabotageCooldown > 0 ? `${Math.ceil(local.sabotageCooldown)}s` : 'READY'}
                  </span>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Bottom-Center: 4-Slot Tactile Tool Bar */}
        <div className="pointer-events-auto flex items-center gap-1.5 bg-[#050e1b]/90 border border-slate-700 p-1.5">
          {TOOL_META.map((t) => {
            const active = local?.tool === t.id;
            return (
              <button
                key={t.id}
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onSelectTool(t.id);
                }}
                className={`flex items-center gap-2 px-2.5 py-1.5 border text-left cursor-pointer transition-colors ${
                  active
                    ? 'bg-[#0e2944] border-[#38bdf8] text-white'
                    : 'bg-[#071322] border-slate-800 text-slate-400 hover:border-slate-600 hover:text-slate-200'
                }`}
              >
                <ToolIcon id={t.id} active={active} />
                <div className="hidden sm:block leading-tight">
                  <div className="text-[11px] font-display font-bold uppercase tracking-wide whitespace-nowrap">
                    [{t.key}] {t.name}
                  </div>
                  <div className="text-[9px] font-mono-tabular text-slate-400 whitespace-nowrap">
                    {t.role}
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        {/* Bottom-Right: Quick Office Emotes + Optional Mini-Sonar Readout */}
        <div className="flex flex-col items-end gap-2">
          {hud.miniSonarOpen && (
            <div className="bg-[#031214]/92 border border-emerald-600/80 p-2.5 w-44 text-[11px] font-mono-tabular text-emerald-300">
              <div className="flex justify-between border-b border-emerald-900 pb-1 mb-1">
                <span>MINI-SONAR</span>
                <span>{hud.monstersNearby} BIO</span>
              </div>
              <div className="space-y-0.5 text-[10px]">
                <div className="flex justify-between">
                  <span className="text-emerald-500">FLOOD</span>
                  <span>{Math.round(hud.totalFloodRatio * 100)}%</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-emerald-500">REACTOR</span>
                  <span>{hud.reactorHeat}°C</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-emerald-500">BREACHES</span>
                  <span>{hud.activeBreaches}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-emerald-500">FIRES</span>
                  <span>{hud.activeFires}</span>
                </div>
              </div>
            </div>
          )}

          <div className="pointer-events-auto flex items-center gap-1 bg-[#050e1b]/88 border border-slate-700 p-1">
            {(
              [
                { id: 'flood', key: 'Z', label: 'FLOOD' },
                { id: 'fire', key: 'C', label: 'FIRE' },
                { id: 'power', key: 'V', label: 'PWR' },
                { id: 'sos', key: 'B', label: 'SOS' },
              ] as Array<{ id: EmoteType; key: string; label: string }>
            ).map((em) => (
              <button
                key={em.id}
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onEmote(em.id);
                }}
                className="px-2 py-1 text-[10px] font-mono-tabular bg-[#0b192b] hover:bg-[#162d4a] border border-slate-700 text-slate-200 cursor-pointer whitespace-nowrap shrink-0"
              >
                [{em.key}] {em.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
