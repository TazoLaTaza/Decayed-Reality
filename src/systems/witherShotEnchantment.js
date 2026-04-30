import { world, system } from "@minecraft/server";
import { enchantmentManager } from "mirage-framework/template/enchantment/EnchantmentLib";

// Register the enchantment
enchantmentManager.register("decayed:wither_shot", {
    name: "Wither Shot",
    appliesTo: ["bow"],
    maxLevel: 1
});

// Track arrows that have the wither_shot enchantment
const witherShotIds = new Set();

// Hook when a projectile is spawned
world.afterEvents.entitySpawn.subscribe((ev) => {
    const { entity } = ev;
    
    // Check if it's a projectile (like an arrow)
    if (entity.typeId === "minecraft:arrow") {
        // Find the player who likely shot it
        const players = entity.dimension.getPlayers({ location: entity.location, maxDistance: 3 });
        if (players.length > 0) {
            const player = players[0];
            try {
                const equippable = player.getComponent("minecraft:equippable");
                const mainHand = equippable?.getEquipment("Mainhand");
                
                // If they shot a bow
                if (mainHand && mainHand.typeId.includes("bow")) {
                    const enchants = enchantmentManager.getEnchantments(mainHand);
                    // If the bow has Wither Shot
                    if (enchants["decayed:wither_shot"]) {
                        // We add a tag so we can track it and apply effects
                        try {
                            entity.addTag("wither_shot");
                            witherShotIds.add(entity.id);
                        } catch {}
                    }
                }
            } catch (e) {
                // Ignore enchant check errors
            }
        }
    }
});

// Hook projectile impact logic
function handleWitherShotImpact(ev) {
    let isWitherShot = false;
    let projId = null;

    try {
        if (ev.projectile) {
            projId = ev.projectile.id;
            if (ev.projectile.isValid && ev.projectile.hasTag("wither_shot")) {
                isWitherShot = true;
            } else if (witherShotIds.has(projId)) {
                isWitherShot = true;
            }
        }
    } catch {}

    // Fallback: If projectile is immediately destroyed on hit, check if the shooter currently holds a wither_shot bow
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
        } catch {}
    }

    if (!isWitherShot) return;

    // Cleanup memory
    if (projId) witherShotIds.delete(projId);
    if (witherShotIds.size > 200) witherShotIds.clear();

    const dim = ev.dimension;
    const loc = ev.location;

    try {
        // 1. Play wither explosion sound
        dim.playSound("random.explode", loc);

        // 2. Spawn exact particles from the flaming wither skull
        try { dim.spawnParticle("decayed:skull_smoke", loc); } catch(e){}
        try { dim.spawnParticle("decayed:explosion_flash", loc); } catch(e){}
        try { dim.spawnParticle("decayed:fire_fog", loc); } catch(e){}
        try { dim.spawnParticle("decayed:explosion_sparks", loc); } catch(e){}
        try { dim.spawnParticle("decayed:falling_sparks", loc); } catch(e){}
        try { dim.spawnParticle("decayed:skull_explosion", loc); } catch(e){}
        
        // 3. Cause an explosion similar to a wither skull
        dim.createExplosion(loc, 1.5, { 
            causesFire: true, 
            breaksBlocks: true, 
            source: ev.source 
        });

        // 4. Apply Wither to nearby entities
        const nearby = dim.getEntities({ location: loc, maxDistance: 3.5 });
        for (const entity of nearby) {
            if (entity.id !== ev.source?.id) { 
                try {
                    entity.addEffect("wither", 60, { amplifier: 1 }); // 3 seconds
                } catch(e) {}
            }
        }
    } catch (e) {
        // Fallback error handling
    }
}

world.afterEvents.projectileHitBlock.subscribe((ev) => {
    handleWitherShotImpact(ev);
});

world.afterEvents.projectileHitEntity.subscribe((ev) => {
    handleWitherShotImpact(ev);
});
