import React from 'react';
import { LobbyConfig } from '../game/types';

interface TitleScreenProps {
  config: LobbyConfig;
  lobbyOpen: boolean;
  onStart: () => void;
  onToggleLobby: () => void;
  onToggleCrt: () => void;
}

export const TitleScreen: React.FC<TitleScreenProps> = ({
  config,
  lobbyOpen,
  onStart,
  onToggleLobby,
  onToggleCrt,
}) => {
  return (
    <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between p-6 md:p-10">
      {/* Top Safe Zone: Bespoke Riveted Submarine Emblem & Title Lockup */}
      <div className="flex items-start justify-between gap-6">
        <div className="pointer-events-auto max-w-xl">
          <svg
            viewBox="0 0 460 90"
            className="w-[320px] sm:w-[420px] h-auto"
            role="img"
            aria-label="ABYSSAL BREACH"
          >
            {/* Heavy riveted pressure-hull plaque */}
            <path
              d="M10 10 L436 10 L452 26 L452 68 L438 82 L24 82 L8 66 L8 24 Z"
              fill="#071221"
              fillOpacity="0.94"
              stroke="#334155"
              strokeWidth="2.5"
            />
            <path
              d="M14 14 L434 14 L447 27 L447 65 L435 78 L26 78 L13 64 L13 26 Z"
              fill="none"
              stroke="#0ea5e9"
              strokeOpacity="0.35"
              strokeWidth="1"
            />
            {/* Hazard stripe trim */}
            <rect x="22" y="14" width="12" height="4" fill="#f59e0b" />
            <rect x="40" y="14" width="12" height="4" fill="#f59e0b" />
            <rect x="58" y="14" width="12" height="4" fill="#f59e0b" />
            {/* Corner steel rivets */}
            <circle cx="20" cy="26" r="2.2" fill="#64748b" />
            <circle cx="436" cy="26" r="2.2" fill="#64748b" />
            <circle cx="20" cy="66" r="2.2" fill="#64748b" />
            <circle cx="436" cy="66" r="2.2" fill="#64748b" />
            {/* Mini sonar crest icon */}
            <g transform="translate(32, 32)">
              <circle cx="14" cy="14" r="13" fill="#041c2c" stroke="#38bdf8" strokeWidth="1.8" />
              <circle cx="14" cy="14" r="7" fill="none" stroke="#10b981" strokeOpacity="0.55" strokeWidth="1" />
              <line x1="14" y1="14" x2="23" y2="7" stroke="#34d399" strokeWidth="2" />
              <circle cx="14" cy="14" r="2" fill="#f59e0b" />
            </g>
            {/* Title Typography */}
            <text
              x="74"
              y="52"
              fill="#f8fafc"
              fontFamily="Chakra Petch, sans-serif"
              fontWeight="700"
              fontSize="31"
              letterSpacing="2.5"
            >
              ABYSSAL BREACH
            </text>
            <text
              x="76"
              y="69"
              fill="#94a3b8"
              fontFamily="JetBrains Mono, monospace"
              fontWeight="500"
              fontSize="9.5"
              letterSpacing="0.8"
            >
              DEPTH 1,200M TO 3,200M · SUBMARINE CRISIS SIM
            </text>
          </svg>

          {/* Primary Menu Actions (<= 3 clean actions) */}
          {!lobbyOpen && (
            <div className="mt-5 flex flex-wrap items-center gap-3">
              <button
                type="button"
                data-start="true"
                onClick={onStart}
                className="px-6 py-3 bg-[#f59e0b] hover:bg-[#fbbf24] text-[#02060d] font-display font-bold text-base tracking-wider uppercase border-2 border-[#fef08a] shadow-[0_4px_0_#92400e] active:translate-y-0.5 transition-transform whitespace-nowrap shrink-0 cursor-pointer"
              >
                Dive Now
              </button>
              <button
                type="button"
                onClick={onToggleLobby}
                className="px-5 py-3 bg-[#091525] hover:bg-[#11233b] text-slate-100 font-display font-semibold text-sm tracking-wider uppercase border border-slate-500 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
              >
                Crew &amp; LAN Lobby
              </button>
              <button
                type="button"
                onClick={onToggleCrt}
                className="px-3.5 py-3 bg-[#060f1c] hover:bg-[#0d1c30] text-slate-300 font-mono-tabular text-xs uppercase border border-slate-700 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                aria-pressed={config.crtEnabled}
              >
                CRT: {config.crtEnabled ? 'ON' : 'OFF'}
              </button>
            </div>
          )}

          {/* Quiet current mission loadout metadata (zero pills) */}
          {!lobbyOpen && (
            <div className="mt-3 text-xs text-slate-300 font-mono-tabular hud-stroke flex flex-wrap items-center gap-2">
              <span>{config.mode === 'saboteur' ? 'Saboteur Aboard' : 'Deep-Sea Co-op'}</span>
              <span aria-hidden="true">·</span>
              <span>{config.localCoop ? '2P Local + ' : ''}{config.aiCount} AI Crew</span>
              <span aria-hidden="true">·</span>
              <span>Captain {config.playerName || 'Vance'}</span>
            </div>
          )}
        </div>
      </div>

      {/* Bottom Safe Margin: Flat, Borderless Single-Line Control Hint */}
      <div className="text-center text-xs text-slate-300/90 font-mono-tabular hud-stroke tracking-wide">
        WASD Walk/Climb/Swim · Mouse Aim &amp; Use Tool · E Doors &amp; Stations · 1-4 Tools · Space Sonar · Z/C/V/B Emotes · Enter Dive
      </div>
    </div>
  );
};
