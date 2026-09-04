import { system } from "@minecraft/server";
import { jukeboxManager } from "../jukebox/jukeboxManager.js";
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
        }
    },
    {
        id: "decayed:redstone_heart",
        data: {
            onTick(event) {
                const block = event.block;
                const dim = block.dimension;
                const cx = block.location.x;
                const cy = block.location.y;
                const cz = block.location.z;
                dim.runCommand(`execute positioned ${cx} ${cy} ${cz} run function redstone_heart_function`);
            }
        }
    },
    {
        id: "decayed:potion",
        data: {
            onPlayerInteract(event) {
                try {
                    const { player, block } = event;
                    if (!player || !block)
                        return;
                    const blockId = block.typeId;
                    const potionGiveCommands = {
                        "decayed:ivor_command_potion": "give @s decayed:elixir",
                        "decayed:ivor_empty_potion": "give @s potion 1 0",
                        "decayed:ivor_instan_health_potion": "give @s potion 1 21",
                        "decayed:ivor_invisibility_potion": "give @s potion 1 7",
                        "decayed:ivor_poison_potion": "give @s potion 1 25",
                        "decayed:ivor_regeneration_potion": "give @s potion 1 28",
                        "decayed:ivor_slowfall_potion": "give @s potion 1 40",
                        "decayed:ivor_speed_potion": "give @s potion 1 14"
                    };
                    const cmd = potionGiveCommands[blockId];
                    if (!cmd)
                        return;
                    block.setType("minecraft:air");
                    player.runCommand(cmd);
                }
                catch (err) {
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
                            return;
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
                    dim.spawnParticle("decayed:fbomb_smoke_spawn_small", { x, y, z });
                    dim.spawnParticle("decayed:command_block_shockwave", { x, y, z });
                    dim.runCommand(`camerashake add @a[r=10] 0.3 2 positional`);
                    dim.runCommand(`playsound block.command_block_death @a ${x} ${y} ${z} 1 1`);
                }
                catch (e) {
                    console.warn("decayed:explosive_destroy error:", e);
                }
            }
        }
    },
    {
        id: "decayed:burned_storm_flesh",
        data: {
            onTick(event) {
                try {
                    const block = event.block;
                    const dim = block.dimension;
                    const x = block.location.x;
                    const y = block.location.y;
                    const z = block.location.z;
                    const key = `${x},${y},${z}`;
                    let timer = fireTimers.get(key) ?? 0;
                    timer++;
                    fireTimers.set(key, timer);
                    if (Math.random() < 0.03) {
                        dim.spawnParticle("decayed:burned_meat", {
                            x: x + 0.5,
                            y: y + 0.7,
                            z: z + 0.5
                        });
                    }
                }
                catch (e) {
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
                    const below = dim.getBlock({ x, y: y - 1, z });
                    if (!below || below.typeId === "minecraft:air") {
                        fireTimers.delete(key);
                        block.setType("minecraft:air");
                        return;
                    }
                    let timer = fireTimers.get(key) ?? 0;
                    timer++;
                    fireTimers.set(key, timer);
                    const lifetime = 20 + Math.floor(Math.random() * 11);
                    if (timer >= lifetime) {
                        fireTimers.delete(key);
                        block.setType("minecraft:air");
                        return;
                    }
                    if (Math.random() < 0.10) {
                        dim.spawnParticle("decayed:fire_smoke", {
                            x: x + 0.5,
                            y: y + 0.7,
                            z: z + 0.5
                        });
                    }
                    if (Math.random() < 0.03) {
                        dim.runCommand(`playsound fire.fire @a ${x + 0.5} ${y + 0.7} ${z + 0.5} 1 1`);
                    }
                }
                catch (e) {
                    console.warn("decayed:fire_behavior error:", e);
                }
            }
        }
    }
];
system.beforeEvents.startup.subscribe((data) => {
    for (const comp of blockComponents) {
        data.blockComponentRegistry.registerCustomComponent(comp.id, comp.data);
    }
});
