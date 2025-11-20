import { world, system } from "@minecraft/server";
import { createDisplayEntity } from "./displayEntity.js";
function vectorLength(v) { return Math.sqrt(v.x * v.x + v.y * v.y + v.z * v.z); }
function vectorSubtract(v1, v2) { return { x: v1.x - v2.x, y: v1.y - v2.y, z: v1.z - v2.z }; }
function vectorDistance(v1, v2) { return vectorLength(vectorSubtract(v1, v2)); }
function vectorNormalize(v) {
    const len = vectorLength(v);
    if (len === 0)
        return { x: 0, y: 0, z: 0 };
    return { x: v.x / len, y: v.y / len, z: v.z / len };
}
//Adjust this
const TICK_INTERVAL = 80; // Run the logic every half-second
let chunkTimer = 0;
const CHUNK_INTERVAL = 0.5; // 10 intervals * 0.5s = 5 seconds
const CHUNK_RADIUS = 2; // The radius of the spherical chunk to assemble
const BLOCK_SCAN_RADIUS = 24; // The radius around the storm to look for blocks
const ASSEMBLY_HEIGHT = 40; // How high above the storm the chunk should assemble
const RISE_SPEED = 0.5; // Blocks per tick
const RISE_HEIGHT = 10; // How high blocks float before assembling
const ASSEMBLY_SPEED = 0.4; // Blocks per tick
const CHUNK_DRIFT_SPEED = 0.2; // How fast the assembled chunk moves towards the storm
const IGNORED_BLOCKS = ["minecraft:air", "minecraft:water", "minecraft:flowing_water", "minecraft:lava", "minecraft:flowing_lava", "minecraft:fire", "minecraft:bedrock", "minecraft:barrier", "minecraft:end_portal_frame"];
//Storage map
const animatingEntities = new Map(); // Map<Entity, { state, targetPos, originalPos, risePos }>
let assemblyCenter = null;
let isAssembling = false;
system.runInterval(() => {
    const overworld = world.getDimension("overworld");
chunkTimer++;
if (!isAssembling && chunkTimer >= CHUNK_INTERVAL) {
    chunkTimer = 0;
        const storms = overworld.getEntities({ type: "minecraft:ender_dragon" });
        const storm = storms[0];
        if (storm) {
            isAssembling = true;
            assemblyCenter = { x: storm.location.x, y: storm.location.y + ASSEMBLY_HEIGHT, z: storm.location.z };
            const groundLevel = Math.floor(storm.location.y);
            const potentialBlocks = [];
            for (let i = 0; i < 200; i++) {
                const angle = Math.random() * 2 * Math.PI;
                const radius = Math.random() * BLOCK_SCAN_RADIUS;
                const x = Math.floor(storm.location.x + Math.cos(angle) * radius);
                const z = Math.floor(storm.location.z + Math.sin(angle) * radius);
                for (let yOffset = 0; yOffset < 20; yOffset++) {
                    const blockPos = { x: x, y: groundLevel - yOffset, z: z };
                    try {
                        const block = overworld.getBlock(blockPos);
                        if (block && !IGNORED_BLOCKS.includes(block.typeId)) {
                            potentialBlocks.push(block);
                            break;
                        }
                    }
                    catch (e) { }
                }
            }
            if (potentialBlocks.length > 0) {
                // 2. Select blocks and start their animation
                for (let x = -CHUNK_RADIUS; x <= CHUNK_RADIUS; x++) {
                    for (let y = -CHUNK_RADIUS; y <= CHUNK_RADIUS; y++) {
                        for (let z = -CHUNK_RADIUS; z <= CHUNK_RADIUS; z++) {
                            if ((x * x + y * y + z * z) > CHUNK_RADIUS * CHUNK_RADIUS)
                                continue;
                            if (potentialBlocks.length === 0)
                                break;
                            const blockIndex = Math.floor(Math.random() * potentialBlocks.length);
                            const block = potentialBlocks.splice(blockIndex, 1)[0];
                            const typeId = block.typeId;
                            const originalPos = block.location;
                            try {
                                block.setType('minecraft:air');
                                const displayEntity = createDisplayEntity(overworld, originalPos, typeId);
                                const targetPos = { x: assemblyCenter.x + x, y: assemblyCenter.y + y, z: assemblyCenter.z + z };
                                const risePos = { x: originalPos.x, y: originalPos.y + RISE_HEIGHT, z: originalPos.z };
                                animatingEntities.set(displayEntity, { state: 'rising', targetPos, originalPos, risePos });
                            }
                            catch (e) {
                                console.warn(`Error processing block for chunk: ${e}`);
                            }
                        }
                    }
                }
            }
            else {
                isAssembling = false; // No blocks found, cancel.
            }
        }
    }
    if (animatingEntities.size === 0) {
        if (isAssembling) { // Assembly is finished
            isAssembling = false;
            assemblyCenter = null;
        }
        return;
    }
    const storm = overworld.getEntities({ type: "minecraft:ender_dragon" })[0];
    for (const [entity, data] of animatingEntities.entries()) {
        try {
            if (!entity.isValid) {
                animatingEntities.delete(entity);
                continue;
            }
            const currentPos = entity.location;
            let targetPos;
            let speed;
            switch (data.state) {
                case 'rising':
                    targetPos = data.risePos;
                    speed = RISE_SPEED;
                    if (vectorDistance(currentPos, targetPos) < speed) {
                        data.state = 'assembling';
                    }
                    break;
                case 'assembling':
                    targetPos = data.targetPos;
                    speed = ASSEMBLY_SPEED;
                    if (vectorDistance(currentPos, targetPos) < speed) {
                        data.state = 'assembled';
                    }
                    break;
                case 'assembled':
                    if (storm) {
                        const stormVector = { x: storm.location.x, y: storm.location.y + ASSEMBLY_HEIGHT, z: storm.location.z };
                        const driftDirection = vectorNormalize(vectorSubtract(stormVector, assemblyCenter));
                        assemblyCenter.x += driftDirection.x * CHUNK_DRIFT_SPEED;
                        assemblyCenter.y += driftDirection.y * CHUNK_DRIFT_SPEED;
                        assemblyCenter.z += driftDirection.z * CHUNK_DRIFT_SPEED;
                        data.targetPos.x += driftDirection.x * CHUNK_DRIFT_SPEED;
                        data.targetPos.y += driftDirection.y * CHUNK_DRIFT_SPEED;
                        data.targetPos.z += driftDirection.z * CHUNK_DRIFT_SPEED;
                    }
                    targetPos = data.targetPos;
                    speed = CHUNK_DRIFT_SPEED;
                    if (storm && vectorDistance(currentPos, storm.location) < 10) {
                        entity.remove();
                        animatingEntities.delete(entity);
                        continue;
                    }
                    break;
            }
            if (targetPos) {
                const direction = vectorNormalize(vectorSubtract(targetPos, currentPos));
                const nextPos = {
                    x: currentPos.x + direction.x * speed,
                    y: currentPos.y + direction.y * speed,
                    z: currentPos.z + direction.z * speed,
                };
                entity.teleport(nextPos);
            }
        }
        catch (e) {
            animatingEntities.delete(entity);
        }
    }
}, TICK_INTERVAL);
