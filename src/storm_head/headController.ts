import { onStormReloadCleanup } from "../core/stormReloadGuard.js";
import {proceduralAttachmentGrowth} from "../procedural/attachmentGrowth.js";
import { countRuntimeOperation } from "../core/RuntimePerformance.js";
import { commandedHeadSeats,clampCommandedLook } from "./config.js";
import { STORM_HEAD_OWNER,STORM_HEAD_SLOT,stormHeadOwner,COMMANDED_SLOTS,commandedStage,commandedHeadSlot,commandedHeadOwner,isCommandedHead,stormHeadProgressionRemaining,cleanupDeadHead,removeStormBodyHeads,syncStormHeadBirth } from "./commandedHeads.js";
import { reportCaughtError } from "../core/diagnostics.js";
import { Player,system } from "@minecraft/server";
import type { Entity, Vector2, Vector3 } from "@minecraft/server";
import { cache } from "../clusters/cache.js";
import { getStormDistractionFocus } from "../systems/stormDistraction.js";
import { isStormHuntEligible } from "../systems/stormHuntEligibility.js";
import { BEAM_CFG, FORMIDIBOMB_TARGET_CFG, HEAD_CFG, HEAD_MODE_OFFSET, HEAD_SEATS } from "./config.js";
import type { HeadMode, SeatSet, StormGroup } from "./config.js";
import { clamp, clampMagnitude, distSq, dot, easedAngularStep, halfLifeAlpha, hash, lerp, lerpAngle, randomInt, wrap180 } from "./math.js";
import { beamLocks, attackTargets, carrierStates, explicitHeadTargets, headAimTargets, headCandidatePools, headBindings, headModeOverrides, headStates } from "./state.js";
import type { HeadState, IdleState } from "./state.js";
import { anchorFor, beamAimRotation, canBeamTarget, currentHeads, currentStormBodies, hasTag, headGroup, isBeamSource, isHeadActive, isSkin10Dragon, isSeveredPhase, phaseOf, stormGroup, targetPoint } from "./source.js";
import { getHeadStructureTarget, isHeadStructureAttackActive, pauseHeadStructureSession } from "./structureTargets.js";
import { HEAD_ROLL_PROPERTY, pruneStormOrientations, syncOrientationProperty, updateStormOrientation } from "./orientation.js";
import { attachmentPoint, carryAttachment, clampHeadLook,decodeHeadRoll, encodeHeadRoll, inheritedHeadRoll,orientationBasis } from "./orientationMath.js";
import type { AttachmentFrame } from "./orientationMath.js";

const valid = (entity: Entity | undefined | null): entity is Entity => {
  try {
    return !!entity?.isValid;
  } catch (error) {
    reportCaughtError("storm_head/headController", "return !!entity?.isValid at source line 12", error);
    return false;
  }
};
type FormidibombLock = { bomb: Entity; lastInRange: number };
const formidibombLocks = new Map<string, FormidibombLock>();
let nextFormidibombScan = 0,
  targetCursor = 0;
const targetQueryHeads = new Set<string>();
const playerLookTargets = new Map<string, Entity>();
const formidibombTarget = (head: Entity): Entity | undefined => {
  const lock = formidibombLocks.get(head.id);
  if (!lock || !valid(lock.bomb)) {
    formidibombLocks.delete(head.id);
    return undefined;
  }
  return lock.bomb;
};
const refreshFormidibombLocks = (heads: Entity[], tick: number): void => {
  const liveHeads = new Set(heads.filter((head) => valid(head) && isHeadActive(head)).map((head) => head.id)),
    reserved = new Set<string>();
  for (const [headId, lock] of [...formidibombLocks]) {
    const head = heads.find((candidate) => candidate.id === headId);
    if (
      !head ||
      !liveHeads.has(headId) ||
      !headBindings.has(headId) ||
      !valid(lock.bomb) ||
      head.dimension.id !== lock.bomb.dimension.id
    ) {
      formidibombLocks.delete(headId);
      continue;
    }
    const distance = Math.sqrt(distSq(head.location, lock.bomb.location));
    if (distance <= FORMIDIBOMB_TARGET_CFG.keepRadius) lock.lastInRange = tick;
    else if (tick - lock.lastInRange > FORMIDIBOMB_TARGET_CFG.lostGraceTicks) {
      formidibombLocks.delete(headId);
      continue;
    }
    reserved.add(lock.bomb.id);
  }
  if (tick < nextFormidibombScan) return;
  nextFormidibombScan = tick + FORMIDIBOMB_TARGET_CFG.scanInterval;
  const usedHeads = new Set(formidibombLocks.keys());
  for (const bomb of cache.primedFormidibombs ?? []) {
    if (!valid(bomb) || bomb.typeId !== FORMIDIBOMB_TARGET_CFG.entityType || reserved.has(bomb.id)) continue;
    let best: Entity | undefined,
      bestD = FORMIDIBOMB_TARGET_CFG.detectionRadius ** 2;
    for (const head of heads) {
      if (
        !valid(head) ||
        !isHeadActive(head) ||
        !headBindings.has(head.id) ||
        usedHeads.has(head.id) ||
        head.dimension.id !== bomb.dimension.id
      )
        continue;
      const d = distSq(head.location, bomb.location);
      if (d <= bestD) {
        best = head;
        bestD = d;
      }
    }
    if (!best) continue;
    formidibombLocks.set(best.id, { bomb, lastInRange: tick });
    usedHeads.add(best.id);
    reserved.add(bomb.id);
    headAimTargets.delete(best.id);
    attackTargets.delete(best.id);
  }
};
const pullFormidibomb = (head: Entity): void => {
  const bomb = formidibombTarget(head);
  if (!bomb) return;
  const delta = {
      x: head.location.x - bomb.location.x,
      y: head.location.y - bomb.location.y,
      z: head.location.z - bomb.location.z,
    },
    distance = Math.hypot(delta.x, delta.y, delta.z);
  if (distance <= FORMIDIBOMB_TARGET_CFG.contactRadius) {
    try {
      bomb.dimension.spawnEntity(FORMIDIBOMB_TARGET_CFG.explosionType, bomb.location);
      bomb.remove();
      formidibombLocks.delete(head.id);
    } catch (error) {
      reportCaughtError("storm_head/headController", "explode Formidibomb on head contact", error, {
        cooldownTicks: 40,
        details: { headId: head.id, bombId: bomb.id },
      });
    }
    return;
  }
  if (distance < 0.001) return;
  let velocity: Vector3 = { x: 0, y: 0, z: 0 };
  try {
    velocity = bomb.getVelocity();
  } catch (error) {
    reportCaughtError("storm_head/headController", "read Formidibomb velocity", error, { cooldownTicks: 40 });
  }
  const desired = {
    x: (delta.x / distance) * FORMIDIBOMB_TARGET_CFG.pullSpeed,
    y: (delta.y / distance) * FORMIDIBOMB_TARGET_CFG.pullSpeed,
    z: (delta.z / distance) * FORMIDIBOMB_TARGET_CFG.pullSpeed,
  };
  const impulse = clampMagnitude(
    {
      x: desired.x - velocity.x * FORMIDIBOMB_TARGET_CFG.pullDamping,
      y: desired.y - velocity.y * FORMIDIBOMB_TARGET_CFG.pullDamping,
      z: desired.z - velocity.z * FORMIDIBOMB_TARGET_CFG.pullDamping,
    },
    FORMIDIBOMB_TARGET_CFG.pullMaxImpulse,
  );
  try {
    bomb.applyImpulse(impulse);
  } catch (error) {
    reportCaughtError("storm_head/headController", "pull Formidibomb toward locked head", error, {
      cooldownTicks: 40,
      details: { headId: head.id, bombId: bomb.id },
    });
  }
};
const seatsFor = (phase: string): SeatSet =>
  phase === "commanded"
    ? HEAD_SEATS.commanded
    : phase === "phase5" || phase === "phase5_5"
      ? HEAD_SEATS.hugeDestroyer
      : phase === "phase_devour"
        ? HEAD_SEATS.devour
        : isSeveredPhase(phase)
          ? HEAD_SEATS.severed
          : HEAD_SEATS.destroyer;
const makeIdle = (id: string, tick: number): IdleState => {
  const h = hash(id),
    a = ((h & 65535) / 65535) * Math.PI * 2,
    b = (((h >>> 16) & 65535) / 65535) * Math.PI * 2,
    c = (((h >>> 8) & 65535) / 65535) * Math.PI * 2;
  return {
    pitch: HEAD_CFG.idlePitch,
    yaw: 0,
    targetPitch: HEAD_CFG.idlePitch,
    targetYaw: 0,
    nextLook: tick,
    a,
    b,
    c,
  };
};
const makeHeadState = (head: Entity, target: Vector3, tick: number): HeadState => {
  let rotation: Vector2 = { x: 0, y: 0 };
  try {
    rotation = head.getRotation();
  } catch (error) {
    reportCaughtError("storm_head/headController", "rotation=head.getRotation() at source line 15", error);
  }
  return {
    entity: head,
    position: { ...target },
    rotation,
    idle: makeIdle(head.id, tick),
    mode: "idle",
    lastSeen: tick,
  };
};

const bindHeads= (heads: Entity[], storms: Entity[]): void => {
  const grouped: Record<StormGroup, Entity[]> = { main: [], s_l: [], s_r: [], commanded: [] },
    byId = new Map<string, Entity>();
  for (const storm of storms) {
    const group = stormGroup(storm);
    if (!group) continue;
    grouped[group].push(storm);
    byId.set(storm.id, storm);
  }
  const live = new Set(heads.map((head) => head.id));
  for (const id of playerLookTargets.keys()) if (!live.has(id)) playerLookTargets.delete(id);
  for (const id of [...headBindings.keys()])
    if (!live.has(id)) {
      headBindings.delete(id);
      headStates.delete(id);
      headModeOverrides.delete(id);
      explicitHeadTargets.delete(id);
      headAimTargets.delete(id);
      attackTargets.delete(id);
    }
  // Once acquired, a live head belongs to the same carrier until either entity disappears.
  // Rebinding based on distance made delayed head ticks jump between nearby Storm bodies.
  for (const head of heads)
    try {
      if (!valid(head)) continue;
      if (isCommandedHead(head) || typeof head.getDynamicProperty(STORM_HEAD_OWNER) === "string") {
        const owner = isCommandedHead(head) ? commandedHeadOwner(head) : stormHeadOwner(head);
        if (owner) headBindings.set(head.id, owner.id);
        else headBindings.delete(head.id);
        continue;
      }
      const group = headGroup(head),
        compatible = grouped[group].filter(
          (storm) => valid(storm) && storm.dimension.id === head.dimension.id,
        ),
        linked = compatible.flatMap((storm) =>
          COMMANDED_SLOTS.flatMap((slot, index) =>
            storm.getDynamicProperty("decayed:storm_head_" + slot) === head.id ? [{ storm, index }] : [],
          ),
        ),
        existing = headBindings.get(head.id),
        bound = compatible.find((storm) => storm.id === existing),
        best =
          linked.length === 1
            ? linked[0].storm
            : (bound ?? (compatible.length === 1 ? compatible[0] : undefined)),
        index =
          linked.length === 1
            ? linked[0].index
            : ([0, 1, 2].find((i) => head.hasTag("bm" + (i + 1))) ?? headStates.get(head.id)?.seatIndex ?? 0),
        slot = COMMANDED_SLOTS[index];
      if (
        !best ||
        !slot ||
        distSq(best.location, head.location) > HEAD_CFG.acquireDistance ** 2 ||
        (best.getComponent("minecraft:skin_id")?.value === 3 &&
          index > 0 &&
          stormHeadProgressionRemaining(best) > 0)
      ) {
        headBindings.delete(head.id);
        continue;
      }
      const occupant = best.getDynamicProperty("decayed:storm_head_" + slot);
      if (typeof occupant === "string" && occupant !== head.id) {
        headBindings.delete(head.id);
        continue;
      }
      head.setDynamicProperty(STORM_HEAD_OWNER, best.id);
      head.setDynamicProperty(STORM_HEAD_SLOT, slot);
      best.setDynamicProperty("decayed:storm_head_" + slot, head.id);
      headBindings.set(head.id, best.id);
    } catch (error) {
      reportCaughtError("storm_head/headController", "bind head to carrier", error, {
        cooldownTicks: 40,
        details: { headId: head.id },
      });
    }
};

const carrierFor = (
  storm: Entity,
  anchor: Entity,
  side: boolean,
  tick: number,
): { rotation: Vector2; delta: Vector3; raw: Vector2 } => {
  let raw: Vector2 = { x: 0, y: 0 };
  try {
    raw = storm.getRotation();
  } catch (error) {
    reportCaughtError("storm_head/headController", "raw=storm.getRotation() at source line 26", error);
  }
  let state = carrierStates.get(storm.id);
  const location = anchor.location;
  if (!state) {
    state = { rotation: { ...raw }, lastAnchor: { ...location }, lastSeen: tick };
    carrierStates.set(storm.id, state);
    return { rotation: state.rotation, delta: { x: 0, y: 0, z: 0 }, raw };
  }
  const delta = state.lastAnchor
      ? {
          x: location.x - state.lastAnchor.x,
          y: location.y - state.lastAnchor.y,
          z: location.z - state.lastAnchor.z,
        }
      : { x: 0, y: 0, z: 0 },
    alpha = halfLifeAlpha(side ? HEAD_CFG.carrierHalfLifeSide : HEAD_CFG.carrierHalfLifeMain);
  state.rotation.y = lerpAngle(state.rotation.y, raw.y, alpha);
  state.rotation.x = lerp(state.rotation.x, raw.x, alpha);
  state.lastAnchor = { ...location };
  state.lastSeen = tick;
  return { rotation: state.rotation, delta, raw };
};

const chooseIdleTarget = (state: HeadState, severed: boolean, tick: number): void => {
  const idle = state.idle,
    yawRange = severed ? HEAD_CFG.severedYawLimit : HEAD_CFG.idleYawRange;
  idle.targetYaw = (Math.random() * 2 - 1) * yawRange;
  idle.targetPitch = severed ? 28 + Math.random() * 38 : 20 + Math.random() * 48;
  idle.nextLook =
    tick +
    randomInt(
      severed ? HEAD_CFG.severedIdleRethinkMin : HEAD_CFG.idleRethinkMin,
      severed ? HEAD_CFG.severedIdleRethinkMax : HEAD_CFG.idleRethinkMax,
    );
};
const idleTarget = (state: HeadState, anchorYaw: number, severed: boolean, tick: number): Vector2 => {
  const idle = state.idle;
  if (tick >= idle.nextLook) chooseIdleTarget(state, severed, tick);
  const alpha = halfLifeAlpha(30);
  idle.yaw = lerp(idle.yaw, idle.targetYaw, alpha);
  idle.pitch = lerp(idle.pitch, idle.targetPitch, alpha);
  const q = tick * (severed ? 0.007 : 0.009),
    yaw = idle.yaw + Math.sin(q + idle.a) * HEAD_CFG.idleMicroYaw + Math.sin(q * 1.61 + idle.c) * 0.4,
    pitch = idle.pitch + Math.sin(q * 1.73 + idle.b) * HEAD_CFG.idleMicroPitch,
    yawLimit = severed ? HEAD_CFG.severedYawLimit : HEAD_CFG.yawLimit;
  return {
    x: clamp(
      pitch,
      severed ? HEAD_CFG.severedPitchMin : HEAD_CFG.pitchMin,
      severed ? HEAD_CFG.severedPitchMax : HEAD_CFG.pitchMax,
    ),
    y: wrap180(anchorYaw + clamp(yaw, -yawLimit, yawLimit)),
  };
};

const targetDescriptor = (entity: Entity): { entity: Entity; point: Vector3; fast: boolean } => {
  let fast = entity instanceof Player;
  try {
    fast =
      entity instanceof Player || !!entity.getComponent("minecraft:type_family")?.hasTypeFamily("rocket");
  } catch (error) {
    reportCaughtError(
      "storm_head/headController",
      'fast=!!entity.getComponent("minecraft:type_family")?.hasTypeFamily("rocket") at source line 34',
      error,
    );
  }
  return { entity, point: targetPoint(entity), fast };
};
const targetAllowedForHead=(head:Entity,target:Entity,anchorYaw:number,severed:boolean,reserved:Set<string>,frame:AttachmentFrame,visual=false):boolean=>{
  if(!valid(target)||target.dimension.id!==head.dimension.id||reserved.has(target.id)||target.typeId==="decayed:cluster"||!canBeamTarget(head,target,visual)||beamLocks.has(target.id)&&beamLocks.get(target.id)?.source.id!==head.id)return false;
  try{if(target.getEffect("minecraft:invisibility"))return false}catch(error){reportCaughtError("storm_head/headController","if(target.getEffect(\"minecraft:invisibility\"))return false at source line 37",error);}
  const rotation=beamAimRotation(head,head.location,targetPoint(target)),limit=visual?severed?HEAD_CFG.severedPlayerLookYaw:HEAD_CFG.playerLookYaw:severed?HEAD_CFG.severedYawLimit:HEAD_CFG.yawLimit;
  if(isCommandedHead(head)){const limited=clampCommandedLook(rotation.x,rotation.y,commandedHeadOwner(head)?.getRotation().y??anchorYaw);return Math.abs(wrap180(limited.y-rotation.y))<.001}
  const direction=orientationBasis(rotation).forward;
  return Math.abs(Math.atan2(dot(direction,frame.basis.left),dot(direction,frame.basis.forward))*180/Math.PI)<=limit;
};
const nearestPlayer = (
  head: Entity,
  anchorYaw: number,
  severed: boolean,
  reserved: Set<string>,
  frame: AttachmentFrame,
  visual = false,
): Entity | undefined => {
  let best: Entity | undefined,
    distance = (severed ? 256 : BEAM_CFG.stormMaxDistance) ** 2;
  for (const player of (cache.players ?? []).slice(0, 32)) {
    if (!valid(player) || player.dimension.id !== head.dimension.id) continue;
    const d = distSq(head.location, player.location);
    if (d >= distance || !targetAllowedForHead(head, player, anchorYaw, severed, reserved, frame, visual))
      continue;
    best = player;
    distance = d;
  }
  return best;
};
const playerLook = (
  head: Entity,
  anchorYaw: number,
  severed: boolean,
  reserved: Set<string>,
  scan: boolean,
  frame: AttachmentFrame,
) => {
  const current = playerLookTargets.get(head.id);
  if (
    valid(current) &&
    targetAllowedForHead(head, current, anchorYaw, severed, reserved, frame, true) &&
    distSq(head.location, current.location) <= BEAM_CFG.stormMaxDistance ** 2
  )
    return current;
  playerLookTargets.delete(head.id);
  if (!scan) return;
  const target = nearestPlayer(head, anchorYaw, severed, reserved, frame, true);
  if (target) playerLookTargets.set(head.id, target);
  return target;
};
const refreshAttackCandidate = (
  head: Entity,
  anchorYaw: number,
  severed: boolean,
  reserved: Set<string>,
  frame: AttachmentFrame,
): Entity | undefined => {
  if (!isBeamSource(head)) {
    headAimTargets.delete(head.id);
    return undefined;
  }
  const existing = headAimTargets.get(head.id);
  if (targetQueryHeads.has(head.id) && !(existing instanceof Player)) {
    const player = nearestPlayer(head, anchorYaw, severed, reserved, frame);
    if (player) {
      headAimTargets.set(head.id, player);
      reserved.add(player.id);
      targetQueryHeads.delete(head.id);
      return player;
    }
  }
  if (
    valid(existing) &&
    targetAllowedForHead(head, existing, anchorYaw, severed, reserved, frame) &&
    distSq(head.location, existing.location) <= BEAM_CFG.stormMaxDistance ** 2
  ) {
    reserved.add(existing.id);
    return existing;
  }
  headAimTargets.delete(head.id);
  if (!targetQueryHeads.delete(head.id)) return undefined;
  let entities: Entity[] = [];
  try {
    entities =
      (countRuntimeOperation("entityQueries"),
      head.dimension.getEntities({
        location: head.location,
        maxDistance: severed ? 256 : BEAM_CFG.stormMaxDistance,
        closest: 12,
      }));
  } catch (error) {
    reportCaughtError(
      "storm_head/headController",
      "entities=head.dimension.getEntities({location:head.location,maxDistance:severed?256:BEAM_CFG.stormMaxDistance,closest:12}) at source line 47",
      error,
    );
    return undefined;
  }
  let best: Entity | undefined,
    bestD = Infinity;
  headCandidatePools.set(head.id, { entities, tick: system.currentTick });
  for (const target of entities) {
    if (!targetAllowedForHead(head, target, anchorYaw, severed, reserved, frame)) continue;
    const d = distSq(head.location, target.location);
    if (d < bestD) {
      best = target;
      bestD = d;
    }
  }
  if (best) {
    headAimTargets.set(head.id, best);
    reserved.add(best.id);
  }
  return best;
};

const distractionTarget = (head: Entity, storm: Entity): { point: Vector3; fast: boolean } | undefined => {
  if (!isStormHuntEligible(storm)) return undefined;
  const focus = getStormDistractionFocus(storm);
  if (!focus || focus.kind !== "firework") return undefined;
  const h = hash(head.id),
    a = (h % 6283) / 1000,
    spread = HEAD_CFG.fireworkSpread;
  return {
    point: {
      x: focus.anchor.x + Math.cos(a) * spread,
      y: focus.anchor.y + 3 + ((h >>> 8) % 5),
      z: focus.anchor.z + Math.sin(a) * spread,
    },
    fast: true,
  };
};
const clusterAimTargets = new Map<string, Entity>();
const refreshClusterAimTargets = (heads: Entity[]): void => {
  const live = new Set(heads.map((head) => head.id));
  for (const [id, target] of clusterAimTargets) {
    const lock = beamLocks.get(target.id);
    if (!live.has(id) || !valid(target) || lock?.source.id !== id) clusterAimTargets.delete(id);
  }
  for (const lock of beamLocks.values())
    if (
      lock.entity.typeId === "decayed:cluster" &&
      valid(lock.entity) &&
      live.has(lock.source.id) &&
      !clusterAimTargets.has(lock.source.id)
    )
      clusterAimTargets.set(lock.source.id, lock.entity);
};
const syncHeadAim = (head: Entity, rotation: Vector2): void => {
  if (!isSkin10Dragon(head)) return;
  for (const [key, value] of [
    ["decayed:head_aim_pitch", rotation.x],
    ["decayed:head_aim_yaw", rotation.y],
  ] as const)
    if (Math.abs(Number(head.getProperty(key) ?? 0) - value) > 0.05)
      (countRuntimeOperation("propertyWrites"), head.setProperty(key, value));
};
const attackTarget = (head: Entity): { entity?: Entity; point?: Vector3; fast: boolean } | undefined => {
  const locked = attackTargets.get(head.id);
  if (valid(locked) && locked.typeId !== "decayed:cluster") return targetDescriptor(locked);
  const cluster = clusterAimTargets.get(head.id);
  if (valid(cluster)) return targetDescriptor(cluster);
  const candidate = headAimTargets.get(head.id);
  return valid(candidate) && candidate.typeId !== "decayed:cluster" ? targetDescriptor(candidate) : undefined;
};
const desiredMode = (
  head: Entity,
  storm: Entity,
  anchorYaw: number,
  severed: boolean,
  reserved: Set<string>,
  scan: boolean,
  frame: AttachmentFrame,
): {
  mode: Exclude<HeadMode, "auto">;
  target?: { entity?: Entity; point?: Vector3; fast: boolean; visualOnly?: boolean };
} => {
  if (!isHeadActive(head)) return { mode: "idle" };
  const override = headModeOverrides.get(head.id) ?? "auto",
    explicit = explicitHeadTargets.get(head.id),
    attack = attackTarget(head),
    bomb = formidibombTarget(head),
    point = getHeadStructureTarget(head);
  const tracking = bomb
    ? { entity: bomb, point: targetPoint(bomb), fast: true }
    : (distractionTarget(head, storm) ?? (point ? { point, fast: false } : undefined));
  if (override === "idle") return { mode: "idle" };
  if (override === "tracking")
    return { mode: "tracking", target: valid(explicit) ? targetDescriptor(explicit) : (tracking ?? attack) };
  if (override === "attack")
    return { mode: "attack", target: valid(explicit) ? targetDescriptor(explicit) : (attack ?? tracking) };
  if (valid(explicit)) return { mode: "tracking", target: targetDescriptor(explicit) };
  if (attack?.entity?.typeId === "decayed:cluster" && !bomb && !distractionTarget(head, storm))
    return { mode: "attack", target: attack };
  if (tracking) return { mode: "tracking", target: tracking };
  if (attack) return { mode: "attack", target: attack };
  const player = playerLook(head, anchorYaw, severed, reserved, scan, frame);
  return player
    ? { mode: "tracking", target: { ...targetDescriptor(player), fast: true, visualOnly: true } }
    : { mode: "idle" };
};

const normalHeadLook = (rotation: Vector2, frame: AttachmentFrame, severed: boolean, player: boolean) =>
  clampHeadLook(
    rotation,
    frame,
    player
      ? severed
        ? HEAD_CFG.severedPlayerLookYaw
        : HEAD_CFG.playerLookYaw
      : severed
        ? HEAD_CFG.severedYawLimit
        : HEAD_CFG.yawLimit,
    player
      ? severed
        ? HEAD_CFG.severedPlayerLookPitchMin
        : HEAD_CFG.playerLookPitchMin
      : severed
        ? HEAD_CFG.severedPitchMin
        : HEAD_CFG.pitchMin,
    player ? HEAD_CFG.playerLookPitchMax : severed ? HEAD_CFG.severedPitchMax : HEAD_CFG.pitchMax,
  );
const aimTarget = (
  head: Entity,
  headPos: Vector3,
  point: Vector3,
  anchorYaw: number,
  severed: boolean,
  frame: AttachmentFrame,
  player: boolean,
): Vector2 => {
  const raw = beamAimRotation(head, headPos, point);
  return isCommandedHead(head)
    ? clampCommandedLook(raw.x, raw.y, commandedHeadOwner(head)?.getRotation().y ?? anchorYaw)
    : normalHeadLook(raw, frame, severed, player);
};
const updateRotation = (
  state: HeadState,
  mode: Exclude<HeadMode, "auto">,
  target: Vector2,
  fast = false,
): Vector2 => {
  const halfLife =
      mode === "idle"
        ? HEAD_CFG.idleLookHalfLife
        : fast
          ? HEAD_CFG.fastAttackLookHalfLife
          : mode === "attack"
            ? HEAD_CFG.attackLookHalfLife
            : HEAD_CFG.trackingLookHalfLife,
    alpha = halfLifeAlpha(halfLife);
  const yawLimit = fast ? HEAD_CFG.fastMaxYawStep : HEAD_CFG.maxYawStep,
    pitchLimit = fast ? HEAD_CFG.fastMaxPitchStep : HEAD_CFG.maxPitchStep;
  const velocity = state.angularVelocity ?? { x: 0, y: 0 };
  velocity.y = easedAngularStep(
    wrap180(target.y - state.rotation.y),
    velocity.y,
    alpha,
    yawLimit,
    HEAD_CFG.angularAcceleration,
  );
  velocity.x = easedAngularStep(
    target.x - state.rotation.x,
    velocity.x,
    alpha,
    pitchLimit,
    HEAD_CFG.angularAcceleration,
  );
  state.angularVelocity = velocity;
  state.rotation.y = wrap180(state.rotation.y + velocity.y);
  state.rotation.x += velocity.x;
  state.mode = mode;
  return state.rotation;
};
const carryPosition = (state: HeadState, delta: Vector3): void => {
  state.position.x += delta.x;
  state.position.y += delta.y;
  state.position.z += delta.z;
};
const updatePosition = (state: HeadState, target: Vector3, side: boolean): Vector3 => {
  const d2 = distSq(state.position, target);
  if (d2 >= HEAD_CFG.positionSnapDistance ** 2) {
    state.position = { ...target };
    return state.position;
  }
  const alpha = halfLifeAlpha(side ? HEAD_CFG.positionHalfLifeSide : HEAD_CFG.positionHalfLifeMain);
  state.position.x = lerp(state.position.x, target.x, alpha);
  state.position.y = lerp(state.position.y, target.y, alpha);
  state.position.z = lerp(state.position.z, target.z, alpha);
  return state.position;
};
const seatForMode = (
  seat: readonly [number, number, number],
  mode: Exclude<HeadMode, "auto">,
): readonly [number, number, number] => {
  const offset = HEAD_MODE_OFFSET[mode];
  return [seat[0] + offset[0], seat[1] + offset[1], seat[2] + offset[2]] as const;
};
const swayedSeat = (
  head: Entity,
  seat: readonly [number, number, number],
  mode: Exclude<HeadMode, "auto">,
  structureLocked: boolean,
  tick: number,
): readonly [number, number, number] => {
  const h = hash(head.id),
    phase = tick * HEAD_CFG.swaySpeed + (h % 6283) / 1000,
    scale = structureLocked ? HEAD_CFG.structureSwayScale : mode === "idle" ? 1 : HEAD_CFG.trackingSwayScale;
  return [
    seat[0] + Math.sin(phase) * HEAD_CFG.positionSwayX * scale,
    seat[1] + Math.sin(phase * 1.37 + 1.1) * HEAD_CFG.positionSwayY * scale,
    seat[2] + Math.sin(phase * 0.83 + 2.2) * HEAD_CFG.positionSwayZ * scale,
  ] as const;
};
const swayedAim = (head: Entity, rotation: Vector2, structureLocked: boolean, tick: number): Vector2 => {
  const h = hash(head.id),
    phase = tick * HEAD_CFG.swaySpeed + (h % 6283) / 1000,
    yaw = structureLocked ? HEAD_CFG.structureAimSwayYaw : HEAD_CFG.trackingAimSwayYaw,
    pitch = structureLocked ? HEAD_CFG.structureAimSwayPitch : HEAD_CFG.trackingAimSwayPitch;
  return {
    x: rotation.x + Math.sin(phase * 1.21 + 1.7) * pitch,
    y: wrap180(rotation.y + Math.sin(phase * 0.91 + 0.4) * yaw),
  };
};

type AssignedSeat = { head: Entity; seatIndex: number };
const taggedSeat = (head: Entity): number | undefined =>
  isCommandedHead(head)
    ? COMMANDED_SLOTS.indexOf(commandedHeadSlot(head)!)
    : typeof (countRuntimeOperation("dynamicReads"), head.getDynamicProperty(STORM_HEAD_SLOT)) === "string"
      ? COMMANDED_SLOTS.indexOf(
          (countRuntimeOperation("dynamicReads"), head.getDynamicProperty(STORM_HEAD_SLOT)) as
            | "center"
            | "left"
            | "right",
        )
      : hasTag(head, "bm1")
        ? 0
        : hasTag(head, "bm2")
          ? 1
          : hasTag(head, "bm3")
            ? 2
            : undefined;
const stableSeats = (
  storm: Entity,
  frame: AttachmentFrame,
  ids: string[],
  headsById: Map<string, Entity>,
  seats: SeatSet,
): AssignedSeat[] => {
  const limit = Math.min(HEAD_CFG.maxHeads, seats.length),
    free = new Set<number>();
  for (let i = 0; i < limit; i++) free.add(i);
  const assigned: AssignedSeat[] = [],
    pending: Entity[] = [],
    heads: Entity[] = [];
  for (const id of ids.slice().sort()) {
    const head = headsById.get(id);
    if (valid(head) && head.dimension.id === storm.dimension.id) heads.push(head);
  }
  // bm1/bm2/bm3 are the entity definition's authoritative head identities.
  for (const head of heads) {
    const index = taggedSeat(head);
    if (index !== undefined && free.delete(index)) assigned.push({ head, seatIndex: index });
    else pending.push(head);
  }
  for (let i = pending.length - 1; i >= 0; i--) {
    const head = pending[i];
    const state = headStates.get(head.id),
      index = state?.stormId === storm.id ? state.seatIndex : undefined;
    if (index !== undefined && Number.isInteger(index) && free.delete(index)) {
      assigned.push({ head, seatIndex: index });
      pending.splice(i, 1);
    }
  }
  // Existing assignments win. New/rebound heads claim the nearest unoccupied physical seat.
  while (pending.length && free.size) {
    let bestHead = 0,
      bestSeat = -1,
      bestDistance = Infinity;
    for (let h = 0; h < pending.length; h++)
      for (const seatIndex of free) {
        const point = attachmentPoint(frame, seats[seatIndex]),
          distance = distSq(pending[h].location, point);
        if (
          distance < bestDistance ||
          (distance === bestDistance &&
            (pending[h].id < pending[bestHead].id ||
              (pending[h].id === pending[bestHead].id && seatIndex < bestSeat)))
        ) {
          bestHead = h;
          bestSeat = seatIndex;
          bestDistance = distance;
        }
      }
    const [head] = pending.splice(bestHead, 1);
    free.delete(bestSeat);
    assigned.push({ head, seatIndex: bestSeat });
  }
  return assigned.sort((a, b) => a.seatIndex - b.seatIndex);
};

export const setHeadMode = (head: Entity, mode: HeadMode): void => {
  if (valid(head)) headModeOverrides.set(head.id, mode);
};
export const setHeadTarget = (head: Entity, target?: Entity): void => {
  if (!valid(head)) return;
  if (valid(target)) explicitHeadTargets.set(head.id, target);
  else explicitHeadTargets.delete(head.id);
};
export const clearHeadOverrides = (): void => {
  headModeOverrides.clear();
  explicitHeadTargets.clear();
  headAimTargets.clear();
};

export const tickHeadController = (): number => {
  const storms = currentStormBodies(),
    heads = currentHeads(),
    tick = system.currentTick;
  pruneStormOrientations(tick);
  targetQueryHeads.clear();
  if (tick % 4 === 0)
    for (let i = 0; i < Math.min(2, heads.length); i++)
      targetQueryHeads.add(heads[targetCursor++ % heads.length].id);
  if (!storms.length) {
    formidibombLocks.clear();
    return 0;
  }
  bindHeads(heads, storms);
  refreshFormidibombLocks(heads, tick);
  refreshClusterAimTargets(heads);
  const headsById = new Map(heads.map((head) => [head.id, head])),
    byStorm = new Map<string, string[]>(),
    reserved = new Set<string>();
  for (const [headId, stormId] of headBindings) {
    if (!headsById.has(headId)) continue;
    const list = byStorm.get(stormId) ?? [];
    list.push(headId);
    byStorm.set(stormId, list);
  }
  for (const storm of storms)
    try {
      if (!valid(storm)) continue;
      if (
        storm.getProperty("decayed:death") ||
        (storm.getComponent("minecraft:health")?.currentValue ?? 1) <= 0
      ) {
        removeStormBodyHeads(storm);
        continue;
      }
      const phase = phaseOf(storm),
        severed = isSeveredPhase(phase),
        anchor = anchorFor(storm, phase);
      if (!valid(anchor) || anchor.dimension.id !== storm.dimension.id) continue;
      const forward = proceduralAttachmentGrowth(storm).forward;
      const side = stormGroup(storm) !== "main",
        carrier = carrierFor(storm, anchor, side, tick),
        frame = updateStormOrientation(storm, anchor.location, carrier.raw, carrier.rotation, tick),
        ids = byStorm.get(storm.id) ?? [],
        seats =
          phase === "commanded"
            ? commandedHeadSeats(commandedStage(storm))
            : seatsFor(phase).map((seat) => [seat[0], seat[1], seat[2] + forward] as const),
        assignments = stableSeats(storm, frame, ids, headsById, seats);
      for (const { head, seatIndex } of assignments)
        try {
          if (!valid(head)) continue;
          if (
            (head.getComponent("minecraft:health")?.currentValue ?? 1) <= 0 ||
            head.getProperty("decayed:death")
          ) {
            cleanupDeadHead(head);
            continue;
          }
          if (syncStormHeadBirth(head, storm, seatIndex)) {
            const rotation = frame.active ? carrier.raw : carrier.rotation;
            head.teleport(attachmentPoint(frame, seats[seatIndex]), {
              dimension: storm.dimension,
              rotation,
              checkForBlocks: false,
              keepVelocity: false,
            });
            syncHeadAim(head, rotation);
            syncOrientationProperty(
              head,
              HEAD_ROLL_PROPERTY,
              encodeHeadRoll(frame.active ? inheritedHeadRoll(frame.basis, rotation) : 0),
              0,
            );
            continue;
          }
          const previous = headStates.get(head.id);
          if (previous) previous.visualOnlyTarget = undefined;
          const scan = targetQueryHeads.has(head.id),
            bomb = formidibombTarget(head);
          if (bomb) pauseHeadStructureSession(head);
          const locked = attackTargets.get(head.id);
          if (valid(locked) && locked.typeId !== "decayed:cluster") reserved.add(locked.id);
          else if (!bomb && !clusterAimTargets.has(head.id) && !isHeadStructureAttackActive(head))
            refreshAttackCandidate(head, carrier.rotation.y, severed, reserved, frame);
          const resolved = desiredMode(head, storm, carrier.rotation.y, severed, reserved, scan, frame),
            modeSeat = seatForMode(seats[seatIndex], resolved.mode),
            baseSeat = attachmentPoint(frame, modeSeat);
          let state = headStates.get(head.id);
          if (!state || (state.stormId && state.stormId !== storm.id)) {
            state = makeHeadState(head, baseSeat, tick);
            headStates.set(head.id, state);
          }
          const structureLocked = isHeadStructureAttackActive(head) && !!getHeadStructureTarget(head),
            offset = swayedSeat(head, modeSeat, resolved.mode, structureLocked, tick),
            seat = attachmentPoint(frame, offset);
          state.entity = head;
          state.stormId = storm.id;
          state.seatIndex = seatIndex;
          state.lastSeen = tick;
          state.visualOnlyTarget = resolved.target?.visualOnly ? resolved.target.entity?.id : undefined;
          if (state.mountFrame && frame.active && state.mountFrame.active)
            carryAttachment(state.position, state.mountFrame, frame);
          else carryPosition(state, carrier.delta);
          state.mountFrame = frame;
          state.attachmentOffset = offset;
          state.attachmentTarget = seat;
          if (isCommandedHead(head)) state.position = { ...seat };
          const position = isCommandedHead(head) ? state.position : updatePosition(state, seat, side),
            aimYaw = frame.active ? carrier.raw.y : carrier.rotation.y,
            captured =
              resolved.target?.entity &&
              beamLocks.get(resolved.target.entity.id)?.source.id === head.id &&
              distSq(resolved.target.entity.location, position) < 4,
            desired = captured
              ? { ...state.rotation }
              : resolved.target?.point
                ? swayedAim(
                    head,
                    aimTarget(
                      head,
                      position,
                      resolved.target.point,
                      aimYaw,
                      severed,
                      frame,
                      resolved.target.entity instanceof Player,
                    ),
                    structureLocked,
                    tick,
                  )
                : idleTarget(state, aimYaw, severed, tick),
            rotation = updateRotation(state, resolved.mode, desired, resolved.target?.fast ?? false);
          if (isCommandedHead(head)) {
            const limited = clampCommandedLook(rotation.x, rotation.y, storm.getRotation().y);
            if (state.angularVelocity) {
              if (limited.x !== rotation.x) state.angularVelocity.x = 0;
              if (limited.y !== rotation.y) state.angularVelocity.y = 0;
            }
            rotation.x = limited.x;
            rotation.y = limited.y;
          }
          if (!isCommandedHead(head)) {
            const limited = normalHeadLook(
              rotation,
              frame,
              severed,
              resolved.target?.entity instanceof Player,
            );
            if (state.angularVelocity) {
              if (Math.abs(wrap180(limited.y - rotation.y)) > 0.001) state.angularVelocity.y = 0;
              if (Math.abs(limited.x - rotation.x) > 0.001) state.angularVelocity.x = 0;
            }
            rotation.x = limited.x;
            rotation.y = limited.y;
          }
          const sideRoll = seatIndex === 0 ? 0 : (seatIndex === 1 ? -25 : 25) * (severed ? 2 : 1) * 0.75;
          state.roll = decodeHeadRoll(
            encodeHeadRoll(wrap180((frame.active ? inheritedHeadRoll(frame.basis, rotation) : 0) + sideRoll)),
          );
          head.teleport(position, {
            dimension: storm.dimension,
            checkForBlocks: false,
            keepVelocity: false,
            rotation,
          });
          syncHeadAim(head, rotation);
          syncOrientationProperty(
            head,
            isSkin10Dragon(head) ? HEAD_ROLL_PROPERTY : "decayed:head_tilt_roll",
            isSkin10Dragon(head) ? encodeHeadRoll(state.roll) : state.roll,
            0,
          );
          pullFormidibomb(head);
        } catch (error) {
          reportCaughtError("storm_head/headController", "update mounted head transform", error, {
            cooldownTicks: 40,
            details: { headId: head.id, seatIndex },
          });
        }
    } catch (error) {
      reportCaughtError("storm_head/headController", "update storm head carrier", error, {
        cooldownTicks: 40,
        details: { stormId: storm.id },
      });
    }
  return heads.length;
};
onStormReloadCleanup((ids) => {
  for (const id of ids) {
    formidibombLocks.delete(id);
    targetQueryHeads.delete(id);
    clusterAimTargets.delete(id);
    playerLookTargets.delete(id);
  }
});
