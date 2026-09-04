import { scheduleTimeout as deferTimeout } from "../core/Scheduler.js";
import { reportCaughtError } from "../core/diagnostics.js";
import { BlockPermutation } from '@minecraft/server';
import type { Block, Entity, ItemStack } from '@minecraft/server';
import { fallingBlocks } from './fallingBlocksList.js';
/*
 * There is no need to change anything here
 * the changes are only in the >>> fallingBlocksList.js <<< file
*/
export function checkBlocksToFall(block:Block|undefined,fallingBlock:string,fallingEntity:string):void {
    if (!block) return;
    try {
        const below=block.below();
        if(!block.hasTag("isFallingBlock")||!below||!blockList.includes(below.typeId))
            return;
    } catch(error){reportCaughtError("falling_block/fallingBlock_function","if (!block.hasTag(\"isFallingBlock\") || !blockList.includes(block.below().typeId)) return; at source line 12",error);
        return; // Unloaded chunk or invalid block
    }
    if (block.typeId === `${fallingBlock}`) {
        const above=block.above();
        if(above?.hasTag("isFallingBlock")){
            fallingBlocks.forEach((fallingBlockAbove) => {
                forceBlocksToFall(above,fallingBlockAbove.identifier,fallingBlockAbove.entity);
            });
        }
        fallingBlocks.forEach((fBlock) => {
            if (fBlock.identifier !== `${fallingBlock}`)
                return;
            if (fBlock.type !== "layers") {
                block.setPermutation(BlockPermutation.resolve("minecraft:air"));
                block.dimension.spawnEntity(`${fallingEntity}`, { x: block.location.x + 0.5, y: block.location.y, z: block.location.z + 0.5 });
            }
            else {
                const layerState=block.permutation.getState(fBlock.layerState as never);
                block.setPermutation(BlockPermutation.resolve("minecraft:air"));
                if(layerState!==undefined&&fBlock.layerProperty)block.dimension.spawnEntity(fallingEntity,{x:block.location.x+0.5,y:block.location.y,z:block.location.z+0.5}).setProperty(fBlock.layerProperty,layerState);
            }
        });
    }
}
export function checkBlocksAroundToFall(block:Block,fallingBlock:string,fallingEntity:string):void {
    try { checkBlocksToFall(block.above(), `${fallingBlock}`, `${fallingEntity}`); } catch(error){reportCaughtError("falling_block/fallingBlock_function","checkBlocksToFall(block.above(), `${fallingBlock}`, `${fallingEntity}`); at source line 37",error);}
    try { checkBlocksToFall(block.north(), `${fallingBlock}`, `${fallingEntity}`); } catch(error){reportCaughtError("falling_block/fallingBlock_function","checkBlocksToFall(block.north(), `${fallingBlock}`, `${fallingEntity}`); at source line 38",error);}
    try { checkBlocksToFall(block.south(), `${fallingBlock}`, `${fallingEntity}`); } catch(error){reportCaughtError("falling_block/fallingBlock_function","checkBlocksToFall(block.south(), `${fallingBlock}`, `${fallingEntity}`); at source line 39",error);}
    try { checkBlocksToFall(block.east(), `${fallingBlock}`, `${fallingEntity}`); } catch(error){reportCaughtError("falling_block/fallingBlock_function","checkBlocksToFall(block.east(), `${fallingBlock}`, `${fallingEntity}`); at source line 40",error);}
    try { checkBlocksToFall(block.west(), `${fallingBlock}`, `${fallingEntity}`); } catch(error){reportCaughtError("falling_block/fallingBlock_function","checkBlocksToFall(block.west(), `${fallingBlock}`, `${fallingEntity}`); at source line 41",error);}
}
export function forceBlocksToFall(block:Block,fallingBlock:string,fallingEntity:string):void {
    deferTimeout("falling_block/fallingBlock_function","gameplay",() => {
        if (block.typeId !== `${fallingBlock}`)
            return;
        const above=block.above();
        if(above?.hasTag("isFallingBlock")){
            for(const fallingBlockAbove of fallingBlocks)forceBlocksToFall(above,fallingBlockAbove.identifier,fallingBlockAbove.entity);
        }
        fallingBlocks.forEach((fBlock) => {
            if (fBlock.identifier !== `${fallingBlock}`)
                return;
            if (fBlock.type !== "layers") {
                block.setPermutation(BlockPermutation.resolve("minecraft:air"));
                block.dimension.spawnEntity(`${fallingEntity}`, { x: block.location.x + 0.5, y: block.location.y, z: block.location.z + 0.5 });
            }
            else {
                const layerState=block.permutation.getState(fBlock.layerState as never);
                block.setPermutation(BlockPermutation.resolve("minecraft:air"));
                if(layerState!==undefined&&fBlock.layerProperty)block.dimension.spawnEntity(fallingEntity,{x:block.location.x+0.5,y:block.location.y,z:block.location.z+0.5}).setProperty(fBlock.layerProperty,layerState);
            }
        });
    }, 5);
}
export function dropFallingEntity(entity:Entity,item?:ItemStack):void {
    fallingBlocks.forEach((fallingBlock) => {
        if (entity.typeId !== `${fallingBlock.entity}`)
            return;
        if (item !== undefined) {
            entity.dimension.spawnItem(item, { x: entity.location.x, y: entity.location.y + 0.5, z: entity.location.z });
        }
        if (fallingBlock.particle !== undefined && fallingBlock.particle !== "none") {
            entity.dimension.spawnParticle(`${fallingBlock.particle}`, { x: entity.location.x, y: entity.location.y + 0.5, z: entity.location.z });
        }
        if (fallingBlock.sound !== "none" && fallingBlock.sound !== undefined) {
            const name=typeof fallingBlock.sound==="string"?fallingBlock.sound:fallingBlock.sound.name;
            const volume=typeof fallingBlock.sound==="string"?100:fallingBlock.sound.volume;
            const pitch=typeof fallingBlock.sound==="string"?1:fallingBlock.sound.pitch;
            entity.runCommand(`playsound ${name} @a ~~~ ${volume} ${pitch}`);
        }
        entity.remove();
    });
}
export const blockList = [
    "minecraft:air",
    "minecraft:water",
    "minecraft:flowing_water",
    "minecraft:lava",
    "minecraft:flowing_lava",
    "minecraft:fire",
    "minecraft:vine",
    "minecraft:glow_lichen",
    "minecraft:deadbush",
    "minecraft:short_grass",
    "minecraft:tall_grass",
    "minecraft:large_fern",
    "minecraft:fern",
    "minecraft:kelp",
    "minecraft:seagrass",
    "minecraft:warped_roots",
    "minecraft:crimson_roots",
    "minecraft:nether_sprouts"
];
