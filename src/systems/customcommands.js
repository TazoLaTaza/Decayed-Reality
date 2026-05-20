import { system, world, CommandPermissionLevel, CustomCommandParamType } from "@minecraft/server";
import { cache } from "./cache.js";
import { tryGenerateBowels, getBowelsSpawn } from "./bowelsGenerator.js";

function getNearestStorm(loc) {
    const withers = cache.commandedWithers || [];
    const dragons = cache.dragons || [];
    
    // Wither Storm is an ender_dragon under the hood, filter them
    const validStorms = [...withers];
    for (const d of dragons) {
        if (!d || !d.isValid) continue;
        try {
            const fam = d.getComponent("minecraft:type_family");
            if (fam && (fam.hasTypeFamily("main_wither_storm") || fam.hasTypeFamily("wither_storm"))) {
                validStorms.push(d);
            }
        } catch {}
    }

    if (validStorms.length === 0) return null;

    let nearest = null;
    let minD2 = Infinity;
    for (const storm of validStorms) {
        if (!storm?.isValid) continue;
        const dx = storm.location.x - loc.x;
        const dy = storm.location.y - loc.y;
        const dz = storm.location.z - loc.z;
        const d2 = dx*dx + dy*dy + dz*dz;
        if (d2 < minD2) {
            minD2 = d2;
            nearest = storm;
        }
    }
    return nearest;
}

// Map phase numbers to event names
const PHASE_EVENTS = {
    "1": "decayed:devour_phase1",
    "2": "decayed:devour_phase2",
    "3": "decayed:devour_phase3",
    "4": "decayed:phase4",
    "5": "decayed:phase5",
    "6": "decayed:devour_phase6",
    "7": "decayed:devour_phase7"
};

// Map vortex levels
const VORTEX_EVENTS = {
    "0": "devour:debris_vortex_level0",
    "1": "devour:debris_vortex_level1",
    "2": "devour:debris_vortex_level2",
    "3": "devour:debris_vortex_level3",
    "4": "devour:debris_vortex_level4",
    "5": "devour:debris_vortex_level5"
};

system.beforeEvents.startup.subscribe((event) => {
    const registry = event.customCommandRegistry;

    const drConfig = {
        name: "decayed:decayedreality",
        description: "Advanced Decayed Reality Wither Storm Controls",
        permissionLevel: CommandPermissionLevel.Any, // As requested
        mandatoryParameters: [
            { name: "action", type: CustomCommandParamType.String }
        ],
        optionalParameters: [
            { name: "arg1", type: CustomCommandParamType.String },
            { name: "arg2", type: CustomCommandParamType.String }
        ]
    };

    registry.registerCommand(drConfig, (origin, action, arg1, arg2) => {
        const player = origin.sourceEntity;
        if (!player || player.typeId !== "minecraft:player") return { status: 1, message: "Players only" };
        
        const loc = player.location;
        const dim = player.dimension;
        const actionLower = action.toLowerCase();

        // -------------------------------------
        // 1. SPAWN COMMANDS
        // -------------------------------------
        if (actionLower === "spawn") {
            const phase = arg1 || "1";
            
            try {
                const storm = dim.spawnEntity("decayed:commanded_wither", {x: loc.x, y: loc.y + 10, z: loc.z});
                if (PHASE_EVENTS[phase]) {
                    storm.triggerEvent(PHASE_EVENTS[phase]);
                    player.sendMessage(`§aSpawned Wither Storm at Phase ${phase}`);
                } else {
                    player.sendMessage(`§eSpawned Wither Storm (Unknown phase: ${phase})`);
                }
            } catch (e) {
                player.sendMessage(`§cFailed to spawn: ${e}`);
            }
            return { status: 0, message: "Spawn executed" };
        }

        // -------------------------------------
        // 2. KILL ALL COMMANDS
        // -------------------------------------
        if (actionLower === "killall") {
            const storms = cache.commandedWithers || [];
            let count = 0;
            for (const storm of storms) {
                if (storm?.isValid) {
                    try { storm.remove(); count++; } catch {}
                }
            }
            // Also grab heads
            const heads = cache.stormHeads || [];
            for (const head of heads) {
                if (head?.isValid) {
                    try { head.remove(); count++; } catch {}
                }
            }
            player.sendMessage(`§aRemoved ${count} Wither Storm entities.`);
            return { status: 0, message: "Killall executed" };
        }

        // -------------------------------------
        // 3. PHASE / EVOLVE COMMANDS
        // -------------------------------------
        if (actionLower === "phase") {
            const storm = getNearestStorm(loc);
            if (!storm) {
                player.sendMessage("§cNo Wither Storm found nearby.");
                return { status: 1 };
            }
            if (!arg1 || !PHASE_EVENTS[arg1]) {
                player.sendMessage("§cInvalid phase. Use: /dr phase <1-7>");
                return { status: 1 };
            }
            try {
                storm.triggerEvent(PHASE_EVENTS[arg1]);
                player.sendMessage(`§aSet nearest Wither Storm to Phase ${arg1}`);
            } catch {}
            return { status: 0 };
        }

        if (actionLower === "evolve") {
            const storm = getNearestStorm(loc);
            if (!storm) { player.sendMessage("§cNo Wither Storm found nearby."); return { status: 1 }; }
            
            // Native trigger for next phase event based on internal system limits
            // This forces the procedural mass to spike and jump to the next threshold
            try {
                const currentMass = storm.getDynamicProperty("decayed:mass") ?? 0;
                storm.setDynamicProperty("decayed:mass", currentMass + 1500); 
                player.sendMessage(`§aForced mass injection. Evolution should trigger momentarily.`);
            } catch {}
            return { status: 0 };
        }

        if (actionLower === "mass") {
            const storm = getNearestStorm(loc);
            if (!storm) { player.sendMessage("§cNo Wither Storm found nearby."); return { status: 1 }; }
            
            const massValue = parseInt(arg1);
            if (isNaN(massValue)) {
                player.sendMessage("§cInvalid mass value. Use: /decayedreality mass <number>");
                return { status: 1 };
            }
            
            try {
                storm.setDynamicProperty("decayed:mass", massValue); 
                player.sendMessage(`§aSet nearest Wither Storm mass to ${massValue}.`);
            } catch {}
            return { status: 0 };
        }

        if (actionLower === "pause" || actionLower === "resume") {
            const storm = getNearestStorm(loc);
            if (!storm) { player.sendMessage("§cNo Wither Storm found nearby."); return { status: 1 }; }
            const ev = actionLower === "pause" ? "decayed:procedural_evolve_off" : "decayed:procedural_evolve_on";
            try {
                storm.triggerEvent(ev);
                player.sendMessage(`§aProcedural evolution ${actionLower}d for nearest storm.`);
            } catch {}
            return { status: 0 };
        }

        // -------------------------------------
        // 4. VORTEX OVERRIDE
        // -------------------------------------
        if (actionLower === "vortex") {
            const storm = getNearestStorm(loc);
            if (!storm) { player.sendMessage("§cNo Wither Storm found nearby."); return { status: 1 }; }
            if (!arg1 || !VORTEX_EVENTS[arg1]) {
                player.sendMessage("§cInvalid vortex level. Use: /dr vortex <0-5>");
                return { status: 1 };
            }
            try {
                storm.triggerEvent(VORTEX_EVENTS[arg1]);
                player.sendMessage(`§aSet debris vortex level to ${arg1}`);
            } catch {}
            return { status: 0 };
        }

        // -------------------------------------
        // 5. TARGET COMMANDS
        // -------------------------------------
        if (actionLower === "target") {
            const storm = getNearestStorm(loc);
            if (!storm) { player.sendMessage("§cNo Wither Storm found nearby."); return { status: 1 }; }
            
            if (arg1) {
                // If the player provided a name, try to tag them so the storm prioritizes them
                player.dimension.runCommand(`tag "${arg1}" add storm_target`);
                player.sendMessage(`§aSet ${arg1} as priority target for storms.`);
            } else {
                player.dimension.runCommand(`tag @s add storm_target`);
                player.sendMessage(`§aSet yourself as priority target.`);
            }
            return { status: 0 };
        }
        
        if (actionLower === "cleartarget") {
            player.dimension.runCommand(`tag @a remove storm_target`);
            player.sendMessage(`§aCleared all priority targets.`);
            return { status: 0 };
        }

        // -------------------------------------
        // 6. DEBUG COMMAND
        // -------------------------------------
        if (actionLower === "debug") {
            const storm = getNearestStorm(loc);
            if (!storm) { player.sendMessage("§cNo Wither Storm found nearby."); return { status: 1 }; }
            
            const mark = storm.getComponent("minecraft:mark_variant")?.value ?? 0;
            const mass = storm.getDynamicProperty("decayed:mass") ?? 0;
            const state = storm.getDynamicProperty("q_last_action") ?? 0;
            const stateName = state === 0 ? "Aggressive" : state === 1 ? "Defensive" : "Siege";

            player.sendMessage(`§d--- Wither Storm Debug ---`);
            player.sendMessage(`§7ID: §f${storm.id}`);
            player.sendMessage(`§7Variant/Phase: §f${mark}`);
            player.sendMessage(`§7Mass: §f${mass}`);
            player.sendMessage(`§7AI State: §f${stateName}`);
            player.sendMessage(`§7Location: §f${Math.floor(storm.location.x)}, ${Math.floor(storm.location.y)}, ${Math.floor(storm.location.z)}`);
            return { status: 0 };
        }

        // -------------------------------------
        // 7. BOWELS COMMAND
        // -------------------------------------
        if (actionLower === "bowels") {
            const sub = (arg1 || "enter").toLowerCase();

            if (sub === "enter") {
                const bowelsDim = world.getDimension("decayed:bowels");
                player.sendMessage("§5[Bowels]§f Entering the bowels of the storm...");

                // Save return position
                player.setDynamicProperty("bowels_return_x", loc.x);
                player.setDynamicProperty("bowels_return_y", loc.y);
                player.setDynamicProperty("bowels_return_z", loc.z);
                player.setDynamicProperty("bowels_return_dim", dim.id);

                try {
                    player.runCommand("camera @s fade time 0.5 3 0.5 color 255 20 147");
                    player.runCommand("title @s times 1 60 10");
                    player.runCommand("title @s title §4§lEntering the Bowels§r");
                } catch {}

                tryGenerateBowels(bowelsDim).then(() => {
                    system.runTimeout(() => {
                        try {
                            const spawn = getBowelsSpawn();
                            player.teleport(spawn, { dimension: bowelsDim, keepVelocity: false });
                            system.runTimeout(() => {
                                try { player.runCommand("fog @s push decayed:bowels_fog bowels_fog_layer"); } catch {}
                                try { player.runCommand("playsound bowels.ambient @s ~ ~ ~ 1.0 1.0"); } catch {}
                            }, 10);
                        } catch (e) {
                            player.sendMessage(`§c[Bowels] Teleport failed: ${e}`);
                        }
                    }, 15);
                });
                return { status: 0 };
            }

            if (sub === "exit") {
                const retX = player.getDynamicProperty("bowels_return_x");
                const retY = player.getDynamicProperty("bowels_return_y");
                const retZ = player.getDynamicProperty("bowels_return_z");
                const retDim = player.getDynamicProperty("bowels_return_dim");

                try { player.runCommand("fog @s remove bowels_fog_layer"); } catch {}
                try {
                    player.runCommand("camera @s fade time 0.5 2 0.5 color 20 0 40");
                    player.runCommand("title @s times 1 40 10");
                    player.runCommand("title @s title §d§lEscaping the Storm§r");
                } catch {}

                const targetDim = retDim ? world.getDimension(retDim) : world.getDimension("minecraft:overworld");
                const targetPos = (retX != null) ? { x: retX, y: retY, z: retZ } : { x: 0, y: 70, z: 0 };

                system.runTimeout(() => {
                    try {
                        player.teleport(targetPos, { dimension: targetDim, keepVelocity: false });
                        player.sendMessage("§5[Bowels]§a You escaped the storm.");
                    } catch (e) {
                        player.sendMessage(`§c[Bowels] Exit failed: ${e}`);
                    }
                }, 15);
                return { status: 0 };
            }

            if (sub === "reset") {
                world.setDynamicProperty("bowels_generated", undefined);
                player.sendMessage("§5[Bowels]§e Arena generation flag reset. It will regenerate on next entry.");
                return { status: 0 };
            }

            player.sendMessage("§cUsage: /decayedreality bowels [enter|exit|reset]");
            return { status: 1 };
        }

        // -------------------------------------
        // 8. HELP COMMAND
        // -------------------------------------
        if (actionLower === "help") {
            player.sendMessage(`§d--- Wither Storm Commands Help ---`);
            player.sendMessage(`§e/decayedreality spawn [1-7]§7: Spawn a storm at a specific phase.`);
            player.sendMessage(`§e/decayedreality killall§7: Safely despawn all storms and heads.`);
            player.sendMessage(`§e/decayedreality phase <1-7>§7: Instantly force the nearest storm to a phase.`);
            player.sendMessage(`§e/decayedreality evolve§7: Force an immediate natural procedural evolution.`);
            player.sendMessage(`§e/decayedreality mass <number>§7: Set the exact procedural mass of the nearest storm.`);
            player.sendMessage(`§e/decayedreality pause/resume§7: Freeze/unfreeze procedural growth.`);
            player.sendMessage(`§e/decayedreality target [player]§7: Force storms to prioritize a player (or yourself).`);
            player.sendMessage(`§e/decayedreality cleartarget§7: Reset targeting priority.`);
            player.sendMessage(`§e/decayedreality vortex <0-5>§7: Override the debris vortex level.`);
            player.sendMessage(`§e/decayedreality bowels [enter|exit|reset]§7: Enter/exit the bowels dimension.`);
            player.sendMessage(`§e/decayedreality debug§7: Print nearest storm stats to chat.`);
            return { status: 0 };
        }

        // -------------------------------------
        // UNKNOWN COMMAND
        // -------------------------------------
        player.sendMessage(`§cUnknown action: ${action}`);
        player.sendMessage(`§7Available: help, spawn, killall, phase, evolve, mass, pause, resume, vortex, target, cleartarget, bowels, debug`);
        return { status: 1 };
    });

    // -------------------------------------
    // EASTER EGG COMMAND
    // -------------------------------------
    const fukConfig = {
        name: "decayed:fuk",
        description: "it's so sad that steves jobs died of ligma",
        permissionLevel: CommandPermissionLevel.Any
    };

    registry.registerCommand(fukConfig, (origin) => {
        const player = origin.sourceEntity;
        if (!player || player.typeId !== "minecraft:player") return { status: 1 };
        
        const loc = player.location;
        const storm = getNearestStorm(loc);
        if (!storm) {
            player.sendMessage("§cNo Wither Storm found nearby to witness this moment.");
            return { status: 1 };
        }

        const pName = player.nameTag || player.name;

        // 1. Initial blue text from the player
        world.sendMessage(`§b<${pName}> it's so sad that steve jobs died of ligma`);

        // 2. Wait 40 ticks (2 seconds)
        system.runTimeout(() => {
            // Wither storm asks in purple text
            world.sendMessage(`§5<Wither Storm> who the hell is steve jobs`);
            
            // 3. Wait 40 ticks
            system.runTimeout(() => {
                if (!player || !player.isValid) return;
                world.sendMessage(`§a<${pName}> §fligma balls`);
                
                // 4. Wait 10 ticks and kill
                system.runTimeout(() => {
                    // Use dimension runCommand to ensure all parts of the wither storm die instantly
                    try { player.dimension.runCommand("kill @e[family=main_wither_storm]"); } catch {}
                    try { player.dimension.runCommand("kill @e[family=wither_storm_head]"); } catch {}
                    world.sendMessage(`§e* The Wither Storm was annihilated by ligma *`);
                }, 10);
            }, 40);
        }, 40);

        return { status: 0, message: "Easter egg triggered" };
    });
});
