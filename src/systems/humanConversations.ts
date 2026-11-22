import { system,world,Player } from "@minecraft/server";
import type { Entity,Vector3 } from "@minecraft/server";
import { scheduleInterval } from "../core/Scheduler.js";
import { reportCaughtError } from "../core/diagnostics.js";
type Category = "greeting" | "casual" | "question" | "monster" | "storm" | "explosion";
type Session = {
  first: Entity;
  second: Entity;
  until: number;
  cue: number;
  turn: number;
  category: Category;
};
export const HUMAN_CONVERSATION_CFG = {
  maxSessions: 8,
  discoveryTicks: 20,
  nearbyHumans: 6,
  dialogueDistance: 18,
  partnerDistance: 6,
};
const sessions = new Map<string, Session>(),
  reserved = new Map<string, string>(),
  cooldowns = new Map<string, number>(),
  idles = new Map<string, { entity: Entity; until: number }>(),
  danger = new Map<string, { point: Vector3; until: number }>();
let playerCursor = 0,
  nextDiscovery = 0;
const human = (e: Entity) => e.typeId === "decayed:endertown_human" || e.typeId === "decayed:withered_human";
const awake = (e: Entity) =>
  e.typeId !== "decayed:withered_human" || e.getProperty("decayed:human_awake") === 2;
const busy = (e: Entity) =>
  e.typeId === "decayed:withered_human" && e.getProperty("decayed:human_combat") === true;
const distance = (a: Vector3, b: Vector3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const available = (e: Entity) =>
  e.isValid &&
  human(e) &&
  awake(e) &&
  !busy(e) &&
  cooldowns.size + reserved.size < 256 &&
  !reserved.has(e.id) &&
  !idles.has(e.id) &&
  system.currentTick >= (cooldowns.get(e.id) ?? 0) &&
  (e.getComponent("minecraft:health")?.currentValue ?? 0) > 0 &&
  !e.isSleeping &&
  !e.isInWater;
const activity = (e: Entity, value: number) => {
  if (e.isValid && e.getProperty("human:activity") !== value) e.setProperty("human:activity", value);
};
const end = (id: string) => {
  const s = sessions.get(id);
  if (!s) return;
  for (const e of [s.first, s.second]) {
    reserved.delete(e.id);
    if (human(e)) {
      activity(e, 0);
      cooldowns.set(e.id, system.currentTick + 600 + Math.floor(Math.random() * 1000));
    }
  }
  sessions.delete(id);
};
const context = (e: Entity): Category => {
  if (e.typeId === "decayed:withered_human") return "casual";
  const blast = danger.get(e.dimension.id);
  if (blast && blast.until > system.currentTick && distance(blast.point, e.location) < 32) return "explosion";
  if (
    e.dimension.getEntities({
      location: e.location,
      maxDistance: 100,
      closest: 1,
      families: ["wither_storm"],
    }).length
  )
    return "storm";
  if (
    e.dimension.getEntities({ location: e.location, maxDistance: 18, closest: 1, families: ["monster"] })
      .length
  )
    return "monster";
  return e.getProperty("human:personality") === "bookworm" || Math.random() < 0.3 ? "question" : "casual";
};
const say = (speaker: Entity, category: Category, _respond = false) => {
  const point = { x: speaker.location.x, y: speaker.location.y + 1.8, z: speaker.location.z },
    audience = speaker.dimension
      .getPlayers({ location: point, maxDistance: HUMAN_CONVERSATION_CFG.dialogueDistance })
      .slice(0, 4);
  if (!audience.length) return;
  activity(
    speaker,
    category === "storm" || category === "monster" || category === "explosion"
      ? 5
      : 1 + Math.floor(Math.random() * 7),
  );
  let visible = false;
  for (const player of audience) {
    const eye = player.getHeadLocation(),
      length = distance(eye, point),
      direction = {
        x: (point.x - eye.x) / Math.max(0.01, length),
        y: (point.y - eye.y) / Math.max(0.01, length),
        z: (point.z - eye.z) / Math.max(0.01, length),
      };
    if (
      length > 0.1 &&
      speaker.dimension.getBlockFromRay(eye, direction, {
        maxDistance: Math.max(0.01, length - 0.2),
        includeLiquidBlocks: false,
        includePassableBlocks: false,
      })
    )
      continue;
    visible = true;
  }
  if (visible && speaker.dimension.isChunkLoaded(point))
    speaker.dimension.spawnParticle("decayed:human_speech", point);
};
export const beginHumanConversation = (first: Entity, second: Entity, category?: Category): boolean => {
  if (
    sessions.size >= HUMAN_CONVERSATION_CFG.maxSessions ||
    !available(first) ||
    !second.isValid ||
    (!(second instanceof Player) && !available(second)) ||
    reserved.has(second.id) ||
    first.id === second.id ||
    first.dimension.id !== second.dimension.id ||
    distance(first.location, second.location) > HUMAN_CONVERSATION_CFG.partnerDistance
  )
    return false;
  const scene = category === "greeting" ? context(first) : (category ?? context(first)),
    chosen = category === "greeting" && ["casual", "question"].includes(scene) ? "greeting" : scene,
    duration =
      chosen === "storm" || chosen === "monster" || chosen === "explosion"
        ? 60
        : 100 + Math.floor(Math.random() * 100),
    s: Session = {
      first,
      second,
      category: chosen,
      until: system.currentTick + duration,
      cue: system.currentTick + 40 + Math.floor(Math.random() * 25),
      turn: 0,
    };
  sessions.set(first.id, s);
  reserved.set(first.id, first.id);
  reserved.set(second.id, first.id);
  activity(first, 1);
  if (human(second)) activity(second, ["monster", "storm", "explosion"].includes(chosen) ? 9 : 8);
  try {
    say(first, chosen);
  } catch (error) {
    end(first.id);
    reportCaughtError("systems/humanConversations", "present local conversation", error);
    return false;
  }
  return true;
};
const face = (e: Entity, other: Entity) => {
  if (!human(e) || !e.isValid) return;
  const velocity = e.getVelocity();
  if (Math.hypot(velocity.x, velocity.z) > 0.06) return;
  const rotation = e.getRotation(),
    target = (-Math.atan2(other.location.x - e.location.x, other.location.z - e.location.z) * 180) / Math.PI,
    delta = ((target - rotation.y + 540) % 360) - 180;
  e.setRotation({ x: rotation.x, y: rotation.y + Math.max(-12, Math.min(12, delta)) });
};
export const tickHumanConversations = (): void => {
  for (const [id, s] of sessions)
    try {
      if (
        !s.first.isValid ||
        !s.second.isValid ||
        !awake(s.first) ||
        !awake(s.second) ||
        busy(s.first) ||
        busy(s.second) ||
        s.first.dimension.id !== s.second.dimension.id ||
        distance(s.first.location, s.second.location) > 8 ||
        system.currentTick >= s.until ||
        s.first.isSleeping ||
        s.first.isInWater
      ) {
        end(id);
        continue;
      }
      face(s.first, s.second);
      face(s.second, s.first);
      if (system.currentTick >= s.cue) {
        s.turn++;
        s.cue = system.currentTick + 40 + Math.floor(Math.random() * 25);
        const speaker = s.turn % 2 && human(s.second) ? s.second : s.first,
          listener = speaker === s.first ? s.second : s.first;
        if (human(listener))
          activity(listener, ["monster", "storm", "explosion"].includes(s.category) ? 9 : 8);
        say(speaker, s.category, speaker === s.second);
      }
    } catch (error) {
      end(id);
      reportCaughtError("systems/humanConversations", "advance bounded conversation", error);
    }
  for (const [id, idle] of idles)
    if (!idle.entity.isValid || system.currentTick >= idle.until) {
      activity(idle.entity, 0);
      idles.delete(id);
    }
  for (const [id, until] of cooldowns) if (until <= system.currentTick) cooldowns.delete(id);
  for (const [id, event] of danger) if (event.until <= system.currentTick) danger.delete(id);
  if (system.currentTick < nextDiscovery || sessions.size >= HUMAN_CONVERSATION_CFG.maxSessions) return;
  nextDiscovery = system.currentTick + HUMAN_CONVERSATION_CFG.discoveryTicks;
  const players = world.getPlayers();
  if (!players.length) return;
  const player = players[playerCursor++ % players.length],
    nearby = player.dimension.getEntities({
      families: ["human"],
      location: player.location,
      maxDistance: 32,
      closest: HUMAN_CONVERSATION_CFG.nearbyHumans,
    });
  for (const e of nearby) {
    if (!available(e)) continue;
    try {
      const category = context(e);
      if (["monster", "storm", "explosion"].includes(category)) {
        beginHumanConversation(e, player, category);
        break;
      }
      if (distance(e.location, player.location) < 4 && Math.random() < 0.2) {
        beginHumanConversation(e, player, "greeting");
        break;
      }
      const candidates = nearby.filter(
          (other) => other.id !== e.id && available(other) && distance(other.location, e.location) <= 6,
        ),
        partner = candidates[Math.floor(Math.random() * candidates.length)];
      if (partner && Math.random() < 0.18) {
        beginHumanConversation(e, partner, category);
        break;
      }
      if (e.typeId !== "decayed:withered_human" && idles.size < 16 && Math.random() < 0.12) {
        const choices = [10, 10, 10, 10, 11, 11, 12, 13, 14, 15],
          pose = choices[Math.floor(Math.random() * choices.length)];
        activity(e, pose);
        idles.set(e.id, { entity: e, until: system.currentTick + 40 + (pose - 10) * 8 });
        cooldowns.set(e.id, system.currentTick + 300 + (pose - 10) * 100);
      }
      break;
    } catch (error) {
      reportCaughtError("systems/humanConversations", "discover nearby humans", error, {
        cooldownTicks: 100,
      });
    }
  }
};
world.afterEvents.playerInteractWithEntity.subscribe(({ player, target }) => {
  if (!human(target)) return;
  const idle = idles.get(target.id);
  if (idle) {
    activity(target, 0);
    idles.delete(target.id);
  }
  cooldowns.delete(target.id);
  beginHumanConversation(target, player, "greeting");
});
world.afterEvents.entityHurt.subscribe(({ hurtEntity }) => {
  if (!human(hurtEntity)) return;
  const id = reserved.get(hurtEntity.id);
  if (id) end(id);
  activity(hurtEntity, 0);
  idles.delete(hurtEntity.id);
  cooldowns.set(hurtEntity.id, system.currentTick + 200);
});
world.afterEvents.explosion.subscribe(({ dimension, source }) => {
  if (source?.isValid)
    danger.set(dimension.id, { point: { ...source.location }, until: system.currentTick + 100 });
});
for (const signal of [world.afterEvents.entitySpawn, world.afterEvents.entityLoad])
  signal.subscribe(({ entity }) => {
    if (human(entity)) {
      const id = reserved.get(entity.id);
      if (id) end(id);
      activity(entity, 0);
    }
  });
scheduleInterval("systems/humanConversations", "gameplay", tickHumanConversations, 5, 40);
export const humanConversationDiagnostics = () => ({
  active: sessions.size,
  idles: idles.size,
  cooldowns: cooldowns.size,
  sessions: [...sessions.values()].map((s) => ({
    human: s.first.id,
    partner: s.second.id,
    animation: s.first.getProperty("human:activity"),
    category: s.category,
    remaining: s.until - system.currentTick,
  })),
  cooldownTicks: [...cooldowns],
});
