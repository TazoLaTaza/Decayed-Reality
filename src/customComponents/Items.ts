import { countRuntimeOperation } from "../core/RuntimePerformance.js";
import { profileCallback } from "../core/RuntimePerformance.js";
import { cache } from "../clusters/cache.js";
import { isCatalystState,isStormBodyDragon } from "../core/stormIdentity.js";
import { reconcileCommandedHeads,ensureStormBodyHeads } from "../storm_head/commandedHeads.js";
import { scheduleNextTick as deferNextTick, scheduleTimeout as deferTimeout } from "../core/Scheduler.js";
import { system, world, BlockTypes } from "@minecraft/server";
import { ActionFormData } from "@minecraft/server-ui";
import { reportCaughtError } from "../core/diagnostics.js";
import {applyTwistedMushroomEffect} from "./twistedMushroom.js";
//wtf am i looking at - Persom
world.afterEvents.itemStartUseOn.subscribe(profileCallback("customComponents/Items/event:ItemStartUseOnAfterEventSignal",event => {
    const item = event.itemStack;
    const block = event.block;
    const dimension = event.source.dimension;
    if (!block || !item)
        return;
    if (item.typeId === "decayed:ore_pile" &&
        block.typeId === "decayed:storymode_crafting_table") {
        const facing = block.permutation.getState("minecraft:block_face");
        const location = block.location;
        const targetBlock = (countRuntimeOperation("blockQueries"),dimension.getBlock(location));
        if (!targetBlock)
            return;
        // Step 1: Set the new block type
        const upgradedType=BlockTypes.get("decayed:crafting_table_items");
        if(!upgradedType){reportCaughtError("customComponents/Items","resolve decayed:crafting_table_items",new Error("custom block type is not registered"),{level:"error"});return}
        targetBlock.setType(upgradedType);
        // Step 2: Get the new block and its default permutation
        const updatedBlock = (countRuntimeOperation("blockQueries"),dimension.getBlock(location));
        if(!updatedBlock)return;
        const permutation = updatedBlock.permutation;
        // Step 3: Apply the old facing direction
        if (facing !== undefined) {
            try {
                const updated = permutation.withState("minecraft:block_face", facing);
                updatedBlock.setPermutation(updated);
            }
            catch (e) {
                console.warn("Could not apply facing:", facing, e);
            }
        }
        // Step 4: Optionally consume the item
        item.amount -= 1;
    }
}));
/////////////////////////////////End book////////////////////////////////////////
world.afterEvents.itemUse.subscribe(profileCallback("customComponents/Items/event:ItemUseAfterEventSignal",(event) => {
    const { itemStack: item, source } = event;
    if (item.typeId == "decayed:tp_storm") {
        for(const storm of cache.dragons)if((isStormBodyDragon(storm)||isCatalystState(storm))&&storm.dimension.id===source.dimension.id){
            storm.teleport(source.location,{dimension:source.dimension});
            reconcileCommandedHeads(storm);ensureStormBodyHeads(storm);
        }
    }
}));
world.afterEvents.itemUse.subscribe(profileCallback("customComponents/Items/event:ItemUseAfterEventSignal",(event) => {
    const { itemStack: item, source } = event;
    if (item.typeId == "decayed:resolve_lag") {
        source.runCommand("kill @e[type=item]");
        source.runCommand("kill @e[family=block]");
        source.runCommand("kill @e[type=decayed:cluster]");
        source.runCommand("kill @e[family=projectile]");
        source.runCommand("kill @e[type=falling_block]");
        world.sendMessage({ rawtext: [{ text: "§a<!>§r The lag has been fixed!" }] });
    }
}));
////////////////////////////////////Eatable///////////////////////////////////////
const { afterEvents } = world;
afterEvents.itemCompleteUse.subscribe(profileCallback("customComponents/Items/event:ItemCompleteUseAfterEventSignal",(event) => {
    const { itemStack: item, source } = event;
    try{applyTwistedMushroomEffect(item.typeId,source)}catch(error){reportCaughtError("customComponents/Items","apply twisted mushroom effect",error)}
    if (item.typeId == "decayed:raw_storm_flesh") {
        source.addEffect("nausea", 15 * 20, {
            amplifier: 1
        });
        source.addEffect("weakness", 30 * 20, {
            amplifier: 1
        });
        source.addEffect("wither", 5 * 20, {
            amplifier: 1
        });
    }
    if (item.typeId == "decayed:withered_flesh") {
        source.addEffect("nausea", 15 * 20, {
            amplifier: 1
        });
        source.addEffect("wither", 5 * 20, {
            amplifier: 1
        });
    }
    if (item.typeId == "decayed:withered_human_eye") {
        source.addEffect("nausea", 15 * 20, {
            amplifier: 1
        });
        source.addEffect("strength", 30 * 20, {
            amplifier: 1
        });
        source.addEffect("wither", 2 * 20, {
            amplifier: 1
        });
    }
    if (item.typeId == "decayed:storm_tendril") {
        source.addEffect("nausea", 5 * 20, {
            amplifier: 1
        });
        source.addEffect("speed", 10 * 20, {
            amplifier: 2
        });
        source.addEffect("wither", 5 * 20, {
            amplifier: 1
        });
    }
        if (item.typeId == "decayed:decayed_queso") {
        source.addEffect("wither", 5 * 20, {
            amplifier: 1
        });
    }
    if (item.typeId == "decayed:withered_spider_eye") {
        source.addEffect("nausea", 5 * 20, {
            amplifier: 1
        });
        source.addEffect("poison", 10 * 20, {
            amplifier: 1
        });
        source.addEffect("wither", 5 * 20, {
            amplifier: 1
        });
    }
}));
///////////////////////////////////////Command Block Powers///////////////////////////////////////
world.afterEvents.itemUse.subscribe(profileCallback("customComponents/Items/event:ItemUseAfterEventSignal",event => {
    const { source: player, itemStack } = event;
    // Only run for our custom item
    if (itemStack?.typeId !== "decayed:command_block")
        return;
    // Get the first entity the player is looking at within 15 blocks
    const isFluidSurface = (entity: { typeId: string; matches?: (opts: { families: string[] }) => boolean }): boolean => {
        if (entity.typeId.startsWith("decayed:fluid_")) return true;
        try {
            return !!entity.matches?.({ families: ["fluid_surface"] });
        } catch {
            return false;
        }
    };
    const targets = (countRuntimeOperation("raycasts"),player.getEntitiesFromViewDirection({
        maxDistance: 15
    }));
    // Find the first non-player entity (ignore self and fluid surface displays)
    const target = targets.find(t => t.entity.id !== player.id && !isFluidSurface(t.entity))?.entity;
    if (!target)
        return;
    // List of protected entity types
    const protectedEntities = [
        "decayed:storm_head",
        "minecraft:ender_dragon",
        "decayed:direction_helper",
        "decayed:cluster",
        "decayed:command_block_bowels",
        "decayed:command_block_visuals"
    ];
    // Do not remove protected entities
    if (protectedEntities.includes(target.typeId) || isFluidSurface(target))
        return;
    // Remove the target entity
    target.remove();
    // Run visual/audio effects shortly after
    deferTimeout("customComponents/Items","gameplay",() => {
        player.runCommand("playsound block.command_block.disappear @a[r=15]");
        player.runCommand("camera @a[r=15] fade time 0 0.5 1 color 255 255 255");
    });
}));
world.afterEvents.itemStartUseOn.subscribe(profileCallback("customComponents/Items/event:ItemStartUseOnAfterEventSignal",eventData => {
    const player = eventData.source;
    const block = eventData.block;
    const item = eventData.itemStack;
    const blockPos = block.location; // Get the block"s location
    const dimension = block.dimension;
    if (!block || !item) {
        return;
    }
    // Check if the item used is Flint and Steel AND the block is a Gold Block
    if (item.typeId === "decayed:command_block" && block.typeId === "minecraft:tnt") {
        player.runCommand("playsound block.command_block_resonates @a[r=32]");
        player.runCommand("camera @a[r=30] fade time 0 0.5 1 color 255 255 255");
        // Remove the block (replace it with air)
        block.setType("decayed:super_tnt");
    }
}));
world.afterEvents.playerSpawn.subscribe(profileCallback("customComponents/Items/event:PlayerSpawnAfterEventSignal",({ initialSpawn }) => {
    if (!initialSpawn)
        return;
    deferTimeout("customComponents/Items","gameplay",() => {
        console.info("Items.js LOADED SUCCESSULLY");
    }, 60);
}));
