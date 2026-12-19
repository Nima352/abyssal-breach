import { CrewInput, EmoteType, GameMode, LanPacket, VoyageSummary } from '../types';

export interface LanPeer {
  id: string;
  name: string;
  colorId: string;
}

export interface NetworkCallbacks {
  onStatusChange?: (connected: boolean, error: string | null) => void;
  onLobbyUpdate?: (peers: LanPeer[]) => void;
  onPacket?: (packet: LanPacket) => void;
}

/**
 * Clean LAN WebSocket Client ready for ws://<ip>:8080 multiplayer servers.
 * Handles JOIN, LOBBY_UPDATE, INPUT, STATE_SNAPSHOT, EMOTE, VOTE, and MISSION_END packets.
 */
export class NetworkManager {
  private ws: WebSocket | null = null;
  private connected = false;
  private url = '';
  private peers: LanPeer[] = [];
  private callbacks: NetworkCallbacks = {};

  public setCallbacks(callbacks: NetworkCallbacks): void {
    this.callbacks = callbacks;
  }

  public isConnected(): boolean {
    return this.connected;
  }

  public getPeers(): LanPeer[] {
    return this.peers;
  }

  public connect(url: string, playerName: string, colorId: string, mode: GameMode): void {
    this.disconnect();
    const trimmed = url.trim();
    if (!trimmed) {
      this.callbacks.onStatusChange?.(false, 'Enter a LAN server URL such as ws://192.168.1.10:8080');
      return;
    }

    if (!/^wss?:\/\//i.test(trimmed)) {
      this.callbacks.onStatusChange?.(false, 'LAN URL must start with ws:// or wss://');
      return;
    }

    this.url = trimmed;
    try {
      const socket = new WebSocket(trimmed);
      this.ws = socket;

      socket.onopen = () => {
        this.connected = true;
        this.callbacks.onStatusChange?.(true, null);
        this.send({ type: 'JOIN', name: playerName, colorId, mode });
      };

      socket.onmessage = (event) => {
        try {
          const packet = JSON.parse(String(event.data)) as LanPacket;
          if (packet.type === 'LOBBY_UPDATE') {
            this.peers = packet.peers;
            this.callbacks.onLobbyUpdate?.(this.peers);
          }
          this.callbacks.onPacket?.(packet);
        } catch {
          // Ignore malformed packet
        }
      };

      socket.onerror = () => {
        this.connected = false;
        this.callbacks.onStatusChange?.(false, `Unable to reach LAN host at ${this.url}`);
      };

      socket.onclose = () => {
        const wasConnected = this.connected;
        this.connected = false;
        this.ws = null;
        if (wasConnected) {
          this.callbacks.onStatusChange?.(false, 'Disconnected from LAN submarine host');
        }
      };
    } catch {
      this.connected = false;
      this.callbacks.onStatusChange?.(false, `Invalid WebSocket address: ${trimmed}`);
    }
  }

  public disconnect(): void {
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // Ignore close error
      }
      this.ws = null;
    }
    this.connected = false;
    this.peers = [];
    this.callbacks.onStatusChange?.(false, null);
  }

  public send(packet: LanPacket): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    try {
      this.ws.send(JSON.stringify(packet));
    } catch {
      // Ignore transient send error
    }
  }

  public sendInput(crewId: string, input: CrewInput): void {
    this.send({ type: 'INPUT', crewId, input });
  }

  public sendEmote(crewId: string, emote: EmoteType): void {
    this.send({ type: 'EMOTE', crewId, emote });
  }

  public sendVote(voterId: string, targetId: string): void {
    this.send({ type: 'VOTE', voterId, targetId });
  }

  public sendStateSnapshot(tick: number, depth: number, hullIntegrity: number, blackout: boolean): void {
    this.send({ type: 'STATE_SNAPSHOT', tick, depth, hullIntegrity, blackout });
  }

  public sendMissionEnd(summary: VoyageSummary): void {
    this.send({ type: 'MISSION_END', summary });
  }
}
