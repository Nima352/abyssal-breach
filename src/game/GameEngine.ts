import { CrewBotController } from './ai/CrewBot';
import { SoundEngine } from './audio/SoundEngine';
import { CrewMember } from './entities/CrewMember';
import { angleBetween, clamp, dist } from './math';
import { NetworkManager } from './net/NetworkManager';
import { AbyssalWorld } from './ocean/AbyssalWorld';
import {
  LOWER_FLOOR,
  SUB_LEFT,
  SUB_RIGHT,
  Submarine,
  UPPER_FLOOR,
} from './sub/Submarine';
import {
  BlackBoxAward,
  CrewInput,
  CrewRole,
  EmoteType,
  GamePhase,
  HudSnapshot,
  LobbyConfig,
  RoomId,
  SUIT_COLORS,
  SuitColorPreset,
  ToolType,
  VIRTUAL_HEIGHT,
  VIRTUAL_WIDTH,
  VoteSession,
  VoyageSummary,
} from './types';
import { LightingAndEffects } from './vfx/LightingAndEffects';

const FIXED_DT = 1 / 60;
const BOT_NAMES = ['Eng. Reza', 'Capt. Sara', 'Tech. Ali', 'Dr. Mina', 'Intern Bob', 'Chief Nora'];
const TOOLS: ToolType[] = ['welder', 'wrench', 'extinguisher', 'baton'];

export function computeBlackBoxAwards(crew: CrewMember[]): BlackBoxAward[] {
  const awards: BlackBoxAward[] = [];
  if (crew.length === 0) return awards;

  const pickBest = (
    title: string,
    scoreFn: (c: CrewMember) => number,
    detailFn: (c: CrewMember, val: number) => string,
    minVal = 1
  ) => {
    let best: CrewMember | null = null;
    let bestVal = minVal - 0.0001;
    for (const c of crew) {
      const v = scoreFn(c);
      if (v > bestVal) {
        bestVal = v;
        best = c;
      }
    }
    if (best) {
      awards.push({
        title,
        recipientName: best.name,
        recipientColor: best.color.primary,
        detail: detailFn(best, bestVal),
      });
    }
  };

  pickBest(
    'Flex-Tape Legend',
    (c) => c.stats.breachesWelded,
    (_c, v) => `${v} hull ${v === 1 ? 'breach' : 'breaches'} welded shut`
  );
  pickBest(
    'Deep-Sea Sniper',
    (c) => c.stats.monsterDamage,
    (_c, v) => `${Math.round(v)} turret damage to abyssal fauna`
  );
  pickBest(
    'Aquaman',
    (c) => c.stats.submergedSeconds,
    (_c, v) => `Spent ${Math.round(v)}s completely underwater`,
    3
  );
  pickBest(
    'Door Slammer',
    (c) => c.stats.doorsSlammedOnCrew,
    (_c, v) => `Locked coworkers in flooded rooms ${v} ${v === 1 ? 'time' : 'times'}`
  );
  pickBest(
    'Espresso Overlord',
    (c) => c.stats.coffeesDrank,
    (_c, v) => `Downed ${v} cups of lukewarm Lounge espresso`
  );
  pickBest(
    'Captain Chaos',
    (c) => c.stats.emergenciesCaused + c.stats.stunsLanded,
    (c) =>
      c.role === 'saboteur'
        ? `Caused ${c.stats.emergenciesCaused} covert system crises`
        : `Zapped teammates ${c.stats.stunsLanded} times & kept HR busy`
  );

  // Guarantee at least 3 entertaining awards even on a short dive
  if (awards.length < 3) {
    const first = crew[0];
    awards.push({
      title: 'Submarine Intern',
      recipientName: first.name,
      recipientColor: first.color.primary,
      detail: 'Survived orientation without reading the reactor manual',
    });
  }
  return awards.slice(0, 6);
}

export class GameEngine {
  public sub = new Submarine();
  public world = new AbyssalWorld();
  public vfx = new LightingAndEffects();
  public sound = new SoundEngine();
  public bots = new CrewBotController();
  public net = new NetworkManager();

  public crew: CrewMember[] = [];
  public phase: GamePhase = 'title';
  public config: LobbyConfig;

  public elapsedSeconds = 0;
  public totalBreachesWelded = 0;
  public sonarCooldown = 0;
  public intercomCooldown = 0;
  public miniSonarOpen = false;
  public crtEnabled = true;

  public voteSession: VoteSession | null = null;
  public summary: VoyageSummary | null = null;
  public shipLog: string[] = [];
  private witnessedClues: Array<{ speakerName: string; speakerColor: string; text: string }> = [];
  private titleSonarTimer = 2.2;
  private deepCreakTimer = 4.0;

  // Internal simulation & rendering loop
  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private rafId: number | null = null;
  private lastTimestamp = 0;
  private accumulator = 0;
  private tickCount = 0;
  private hudEmitTimer = 0;
  private onHudUpdate: (snap: HudSnapshot) => void;

  // Crisis director timers
  private crisisTimer = 11.5; // approachable opening 11s
  private obstacleTimer = 14.0;
  private leviathanSpawned = false;
  private prevBlackout = false;
  private turretFireCooldowns = new Map<string, number>();

  // Unified Input State (1P + 2P Local Co-op)
  private keys = new Set<string>();
  private mouseDown = false;
  private mouseVirtualX = 280;
  private mouseVirtualY = 120;
  private p1JustPressed = {
    interact: false,
    sonar: false,
    sabotage: false,
    toolSelect: null as ToolType | null,
    emote: null as EmoteType | null,
  };
  private p2JustPressed = {
    interact: false,
    sonar: false,
    sabotage: false,
    toolSelect: null as ToolType | null,
    emote: null as EmoteType | null,
  };

  // Bound event listeners for clean disposal
  private handleKeyDownBound: (e: KeyboardEvent) => void;
  private handleKeyUpBound: (e: KeyboardEvent) => void;
  private handleBlurBound: () => void;
  private handleMouseMoveBound: (e: MouseEvent) => void;
  private handleMouseDownBound: (e: MouseEvent) => void;
  private handleMouseUpBound: () => void;
  private handleWheelBound: (e: WheelEvent) => void;
  private handleContextMenuBound: (e: MouseEvent) => void;

  constructor(initialConfig: LobbyConfig, onHudUpdate: (snap: HudSnapshot) => void) {
    this.config = { ...initialConfig };
    this.crtEnabled = initialConfig.crtEnabled;
    this.onHudUpdate = onHudUpdate;

    this.handleKeyDownBound = this.onKeyDown.bind(this);
    this.handleKeyUpBound = this.onKeyUp.bind(this);
    this.handleBlurBound = this.clearInputs.bind(this);
    this.handleMouseMoveBound = this.onMouseMove.bind(this);
    this.handleMouseDownBound = this.onMouseDown.bind(this);
    this.handleMouseUpBound = this.onMouseUp.bind(this);
    this.handleWheelBound = this.onWheel.bind(this);
    this.handleContextMenuBound = (e: MouseEvent) => e.preventDefault();

    this.setupTitleDemoCrew();
  }

  public mount(canvas: HTMLCanvasElement): void {
    this.canvas = canvas;
    this.canvas.width = VIRTUAL_WIDTH;
    this.canvas.height = VIRTUAL_HEIGHT;
    this.ctx = canvas.getContext('2d', { alpha: false });
    if (this.ctx) {
      this.ctx.imageSmoothingEnabled = false;
    }

    window.addEventListener('keydown', this.handleKeyDownBound);
    window.addEventListener('keyup', this.handleKeyUpBound);
    window.addEventListener('blur', this.handleBlurBound);
    document.addEventListener('visibilitychange', this.handleBlurBound);
    canvas.addEventListener('mousemove', this.handleMouseMoveBound);
    canvas.addEventListener('mousedown', this.handleMouseDownBound);
    window.addEventListener('mouseup', this.handleMouseUpBound);
    canvas.addEventListener('wheel', this.handleWheelBound, { passive: true });
    canvas.addEventListener('contextmenu', this.handleContextMenuBound);

    this.lastTimestamp = performance.now();
    this.emitHud();
    this.loop(this.lastTimestamp);
  }

  public unmount(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    window.removeEventListener('keydown', this.handleKeyDownBound);
    window.removeEventListener('keyup', this.handleKeyUpBound);
    window.removeEventListener('blur', this.handleBlurBound);
    document.removeEventListener('visibilitychange', this.handleBlurBound);
    window.removeEventListener('mouseup', this.handleMouseUpBound);
    if (this.canvas) {
      this.canvas.removeEventListener('mousemove', this.handleMouseMoveBound);
      this.canvas.removeEventListener('mousedown', this.handleMouseDownBound);
      this.canvas.removeEventListener('wheel', this.handleWheelBound);
      this.canvas.removeEventListener('contextmenu', this.handleContextMenuBound);
    }
    this.sound.dispose();
    this.net.disconnect();
  }

  public updateConfig(partial: Partial<LobbyConfig>): void {
    this.config = { ...this.config, ...partial };
    if (partial.crtEnabled !== undefined) {
      this.crtEnabled = partial.crtEnabled;
    }
    if (this.phase === 'title') {
      this.setupTitleDemoCrew();
    }
    this.emitHud();
  }

  private getColorPreset(id: string): SuitColorPreset {
    return SUIT_COLORS.find((c) => c.id === id) ?? SUIT_COLORS[0];
  }

  private setupTitleDemoCrew(): void {
    this.sub.reset();
    this.world.reset();
    this.vfx.reset();
    this.titleSonarTimer = 1.4;
    // Spawn a bioluminescent Volt Jelly swimming peacefully ahead of the sweeping bow floodlight!
    const showcaseJelly = this.world.spawnMonster('jelly', this.sub);
    showcaseJelly.x = 445;
    showcaseJelly.y = 128;
    showcaseJelly.revealedTimer = 999;

    const pColor = this.getColorPreset(this.config.playerColorId);
    this.crew = [
      new CrewMember('demo_1', this.config.playerName || 'Capt. Sara', pColor, 224, UPPER_FLOOR, false, 0),
      new CrewMember('demo_2', 'Eng. Reza', SUIT_COLORS[1], 348, UPPER_FLOOR, false, 0),
      new CrewMember('demo_3', 'Dr. Mina', SUIT_COLORS[2], 130, LOWER_FLOOR, false, 0),
      new CrewMember('demo_4', 'Intern Bob', SUIT_COLORS[3], 255, LOWER_FLOOR, false, 0),
    ];
  }

  public startMission(overrideConfig?: Partial<LobbyConfig>): void {
    if (overrideConfig) {
      this.config = { ...this.config, ...overrideConfig };
      if (overrideConfig.crtEnabled !== undefined) {
        this.crtEnabled = overrideConfig.crtEnabled;
      }
    }

    this.sound.init();
    this.clearInputs();
    this.sub.reset();
    this.world.reset();
    this.vfx.reset();
    this.bots.reset();

    this.elapsedSeconds = 0;
    this.totalBreachesWelded = 0;
    this.sonarCooldown = 0;
    this.intercomCooldown = 12;
    this.crisisTimer = 9.5;
    this.obstacleTimer = 14;
    this.leviathanSpawned = false;
    this.prevBlackout = false;
    this.voteSession = null;
    this.summary = null;
    this.witnessedClues = [];
    this.deepCreakTimer = 3.5;
    this.shipLog = ['00:00 — Submersible launched at 1,200m. Destination: Outpost 3,200m.'];
    this.turretFireCooldowns.clear();

    // Build crew roster (Player 1, optional Player 2, + AI Crewmates)
    this.crew = [];
    const usedColorIds = new Set<string>();
    const p1Color = this.getColorPreset(this.config.playerColorId);
    usedColorIds.add(p1Color.id);

    // Spawn Player 1 in open Gunnery center facing forward
    const p1 = new CrewMember(
      'p1',
      (this.config.playerName || 'Captain').trim() || 'Captain',
      p1Color,
      230,
      UPPER_FLOOR,
      true,
      1,
      'crew'
    );
    this.crew.push(p1);

    if (this.config.localCoop) {
      const p2Color = this.getColorPreset(this.config.player2ColorId);
      usedColorIds.add(p2Color.id);
      const p2 = new CrewMember(
        'p2',
        (this.config.player2Name || 'Chief').trim() || 'Chief',
        p2Color,
        215,
        LOWER_FLOOR,
        true,
        2,
        'crew'
      );
      this.crew.push(p2);
    }

    const aiCount = clamp(this.config.aiCount, 2, 5);
    const availableColors = SUIT_COLORS.filter((c) => !usedColorIds.has(c.id));
    const spawnSpots: Array<[number, number]> = [
      [118, UPPER_FLOOR],
      [340, UPPER_FLOOR],
      [126, LOWER_FLOOR],
      [230, LOWER_FLOOR],
      [338, LOWER_FLOOR],
    ];

    for (let i = 0; i < aiCount; i++) {
      const color = availableColors[i % availableColors.length] ?? SUIT_COLORS[(i + 1) % SUIT_COLORS.length];
      const [sx, sy] = spawnSpots[i % spawnSpots.length];
      const bot = new CrewMember(
        `bot_${i + 1}`,
        BOT_NAMES[i % BOT_NAMES.length],
        color,
        sx,
        sy,
        false,
        0,
        'crew'
      );
      this.crew.push(bot);
    }

    // Assign Secret Saboteur role if in Saboteur Aboard mode!
    if (this.config.mode === 'saboteur' && this.crew.length >= 2) {
      let sabIndex = 0;
      if (this.config.rolePreference === 'saboteur') {
        sabIndex = 0; // Player 1
      } else if (this.config.rolePreference === 'crew') {
        // Assign to a bot (or P2)
        const nonP1 = this.crew.slice(1);
        sabIndex = 1 + Math.floor(Math.random() * nonP1.length);
      } else {
        sabIndex = Math.floor(Math.random() * this.crew.length);
      }
      this.crew[sabIndex].role = 'saboteur';
      if (sabIndex === 0) {
        this.addLog('SECRET BRIEFING: You are the SABOTEUR. Press [X] near systems or doors to sabotage!');
      } else {
        this.addLog('SECURITY ALERT: Intelligence reports a Saboteur aboard. Watch the crew!');
      }
    }

    this.setPhase('playing');
    this.sound.playSonarPing();
    this.world.emitSonarPing(this.sub);
    this.emitHud();
  }

  public setPhase(next: GamePhase): void {
    this.phase = next;
    if (typeof document !== 'undefined') {
      document.body.dataset.state = next === 'voting' ? 'playing' : next;
      if (next === 'playing') {
        const active = document.activeElement as HTMLElement | null;
        if (active && active !== document.body) {
          active.blur();
        }
      }
    }
    this.emitHud();
  }

  public togglePause(): void {
    if (this.phase === 'playing') {
      this.clearInputs();
      this.setPhase('paused');
    } else if (this.phase === 'paused') {
      this.clearInputs();
      this.setPhase('playing');
    }
  }

  public returnToTitle(): void {
    this.clearInputs();
    this.sound.setUnderwater(false);
    this.setupTitleDemoCrew();
    this.setPhase('title');
  }

  public toggleMute(): void {
    this.sound.init();
    this.sound.toggleMute();
    this.emitHud();
  }

  public toggleCrt(): void {
    this.crtEnabled = !this.crtEnabled;
    this.config.crtEnabled = this.crtEnabled;
    this.emitHud();
  }

  public toggleMiniSonar(): void {
    this.miniSonarOpen = !this.miniSonarOpen;
    this.emitHud();
  }

  public selectToolForP1(tool: ToolType): void {
    this.p1JustPressed.toolSelect = tool;
  }

  public triggerEmoteForP1(emote: EmoteType): void {
    this.p1JustPressed.emote = emote;
  }

  public triggerQuickSonar(): void {
    this.sound.init();
    if (this.phase === 'playing' && this.sonarCooldown <= 0 && !this.sub.blackout) {
      this.sonarCooldown = 4.5;
      this.world.emitSonarPing(this.sub);
      this.sound.playSonarPing();
      this.emitHud();
    }
  }

  public castPlayerVote(targetId: string): void {
    if (!this.voteSession || this.voteSession.resolved) return;
    const p1 = this.crew.find((c) => c.playerSlot === 1);
    if (!p1 || !p1.alive || p1.inBrig) return;
    this.voteSession.votes[p1.id] = targetId;
    this.sound.playEmoteChirp();
    this.net.sendVote(p1.id, targetId);

    // Have AI crew cast their votes once player votes!
    this.castBotVotes();
    this.resolveVoteSession();
    this.emitHud();
  }

  private castBotVotes(): void {
    if (!this.voteSession) return;
    const eligible = this.crew.filter((c) => c.alive && !c.inBrig);
    for (const bot of eligible) {
      if (bot.isPlayer || this.voteSession.votes[bot.id]) continue;
      // Bots suspect whoever caused emergencies or was near broken gear, else 45% skip
      if (Math.random() < 0.42) {
        this.voteSession.votes[bot.id] = 'skip';
      } else {
        const suspects = eligible.filter((c) => c.id !== bot.id);
        const weighted = suspects.sort((a, b) => b.stats.emergenciesCaused - a.stats.emergenciesCaused);
        const pick =
          weighted[0] && weighted[0].stats.emergenciesCaused > 0 && Math.random() < 0.65
            ? weighted[0]
            : suspects[Math.floor(Math.random() * suspects.length)];
        this.voteSession.votes[bot.id] = pick ? pick.id : 'skip';
      }
    }
  }

  private resolveVoteSession(): void {
    if (!this.voteSession || this.voteSession.resolved) return;
    this.voteSession.resolved = true;

    const tally = new Map<string, number>();
    for (const target of Object.values(this.voteSession.votes)) {
      tally.set(target, (tally.get(target) ?? 0) + 1);
    }

    let topId = 'skip';
    let topCount = 0;
    let tie = false;
    for (const [id, count] of tally.entries()) {
      if (count > topCount) {
        topCount = count;
        topId = id;
        tie = false;
      } else if (count === topCount) {
        tie = true;
      }
    }

    if (tie || topId === 'skip' || topCount === 0) {
      this.voteSession.ejectedId = null;
      this.voteSession.resultText = 'No majority reached. Nobody was locked in the Brig.';
      this.addLog('TRIBUNAL: Vote skipped — crew returned to stations.');
    } else {
      const target = this.crew.find((c) => c.id === topId);
      if (target) {
        target.inBrig = true;
        target.activeStationId = null;
        this.voteSession.ejectedId = target.id;
        if (target.role === 'saboteur') {
          this.voteSession.resultText = `${target.name} WAS THE SABOTEUR! Locked in Brig — +20% Hull & Morale Boost!`;
          this.sub.hullIntegrity = clamp(this.sub.hullIntegrity + 20, 0, 100);
          for (const st of this.sub.stations) {
            st.health = Math.min(100, st.health + 25);
          }
          this.addLog(`TRIBUNAL: ${target.name} exposed as the Saboteur and thrown in the Brig!`);
        } else {
          this.voteSession.resultText = `${target.name} was thrown in the Brig... They were INNOCENT!`;
          this.addLog(`TRIBUNAL: ${target.name} wrongly brigged! The Saboteur still walks free...`);
        }
      }
    }
    this.voteSession.timeRemaining = 2.8; // brief result display before resuming
  }

  public addLog(msg: string): void {
    const mins = Math.floor(this.elapsedSeconds / 60);
    const secs = Math.floor(this.elapsedSeconds % 60);
    const ts = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
    this.shipLog.unshift(`${ts} — ${msg}`);
    if (this.shipLog.length > 14) this.shipLog.pop();
  }

  private clearInputs(): void {
    this.keys.clear();
    this.mouseDown = false;
  }

  private screenToVirtual(clientX: number, clientY: number): { x: number; y: number } {
    if (!this.canvas) return { x: this.mouseVirtualX, y: this.mouseVirtualY };
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return { x: this.mouseVirtualX, y: this.mouseVirtualY };
    return {
      x: ((clientX - rect.left) / rect.width) * VIRTUAL_WIDTH,
      y: ((clientY - rect.top) / rect.height) * VIRTUAL_HEIGHT,
    };
  }

  private onMouseMove(e: MouseEvent): void {
    const pos = this.screenToVirtual(e.clientX, e.clientY);
    this.mouseVirtualX = pos.x;
    this.mouseVirtualY = pos.y;
  }

  private onMouseDown(e: MouseEvent): void {
    if (e.button !== 0) return;
    this.sound.init();
    const pos = this.screenToVirtual(e.clientX, e.clientY);
    this.mouseVirtualX = pos.x;
    this.mouseVirtualY = pos.y;
    this.mouseDown = true;
  }

  private onMouseUp(): void {
    this.mouseDown = false;
  }

  private onWheel(e: WheelEvent): void {
    if (this.phase !== 'playing') return;
    const p1 = this.crew.find((c) => c.playerSlot === 1);
    if (!p1) return;
    const idx = TOOLS.indexOf(p1.tool);
    const nextIdx = (idx + (e.deltaY > 0 ? 1 : -1) + TOOLS.length) % TOOLS.length;
    this.p1JustPressed.toolSelect = TOOLS[nextIdx];
  }

  private onKeyDown(e: KeyboardEvent): void {
    // Ignore typing inside input fields on Lobby screen
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

    const code = e.code;

    // Title screen Enter / Space starts game immediately!
    if (this.phase === 'title') {
      if (code === 'Enter' || code === 'Space') {
        e.preventDefault();
        this.startMission();
      }
      return;
    }

    if (code === 'Escape' || code === 'KeyP') {
      if (this.phase === 'playing') {
        // If P1 is manning a station, Esc exits station first
        const p1 = this.crew.find((c) => c.playerSlot === 1);
        if (code === 'Escape' && p1 && p1.activeStationId) {
          this.exitStation(p1);
          return;
        }
        e.preventDefault();
        this.togglePause();
        return;
      } else if (this.phase === 'paused') {
        e.preventDefault();
        this.togglePause();
        return;
      }
    }

    if (code === 'KeyM') {
      this.toggleMute();
      return;
    }

    if (this.phase !== 'playing') return;

    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(code)) {
      e.preventDefault();
    }

    const wasDown = this.keys.has(code);
    this.keys.add(code);

    if (!wasDown) {
      // Player 1 edge-triggered actions
      if (code === 'KeyE') this.p1JustPressed.interact = true;
      if (code === 'Space') this.p1JustPressed.sonar = true;
      if (code === 'KeyX') this.p1JustPressed.sabotage = true;
      if (code === 'Digit1') this.p1JustPressed.toolSelect = 'welder';
      if (code === 'Digit2') this.p1JustPressed.toolSelect = 'wrench';
      if (code === 'Digit3') this.p1JustPressed.toolSelect = 'extinguisher';
      if (code === 'Digit4') this.p1JustPressed.toolSelect = 'baton';
      if (code === 'KeyQ') {
        const p1 = this.crew.find((c) => c.playerSlot === 1);
        if (p1) {
          const next = TOOLS[(TOOLS.indexOf(p1.tool) + 1) % TOOLS.length];
          this.p1JustPressed.toolSelect = next;
        }
      }
      if (code === 'KeyZ') this.p1JustPressed.emote = 'flood';
      if (code === 'KeyC') this.p1JustPressed.emote = 'fire';
      if (code === 'KeyV') this.p1JustPressed.emote = 'power';
      if (code === 'KeyB') this.p1JustPressed.emote = 'sos';

      // Player 2 Local Co-op edge-triggered actions
      if (code === 'Enter') this.p2JustPressed.interact = true;
      if (code === 'ShiftRight') {
        const p2 = this.crew.find((c) => c.playerSlot === 2);
        if (p2) {
          const next = TOOLS[(TOOLS.indexOf(p2.tool) + 1) % TOOLS.length];
          this.p2JustPressed.toolSelect = next;
        }
      }
      if (code === 'Backslash') this.p2JustPressed.sabotage = true;
    }
  }

  private onKeyUp(e: KeyboardEvent): void {
    this.keys.delete(e.code);
  }

  private buildP1Input(p1: CrewMember): CrewInput {
    const moveX = (this.keys.has('KeyD') ? 1 : 0) - (this.keys.has('KeyA') ? 1 : 0);
    const moveY = (this.keys.has('KeyS') ? 1 : 0) - (this.keys.has('KeyW') ? 1 : 0);
    // Aim coordinate converted into sub-local space
    const aimX = this.mouseVirtualX;
    const aimY = this.mouseVirtualY - this.sub.verticalOffset;

    const inp: CrewInput = {
      moveX,
      moveY,
      aimX,
      aimY,
      useTool: this.mouseDown || this.keys.has('KeyF'),
      interactPressed: this.p1JustPressed.interact,
      sonarPressed: this.p1JustPressed.sonar,
      sabotagePressed: this.p1JustPressed.sabotage,
      toolSelect: this.p1JustPressed.toolSelect,
      emote: this.p1JustPressed.emote,
    };

    // Consume single-frame edge triggers
    this.p1JustPressed.interact = false;
    this.p1JustPressed.sonar = false;
    this.p1JustPressed.sabotage = false;
    this.p1JustPressed.toolSelect = null;
    this.p1JustPressed.emote = null;
    return inp;
  }

  private buildP2Input(p2: CrewMember): CrewInput {
    const moveX = (this.keys.has('ArrowRight') ? 1 : 0) - (this.keys.has('ArrowLeft') ? 1 : 0);
    const moveY = (this.keys.has('ArrowDown') ? 1 : 0) - (this.keys.has('ArrowUp') ? 1 : 0);
    const inp: CrewInput = {
      moveX,
      moveY,
      aimX: p2.x + (moveX !== 0 ? moveX : p2.facing) * 28,
      aimY: p2.y - 10 + moveY * 16,
      useTool: this.keys.has('Slash'),
      interactPressed: this.p2JustPressed.interact,
      sonarPressed: false,
      sabotagePressed: this.p2JustPressed.sabotage,
      toolSelect: this.p2JustPressed.toolSelect,
      emote: this.p2JustPressed.emote,
    };

    this.p2JustPressed.interact = false;
    this.p2JustPressed.sonar = false;
    this.p2JustPressed.sabotage = false;
    this.p2JustPressed.toolSelect = null;
    this.p2JustPressed.emote = null;
    return inp;
  }

  private loop(timestamp: number): void {
    const rawDt = Math.min(0.05, Math.max(0, (timestamp - this.lastTimestamp) / 1000));
    this.lastTimestamp = timestamp;

    if (this.phase === 'title') {
      this.stepTitleDemo(rawDt);
      this.render(timestamp / 1000);
    } else if (this.phase === 'playing') {
      this.accumulator += rawDt;
      while (this.accumulator >= FIXED_DT) {
        this.stepSimulation(FIXED_DT, rawDt);
        this.accumulator -= FIXED_DT;
      }
      this.render(timestamp / 1000);
      this.hudEmitTimer += rawDt;
      if (this.hudEmitTimer >= 0.09) {
        this.hudEmitTimer = 0;
        this.emitHud();
      }
    } else if (this.phase === 'voting') {
      this.stepVoting(rawDt);
    }
    // paused & gameover keep the last crisp frame frozen on canvas without burning CPU!

    this.rafId = requestAnimationFrame((ts) => this.loop(ts));
  }

  private stepTitleDemo(dt: number): void {
    this.sub.step(dt, true);
    this.world.step(dt, this.sub, true);
    this.titleSonarTimer -= dt;
    if (this.titleSonarTimer <= 0) {
      this.titleSonarTimer = 4.4;
      this.world.emitSonarPing(this.sub, 'green');
    }
    for (const c of this.crew) {
      const inp = this.bots.computeInput(c, dt, this.sub, this.world, this.crew);
      c.step(dt, inp, this.sub, true);
    }
    this.vfx.step(dt, dt, this.sub, this.crew);
  }

  private stepVoting(dt: number): void {
    if (!this.voteSession) {
      this.setPhase('playing');
      return;
    }
    this.voteSession.timeRemaining -= dt;
    if (!this.voteSession.resolved && this.voteSession.timeRemaining <= 0) {
      this.castBotVotes();
      this.resolveVoteSession();
      this.emitHud();
    } else if (this.voteSession.resolved && this.voteSession.timeRemaining <= 0) {
      this.voteSession = null;
      this.setPhase('playing');
    } else {
      this.hudEmitTimer += dt;
      if (this.hudEmitTimer >= 0.25) {
        this.hudEmitTimer = 0;
        this.emitHud();
      }
    }
  }

  /**
   * Deterministic Fixed-Timestep Simulation Step (also callable directly by unit tests!).
   */
  public stepSimulation(dt: number, realDt = dt): void {
    // Hitstop pauses gameplay physics while screen shake & visual timers tick smoothly
    if (this.vfx.hitstopTimer > 0) {
      this.vfx.step(0, realDt, this.sub, this.crew);
      return;
    }

    this.tickCount++;
    this.elapsedSeconds += dt;
    if (this.sonarCooldown > 0) this.sonarCooldown = Math.max(0, this.sonarCooldown - dt);
    if (this.intercomCooldown > 0) this.intercomCooldown = Math.max(0, this.intercomCooldown - dt);

    for (const [id, cd] of this.turretFireCooldowns.entries()) {
      if (cd <= dt) this.turretFireCooldowns.delete(id);
      else this.turretFireCooldowns.set(id, cd - dt);
    }

    // Reset helm thrust unless actively steered this tick
    this.sub.helmThrustY = 0;

    // 1. Process Crew Inputs, Interactions, Stations, Tools & Sabotage
    for (const c of this.crew) {
      let input: CrewInput;
      if (c.playerSlot === 1) {
        input = this.buildP1Input(c);
      } else if (c.playerSlot === 2) {
        input = this.buildP2Input(c);
      } else {
        input = this.bots.computeInput(c, dt, this.sub, this.world, this.crew);
      }

      if (input.emote) {
        this.sound.playEmoteChirp();
      }

      // Handle Station Controls (Helm / Turrets)
      if (c.activeStationId) {
        this.handleActiveStation(c, input, dt);
      } else {
        if (input.interactPressed) {
          this.handleInteract(c);
        }
        if (input.sabotagePressed && c.role === 'saboteur' && c.sabotageCooldown <= 0) {
          this.handleSabotageAction(c);
        }
        if (input.useTool && c.alive && !c.inBrig && c.stunTimer <= 0) {
          this.handleToolAction(c, input, dt);
        }
      }

      c.step(dt, input, this.sub, false);
    }

    // 2. Step Submarine Flooding, Power, Buoyancy, O2, Reactor
    this.sub.step(dt, false);

    // Blackout audio transition
    if (this.sub.blackout && !this.prevBlackout) {
      this.sound.playBlackout();
      this.sound.playKlaxon();
      this.vfx.addShake(0.35);
      this.addLog('POWER FAILURE: Main bus tripped — Shipwide Blackout!');
    }
    this.prevBlackout = this.sub.blackout;

    if (this.sub.breaches.length > 0) {
      this.sound.playBreachSpray();
    }

    // Deep metallic hull creaking audio below 2,400m depth!
    if (this.sub.depth >= 2400) {
      this.deepCreakTimer -= dt;
      if (this.deepCreakTimer <= 0) {
        this.deepCreakTimer = 6.5 + Math.random() * 5.0;
        this.sound.playHullCreak();
        this.vfx.addShake(0.08);
      }
    }

    // Dynamic underwater audio muffling based on local Player 1's head submersion!
    const p1 = this.crew.find((c) => c.playerSlot === 1);
    if (p1) {
      this.sound.setUnderwater(p1.isHeadSubmerged);
    }

    // 3. Crisis Escalation Director
    this.stepCrisisDirector(dt);

    // 4. Step Exterior Ocean, Monsters, Projectiles & Handle Impacts
    this.world.step(dt, this.sub, false);
    this.processOceanImpacts();

    // 5. Step Lighting, Particles & Verlet Cables
    this.vfx.step(dt, realDt, this.sub, this.crew);

    // 6. Optional LAN state sync pulse (every 6 ticks)
    if (this.net.isConnected() && this.tickCount % 6 === 0) {
      this.net.sendStateSnapshot(
        this.tickCount,
        Math.round(this.sub.depth),
        Math.round(this.sub.hullIntegrity),
        this.sub.blackout
      );
    }

    // 7. Check Win / Loss Conditions
    this.checkVoyageOutcome();
  }

  private handleActiveStation(c: CrewMember, input: CrewInput, dt: number): void {
    const st = this.sub.getStationById(c.activeStationId!);
    if (!st || !c.alive || c.stunTimer > 0) {
      this.exitStation(c);
      return;
    }

    if (input.interactPressed) {
      this.exitStation(c);
      return;
    }

    if (st.type === 'helm') {
      this.sub.helmThrustY = input.moveY;
      if (Math.abs(input.moveX) > 0.2) {
        this.sub.forwardSpeed = clamp(this.sub.forwardSpeed + input.moveX * 0.9 * dt, 0.45, 1.55);
      }
      if (input.sonarPressed && this.sonarCooldown <= 0 && !this.sub.blackout) {
        this.sonarCooldown = 4.5;
        this.world.emitSonarPing(this.sub);
        this.sound.playSonarPing();
      }
    } else if (st.type === 'dorsal_turret' || st.type === 'ventral_turret') {
      const isDorsal = st.type === 'dorsal_turret';
      const anchor = isDorsal ? this.sub.dorsalTurretAnchor : this.sub.ventralTurretAnchor;
      let angle = angleBetween(anchor.x, anchor.y, input.aimX, input.aimY);

      // Constrain dorsal arc upward (-PI..0) and ventral arc downward (0..PI)
      if (isDorsal) {
        if (angle > 0.15 && angle < Math.PI * 0.5) angle = -0.15;
        else if (angle >= Math.PI * 0.5) angle = -Math.PI + 0.15;
        this.sub.dorsalTurretAngle = angle;
      } else {
        if (angle < -0.15 && angle > -Math.PI * 0.5) angle = 0.15;
        else if (angle <= -Math.PI * 0.5) angle = Math.PI - 0.15;
        this.sub.ventralTurretAngle = angle;
      }

      if (input.useTool && !this.sub.blackout && !this.turretFireCooldowns.has(c.id)) {
        this.turretFireCooldowns.set(c.id, 0.22);
        const proj = this.world.fireTurret(isDorsal ? 'dorsal' : 'ventral', angle, this.sub, c.id);
        this.sound.playTurretShot();
        this.vfx.addShake(0.14);
        this.vfx.emitMuzzleFlash(proj.x, proj.y);
        this.vfx.emitWeldSparks(proj.x, proj.y - this.sub.verticalOffset, 6);
        // Punchy subtle recoil impulse on the submarine hull!
        this.sub.recoilX = clamp(this.sub.recoilX - Math.cos(angle) * 2.2, -3.5, 3.5);
        this.sub.recoilY = clamp(this.sub.recoilY - Math.sin(angle) * 1.8, -3.0, 3.0);
      }
    }
  }

  private exitStation(c: CrewMember): void {
    if (!c.activeStationId) return;
    const st = this.sub.getStationById(c.activeStationId);
    if (st && st.inUseBy === c.id) st.inUseBy = null;
    c.activeStationId = null;
    c.locomotion = 'walk';
  }

  private handleInteract(c: CrewMember): void {
    if (!c.alive || c.inBrig || c.stunTimer > 0) return;

    // 1. Check nearest Bulkhead Door or Hatch first if very close
    let closestDoor = null;
    let closestDoorDist = 17;
    for (const d of this.sub.doors) {
      const cx = d.x + d.w * 0.5;
      const cy = d.y + d.h * 0.5;
      const dDist = dist(c.x, c.y - 8, cx, cy);
      if (dDist < closestDoorDist) {
        closestDoorDist = dDist;
        closestDoor = d;
      }
    }

    // 2. Check nearest interactive Station
    let closestStation = null;
    let closestStationDist = 20;
    for (const st of this.sub.stations) {
      if (st.type === 'brig') continue;
      const sx = st.x + st.w * 0.5;
      const sy = st.y + st.h * 0.5;
      const sDist = dist(c.x, c.y - 8, sx, sy);
      if (sDist < closestStationDist) {
        closestStationDist = sDist;
        closestStation = st;
      }
    }

    // Prefer whichever is closer
    if (closestDoor && (!closestStation || closestDoorDist <= closestStationDist)) {
      const wasOpen = closestDoor.open;
      const res = this.sub.toggleDoor(closestDoor.id, c.id);
      if (res.toggled) {
        this.sound.playDoorSlam(closestDoor.open);
        if (res.triggeredSurge) {
          this.sound.playWaterSurge();
          this.vfx.addShake(0.22);
        }
        // Track hilarious "Door Slammer" award if closing a door traps a teammate in a flooded room!
        if (wasOpen && !closestDoor.open && closestDoor.kind === 'door') {
          const roomA = this.sub.rooms[closestDoor.roomA];
          const roomB = this.sub.rooms[closestDoor.roomB];
          for (const other of this.crew) {
            if (other.id === c.id || !other.alive) continue;
            if (
              (other.roomId === roomA.id && roomA.water > 0.35 && c.roomId === roomB.id) ||
              (other.roomId === roomB.id && roomB.water > 0.35 && c.roomId === roomA.id)
            ) {
              c.stats.doorsSlammedOnCrew++;
              other.triggerEmote('sos');
              this.recordClue(other, `${c.name} slammed the bulkhead door while I was drowning!`);
            }
          }
        }
      } else if (res.jammed) {
        this.sound.playWrenchClank();
      }
      return;
    }

    if (!closestStation) return;

    switch (closestStation.type) {
      case 'helm':
      case 'dorsal_turret':
      case 'ventral_turret': {
        if (!closestStation.inUseBy) {
          closestStation.inUseBy = c.id;
          c.activeStationId = closestStation.id;
          this.sound.playEmoteChirp();
        }
        break;
      }
      case 'suit_locker': {
        if (c.hasDivingSuit) {
          c.hasDivingSuit = false;
          closestStation.suitsAvailable = (closestStation.suitsAvailable ?? 0) + 1;
          this.sound.playDoorSlam(true);
        } else if ((closestStation.suitsAvailable ?? 0) > 0) {
          c.hasDivingSuit = true;
          closestStation.suitsAvailable = (closestStation.suitsAvailable ?? 1) - 1;
          this.sound.playDoorSlam(false);
        }
        break;
      }
      case 'medbay_pod': {
        if (c.hp < c.maxHp || c.oxygen < 95) {
          c.hp = Math.min(c.maxHp, c.hp + 45);
          c.oxygen = 100;
          this.sound.playCoffeeSlurp();
        }
        break;
      }
      case 'coffee': {
        c.caffeineTimer = 8.5;
        c.stats.coffeesDrank++;
        c.triggerEmote('coffee');
        this.sound.playCoffeeSlurp();
        break;
      }
      case 'tool_rack': {
        const next = TOOLS[(TOOLS.indexOf(c.tool) + 1) % TOOLS.length];
        c.tool = next;
        this.sound.playWrenchClank();
        break;
      }
      case 'intercom': {
        if (this.config.mode === 'saboteur' && this.intercomCooldown <= 0 && !this.voteSession) {
          this.startEmergencyVote(c);
        } else {
          // In Co-op mode, Intercom broadcasts an all-hands sonar ping/rally chirp
          this.sound.playKlaxon();
          c.triggerEmote('sos');
        }
        break;
      }
    }
  }

  private recordClue(speaker: CrewMember, text: string): void {
    this.witnessedClues.unshift({
      speakerName: speaker.name,
      speakerColor: speaker.color.primary,
      text,
    });
    if (this.witnessedClues.length > 4) this.witnessedClues.pop();
  }

  private startEmergencyVote(caller: CrewMember): void {
    this.intercomCooldown = 38;
    this.sound.playKlaxon();

    // Build lively AI testimony clues from witnessed events or current room observations!
    const clues = [...this.witnessedClues];
    const bots = this.crew.filter((m) => !m.isPlayer && m.alive && !m.inBrig);
    if (clues.length < 2 && bots.length > 0) {
      const suspect = this.crew.find((m) => m.stats.emergenciesCaused > 0 && m.alive && !m.inBrig);
      const speaker = bots[0];
      if (suspect && speaker && suspect.id !== speaker.id) {
        clues.push({
          speakerName: speaker.name,
          speakerColor: speaker.color.primary,
          text: `Saw ${suspect.name} near ${this.sub.rooms[suspect.roomId].name} acting shady!`,
        });
      } else if (speaker) {
        const randomPeer = this.crew.find((m) => m.id !== speaker.id && m.alive);
        clues.push({
          speakerName: speaker.name,
          speakerColor: speaker.color.primary,
          text: randomPeer
            ? `I was welding in ${this.sub.rooms[speaker.roomId].name} — ${randomPeer.name} ran past in a hurry!`
            : `Lights flickered right as I climbed the ladder!`,
        });
      }
    }

    this.voteSession = {
      callerId: caller.id,
      callerName: caller.name,
      timeRemaining: 20,
      votes: {},
      clues: clues.slice(0, 3),
      resolved: false,
      resultText: '',
      ejectedId: null,
    };
    this.addLog(`EMERGENCY MEETING called by ${caller.name}!`);
    this.setPhase('voting');
  }

  private handleToolAction(c: CrewMember, input: CrewInput, dt: number): void {
    const speedMult = c.caffeineTimer > 0 ? 1.45 : 1.0;
    const head = c.getHeadPosition();
    const tipX = head.x + Math.cos(c.aimAngle) * 14;
    const tipY = head.y + Math.sin(c.aimAngle) * 14;

    if (c.tool === 'welder') {
      this.sound.playWelderPulse();
      if (Math.random() < 0.45) {
        this.vfx.emitWeldSparks(tipX, tipY, 2);
      }
      // Weld nearest breach within range
      for (let i = this.sub.breaches.length - 1; i >= 0; i--) {
        const b = this.sub.breaches[i];
        if (dist(c.x, c.y - 8, b.x, b.y) < 34) {
          b.weldProgress += 0.44 * speedMult * dt;
          if (Math.random() < 0.65) {
            this.vfx.emitWeldSparks(b.x, b.y, 2);
          }
          if (b.weldProgress >= 1) {
            this.sub.breaches.splice(i, 1);
            this.sub.hullIntegrity = clamp(this.sub.hullIntegrity + 2.5, 0, 100);
            c.stats.breachesWelded++;
            this.totalBreachesWelded++;
            this.sound.playDoorSlam(false);
          }
          break;
        }
      }
    } else if (c.tool === 'wrench') {
      // Repair nearest damaged station or unjam door
      let repaired = false;
      for (const d of this.sub.doors) {
        if (d.jammedTimer > 0 && dist(c.x, c.y - 8, d.x + d.w * 0.5, d.y + d.h * 0.5) < 26) {
          d.jammedTimer = Math.max(0, d.jammedTimer - 4.5 * speedMult * dt);
          repaired = true;
          this.sound.playWrenchClank();
          break;
        }
      }
      if (!repaired) {
        for (const st of this.sub.stations) {
          const sx = st.x + st.w * 0.5;
          const sy = st.y + st.h * 0.5;
          if (dist(c.x, c.y - 8, sx, sy) < 28) {
            if (st.type === 'reactor' && (st.health < 100 || this.sub.reactorHeat > 26)) {
              st.health = Math.min(100, st.health + 24 * speedMult * dt);
              this.sub.reactorHeat = Math.max(20, this.sub.reactorHeat - 22 * speedMult * dt);
              repaired = true;
            } else if (st.health < 100) {
              st.health = Math.min(100, st.health + 26 * speedMult * dt);
              repaired = true;
            }
            if (repaired) {
              this.sound.playWrenchClank();
              if (Math.random() < 0.25) this.vfx.emitWeldSparks(sx, sy, 2);
              if (st.health >= 99.5) c.stats.repairsDone++;
              break;
            }
          }
        }
      }
    } else if (c.tool === 'extinguisher') {
      this.sound.playExtinguisherPulse();
      this.vfx.emitExtinguisherFoam(tipX, tipY, c.aimAngle, 3);
      // Hilarious tiny recoil pushback while swimming!
      if (c.locomotion === 'swim') {
        c.vx -= Math.cos(c.aimAngle) * 45 * dt;
        c.vy -= Math.sin(c.aimAngle) * 45 * dt;
      }
      const room = this.sub.rooms[c.roomId];
      if (room.fire > 0 && Math.abs(c.x - room.fireX) < 38) {
        const prev = room.fire;
        room.fire = Math.max(0, room.fire - 0.58 * speedMult * dt);
        if (prev > 0.05 && room.fire <= 0) {
          c.stats.firesExtinguished++;
        }
      }
    } else if (c.tool === 'baton') {
      if (c.batonCooldown <= 0) {
        c.batonCooldown = 0.75;
        this.sound.playStunZap();
        this.vfx.emitElectricBurst(tipX, tipY, 8);
        for (const other of this.crew) {
          if (other.id === c.id || !other.alive || other.inBrig) continue;
          if (dist(tipX, tipY, other.x, other.y - 10) < 22) {
            other.applyKnockback(c.facing * 95, -20, 2.2);
            c.stats.stunsLanded++;
            this.vfx.addShake(0.18, 0.04);
            this.vfx.emitElectricBurst(other.x, other.y - 10, 14);
            break;
          }
        }
      }
    }
  }

  private handleSabotageAction(c: CrewMember): void {
    c.sabotageCooldown = 14;
    c.stats.emergenciesCaused++;

    const witness = this.crew.find(
      (other) =>
        other.id !== c.id &&
        !other.isPlayer &&
        other.alive &&
        !other.inBrig &&
        dist(other.x, other.y, c.x, c.y) < 115
    );

    // 1. Check nearby Door -> Jam closed for 8s!
    for (const d of this.sub.doors) {
      if (dist(c.x, c.y - 8, d.x + d.w * 0.5, d.y + d.h * 0.5) < 22) {
        d.open = false;
        d.jammedTimer = 8.5;
        this.sound.playDoorSlam(false);
        this.vfx.emitElectricBurst(d.x + d.w * 0.5, d.y + d.h * 0.5, 8);
        if (witness) {
          witness.triggerEmote('sus');
          this.recordClue(witness, `Saw ${c.name} jam the bulkhead door shut!`);
        }
        if (c.isPlayer) this.addLog('SABOTAGE: Bulkhead door jammed shut for 8s!');
        return;
      }
    }

    // 2. Check nearby Junction Box -> Delayed 5s Blackout alibi!
    const junction = this.sub.getStation('junction');
    if (dist(c.x, c.y - 8, junction.x + junction.w * 0.5, junction.y + junction.h * 0.5) < 28) {
      junction.sabotageDelayedTimer = 5.0;
      this.sound.playWrenchClank();
      if (witness) {
        witness.triggerEmote('sus');
        this.recordClue(witness, `Saw ${c.name} near Junction right before the blackout!`);
      }
      if (c.isPlayer) this.addLog('SABOTAGE: Junction Box rigged — Blackout in 5s! Walk away!');
      return;
    }

    // 3. Check nearby Reactor -> Spike Heat!
    const reactor = this.sub.getStation('reactor');
    if (dist(c.x, c.y - 8, reactor.x + reactor.w * 0.5, reactor.y + reactor.h * 0.5) < 34) {
      this.sub.reactorHeat = clamp(this.sub.reactorHeat + 36, 0, 98);
      reactor.health = Math.max(28, reactor.health - 28);
      this.sound.playHullImpact(false);
      if (witness) {
        witness.triggerEmote('sus');
        this.recordClue(witness, `${c.name} spiked the Reactor Core temperature!`);
      }
      if (c.isPlayer) this.addLog('SABOTAGE: Reactor thermal rods spiked!');
      return;
    }

    // 4. Otherwise -> Lure Monster beacon!
    this.world.spawnMonster('crawler', this.sub);
    this.sound.playEmoteChirp();
    if (witness) {
      witness.triggerEmote('sus');
      this.recordClue(witness, `Heard a strange monster lure beacon near ${c.name}!`);
    }
    if (c.isPlayer) this.addLog('SABOTAGE: Silent hull lure emitted — Crawlers inbound!');
  }

  private stepCrisisDirector(dt: number): void {
    const progress = this.sub.voyageProgress;

    // Climax Boss: Spawn THE ABYSSAL LEVIATHAN in final ~45 seconds!
    if (!this.leviathanSpawned && progress >= 0.72) {
      this.leviathanSpawned = true;
      this.world.spawnMonster('leviathan', this.sub);
      this.sound.playLeviathanRoar();
      this.sound.playKlaxon();
      this.vfx.addShake(0.65);
      this.addLog('CONTACT ALERT: MASSIVE BIO-SIGNATURE — THE ABYSSAL LEVIATHAN!');
    }

    // Periodic Trench Obstacles (mines & rocks)
    this.obstacleTimer -= dt;
    if (this.obstacleTimer <= 0) {
      this.obstacleTimer = Math.max(7.5, 15 - progress * 6);
      this.world.spawnObstacle(this.sub);
    }

    // Periodic Crises (monsters, pressure breaches, reactor surge)
    this.crisisTimer -= dt;
    if (this.crisisTimer <= 0) {
      // Multi-knob difficulty ramp: faster interval & tougher mix with depth
      this.crisisTimer = Math.max(9.5, 18.5 - progress * 7.5);
      const activeMonsters = this.world.monsters.filter((m) => m.alive && m.type !== 'leviathan').length;
      const roll = Math.random();

      if (activeMonsters < 3 && roll < 0.52) {
        const type = progress > 0.25 && Math.random() < 0.38 ? 'jelly' : 'crawler';
        this.world.spawnMonster(type, this.sub);
        if (Math.random() < 0.5) this.sound.playHullImpact(false);
      } else if (this.sub.breaches.length < 3 && roll < 0.78) {
        const rooms: RoomId[] = ['oxygen_bay', 'gunnery', 'bridge', 'reactor', 'medbay', 'ballast'];
        const pick = rooms[Math.floor(Math.random() * rooms.length)];
        this.sub.spawnBreach(pick, 0.55 + progress * 0.3);
        this.sound.playHullImpact(false);
        this.vfx.addShake(0.28);
        this.addLog(`HULL STRESS: Pressure crack opened in ${this.sub.rooms[pick].name}!`);
      } else {
        // Electrical surge / reactor heat bump
        this.sub.reactorHeat = clamp(this.sub.reactorHeat + 18, 0, 95);
        const bilge = this.sub.getStation('bilge_pump');
        bilge.health = Math.max(35, bilge.health - 22);
        this.vfx.emitElectricBurst(bilge.x + 12, bilge.y + 12, 10);
      }
    }
  }

  private processOceanImpacts(): void {
    // Credit monster turret damage
    for (const m of this.world.monsters) {
      const tagged = m as typeof m & { lastHitBy?: string };
      if (tagged.lastHitBy) {
        const shooter = this.crew.find((c) => c.id === tagged.lastHitBy);
        if (shooter) shooter.stats.monsterDamage += 12;
        tagged.lastHitBy = undefined;
      }
    }

    for (const ev of this.world.impactEvents) {
      if (ev.kind === 'crawler_breach') {
        this.sub.spawnBreach(ev.roomId, 0.7, ev.x, ev.y);
        this.sub.hullIntegrity = Math.max(0, this.sub.hullIntegrity - ev.damage);
        this.sound.playHullImpact(false);
        this.vfx.addShake(0.32, 0.03);
        this.vfx.emitWeldSparks(ev.x, ev.y, 10);
      } else if (ev.kind === 'jelly_shock') {
        const junc = this.sub.getStation('junction');
        junc.health = Math.max(15, junc.health - 24);
        this.sub.startFire(ev.roomId, 0.45);
        this.sub.hullIntegrity = Math.max(0, this.sub.hullIntegrity - ev.damage);
        this.sound.playStunZap();
        this.vfx.addShake(0.35, 0.035);
        this.vfx.emitElectricBurst(junc.x + 9, junc.y + 10, 16);
        this.addLog(`VOLT JELLY DISCHARGE: Electrical fire in ${this.sub.rooms[ev.roomId].name}!`);
      } else if (ev.kind === 'leviathan_roar') {
        this.sound.playLeviathanRoar();
        this.vfx.addShake(0.45);
      } else if (ev.kind === 'leviathan_ram') {
        this.sub.spawnBreach(ev.roomId, 0.95, ev.x, ev.y);
        this.sub.hullIntegrity = Math.max(0, this.sub.hullIntegrity - ev.damage);
        this.sound.playHullImpact(true);
        this.sound.playKlaxon();
        this.vfx.addShake(0.85, 0.06);
        this.vfx.emitExplosionBurst(ev.x, ev.y, 24, '#38bdf8');
        // Knock crew slightly from the massive impact!
        for (const c of this.crew) {
          if (c.alive && !c.inBrig) {
            c.applyKnockback((Math.random() - 0.5) * 90, -15, 0.35);
          }
        }
        this.addLog(`LEVIATHAN IMPACT: Heavy breach in ${this.sub.rooms[ev.roomId].name}!`);
      } else if (ev.kind === 'rock_scrape') {
        this.sub.spawnBreach(ev.roomId, 0.65, ev.x, ev.y);
        this.sub.hullIntegrity = Math.max(0, this.sub.hullIntegrity - ev.damage);
        this.sound.playHullImpact(true);
        this.vfx.addShake(0.55, 0.045);
        this.vfx.emitExplosionBurst(ev.x, ev.y, 18, '#f97316');
      } else if (ev.kind === 'monster_hit') {
        this.vfx.emitWeldSparks(ev.x, ev.y - this.sub.verticalOffset, 7);
        this.vfx.emitElectricBurst(ev.x, ev.y - this.sub.verticalOffset, 4);
      } else if (ev.kind === 'monster_killed') {
        this.sound.playHullImpact(false);
        this.vfx.addShake(0.28, 0.04);
        this.vfx.emitExplosionBurst(ev.x, ev.y - this.sub.verticalOffset, 24, '#22d3ee');
      }
    }
  }

  private checkVoyageOutcome(): void {
    const aliveNonBrigCrew = this.crew.filter((c) => c.alive && !c.inBrig);
    const saboteur = this.crew.find((c) => c.role === 'saboteur') ?? null;

    if (this.sub.voyageProgress >= 1) {
      this.finishVoyage(
        'victory',
        'OUTPOST 3,200M REACHED!',
        'Against crushing pressure, floods, and sea monsters, the submarine docked intact.'
      );
    } else if (this.sub.hullIntegrity <= 0 || this.sub.depth >= this.sub.crushDepth) {
      if (saboteur && !saboteur.inBrig) {
        this.finishVoyage(
          'saboteur_win',
          'SABOTEUR VICTORY',
          `${saboteur.name} successfully sank the expedition into the abyssal trench.`
        );
      } else {
        this.finishVoyage(
          'crushed',
          'CRUSHED IN THE ABYSS',
          this.sub.depth >= this.sub.crushDepth
            ? 'Flooding dragged the hull past crush depth.'
            : 'Hull integrity failed under relentless abyssal pressure.'
        );
      }
    } else if (aliveNonBrigCrew.length === 0) {
      this.finishVoyage(
        'crew_lost',
        'ALL HANDS LOST',
        'The submarine drifts silent in the pitch-black trench.'
      );
    }
  }

  private finishVoyage(
    outcome: VoyageSummary['outcome'],
    headline: string,
    subtitle: string
  ): void {
    const saboteur = this.crew.find((c) => c.role === 'saboteur') ?? null;
    this.summary = {
      outcome,
      headline,
      subtitle,
      depthReached: Math.round(this.sub.depth),
      targetDepth: this.sub.targetDepth,
      elapsedSeconds: Math.round(this.elapsedSeconds),
      breachesWelded: this.totalBreachesWelded,
      monstersSlain: this.world.monstersSlain,
      saboteurName: saboteur ? saboteur.name : null,
      saboteurCaught: Boolean(saboteur && saboteur.inBrig),
      awards: computeBlackBoxAwards(this.crew),
      shipLog: [...this.shipLog],
    };

    this.sound.setUnderwater(false);
    if (outcome === 'victory') this.sound.playSonarPing();
    else this.sound.playBlackout();

    this.net.sendMissionEnd(this.summary);
    this.setPhase('gameover');
  }

  /**
   * 8-Layer Crisp Pixel-Art Canvas Render Pipeline (480x270 virtual resolution).
   */
  private render(time: number): void {
    if (!this.ctx) return;
    const ctx = this.ctx;
    ctx.imageSmoothingEnabled = false;

    ctx.save();
    ctx.translate(Math.round(this.vfx.shakeX), Math.round(this.vfx.shakeY));

    // Layer 1: Deep Ocean Backdrop, Parallax Trench Ridges, Bio-Vents & Marine Snow
    this.world.renderBackdrop(ctx, time, this.sub.depth);

    // Layer 2: Exterior Floodlight, Trench Mines/Rocks, Procedural Monsters, Tracers & Sonar Rings
    this.world.renderExteriorEntities(ctx, this.sub, time);

    // Submarine local transform (vertical buoyancy offset + turret recoil + flood pitch tilt)
    ctx.save();
    const pivotX = (SUB_LEFT + SUB_RIGHT) * 0.5 + this.sub.recoilX;
    const pivotY = 135 + this.sub.verticalOffset + this.sub.recoilY;
    ctx.translate(pivotX, pivotY);
    ctx.rotate(this.sub.pitchAngle);
    ctx.translate(-((SUB_LEFT + SUB_RIGHT) * 0.5), -135);

    // Layer 3 & 4: Outer Steel Hull, Cutaway, 7 Compartments, Stations, Doors, Ladders & Breaches
    this.sub.renderHullAndInteriors(ctx, time);

    // Layer 5: Verlet Ceiling Cables, Crew Members & Pooled VFX Particles
    this.vfx.renderCeilingCables(ctx);
    for (const c of this.crew) {
      c.render(ctx, time, this.sub.blackout);
    }
    this.vfx.renderParticles(ctx);

    // Layer 6: Translucent Sloshing Spring-Wave Interior Water Overlay
    this.sub.renderWaterOverlay(ctx, time);

    ctx.restore(); // end submarine local transform

    // Layer 7: Real-Time 2D Raycasted Lighting & Blackout Shadow Buffer
    this.vfx.renderLightingPass(ctx, this.sub, this.crew, time);

    // Layer 8: Diegetic World Prompts, Crew Pixel Emotes & Exterior Turret Crosshair
    if (this.phase === 'playing') {
      this.renderDiegeticPrompts(ctx, time);
      for (const c of this.crew) {
        c.renderEmote(ctx, this.sub.verticalOffset);
      }
    }

    ctx.restore();
  }

  private renderDiegeticPrompts(ctx: CanvasRenderingContext2D, time: number): void {
    const subY = this.sub.verticalOffset;
    const p1 = this.crew.find((c) => c.playerSlot === 1);

    // Floating [!] BREACH warnings
    for (const b of this.sub.breaches) {
      if (Math.floor(time * 5) % 2 === 0) {
        this.drawPixelTag(ctx, b.x, b.y + subY - 11, '! BREACH', '#ef4444');
      }
    }

    if (!p1 || !p1.alive || p1.inBrig) return;

    // If Player 1 is manning a Turret, render crisp laser sightline + exterior crosshair!
    if (p1.activeStationId) {
      const st = this.sub.getStationById(p1.activeStationId);
      if (st && (st.type === 'dorsal_turret' || st.type === 'ventral_turret')) {
        const isDorsal = st.type === 'dorsal_turret';
        const anchor = isDorsal ? this.sub.dorsalTurretAnchor : this.sub.ventralTurretAnchor;
        const ax = anchor.x;
        const ay = anchor.y + subY;
        const angle = isDorsal ? this.sub.dorsalTurretAngle : this.sub.ventralTurretAngle;

        ctx.save();
        ctx.strokeStyle = 'rgba(245, 158, 11, 0.45)';
        ctx.setLineDash([3, 3]);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.lineTo(ax + Math.cos(angle) * 180, ay + Math.sin(angle) * 180);
        ctx.stroke();
        ctx.setLineDash([]);

        // Crosshair at cursor
        const mx = Math.round(this.mouseVirtualX);
        const my = Math.round(this.mouseVirtualY);
        ctx.strokeStyle = '#f59e0b';
        ctx.strokeRect(mx - 4, my - 4, 8, 8);
        ctx.fillStyle = '#fef08a';
        ctx.fillRect(mx, my, 1, 1);
        ctx.restore();
      }
      this.drawPixelTag(
        ctx,
        p1.x,
        p1.y + subY - 26,
        st?.type === 'helm' ? 'W/S STEER  SPC SONAR  [E] EXIT' : 'AIM+CLICK FIRE  [E] EXIT',
        '#38bdf8'
      );
      return;
    }

    // Proximity interactive prompt for P1
    let promptText = '';
    let px = p1.x;
    let py = p1.y + subY - 26;

    // Check breach weld hint
    const nearBreach = this.sub.breaches.find((b) => dist(p1.x, p1.y - 8, b.x, b.y) < 30);
    if (nearBreach) {
      promptText = p1.tool === 'welder' ? 'HOLD CLICK: WELD' : '[1] WELDER';
      px = nearBreach.x;
      py = nearBreach.y + subY - 12;
    }

    // Check door prompt
    if (!promptText) {
      for (const d of this.sub.doors) {
        if (dist(p1.x, p1.y - 8, d.x + d.w * 0.5, d.y + d.h * 0.5) < 17) {
          promptText = d.jammedTimer > 0 ? 'JAMMED [2] WRENCH' : d.open ? '[E] CLOSE' : '[E] OPEN';
          px = d.x + d.w * 0.5;
          py = d.y + subY - 6;
          break;
        }
      }
    }

    // Check station prompt
    if (!promptText) {
      for (const st of this.sub.stations) {
        if (st.type === 'brig') continue;
        if (dist(p1.x, p1.y - 8, st.x + st.w * 0.5, st.y + st.h * 0.5) < 20) {
          if (st.health < 85 && p1.tool === 'wrench') {
            promptText = `HOLD CLICK: FIX ${st.label}`;
          } else if (st.type === 'suit_locker') {
            promptText = p1.hasDivingSuit ? '[E] STOW SUIT' : `[E] SUIT (${st.suitsAvailable ?? 0})`;
          } else if (st.type === 'coffee') {
            promptText = '[E] COFFEE BOOST';
          } else if (st.type === 'medbay_pod') {
            promptText = '[E] HEAL';
          } else if (st.type === 'intercom') {
            promptText = this.config.mode === 'saboteur' ? '[E] CALL VOTE' : '[E] ALARM';
          } else if (st.type === 'helm' || st.type === 'dorsal_turret' || st.type === 'ventral_turret') {
            promptText = `[E] ${st.label}`;
          } else if (st.health < 95) {
            promptText = `[2] WRENCH ${st.label}`;
          }
          px = st.x + st.w * 0.5;
          py = st.y + subY - 3;
          break;
        }
      }
    }

    if (promptText) {
      this.drawPixelTag(ctx, px, py, promptText, '#f59e0b');
    }

    // Subtle pulsing crimson icons highlighting sabotageable targets when local player is Saboteur!
    if (p1.role === 'saboteur' && p1.sabotageCooldown <= 0) {
      const pulse = 0.65 + Math.sin(time * 8) * 0.35;
      ctx.save();
      ctx.globalAlpha = pulse;
      const targets: Array<{ x: number; y: number; tag: string }> = [
        {
          x: this.sub.getStation('junction').x + 9,
          y: this.sub.getStation('junction').y + subY - 8,
          tag: '[X] RIG BLACKOUT',
        },
        {
          x: this.sub.getStation('reactor').x + 15,
          y: this.sub.getStation('reactor').y + subY - 8,
          tag: '[X] SPIKE CORE',
        },
      ];
      for (const d of this.sub.doors) {
        if (d.jammedTimer <= 0 && dist(p1.x, p1.y - 8, d.x + d.w * 0.5, d.y + d.h * 0.5) < 42) {
          targets.push({ x: d.x + d.w * 0.5, y: d.y + subY - 8, tag: '[X] JAM DOOR' });
        }
      }
      let showedTarget = false;
      for (const t of targets) {
        if (dist(p1.x, p1.y - 8, t.x, t.y - subY + 12) < 52) {
          this.drawPixelTag(ctx, t.x, t.y, t.tag, '#ef4444');
          showedTarget = true;
        }
      }
      if (!showedTarget) {
        this.drawPixelTag(ctx, p1.x, p1.y + subY - 35, '[X] LURE MONSTER', '#ef4444');
      }
      ctx.restore();
    }
  }

  private drawPixelTag(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    text: string,
    borderColor: string
  ): void {
    ctx.save();
    ctx.font = 'bold 6px monospace';
    const tw = Math.ceil(ctx.measureText(text).width) + 6;
    const rx = clamp(Math.round(x - tw * 0.5), 4, VIRTUAL_WIDTH - tw - 4);
    const ry = clamp(Math.round(y - 8), 4, VIRTUAL_HEIGHT - 12);
    ctx.fillStyle = 'rgba(2, 6, 15, 0.88)';
    ctx.fillRect(rx, ry, tw, 9);
    ctx.strokeStyle = borderColor;
    ctx.lineWidth = 1;
    ctx.strokeRect(rx + 0.5, ry + 0.5, tw - 1, 8);
    ctx.fillStyle = '#f8fafc';
    ctx.textAlign = 'center';
    ctx.fillText(text, rx + tw * 0.5, ry + 6.5);
    ctx.restore();
  }

  public getHudSnapshot(): HudSnapshot {
    const alerts: string[] = [];
    if (this.sub.blackout) alerts.push('SHIPWIDE BLACKOUT');
    if (this.sub.breaches.length > 0) {
      alerts.push(`${this.sub.breaches.length} HULL ${this.sub.breaches.length === 1 ? 'BREACH' : 'BREACHES'}`);
    }
    const activeFires = this.sub
      .getInteriorRoomIds()
      .filter((id) => this.sub.rooms[id].fire > 0.1).length;
    if (activeFires > 0) alerts.push(`${activeFires} ACTIVE ${activeFires === 1 ? 'FIRE' : 'FIRES'}`);
    if (this.sub.reactorHeat > 76) alerts.push('REACTOR OVERHEAT');
    if (this.sub.totalFloodRatio > 0.42) alerts.push('SINKING — PUMP BALLAST');

    const leviathan = this.world.getActiveLeviathan();
    if (leviathan) alerts.push('LEVIATHAN DETECTED');

    const p1 = this.crew.find((c) => c.playerSlot === 1) ?? null;
    const p2 = this.crew.find((c) => c.playerSlot === 2) ?? null;

    return {
      phase: this.phase,
      mode: this.config.mode,
      depth: Math.round(this.sub.depth),
      targetDepth: this.sub.targetDepth,
      distanceProgress: this.sub.voyageProgress,
      hullIntegrity: Math.round(this.sub.hullIntegrity),
      powerKw: Math.round(this.sub.powerKw),
      powerRatio: clamp(this.sub.powerKw / this.sub.maxPowerKw, 0, 1),
      oxygenAvg: Math.round(this.sub.oxygenAvg),
      reactorHeat: Math.round(this.sub.reactorHeat),
      blackout: this.sub.blackout,
      localSubmerged: Boolean(p1 && p1.alive && p1.isHeadSubmerged),
      totalFloodRatio: this.sub.totalFloodRatio,
      activeBreaches: this.sub.breaches.length,
      activeFires,
      monstersNearby: this.world.monsters.filter((m) => m.alive && m.koTimer <= 0).length,
      leviathanActive: Boolean(leviathan),
      leviathanHpRatio: leviathan ? clamp(leviathan.hp / leviathan.maxHp, 0, 1) : 0,
      sonarCooldown: Number(this.sonarCooldown.toFixed(1)),
      intercomCooldown: Math.ceil(this.intercomCooldown),
      elapsedSeconds: Math.floor(this.elapsedSeconds),
      localCrew: p1 ? p1.toSnapshot() : null,
      player2Crew: p2 ? p2.toSnapshot() : null,
      allCrew: this.crew.map((c) => c.toSnapshot()),
      alerts: alerts.slice(0, 3),
      voteSession: this.voteSession ? { ...this.voteSession, votes: { ...this.voteSession.votes } } : null,
      summary: this.summary,
      muted: this.sound.isMuted(),
      crtEnabled: this.crtEnabled,
      miniSonarOpen: this.miniSonarOpen,
      lanConnected: this.net.isConnected(),
      lanPeers: this.net.getPeers().length,
    };
  }

  private emitHud(): void {
    this.onHudUpdate(this.getHudSnapshot());
  }
}
