import { countRuntimeOperation } from "../core/RuntimePerformance.js";
import { profileBlockComponent, profileCallback } from "../core/RuntimePerformance.js";
import { system } from "@minecraft/server";
import type { BlockCustomComponent } from "@minecraft/server";
import { jukeboxManager } from "../jukebox/jukeboxManager.js";
import { reportCaughtError } from "../core/diagnostics.js";
const fireTimers=new Map<string,number>();
const blockComponents:Array<{id:string;data:BlockCustomComponent}> = [
    {
        id: "moremusicdiscs:jukebox",
        data: {
            onPlayerInteract: data => {
                jukeboxManager.interactWithJukebox(data.block, data.player);
            },
            onPlayerBreak:data=>{
                jukeboxManager.breakJukebox({...data,destroyedBlockPermutation:data.brokenBlockPermutation});
            }
            //onPlace: data => { }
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

                dim.runCommand(
                    `execute positioned ${cx} ${cy} ${cz} run function redstone_heart_function`
                );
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
                    const potionGiveCommands:Record<string,string> = {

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
                    player.runCommand(cmd);

                } catch (err) {
                    reportCaughtError("customComponents/blockComponents","dispense Ivor potion",err,{level:"error"});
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
                        const item=entity.getComponent("minecraft:item");if(!item)return;
                        const itemId=item.itemStack.typeId;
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
            onPlayerBreak(event) {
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
                    dim.runCommand(
                        `camerashake add @a[r=10] 0.3 2 positional`
                    );

                    // --- SOUND ---
                    dim.runCommand(
                        `playsound block.command_block_death @a ${x} ${y} ${z} 1 1`
                    );

                } catch (e) {
                    reportCaughtError("customComponents/blockComponents","run explosive-destroy component",e,{level:"error"});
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
                    reportCaughtError("customComponents/blockComponents","tick burned-storm-flesh component",e,{level:"error"});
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
                    const below = (countRuntimeOperation("blockQueries"),dim.getBlock({ x, y: y - 1, z }));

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
                        dim.runCommand(
                            `playsound fire.fire @a ${x + 0.5} ${y + 0.7} ${z + 0.5} 1 1`
                        );
                    }

                } catch (e) {
                    reportCaughtError("customComponents/blockComponents","tick fire-behavior component",e,{level:"error"});
                }
            }
        }
    }
];
system.beforeEvents.startup.subscribe(profileCallback("customComponents/blockComponents/event:StartupBeforeEventSignal",(data) => {
    for (const comp of blockComponents) {
        data.blockComponentRegistry.registerCustomComponent(comp.id, profileBlockComponent("customComponents/blockComponents/block",comp.data));
    }
}));
