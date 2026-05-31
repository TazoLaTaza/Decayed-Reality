import { ADMIN, commandGroup, entityParam, enumParam, floatParam, locParam, playerParam } from "./common.js";
import { applyEvent, fail, getEntityInfo, getHeads, isMainStorm, normalizeMany, ok, removeEntity, selectStorms, setEntityHealth, sourcePlayer } from "../systems/commandHelpers.js";

const STORM_ACTIONS = ["spawn", "despawn", "kill", "phase", "devour", "destroyer", "growth", "health", "tp", "target", "head", "vortex", "info", "procedural_evolve", "procedural_pause", "procedural_resume"];
const SCOPES = ["nearest", "all", "selected"];
const FORMS = ["devour", "destroyer"];
const HEAD_ACTIONS = ["spawn", "remove", "assign", "target"];
const DESTROYER_PHASE_EVENTS = Object.freeze({
  "4": "decayed:phase4", "4.1": "decayed:phase4.1", "4.2": "decayed:phase4.2", "4.3": "decayed:phase4.3", "4.4": "decayed:phase4.4", "4.5": "decayed:phase4.5",
  "5": "decayed:phase5", "5.1": "decayed:phase5.1", "5.2": "decayed:phase5.2", "5.3": "decayed:phase5.3", "5.4": "decayed:phase5.4", "5.5": "decayed:phase5.5",
});
const DEVOUR_PHASE_EVENTS = Object.freeze({ "1": "decayed:devour_phase1", "2": "decayed:devour_phase2", "3": "decayed:devour_phase3", "4": "decayed:devour_phase4", "5": "decayed:devour_phase5", "6": "decayed:devour_phase6", "7": "decayed:devour_phase7" });
const VORTEX_EVENTS = Object.freeze({ 0: "devour:debris_vortex_level0", 1: "devour:debris_vortex_level1", 2: "devour:debris_vortex_level2", 3: "devour:debris_vortex_level3", 4: "devour:debris_vortex_level4", 5: "devour:debris_vortex_level5" });

function fireMany(storms, ev) {
  let n = 0;
  for (const s of storms) if (applyEvent(s, ev)) n++;
  return n;
}

function targetScope(scope) {
  return scope === "all" || scope === "selected" ? scope : "nearest";
}

function stormSet(ctx, scope = "nearest", entityArg = null) {
  const storms = selectStorms(ctx.origin, targetScope(scope), entityArg);
  return storms.length ? storms : null;
}

function mainStormSet(ctx, scope = "nearest", entityArg = null) {
  const storms = stormSet(ctx, scope, entityArg);
  const mains = storms?.filter(isMainStorm) ?? [];
  return mains.length ? mains : null;
}

function phaseToken(value) {
  const text = String(value ?? "").trim();
  if (!text) return "";
  const n = Number(text);
  return Number.isFinite(n) ? String(n) : text;
}

function phaseEvent(form, value) {
  const key = phaseToken(value);
  const map = form === "devour" ? DEVOUR_PHASE_EVENTS : DESTROYER_PHASE_EVENTS;
  return map[key] ?? map[String(Number(key))] ?? null;
}

function spawnStorm(ctx, phase = 4, form = "destroyer") {
  const p = sourcePlayer(ctx.origin), src = p ?? ctx.origin?.sourceEntity;
  if (!src?.dimension) return fail("§cSpawn needs an entity or player origin.");
  let storm = null;
  const loc = src.location;
  try {
    storm = src.dimension.spawnEntity("minecraft:ender_dragon", { x: loc.x, y: loc.y + 10, z: loc.z });
    applyEvent(storm, "decayed:wither_storm_entity");
  } catch {
    try { storm = src.dimension.spawnEntity("decayed:wither_storm", { x: loc.x, y: loc.y + 10, z: loc.z }); } catch (e) { return fail(`§cSpawn failed: ${String(e?.message ?? e)}`); }
  }
  const ev = phaseEvent(form, phase) ?? phaseEvent(form, form === "devour" ? "1" : "4");
  applyEvent(storm, ev);
  return ok(`§aSpawned Wither Storm ${storm.id.slice(0, 8)} as ${form} phase ${phaseToken(phase) || (form === "devour" ? "1" : "4")}.`);
}

function setTarget(ctx, players) {
  const targets = normalizeMany(players);
  const dim = sourcePlayer(ctx.origin)?.dimension ?? ctx.origin?.sourceEntity?.dimension;
  if (!targets.length) return fail("§cNo valid player target was selected.");
  try { dim?.runCommand?.("tag @a remove storm_target"); } catch {}
  let n = 0;
  for (const p of targets) try { p.addTag("storm_target"); n++; } catch {}
  return ok(`§aStorm target set for ${n} player(s).`);
}

function setPhase(ctx, value, form, scope, entityArg) {
  if (form !== "devour" && form !== "destroyer") return fail("§cPhase requires a form: /decayed:witherstorm phase <id> <devour|destroyer>");
  const id = phaseToken(value);
  const ev = phaseEvent(form, id);
  if (!ev) return fail(form === "devour" ? "§cInvalid devour phase. Use 1-7." : "§cInvalid destroyer phase. Use 4, 4.1, 4.2... 4.5, 5, 5.1... 5.5.");
  const storms = mainStormSet(ctx, scope, entityArg);
  if (!storms) return fail("§cNo valid Wither Storm found.");
  return ok(`§aChanged ${fireMany(storms, ev)} storm(s) to ${form} phase ${id}.`);
}

function stormHead(ctx, args) {
  const [action, value, scope = "nearest", playerArg, locArg] = args;
  const p = sourcePlayer(ctx.origin), dim = p?.dimension ?? ctx.origin?.sourceEntity?.dimension;
  if (!dim) return fail("§cStorm head command needs a world origin.");
  if (action === "spawn") {
    const loc = locArg ?? p?.location;
    if (!loc) return fail("§cHead spawn requires a location or player origin.");
    let h = null;
    try { h = dim.spawnEntity("decayed:storm_head", { x: loc.x, y: loc.y + Number(value || 4), z: loc.z }); } catch (e) { return fail(`§cHead spawn failed: ${String(e?.message ?? e)}`); }
    return ok(`§aSpawned storm head ${h.id.slice(0, 8)}.`);
  }
  if (action === "remove") {
    const heads = scope === "all" ? getHeads() : getHeads(dim);
    let n = 0;
    for (const h of heads) if (removeEntity(h)) n++;
    return ok(`§aRemoved ${n} storm head(s).`);
  }
  if (action === "assign" || action === "target") return setTarget(ctx, playerArg || (p ? [p] : []));
  return fail("§cUsage: /decayed:stormhead <spawn|remove|assign|target> ...");
}

const witherStorm = {
  group: "witherstorm",
  description: "Wither Storm admin controls",
  permissionLevel: ADMIN,
  parameters: [
    floatParam("value", true),
    enumParam("mode", "decayed:storm_form", FORMS, true),
    enumParam("scope", "decayed:storm_scope", SCOPES, true),
    playerParam("player", true),
    locParam("location", true),
    entityParam("entity", true),
  ],
  commands: {
    spawn: { description: "Spawn a Wither Storm", run: (ctx) => spawnStorm(ctx, ctx.args.value ?? 4, ctx.args.mode === "devour" ? "devour" : "destroyer") },
    despawn: { description: "Remove Wither Storms", run: (ctx) => {
      const storms = stormSet(ctx, ctx.args.scope, ctx.args.entity);
      if (!storms) return fail("§cNo valid Wither Storm found.");
      let n = 0;
      for (const s of storms) if (removeEntity(s)) n++;
      if (ctx.args.scope === "all") for (const h of getHeads()) if (removeEntity(h)) n++;
      return ok(`§aRemoved ${n} storm entity(s).`);
    }},
    kill: { description: "Remove Wither Storms", run: (ctx) => {
      const storms = stormSet(ctx, ctx.args.scope, ctx.args.entity);
      if (!storms) return fail("§cNo valid Wither Storm found.");
      let n = 0;
      for (const s of storms) if (removeEntity(s)) n++;
      if (ctx.args.scope === "all") for (const h of getHeads()) if (removeEntity(h)) n++;
      return ok(`§aRemoved ${n} storm entity(s).`);
    }},
    phase: { description: "Set a storm phase", run: (ctx) => setPhase(ctx, ctx.args.value, ctx.args.mode === "devour" ? "devour" : "destroyer", "nearest", ctx.args.entity) },
    setphase: { description: "Set a storm phase", run: (ctx) => setPhase(ctx, ctx.args.value, ctx.args.mode === "devour" ? "devour" : "destroyer", "nearest", ctx.args.entity) },
    devour: { description: "Set a devour phase", run: (ctx) => setPhase(ctx, ctx.args.value, "devour", ctx.args.scope, ctx.args.entity) },
    setphasedevour: { description: "Set a devour phase", run: (ctx) => setPhase(ctx, ctx.args.value, "devour", ctx.args.scope, ctx.args.entity) },
    destroyer: { description: "Set a destroyer phase", run: (ctx) => setPhase(ctx, ctx.args.value, "destroyer", ctx.args.scope, ctx.args.entity) },
    setphasedestroyer: { description: "Set a destroyer phase", run: (ctx) => setPhase(ctx, ctx.args.value, "destroyer", ctx.args.scope, ctx.args.entity) },
    setproceduralgrowth: { description: "Set procedural growth mass", run: (ctx) => {
      const storms = stormSet(ctx, ctx.args.scope, ctx.args.entity);
      if (!storms) return fail("§cNo valid Wither Storm found.");
      const amount = Number(ctx.args.value);
      if (!Number.isFinite(amount)) return fail("§cGrowth requires a number.");
      for (const s of storms) try { s.setDynamicProperty("decayed:mass", amount); } catch {}
      return ok(`§aSet growth mass to ${amount} on ${storms.length} storm(s).`);
    }},
    sethealth: { description: "Set storm health", run: (ctx) => {
      const storms = stormSet(ctx, ctx.args.scope, ctx.args.entity);
      if (!storms) return fail("§cNo valid Wither Storm found.");
      const amount = Number(ctx.args.value);
      if (!Number.isFinite(amount) || amount <= 0) return fail("§cHealth requires a positive number.");
      let n = 0;
      for (const s of storms) if (setEntityHealth(s, amount)) n++;
      return ok(`§aSet health on ${n} storm(s) to ${amount}.`);
    }},
    tp: { description: "Teleport storm(s)", run: (ctx) => {
      const storms = stormSet(ctx, ctx.args.scope, ctx.args.entity);
      if (!storms) return fail("§cNo valid Wither Storm found.");
      const loc = ctx.args.location ?? sourcePlayer(ctx.origin)?.location;
      if (!loc) return fail("§cTeleport requires a location or player origin.");
      let n = 0;
      for (const s of storms) try { s.teleport(loc, { dimension: sourcePlayer(ctx.origin)?.dimension ?? s.dimension }); n++; } catch {}
      return ok(`§aTeleported ${n} storm(s).`);
    }},
    target: { description: "Mark player target", run: (ctx) => setTarget(ctx, ctx.args.player || (sourcePlayer(ctx.origin) ? [sourcePlayer(ctx.origin)] : [])) },
    head: { description: "Storm head controls", run: (ctx) => stormHead(ctx, ["spawn", ctx.args.value, ctx.args.scope, ctx.args.player, ctx.args.location]) },
    vortex: { description: "Set debris vortex level", run: (ctx) => {
      const storms = stormSet(ctx, ctx.args.scope, ctx.args.entity);
      if (!storms) return fail("§cNo valid Wither Storm found.");
      const lvl = Math.max(0, Math.min(5, Math.floor(Number(ctx.args.value ?? 5))));
      return ok(`§aSet vortex level ${lvl} on ${fireMany(storms, VORTEX_EVENTS[lvl])} storm(s).`);
    }},
    info: { description: "Print storm entity info", run: (ctx) => {
      const storms = stormSet(ctx, ctx.args.scope, ctx.args.entity);
      if (!storms) return fail("§cNo valid Wither Storm found.");
      return ok(`§7${storms.map(getEntityInfo).join("\n§7")}`);
    }},
    proceduralactivate: { description: "Enable procedural evolution", run: (ctx) => ok(`§aEnabled procedural evolution on ${fireMany(stormSet(ctx, ctx.args.scope, ctx.args.entity) ?? [], "decayed:procedural_evolve_on")} storm(s).`) },
    proceduralpause: { description: "Pause procedural evolution", run: (ctx) => ok(`§aPaused procedural evolution on ${fireMany(stormSet(ctx, ctx.args.scope, ctx.args.entity) ?? [], "decayed:procedural_evolve_off")} storm(s).`) },
    proceduralresume: { description: "Resume procedural evolution", run: (ctx) => ok(`§aEnabled procedural evolution on ${fireMany(stormSet(ctx, ctx.args.scope, ctx.args.entity) ?? [], "decayed:procedural_evolve_on")} storm(s).`) },
  },
};

const stormHeadGroup = {
  group: "witherstormhead",
  description: "Storm head controls",
  permissionLevel: ADMIN,
  parameters: [
    floatParam("height", true),
    enumParam("scope", "decayed:storm_scope", ["nearest", "all"], true),
    playerParam("player", true),
    locParam("location", true),
  ],
  commands: {
    spawn: { description: "Spawn a Wither Storm Head", run: (ctx) => stormHead(ctx, ["spawn", ctx.args.height, ctx.args.scope, ctx.args.player, ctx.args.location]) },
    remove: { description: "Remove a Wither Storm Head", run: (ctx) => stormHead(ctx, ["remove", ctx.args.height, ctx.args.scope, ctx.args.player, ctx.args.location]) },
    assign: { description: "Assign a Wither Storm Head Target", run: (ctx) => stormHead(ctx, ["assign", ctx.args.height, ctx.args.scope, ctx.args.player, ctx.args.location]) },
    target: { description: "Target a player with the Wither Storm Head", run: (ctx) => stormHead(ctx, ["target", ctx.args.height, ctx.args.scope, ctx.args.player, ctx.args.location]) },
  },
};

export default [witherStorm, stormHeadGroup];
