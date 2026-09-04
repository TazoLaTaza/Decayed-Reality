import { reportCaughtError } from "../core/diagnostics.js";
import { CustomCommandParamType } from "@minecraft/server";
import { ADMIN, entityParam, enumParam, floatParam, locParam, playerParam } from "./common.js";
import { sbGet } from "../core/world.js";
import { addProceduralGrowth as procAddGrowth, resetProceduralGrowth as procResetGrowth, setProceduralGrowth as procSetGrowth } from "../procedural/index.js";
import { applyEvent, fail, getEntityInfo, getHeads, getStorms, isMainStorm, normalizeMany, ok, removeEntity, resolveCommandOrigin, selectStorms, setEntityHealth } from "../systems/commandHelpers.js";
const STORM_ACTIONS = ["spawn", "despawn", "kill", "phase", "devour", "destroyer", "growth", "health", "tp", "target", "head", "vortex", "info", "procedural_evolve", "procedural_pause", "procedural_resume"];
const SCOPES = ["nearest", "all", "selected"];
const FORMS = ["catalyst", "destroyer", "devour"];
const HEAD_ACTIONS = ["spawn", "remove", "assign", "target"];
const DESTROYER_PHASE_EVENTS = Object.freeze({
    "4": "decayed:phase4", "4.1": "decayed:phase4.1", "4.2": "decayed:phase4.2", "4.3": "decayed:phase4.3", "4.4": "decayed:phase4.4", "4.5": "decayed:phase4.5",
    "5": "decayed:phase5", "5.1": "decayed:phase5.1", "5.2": "decayed:phase5.2", "5.3": "decayed:phase5.3", "5.4": "decayed:phase5.4", "5.5": "decayed:phase5.5",
});
const DEVOUR_PHASE_EVENTS = Object.freeze({ "1": "decayed:devour_phase1", "2": "decayed:devour_phase2", "3": "decayed:devour_phase3", "4": "decayed:devour_phase4", "5": "decayed:devour_phase5", "6": "decayed:devour_phase6", "7": "decayed:devour_phase7" });
const DESTROYER_PHASE_ALIASES = Object.freeze({
    phase4: "4", phase4_1: "4.1", phase4_2: "4.2", phase4_3: "4.3", phase4_4: "4.4", phase4_5: "4.5",
    phase5: "5", phase5_1: "5.1", phase5_2: "5.2", phase5_3: "5.3", phase5_4: "5.4", phase5_5: "5.5",
});
const DEVOUR_PHASE_ALIASES = Object.freeze({ phase1: "1", phase2: "2", phase3: "3", phase4: "4", phase5: "5", phase6: "6", phase7: "7" });
const GROWTH_ACTIONS = ["addprocedural100", "addprocedural500", "addprocedural1000", "removeprocedural100", "removeprocedural500", "removeprocedural1000"];
const GROWTH_ACTION_PARAM = Object.freeze({ argName: "value", name: "decayed:storm_growth_action", type: CustomCommandParamType.Enum, enumName: "decayed:storm_growth_action", values: GROWTH_ACTIONS, optional: true });
const VORTEX_EVENTS = Object.freeze({ 0: "devour:debris_vortex_level0", 1: "devour:debris_vortex_level1", 2: "devour:debris_vortex_level2", 3: "devour:debris_vortex_level3", 4: "devour:debris_vortex_level4", 5: "devour:debris_vortex_level5" });
function fireMany(storms, ev) {
    let n = 0;
    for (const s of storms)
        if (applyEvent(s, ev))
            n++;
    return n;
}
function targetScope(scope) {
    return scope === "all" || scope === "selected" ? scope : "nearest";
}
function numericPhaseValue(value) {
    if (typeof value === "number")
        return Number.isFinite(value) ? value : NaN;
    if (typeof value === "string") {
        const text = value.trim();
        if (!text)
            return NaN;
        const phaseMatch = text.match(/^phase\s*([0-9]+(?:\.[0-9]+)?)$/i);
        const raw = phaseMatch?.[1] ?? text;
        const n = Number(raw);
        return Number.isFinite(n) ? n : NaN;
    }
    if (value && typeof value === "object") {
        for (const key of ["value", "number", "num", "amount", "count", "rawValue", "text", "name", "id"]) {
            const n = numericPhaseValue(value[key]);
            if (Number.isFinite(n))
                return n;
        }
    }
    return NaN;
}
function normalizedPhaseToken(value) {
    const n = numericPhaseValue(value);
    if (Number.isFinite(n)) {
        const rounded = Math.round(n * 10) / 10;
        if (Math.abs(rounded - Math.round(rounded)) < 1e-6)
            return String(Math.round(rounded));
        return rounded.toFixed(1).replace(/\.0$/, "");
    }
    const text = String(value ?? "").trim();
    if (!text)
        return "";
    const phaseMatch = text.match(/^phase\s*([0-9]+(?:\.[0-9]+)?)$/i);
    return phaseMatch?.[1] ?? text;
}
function stormSet(ctx, scope = "nearest", entityArg = null) {
    const storms = selectStorms(ctx.origin, targetScope(scope), entityArg);
    return storms.length ? storms : null;
}
function mainStormSet(ctx, scope = "nearest", entityArg = null) {
    if (scope === "selected" || scope === "targeted") {
        const mains = normalizeMany(entityArg).filter(isMainStorm);
        return mains.length ? mains : null;
    }
    if (scope === "all") {
        const mains = getStorms(null).filter(isMainStorm);
        return mains.length ? mains : null;
    }
    const src = resolveCommandOrigin(ctx.origin);
    const loc = src?.location ?? { x: 0, y: 0, z: 0 };
    let best = null, bd = Infinity;
    for (const storm of getStorms(null)) {
        if (!isMainStorm(storm))
            continue;
        const d = (storm.location.x - loc.x) ** 2 + (storm.location.y - loc.y) ** 2 + (storm.location.z - loc.z) ** 2;
        if (d < bd) {
            bd = d;
            best = storm;
        }
    }
    return best ? [best] : null;
}
function phaseToken(value) {
    const text = String(value ?? "").trim();
    if (!text)
        return "";
    const alias = text.toLowerCase().replace(/\s+/g, "");
    if (alias in DESTROYER_PHASE_ALIASES)
        return DESTROYER_PHASE_ALIASES[alias];
    if (alias in DEVOUR_PHASE_ALIASES)
        return DEVOUR_PHASE_ALIASES[alias];
    if (/^\d+_\d+$/.test(text))
        return text.replace("_", ".");
    const n = numericPhaseValue(value);
    if (Number.isFinite(n)) {
        const rounded = Math.round(n * 10) / 10;
        if (Math.abs(rounded - Math.round(rounded)) < 1e-6)
            return String(Math.round(rounded));
        if (rounded >= 4 && rounded <= 5.5)
            return rounded.toFixed(1).replace(/\.0$/, "");
        return String(rounded);
    }
    if (/^\d+$/.test(text)) {
        const int = Number(text);
        if (int >= 41 && int <= 45)
            return `4.${int - 40}`;
        if (int >= 51 && int <= 55)
            return `5.${int - 50}`;
        return String(int);
    }
    return text;
}
function phaseEvent(form, value) {
    const key = phaseToken(value);
    const map = form === "devour" ? DEVOUR_PHASE_EVENTS : DESTROYER_PHASE_EVENTS;
    if (map[key])
        return map[key];
    const alias = String(value ?? "").trim().toLowerCase().replace(/\s+/g, "").replace(/\./g, "_");
    const aliasKey = form === "devour" ? DEVOUR_PHASE_ALIASES[alias] : DESTROYER_PHASE_ALIASES[alias];
    if (aliasKey && map[aliasKey])
        return map[aliasKey];
    const n = numericPhaseValue(value);
    if (Number.isFinite(n)) {
        const rounded = Math.round(n * 10) / 10;
        const roundedKey = Math.abs(rounded - Math.round(rounded)) < 1e-6 ? String(Math.round(rounded)) : rounded.toFixed(1).replace(/\.0$/, "");
        if (map[roundedKey])
            return map[roundedKey];
        if (rounded >= 4 && rounded <= 5.5) {
            const fallbackKey = rounded.toFixed(1).replace(/\.0$/, "");
            if (map[fallbackKey])
                return map[fallbackKey];
        }
    }
    const fallback = normalizedPhaseToken(value);
    return map[fallback] ?? map[String(Number(fallback))] ?? null;
}
function spawnStorm(ctx) {
    const src = resolveCommandOrigin(ctx.origin);
    if (!src?.dimension || !src?.location)
        return fail("§cSpawn needs an entity, block, or player origin.");
    const loc = src.location;
    try {
        const storm = src.dimension.spawnEntity("decayed:wither_storm", { x: loc.x, y: loc.y, z: loc.z });
        return ok(`§aSpawned Wither Storm ${storm.id.slice(0, 8)}.`);
    }
    catch (e) {
        reportCaughtError("commands/stormCommands", "const storm = src.dimension.spawnEntity(\"decayed:wither_storm\", { x: loc.x, y: loc.y, z: loc.z }); return ok(`§aSpawned Wither Storm ${storm at source line 143", e);
        return fail(`§cSpawn failed: ${String(e?.message ?? e)}`);
    }
}
function setTarget(ctx, players) {
    const targets = normalizeMany(players);
    const dim = resolveCommandOrigin(ctx.origin)?.dimension;
    if (!targets.length)
        return fail("§cNo valid player target was selected.");
    try {
        dim?.runCommand?.("tag @a remove storm_target");
    }
    catch (error) {
        reportCaughtError("commands/stormCommands", "dim?.runCommand?.(\"tag @a remove storm_target\"); at source line 152", error);
    }
    let n = 0;
    for (const p of targets)
        try {
            p.addTag("storm_target");
            n++;
        }
        catch (error) {
            reportCaughtError("commands/stormCommands", "p.addTag(\"storm_target\"); n++; at source line 154", error);
        }
    return ok(`§aStorm target set for ${n} player(s).`);
}
function setPhase(ctx, value, form, scope, entityArg) {
    if (form !== "devour" && form !== "destroyer")
        return fail("§cPhase requires a form: /decayed:witherstorm phase <id> <devour|destroyer>");
    const id = phaseToken(value);
    const ev = phaseEvent(form, id);
    if (!ev)
        return fail(form === "devour" ? "§cInvalid devour phase. Use 1-7 or phase1-phase7." : "§cInvalid destroyer phase. Use 4, 4.1, 4.2... 4.5, 5, 5.1... 5.5 or phase4-phase5.5.");
    const storms = mainStormSet(ctx, scope, entityArg);
    if (!storms)
        return fail("§cNo valid Wither Storm found.");
    return ok(`§aChanged ${fireMany(storms, ev)} storm(s) to ${form} phase ${id}.`);
}
function growthDelta(value) {
    const key = String(value ?? "").trim().toLowerCase().replace(/\s+/g, "");
    const m = key.match(/^(add|remove)(?:procedural)?(\d+)$/);
    if (!m)
        return NaN;
    const amount = Number(m[2]);
    if (!Number.isFinite(amount) || amount <= 0)
        return NaN;
    return m[1] === "add" ? amount : -amount;
}
function setProceduralGrowth(ctx, value, scope, entityArg) {
    const storms = stormSet(ctx, scope, entityArg);
    if (!storms)
        return fail("§cNo valid Wither Storm found.");
    const action = String(value ?? "addprocedural100").trim().toLowerCase().replace(/\s+/g, "");
    const delta = growthDelta(action || "addprocedural100");
    if (!Number.isFinite(delta))
        return fail("§cUse addprocedural100, addprocedural500, addprocedural1000, removeprocedural100, removeprocedural500, or removeprocedural1000.");
    let n = 0;
    for (const s of storms) {
        try {
            const current = sbGet(s, "ws_pp") | 0;
            const next = Math.max(0, current + delta);
            procSetGrowth(s, next, true);
            n++;
        }
        catch (error) {
            reportCaughtError("commands/stormCommands", "const current = sbGet(s, \"ws_pp\") | 0; const next = Math.max(0, current + delta); procSetGrowth(s, next, true); n++; at source line 190", error);
        }
    }
    const label = delta > 0 ? `+${delta}` : `${delta}`;
    return ok(`§aAdjusted procedural growth by ${label} on ${n} storm(s).`);
}
function stormHead(ctx, args) {
    const [action, value, scope = "nearest", playerArg, locArg] = args;
    const src = resolveCommandOrigin(ctx.origin);
    const p = src?.entity?.typeId === "minecraft:player" ? src.entity : null;
    const dim = src?.dimension;
    if (!dim)
        return fail("§cStorm head command needs a world origin.");
    if (action === "spawn") {
        const loc = locArg ?? p?.location;
        if (!loc)
            return fail("§cHead spawn requires a location or player origin.");
        let h = null;
        try {
            h = dim.spawnEntity("decayed:storm_head", { x: loc.x, y: loc.y + Number(value || 4), z: loc.z });
        }
        catch (e) {
            reportCaughtError("commands/stormCommands", "h = dim.spawnEntity(\"decayed:storm_head\", { x: loc.x, y: loc.y + Number(value || 4), z: loc.z }); at source line 206", e);
            return fail(`§cHead spawn failed: ${String(e?.message ?? e)}`);
        }
        return ok(`§aSpawned storm head ${h.id.slice(0, 8)}.`);
    }
    if (action === "remove") {
        const heads = scope === "all" ? getHeads() : getHeads(dim);
        let n = 0;
        for (const h of heads)
            if (removeEntity(h))
                n++;
        return ok(`§aRemoved ${n} storm head(s).`);
    }
    if (action === "assign" || action === "target")
        return setTarget(ctx, playerArg || (p ? [p] : []));
    return fail("§cUsage: /decayed:stormhead <spawn|remove|assign|target> ...");
}
function spawnStormV2(ctx) {
    const src = resolveCommandOrigin(ctx.origin);
    if (!src?.dimension || !src?.location)
        return fail("\u00A7cSpawn needs an entity, block, or player origin.");
    const loc = src.location;
    const form = String(ctx.args.mode ?? "destroyer").trim().toLowerCase();
    const typeId = form === "catalyst" ? "decayed:commanded_wither" : form === "devour" ? "minecraft:ender_dragon" : "decayed:wither_storm";
    try {
        const storm = src.dimension.spawnEntity(typeId, { x: loc.x, y: loc.y, z: loc.z });
        if (form === "devour")
            applyEvent(storm, "decayed:devour_phase1");
        return ok(`\u00A7aSpawned ${form} storm ${storm.id.slice(0, 8)}.`);
    }
    catch (e) {
        reportCaughtError("commands/stormCommands", "const storm = src.dimension.spawnEntity(typeId, { x: loc.x, y: loc.y, z: loc.z }); if (form === \"devour\") applyEvent(storm, \"decayed:devour_ at source line 229", e);
        return fail(`\u00A7cSpawn failed: ${String(e?.message ?? e)}`);
    }
}
function setProceduralGrowthV2(ctx, value, scope, entityArg) {
    const storms = stormSet(ctx, scope, entityArg);
    if (!storms)
        return fail("\u00A7cNo valid Wither Storm found.");
    const key = String(value ?? "addprocedural100").trim().toLowerCase().replace(/\s+/g, "");
    const m = key.match(/^(add|remove)(?:procedural)?(\d+)$/);
    if (!m)
        return fail("\u00A7cUse addprocedural100, addprocedural500, addprocedural1000, removeprocedural100, removeprocedural500, or removeprocedural1000.");
    const amount = Number(m[2]);
    if (!Number.isFinite(amount) || amount <= 0)
        return fail("\u00A7cUse addprocedural100, addprocedural500, addprocedural1000, removeprocedural100, removeprocedural500, or removeprocedural1000.");
    let n = 0;
    for (const s of storms) {
        try {
            const current = sbGet(s, "ws_pp") | 0;
            if (m[1] === "add")
                procAddGrowth(s, amount, true);
            else {
                const next = Math.max(0, current - amount);
                if (next <= 0)
                    procResetGrowth(s);
                else
                    procSetGrowth(s, next, true);
            }
            n++;
        }
        catch (error) {
            reportCaughtError("commands/stormCommands", "const current = sbGet(s, \"ws_pp\") | 0; if (m[1] === \"add\") procAddGrowth(s, amount, true); else { const next = Math.max(0, current - amount) at source line 253", error);
        }
    }
    const sign = m[1] === "add" ? "+" : "-";
    return ok(`\u00A7aAdjusted procedural growth by ${sign}${amount} on ${n} storm(s).`);
}
function commandedSetV2(ctx, scope = "nearest", entityArg = null) {
    const selected = normalizeMany(entityArg).filter(e => e?.typeId === "decayed:commanded_wither");
    if (scope === "selected" || scope === "targeted")
        return selected.length ? selected : null;
    if (scope === "all") {
        const all = getStorms(null).filter(e => e?.typeId === "decayed:commanded_wither");
        return all.length ? all : null;
    }
    const src = resolveCommandOrigin(ctx.origin);
    const loc = src?.location ?? { x: 0, y: 0, z: 0 };
    let best = null, bd = Infinity;
    for (const storm of getStorms(src?.dimension ?? null)) {
        if (storm?.typeId !== "decayed:commanded_wither")
            continue;
        const d = (storm.location.x - loc.x) ** 2 + (storm.location.y - loc.y) ** 2 + (storm.location.z - loc.z) ** 2;
        if (d < bd) {
            bd = d;
            best = storm;
        }
    }
    return best ? [best] : null;
}
function catalystPhaseTokenV2(value) {
    const n = numericPhaseValue(value);
    if (Number.isFinite(n)) {
        const rounded = Math.round(n * 10) / 10;
        if (rounded < 0 || rounded > 4)
            return "";
        if (rounded === 0)
            return "0";
        if (Math.abs(rounded - 4) < 1e-6)
            return "4.0";
        return rounded.toFixed(1);
    }
    const text = String(value ?? "").trim().toLowerCase().replace(/\s+/g, "");
    if (text === "phase0")
        return "0";
    if (/^phase([0-4](?:\.[0-9])?)$/.test(text))
        return text.slice(5);
    return "";
}
function catalystPhaseEventV2(value) {
    const key = catalystPhaseTokenV2(value);
    return key ? `decayed:stage${key}` : null;
}
function setCatalystPhaseV2(ctx, value, scope, entityArg) {
    const storms = commandedSetV2(ctx, scope, entityArg);
    if (!storms)
        return fail("\u00A7cNo valid commanded wither found.");
    const ev = catalystPhaseEventV2(value);
    if (!ev)
        return fail("\u00A7cInvalid catalyst phase. Use 0, 0.1-3.9, or 4.0.");
    let n = 0;
    for (const s of storms)
        if (applyEvent(s, ev))
            n++;
    return ok(`\u00A7aChanged ${n} commanded wither(s) to catalyst phase ${catalystPhaseTokenV2(value)}.`);
}
const witherStorm = {
    group: "witherstorm",
    defaultAction: "spawn",
    description: "Wither Storm admin controls",
    permissionLevel: ADMIN,
    parameters: [
        GROWTH_ACTION_PARAM,
        enumParam("mode", "decayed:storm_form", FORMS, true),
        enumParam("scope", "decayed:storm_scope", SCOPES, true),
        playerParam("player", true),
        locParam("location", true),
        entityParam("entity", true),
    ],
    commands: {
        spawn: { description: "Spawn a Wither Storm", run: (ctx) => spawnStormV2(ctx) },
        despawn: { description: "Remove Wither Storms", run: (ctx) => {
                const storms = stormSet(ctx, ctx.args.scope, ctx.args.entity);
                if (!storms)
                    return fail("§cNo valid Wither Storm found.");
                let n = 0;
                for (const s of storms)
                    if (removeEntity(s))
                        n++;
                if (ctx.args.scope === "all")
                    for (const h of getHeads())
                        if (removeEntity(h))
                            n++;
                return ok(`§aRemoved ${n} storm entity(s).`);
            } },
        kill: { description: "Remove Wither Storms", run: (ctx) => {
                const storms = stormSet(ctx, ctx.args.scope, ctx.args.entity);
                if (!storms)
                    return fail("§cNo valid Wither Storm found.");
                let n = 0;
                for (const s of storms)
                    if (removeEntity(s))
                        n++;
                if (ctx.args.scope === "all")
                    for (const h of getHeads())
                        if (removeEntity(h))
                            n++;
                return ok(`§aRemoved ${n} storm entity(s).`);
            } },
        setdestroyerphase: { description: "Set a destroyer phase", run: (ctx) => setPhase(ctx, ctx.args.value, "destroyer", ctx.args.scope, ctx.args.entity) },
        setdevourphase: { description: "Set a devour phase", run: (ctx) => setPhase(ctx, ctx.args.value, "devour", ctx.args.scope, ctx.args.entity) },
        setcatalystphase: { description: "Set a catalyst phase", run: (ctx) => setCatalystPhaseV2(ctx, ctx.args.value, ctx.args.scope, ctx.args.entity) },
        setproceduralgrowth: { description: "Adjust procedural growth mass", run: (ctx) => setProceduralGrowthV2(ctx, ctx.args.value, ctx.args.scope, ctx.args.entity) },
        sethealth: { description: "Set storm health", run: (ctx) => {
                const storms = stormSet(ctx, ctx.args.scope, ctx.args.entity);
                if (!storms)
                    return fail("§cNo valid Wither Storm found.");
                const amount = Number(ctx.args.value);
                if (!Number.isFinite(amount) || amount <= 0)
                    return fail("§cHealth requires a positive number.");
                let n = 0;
                for (const s of storms)
                    if (setEntityHealth(s, amount))
                        n++;
                return ok(`§aSet health on ${n} storm(s) to ${amount}.`);
            } },
        tp: { description: "Teleport storm(s)", run: (ctx) => {
                const storms = stormSet(ctx, ctx.args.scope, ctx.args.entity);
                if (!storms)
                    return fail("§cNo valid Wither Storm found.");
                const src = resolveCommandOrigin(ctx.origin);
                const loc = ctx.args.location ?? src?.location;
                if (!loc)
                    return fail("§cTeleport requires a location or player origin.");
                let n = 0;
                for (const s of storms)
                    try {
                        s.teleport(loc, { dimension: src?.dimension ?? s.dimension });
                        n++;
                    }
                    catch (error) {
                        reportCaughtError("commands/stormCommands", "s.teleport(loc, { dimension: src?.dimension ?? s.dimension }); n++; at source line 358", error);
                    }
                return ok(`§aTeleported ${n} storm(s).`);
            } },
        target: { description: "Mark player target", run: (ctx) => {
                const src = resolveCommandOrigin(ctx.origin);
                const player = src?.entity?.typeId === "minecraft:player" ? src.entity : null;
                return setTarget(ctx, ctx.args.player || (player ? [player] : []));
            } },
        head: { description: "Storm head controls", run: (ctx) => stormHead(ctx, ["spawn", ctx.args.value, ctx.args.scope, ctx.args.player, ctx.args.location]) },
        vortex: { description: "Set debris vortex level", run: (ctx) => {
                const storms = stormSet(ctx, ctx.args.scope, ctx.args.entity);
                if (!storms)
                    return fail("§cNo valid Wither Storm found.");
                const lvl = Math.max(0, Math.min(5, Math.floor(Number(ctx.args.value ?? 5))));
                return ok(`§aSet vortex level ${lvl} on ${fireMany(storms, VORTEX_EVENTS[lvl])} storm(s).`);
            } },
        info: { description: "Print storm entity info", run: (ctx) => {
                const storms = stormSet(ctx, ctx.args.scope, ctx.args.entity);
                if (!storms)
                    return fail("§cNo valid Wither Storm found.");
                return ok(`§7${storms.map(getEntityInfo).join("\n§7")}`);
            } },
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
