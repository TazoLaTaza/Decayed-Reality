import { ADMIN, commandGroup, enumParam, playerParam, stringParam } from "./common.js";
import { cache } from "../clusters/cache.js";
import { fail, normalizeMany, ok, sourcePlayer } from "../systems/commandHelpers.js";
import { forceStormHuntAcquire, getStormHuntSnapshot, readStormDebug, resetStormHuntRuntime, scanStormHuntTargets, setStormHuntSetting } from "../systems/stormHunt.js";
const CHOICES = ["nearest", "random", "player", "aggressive", "defensive", "siege"];
const TARGET_CHOICES = ["nearest", "random", "player"];
const MODE_CHOICES = ["aggressive", "defensive", "siege"];
function currentStorm(ctx) {
    return getStormHuntSnapshot(ctx.source ?? sourcePlayer(ctx.origin) ?? null);
}
function fmtPos(pos) {
    return pos ? `${Math.floor(pos.x)} ${Math.floor(pos.y)} ${Math.floor(pos.z)}` : "none";
}
function fmtTarget(target) {
    if (!target)
        return "none";
    return `${target.targetType ?? target.kind ?? "target"}:${target.entity?.name ?? target.entityId ?? target.reason ?? "unknown"}`;
}
function chooseRandomPlayer(snapshot) {
    const scan = scanStormHuntTargets(snapshot?.storm ?? null);
    const accepted = new Set((scan?.players ?? []).filter((p) => p.accepted).map((p) => p.id));
    const candidates = (cache.players || []).filter((p) => p?.isValid && accepted.has(p.id) && p.typeId === "minecraft:player");
    if (!candidates.length)
        return null;
    return candidates[Math.floor(Math.random() * candidates.length)] ?? null;
}
function setForcedPlayer(player) {
    return setStormHuntSetting("forced_player", player?.id ?? "");
}
export default commandGroup({
    group: "stormhunt",
    description: "Wither Storm hunt controls",
    permissionLevel: ADMIN,
    parameters: [
        stringParam("value", true),
        enumParam("choice", "decayed:stormhunt_choice", CHOICES, true),
        playerParam("player", true),
        stringParam("key", true),
    ],
    commands: {
        enable: {
            description: "Enable storm hunt",
            run() {
                setStormHuntSetting("enabled", true);
                forceStormHuntAcquire();
                return ok("§aStorm hunt enabled.");
            },
        },
        disable: {
            description: "Disable storm hunt",
            run() {
                setStormHuntSetting("enabled", false);
                return ok("§cStorm hunt disabled.");
            },
        },
        status: {
            description: "Report current hunt state",
            run(ctx) {
                const snap = currentStorm(ctx);
                if (!snap)
                    return fail("§cNo valid storm found.");
                return ok([
                    `§7[StormHunt] storm=${snap.storm.id.slice(0, 8)} mode=${snap.mode} ai=${snap.aiMode} enabled=${snap.huntRuntime.enabled ? "true" : "false"}`,
                    `§7target=${fmtTarget(snap.target)} dist=${snap.targetDist < 0 ? "none" : Math.floor(snap.targetDist)} chase=${Math.floor(snap.chaseRemaining / 20)}s`,
                    `§7storm_pos=${fmtPos(snap.stormPos)} target_pos=${fmtPos(snap.targetPos)}`,
                ].join("\n"));
            },
        },
        target: {
            description: "Choose a hunt target",
            run(ctx) {
                const snap = currentStorm(ctx);
                if (!snap)
                    return fail("§cNo valid storm found.");
                const choice = String(ctx.args.choice ?? "nearest").trim().toLowerCase();
                if (!TARGET_CHOICES.includes(choice))
                    return fail("§cTarget must be nearest, random, or player.");
                if (choice === "nearest") {
                    setForcedPlayer(null);
                    forceStormHuntAcquire();
                    return ok("§aStorm hunt returned to nearest-target mode.");
                }
                if (choice === "random") {
                    const player = chooseRandomPlayer(snap);
                    if (!player)
                        return fail("§cNo random target available.");
                    setForcedPlayer(player);
                    forceStormHuntAcquire();
                    return ok(`§aStorm hunt forced to random player ${player.name}.`);
                }
                const picked = normalizeMany(ctx.args.player)[0] ?? null;
                if (!picked?.isValid)
                    return fail("§cPick a valid player.");
                setForcedPlayer(picked);
                forceStormHuntAcquire();
                return ok(`§aStorm hunt forced to player ${picked.name}.`);
            },
        },
        radius: {
            description: "Set hunt radius",
            run(ctx) {
                const n = Number(ctx.args.value);
                if (!Number.isFinite(n))
                    return fail("§cRadius requires a number.");
                setStormHuntSetting("hunt_radius", n);
                return ok(`§aHunt radius set to ${Math.max(1, n)}.`);
            },
        },
        cooldown: {
            description: "Set target timeout",
            run(ctx) {
                const n = Number(ctx.args.value);
                if (!Number.isFinite(n))
                    return fail("§cCooldown requires a number.");
                setStormHuntSetting("target_timeout", n);
                return ok(`§aTarget timeout set to ${Math.max(1, Math.floor(n))} ticks.`);
            },
        },
        searchdistance: {
            description: "Set search distance",
            run(ctx) {
                const n = Number(ctx.args.value);
                if (!Number.isFinite(n))
                    return fail("§cSearch distance requires a number.");
                setStormHuntSetting("search_distance", n);
                return ok(`§aSearch distance set to ${Math.max(1, n)}.`);
            },
        },
        forgettarget: {
            description: "Clear forced target state",
            run() {
                setForcedPlayer(null);
                forceStormHuntAcquire();
                return ok("§aHunt target override cleared.");
            },
        },
        reset: {
            description: "Reset hunt runtime state",
            run() {
                resetStormHuntRuntime();
                return ok("§aStorm hunt runtime reset.");
            },
        },
        forceacquire: {
            description: "Force an immediate reacquire",
            run() {
                forceStormHuntAcquire();
                return ok("§aStorm hunt forced to reacquire its target.");
            },
        },
        forceplayer: {
            description: "Force a specific player target",
            run(ctx) {
                const picked = normalizeMany(ctx.args.player)[0] ?? null;
                if (!picked?.isValid)
                    return fail("§cPick a valid player.");
                setForcedPlayer(picked);
                forceStormHuntAcquire();
                return ok(`§aStorm hunt forced to player ${picked.name}.`);
            },
        },
        mode: {
            description: "Set hunt mode",
            run(ctx) {
                const choice = String(ctx.args.choice ?? "").trim().toLowerCase();
                if (!MODE_CHOICES.includes(choice))
                    return fail("§cMode must be aggressive, defensive, or siege.");
                setStormHuntSetting("mode", choice);
                forceStormHuntAcquire();
                return ok(`§aStorm hunt mode set to ${choice}.`);
            },
        },
        debug: {
            description: "Show detailed hunt diagnostics",
            run(ctx) {
                const p = sourcePlayer(ctx.origin);
                if (!p)
                    return fail("§cDebug commands require a player origin.");
                readStormDebug(p, true);
                return ok("§7Storm hunt debug sent to chat.");
            },
        },
        scan: {
            description: "Show nearby candidate scan results",
            run(ctx) {
                const data = scanStormHuntTargets(ctx.source ?? sourcePlayer(ctx.origin) ?? null);
                if (!data)
                    return fail("§cNo valid storm found.");
                const lines = [
                    `§7[StormScan] storm=${data.snapshot.storm.id.slice(0, 8)} mode=${data.snapshot.mode} ai=${data.snapshot.aiMode}`,
                    `§7players=${data.players.length} nodes=${data.nodes.length} radius=${Math.floor(data.snapshot.huntRuntime.huntRadius)} search=${Math.floor(data.snapshot.huntRuntime.searchDistance)}`,
                ];
                for (const player of data.players.slice(0, 12)) {
                    lines.push(`§7P ${player.name} d=${player.distance} noise=${player.noise} amulet=${player.amulet ? "y" : "n"} ${player.accepted ? "accept" : player.reasons.join(",")}`);
                }
                for (const node of data.nodes.slice(0, 12)) {
                    lines.push(`§7N ${node.kind} d=${node.distance} v=${node.vertical} noise=${node.noise} ${node.accepted ? "accept" : node.reasons.join(",")}`);
                }
                return ok(lines.join("\n"));
            },
        },
        set: {
            description: "Set a hunt tuning value",
            run(ctx) {
                const key = String(ctx.args.key ?? "").trim();
                const value = String(ctx.args.value ?? "").trim();
                if (!key)
                    return fail("§cUsage: /decayed:stormhunt set <key> <value>");
                if (!setStormHuntSetting(key, value))
                    return fail(`§cUnknown hunt setting: ${key}`);
                forceStormHuntAcquire();
                return ok(`§aSet ${key} = ${value}.`);
            },
        },
    },
});
