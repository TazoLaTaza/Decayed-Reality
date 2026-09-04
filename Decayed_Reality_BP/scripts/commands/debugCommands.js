import { system } from "@minecraft/server";
import { ADMIN, commandGroup } from "./common.js";
import { fail, getStorms, ok, sourcePlayer } from "../systems/commandHelpers.js";
import { clearStormDebugMode, setStormDebugOverlay } from "../systems/stormHunt.js";
export default commandGroup({
    group: "stormdebug",
    description: "Wither Storm overlay controls",
    permissionLevel: ADMIN,
    parameters: [],
    commands: {
        on: {
            description: "Enable the Wither Storm debug overlay",
            run(ctx) {
                const p = sourcePlayer(ctx.origin);
                if (!p)
                    return fail("§cDebug commands require a player origin.");
                return ok(`§aStorm debug overlay ${setStormDebugOverlay(p, true) ? "ON" : "OFF"}.`);
            },
        },
        off: {
            description: "Disable the Wither Storm debug overlay",
            run(ctx) {
                const p = sourcePlayer(ctx.origin);
                if (!p)
                    return fail("§cDebug commands require a player origin.");
                return ok(`§aStorm debug overlay ${setStormDebugOverlay(p, false) ? "ON" : "OFF"}.`);
            },
        },
        toggle: {
            description: "Toggle the Wither Storm debug overlay",
            run(ctx) {
                const p = sourcePlayer(ctx.origin);
                if (!p)
                    return fail("§cDebug commands require a player origin.");
                return ok(`§aStorm debug overlay ${setStormDebugOverlay(p, !p.hasTag("storm_debug_overlay")) ? "ON" : "OFF"}.`);
            },
        },
        clear: {
            description: "Clear forced debug modes",
            run(ctx) {
                const p = sourcePlayer(ctx.origin);
                if (!p)
                    return fail("§cDebug commands require a player origin.");
                const count = clearStormDebugMode(p);
                setStormDebugOverlay(p, false);
                return ok(`§aCleared debug mode on ${count} storm(s) and disabled overlay.`);
            },
        },
        performance: {
            description: "Print a small storm performance summary",
            run() {
                return ok(`§7[StormPerf] storms=${getStorms().length} tick=${system.currentTick}`);
            },
        },
    },
});
