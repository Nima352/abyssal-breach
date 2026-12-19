import { useEffect, useRef, useState } from 'react';
import { BlackBoxModal } from './components/BlackBoxModal';
import { HudOverlay } from './components/HudOverlay';
import { LobbyPanel } from './components/LobbyPanel';
import { PauseModal } from './components/PauseModal';
import { TitleScreen } from './components/TitleScreen';
import { VoteModal } from './components/VoteModal';
import { GameEngine } from './game/GameEngine';
import { HudSnapshot, LobbyConfig } from './game/types';

const STORAGE_KEY = 'abyssal_breach_config_v1';

const DEFAULT_CONFIG: LobbyConfig = {
  playerName: 'Vance',
  playerColorId: 'hazard',
  mode: 'coop',
  rolePreference: 'random',
  aiCount: 3,
  localCoop: false,
  player2Name: 'Kowalski',
  player2ColorId: 'teal',
  lanUrl: 'ws://127.0.0.1:8080',
  crtEnabled: true,
};

function loadSavedConfig(): LobbyConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_CONFIG;
    return { ...DEFAULT_CONFIG, ...(JSON.parse(raw) as Partial<LobbyConfig>) };
  } catch {
    return DEFAULT_CONFIG;
  }
}

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);

  const [config, setConfig] = useState<LobbyConfig>(() => loadSavedConfig());
  const [lobbyOpen, setLobbyOpen] = useState(false);
  const [lanError, setLanError] = useState<string | null>(null);
  const [hud, setHud] = useState<HudSnapshot | null>(null);

  // Mount isolated 60 FPS Canvas2D simulation engine ONCE so HUD updates never tear down the canvas
  useEffect(() => {
    const engine = new GameEngine(config, (snapshot) => {
      setHud(snapshot);
    });
    engineRef.current = engine;

    engine.net.setCallbacks({
      onStatusChange: (_connected, error) => {
        setLanError(error);
        setHud(engine.getHudSnapshot());
      },
      onLobbyUpdate: () => {
        setHud(engine.getHudSnapshot());
      },
    });

    if (canvasRef.current) {
      engine.mount(canvasRef.current);
    }

    // Support ?autostart=1 for instant dive into active gameplay
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      engine.startMission();
    }

    return () => {
      engine.unmount();
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleConfigChange = (partial: Partial<LobbyConfig>) => {
    setConfig((prev) => {
      const next = { ...prev, ...partial };
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage quota errors
      }
      engineRef.current?.updateConfig(next);
      return next;
    });
  };

  const handleStart = () => {
    setLobbyOpen(false);
    engineRef.current?.startMission(config);
  };

  const handleConnectLan = () => {
    setLanError(null);
    engineRef.current?.net.connect(
      config.lanUrl,
      config.playerName || 'Captain',
      config.playerColorId,
      config.mode
    );
  };

  const handleDisconnectLan = () => {
    setLanError(null);
    engineRef.current?.net.disconnect();
  };

  const handleToggleCrt = () => {
    engineRef.current?.toggleCrt();
    handleConfigChange({ crtEnabled: !config.crtEnabled });
  };

  const phase = hud?.phase ?? 'title';
  const crtEnabled = hud?.crtEnabled ?? config.crtEnabled;

  return (
    <main className="relative w-screen h-screen overflow-hidden bg-[#02060d] flex items-center justify-center">
      {/* Isolated Full-Viewport Crisp Pixel-Art Canvas (480x270 upscaled cleanly) */}
      <canvas
        ref={canvasRef}
        data-testid="abyssal-canvas"
        className="pixel-canvas w-full h-full object-contain block cursor-crosshair"
      />

      {/* Optional Subtle Submarine CRT Scanlines & Abyssal Vignette */}
      {crtEnabled && (
        <div
          aria-hidden="true"
          className="fixed inset-0 pointer-events-none z-[5] crt-scanlines"
          style={{
            backgroundImage:
              'repeating-linear-gradient(to bottom, rgba(0,0,0,0) 0px, rgba(0,0,0,0) 2px, rgba(2,8,16,0.16) 3px, rgba(2,8,16,0.16) 4px), radial-gradient(circle at center, rgba(0,0,0,0) 62%, rgba(1,5,12,0.58) 100%)',
          }}
        />
      )}

      {/* Title Screen */}
      {phase === 'title' && (
        <TitleScreen
          config={config}
          lobbyOpen={lobbyOpen}
          onStart={handleStart}
          onToggleLobby={() => setLobbyOpen(true)}
          onToggleCrt={handleToggleCrt}
        />
      )}

      {/* Crew & LAN Lobby Customizer */}
      {phase === 'title' && lobbyOpen && (
        <LobbyPanel
          config={config}
          lanConnected={hud?.lanConnected ?? false}
          lanError={lanError}
          lanPeerCount={hud?.lanPeers ?? 0}
          onChange={handleConfigChange}
          onConnectLan={handleConnectLan}
          onDisconnectLan={handleDisconnectLan}
          onLaunch={handleStart}
          onClose={() => setLobbyOpen(false)}
        />
      )}

      {/* Active Playing Diegetic HUD */}
      {(phase === 'playing' || phase === 'voting') && hud && (
        <HudOverlay
          hud={hud}
          onSelectTool={(tool) => engineRef.current?.selectToolForP1(tool)}
          onEmote={(emote) => engineRef.current?.triggerEmoteForP1(emote)}
          onQuickSonar={() => engineRef.current?.triggerQuickSonar()}
          onToggleMiniSonar={() => engineRef.current?.toggleMiniSonar()}
          onToggleCrt={handleToggleCrt}
          onToggleMute={() => engineRef.current?.toggleMute()}
          onPause={() => engineRef.current?.togglePause()}
        />
      )}

      {/* Emergency 20s Crew Tribunal Vote Modal */}
      {phase === 'voting' && hud?.voteSession && (
        <VoteModal
          session={hud.voteSession}
          crew={hud.allCrew}
          localCrewId={hud.localCrew?.id ?? null}
          onVote={(targetId) => engineRef.current?.castPlayerVote(targetId)}
        />
      )}

      {/* Pause Modal */}
      {phase === 'paused' && hud && (
        <PauseModal
          depth={hud.depth}
          hullIntegrity={hud.hullIntegrity}
          crtEnabled={hud.crtEnabled}
          muted={hud.muted}
          onResume={() => engineRef.current?.togglePause()}
          onRestart={handleStart}
          onToggleCrt={handleToggleCrt}
          onToggleMute={() => engineRef.current?.toggleMute()}
          onTitle={() => engineRef.current?.returnToTitle()}
        />
      )}

      {/* Post-Voyage Black Box Flight Recorder */}
      {phase === 'gameover' && hud?.summary && (
        <BlackBoxModal
          summary={hud.summary}
          onRestart={handleStart}
          onTitle={() => engineRef.current?.returnToTitle()}
        />
      )}
    </main>
  );
}
