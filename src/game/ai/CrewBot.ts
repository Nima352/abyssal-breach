import { AbyssalWorld } from '../ocean/AbyssalWorld';
import { LOWER_FLOOR, Submarine, UPPER_FLOOR } from '../sub/Submarine';
import { CrewInput, EmoteType, RoomId, ToolType } from '../types';
import { CrewMember } from '../entities/CrewMember';

type BotGoalKind =
  | 'patrol'
  | 'weld'
  | 'extinguish'
  | 'repair'
  | 'turret'
  | 'get_suit'
  | 'medbay'
  | 'coffee'
  | 'sabotage';

interface BotMemory {
  goal: BotGoalKind;
  targetX: number;
  targetY: number;
  targetRoomId: RoomId;
  targetStationId?: string;
  rethinkTimer: number;
  sabotageDelay: number;
  patrolX: number;
  patrolDeck: 'upper' | 'lower';
}

export class CrewBotController {
  private memories = new Map<string, BotMemory>();

  public reset(): void {
    this.memories.clear();
  }

  private getMemory(bot: CrewMember): BotMemory {
    let mem = this.memories.get(bot.id);
    if (!mem) {
      mem = {
        goal: 'patrol',
        targetX: bot.x,
        targetY: bot.y,
        targetRoomId: bot.roomId,
        rethinkTimer: Math.random() * 0.6,
        sabotageDelay: 12 + Math.random() * 14,
        patrolX: 110 + Math.random() * 240,
        patrolDeck: Math.random() < 0.5 ? 'upper' : 'lower',
      };
      this.memories.set(bot.id, mem);
    }
    return mem;
  }

  public computeInput(
    bot: CrewMember,
    dt: number,
    sub: Submarine,
    world: AbyssalWorld,
    allCrew: CrewMember[]
  ): CrewInput {
    const input: CrewInput = {
      moveX: 0,
      moveY: 0,
      aimX: bot.x + bot.facing * 24,
      aimY: bot.y - 10,
      useTool: false,
      interactPressed: false,
      sonarPressed: false,
      sabotagePressed: false,
      toolSelect: null,
      emote: null,
    };

    if (!bot.alive || bot.inBrig || bot.stunTimer > 0) return input;

    const mem = this.getMemory(bot);
    mem.rethinkTimer -= dt;
    if (bot.role === 'saboteur') {
      mem.sabotageDelay -= dt;
    }

    // Re-evaluate priorities periodically
    if (mem.rethinkTimer <= 0) {
      mem.rethinkTimer = 0.55 + Math.random() * 0.35;
      this.chooseGoal(bot, mem, sub, world, allCrew, input);
    }

    // If operating a turret, aim at nearest monster and fire!
    if (bot.activeStationId) {
      const st = sub.getStationById(bot.activeStationId);
      const isDorsal = st?.type === 'dorsal_turret';
      const targetMonster = this.findMonsterForTurret(world, isDorsal);
      if (targetMonster && mem.goal === 'turret') {
        input.aimX = targetMonster.x;
        input.aimY = targetMonster.y - sub.verticalOffset;
        input.useTool = true;
        return input;
      } else {
        // Leave turret to attend emergencies
        input.interactPressed = true;
        return input;
      }
    }

    // Navigate toward targetRoomId / targetX / targetY
    const botDeck: 'upper' | 'lower' = bot.y <= UPPER_FLOOR + 6 ? 'upper' : 'lower';
    const targetDeck: 'upper' | 'lower' =
      mem.targetRoomId === 'oxygen_bay' || mem.targetRoomId === 'gunnery' || mem.targetRoomId === 'bridge'
        ? 'upper'
        : 'lower';

    let navX = mem.targetX;
    let navY = mem.targetY;

    if (botDeck !== targetDeck) {
      // Pick nearest ladder
      const l1 = sub.ladders[0];
      const l2 = sub.ladders[1];
      const chosen = Math.abs(bot.x - l1.x) < Math.abs(bot.x - l2.x) ? l1 : l2;
      navX = chosen.x;
      if (Math.abs(bot.x - chosen.x) < 8) {
        // Open hatch if closed
        const hatch = sub.getDoorById(chosen.hatchId);
        if (hatch && !hatch.open && hatch.jammedTimer <= 0) {
          input.interactPressed = true;
        }
        input.moveY = targetDeck === 'lower' ? 1 : -1;
      }
    } else if (bot.locomotion === 'swim') {
      const dy = navY - bot.y;
      if (Math.abs(dy) > 4) input.moveY = Math.sign(dy);
    }

    const dx = navX - bot.x;
    if (Math.abs(dx) > 6) {
      input.moveX = Math.sign(dx);
    }

    // Open closed bulkhead doors in our path (careful not to flood teammates if non-saboteur)
    for (const d of sub.doors) {
      if (d.kind !== 'door' || d.open || d.jammedTimer > 0) continue;
      if (Math.abs(bot.x - (d.x + d.w * 0.5)) < 12 && Math.abs(bot.y - (d.y + d.h)) < 18) {
        const headingThrough = Math.sign(dx) === Math.sign(d.x - bot.x);
        if (headingThrough) {
          input.interactPressed = true;
        }
      }
    }

    // Execute goal action once in range
    const distToTarget = Math.hypot(mem.targetX - bot.x, mem.targetY - bot.y);
    if (botDeck === targetDeck && distToTarget < 24) {
      if (mem.goal === 'weld') {
        if (bot.tool !== 'welder') input.toolSelect = 'welder';
        input.aimX = mem.targetX;
        input.aimY = mem.targetY;
        input.useTool = true;
      } else if (mem.goal === 'extinguish') {
        if (bot.tool !== 'extinguisher') input.toolSelect = 'extinguisher';
        input.aimX = mem.targetX;
        input.aimY = mem.targetY;
        input.useTool = true;
      } else if (mem.goal === 'repair') {
        if (bot.tool !== 'wrench') input.toolSelect = 'wrench';
        input.aimX = mem.targetX;
        input.aimY = mem.targetY - 10;
        input.useTool = true;
      } else if (mem.goal === 'get_suit' || mem.goal === 'medbay' || mem.goal === 'coffee' || mem.goal === 'turret') {
        if (distToTarget < 14) {
          input.interactPressed = true;
        }
      } else if (mem.goal === 'sabotage') {
        if (distToTarget < 16 && bot.sabotageCooldown <= 0) {
          input.sabotagePressed = true;
          mem.goal = 'patrol';
          mem.sabotageDelay = 16 + Math.random() * 14;
        }
      }
    }

    return input;
  }

  private chooseGoal(
    bot: CrewMember,
    mem: BotMemory,
    sub: Submarine,
    world: AbyssalWorld,
    allCrew: CrewMember[],
    input: CrewInput
  ): void {
    // 1. Secret AI Saboteur opportunity (only if no player is standing right next to them!)
    if (bot.role === 'saboteur' && mem.sabotageDelay <= 0 && bot.sabotageCooldown <= 0) {
      const playersNearby = allCrew.some(
        (c) => c.isPlayer && c.alive && Math.hypot(c.x - bot.x, c.y - bot.y) < 55
      );
      if (!playersNearby) {
        const targets = [sub.getStation('junction'), sub.getStation('reactor'), sub.getStation('bilge_pump')];
        const pick = targets[Math.floor(Math.random() * targets.length)];
        mem.goal = 'sabotage';
        mem.targetRoomId = pick.roomId;
        mem.targetX = pick.x + pick.w * 0.5;
        mem.targetY = pick.roomId === 'oxygen_bay' ? UPPER_FLOOR : LOWER_FLOOR;
        mem.targetStationId = pick.id;
        return;
      }
    }

    // 2. Survival: Heal if critically low HP
    if (bot.hp < 45) {
      const med = sub.getStation('medbay_pod');
      mem.goal = 'medbay';
      mem.targetRoomId = 'medbay';
      mem.targetX = med.x + med.w * 0.5;
      mem.targetY = LOWER_FLOOR;
      return;
    }

    // 3. Grab Diving Suit if sub is heavily flooded and locker has suits
    const locker = sub.getStation('suit_locker');
    if (!bot.hasDivingSuit && sub.totalFloodRatio > 0.25 && (locker.suitsAvailable ?? 0) > 0) {
      mem.goal = 'get_suit';
      mem.targetRoomId = 'gunnery';
      mem.targetX = locker.x + locker.w * 0.5;
      mem.targetY = UPPER_FLOOR;
      return;
    }

    // 4. Fires (urgent!)
    const fireRoomId = sub
      .getInteriorRoomIds()
      .find((id) => sub.rooms[id].fire > 0.12);
    if (fireRoomId) {
      const r = sub.rooms[fireRoomId];
      mem.goal = 'extinguish';
      mem.targetRoomId = fireRoomId;
      mem.targetX = r.fireX;
      mem.targetY = r.rect.y + r.rect.h;
      this.maybeShout(bot, input, 'fire');
      return;
    }

    // 5. Hull Breaches (weld them!)
    if (sub.breaches.length > 0) {
      // Pick closest breach
      let best = sub.breaches[0];
      let bestD = Infinity;
      for (const b of sub.breaches) {
        const d = Math.hypot(b.x - bot.x, b.y - bot.y);
        if (d < bestD) {
          bestD = d;
          best = b;
        }
      }
      mem.goal = 'weld';
      mem.targetRoomId = best.roomId;
      mem.targetX = best.x;
      mem.targetY = best.y;
      if (sub.rooms[best.roomId].water > 0.25) {
        this.maybeShout(bot, input, 'flood');
      }
      return;
    }

    // 6. Broken / Damaged Critical Systems (Reactor, Junction, Bilge Pump, O2)
    const criticalTypes: Array<typeof sub.stations[number]['type']> = [
      'reactor',
      'junction',
      'bilge_pump',
      'oxygen',
    ];
    let worstStation = null;
    let worstHp = 78;
    for (const st of sub.stations) {
      if (criticalTypes.includes(st.type) && st.health < worstHp) {
        worstHp = st.health;
        worstStation = st;
      }
    }
    if (worstStation) {
      mem.goal = 'repair';
      mem.targetRoomId = worstStation.roomId;
      mem.targetX = worstStation.x + worstStation.w * 0.5;
      mem.targetY =
        worstStation.roomId === 'oxygen_bay' ||
        worstStation.roomId === 'gunnery' ||
        worstStation.roomId === 'bridge'
          ? UPPER_FLOOR
          : LOWER_FLOOR;
      if (sub.blackout) {
        this.maybeShout(bot, input, 'power');
      }
      return;
    }

    // 7. Monsters nearby -> man an unoccupied turret!
    const dorsalMonster = this.findMonsterForTurret(world, true);
    const dorsalSt = sub.getStation('dorsal_turret');
    if (dorsalMonster && (!dorsalSt.inUseBy || dorsalSt.inUseBy === bot.id)) {
      mem.goal = 'turret';
      mem.targetRoomId = 'gunnery';
      mem.targetX = dorsalSt.x + dorsalSt.w * 0.5;
      mem.targetY = UPPER_FLOOR;
      return;
    }

    const ventralMonster = this.findMonsterForTurret(world, false);
    const ventralSt = sub.getStation('ventral_turret');
    if (ventralMonster && (!ventralSt.inUseBy || ventralSt.inUseBy === bot.id)) {
      mem.goal = 'turret';
      mem.targetRoomId = 'medbay';
      mem.targetX = ventralSt.x + ventralSt.w * 0.5;
      mem.targetY = LOWER_FLOOR;
      return;
    }

    // 8. Spot jammed doors or sudden sabotage -> shout SUS?!
    const jammedDoor = sub.doors.find(
      (d) => d.jammedTimer > 0 && Math.hypot(d.x - bot.x, d.y - bot.y) < 42
    );
    if (jammedDoor && bot.role !== 'saboteur') {
      this.maybeShout(bot, input, 'sus');
    }

    // 9. Occasional coffee break for comedy!
    if (bot.caffeineTimer <= 0 && Math.random() < 0.09) {
      const coffee = sub.getStation('coffee');
      mem.goal = 'coffee';
      mem.targetRoomId = 'medbay';
      mem.targetX = coffee.x + coffee.w * 0.5;
      mem.targetY = LOWER_FLOOR;
      this.maybeShout(bot, input, 'coffee');
      return;
    }

    // 10. Patrol submarine decks
    mem.goal = 'patrol';
    if (Math.abs(bot.x - mem.patrolX) < 18 || Math.random() < 0.2) {
      mem.patrolX = 90 + Math.random() * 280;
      mem.patrolDeck = Math.random() < 0.5 ? 'upper' : 'lower';
    }
    mem.targetX = mem.patrolX;
    mem.targetY = mem.patrolDeck === 'upper' ? UPPER_FLOOR : LOWER_FLOOR;
    mem.targetRoomId = sub.getRoomAt(mem.targetX, mem.targetY - 8);
  }

  private findMonsterForTurret(world: AbyssalWorld, isDorsal: boolean) {
    return world.monsters.find((m) => {
      if (!m.alive || m.koTimer > 0) return false;
      if (isDorsal) return m.y < 155;
      return m.y >= 120;
    });
  }

  private maybeShout(bot: CrewMember, input: CrewInput, emote: EmoteType): void {
    if (bot.emoteCooldown <= 0 && Math.random() < 0.22) {
      input.emote = emote;
    }
  }
}
