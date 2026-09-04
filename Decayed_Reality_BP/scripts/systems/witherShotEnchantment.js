import { reportCaughtError } from "../core/diagnostics.js";
import { world } from "@minecraft/server";
import { enchantmentManager } from "../EnchantmentLib.js";
enchantmentManager.register("decayed:wither_shot", {
    name: "Wither Shot",
    appliesTo: ["bow"],
    maxLevel: 1
});
const witherShotIds = new Set();
world.afterEvents.entitySpawn.subscribe((ev) => {
    const { entity } = ev;
    if (entity.typeId === "minecraft:arrow") {
        const players = entity.dimension.getPlayers({ location: entity.location, maxDistance: 3 });
        if (players.length > 0) {
            const player = players[0];
            try {
                const equippable = player.getComponent("minecraft:equippable");
                const mainHand = equippable?.getEquipment("Mainhand");
                if (mainHand && mainHand.typeId.includes("bow")) {
                    const enchants = enchantmentManager.getEnchantments(mainHand);
                    if (enchants["decayed:wither_shot"]) {
                        try {
                            entity.addTag("wither_shot");
                            witherShotIds.add(entity.id);
                        }
                        catch (error) {
                            reportCaughtError("systems/witherShotEnchantment", "entity.addTag(\"wither_shot\"); witherShotIds.add(entity.id); at source line 37", error);
                        }
                    }
                }
            }
            catch (e) {
                reportCaughtError("systems/witherShotEnchantment", "const equippable = player.getComponent(\"minecraft:equippable\"); const mainHand = equippable?.getEquipment(\"Mainhand\"); // If they shot a bow at source line 40", e);
            }
        }
    }
});
function handleWitherShotImpact(ev) {
    let isWitherShot = false;
    let projId = null;
    try {
        if (ev.projectile) {
            projId = ev.projectile.id;
            if (ev.projectile.isValid && ev.projectile.hasTag("wither_shot")) {
                isWitherShot = true;
            }
            else if (witherShotIds.has(projId)) {
                isWitherShot = true;
            }
        }
    }
    catch (error) {
        reportCaughtError("systems/witherShotEnchantment", "if (ev.projectile) { projId = ev.projectile.id; if (ev.projectile.isValid && ev.projectile.hasTag(\"wither_shot\")) { isWitherShot = true; } e at source line 61", error);
    }
    if (!isWitherShot && ev.source && ev.source.typeId === "minecraft:player") {
        try {
            const equippable = ev.source.getComponent("minecraft:equippable");
            const mainHand = equippable?.getEquipment("Mainhand");
            if (mainHand && mainHand.typeId.includes("bow")) {
                const enchants = enchantmentManager.getEnchantments(mainHand);
                if (enchants["decayed:wither_shot"]) {
                    isWitherShot = true;
                }
            }
        }
        catch (error) {
            reportCaughtError("systems/witherShotEnchantment", "const equippable = ev.source.getComponent(\"minecraft:equippable\"); const mainHand = equippable?.getEquipment(\"Mainhand\"); if (mainHand && ma at source line 74", error);
        }
    }
    if (!isWitherShot)
        return;
    if (projId)
        witherShotIds.delete(projId);
    if (witherShotIds.size > 200)
        witherShotIds.clear();
    const dim = ev.dimension;
    const loc = ev.location;
    try {
        dim.playSound("random.explode", loc);
        try {
            dim.spawnParticle("decayed:skull_smoke", loc);
        }
        catch (e) {
            reportCaughtError("systems/witherShotEnchantment", "dim.spawnParticle(\"decayed:skull_smoke\", loc); at source line 91", e);
        }
        try {
            dim.spawnParticle("decayed:explosion_flash", loc);
        }
        catch (e) {
            reportCaughtError("systems/witherShotEnchantment", "dim.spawnParticle(\"decayed:explosion_flash\", loc); at source line 92", e);
        }
        try {
            dim.spawnParticle("decayed:fire_fog", loc);
        }
        catch (e) {
            reportCaughtError("systems/witherShotEnchantment", "dim.spawnParticle(\"decayed:fire_fog\", loc); at source line 93", e);
        }
        try {
            dim.spawnParticle("decayed:explosion_sparks", loc);
        }
        catch (e) {
            reportCaughtError("systems/witherShotEnchantment", "dim.spawnParticle(\"decayed:explosion_sparks\", loc); at source line 94", e);
        }
        try {
            dim.spawnParticle("decayed:falling_sparks", loc);
        }
        catch (e) {
            reportCaughtError("systems/witherShotEnchantment", "dim.spawnParticle(\"decayed:falling_sparks\", loc); at source line 95", e);
        }
        try {
            dim.spawnParticle("decayed:skull_explosion", loc);
        }
        catch (e) {
            reportCaughtError("systems/witherShotEnchantment", "dim.spawnParticle(\"decayed:skull_explosion\", loc); at source line 96", e);
        }
        dim.createExplosion(loc, 1.5, {
            causesFire: true,
            breaksBlocks: true,
            source: ev.source
        });
        const nearby = dim.getEntities({ location: loc, maxDistance: 3.5 });
        for (const entity of nearby) {
            if (entity.id !== ev.source?.id) {
                try {
                    entity.addEffect("wither", 60, { amplifier: 1 });
                }
                catch (e) {
                    reportCaughtError("systems/witherShotEnchantment", "entity.addEffect(\"wither\", 60, { amplifier: 1 }); // 3 seconds at source line 111", e);
                }
            }
        }
    }
    catch (e) {
        reportCaughtError("systems/witherShotEnchantment", "// 1. Play wither explosion sound dim.playSound(\"random.explode\", loc); // 2. Spawn exact particles from the flaming wither skull try { dim. at source line 114", e);
    }
}
world.afterEvents.projectileHitBlock.subscribe((ev) => {
    handleWitherShotImpact(ev);
});
world.afterEvents.projectileHitEntity.subscribe((ev) => {
    handleWitherShotImpact(ev);
});
