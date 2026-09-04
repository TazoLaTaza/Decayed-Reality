import { reportCaughtError } from "../core/diagnostics.js";
import { ADMIN, commandGroup, stringParam } from "./common.js";
import { Config } from "../customComponents/config.js";
function formatValue(value) {
    if (value === undefined)
        return "undefined";
    if (typeof value === "string")
        return JSON.stringify(value);
    if (typeof value === "number" || typeof value === "boolean")
        return String(value);
    try {
        return JSON.stringify(value);
    }
    catch (error) {
        reportCaughtError("commands/configCommands", "return JSON.stringify(value); at source line 8", error);
        return String(value);
    }
}
function parseValue(raw, current) {
    const text = String(raw ?? "").trim();
    if (typeof current === "boolean")
        return /^(1|true|on|yes)$/i.test(text);
    if (typeof current === "number") {
        const n = Number(text);
        if (Number.isFinite(n))
            return n;
        return current;
    }
    if (/^(1|0|true|false|on|off|yes|no)$/i.test(text))
        return /^(1|true|on|yes)$/i.test(text);
    const n = Number(text);
    if (text !== "" && Number.isFinite(n) && String(n) === text.replace(/\.0+$/, "").replace(/\.$/, ""))
        return n;
    return text;
}
export default commandGroup({
    group: "stormconfig",
    description: "Inspect and edit Config values",
    permissionLevel: ADMIN,
    parameters: [
        stringParam("path"),
        stringParam("value", true),
    ],
    commands: {
        get: {
            description: "Read a config value",
            run(ctx) {
                const path = String(ctx.args.path ?? "").trim();
                if (!path)
                    return ctx.fail("§cUsage: /decayed:stormconfig get <path>");
                const value = Config.get(path, undefined);
                return ctx.ok(`§7${path}§f = ${formatValue(value)}`);
            },
        },
        set: {
            description: "Write a config value",
            run(ctx) {
                const path = String(ctx.args.path ?? "").trim();
                if (!path)
                    return ctx.fail("§cUsage: /decayed:stormconfig set <path> <value>");
                const raw = ctx.args.value;
                if (raw === undefined)
                    return ctx.fail("§cMissing value.");
                const current = Config.get(path, undefined);
                const value = parseValue(raw, current);
                Config.set(path, value);
                return ctx.ok(`§aSet ${path} = ${formatValue(value)}`);
            },
        },
        reload: {
            description: "Reload the config cache",
            run(ctx) {
                Config.reload();
                return ctx.ok("§aConfig cache reloaded.");
            },
        },
    },
});
