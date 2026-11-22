import {system,world} from "@minecraft/server";
import type {Entity,Player} from "@minecraft/server";
import {Config} from "../customComponents/config.js";
import {configBookOpen,standaloneTentacleVictims} from "../core/HudPriority.js";
import {stormTentacleVictims} from "../systems/stormTentacleReservations.js";
import {reportCaughtError} from "../core/diagnostics.js";
import {HEADACHE_WINDOWS,headacheWindow,sicknessScreenStrength,devourScreenFalloff,screenFlashEnvelope,DEVOUR_SCREEN_FLASH_TICKS} from "./sicknessScreenMath.js";
type Screen = {
  player: Player;
  dimension: string;
  actor?: Entity;
  announced: boolean;
  refreshAt: number;
  announcedSpores?: number;
  strength: number;
  exposure: number;
  until: number;
  spores: boolean;
  sporeOpacity: number;
  sporeUntil: number;
  sporeAt: number;
  idleSince?: number;
  headache?: { severity: 1 | 2; start: number; window: number };
  flashes: { start: number; strength: number }[];
  sent: Map<string, number>;
};
const screens = new Map<string, Screen>(),
  actorKey = "decayed:screen_actor",
  sporeTitle = "§r§r§r";
const stateFor = (player: Player): Screen => {
  let state = screens.get(player.id);
  if (state && state.dimension !== player.dimension.id) {
    removeSicknessScreen(player.id);
    state = undefined;
  }
  if (!state) {
    state = {
      player,
      dimension: player.dimension.id,
      announced: false,
      refreshAt: 0,
      strength: 0,
      exposure: 0,
      until: 0,
      spores: false,
      sporeOpacity: 0,
      sporeUntil: 0,
      sporeAt: system.currentTick,
      flashes: [],
      sent: new Map(),
    };
    screens.set(player.id, state);
  }
  return state;
};
const reserved = (player: Player) =>
  configBookOpen.has(player.id) ||
  standaloneTentacleVictims.has(player.id) ||
  stormTentacleVictims.has(player.id) ||
  player.hasTag("decayed:tractor_locked");
const set = (state: Screen, key: string, value: number) => {
  if (state.actor?.isValid && state.sent.get(key) !== value) {
    state.actor.setProperty("decayed:screen_" + key, value);
    state.sent.set(key, value);
  }
};
const sporeLevel = (state: Screen) => Math.round(state.sporeOpacity / 10) * 10;
const subtitle = (state: Screen) =>
  (sporeLevel(state) > 0 ? "!sp." + String(sporeLevel(state)).padStart(3, "0") : "!sf.000") +
  "." +
  (state.actor?.id ?? "");
const syncActor = (state: Screen) => {
  const player = state.player;
  if (
    !state.actor?.isValid &&
    state.strength === 0 &&
    system.currentTick >= state.until &&
    !state.headache &&
    !state.flashes.length
  ) {
    if ((!state.announced || system.currentTick >= state.refreshAt) && !reserved(player)) {
      player.onScreenDisplay.setTitle(sporeTitle, {
        subtitle: subtitle(state),
        fadeInDuration: 0,
        stayDuration: 40,
        fadeOutDuration: 0,
      });
      state.announced = true;
      state.refreshAt = system.currentTick + 20;
      state.announcedSpores = sporeLevel(state);
    }
    return;
  }
  if (!state.actor?.isValid) {
    const previous = player.getDynamicProperty(actorKey);
    if (typeof previous === "string") {
      const old = world.getEntity(previous);
      if (old?.isValid && old.typeId === "decayed:sickness_screen") old.remove();
    }
    state.actor = player.dimension.spawnEntity("decayed:sickness_screen", {
      ...player.location,
      y: player.location.y + 1,
    });
    state.sent.clear();
    state.announced = false;
    player.setDynamicProperty(actorKey, state.actor.id);
  }
  state.actor.teleport({ ...player.location, y: player.location.y + 1 }, { checkForBlocks: false });
  if (system.currentTick % 40 === 0) state.actor.triggerEvent("decayed:screen_keepalive");
  if ((!state.announced || system.currentTick >= state.refreshAt) && !reserved(player)) {
    player.onScreenDisplay.setTitle(state.actor.id, {
      subtitle: subtitle(state),
      fadeInDuration: 0,
      stayDuration: 40,
      fadeOutDuration: 0,
    });
    state.announced = true;
    state.refreshAt = system.currentTick + 20;
    state.announcedSpores = sporeLevel(state);
  }
};
export const removeSicknessScreen = (playerId: string): void => {
  const state = screens.get(playerId);
  if (!state) return;
  if (state.announced && state.player.isValid && !reserved(state.player))
    state.player.onScreenDisplay.setTitle("§", {
      subtitle: "",
      fadeInDuration: 0,
      stayDuration: 0,
      fadeOutDuration: 0,
    });
  if (state.actor?.isValid) state.actor.remove();
  screens.delete(playerId);
};
export const updateSicknessScreen = (player: Player, stage: number, progress: number): void => {
  if (stage > 0 || screens.has(player.id))
    stateFor(player).strength = sicknessScreenStrength(stage, progress);
};
export const recordSporeScreen = (player: Player, active: boolean): void => {
  if (active || screens.has(player.id)) {
    const state = stateFor(player);
    state.spores = active;
    state.sporeUntil = active ? system.currentTick + 20 : 0;
  }
};
export const clearScreenRadiation = (player: Player): void => {
  const state = screens.get(player.id);
  if (state) {
    state.until = 0;
    state.exposure = 0;
  }
};
export const recordScreenRadiation = (player: Player, strength: number, holdTicks: number): void => {
  const state = stateFor(player),
    now = system.currentTick;
  state.exposure =
    now < state.until
      ? Math.max(state.exposure, Math.min(1, Math.max(0, strength)))
      : Math.min(1, Math.max(0, strength));
  state.until = now + Math.max(40, holdTicks);
};
export const cancelScreenHeadache = (player: Player): void => {
  const state = screens.get(player.id);
  if (!state) return;
  state.headache = undefined;
  set(state, "invert", 0);
};
export const screenHeadacheSeverity = (player: Player): number => {
  const current = screens.get(player.id)?.headache;
  return current && system.currentTick - current.start < (current.severity === 2 ? 78 : 16)
    ? current.severity
    : 0;
};
export const startScreenHeadache = (player: Player, severity: 1 | 2): boolean => {
  const state = stateFor(player),
    current = state.headache;
  if (
    current &&
    system.currentTick - current.start < (current.severity === 2 ? 78 : 16) &&
    current.severity >= severity
  )
    return false;
  state.headache = { severity, start: system.currentTick, window: -1 };
  syncActor(state);
  tickHeadache(state);
  return true;
};
const tickHeadache = (state: Screen) => {
  const headache = state.headache;
  if (!headache) return;
  const age = system.currentTick - headache.start,
    index = headacheWindow(headache.severity, age);
  set(state, "invert", index >= 0 ? 1 : 0);
  if (index >= 0 && index !== headache.window) {
    state.player.playSound("ambience.wither_storm_whoosh", {
      volume: 0.65,
      pitch: headache.severity === 2 ? 0.8 : 1,
    });
    const [start, end, intensity] = HEADACHE_WINDOWS[headache.severity === 2 ? "high" : "low"][index];
    if (Config.get("sickness.camera_shake", true) === true && !reserved(state.player))
      state.player.runCommand(
        "camerashake add @s " + intensity + " " + Math.min(end - age, end - start) / 20 + " rotational",
      );
  }
  headache.window = index;
  if (age >= (headache.severity === 2 ? 78 : 16)) state.headache = undefined;
};
export const triggerDevourScreenPulse = (storm: Entity): void => {
  if (
    !storm.isValid ||
    storm.typeId !== "minecraft:ender_dragon" ||
    storm.getProperty("decayed:catalyst") ||
    storm.getProperty("decayed:storm_cycles") !== "devour" ||
    (storm.getComponent("minecraft:health")?.currentValue ?? 0) <= 0
  )
    return;
  storm.playAnimation("animation.decayed.devour_screen_pulse", {
    controller: "decayed_devour_screen_pulse",
    blendOutTime: 0,
    stopExpression: "query.any_animation_finished",
  });
  const origin = storm.location;
  for (const player of world.getAllPlayers())
    if (player.isValid && player.dimension.id === storm.dimension.id) {
      const point = player.location,
        strength = devourScreenFalloff(
          Math.hypot(point.x - origin.x, point.y - origin.y, point.z - origin.z),
        );
      if (!strength) continue;
      const state = stateFor(player),
        now = system.currentTick;
      state.flashes = state.flashes.filter((flash) => now - flash.start < DEVOUR_SCREEN_FLASH_TICKS);
      const simultaneous = state.flashes.find((flash) => flash.start === now);
      if (simultaneous) simultaneous.strength = 1 - (1 - simultaneous.strength) * (1 - strength);
      else state.flashes.push({ start: now, strength });
      syncActor(state);
    }
};
export const tickSicknessScreens=():void=>{
 const now=system.currentTick;
 for(const state of screens.values())try{
  const player=state.player;
  if(!player.isValid||player.dimension.id!==state.dimension||(player.getComponent("minecraft:health")?.currentValue??0)<=0){removeSicknessScreen(player.id);continue}
  if(reserved(player))state.announced=false;
  if(now>=state.sporeUntil)state.spores=false;
  const step=Math.max(0,now-state.sporeAt)*5;state.sporeAt=now;state.sporeOpacity=state.spores?Math.min(100,state.sporeOpacity+step):Math.max(0,state.sporeOpacity-step);
  if(state.strength===0&&now>=state.until&&!state.spores&&state.sporeOpacity===0&&!state.headache&&!state.flashes.some(flash=>now-flash.start<DEVOUR_SCREEN_FLASH_TICKS)){state.idleSince??=now;if(now-state.idleSince>=120){removeSicknessScreen(player.id);continue}}else state.idleSince=undefined;
  if(now%5===0){
   syncActor(state);
   set(state,"sickness",state.strength);set(state,"radiation",now<state.until?state.exposure:0);
  }
  if(now%2===0&&state.announced&&state.announcedSpores!==sporeLevel(state)&&(!reserved(player)||sporeLevel(state)<(state.announcedSpores??0))){player.onScreenDisplay.updateSubtitle(subtitle(state));state.announcedSpores=sporeLevel(state)}
  tickHeadache(state);
  if(state.flashes.length){state.flashes=state.flashes.filter(flash=>now-flash.start<DEVOUR_SCREEN_FLASH_TICKS);set(state,"flash",Math.min(.65,state.flashes.reduce((sum,flash)=>sum+flash.strength*screenFlashEnvelope(now-flash.start)*.65,0)))}else set(state,"flash",0);
 }catch(error){reportCaughtError("biology/sickness","screen layers",error,{cooldownTicks:100})}
};
system.afterEvents.scriptEventReceive.subscribe(({ id, sourceEntity }) => {
  if (id === "decayed:devour_screen_pulse" && sourceEntity)
    try {
      triggerDevourScreenPulse(sourceEntity);
    } catch (error) {
      reportCaughtError("biology/sickness", "Devour screen pulse", error);
    }
});
world.afterEvents.playerDimensionChange.subscribe(({ player }) => removeSicknessScreen(player.id));
