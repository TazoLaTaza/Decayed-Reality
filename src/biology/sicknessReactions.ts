import {InputPermissionCategory,system,world} from "@minecraft/server";
import type {Player} from "@minecraft/server";
import {Config} from "../customComponents/config.js";
import {configBookOpen,standaloneTentacleVictims} from "../core/HudPriority.js";
import {stormTentacleVictims} from "../systems/stormTentacleReservations.js";
import {scheduleInterval} from "../core/Scheduler.js";
import {reportCaughtError} from "../core/diagnostics.js";
import {cancelScreenHeadache,screenHeadacheSeverity,startScreenHeadache,tickSicknessScreens,removeSicknessScreen} from "./sicknessScreen.js";
const permissionKey = "decayed:sickness_input_restore",
  categories = [
    InputPermissionCategory.Camera,
    InputPermissionCategory.Movement,
    InputPermissionCategory.LateralMovement,
    InputPermissionCategory.Sneak,
    InputPermissionCategory.Jump,
    InputPermissionCategory.Mount,
    InputPermissionCategory.Dismount,
    InputPermissionCategory.MoveForward,
    InputPermissionCategory.MoveBackward,
    InputPermissionCategory.MoveLeft,
    InputPermissionCategory.MoveRight,
  ];
type Reaction = {
  player: Player;
  until: number;
  dimension: string;
  started: number;
  kind: number;
  restoring?: boolean;
  slownessUntil?: number;
  previousSlownessUntil?: number;
};
const active = new Map<string, Reaction>(),
  property = "decayed:sickness_reaction";
const durations = [2.1667, 2.7917, 5.75];
export const resetSicknessReaction = (player: Player, preserveForced = false): void => {
  const current = active.get(player.id);
  if (preserveForced && current?.kind === 0 && system.currentTick < current.until) return;
  cancelScreenHeadache(player);
  if (!player.isValid) {
    active.delete(player.id);
    return;
  }
  let state = active.get(player.id);
  if (!state) {
    state = {
      player,
      until: system.currentTick,
      dimension: player.dimension.id,
      started: system.currentTick,
      kind: 0,
    };
    active.set(player.id, state);
  }
  state.restoring = true;
  state.until = system.currentTick;
  if (player.isValid) {
    if (state.slownessUntil) {
      const remaining = state.slownessUntil - system.currentTick,
        effect = player.getEffect("slowness");
      if (remaining > 0 && effect?.amplifier === 0 && effect.duration <= remaining + 1) {
        const previous = (state.previousSlownessUntil ?? 0) - system.currentTick;
        if (previous > 0) player.addEffect("slowness", previous, { amplifier: 0, showParticles: false });
        else player.removeEffect("slowness");
      }
    }
    const raw = player.getDynamicProperty(permissionKey);
    if (typeof raw === "string") {
      const baseline: unknown = JSON.parse(raw);
      if (
        Array.isArray(baseline) &&
        baseline.length === categories.length &&
        baseline.every((value) => typeof value === "boolean")
      ) {
        for (let i = 1; i < categories.length; i++)
          if (!baseline[i] || !player.inputPermissions.isPermissionCategoryEnabled(categories[i]))
            player.inputPermissions.setPermissionCategory(categories[i], baseline[i]);
        if (!player.inputPermissions.isPermissionCategoryEnabled(InputPermissionCategory.Camera))
          player.inputPermissions.setPermissionCategory(InputPermissionCategory.Camera, baseline[0]);
        player.setDynamicProperty(permissionKey);
      }
    }
    const current = player.getProperty(property);
    if (current !== undefined && current !== 0) player.setProperty(property, 0);
  }
  active.delete(player.id);
};
export const tickSicknessReaction = (player: Player): boolean => {
  const state = active.get(player.id);
  if (!state) return false;
  if (
    !player.isValid ||
    system.currentTick >= state.until ||
    player.dimension.id !== state.dimension ||
    (player.getComponent("minecraft:health")?.currentValue ?? 0) <= 0 ||
    (state.kind !== 0 && player.getProperty(property) !== state.kind)
  ) {
    resetSicknessReaction(player);
    return false;
  }
  return true;
};
export const playSicknessReaction = (
  player: Player,
  kind: 1 | 2 | 3,
  force = false,
  stage = kind === 3 ? 5 : kind === 2 ? 3 : 1,
  cameraShake = true,
): boolean => {
  const severity = kind === 3 ? 2 : kind === 2 ? 1 : 0,
    current = screenHeadacheSeverity(player);
  if (
    !player.isValid ||
    (severity > 0 && current >= severity) ||
    (!force && tickSicknessReaction(player) && !(severity === 2 && current === 1))
  )
    return false;
  try {
    if (force || (severity === 2 && current === 1)) resetSicknessReaction(player);
    const duration = durations[kind - 1];
    if (player.getDynamicProperty(permissionKey) !== undefined) resetSicknessReaction(player);
    const baseline = categories.map((category) =>
      player.inputPermissions.isPermissionCategoryEnabled(category),
    );
    player.setDynamicProperty(permissionKey, JSON.stringify(baseline));
    player.inputPermissions.setPermissionCategory(InputPermissionCategory.Camera, false);
    if (player.getProperty(property) !== undefined) player.setProperty(property, kind);
    const ticks = Math.ceil(duration * 20),
      state: Reaction = {
        player,
        kind: force ? 0 : kind,
        started: system.currentTick,
        dimension: player.dimension.id,
        until: system.currentTick + ticks,
      };
    active.set(player.id, state);
    if (severity) {
      const effect = player.getEffect("slowness");
      if (!effect || (effect.amplifier === 0 && effect.duration < ticks)) {
        player.addEffect("slowness", ticks, { amplifier: 0, showParticles: false });
        state.slownessUntil = state.until;
        if (effect) state.previousSlownessUntil = system.currentTick + effect.duration;
      }
    }
    if (severity) startScreenHeadache(player, severity as 1 | 2);
    else if (
      cameraShake &&
      Config.get("sickness.camera_shake", true) === true &&
      !configBookOpen.has(player.id) &&
      !standaloneTentacleVictims.has(player.id) &&
      !stormTentacleVictims.has(player.id) &&
      !player.hasTag("decayed:tractor_locked")
    )
      player.runCommand(
        "camerashake add @s " +
          Math.min(4, 3 * (0.025 + Math.max(1, Math.min(5, stage)) * 0.01)).toFixed(3) +
          " 0.8 positional",
      );
    return true;
  } catch (error) {
    try {
      resetSicknessReaction(player);
    } catch {}
    reportCaughtError("biology/sickness", "play sickness reaction", error, { cooldownTicks: 100 });
    return false;
  }
};

scheduleInterval(
  "biology/sickness-input",
  "gameplay",
  () => {
    for (const state of active.values())
      try {
        tickSicknessReaction(state.player);
      } catch (error) {
        reportCaughtError("biology/sickness", "restore reaction input", error);
      }
    tickSicknessScreens();
  },
  1,
);
world.afterEvents.playerSpawn.subscribe(({ player }) => {
  removeSicknessScreen(player.id);
  if (player.getDynamicProperty(permissionKey) !== undefined) resetSicknessReaction(player);
});
world.afterEvents.playerLeave.subscribe(({ playerId }) => {
  active.delete(playerId);
  removeSicknessScreen(playerId);
});
world.afterEvents.entityDie.subscribe(({ deadEntity }) => {
  if (deadEntity.typeId === "minecraft:player") {
    resetSicknessReaction(deadEntity as Player);
    removeSicknessScreen(deadEntity.id);
  }
});
let recovered = false;
scheduleInterval(
  "biology/sickness-input-recovery",
  "gameplay",
  () => {
    if (recovered) return;
    for (const player of world.getAllPlayers())
      if (player.getDynamicProperty(permissionKey) !== undefined && !active.has(player.id))
        resetSicknessReaction(player);
    recovered = true;
  },
  20,
);

world.afterEvents.playerInputPermissionCategoryChange.subscribe(({ player, category, enabled }) => {
  const state = active.get(player.id);
  if (!state || state.restoring || system.currentTick <= state.started + 1) return;
  const index = categories.indexOf(category);
  if (index < 0) return;
  const raw = player.getDynamicProperty(permissionKey);
  if (typeof raw !== "string") return;
  const baseline = JSON.parse(raw);
  if (Array.isArray(baseline) && baseline.length === categories.length) {
    baseline[index] = enabled;
    player.setDynamicProperty(permissionKey, JSON.stringify(baseline));
  }
});
