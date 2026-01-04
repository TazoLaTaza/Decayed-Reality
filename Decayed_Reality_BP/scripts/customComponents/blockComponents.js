import { world } from "@minecraft/server";
import { jukeboxManager } from "../jukebox/jukeboxManager";
const fireTimers = new Map();
const blockComponents = [
    {
        id: "moremusicdiscs:jukebox",
        data: {
            onPlayerInteract: data => {
                jukeboxManager.interactWithJukebox(data.block, data.player);
            },
            onPlayerDestroy: data => {
                jukeboxManager.breakJukebox(data);
            }
            //onPlace: data => { }
        }
    },
    {
    id: "decayed:redstone_heart",
    data: {
        onTick(event) {
            try {
                const block = event.block;
                const dim = block.dimension;

                const cx = block.location.x;
                const cy = block.location.y;
                const cz = block.location.z;

                // ===============================
                // HELPERS
                // ===============================
                const check = (type, x, y, z) => {
                    const b = dim.getBlock({ x, y, z });
                    return b && b.typeId === type;
                };

                // ===============================
                // PISTON CHECKS
                // ===============================
                const pistons = [
                    [-2, 0,  3], [-2, 0, -3], [-2,  3, 0], [-2, -3, 0],
                    [ 2, 0,  3], [ 2, 0, -3], [ 2,  3, 0], [ 2, -3, 0],
                    [ 3, 0, -2], [-3, 0, -2], [ 0, 3, -2], [ 0,-3, -2],
                    [ 3, 0,  2], [-3, 0,  2], [ 0, 3,  2], [ 0,-3,  2],
                ];

                for (const [dx, dy, dz] of pistons) {
                    if (!check("minecraft:sticky_piston", cx + dx, cy + dy, cz + dz)) {
                        return;
                    }
                }

                // ===============================
                // CORE BLOCK CHECKS
                // ===============================
                const cores = [
                    [-2, 0,  1], [-2, 0, -1], [-2, -1, 0], [-2,  1, 0],
                    [ 2, 0,  1], [ 2, 0, -1], [ 2, -1, 0], [ 2,  1, 0],
                    [ 1, 0, -2], [-1, 0, -2], [ 0, 1, -2], [ 0,-1, -2],
                    [ 1, 0,  2], [-1, 0,  2], [ 0, 1,  2], [ 0,-1,  2],
                ];

                for (const [dx, dy, dz] of cores) {
                    if (!check("decayed:crafting_table_items", cx + dx, cy + dy, cz + dz)) {
                        return;
                    }
                }

                // ===============================
                // RITUAL SUCCESS
                // ===============================
                dim.spawnEntity("decayed:unreal", {
                    x: cx + 0.5,
                    y: cy + 0.5,
                    z: cz + 0.5
                });

                // Consume the heart
                block.setType("minecraft:air");

                // Feedback
                dim.runCommandAsync(
                    `playsound beacon.deactivate @a ${cx} ${cy} ${cz} 1 0.6`
                );

            } catch (e) {
                console.warn("decayed:redstone_heart ritual error:", e);
            }
        }
    }
},
{
    id: "decayed:potion",
    data: {
        onPlayerInteract(event) {
            try {
                const { player, block } = event;
                if (!player || !block) return;

                const blockId = block.typeId;
                const potionGiveCommands = {

                    "decayed:ivor_command_potion": "give @s decayed:elixir",

                    "decayed:ivor_empty_potion": "give @s potion 1 0", // Water Bottle

                    // Vanilla-effect potions
                    "decayed:ivor_instan_health_potion": "give @s potion 1 21", // Healing
                    "decayed:ivor_invisibility_potion": "give @s potion 1 7",   // Invisibility
                    "decayed:ivor_poison_potion": "give @s potion 1 25",        // Poison
                    "decayed:ivor_regeneration_potion": "give @s potion 1 28",  // Regeneration
                    "decayed:ivor_slowfall_potion": "give @s potion 1 40",      // Slow Falling
                    "decayed:ivor_speed_potion": "give @s potion 1 14"          // Swiftness
                };

                const cmd = potionGiveCommands[blockId];
                if (!cmd) return; // 

                block.setType("minecraft:air");
                player.runCommandAsync(cmd);

            } catch (err) {
                console.warn("Potion component error:", err);
            }
        }
    }
},

    {
        id: "decayed:fire",
        data: {
            onTick: data => {
                const entities = data.block.dimension.getEntitiesAtBlockLocation(data.block.location);
                entities.forEach(entity => {
                    if (entity.typeId === "minecraft:item") {
                        const itemId = entity.getComponent("item").itemStack.typeId;
                        if (itemId.includes("ancient_debris") ||
                            itemId.includes("netherite"))
                            return; // Items that can't be removed by fire
                        entity.remove();
                        return;
                    }
                    entity.setOnFire(7);
                });
            }
        }
    },
{
    id: "decayed:explosive_destroy",
    data: {
        onPlayerDestroy(event) {
            try {
                const block = event.block;
                const dim = block.dimension;

                const x = block.location.x + 0.5;
                const y = block.location.y + 0.5;
                const z = block.location.z + 0.5;

                // --- PARTICLES ---
                dim.spawnParticle("decayed:fbomb_smoke_spawn_small", { x, y, z });
                dim.spawnParticle("decayed:command_block_shockwave", { x, y, z });

                // --- CAMERA SHAKE ---
                dim.runCommandAsync(
                    `camerashake add @a[r=10] 0.3 2 positional`
                );

                // --- SOUND ---
                dim.runCommandAsync(
                    `playsound block.command_block_death @a ${x} ${y} ${z} 1 1`
                );

            } catch (e) {
                console.warn("decayed:explosive_destroy error:", e);
            }
        }
    }
},
{
    id:"decayed:burned_storm_flesh",
    data: {
        onTick(event) {
            try {
                const block = event.block;
                const dim = block.dimension;

                const x = block.location.x;
                const y = block.location.y;
                const z = block.location.z;

                const key = `${x},${y},${z}`;

                // -------- TIMER UPDATE --------
                let timer = fireTimers.get(key) ?? 0;
                timer++;
                fireTimers.set(key, timer);


                // -------- RANDOM PARTICLE (10% chance per tick) --------
                if (Math.random() < 0.03) {
                    dim.spawnParticle("decayed:burned_meat", {
                        x: x + 0.5,
                        y: y + 0.7,
                        z: z + 0.5
                    });
                }

            } catch (e) {
                console.warn("decayed:fire_behavior error:", e);
            }
        }
    }
},
{
    id: "decayed:fire_behavior",
    data: {
        onTick(event) {
            try {
                const block = event.block;
                const dim = block.dimension;

                const x = block.location.x;
                const y = block.location.y;
                const z = block.location.z;

                const key = `${x},${y},${z}`;

                // Block below check
                const below = dim.getBlock({ x, y: y - 1, z });

                if (!below || below.typeId === "minecraft:air") {
                    fireTimers.delete(key);
                    block.setType("minecraft:air");
                    return;
                }

                // -------- TIMER UPDATE --------
                let timer = fireTimers.get(key) ?? 0;
                timer++;
                fireTimers.set(key, timer);

                // -------- RANDOM EXTINGUISH (20–30 ticks) --------
                const lifetime = 20 + Math.floor(Math.random() * 11); // 20–30

                if (timer >= lifetime) {
                    fireTimers.delete(key);
                    block.setType("minecraft:air");
                    return;
                }

                // -------- RANDOM PARTICLE (10% chance per tick) --------
                if (Math.random() < 0.10) {
                    dim.spawnParticle("decayed:fire_smoke", {
                        x: x + 0.5,
                        y: y + 0.7,
                        z: z + 0.5
                    });
                }

                // -------- RANDOM SOUND (3% chance per tick ≈ 1.5s average) --------
                if (Math.random() < 0.03) {
                    dim.runCommandAsync(
                        `playsound fire.fire @a ${x + 0.5} ${y + 0.7} ${z + 0.5} 1 1`
                    );
                }

            } catch (e) {
                console.warn("decayed:fire_behavior error:", e);
            }
        }
    }
}
];
world.beforeEvents.worldInitialize.subscribe((data) => {
    for (const comp of blockComponents) {
        data.blockComponentRegistry.registerCustomComponent(comp.id, comp.data);
    }
});
