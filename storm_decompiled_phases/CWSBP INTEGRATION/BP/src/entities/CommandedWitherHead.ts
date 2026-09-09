import { world, system, Player, Entity, GameMode, Dimension, VanillaEntityIdentifier } from "@minecraft/server";
import { WitherStormModConstants } from "../Constants"
import { dimensions, getProperty, playSound, rangeValue, setProperty } from "../exports";

function distance(v1: { x: number; y: number; z: number }, v2: { x: number; y: number; z: number }): number {
    return Math.sqrt((v1.x - v2.x) ** 2 + (v1.y - v2.y) ** 2 + (v1.z - v2.z) ** 2);
}

function isValidSurvivalPlayer(player: Player): boolean {
    try {
        const gm = player.getGameMode();
        return gm !== GameMode.Creative && gm !== GameMode.Spectator;
    } catch {
        return false;
    }
}

function wrapDegrees(degrees: number): number {
    let wrapped = degrees % 360;
    if (wrapped >= 180) wrapped -= 360;
    if (wrapped < -180) wrapped += 360;
    return wrapped;
}

function rotLerp(current: number, target: number, maxChange: number): number {
    let diff = wrapDegrees(target - current);
    if (diff < -maxChange) diff = -maxChange;
    if (diff > maxChange) diff = maxChange;
    return current + diff;
}

interface HeadRotationState {
    currentXRot: number;
    currentYRot: number;
    lerpXRot: number;
    lerpYRot: number;
    lerpXSteps: number;
    lerpYSteps: number;
}

const rotationStates = new Map<string, HeadRotationState>();

system.runInterval(() => {
    const processedHeads = new Set<string>();

    for (const dimension of dimensions) {
        let heads: Entity[];
        try {
            heads = dimension.getEntities({ type: WitherStormModConstants.MOD_ID + ":commanded_wither_head" });
        } catch {
            continue;
        }

        for (const head of heads) {
            if (!head.isValid) continue;

            processedHeads.add(head.id);

            const ridingComp = head.getComponent("riding");
            const parent = ridingComp?.entityRidingOn;
            if (!parent || !parent.isValid) continue;

            const parentYaw = parent.getRotation().y;
            const headVariant = head.getComponent("variant")?.value ?? 0;

            const rideable = parent.getComponent("rideable");
            const riders = rideable?.getRiders() || [];
            const headIndex = riders.findIndex(r => r.id === head.id);

            // Get or initialize rotation state
            let state = rotationStates.get(head.id);
            if (!state) {
                const rot = head.getRotation();
                state = {
                    currentXRot: rot.x,
                    currentYRot: rot.y,
                    lerpXRot: rot.x,
                    lerpYRot: rot.y,
                    lerpXSteps: 0,
                    lerpYSteps: 0
                };
                rotationStates.set(head.id, state);
            }

            // 1. Target Selection
            let target: Entity | undefined = undefined;

            // Prioritize survival players in distance first to prevent target selection flickering
            const players = dimension.getPlayers();
            let closestDist = Infinity;
            let closestPlayer: Player | undefined = undefined;
            for (const p of players) {
                if (!isValidSurvivalPlayer(p)) continue;
                const d = distance(head.location, p.location);
                if (d < 8 && d < closestDist) {
                    closestDist = d;
                    closestPlayer = p;
                }
            }
            if (closestPlayer) {
                target = closestPlayer;
            } else {
                // Central head (variant 1 or 2) prioritizes parent body's target
                if (headVariant === 1 || headVariant === 2) {
                    const parentTarget = parent.target;
                    if (parentTarget && parentTarget.isValid) {
                        target = parentTarget;
                    }
                }

                // Fallback: search for closest valid player or mob within 64 blocks
                if (!target) {
                    let nearby: Entity[] = [];
                    try {
                        nearby = dimension.getEntities({
                            location: head.location,
                            maxDistance: 64,
                            excludeFamilies: ["wither_storm", "wither", "undead", "inanimate", "rocket"],
                            excludeTypes: [
                                WitherStormModConstants.MOD_ID + ":flaming_wither_skull", WitherStormModConstants.MOD_ID + ":blue_flaming_wither_skull", "minecraft:falling_block",
                                "minecraft:boat", "minecraft:armor_stand", "minecraft:painting", "minecraft:tnt", "minecraft:salmon", "minecraft:cod",
                                "minecraft:tropical_fish", "minecraft:squid", "minecraft:drowned", "minecraft:phantom", "minecraft:slime"
                            ], closest: 9
                        });
                    } catch { }

                    let closestMobDist = Infinity;
                    for (const entity of nearby) {
                        if (entity.id === head.id || entity.id === parent.id) continue;
                        if (entity instanceof Player && !isValidSurvivalPlayer(entity)) continue;

                        const dist = distance(head.location, entity.location);
                        if (dist < closestMobDist) {
                            closestMobDist = dist;
                            target = entity;
                        }
                    }
                }
            }

            // 2. Rotate towards target, or face forward/side
            let desiredYaw = parentYaw;
            let desiredPitch = 40;

            const currentRot = { x: state.currentXRot, y: state.currentYRot };
            let nextPitch = currentRot.x;
            let nextYaw = currentRot.y;

            if (target && target.isValid) {
                const headLoc = head.getHeadLocation() || head.location;
                const targetLoc = target.getHeadLocation() || target.location;

                const deltaX = targetLoc.x - headLoc.x;
                const deltaY = targetLoc.y - headLoc.y;
                const deltaZ = targetLoc.z - headLoc.z;
                const d7 = Math.sqrt(deltaX * deltaX + deltaZ * deltaZ);

                desiredYaw = Math.atan2(deltaZ, deltaX) * (180 / Math.PI) - 90;
                desiredPitch = -Math.atan2(deltaY, d7) * (180 / Math.PI);

                // Set step-based lerp values (3 steps for target tracking in Phase <= 3)
                state.lerpXRot = desiredPitch;
                state.lerpYRot = desiredYaw;
                state.lerpXSteps = 3;
                state.lerpYSteps = 3;

                // Clear idle timer
                (state as any).nextTurnTime = undefined;
            } else {
                // If target was just lost, set a cooldown delay before looking randomly
                if ((state as any).nextTurnTime === undefined) {
                    (state as any).nextTurnTime = system.currentTick + 40 + Math.floor(Math.random() * 40);
                }

                // Idle WitherStormLookRandomlyGoal logic
                if (
                    state.lerpXSteps <= 0 && state.lerpYSteps <= 0 &&
                    system.currentTick >= (state as any).nextTurnTime
                ) {
                    const xRotDeg = -140 + Math.random() * 110; // random [-140, -30]
                    const xRot = xRotDeg * (Math.PI / 180);

                    const randomYawOffset = -80 + Math.random() * 160; // random [-80, 80]
                    const yRot = (parentYaw + 90 + randomYawOffset) * (Math.PI / 180);

                    const relX = Math.cos(yRot) * 30;
                    const relY = Math.sin(xRot) * 30;
                    const relZ = Math.sin(yRot) * 30;

                    const d7 = Math.sqrt(relX * relX + relZ * relZ);
                    const targetPitch = -Math.atan2(relY, d7) * (180 / Math.PI);
                    const targetYaw = Math.atan2(relZ, relX) * (180 / Math.PI) - 90;

                    state.lerpXRot = targetPitch;
                    state.lerpYRot = targetYaw;
                    state.lerpXSteps = 12;
                    state.lerpYSteps = 12;

                    (state as any).nextTurnTime = system.currentTick + 20 + Math.floor(Math.random() * 20); // 20 + random(20)
                }

                let idleYaw = parentYaw;
                if (headIndex === 1) idleYaw = parentYaw - 30;
                else if (headIndex === 2) idleYaw = parentYaw + 30;

                desiredYaw = state.lerpYRot ?? idleYaw;
                desiredPitch = state.lerpXRot ?? 40;
            }

            // Apply step-based lerping
            if (state.lerpXSteps > 0) {
                const diff = wrapDegrees(state.lerpXRot - currentRot.x);
                nextPitch = currentRot.x + diff / state.lerpXSteps;
                state.lerpXSteps -= 1;
            } else {
                nextPitch = rotLerp(currentRot.x, desiredPitch, 10);
            }

            if (state.lerpYSteps > 0) {
                const diff = wrapDegrees(state.lerpYRot - currentRot.y);
                nextYaw = currentRot.y + diff / state.lerpYSteps;
                state.lerpYSteps -= 1;
            } else {
                let idleYaw = parentYaw;
                if (headIndex === 1) idleYaw = parentYaw - 30;
                else if (headIndex === 2) idleYaw = parentYaw + 30;
                nextYaw = rotLerp(currentRot.y, idleYaw, 10);
            }

            // Clamp rotation to preserve neck limits relative to body (±80 degrees clamp)
            let relativeYaw = wrapDegrees(nextYaw - parentYaw);
            relativeYaw = Math.max(-80, Math.min(80, relativeYaw));
            nextYaw = parentYaw + relativeYaw;

            nextPitch = Math.max(-80, Math.min(80, nextPitch));

            state.currentXRot = nextPitch;
            state.currentYRot = nextYaw;

            try {
                head.setRotation({ x: nextPitch, y: nextYaw });
            } catch { }

            // 3. Shooting Logic
            // If evolved head (variant 2) has its tractor beam active, skip shooting skulls
            if (headVariant === 2 && head.getProperty(WitherStormModConstants.MOD_ID + ":has_beam")) {
                continue;
            }

            let shootCooldown = (getProperty(head, "shootCooldown") as number) ?? 0;
            const variant = head.getComponent("variant")?.value ?? 0
            if (shootCooldown > 0) {
                setProperty(head, "shootCooldown", shootCooldown - 1);
            } else if (target && target.isValid) {
                // Shoot skull!
                const headLoc = head.getHeadLocation() || head.location;
                const viewDir = head.getViewDirection();
                const spawnLoc = {
                    x: headLoc.x + viewDir.x * 1.5,
                    y: headLoc.y + viewDir.y * 1.5,
                    z: headLoc.z + viewDir.z * 1.5
                };

                const projType = headVariant === 3 ? WitherStormModConstants.MOD_ID + ":wither_skull" : WitherStormModConstants.MOD_ID + ":flaming_wither_skull";
                try {
                    const projectile = dimension.spawnEntity(projType as VanillaEntityIdentifier, spawnLoc);
                    const projComp = projectile.getComponent("projectile");
                    if (projComp) {
                        projComp.owner = head;
                        const speed = projType === WitherStormModConstants.MOD_ID + ":wither_skull" ? 1.0 : 0.85;
                        projComp.shoot({
                            x: viewDir.x * speed,
                            y: viewDir.y * speed,
                            z: viewDir.z * speed
                        });
                    }

                    // Sound / visual effects
                    if (projType === WitherStormModConstants.MOD_ID + ":wither_skull") {
                        playSound(dimension, head.location, 60, "mob.wither.shoot", 1.0);
                    } else {
                        playSound(dimension, head.location, 70, "mob.commanded_wither.shoot", 0.9);
                        if (variant == 2) head.playAnimation("animation.wither_storm_head.roar");
                    }
                } catch (e) {
                    console.warn(`Failed to spawn commanded wither head projectile: ${e}`);
                }

                // Randomize next cooldown (side heads shoot faster: 40-60 ticks, main head: 80-180 ticks)
                const nextCooldown = headVariant === 3 ? rangeValue(40, 60) : rangeValue(80, 180)
                setProperty(head, "shootCooldown", nextCooldown);
            }
        }
    }

    // Cleanup rotation states for heads that no longer exist or are unloaded
    for (const id of rotationStates.keys()) {
        if (!processedHeads.has(id)) {
            rotationStates.delete(id);
        }
    }
}, 1);
