import { system, world, EntityDamageCause } from "@minecraft/server";

const DP = "n:a39ff56c-3488-4ac6-b8c8-85f1eddbda2e";

world.afterEvents.playerDimensionChange.subscribe(({ player:p, fromDimension:f, toDimension:t }) => {
    if (f.id != "minecraft:overworld" || t.id != "minecraft:nether")
        return p.setDynamicProperty(DP, false);

    for (const e of f.getEntities({
        families: ["wither_storm_body"],
        location: { x: p.location.x * 8, y: p.location.y, z: p.location.z * 8 },
        maxDistance: 256
    })) {
        if (e.isValid) return p.setDynamicProperty(DP, true);
    }

    p.setDynamicProperty(DP, false);
});

world.afterEvents.entityDie.subscribe(({ deadEntity:e }) => {
    if (e.typeId == "minecraft:player")
        e.setDynamicProperty(DP, false);
});

system.runInterval(() => {
    for (const p of world.getPlayers()) {
        const d = p.dimension,
            b = findNearestBlock(d, p.location, 16, "minecraft:portal");

        if (
            Math.random() <= 0.67 ||
            !b ||
            p.getDynamicProperty(DP) !== true
        ) continue;

        const axis = d.getBlock(b).permutation.getState("portal_axis"),
            t = d.spawnEntity(
                "misc:tentacle_break_portal",
                axis == "z"
                    ? { x: b.x - 1, y: b.y - 1, z: b.z + 0.5 }
                    : { x: b.x, y: b.y - 1, z: b.z + 1 }
            );

        t.setRotation({ x: 0, y: axis == "z" ? 90 : 0 });

        if (d.getEntities({
            type: "misc:tentacle_break_portal",
            location: p.location,
            maxDistance: 10
        }).length)
            p.applyDamage(7, { cause: EntityDamageCause.wither });

        system.runTimeout(() => {
            p.runCommand("camerashake add @s 1 0.65 positional");
            d.setBlockType(b, "minecraft:air");
            t.runCommand("fill ~2 ~4 ~2 ~-1 ~2 ~-1 air replace obsidian");
            d.playSound("mob.wither_storm_head.hurt", t.location, { volume: 0.5 });
        }, 165);
    }
}, 300);

function findNearestBlock(dim, o, r, id) {
    for (let i = 1; i <= r; i++)
        for (let x = -i; x <= i; x++)
            for (let y = -i; y <= i; y++)
                for (let z = -i; z <= i; z++) {
                    if (Math.abs(x) != i && Math.abs(y) != i && Math.abs(z) != i) continue;

                    const p = { x: o.x + x, y: o.y + y, z: o.z + z },
                        b = dim.getBlock(p);

                    if (b?.typeId == id) return p;
                }

    return null;
}