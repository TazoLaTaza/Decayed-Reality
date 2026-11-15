import { countRuntimeOperation, setRuntimeGauge } from "../core/RuntimePerformance.js";
import { profileBlockComponent, profileCallback } from "../core/RuntimePerformance.js";
import { BlockPermutation, system } from "@minecraft/server";
import type { Block, BlockCustomComponent, Dimension, Vector3 } from "@minecraft/server";
import { scheduleInterval } from "../core/Scheduler.js";
import { jukeboxManager } from "../jukebox/jukeboxManager.js";
import { reportCaughtError } from "../core/diagnostics.js";
import {tormentedFleshVeinsComponent,fleshVeinsComponent,witheredVineComponent,rottedVineComponent} from "./fleshVeins.js";
import {solidifiedDecadenceComponent} from "../decadence/surfaceHazards.js";
import {plantSupportComponent,grassVariantsComponent} from "./connectedBlocks.js";
import {leavesSupportComponent} from "../content/leafDecay.js";
import {witheredTallGrassComponent} from "./witheredGrass.js";
type FireTimer={timer:number;dimension:Dimension;location:Vector3;typeId:string};
const fireTimers=new Map<string,FireTimer>();
const AURA_LIGHT_ID="decayed:bowels_aura_light";
let airPermutationCache:BlockPermutation|undefined;
const airPermutation=():BlockPermutation=>(airPermutationCache??=BlockPermutation.resolve("minecraft:air"));
let bowelsAuraLightChecker:((dimId:string,x:number,y:number,z:number)=>boolean)|undefined;
/** Registers the live Bowels aura light ownership predicate from systems/bowels. */
export const setBowelsAuraLightChecker=(checker:(dimId:string,x:number,y:number,z:number)=>boolean):void=>{
  bowelsAuraLightChecker=checker;
};
const cleanupOrphanedBowelsAuraLight=(block:Block):void=>{
  const {x,y,z}=block.location;
  if(bowelsAuraLightChecker?.(block.dimension.id,x,y,z))return;
  try{
    if(block.typeId===AURA_LIGHT_ID)block.setPermutation(airPermutation());
  }catch(error){
    reportCaughtError("customComponents/blockComponents","clean up orphaned bowels aura light",error,{cooldownTicks:200});
  }
};
const fireKey=(block:Block):string=>`${block.dimension.id}:${block.location.x},${block.location.y},${block.location.z}`;
const clearFire=(block:Block):void=>{fireTimers.delete(fireKey(block));setRuntimeGauge("customComponents/fire-timers","retainedEntries",fireTimers.size)};
let fireSweep:IterableIterator<[string,FireTimer]>|undefined;
scheduleInterval("customComponents/fire-timers","background",()=>{
  fireSweep??=fireTimers.entries();
  for(let i=0;i<64;i++){
    const next:IteratorResult<[string,FireTimer]>=fireSweep.next();if(next.done){fireSweep=undefined;break}
    const entry:[string,FireTimer]=next.value;
    const key:string=entry[0],state:FireTimer=entry[1];
    try{
      const block=(countRuntimeOperation("blockQueries"),state.dimension.getBlock(state.location));
      if(block&&block.typeId!==state.typeId)fireTimers.delete(key);
    }catch(error){reportCaughtError("customComponents/fire-timers","check retained fire block",error)}
  }
  setRuntimeGauge("customComponents/fire-timers","retainedEntries",fireTimers.size);
},100);
const blockComponents:Array<{id:string;data:BlockCustomComponent}> = [
    {id:"decayed:solidified_decadence",data:solidifiedDecadenceComponent},
    {id:"decayed:tall_grass",data:witheredTallGrassComponent},
    {id:"decayed:tormented_flesh_veins",data:tormentedFleshVeinsComponent},
    {id:"decayed:flesh_veins",data:fleshVeinsComponent},
    {id:"decayed:withered_vine_layer",data:witheredVineComponent},
    {id:"decayed:rotted_vine_layer",data:rottedVineComponent},
    {id:"decayed:plant_support",data:plantSupportComponent},
    {id:"decayed:leaves_support",data:leavesSupportComponent},
    {id:"decayed:grass_variants",data:grassVariantsComponent},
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
            onPlace: event=>clearFire(event.block),
            onBreak: event=>clearFire(event.block),
            onTick(event) {
                try {
                    const block = event.block;
                    const dim = block.dimension;

                    const x = block.location.x;
                    const y = block.location.y;
                    const z = block.location.z;

                    const key = fireKey(block);

                    // Block below check
                    const below = (countRuntimeOperation("blockQueries"),dim.getBlock({ x, y: y - 1, z }));

                    if (!below || below.typeId === "minecraft:air") {
                        clearFire(block);
                        block.setType("minecraft:air");
                        return;
                    }

                    // -------- TIMER UPDATE --------
                    const state=fireTimers.get(key)??{timer:0,dimension:dim,location:{x,y,z},typeId:block.typeId};
                    const timer=++state.timer;
                    fireTimers.set(key, state);
                    setRuntimeGauge("customComponents/fire-timers","retainedEntries",fireTimers.size);

                    // -------- RANDOM EXTINGUISH (20–30 ticks) --------
                    const lifetime = 20 + Math.floor(Math.random() * 11); // 20–30

                    if (timer >= lifetime) {
                        clearFire(block);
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
    },
    {
        id: "decayed:bowels_aura_light_cleanup",
        data: {
            onTick(event) {
                cleanupOrphanedBowelsAuraLight(event.block);
            },
            onRandomTick(event) {
                cleanupOrphanedBowelsAuraLight(event.block);
            }
        }
    }
];
system.beforeEvents.startup.subscribe(profileCallback("customComponents/blockComponents/event:StartupBeforeEventSignal",(data) => {
    for (const comp of blockComponents) {
        data.blockComponentRegistry.registerCustomComponent(comp.id, profileBlockComponent("customComponents/blockComponents/"+comp.id,comp.data));
    }
}));
