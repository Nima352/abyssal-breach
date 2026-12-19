import React from 'react';
import { LobbyConfig, SUIT_COLORS } from '../game/types';

interface LobbyPanelProps {
  config: LobbyConfig;
  lanConnected: boolean;
  lanError: string | null;
  lanPeerCount: number;
  onChange: (partial: Partial<LobbyConfig>) => void;
  onConnectLan: () => void;
  onDisconnectLan: () => void;
  onLaunch: () => void;
  onClose: () => void;
}

export const LobbyPanel: React.FC<LobbyPanelProps> = ({
  config,
  lanConnected,
  lanError,
  lanPeerCount,
  onChange,
  onConnectLan,
  onDisconnectLan,
  onLaunch,
  onClose,
}) => {
  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-[#02060d]/70"
      role="dialog"
      aria-modal="true"
      aria-label="Crew and LAN Submarine Lobby"
    >
      <div className="w-full max-w-2xl bg-[#07111f] border-2 border-slate-600 shadow-lg text-slate-100 overflow-hidden">
        {/* Panel Header */}
        <div className="flex items-center justify-between px-6 py-4 bg-[#0c1a2e] border-b border-slate-700">
          <div>
            <h2 className="font-display text-xl font-bold tracking-wider uppercase text-slate-100">
              Submarine Crew &amp; LAN Lobby
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Configure your dive suit, crew mode, 2P local keyboard, or LAN WebSocket server.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close lobby"
            className="px-3 py-1.5 text-xs font-mono-tabular uppercase bg-[#13253d] hover:bg-[#1c3454] border border-slate-600 text-slate-200 cursor-pointer whitespace-nowrap shrink-0"
          >
            Close
          </button>
        </div>

        {/* Form Content */}
        <div className="p-6 space-y-5 max-h-[72vh] overflow-y-auto">
          {/* Row 1: Mission Mode & Role Preference */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <span className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
                Mission Mode
              </span>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => onChange({ mode: 'coop' })}
                  className={`px-2 py-2.5 text-[11px] font-display font-bold uppercase tracking-wide border cursor-pointer transition-colors whitespace-nowrap ${
                    config.mode === 'coop'
                      ? 'bg-[#0ea5e9]/20 border-[#38bdf8] text-[#e0f2fe]'
                      : 'bg-[#0b1626] border-slate-700 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Co-op Survival
                </button>
                <button
                  type="button"
                  onClick={() => onChange({ mode: 'saboteur' })}
                  className={`px-2 py-2.5 text-[11px] font-display font-bold uppercase tracking-wide border cursor-pointer transition-colors whitespace-nowrap ${
                    config.mode === 'saboteur'
                      ? 'bg-[#ef4444]/20 border-[#f87171] text-[#fee2e2]'
                      : 'bg-[#0b1626] border-slate-700 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Saboteur Aboard
                </button>
              </div>
            </div>

            {config.mode === 'saboteur' ? (
              <div>
                <span className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
                  Role Preference
                </span>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['random', 'crew', 'saboteur'] as const).map((pref) => (
                    <button
                      key={pref}
                      type="button"
                      onClick={() => onChange({ rolePreference: pref })}
                      className={`px-2 py-2.5 text-xs font-mono-tabular uppercase border cursor-pointer transition-colors ${
                        config.rolePreference === pref
                          ? 'bg-[#f59e0b]/20 border-[#f59e0b] text-[#fef3c7]'
                          : 'bg-[#0b1626] border-slate-700 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {pref}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div>
                <label
                  htmlFor="ai-crew-select"
                  className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2"
                >
                  AI Crewmates ({config.aiCount})
                </label>
                <div className="grid grid-cols-4 gap-1.5">
                  {[2, 3, 4, 5].map((cnt) => (
                    <button
                      key={cnt}
                      type="button"
                      onClick={() => onChange({ aiCount: cnt })}
                      className={`px-2 py-2.5 text-xs font-mono-tabular border cursor-pointer transition-colors ${
                        config.aiCount === cnt
                          ? 'bg-[#0ea5e9]/20 border-[#38bdf8] text-[#e0f2fe]'
                          : 'bg-[#0b1626] border-slate-700 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {cnt} Bots
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Row 2: Player 1 Identity & Suit Color */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 border-t border-slate-800">
            <div>
              <label
                htmlFor="p1-name"
                className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5"
              >
                Player 1 Callsign
              </label>
              <input
                id="p1-name"
                type="text"
                maxLength={14}
                value={config.playerName}
                onChange={(e) => onChange({ playerName: e.target.value })}
                placeholder="Captain"
                className="w-full px-3 py-2 bg-[#040a14] border border-slate-600 text-sm font-mono-tabular text-slate-100 focus:outline-none focus:border-[#38bdf8]"
              />
            </div>

            <div>
              <span className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                Dive Suit Color
              </span>
              <div className="flex flex-wrap gap-2">
                {SUIT_COLORS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    aria-label={`Select ${preset.name} suit`}
                    title={preset.name}
                    onClick={() => onChange({ playerColorId: preset.id })}
                    className={`w-8 h-8 border-2 cursor-pointer transition-transform ${
                      config.playerColorId === preset.id
                        ? 'border-white scale-110'
                        : 'border-slate-700 opacity-80 hover:opacity-100'
                    }`}
                    style={{ backgroundColor: preset.primary }}
                  />
                ))}
              </div>
            </div>
          </div>

          {/* Row 3: 2P Local Shared Keyboard & AI Count (when Saboteur mode) */}
          <div className="pt-3 border-t border-slate-800 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="flex items-center gap-2.5 text-sm text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.localCoop}
                  onChange={(e) => onChange({ localCoop: e.target.checked })}
                  className="w-4 h-4 accent-[#f59e0b]"
                />
                <span className="font-medium">2P Local Shared Keyboard</span>
                <span className="text-xs text-slate-400 font-mono-tabular">
                  (Arrows + Enter / R-Shift / Slash)
                </span>
              </label>

              {config.mode === 'saboteur' && (
                <div className="flex items-center gap-2">
                  <span className="text-xs text-slate-400 uppercase">AI Bots:</span>
                  {[2, 3, 4, 5].map((cnt) => (
                    <button
                      key={cnt}
                      type="button"
                      onClick={() => onChange({ aiCount: cnt })}
                      className={`px-2 py-1 text-xs font-mono-tabular border cursor-pointer ${
                        config.aiCount === cnt
                          ? 'bg-[#0ea5e9]/20 border-[#38bdf8] text-white'
                          : 'bg-[#0b1626] border-slate-700 text-slate-400'
                      }`}
                    >
                      {cnt}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {config.localCoop && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 bg-[#0a1524] p-3 border border-slate-800">
                <div>
                  <label
                    htmlFor="p2-name"
                    className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1"
                  >
                    Player 2 Callsign
                  </label>
                  <input
                    id="p2-name"
                    type="text"
                    maxLength={14}
                    value={config.player2Name}
                    onChange={(e) => onChange({ player2Name: e.target.value })}
                    className="w-full px-3 py-1.5 bg-[#040a14] border border-slate-600 text-sm font-mono-tabular text-slate-100"
                  />
                </div>
                <div>
                  <span className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1">
                    Player 2 Suit
                  </span>
                  <div className="flex gap-2">
                    {SUIT_COLORS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        aria-label={`Player 2 select ${preset.name}`}
                        onClick={() => onChange({ player2ColorId: preset.id })}
                        className={`w-7 h-7 border-2 cursor-pointer ${
                          config.player2ColorId === preset.id ? 'border-white' : 'border-slate-700'
                        }`}
                        style={{ backgroundColor: preset.primary }}
                      />
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Row 4: LAN WebSocket Host Connection */}
          <div className="pt-3 border-t border-slate-800">
            <label
              htmlFor="lan-url"
              className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5"
            >
              LAN Multiplayer Server (Optional WebSocket)
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                id="lan-url"
                type="text"
                value={config.lanUrl}
                onChange={(e) => onChange({ lanUrl: e.target.value })}
                placeholder="ws://192.168.1.42:8080"
                className="flex-1 px-3 py-2 bg-[#040a14] border border-slate-600 text-sm font-mono-tabular text-slate-100 focus:outline-none focus:border-[#38bdf8]"
              />
              {lanConnected ? (
                <button
                  type="button"
                  onClick={onDisconnectLan}
                  className="px-4 py-2 bg-red-900/60 hover:bg-red-800/80 border border-red-500 text-xs font-display font-bold uppercase tracking-wider text-red-100 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Disconnect ({lanPeerCount})
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onConnectLan}
                  className="px-4 py-2 bg-[#0e2238] hover:bg-[#16314f] border border-sky-500/70 text-xs font-display font-bold uppercase tracking-wider text-sky-200 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Connect LAN
                </button>
              )}
            </div>
            {lanError && <p className="text-xs text-amber-400 mt-1.5 font-mono-tabular">{lanError}</p>}
            {lanConnected && (
              <p className="text-xs text-emerald-400 mt-1.5 font-mono-tabular">
                Connected to LAN host · {lanPeerCount} crew synced
              </p>
            )}
          </div>
        </div>

        {/* Footer CTA */}
        <div className="flex items-center justify-between px-6 py-4 bg-[#0b1829] border-t border-slate-700">
          <span className="text-xs text-slate-400 font-mono-tabular">
            Target: Deep Outpost 3,200m
          </span>
          <button
            type="button"
            data-start="true"
            onClick={onLaunch}
            className="px-6 py-2.5 bg-[#f59e0b] hover:bg-[#fbbf24] text-[#02060d] font-display font-bold text-sm tracking-wider uppercase border-2 border-[#fef08a] shadow-[0_3px_0_#92400e] whitespace-nowrap shrink-0 cursor-pointer"
          >
            Launch Dive
          </button>
        </div>
      </div>
    </div>
  );
};
