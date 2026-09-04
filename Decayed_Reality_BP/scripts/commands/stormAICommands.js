import { reportCaughtError } from "../core/diagnostics.js";
import { ADMIN, commandGroup, entityParam, enumParam, floatParam } from "./common.js";
import { fail, ok, selectStorms } from "../systems/commandHelpers.js";
import { StormAI } from "../systems/stormAI.js";
const MODES = ["aggressive", "defensive", "siege", "passive"];
const ACTION_ID = { aggressive: 0, defensive: 1, siege: 2, passive: 1 };
export default commandGroup({
    group: "stormai",
    description: "Wither Storm AI controls",
    permissionLevel: ADMIN,
    parameters: [
        enumParam("mode", "decayed:stormai_mode", MODES, true),
        enumParam("target", "decayed:storm_target", ["nearest", "all", "selected"], true),
        entityParam("entity", true),
        floatParam("amount", true),
    ],
    commands: {
        state: {
            description: "Report StormAI runtime state",
            run() {
                return ok(`§7[StormAI] alertness=${Number(StormAI.alertness ?? 0).toFixed(2)}`);
            },
        },
        alertness: {
            description: "Set global StormAI alertness",
            run(ctx) {
                const n = Number(ctx.args.amount);
                if (!Number.isFinite(n))
                    return fail("§cAlertness requires a number.");
                StormAI.alertness = Math.max(0, Math.min(4, n));
                return ok(`§aStormAI alertness set to ${StormAI.alertness.toFixed(2)}.`);
            },
        },
        mode: {
            description: "Force a StormAI action on selected storms",
            run(ctx) {
                const mode = String(ctx.args.mode ?? "").trim().toLowerCase();
                const target = String(ctx.args.target ?? "nearest").trim().toLowerCase();
                if (!MODES.includes(mode))
                    return fail("§cMode must be aggressive, defensive, siege, or passive.");
                const storms = selectStorms(ctx.origin, target || "nearest", ctx.args.entity);
                if (!storms.length)
                    return fail("§cNo valid storm found.");
                let n = 0;
                for (const s of storms)
                    try {
                        s.setDynamicProperty("q_last_action", ACTION_ID[mode]);
                        n++;
                    }
                    catch (error) {
                        reportCaughtError("commands/stormAICommands", "s.setDynamicProperty(\"q_last_action\", ACTION_ID[mode]); n++; at source line 43", error);
                    }
                return ok(`§aForced StormAI ${mode} on ${n} storm(s).`);
            },
        },
        cooldown: {
            description: "Report StormAI cooldown tuning",
            run() {
                return ok("§aCooldown tuning is config-backed; no live scalar is exposed by StormAI yet.");
            },
        },
        reset: {
            description: "Reset StormAI runtime state",
            run() {
                StormAI.alertness = 0;
                try {
                    StormAI.sessionData?.clear?.();
                }
                catch (error) {
                    reportCaughtError("commands/stormAICommands", "StormAI.sessionData?.clear?.(); at source line 57", error);
                }
                return ok("§aStormAI runtime state reset.");
            },
        },
    },
});
