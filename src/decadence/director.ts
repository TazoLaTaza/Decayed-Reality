import type {Colony,DecadenceNetwork,Position} from "./network.js";
import {corruptionHash,stampOffset} from "./stamps.js";
import type {CorruptionStamp} from "./stamps.js";
import {DECADENCE_CONFIG as C} from "./config.js";

export type OutbreakPlan = {
  player?: string;
  underground?: true;
  scanY?: number;
  id: number;
  center: Position;
  seed: number;
  width: number;
  retryAt: number;
  attempts: number;
};
export type CorruptionEpoch = {
  lastPlantTick?: number;
  host?: { dimension: string; pos: Position; growth: number; active: boolean };
  cooldowns?: [string, number][];
  plantedStarters?: number;
  suspendedPlans?: OutbreakPlan[];
  completedRegions?: string[];
  growth?: number;
  focusSequence?: number;
  undergroundSkipped?: number;
  lastExpansion?: number;
  version: 1;
  spacing: number;
  seed: number;
  sequence: number;
  completed: number;
  rejected: number;
  cursor: number;
  nextTick: number;
  plans: OutbreakPlan[];
};
export type DirectorEnvironment = {
  owned?: boolean;
  cooldown?: number;
  hosts: readonly { loaded?: boolean; storm?: string; dimension: string; pos: Position; growth?: number }[];
  players?: readonly { id?: string; dimension: string; pos: Position }[];
  planning?: boolean;
  register: (colony: Colony) => void;
  plant?: (dimension: string, pos: Position, colony: Colony, plan: OutbreakPlan) => boolean;
  surface: (
    dimension: string,
    pos: Position,
    plan: OutbreakPlan,
  ) => Position | "unloaded" | "budget" | "blocked" | "searching";
  spacing: number;
  width: number;
  interval: number;
};
const integer = (n: unknown): n is number => Number.isSafeInteger(n) && Number(n) >= 0;
const position = (p: Position) =>
  !!p &&
  [p.x, p.y, p.z].every(Number.isSafeInteger) &&
  Math.abs(p.x) <= 30000000 &&
  Math.abs(p.z) <= 30000000 &&
  Math.abs(p.y) < 2048;
export const validCorruptionEpoch = (e: CorruptionEpoch): boolean => {
  if (e?.lastPlantTick !== undefined && !integer(e.lastPlantTick)) return false;
  if (
    e?.host !== undefined &&
    (!e.host ||
      typeof e.host.dimension !== "string" ||
      e.host.dimension.length > 128 ||
      !position(e.host.pos) ||
      !integer(e.host.growth) ||
      e.host.growth < 1 ||
      e.host.growth > 4 ||
      typeof e.host.active !== "boolean")
  )
    return false;
  if (
    e?.cooldowns !== undefined &&
    (!Array.isArray(e.cooldowns) ||
      e.cooldowns.length > 64 ||
      e.cooldowns.some(
        (entry) =>
          !Array.isArray(entry) ||
          entry.length !== 2 ||
          typeof entry[0] !== "string" ||
          entry[0].length > 128 ||
          !integer(entry[1]),
      ) ||
      new Set(e.cooldowns.map((entry) => entry[0])).size !== e.cooldowns.length)
  )
    return false;
  if (e?.plantedStarters !== undefined && !integer(e.plantedStarters)) return false;
  if (
    e?.suspendedPlans !== undefined &&
    (!Array.isArray(e.suspendedPlans) ||
      e.suspendedPlans.length > 128 ||
      !e.suspendedPlans.every((plan) =>
        validCorruptionEpoch({ ...e, suspendedPlans: undefined, completedRegions: undefined, plans: [plan] }),
      ))
  )
    return false;
  if (
    e?.completedRegions !== undefined &&
    (!Array.isArray(e.completedRegions) ||
      e.completedRegions.length > 4096 ||
      !e.completedRegions.every((key) => typeof key === "string" && /^-?\d{1,8},-?\d{1,8}$/.test(key)) ||
      new Set(e.completedRegions).size !== e.completedRegions.length)
  )
    return false;
  if (
    e &&
    ((e.growth !== undefined && (!integer(e.growth) || e.growth < 1 || e.growth > 4)) ||
      (e.focusSequence !== undefined && !integer(e.focusSequence)))
  )
    return false;
  if (
    !e ||
    e.version !== 1 ||
    (e.undergroundSkipped !== undefined && !integer(e.undergroundSkipped)) ||
    !integer(e.spacing) ||
    e.spacing < 20 ||
    e.spacing > 96 ||
    (e.lastExpansion !== undefined && !integer(e.lastExpansion)) ||
    ![e.seed, e.sequence, e.completed, e.rejected, e.cursor, e.nextTick].every(integer) ||
    e.seed > 4294967295 ||
    e.completed + e.rejected > e.sequence ||
    !Array.isArray(e.plans) ||
    e.plans.length > C.directorPatches
  )
    return false;
  if (
    !e.plans.every(
      (p) =>
        !!p &&
        (p.player === undefined || (typeof p.player === "string" && p.player.length <= 128)) &&
        (p.underground === undefined || p.underground === true) &&
        position(p.center) &&
        (p.underground
          ? Number.isSafeInteger(p.scanY) && p.scanY! >= -2048 && p.scanY! <= p.center.y
          : p.scanY === undefined) &&
        integer(p.id) &&
        p.id < e.sequence &&
        integer(p.seed) &&
        p.seed <= 4294967295 &&
        integer(p.width) &&
        p.width >= 16 &&
        p.width <= 32 &&
        integer(p.retryAt) &&
        integer(p.attempts) &&
        p.attempts <= 8,
    )
  )
    return false;
  const plans = [...e.plans, ...(e.suspendedPlans ?? [])];
  return new Set(plans.map((p) => p.id)).size === plans.length;
};

export class DecadenceDirector {
  private cursor = 0;
  private hostCursor = 0;
  private detailCursor = 0;
  private playerCursor = 0;
  constructor(private readonly network: DecadenceNetwork) {}
  step(tick: number, env: DirectorEnvironment): boolean {
    const growth = Math.max(
      0,
      ...env.hosts.map((h) => h.growth ?? 1),
      ...[...this.network.colonies.values()]
        .filter((c) => c.automatic && !c.dissipating)
        .map((c) => c.automatic!.growth ?? 1),
    );
    const players = env.players ?? [],
      player = players.length
        ? players[Math.floor(this.playerCursor++ / Math.max(1, env.hosts.length)) % players.length]
        : undefined;
    const source = env.hosts.length ? env.hosts[this.hostCursor++ % env.hosts.length] : undefined;
    const distantPlayer = (
      candidate: NonNullable<DirectorEnvironment["players"]>[number],
      host: NonNullable<typeof source>,
    ) =>
      candidate.dimension !== host.dimension ||
      Math.sqrt(
        (candidate.pos.x - host.pos.x) ** 2 +
          (candidate.pos.y - host.pos.y) ** 2 +
          (candidate.pos.z - host.pos.z) ** 2,
      ) > 200;
    const host = env.owned
      ? source &&
        (player && this.hostCursor % 2 === 0 && distantPlayer(player, source)
          ? { ...player, storm: source.storm, growth: source.growth }
          : source)
      : player && growth
        ? { ...player, growth }
        : source;
    if (
      env.planning !== false &&
      host &&
      ![...this.network.colonies.values()].some(
        (c) => c.dimension === host.dimension && c.automatic && (!env.owned || c.storm === host.storm),
      )
    ) {
      if (
        !env.owned &&
        [...this.network.colonies.values()].some(
          (c) =>
            c.dimension === host.dimension &&
            c.origin.x === host.pos.x &&
            c.origin.y === host.pos.y &&
            c.origin.z === host.pos.z,
        )
      )
        return false;
      if (
        this.network.colonies.size >= C.maxStoredColonies ||
        [...this.network.colonies.values()].filter((c) => !c.paused && !c.dissipating).length >= C.maxColonies
      )
        return false;
      const colony = this.network.start(host.dimension, host.pos, env.owned ? host.storm : undefined);
      if (
        colony.automatic ||
        colony.origin.x !== host.pos.x ||
        colony.origin.y !== host.pos.y ||
        colony.origin.z !== host.pos.z
      )
        return false;
      if (env.owned) colony.storm = host.storm;
      colony.automatic = {
        version: 1,
        ...(env.owned && source
          ? {
              host: {
                dimension: source.dimension,
                pos: { ...source.pos },
                growth: source.growth ?? 1,
                active: true,
              },
            }
          : {}),
        ...(env.players ? { growth: env.owned ? (host.growth ?? 1) : growth, focusSequence: 0 } : {}),
        spacing: env.spacing,
        seed: corruptionHash(host.pos.x, host.pos.y, host.pos.z, colony.id),
        sequence: 0,
        completed: 0,
        rejected: 0,
        cursor: 0,
        nextTick: tick,
        plans: [],
      };
      colony.anchored = true;
      colony.starterMass = true;
      colony.macro = true;
      colony.fronts = [];
      try {
        env.register(colony);
      } catch (error) {
        this.network.remove(colony.id, true);
        throw error;
      }
      this.network.dirty = true;
      return true;
    }
    const colonies = [...this.network.colonies.values()].filter(
      (c) =>
        c.automatic &&
        !c.paused &&
        !c.dissipating &&
        (!env.owned || (c.storm && env.hosts.some((host) => host.storm === c.storm))),
    );
    if (!colonies.length) return false;
    const colony = colonies[this.cursor++ % colonies.length],
      epoch = colony.automatic!,
      stamps = this.network.stamps.filter((s) => s.colony === colony.id && s.outbreak !== undefined);
    const liveHost = env.owned ? env.hosts.find((host) => host.storm === colony.storm) : undefined;
    if (liveHost) {
      const snapshot = {
        dimension: liveHost.dimension,
        pos: { ...liveHost.pos },
        growth: liveHost.growth ?? 1,
        active: true,
      };
      if (JSON.stringify(epoch.host) !== JSON.stringify(snapshot)) {
        epoch.host = snapshot;
        this.network.dirty = true;
      }
    }
    const observedGrowth = env.owned
      ? Math.max(
          1,
          ...env.hosts.filter((host) => host.storm === colony.storm).map((host) => host.growth ?? 1),
        )
      : growth;
    if (env.players && observedGrowth > (epoch.growth ?? 0)) {
      epoch.growth = observedGrowth;
      epoch.nextTick = Math.min(epoch.nextTick, tick);
      this.network.dirty = true;
      return true;
    }
    const localPlayers = players.filter(
        (p) =>
          p.dimension === colony.dimension &&
          (!env.owned || env.hosts.some((host) => host.storm === colony.storm && distantPlayer(p, host))),
      ),
      focused = localPlayers.length > 0;
    const awayFromPlayers = (pos: Position) =>
      players
        .filter((p) => p.dimension === colony.dimension)
        .every(
          (player) => Math.hypot(player.pos.x - pos.x, player.pos.z - pos.z) >= C.directorMinPlayerDistance,
        );
    const focusRadius = Math.max(
      epoch.spacing * 3,
      (Math.ceil(C.directorMinPlayerDistance / epoch.spacing) + 1) * epoch.spacing,
    );
    const nearby = (pos: Position) =>
      localPlayers.some(
        (player) =>
          Math.abs(player.pos.x - pos.x) <= focusRadius && Math.abs(player.pos.z - pos.z) <= focusRadius,
      ) ||
      (!!liveHost &&
        liveHost.loaded !== false &&
        liveHost.dimension === colony.dimension &&
        Math.hypot(liveHost.pos.x - pos.x, liveHost.pos.z - pos.z) <= 100);
    if (env.players) {
      const distant = stamps.find((s) => !nearby(s.center));
      if (distant) {
        colony.parked ??= { jobs: [], stamps: [] };
        colony.parked.stamps.push(distant);
        this.network.stamps.splice(this.network.stamps.indexOf(distant), 1);
        this.network.dirty = true;
        return true;
      }
    }
    const details = stamps.filter((s) => s.detailCursor !== undefined);
    if (details.length > 8 && stamps.length + epoch.plans.length >= C.directorPatches) {
      colony.parked ??= { jobs: [], stamps: [] };
      const stamp = details[details.length - 1];
      colony.parked.stamps.push(stamp);
      this.network.stamps.splice(this.network.stamps.indexOf(stamp), 1);
      this.network.dirty = true;
      return true;
    }
    if (
      colony.parked &&
      stamps.length + epoch.plans.length < C.directorPatches &&
      this.network.stamps.length < C.maxStamps - 2 &&
      this.network.canAdmitStamp(colony.id)
    ) {
      const index = colony.parked.stamps.findIndex(
        (s) => (!env.players || nearby(s.center)) && (s.detailCursor === undefined || details.length < 8),
      );
      if (index >= 0) {
        const stamp = colony.parked.stamps.splice(index, 1)[0];
        delete stamp.retryAt;
        this.network.stamps.push(stamp);
        if (!colony.parked.stamps.length && !colony.parked.jobs.length) delete colony.parked;
        this.network.dirty = true;
        return true;
      }
    }
    const level = epoch.growth ?? 1,
      interval = Math.max(1, Math.floor(env.interval / [1, 1.5, 2, 4][level - 1]));
    if (epoch.nextTick > tick + interval) {
      epoch.nextTick = tick + interval;
      this.network.dirty = true;
    }
    const restored = epoch.suspendedPlans?.findIndex((p) => nearby(p.center)) ?? -1;
    if (restored >= 0 && epoch.plans.length + stamps.length < C.directorPatches) {
      const plan = epoch.suspendedPlans!.splice(restored, 1)[0];
      plan.retryAt = tick;
      epoch.plans.push(plan);
      this.network.dirty = true;
      return true;
    }
    if (focused) {
      const stale = epoch.plans.findIndex((p) => !nearby(p.center));
      if (stale >= 0 && (epoch.suspendedPlans?.length ?? 0) < 128) {
        epoch.suspendedPlans ??= [];
        epoch.suspendedPlans.push(epoch.plans.splice(stale, 1)[0]);
        epoch.nextTick = Math.min(epoch.nextTick, tick);
        this.network.dirty = true;
        return true;
      }
    }
    const planningAllowed =
      env.planning !== false &&
      (env.players
        ? focused ||
          (env.owned &&
            env.hosts.some(
              (candidate) =>
                candidate.loaded !== false &&
                candidate.storm === colony.storm &&
                candidate.dimension === colony.dimension,
            ))
        : env.hosts.some((candidate) => candidate.dimension === colony.dimension));
    if (
      planningAllowed &&
      tick >= epoch.nextTick &&
      !epoch.plans.some((plan) => plan.retryAt <= tick) &&
      epoch.plans.length + stamps.length < C.directorPatches &&
      epoch.plans.length + colony.nodes.length < C.maxNodes
    ) {
      const id = epoch.sequence++,
        cell = env.owned ? id % 49 : id,
        ringIndex = cell < 4 ? cell * 2 + 1 : cell < 8 ? (cell - 4) * 2 + 2 : cell + 1;
      const focus = epoch.focusSequence ?? 0,
        target =
          focused && (!env.owned || focus % 4 !== 3) ? localPlayers[focus % localPlayers.length] : undefined,
        ring = Math.max(1, Math.ceil(C.directorMinPlayerDistance / epoch.spacing)),
        index = target
          ? (2 * ring - 1) ** 2 + (Math.floor(focus / localPlayers.length) % (ring * 8))
          : ringIndex;
      if (focused) epoch.focusSequence = focus + 1;
      if (
        env.owned &&
        target?.id &&
        (epoch.cooldowns ?? []).some(([id, next]) => id === target.id && next > tick)
      ) {
        epoch.rejected++;
        epoch.nextTick = tick + 20;
        this.network.dirty = true;
        return false;
      }
      // Player cells repeat deterministically; persisted ownership rejects completed terrain.
      const radius = Math.ceil((Math.sqrt(index + 1) - 1) / 2),
        slot = (index - (2 * radius - 1) ** 2 + radius) % (radius * 8),
        side = radius * 2;
      const x =
        radius === 0
          ? 0
          : slot < side
            ? radius
            : slot < side * 2
              ? radius - (slot - side)
              : slot < side * 3
                ? -radius
                : -radius + (slot - side * 3);
      const z =
        radius === 0
          ? 0
          : slot < side
            ? -radius + slot
            : slot < side * 2
              ? radius
              : slot < side * 3
                ? radius - (slot - side * 2)
                : -radius;
      const spacing = epoch.spacing,
        anchor = target
          ? {
              x: Math.floor(target.pos.x / spacing) * spacing,
              y: target.pos.y,
              z: Math.floor(target.pos.z / spacing) * spacing,
            }
          : liveHost && liveHost.dimension === colony.dimension
            ? liveHost.pos
            : colony.origin;
      const seed = target
        ? corruptionHash(anchor.x + x * spacing, 0, anchor.z + z * spacing, epoch.seed)
        : corruptionHash(id, 0, 0, epoch.seed);
      const center = {
        x: anchor.x + x * spacing + ((seed % 5) - 2),
        y: anchor.y,
        z: anchor.z + z * spacing + (((seed >>> 8) % 5) - 2),
      };
      if (env.owned && !target && Math.hypot(center.x - anchor.x, center.z - anchor.z) > 100) {
        epoch.rejected++;
        epoch.nextTick = tick + 4;
        this.network.dirty = true;
        return true;
      }
      if (!awayFromPlayers(center)) {
        epoch.rejected++;
        epoch.nextTick = tick + 4;
        this.network.dirty = true;
        return true;
      }
      if (!position(center)) {
        epoch.rejected++;
        epoch.nextTick = tick + env.interval;
        this.network.dirty = true;
        return true;
      }
      if (
        epoch.completedRegions?.includes(center.x + "," + center.z) ||
        [...epoch.plans, ...(epoch.suspendedPlans ?? []), ...stamps, ...(colony.parked?.stamps ?? [])].some(
          (p) =>
            !p.underground &&
            Math.abs(p.center.x - center.x) < spacing / 2 &&
            Math.abs(p.center.z - center.z) < spacing / 2,
        )
      ) {
        epoch.rejected++;
        epoch.nextTick = tick + 4;
        this.network.dirty = true;
        return false;
      }
      epoch.plans.push({
        ...(target?.id ? { player: target.id } : {}),
        id,
        center,
        seed,
        width: Math.max(16, Math.min(32, env.width + (level - 1) * 2 + (seed % 5) - 2)),
        retryAt: tick,
        attempts: 0,
      });
      if (env.owned && target?.id) {
        epoch.cooldowns = (epoch.cooldowns ?? []).filter(([id, next]) => id !== target.id && next > tick);
        if (epoch.cooldowns.length < 64) epoch.cooldowns.push([target.id, tick + (env.cooldown ?? 400)]);
      }
      epoch.nextTick = tick + (epoch.sequence < 4 ? Math.min(4, interval) : interval);
      this.network.dirty = true;
      return true;
    }
    if (
      !epoch.plans.length ||
      this.network.stamps.length >= C.maxStamps - 2 ||
      (!env.plant && !this.network.canAdmitStamp(colony.id)) ||
      colony.nodes.length >= C.maxNodes
    )
      return false;
    if (
      env.owned &&
      env.plant &&
      epoch.lastPlantTick !== undefined &&
      tick - epoch.lastPlantTick < (env.cooldown ?? 400)
    )
      return false;
    const ready = epoch.plans.filter((p) => p.retryAt <= tick);
    if (!ready.length) return false;
    const surfacePlans = ready.filter((p) => !p.underground),
      eligible = surfacePlans.length && epoch.cursor % 4 !== 3 ? surfacePlans : ready;
    const plan = eligible[epoch.cursor++ % eligible.length];
    if (plan.retryAt > tick) return false;
    if (!awayFromPlayers(plan.center)) {
      plan.retryAt = tick + C.chunkRetryInterval;
      this.network.dirty = true;
      return false;
    }
    const point = env.surface(colony.dimension, plan.center, plan);
    if (point === "budget") return false;
    if (point === "searching") {
      this.network.dirty = true;
      return false;
    }
    if (point === "unloaded") {
      plan.retryAt = tick + C.chunkRetryInterval;
      this.network.dirty = true;
      return false;
    }
    if (point === "blocked") {
      if (++plan.attempts >= 8) {
        epoch.plans.splice(epoch.plans.indexOf(plan), 1);
        epoch.rejected++;
      } else plan.retryAt = tick + C.chunkRetryInterval;
      this.network.dirty = true;
      return false;
    }
    if (!awayFromPlayers(point)) {
      plan.retryAt = tick + C.chunkRetryInterval;
      this.network.dirty = true;
      return false;
    }
    if (env.plant) {
      if (!env.plant(colony.dimension, point, colony, plan)) {
        plan.retryAt = tick + C.chunkRetryInterval;
        this.network.dirty = true;
        return false;
      }
      if (env.owned) epoch.lastPlantTick = tick;
      epoch.plans.splice(epoch.plans.indexOf(plan), 1);
      epoch.plantedStarters = (epoch.plantedStarters ?? 0) + 1;
      const regions = (epoch.completedRegions ??= []),
        key = point.x + "," + point.z;
      if (!regions.includes(key) && regions.length < 4096) regions.push(key);
      epoch.completedRegions = regions;
      this.network.dirty = true;
      return true;
    }
    const node = colony.nextId++;
    colony.nodes.push({
      id: node,
      pos: { ...point },
      parent: 1,
      cost: 0,
      strength: 1,
      dormant: false,
      links: [],
      widened: 0,
    });
    this.network.stamps.push({
      colony: colony.id,
      node,
      kind: "starter",
      outbreak: plan.id,
      ...(plan.underground ? { underground: true as const } : {}),
      center: { ...point },
      heading: { x: 1, y: 0, z: 0 },
      width: plan.width,
      seed: plan.seed,
      cursor: 0,
      queuedAt: tick,
    });
    epoch.plans.splice(epoch.plans.indexOf(plan), 1);
    this.network.dirty = true;
    return true;
  }
  details(
    tick: number,
    decorate: (colony: Colony, pos: Position, stamp: CorruptionStamp) => boolean,
    underground = true,
  ): void {
    const stamps = this.network.stamps.filter((s) => s.detailCursor !== undefined);
    if (!stamps.length) return;
    const stamp = stamps[this.detailCursor++ % stamps.length],
      colony = this.network.colonies.get(stamp.colony);
    if (!colony || colony.paused || colony.dissipating || (stamp.retryAt ?? 0) > tick) return;
    for (let n = 0; n < 8 && stamp.detailCursor! < stamp.cursor; n++) {
      const point = stampOffset(stamp, stamp.detailCursor!);
      if (point && !decorate(colony, point, stamp)) {
        stamp.retryAt = tick + 20;
        return;
      }
      stamp.detailCursor!++;
      this.network.dirty = true;
    }
    if (stamp.detailCursor! < stamp.cursor) return;
    if (underground && !stamp.underground) {
      const epoch = colony.automatic!,
        pending =
          epoch.plans.filter((p) => p.underground).length +
          this.network.stamps.filter((s) => s.colony === colony.id && s.underground).length +
          (colony.parked?.stamps.filter((s) => s.underground).length ?? 0);
      if (pending < 4) {
        const center = { ...stamp.center, y: stamp.center.y - 8 };
        epoch.plans.push({
          id: epoch.sequence++,
          center,
          seed: corruptionHash(center.x, center.y, center.z, stamp.seed),
          width: stamp.width,
          underground: true,
          scanY: center.y,
          retryAt: tick + 100,
          attempts: 0,
        });
      } else epoch.undergroundSkipped = (epoch.undergroundSkipped ?? 0) + 1;
    }
    this.network.stamps.splice(this.network.stamps.indexOf(stamp), 1);
    if (!stamp.underground) {
      const regions = (colony.automatic!.completedRegions ??= []),
        key = stamp.center.x + "," + stamp.center.z;
      if (!regions.includes(key) && regions.length < 4096) regions.push(key);
      colony.automatic!.completedRegions = regions;
    }
    colony.nodes = colony.nodes.filter((n) => n.id !== stamp.node);
    colony.automatic!.completed++;
    this.network.dirty = true;
  }
  diagnostics() {
    const epochs = [...this.network.colonies.values()].filter((c) => c.automatic);
    return {
      policy:
        "Storm-owned Phase 4+ nodes; distant-player admission, fixed territory and persistent exact-cell reclamation",
      capacity: C.directorPatches,
      retainedCapacity: C.maxNodes - 1,
      growth: Math.max(0, ...epochs.map((c) => c.automatic!.growth ?? 1)),
      suspendedOutbreaks: epochs.reduce((n, c) => n + (c.parked?.stamps.length ?? 0), 0),
      epochs: epochs.map((c) => ({
        owner: c.id,
        dimension: c.dimension,
        paused: c.paused,
        suspended: c.parked?.stamps.length ?? 0,
        ...c.automatic,
      })),
      activeOutbreaks: this.network.stamps.filter(
        (s) => s.outbreak !== undefined && s.detailCursor === undefined,
      ).length,
      detailOutbreaks: this.network.stamps.filter((s) => s.detailCursor !== undefined).length,
      completedPatches: epochs.reduce((n, c) => n + c.automatic!.completed, 0),
    };
  }
}
