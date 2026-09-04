import { reportCaughtError } from "../core/diagnostics.js";
import { ADMIN, commandGroup, floatParam } from "./common.js";
import { fail, getClusters, ok, removeEntity, sourcePlayer } from "../systems/commandHelpers.js";
export default commandGroup({
    group: "clusters",
    description: "Wither Storm cluster controls",
    permissionLevel: ADMIN,
    parameters: [
        floatParam("count", true),
    ],
    commands: {
        spawn: {
            description: "Spawn a batch of clusters",
            run(ctx) {
                const p = sourcePlayer(ctx.origin);
                const dim = p?.dimension ?? ctx.origin?.sourceEntity?.dimension;
                if (!dim)
                    return fail("§cCluster command needs a world origin.");
                const n = Math.max(1, Math.min(64, Math.floor(Number(ctx.args.count || 1))));
                let made = 0;
                const base = p?.location ?? ctx.origin?.sourceEntity?.location;
                for (let i = 0; i < n; i++) {
                    try {
                        dim.spawnEntity("decayed:cluster", { x: base.x + (Math.random() - 0.5) * 6, y: base.y + 2 + Math.random() * 4, z: base.z + (Math.random() - 0.5) * 6 });
                        made++;
                    }
                    catch (error) {
                        reportCaughtError("commands/clusterCommands", "dim.spawnEntity(\"decayed:cluster\", { x: base.x + (Math.random() - 0.5) * 6, y: base.y + 2 + Math.random() * 4, z: base.z + (Math.random() -  at source line 25", error);
                    }
                }
                return ok(`§aSpawned ${made} cluster(s).`);
            },
        },
        clear: {
            description: "Remove loaded clusters",
            run(ctx) {
                const p = sourcePlayer(ctx.origin);
                const dim = p?.dimension ?? ctx.origin?.sourceEntity?.dimension;
                if (!dim)
                    return fail("§cCluster command needs a world origin.");
                let removed = 0;
                for (const c of getClusters(dim))
                    if (removeEntity(c))
                        removed++;
                return ok(`§aRemoved ${removed} cluster(s) in this dimension.`);
            },
        },
        debug: {
            description: "Print cluster counts",
            run(ctx) {
                const p = sourcePlayer(ctx.origin);
                const dim = p?.dimension ?? ctx.origin?.sourceEntity?.dimension;
                if (!dim)
                    return fail("§cCluster command needs a world origin.");
                return ok(`§7[Clusters] loaded=${getClusters().length} dim=${getClusters(dim).length}`);
            },
        },
        pull: {
            description: "Report cluster pull tuning",
            run() {
                return ok("§aCluster pull tuning is live through the TypeScript cluster configuration.");
            },
        },
    },
});
