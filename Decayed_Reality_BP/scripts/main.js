import { system, world, ItemStack, Entity, Player, BlockTypes } from "@minecraft/server";
import { ChestUtils } from "ChestUtils";
import { ModalFormData, ActionFormData, MessageFormData } from "@minecraft/server-ui";
import 'lightBlock';
import 'Items';
import 'SpawningStructures';
import './customComponents/blockComponents';
import './customComponents/bounciness';
import './falling_block/startFalling.js';
import './beam';
import './rotation';
import './following';
import './commandBlock';

import { Vec3 } from './Vec3.js';  // Custom Vec3 library






const overworld = world.getDimension("overworld"); // cache dimension

const DASH_MIN_DELAY = 40;   // 2s
const DASH_MAX_DELAY = 200;   // 3s
const DASH_MIN_DURATION = 40; // 2s
const DASH_MAX_DURATION = 60; // 3s
const DASH_SPEED = 0.5;       // side offset

let activeWithers = new Set(); // track withers that *can* dash
let dashTasks = new Map();     // track current dash data

// Ease-in/out cubic
function easeInOut(t) {
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}
// Listen to Molang → script events
system.afterEvents.scriptEventReceive.subscribe(ev => {
    if (!ev.sourceEntity)
        return;
    if (ev.id === "decayed:wither_has_target") {
        activeWithers.add(ev.sourceEntity.id);
    }
    if (ev.id === "decayed:wither_lost_target") {
        activeWithers.delete(ev.sourceEntity.id);
        // ❌ don't cancel dash — let it finish
    }
    if (ev.id === "decayed:ambience") {
        const wither = event.entity;
        //Ambience mechanics
    }
});
// Helper: convert entity.location → Vec3
function locToVec(loc) {
    return new Vec3(loc.x, loc.y, loc.z);
}
// Main loop
system.runInterval(() => {
    for (const entity of overworld.getEntities({ type: "decayed:commanded_wither" })) {
        const id = entity.id;
        // If dashing → update dash
        if (dashTasks.has(id)) {
            let task = dashTasks.get(id);
            let progress = (system.currentTick - task.startTick) / task.duration;
            if (progress >= 1) {
                dashTasks.delete(id);
                continue;
            }
            let eased = easeInOut(progress);
            let offset = task.direction * DASH_SPEED * eased;
            // Dash sideways but always face fixed pivot
            entity.runCommand(`execute if block ^${offset.toFixed(3)} ^ ^ air run tp @s ^${offset.toFixed(3)} ^ ^ facing ${task.pivot.x} ${task.pivot.y} ${task.pivot.z}`);
        }
        // Not dashing → schedule new dash
        else if (activeWithers.has(id)) {
            if (!entity.__nextDash) {
                entity.__nextDash = system.currentTick +
                    (Math.floor(Math.random() * (DASH_MAX_DELAY - DASH_MIN_DELAY)) + DASH_MIN_DELAY);
            }
            else if (system.currentTick >= entity.__nextDash) {
                // Find nearest valid pivot (must have family mob or player)
                const others = [...overworld.getEntities({
                        location: entity.location,
                        maxDistance: 20,
                        excludeTypes: ["decayed:commanded_wither"]
                    })].filter(e => {
                    try {
                        const fam = e.getComponent("minecraft:type_family");
                        return fam && (fam.hasTypeFamily("mob") || fam.hasTypeFamily("player"));
                    }
                    catch {
                        return false;
                    }
                });
                if (others.length === 0) {
                    // no pivot found → retry in 2s
                    entity.__nextDash = system.currentTick + 40;
                    continue;
                }
                // Sort by distance using Vec3
                const selfPos = locToVec(entity.location);
                const nearest = others.sort((a, b) => {
                    return selfPos.distanceTo(locToVec(a.location)) -
                        selfPos.distanceTo(locToVec(b.location));
                })[0];
                // Store dash task
                let duration = Math.floor(Math.random() * (DASH_MAX_DURATION - DASH_MIN_DURATION)) + DASH_MIN_DURATION;
                dashTasks.set(id, {
                    startTick: system.currentTick,
                    duration: duration,
                    direction: Math.random() < 0.5 ? -1 : 1, // left or right
                    pivot: locToVec(nearest.location) // fixed pivot point
                });
                // Schedule next dash
                entity.__nextDash = system.currentTick +
                    (Math.floor(Math.random() * (DASH_MAX_DELAY - DASH_MIN_DELAY)) + DASH_MIN_DELAY);
            }
        }
    }
}, 1);
system.afterEvents.scriptEventReceive.subscribe(ev => {
    const { id, sourceEntity } = ev;
    if (id !== "decayed:wither_hurt_shoot_skull" || sourceEntity.typeId !== "decayed:storm_head")
        return;
    const random = Math.random();
    const angle = random * Math.PI * 2;
    const angleY = random * 45 + 45;
    const skull = sourceEntity.dimension.spawnEntity("decayed:flaming_wither_skull_tormented", sourceEntity.getHeadLocation());
    const projComp = skull.getComponent("projectile");
    const shoot = {
        x: Math.cos(angle) * 0.3,
        y: -angleY * Math.PI / 180 * 0.3,
        z: Math.sin(angle) * 0.3
    };
    projComp.owner = sourceEntity;
    projComp.shoot(shoot);
});
world.beforeEvents.explosion.subscribe(({ source }) => {
    if (!source)
        return;
    const dimension = source.dimension;
    const location = source.location;
    let fireType;
    if (source.typeId.endsWith("tormented")) {
        fireType = "decayed:stormed_fire";
    }
    else if (source.typeId.endsWith("warrior")) {
        fireType = "decayed:warrior_fire";
    }
    else if (source.typeId.endsWith("rogue")) {
        fireType = "decayed:rogue_fire";
    }
    else if (source.typeId.endsWith("engineer")) {
        fireType = "decayed:engineer_fire";
    }
    else if (source.typeId.endsWith("architect")) {
        fireType = "decayed:architect_fire";
    }
    else
        return;
    system.run(() => {
        dimension.runCommand(`fill ${location.x - 6} ${location.y - 6} ${location.z - 6} ${location.x + 6} ${location.y + 6} ${location.z + 6} ${fireType} replace fire`);
    });
});
world.afterEvents.entitySpawn.subscribe((event) => {
    const entity = event.entity;
    if (entity.typeId !== "decayed:flesh_deposit")
        return;
    system.run(() => {
        // Random angle in radians for direction
        const angle = Math.random() * Math.PI * 2;
        // Customize impulse strengths
        const lateralStrength = 1.7;
        const upwardStrength = 0.6;
        // Impulse vector
        const impulse = {
            x: Math.cos(angle) * lateralStrength,
            y: upwardStrength,
            z: Math.sin(angle) * lateralStrength
        };
        entity.applyImpulse(impulse);
    });
});
system.runInterval(() => {
    for (const player of world.getPlayers()) {
        const view = player.location;
        // Check a small area around the player (could optimize this)
        for (let x = -4; x <= 4; x++) {
            for (let y = -2; y <= 2; y++) {
                for (let z = -4; z <= 4; z++) {
                    const loc = {
                        x: Math.floor(view.x + x),
                        y: Math.floor(view.y + y),
                        z: Math.floor(view.z + z)
                    };
                    const block = overworld.getBlock(loc);
                    if (!block)
                        continue;
                    if (block.typeId === "minecraft:stone") {
                        // Check for adjacent piston
                        const neighbors = [
                            { x: 1, y: 0, z: 0 },
                            { x: -1, y: 0, z: 0 },
                            { x: 0, y: 1, z: 0 },
                            { x: 0, y: -1, z: 0 },
                            { x: 0, y: 0, z: 1 },
                            { x: 0, y: 0, z: -1 },
                        ];
                        for (const offset of neighbors) {
                            const neighbor = overworld.getBlock({
                                x: loc.x + offset.x,
                                y: loc.y + offset.y,
                                z: loc.z + offset.z
                            });
                            if (neighbor?.typeId === "minecraft:piston" || neighbor?.typeId === "minecraft:sticky_piston_arm_collision") {
                                // Simulate break
                                block.setType(BlockTypes.get("minecraft:air"));
                                break;
                            }
                        }
                    }
                }
            }
        }
    }
});
// runs every 10 ticks (~0.5s)
//////////////////////////////////world/////////////////////////////////////////
// world.afterEvents.playerSpawn.subscribe(({ player, initialSpawn }) => {
//     if (!initialSpawn || player.getDynamicProperty('joined')) return
// 
//     player.setDynamicProperty('joined', true)
//     player.runCommand(`function main_stuff`)
// })
// world.afterEvents.playerSpawn.subscribe(({ player }) => {
//     system.runTimeout(() => {
// 
//         world.sendMessage("§6New ticking area placing started...")
// 
//         player.runCommand("tickingarea add circle 100124 269 2 4")
//         player.runCommand("tickingarea add circle 100123 287 -194 4")
//         player.runCommand("tickingarea add circle 100173 294 -206 4")
//         player.runCommand("tickingarea add circle 100075 251 -111 4")
//         player.runCommand("tickingarea add circle 100146 270 -111 4")
//         player.runCommand("tickingarea add circle 100216 263 -170 4")
//         player.runCommand("tickingarea add circle 100102 291 -171 4")
//         player.runCommand("tickingarea add circle 100052 290 -199 4")
// 
//         world.sendMessage("§aTicking area placed with success! §6Starting to place structures...")
// 
//         system.runTimeout(() => {
// 
//             player.runCommand("execute if block 100052 290 -199 air run structure load mystructure:city_11 100014 200 -256")
//             player.runCommand("execute if block 100123 287 -194 air run structure load mystructure:city_12 100078 200 -256")
//             player.runCommand("execute if block 100173 294 -206 air run structure load mystructure:city_13 100142 200 -256")
//             player.runCommand("execute if block 100208 258 -203 air run structure load mystructure:city14  100206 200 -256")
//             player.runCommand("execute if block 100050 272 -159 air run structure load mystructure:city_21 100014 200 -192")
//             player.runCommand("execute if block 100102 291 -171 air run structure load mystructure:city_22 100078 200 -192")
//             player.runCommand("execute if block 100147 289 -171 air run structure load mystructure:city_23 100142 200 -192")
//             player.runCommand("execute if block 100216 263 -170 air run structure load mystructure:city_24 100206 200 -192")
//             player.runCommand("execute if block 100075 251 -111 air run structure load mystructure:city_31 100014 200 -128")
//             player.runCommand("execute if block 100102 252 -113 air run structure load mystructure:city_32 100078 200 -128")
//             player.runCommand("execute if block 100146 270 -111 air run structure load mystructure:city_33 100142 200 -128")
//             player.runCommand("execute if block 100124 269 2 air run structure load mystructure:city_floating_island 100118 200 -5")
//             system.runTimeout(() => {
//                 world.sendMessage("§aStrucutres placed with success! §6Removing strucutre blocks...")
// 
//                 player.runCommand("execute if block 100141 260 -129 structure_block run setblock 100141 260 -129 air")
//                 player.runCommand("execute if block 100077 260 -129 structure_block run setblock 100077 260 -129 air")
//                 player.runCommand("execute if block 100077 260 -193 structure_block run setblock 100077 260 -193 air")
//                 player.runCommand("execute if block 100205 260 -193 structure_block run setblock 100205 260 -193 air")
//                 player.runCommand("execute if block 100205 260 -193 structure_block run setblock 100205 260 -193 air")
// 
//                 world.sendMessage("§aRemoved strucutre blocks!")
//                 world.sendMessage("§aSky City Procedure Done!")
//             }, 100)
//         }, 100)
// 
//     }, 100)
// 
// })
///////////////////////////////////**Discs**//////////////////////////////////////////////////////////
system.runInterval(() => {
    if (world.getDynamicProperty("jukeboxes") === undefined) {
        world.setDynamicProperty("jukeboxes", JSON.stringify({}));
    }
}, 1);
system.runInterval(() => {
    for (const player of world.getAllPlayers()) {
        const inv = player.getComponent("inventory");
        for (let i = 0; i < inv.container.size; i++) {
            const item = inv.container.getItem(i);
            if (item && item.typeId === "minecraft:jukebox") {
                const newItem = new ItemStack("moremusicdiscs:jukebox", item.amount);
                newItem.nameTag = "§r§fJukebox";
                inv.container.setItem(i, newItem);
            }
        }
    }
}, 1);
///////////////////////////////////////////////////////////////////////////////////////////////////////////////////////
// Function to generate a random value within a range, including negatives
function getRandomValue(range) {
    return Math.floor(Math.random() * (range * 2 + 1)) - range;
}
// Function to remove a block after a delay
function removeBlockAfterDelay(block) {
    if (!block)
        return;
    // Delay execution for 1 second (20 ticks)
    system.runTimeout(() => {
        try {
            const blockLocation = block.location;
            const blockToRemove = block.dimension.getBlock(blockLocation);
            // Ensure the block is still there before removing
            if (blockToRemove) {
                blockToRemove.setType("minecraft:air");
            }
        }
        catch (error) {
            console.error(`Failed to remove block: ${error}`);
        }
    }, 20);
    // 20 ticks = 1 second
}
// Listen for the custom script event
system.afterEvents.scriptEventReceive.subscribe(({ id, sourceEntity: entity }) => {
    if (id !== 'enderman:tp' || !entity)
        return;
    const storm = overworld.getEntities({ type: "minecraft:ender_dragon" }).find(dragon => {
        const variantComponent = dragon.getComponent("minecraft:variant");
        if (!variantComponent)
            return false;
        // abort if no variant component
        const variant = variantComponent.value;
        return ![0, 13, 14, 15].includes(variant);
    });
    if (!storm) {
        return;
        // ✅ hard stop
    }
    // ✅ Proceed ONLY if we found a valid storm dragon
    const range = 17;
    const targetLocation = {
        x: storm.location.x + getRandomValue(range),
        y: storm.location.y + getRandomValue(range),
        z: storm.location.z + getRandomValue(range),
    };
    try {
        entity.teleport(targetLocation);
        const block = entity.dimension.getBlock(targetLocation);
        if (block) {
            block.setType("decayed:pulse");
            removeBlockAfterDelay(block);
        }
        const intervalId = system.runInterval(() => {
            entity.teleport(targetLocation);
        }, 5);
        system.runTimeout(() => {
            system.clearRun(intervalId);
            try {
                entity.runCommand(`/particle decayed:enderman_halo ~ ~1.5 ~`);
                entity.runCommand(`/spreadplayers ~ ~ 10 31 @s`);
                entity.runCommand(`/damage @e[type=ender_dragon,c=1] 10 entity_attack entity @p`);
                entity.runCommand(`/playsound mob.wither.hurt @a[r=100]`);
                entity.runCommand(`/playsound mob.wither_storm.shield @a[r=100]`);
            }
            catch (commandError) {
                console.error(`Failed to run command: ${commandError}`);
            }
        }, 20);
    }
    catch (error) {
        console.error(`Teleport or block placement failed: ${error}`);
    }
});
const config = {
    amplitude: {
        x: 10,
        y: 4,
        z: 10,
    },
    frequency: {
        x: Math.random() * (0.01125 - 0.005625) + 0.005625,
        y: Math.random() * (0.01125 - 0.005625) + 0.055625,
        z: Math.random() * (0.01125 - 0.005625) + 0.005625,
    },
    frequency2: {
        x: Math.random() * (0.01125 - 0.005625) + 0.005625,
        y: Math.random() * (0.01125 - 0.005625) + 0.005625,
        z: Math.random() * (0.01125 - 0.005625) + 0.005625,
    },
};
const dragonPhases = new Map();
system.runInterval(() => {
    const dragons = overworld.getEntities({ type: "minecraft:ender_dragon" });
    const rightBaseEntity = overworld.getEntities({ tags: ["s_r2"] })[0];
    const leftBaseEntity = overworld.getEntities({ tags: ["s_l2"] })[0];
    const facing = overworld.getEntities({ tags: ["direction"] })[0];
    if (!facing)
        return;
    for (const dragon of dragons) {
        if (dragon.hasTag("devour") || dragon.hasTag("splitted")) {
            continue;
            // Skip these
        }
        let origin, frequency;
        if (dragon.hasTag("s_r") && rightBaseEntity) {
            origin = rightBaseEntity.location;
            frequency = config.frequency;
        }
        else if (dragon.hasTag("s_l") && leftBaseEntity) {
            origin = leftBaseEntity.location;
            frequency = config.frequency2;
        }
        else {
            continue;
            // Doesn't match s_r or s_l
        }
        let phase = dragonPhases.get(dragon) ?? { x: 0, y: 0, z: 0 };
        const offsetX = Math.sin(phase.x) * config.amplitude.x;
        const offsetY = Math.sin(phase.y) * config.amplitude.y;
        const offsetZ = Math.sin(phase.z) * config.amplitude.z;
        const targetPos = {
            x: origin.x + offsetX,
            y: origin.y + offsetY,
            z: origin.z + offsetZ,
        };
        try {
            dragon.teleport(targetPos, {
                facingLocation: facing.location,
            });
            phase.x += frequency.x;
            phase.y += frequency.y;
            phase.z += frequency.z;
            dragonPhases.set(dragon, phase);
        }
        catch (err) {
            console.warn("Failed to move dragon:", err);
            dragonPhases.delete(dragon);
        }
    }
}, 1);
system.runTimeout(() => {
    for (const dragon of overworld.getEntities({ type: "minecraft:ender_dragon" })) {
        const variantComponent = dragon.getComponent("minecraft:variant");
        const variant = variantComponent ? variantComponent.value : 0;
        // Skip variant 13
        if (variant === 13)
            continue;
        const pos = dragon.location;
        const rot = dragon.rotation;
        const name = dragon.nameTag;
        const tags = [...dragon.getTags()];
        // Remove the old dragon
        dragon.remove();
        // Spawn your intermediary entity
        overworld.spawnEntity("decayed:wither_respawn_world", pos);
        // Look for the replacement dragon (with the RespawnWorld tag)
        const candidates = overworld.getEntities({
            type: "minecraft:ender_dragon",
            tags: ["RespawnWorld"]
        });
        const newDragon = candidates[0];
        if (!newDragon)
            continue;
        // none found, skip this iteration
        // Apply saved data
        newDragon.rotation = rot;
        if (name)
            newDragon.nameTag = name;
        for (const tag of tags)
            newDragon.addTag(tag);
        // Apply behavior via events
        runVariantEvent(newDragon, variant);
        runVariantRide(newDragon, variant);
    }
}, 40);
// -------------------- Event System --------------------
function runVariantEvent(dragon, variant) {
    const events = [
        "minecraft:ender_dragon",
        "decayed:phase4",
        "decayed:phase4.1",
        "decayed:phase4.2",
        "decayed:phase4.3",
        "decayed:phase4.4",
        "decayed:phase4.5",
        "decayed:phase5",
        "decayed:phase5.1",
        "decayed:phase5.2",
        "decayed:phase5.3",
        "decayed:phase5.4",
        "decayed:phase5.5",
        null, // 13 → skip
        "decayed:phase.severed_right_no_commands",
        "decayed:phase.severed_left_no_commands",
        "decayed:devour_phase1_no_commands",
        "decayed:devour_phase2",
        "decayed:devour_phase3",
        "decayed:devour_phase4",
        "decayed:devour_phase5",
        "decayed:devour_phase6",
        "decayed:devour_phase7"
    ];
    const eventName = events[variant];
    if (eventName) {
        dragon.runCommand(`event entity @s ${eventName}`);
    }
}
// -------------------- Ride System --------------------
function runVariantRide(dragon, variant) {
    if (variant >= 1 && variant <= 12) {
        dragon.runCommand(`/ride @e[type=decayed:storm_head] start_riding @s`);
    }
    else if (variant === 14) {
        dragon.runCommand(`/ride @n[type=decayed:storm_head,name=bm3] start_riding @s`);
    }
    else if (variant === 15) {
        dragon.runCommand(`/ride @n[type=decayed:storm_head,name=bm2] start_riding @s`);
    }
    else if (variant >= 16 && variant <= 22) {
        dragon.runCommand(`/ride @n[type=decayed:storm_head,name=bm1] start_riding @s`);
    }
}
// --- tuneables ---
const FORWARD_STEP = 0.3;
// distance per tick
const ROT_FACTOR = 0.07;
// rotation factor
const STRETCH = 6;
// bigger = longer/slower waves
const TIME_SCALE = 0.5;
// global slowdown for time progression
const IMMUNE_TICKS = 20 * 20;
// 20 seconds = 20 ticks/sec * 20
// ------------------
let t = 0;
const spawnTimes = new WeakMap();
system.runInterval(() => {
    const dragons = overworld
        .getEntities({ type: "minecraft:ender_dragon" })
        .filter(e => ![0, 13, 14, 15].includes(e.getComponent("minecraft:variant")?.value));
    if (dragons.length === 0) {
        t += TIME_SCALE;
        return;
    }
    for (const dragon of dragons) {
        // Record spawn time if first time seeing this dragon
        if (!spawnTimes.has(dragon)) {
            spawnTimes.set(dragon, system.currentTick);
        }
        // Skip dragons still in their 20s "grace period"
        const spawnTick = spawnTimes.get(dragon);
        if (system.currentTick - spawnTick < IMMUNE_TICKS) {
            continue;
        }
        // Wave motion calculation
        const tt = t;
        const wave1 = Math.sin(tt / (10 * STRETCH + Math.sin(tt / (80 * STRETCH)) * (5 * STRETCH))) * (10 + Math.sin(tt / (45 * STRETCH)) * 8);
        const wave2 = Math.sin(tt / (25 * STRETCH + Math.sin(tt / (120 * STRETCH)) * (10 * STRETCH))) * (20 + Math.sin(tt / (70 * STRETCH)) * 12);
        const wave3 = Math.sin(tt / (60 * STRETCH + Math.sin(tt / (200 * STRETCH)) * (25 * STRETCH))) * (15 + Math.sin(tt / (90 * STRETCH)) * 6);
        const number = wave1 + wave2 + wave3;
        // Apply motion
        dragon.runCommand(`tp @s ^ ^ ^${ROT_FACTOR} ~${number * 0.02}~`);
    }
    t += TIME_SCALE;
    // fractional increments = slower global evolution
}, 1);
const MAX_DISTANCE = 90;
const PURSUE_UNTIL_DISTANCE = 50;
const MOVE_AMOUNT = 0.36;
const ROTATION_SPEED = 0.7;
// Degrees per tick
const TICK_INTERVAL = 1;
const pursuingDragons = new Set();
system.runInterval(() => {
    const players = world.getPlayers();
    const dragons = overworld.getEntities({ type: "minecraft:ender_dragon" }).filter(e => ![0, 13, 14, 15].includes(e.getComponent("minecraft:variant")?.value));
    for (const dragon of dragons) {
        let closestPlayer = null;
        let closestDistanceSq = Infinity;
        for (const player of players) {
            const dx = player.location.x - dragon.location.x;
            const dy = player.location.y - dragon.location.y;
            const dz = player.location.z - dragon.location.z;
            const distSq = dx * dx + dy * dy + dz * dz;
            if (distSq < closestDistanceSq) {
                closestDistanceSq = distSq;
                closestPlayer = player;
            }
        }
        if (!closestPlayer)
            continue;
        const distSq = closestDistanceSq;
        const inStartRange = distSq <= MAX_DISTANCE * MAX_DISTANCE;
        const inEndRange = distSq <= PURSUE_UNTIL_DISTANCE * PURSUE_UNTIL_DISTANCE;
        const id = dragon.id;
        // Start pursuing if out of range but not already following
        if (!inStartRange && !pursuingDragons.has(id)) {
            pursuingDragons.add(id);
        }
        // Stop pursuing if within stop distance
        if (pursuingDragons.has(id) && inEndRange) {
            pursuingDragons.delete(id);
            continue;
        }
        if (!pursuingDragons.has(id))
            continue;
        const dx = closestPlayer.location.x - dragon.location.x;
        const dz = closestPlayer.location.z - dragon.location.z;
        const targetYaw = (Math.atan2(-dx, dz) * 180) / Math.PI;
        const rot = dragon.getRotation();
        const currentYaw = rot.y;
        const pitch = rot.x;
        let yawDiff = ((targetYaw - currentYaw + 540) % 360) - 180;
        const yawStep = Math.abs(yawDiff) < ROTATION_SPEED ? yawDiff : Math.sign(yawDiff) * ROTATION_SPEED;
        const newYaw = (currentYaw + yawStep + 360) % 360;
        dragon.setRotation({ x: pitch, y: newYaw });
        if (Math.abs(yawDiff) < 2) {
            // distance in blocks (not squared)
            const dist = Math.sqrt(distSq);
            // scale = 1 when far (>= MAX_DISTANCE), down to 0 when at PURSUE_UNTIL_DISTANCE
            let scale = (dist - PURSUE_UNTIL_DISTANCE) / (MAX_DISTANCE - PURSUE_UNTIL_DISTANCE);
            scale = Math.max(0, Math.min(1, scale));
            // clamp between 0–1
            // final smooth movement amount
            const scaledMove = MOVE_AMOUNT * scale;
            if (Math.abs(yawDiff) < 2 && scaledMove > 0) {
                dragon.runCommand(`tp @s ^ ^ ^${scaledMove} facing @p`);
            }
        }
    }
}, TICK_INTERVAL);
world.afterEvents.entitySpawn.subscribe(event => {
    const entity = event.entity;
    // Check if the summoned entity is "minecraftstorymode:cluster"
    if (entity.typeId !== "decayed:cluster")
        return;
    // Run the /spreadplayers command first
    // I added 2 spreadplayers one for the basic clusters and one for the beam ones
    system.runTimeout(() => {
        entity.runCommand(`execute as @s[tag=!beam] run spreadplayers ~ ~ 10 40 @s`);
        entity.runCommand(`execute as @s[tag=beam,tag=sm] run spreadplayers ~ ~ 1 5 @s`);
        const detectTwoBlocks = Math.random() < 0.3;
        // 30% chance
        system.runTimeout(() => {
            const pos = entity.location;
            const dimension = entity.dimension;
            // Define positions for block detection
            const firstBlockPos = { x: pos.x, y: pos.y - 2, z: pos.z };
            // Normal block (default)
            const secondBlockPos = { x: pos.x + 1, y: pos.y - 2, z: pos.z - 1 };
            // Second block (30% chance)
            // List of blocks to ignore (not removed or equipped)
            const ignoredBlocks = [
                "minecraft:water",
                "minecraft:flowing_water",
                "minecraft:fire",
                "minecraft:bedrock",
                "minecraft:barrier",
                "minecraft:air",
                "minecraft:end_portal_frame"
            ];
            // Detect and replace first block
            const firstBlock = dimension.getBlock(firstBlockPos);
            let firstBlockId = null;
            if (firstBlock && !ignoredBlocks.includes(firstBlock.typeId)) {
                firstBlockId = firstBlock.typeId;
                firstBlock.setType("minecraft:air");
                // Replace first block with air
            }
            // Detect and replace second block (only if 30% chance hits)
            let secondBlockId = null;
            if (detectTwoBlocks) {
                const secondBlock = dimension.getBlock(secondBlockPos);
                if (secondBlock && !ignoredBlocks.includes(secondBlock.typeId)) {
                    secondBlockId = secondBlock.typeId;
                    secondBlock.setType("minecraft:air");
                    // Replace second block with air
                }
            }
            // Equip blocks in the entity's hands
            if (firstBlockId) {
                system.run(() => {
                    entity.runCommand(`replaceitem entity @s slot.weapon.mainhand 0 ${firstBlockId}`);
                });
            }
            if (secondBlockId) {
                system.run(() => {
                    entity.runCommand(`replaceitem entity @s slot.weapon.mainhand 0 ${firstBlockId}`);
                });
            }
        }, 1);
        // Short delay for stability
    }, 2);
});
//Script For The command block's visuals - makeradam
//world.beforeEvents.worldInitialize.subscribe((event => {

//    event.blockComponentRegistry.registerCustomComponent('decayed:command_block', {
//        onTick(event) {
//            const block = event.block;

//            block.dimension.runCommand(`execute positioned ${block.location.x} ${block.location.y} ${block.location.z} unless entity @e[type=decayed:command_block_visuals,r=1] run summon decayed:command_block_visuals  ${block.location.x} ${block.location.y} ${block.location.z}`);
//        }
//    });
//});

//world.beforeEvents.itemUse.subscribe((event) => {
//  const { itemStack, source } = event;
    
//  if (!source || !source.isPlayer()) return;

//  if (itemStack.typeId === "decayed:ivor_guide_book") {
      
//    const form = new ModalFormData()
//      .title("Ivor's Guide Book")
//      .body("//Test//");

//    form.show(source).catch((error) => {
//      console.warn("Error showing form: " + error);
//    });
//  }
//});
