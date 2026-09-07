// @ts-nocheck Legacy Bedrock module: migrated to TypeScript; typing follows in focused passes.
import { getSchedulerHealth, scheduleInterval, scheduleNextTick as deferNextTick, scheduleTimeout as deferTimeout } from "../core/Scheduler.js";
import { logDiagnostic, reportCaughtError } from "../core/diagnostics.js";
import { world, system, BlockPermutation, ItemStack } from '@minecraft/server';
import type { Block, Dimension, Vector3 } from '@minecraft/server';
import { fallingBlocks } from './fallingBlocksList.js';
import { checkBlocksToFall, forceBlocksToFall, dropFallingEntity, blockList } from './fallingBlock_function.js';
/*
 * There is no need to change anything here
 * the changes are only in the >>> fallingBlocksList.js <<< file
*/
const fallingByIdentifier=new Map(fallingBlocks.map(entry=>[String(entry.identifier),entry] as const));
const AROUND_OFFSETS:readonly Vector3[]=[{x:0,y:1,z:0},{x:0,y:0,z:-1},{x:0,y:0,z:1},{x:1,y:0,z:0},{x:-1,y:0,z:0}];
const EXPLOSION_QUEUE_LIMIT=4096;
type PendingExplosionBlock={dimension:Dimension;location:Vector3;key:string};
const pendingExplosionBlocks:PendingExplosionBlock[]=[];
const pendingExplosionKeys=new Set<string>();
let explosionQueueCursor=0,droppedExplosionBlocks=0,lastDropWarningTick=-200;

const definitionFor=(block:Block|undefined)=>block?fallingByIdentifier.get(block.typeId):undefined;
const checkFallingBlock=(block:Block|undefined):void=>{
    if(!block)return;
    const definition=definitionFor(block);if(!definition)return;
    checkBlocksToFall(block,String(definition.identifier),String(definition.entity));
};
const blockKey=(dimension:Dimension,location:Vector3):string=>`${dimension.id}:${Math.floor(location.x)},${Math.floor(location.y)},${Math.floor(location.z)}`;
const enqueueExplosionBlock=(block:Block):void=>{
    try{
        const dimension=block.dimension,location={x:Math.floor(block.x),y:Math.floor(block.y),z:Math.floor(block.z)},key=blockKey(dimension,location);
        if(pendingExplosionKeys.has(key))return;
        if(pendingExplosionBlocks.length-explosionQueueCursor>=EXPLOSION_QUEUE_LIMIT){
            droppedExplosionBlocks++;
            if(system.currentTick-lastDropWarningTick>=100){lastDropWarningTick=system.currentTick;logDiagnostic("FallingBlocks","warn","explosion queue saturated",{pending:EXPLOSION_QUEUE_LIMIT,dropped:droppedExplosionBlocks})}
            return;
        }
        pendingExplosionKeys.add(key);pendingExplosionBlocks.push({dimension,location,key});
    }catch(error){reportCaughtError("falling_block/startFalling","snapshot impacted explosion block",error,{cooldownTicks:100})}
};
const processAround=(dimension:Dimension,location:Vector3):void=>{
    for(const offset of AROUND_OFFSETS)try{checkFallingBlock(dimension.getBlock({x:location.x+offset.x,y:location.y+offset.y,z:location.z+offset.z}))}catch(error){reportCaughtError("falling_block/startFalling","process queued explosion neighbor",error,{cooldownTicks:100})}
};
const processExplosionQueue=():void=>{
    const pressure=getSchedulerHealth().pressure,budget=pressure>=2?1:pressure===1?2:3;
    for(let processed=0;processed<budget&&explosionQueueCursor<pendingExplosionBlocks.length;processed++){
        const pending=pendingExplosionBlocks[explosionQueueCursor++];pendingExplosionKeys.delete(pending.key);processAround(pending.dimension,pending.location);
    }
    if(explosionQueueCursor>=pendingExplosionBlocks.length){pendingExplosionBlocks.length=0;explosionQueueCursor=0}
    else if(explosionQueueCursor>=512&&explosionQueueCursor*2>=pendingExplosionBlocks.length){pendingExplosionBlocks.splice(0,explosionQueueCursor);explosionQueueCursor=0}
};

// A single bounded worker replaces one scheduled callback per impacted block and
// falling-block definition. Large Storm explosions now spread their work over time.
scheduleInterval("falling_block/explosion-queue","gameplay",processExplosionQueue,1,68);

system.beforeEvents.startup.subscribe(initEvent => {
    initEvent.blockComponentRegistry.registerCustomComponent('falling_block:custom_component', {
        beforeOnPlayerPlace: e => {
            const { block } = e;
            if (block.typeId === "minecraft:water") {
                deferNextTick("falling_block/startFalling","gameplay",() => {
                    const fallingBlock=definitionFor(block);
                    if(fallingBlock?.type == "concrete_powder") {
                            if (fallingBlock.inWaterBlock !== undefined) {
                                block.setPermutation(BlockPermutation.resolve(`${fallingBlock.inWaterBlock}`));
                            }
                            else {
                                checkBlocksToFall(block, `${fallingBlock.identifier}`, `${fallingBlock.entity}`);
                            }
                    }
                });
            }
            deferNextTick("falling_block/startFalling","gameplay",() => {
                const fallingBlock=definitionFor(block);
                if(fallingBlock){
                    if (fallingBlock.type == "layers" && block.below().typeId === block.typeId) {
                        const layerState = block.below().permutation.getState(`${fallingBlock.layerState}`);
                        if (layerState + 1 < fallingBlock.maxLayers) {
                            forceBlocksToFall(block, `${fallingBlock.identifier}`, `${fallingBlock.entity}`);
                        }
                    }
                    else {
                        checkBlocksToFall(block, `${fallingBlock.identifier}`, `${fallingBlock.entity}`);
                    }
                }
            });
        }
    });
});
world.afterEvents.playerBreakBlock.subscribe(({ block }) => {
    try{checkFallingBlock(block.above());checkFallingBlock(block.above(2))}catch(error){reportCaughtError("falling_block/startFalling","check blocks above player break",error)}
});
world.afterEvents.explosion.subscribe((data) => {
    try{for(const block of data.getImpactedBlocks())enqueueExplosionBlock(block)}catch(error){reportCaughtError("falling_block/startFalling","queue explosion blocks",error,{level:"error",cooldownTicks:40})}
});
world.afterEvents.pistonActivate.subscribe(({ piston, block }) => {
    const locations = piston.getAttachedBlocksLocations().map(loc=>({x:loc.x,y:loc.y,z:loc.z}));
    const facingDirection = piston.block.permutation.getState("facing_direction");
    deferTimeout("falling_block/startFalling","gameplay",() => {
        for(const loc of locations)processAround(block.dimension,loc);
        if (facingDirection == 1) {
            const fBlock = piston.block.dimension.getBlock(piston.block.offset({ x: 0, y: 1, z: 0 }));
            if(fBlock)processAround(block.dimension,fBlock.location);
        }
    }, 7);
});
system.afterEvents.scriptEventReceive.subscribe(({ id, message, sourceEntity: entity }) => {
    if (id === 'id:turnIntoBlock') {
        if (!entity.isValid)
            return;
        const block = entity.dimension.getBlock(entity.location);
        fallingBlocks.forEach((fallingBlock) => {
            if (entity.typeId !== `${fallingBlock.entity}`)
                return;
            let item = undefined;
            if (fallingBlock.item !== undefined && `${fallingBlock.item}` !== "minecraft:air") {
                item = new ItemStack(`${fallingBlock.item}`);
            }
            if (fallingBlock.type == "concrete_powder") {
                if (entity.isInWater) {
                    if (blockList.includes(block?.typeId)) {
                        block.setPermutation(BlockPermutation.resolve(`${fallingBlock.inWaterBlock}`));
                        entity.remove();
                    }
                    else {
                        dropFallingEntity(entity, item);
                    }
                }
                else {
                    if (blockList.includes(block?.typeId)) {
                        block.setPermutation(BlockPermutation.resolve(`${fallingBlock.identifier}`));
                        entity.remove();
                    }
                    else {
                        dropFallingEntity(entity, item);
                    }
                }
            } // concrete_powder
            else if (fallingBlock.type == "layers") {
                const layerProperty = 1 + entity.getProperty(`${fallingBlock.layerProperty}`);
                const layerState = 1 + block.permutation.getState(`${fallingBlock.layerState}`);
                const sum = layerState + layerProperty;
                let remaining = (sum - 1 <= fallingBlock.maxLayers) ? 0 : (sum - fallingBlock.maxLayers);
                remaining = (remaining < 0) ? remaining * -1 : remaining;
                if (block.typeId !== `${fallingBlock.identifier}` && blockList.includes(block?.typeId) || block.hasTag("minecraft:crop")) {
                    block.setPermutation(BlockPermutation.resolve(`${fallingBlock.identifier}`).withState(`${fallingBlock.layerState}`, layerProperty - 1));
                    entity.remove();
                }
                else if (block.typeId === `${fallingBlock.identifier}`) {
                    if (sum - 1 < fallingBlock.maxLayers) {
                        block.setPermutation(block.permutation.withState(`${fallingBlock.layerState}`, sum - 1));
                        entity.remove();
                    }
                    else {
                        const aboveBlock = block.dimension.getBlock(block.above());
                        block.setPermutation(block.permutation.withState(`${fallingBlock.layerState}`, fallingBlock.maxLayers - 1));
                        aboveBlock.setPermutation(BlockPermutation.resolve(`${fallingBlock.identifier}`).withState(`${fallingBlock.layerState}`, remaining <= 1 ? 0 : remaining - 1));
                        entity.remove();
                    }
                }
                else {
                    dropFallingEntity(entity, item);
                }
                return;
            } // layers
            else {
                if (blockList.includes(block?.typeId) || block.hasTag("minecraft:crop")) {
                    block.setPermutation(BlockPermutation.resolve(`${fallingBlock.identifier}`));
                    entity.remove();
                }
                else {
                    dropFallingEntity(entity, item);
                }
            } // default
        });
    }
});
