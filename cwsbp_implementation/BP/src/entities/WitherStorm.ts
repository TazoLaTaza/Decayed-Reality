import {
    world, system, GameMode, Entity, Player,
    ItemStack,
    EntityDamageCause
} from "@minecraft/server"
import {
    Dimension, VanillaEntityIdentifier, Vector3
} from "@minecraft/server"
import {
    dimensions, markVariantToPhase, playSound,
    findAmulet, getConsumedObjects, calculateAngle, adjustAngle,
    offsetLocation,
    distance,
    rangeValue,
    setProperty,
    getProperty,
    relativePosition,
    isWitherStorm,
    alignToMiddle
} from "../exports"

import { WitherStormModConstants } from "../Constants"
import { WitherStormModConfig } from "../config"
import { VanillaJukeBox } from "../lib/VanillaJukeBox"
import { WitherStormFlying } from "../lib/WitherStormFlying"
import { updateHeadPositions } from "./WitherStormHead"
import { scriptevent } from "../systems/PlayerEffectsSystem"

const jukeboxTracker = new VanillaJukeBox()
const stormFlying = new WitherStormFlying()
const commandedFlying = new WitherStormFlying()
export let target: Entity | Vector3 | undefined
const { afterEvents, beforeEvents } = world

export function bowels(player: Player, witherStorm: Entity): void {
    player.teleport({ x: 0, y: 0, z: 0 }, { dimension: world.getDimension(WitherStormModConstants.MOD_ID + ":bowels") })
}

const PROPERTY_NAMES = [
    "witherstormmod:segment1_x",
    "witherstormmod:segment1_y_idle",
    "witherstormmod:segment1_z",
    "witherstormmod:segment2_x",
    "witherstormmod:segment2_y_idle",
    "witherstormmod:segment2_z"
];

const bossbarActive = new Set<string>()
export async function bossbarHealth(entity: Entity) {
    try {
        if (!entity?.isValid) return;
        if (bossbarActive.has(entity.id)) return;
        bossbarActive.add(entity.id)
        try {
            const health = entity.getComponent("health")
            if (!health) return
            await system.waitTicks(1)
            if (!entity?.isValid) { bossbarActive.delete(entity.id); return }
            if (entity.getProperty(WitherStormModConstants.MOD_ID + ":death")) {
                entity.kill()
                bossbarActive.delete(entity.id)
                return
            } else if (health.currentValue + 1 == 1025) { bossbarActive.delete(entity.id); return }
            health.setCurrentValue(health.currentValue + 1)
            await system.waitTicks(1)
        } finally {
            if (entity?.isValid) bossbarActive.delete(entity.id)
            else bossbarActive.delete(entity.id)
        }
    } catch { }
}

export async function fixStormDistance(player: Player, dimension: Dimension): Promise<void> {
    if (!player?.isValid) return
    const storms = dimension.getEntities({ type: "minecraft:ender_dragon", families: ["wither_storm"], excludeTags: ["wither_storm_head"] }).filter(s => s.getProperty(WitherStormModConstants.MOD_ID + ":distant_rendering"))
    const camera = player.camera
    if (!camera) return

    if (!storms[0]) return

    const preLength = storms.length
    let length = 0

    for (const entity of storms) {
        if (!player?.isValid) return
        if (!entity?.isValid) continue
        const { location } = entity
        length++

        camera.setCamera("minecraft:free", { location })
        if (preLength === length) {
            let i = 0
            const tick = system.runInterval(() => {
                if (!player?.isValid) {
                    system.clearRun(tick)
                    return
                }
                camera.clear()

                if (i > 40) system.clearRun(tick)
                i++
            }, 1)
        } else await system.waitTicks(1)
    }
}

// 1. Invulnerability Timing
system.runInterval(() => {
    dimensions.forEach(dimension => {
        const cWither = dimension.getEntities({ type: WitherStormModConstants.MOD_ID + ":wither_storm" })
        for (const entity of cWither) {
            let newTime = entity.getProperty(WitherStormModConstants.MOD_ID + ":invulnerability_time") as number;
            const markVariant = entity.getComponent("mark_variant")?.value ?? 0
            entity.clearVelocity()
            if (newTime === 0) {
                entity.triggerEvent("vulnerable")
                entity.triggerEvent(`phase${markVariantToPhase(entity.typeId, markVariant)}`)
                playSound(dimension, entity.location, 64, "mob.wither.spawn", 0.5)
                dimension.createExplosion(entity.location, 12.1)
            }
            entity.setProperty(WitherStormModConstants.MOD_ID + ":invulnerability_time", Math.max(-1, newTime - 1))
        }
    })
}, 20)

// 2. Spawn / toggle sky & Bossbar update & Bowels entry & Movement tick loop
system.runInterval(() => {
    dimensions.forEach(dimension => {
        const witherStorm = dimension.getEntities({ type: "minecraft:ender_dragon" })
            .filter(entity => entity.getProperty(WitherStormModConstants.MOD_ID + ":dragon_or_storm") === "storm")
        const specialStatesEntities = dimension.getEntities()
        const commandedWither = dimension.getEntities({ type: WitherStormModConstants.MOD_ID + ":wither_storm" })
        const darkSkies = dimension.getEntities({ families: ["dark_sky"] });
        const players = dimension.getPlayers()

        // Dark sky positioning/logic for existing sky entities
        for (const sky of darkSkies) {
            try {
                const skyLoc = sky.location

                const nearbyStorm = dimension.getEntities({
                    families: ["wither_storm_body"]
                }).find(s => s.id == getProperty(sky, "stormId") && !s.getProperty(WitherStormModConstants.MOD_ID + ":death") && (!s.getProperty(WitherStormModConstants.MOD_ID + ":is_playing_dead") || s.getProperty(WitherStormModConstants.MOD_ID + ":has_risen")));

                if (!nearbyStorm) {
                    sky.remove()
                    continue;
                }
                const markVariant = nearbyStorm.getComponent("mark_variant")?.value ?? 0
                if (nearbyStorm) sky.teleport(offsetLocation(nearbyStorm.location, 0, markVariant > 3 ? 40 : 10, 0))
                markVariant > 3 ? sky.addTag("dark_sky") : sky.removeTag("dark_sky")
                const skulls = dimension.getEntities({
                    type: "minecraft:wither_skull_dangerous",
                    location: skyLoc,
                    maxDistance: 15
                });

                for (const skull of skulls) {
                    try {
                        skull.remove()
                    } catch { }
                }
            } catch (e) {
                console.warn(e);
            }
        }

        // Wither Storm main logic
        witherStorm.forEach(storm => {
            const isPlayingDead = storm.getProperty(WitherStormModConstants.MOD_ID + ":is_playing_dead")
            const hasRisen = storm.getProperty(WitherStormModConstants.MOD_ID + ":has_risen")
            if (!storm?.isValid || !storm) return;
            const markVar = storm.getComponent("mark_variant")?.value ?? 0
            // Bowels ready check
            try {
                if (storm.getProperty(WitherStormModConstants.MOD_ID + ":is_bowels_ready")) {

                    const nearbyPlayers = dimension.getPlayers({
                        location: relativePosition(storm, 0, isPlayingDead ? 25 : 41, isPlayingDead ? -41 : 25),
                        maxDistance: 6.8, excludeGameModes: [GameMode.Spectator]
                    });

                    if (nearbyPlayers.length > 0 && nearbyPlayers[0].dimension.id != WitherStormModConstants.MOD_ID + ":bowels") {
                        bowels(nearbyPlayers[0], storm)
                    }
                }
            } catch { }
            const sLoc = storm.location
            let sky: Entity
            // Bossbar update
            if (storm.getProperty(WitherStormModConstants.MOD_ID + ":death")) {
                const velY = -0.1
                const segment1 = relativePosition(storm, 80, 16, 32)
                const segment2 = relativePosition(storm, -80, 16, 32)
                if (Math.random() < 0.4) dimension.spawnEntity("witherstormmod:falling_block" as VanillaEntityIdentifier, Math.random() < 0.7 && markVar >= 5 ? sLoc : Math.random() < 0.7 && markVar >= 5 && dimension.isChunkLoaded(sLoc) ? segment1 : markVar >= 5 && dimension.isChunkLoaded(sLoc) ? segment2 : sLoc, { spawnEvent: Math.random() <= 0.4 ? "big_cluster" : "minecraft:entity_spawned" })
                storm.clearVelocity()
                storm.teleport({
                    x: storm.location.x,
                    y: storm.location.y + velY,
                    z: storm.location.z
                }, {
                    keepVelocity: false
                })
                updateHeadPositions(storm)
                return;
            } else {
                bossbarHealth(storm)
            }
            try {
                if (!darkSkies.find(s => getProperty(s, "stormId") == storm.id)) {
                    if (storm.hasTag("dark_sky") && (!storm.getProperty(WitherStormModConstants.MOD_ID + ":is_playing_dead") && storm.getProperty(WitherStormModConstants.MOD_ID + ":has_risen"))) {
                        sky = storm.dimension.spawnEntity("misc:dark_sky" as VanillaEntityIdentifier, sLoc)
                        sky.setDynamicProperty("stormId", storm.id)
                        sky.setRotation(storm.getRotation())
                    } else if (!storm.getProperty(WitherStormModConstants.MOD_ID + ":is_playing_dead")) {
                        sky = storm.dimension.spawnEntity("misc:sky" as VanillaEntityIdentifier, sLoc)
                        sky.setDynamicProperty("stormId", storm.id)
                        sky.setRotation(storm.getRotation())
                    }
                }
            } catch { }
            const stormMarkComp = storm.getComponent("mark_variant");
            if (!stormMarkComp) return;
            const stormMark = stormMarkComp.value;
            const getTopmostBlock = storm.dimension.getTopmostBlock(sLoc, sLoc.y)
            const heightAboveGround = !getTopmostBlock ? WitherStormModConfig.flyingHeight : sLoc.y - getTopmostBlock.location.y;
            const speed = getProperty(storm, "fallingSpeed") as number ?? -0.15
            const playerFol = players.find(p => p.hasTag("follow"));
            const playerAmu = players.find(p => findAmulet(p));
            if (system.currentTick % 20 === 0) {
                jukeboxTracker.scanForActiveJukeboxes(storm.dimension, sLoc, 64)
                jukeboxTracker.prune(storm.dimension, sLoc, 128)
            }

            const nearestJukebox = jukeboxTracker.getNearestJukebox(sLoc)
            if (nearestJukebox && !storm.hasTag("distract")) {
                storm.addTag("distract")
            }
            // if (storm.hasTag("distract") && (!nearestJukebox || !jukeboxTracker.hasActiveJukeboxes())) {
            //     storm.removeTag("distract")
            // }
            if (heightAboveGround <= WitherStormModConfig.flyingHeight && hasRisen) {
                storm.teleport(offsetLocation(storm.location, 0, isPlayingDead ? 0.32 : 0, 0));
            }
            if (isPlayingDead) {
                const topBlock1 = dimension.getTopmostBlock(relativePosition(storm, 80, 16, 32));
                const topBlock2 = dimension.getTopmostBlock(relativePosition(storm, -80, 16, 32));

                const offset1 = topBlock1 ? (topBlock1.y - sLoc.y) * 2 - 48 : -48;

                const offset2 = topBlock2 ? (topBlock2.y - sLoc.y) * 2 - 48 : -48;
                storm.triggerEvent("phase" + markVariantToPhase("minecraft:ender_dragon", stormMark))
                if (!storm.getProperty(WitherStormModConstants.MOD_ID + ":rising")) {
                    storm.setProperty("witherstormmod:segment1_y", offset1)
                    storm.setProperty("witherstormmod:segment2_y", offset2)
                }
                if ((heightAboveGround >= 8 && !dimension.getBlock(offsetLocation(sLoc, 0, -8, 0))?.isLiquid) && !hasRisen) {
                    if (!hasRisen) storm.teleport(offsetLocation(storm.location, 0, speed, 0));
                    if (Math.random() < 0.3) dimension.spawnEntity("witherstormmod:falling_block" as VanillaEntityIdentifier, sLoc)
                    storm.setProperty(WitherStormModConstants.MOD_ID + ":on_ground", false);
                } else {

                    storm.setProperty(
                        WitherStormModConstants.MOD_ID + ":on_ground",
                        !hasRisen
                    );

                    (async () => {
                        try {
                            if (getProperty(storm, "has_placed")) return;

                            storm.setProperty(WitherStormModConstants.MOD_ID + "has_risen", false);

                            await system.waitTicks(40);

                            setProperty(storm, "has_placed", true);
                            world.tickingAreaManager.createTickingArea("WS_DeadBody", { dimension: storm.dimension, from: offsetLocation(sLoc, -39, -17, -39), to: offsetLocation(sLoc, 39, -17, 39) })
                            world.structureManager.place("WS_DeadBody", storm.dimension, offsetLocation(sLoc, -39, -17, -39))
                        } catch { }
                    })();
                }
            }

            if (storm.hasTag("distract") && nearestJukebox) {
                target = nearestJukebox;
            } else if ((playerFol || playerAmu) && !isPlayingDead) {
                target = playerAmu || playerFol;
            }
            // Target is in spectator mode or distracted? Wander.
            if (storm.hasTag("distract") && !isPlayingDead || (target instanceof Player && target.getGameMode() == GameMode.Spectator)) {
                let wanderTarget: Vector3;
                const wx = getProperty(storm, "wanderX") as number | undefined;
                const wy = getProperty(storm, "wanderY") as number | undefined;
                const wz = getProperty(storm, "wanderZ") as number | undefined;

                if (wx === undefined || wy === undefined || wz === undefined) {
                    wanderTarget = undefined as any;
                } else {
                    wanderTarget = { x: wx, y: wy, z: wz };
                }
                if (
                    !wanderTarget || distance(sLoc, wanderTarget) >= 200 ||
                    distance(sLoc, wanderTarget) < 80 && rangeValue(0, 80) < 1
                ) {
                    const angle = Math.random() * Math.PI * 2;
                    const dist = rangeValue(100, 196);

                    wanderTarget = {
                        x: sLoc.x + Math.cos(angle) * dist,
                        y: sLoc.y,
                        z: sLoc.z + Math.sin(angle) * dist
                    };

                    setProperty(storm, "wanderX", wanderTarget.x);
                    setProperty(storm, "wanderY", wanderTarget.y);
                    setProperty(storm, "wanderZ", wanderTarget.z);
                }

                target = wanderTarget;
            }

            if (target && !isPlayingDead) {
                let isTargetStationary = true;

                if (target instanceof Player && target.getGameMode() != GameMode.Spectator) {
                    try {
                        const vel = target.getVelocity();
                        isTargetStationary =
                            Math.abs(vel.x) < 0.01 &&
                            Math.abs(vel.y) < 0.01 &&
                            Math.abs(vel.z) < 0.01;
                    } catch { }
                    const riding = target.getComponent("riding")
                    if (!isTargetStationary && riding) {
                        if (riding.entityRidingOn) {
                            scriptevent(target, WitherStormModConstants.MOD_ID + ":boating", "on_entry", storm)
                            scriptevent(target, WitherStormModConstants.MOD_ID + ":boating", "on_tick", storm)
                        }
                    } else scriptevent(target, WitherStormModConstants.MOD_ID + ":boating", "on_exit", storm)
                }

                const phase = markVariantToPhase(storm.typeId, stormMark);
                const isDistracted = storm.hasTag("distract");
                const currentVelocity = storm.getVelocity();

                const velocity = stormFlying.doFlying(
                    storm,
                    currentVelocity,
                    target,
                    phase,
                    WitherStormModConfig,
                    isDistracted,
                    system.currentTick,
                    isTargetStationary
                );

                const currentRot = storm.getRotation();
                let targetYaw = currentRot.y;

                const targetPos = target instanceof Entity ? target.location : target;

                const targetAngle = calculateAngle(sLoc, targetPos);
                targetYaw = adjustAngle(storm.getRotation(), targetAngle, 0.02);
                storm.clearVelocity();
                storm.teleport(
                    {
                        x: sLoc.x + velocity.x,
                        y: sLoc.y + velocity.y,
                        z: sLoc.z + velocity.z
                    }
                );
                storm.setRotation(
                    {
                        x: currentRot.x,
                        y: distance(targetPos, sLoc) > (stormMark >= 5 ? 150 : 0) ? targetYaw : currentRot.y
                    }
                )
            }

            updateHeadPositions(storm);


        })
        specialStatesEntities.forEach(entity => {
            if (!entity.isValid || !entity.getComponent("type_family")?.hasTypeFamily("wither_storm")
                || (entity.typeId != "minecraft:ender_dragon" && entity.typeId != WitherStormModConstants.MOD_ID + ":wither_storm") &&
                entity.typeId != WitherStormModConstants.MOD_ID + ":commanded_wither_head" && entity.typeId != WitherStormModConstants.MOD_ID + ":wither_storm_head") return
            const specialStates = WitherStormModConstants.isAprilFools ? "april_fools" : WitherStormModConstants.isHalloween ? "spooky" : WitherStormModConstants.isXmas ? "xmas" : undefined
            if (specialStates) entity.setProperty(WitherStormModConstants.MOD_ID + ":special_states", specialStates)
            else entity.resetProperty(WitherStormModConstants.MOD_ID + ":special_states")
        })
        // Commanded Wither
        commandedWither.forEach(cWither => {
            if (!cWither?.isValid) return;


            // Bedrock health balancing
            if (WitherStormModConfig.bedrockBalancing) {
                if (!cWither.getEffect("health_boost")) {
                    try {
                        const health = cWither.getComponent("health");
                        if (health && cWither.getProperty(WitherStormModConstants.MOD_ID + ":invulnerable") == false) {
                            const ratio = health.currentValue / health.effectiveMax;
                            cWither.addEffect("health_boost", 20000000, { amplifier: 49, showParticles: false });
                            system.run(() => {
                                if (cWither.isValid) {
                                    const newHealth = cWither.getComponent("health");
                                    if (newHealth) newHealth.setCurrentValue(Math.ceil(ratio * newHealth.effectiveMax));
                                }
                            });
                        }
                    } catch (e) {
                        console.warn("Error applying bedrock balancing health boost:", e);
                    }
                }
            } else {
                if (cWither.getEffect("health_boost")) {
                    try {
                        const health = cWither.getComponent("health");
                        if (health) {
                            const ratio = health.currentValue / health.effectiveMax;
                            cWither.removeEffect("health_boost");
                            system.run(() => {
                                if (cWither.isValid) {
                                    const newHealth = cWither.getComponent("health");
                                    if (newHealth) newHealth.setCurrentValue(Math.ceil(ratio * newHealth.effectiveMax));
                                }
                            });
                        }
                    } catch (e) {
                        console.warn("Error removing bedrock balancing health boost:", e);
                    }
                }
            }

            const cLoc = cWither.location
            if (cWither.getProperty(WitherStormModConstants.MOD_ID + ":invulnerable") == true) {
                const aabb: Vector3 = { x: 1, y: 1, z: 1 }

                for (const key of ["x", "y", "z"] as const) {
                    cLoc[key] += Math.random() * aabb[key]
                }
                try { dimension.spawnParticle(WitherStormModConstants.MOD_ID + ":invulnerable_particle", offsetLocation(cLoc, -1, 0, -1)) }
                catch { }
                return
            }

            let target: Entity | Vector3 | undefined
            const nearPlayers = cWither.dimension.getPlayers({
                location: cLoc,
                minDistance: 60
            }).filter(p =>
                p.getGameMode() !== GameMode.Spectator
            );
            const topmostBlock = cWither.dimension.getTopmostBlock(cLoc, cLoc.y)
            let getTopmostBlock = cLoc.y - (topmostBlock ? topmostBlock.y : 0)
            if (!topmostBlock) return
            if (getTopmostBlock > 8) cWither.teleport(offsetLocation(cWither.location, 0, -0.03, 0))
            if (getTopmostBlock < 7) cWither.teleport(offsetLocation(cWither.location, 0, 0.05, 0))
            if (dimension.getBlock(offsetLocation(cWither.location, 0, -1, 0))?.isLiquid || dimension.getBlock(offsetLocation(cWither.location, 0, 0, 0))?.isSolid) cWither.teleport(offsetLocation(cWither.location, 0, 0.8, 0))
            const playerFol = nearPlayers[0];
            const playerAmu = nearPlayers.find(p => findAmulet(p));
            const cWitherTarget = cWither.target

            if ((playerFol || playerAmu) && !cWitherTarget) {
                target = playerAmu || playerFol
            } else if (cWitherTarget) {
                target = cWitherTarget.location
            }
            const wx = getProperty(cWither, "wanderX") as number | undefined;
            const wy = getProperty(cWither, "wanderY") as number | undefined;
            const wz = getProperty(cWither, "wanderZ") as number | undefined;
            let wanderTarget: Vector3 | undefined;
            if (!(target instanceof Entity)) {

                if (wx === undefined || wy === undefined || wz === undefined) {
                    wanderTarget = undefined as any;
                } else {
                    wanderTarget = { x: wx, y: wy, z: wz };
                }
                if (
                    (!wanderTarget || distance(cWither.location, wanderTarget) >= 64 ||
                        distance(cWither.location, wanderTarget) <= 21 && rangeValue(0, 100) < 0.5)
                ) {
                    const angle = Math.random() * Math.PI * 2;
                    const dist = rangeValue(32, 48);

                    wanderTarget = {
                        x: cWither.location.x + Math.cos(angle) * dist,
                        y: cWither.location.y,
                        z: cWither.location.z + Math.sin(angle) * dist
                    };
                    setProperty(cWither, "wanderX", wanderTarget.x);
                    setProperty(cWither, "wanderY", wanderTarget.y);
                    setProperty(cWither, "wanderZ", wanderTarget.z);
                }

                target = wanderTarget;
                // console.warn(target.x, target.y, target.z, distance(cWither.location, wanderTarget))
            } else wanderTarget = undefined

            if (target) {
                const currentRot = cWither.getRotation()
                let isTargetStationary = false
                if (target instanceof Entity && target.typeId == "minecraft:player") {
                    try {
                        const vel = target.getVelocity()
                        isTargetStationary = (Math.abs(vel.x) < 0.01 && Math.abs(vel.y) < 0.01 && Math.abs(vel.z) < 0.01)
                    } catch (e) { }
                }
                let targetYaw = currentRot.y
                const targetPos = target instanceof Entity ? target.location : target;
                if (targetPos) {
                    const targetAngle = calculateAngle(cWither.location, targetPos)
                    targetYaw = adjustAngle(cWither.getRotation(), targetAngle, 1)
                }
                const currentVelocity = cWither.getVelocity()
                const velocity = commandedFlying.doFlying(
                    cWither,
                    currentVelocity,
                    target,
                    3, // Phase <= 3
                    WitherStormModConfig,
                    false, // Commanded Wither not distracted
                    system.currentTick,
                    isTargetStationary
                )
                cWither.clearVelocity()
                cWither.teleport({
                    x: cWither.location.x + velocity.x,
                    y: cWither.location.y + velocity.y,
                    z: cWither.location.z + velocity.z,
                })
                cWither.setRotation({ x: currentRot.x, y: targetYaw })
            }
        })

        // Symbiont Spawning Cooldowns
        witherStorm.forEach(storm => {
            if (!storm?.isValid) return;
            if (storm.getProperty(WitherStormModConstants.MOD_ID + ":death")) return
            const sLoc = storm.location

            const [nearbySymbiont] = storm.dimension.getEntities({ type: WitherStormModConstants.MOD_ID + ":withered_symbiont", location: sLoc, closest: 1, maxDistance: 256 })
            const nearbyHead = storm.dimension.getEntities({ families: ["wither_storm_head"] }).filter(sH => getProperty(sH, "stormId") == storm.id)
            if (!nearbySymbiont &&
                !getProperty(storm, "symbiont")) {
                if (storm.hasTag("symbiont")) {
                    system.runTimeout(() => {
                        if (storm?.isValid) {
                            setProperty(storm, "symbiont", undefined)
                            storm.triggerEvent("symbiont_cooldown")
                        }
                        return
                    }, 6000) // 5 mins
                    setProperty(storm, "symbiont", true)
                }
            } else {
                if (!storm.hasTag("symbiont")) {
                    storm.addTag("symbiont")
                    nearbyHead.forEach(head => {
                        if (head?.isValid) head.addTag("symbiont")
                    })
                }
            }
        })
    })
})
// 4. Data driven trigger events
afterEvents.dataDrivenEntityTrigger.subscribe(({ entity, eventId }) => {
    if (!entity.isValid) return
    if (entity.typeId !== WitherStormModConstants.MOD_ID + ":wither_storm" && entity.typeId !== "minecraft:ender_dragon") return
    const dimension = entity.dimension
    if (eventId === "minecraft:spawned_invulnerable") {
        const health = entity.getComponent("health")
        if (health) health.setCurrentValue(1)
        entity.setProperty(WitherStormModConstants.MOD_ID + ":invulnerability_time", 50)
    }

    if (eventId.includes("phase")) {
        if (entity.typeId == WitherStormModConstants.MOD_ID + ":wither_storm" || entity.getComponent("type_family")?.hasTypeFamily("wither_storm_body")) {
            const phase = eventId.replace("phase", "").replace("storm_", "")
            let consumedObjects: number
            if (phase.includes("immediate")) {
                consumedObjects = 18500;
            } else {
                consumedObjects = getConsumedObjects(phase)
            }
            try {
                if (
                    markVariantToPhase("minecraft:ender_dragon", entity.getComponent("mark_variant")?.value) >= 4 &&
                    !entity.getProperty(WitherStormModConstants.MOD_ID + ":is_playing_dead")
                ) entity.triggerEvent("bossbar")
            } catch { }
            consumedObjects = Math.round(consumedObjects * WitherStormModConfig.evolutionSpeed);
            entity.setProperty(WitherStormModConstants.MOD_ID + ":consumed_objects", consumedObjects)
            if (phase.includes("6") || phase.includes("7")) return
            const clusters = dimension.getEntities({ type: WitherStormModConstants.MOD_ID + ":block_cluster" })
            for (const cluster of clusters) {
                if (cluster.getComponent("mark_variant")?.value as number >= 6) { cluster.triggerEvent("toggle_gravity"); cluster.addTag("falling") }
            }
        }
    }

    if (eventId === "immediate_phase4") {
        if (entity.typeId == "minecraft:ender_dragon") {
            playSound(dimension, entity.location, 32, "mob.wither.hurt")
            entity.getComponent("health")?.setCurrentValue(3);
            entity.setProperty(WitherStormModConstants.MOD_ID + ":hurt_effect", true)
            system.runTimeout(() => { if (!entity.isValid) return; entity.setProperty(WitherStormModConstants.MOD_ID + ":hurt_effect", false) }, 9)
        }
    }
})
beforeEvents.entityHurt.subscribe((data) => {
    const { damageSource } = data
    const entity = data.hurtEntity
    const storm = damageSource.damagingEntity
    if (!entity || !storm || !(entity instanceof Player)) return
    if (storm.getProperty(WitherStormModConstants.MOD_ID + ":dragon_or_storm") == 'head' && !storm.getProperty("witherstormmod:has_beam") ||
        storm.getProperty(WitherStormModConstants.MOD_ID + ":dragon_or_storm") == 'storm')
        data.cancel = true
})
// 5. Script events (witherstormmod:spawn_heads)
system.afterEvents.scriptEventReceive.subscribe(async ({ id, sourceEntity, message }) => {
    try {
        if (!sourceEntity || !sourceEntity.isValid || sourceEntity.typeId !== "minecraft:ender_dragon") return
        const dimension = sourceEntity.dimension
        if (
            id === WitherStormModConstants.MOD_ID + ":dissolve" ||
            id === WitherStormModConstants.MOD_ID + ":wissolve"
        ) {
            const values = id.endsWith(":wissolve")
                ? [5, 4, 3, 2, 1, 0]
                : [0, 1, 2, 3, 4, 5];

            for (const value of values) {
                sourceEntity.setProperty(
                    WitherStormModConstants.MOD_ID + ":dissolve",
                    value
                );
                await system.waitTicks(5);
            }
        }
        if (id == WitherStormModConstants.MOD_ID + ":play_dead") {
            switch (message) {
                case "play_dead": {
                    dimension.getPlayers().forEach(player => {
                        if (!player.dimension.getEntities({ location: player.location, maxDistance: 310 }).filter(s => isWitherStorm(s) && !s.getProperty(WitherStormModConstants.MOD_ID + ":is_playing_dead"))[0]) {
                            setProperty(player, "fog", undefined);
                            player.runCommand("fog @s remove stormfog")
                        }
                    })
                    sourceEntity.runCommand(`scriptevent ${WitherStormModConstants.MOD_ID}:dissolve`)
                    await system.waitTicks(80);

                    if (getProperty(sourceEntity, "has_split")) return;

                    setProperty(sourceEntity, "has_split", true);

                    if (Math.floor(markVariantToPhase("minecraft:ender_dragon", sourceEntity.getComponent("mark_variant")?.value)) === 5) {
                        sourceEntity.triggerEvent("phase6");
                        for (const property of PROPERTY_NAMES) {
                            sourceEntity.setProperty(property, 0)
                            entityValues.delete(sourceEntity.id)
                        }
                    }

                    playSound(
                        sourceEntity.dimension,
                        sourceEntity.location,
                        256,
                        "mob.wither_storm.split"
                    );
                    playSound(dimension, sourceEntity.location, 256, "ambient.wither_storm.tremble")
                    await system.waitTicks(164)
                    setProperty(sourceEntity, "fallingSpeed", -0.6)

                } break
                case "rise":
                    const mod = WitherStormModConstants.MOD_ID;
                    dimension.getPlayers({ minDistance: 310 }).forEach(player => {
                        if (!player.dimension.getEntities({ location: player.location, minDistance: 310 }).filter(s => isWitherStorm(s) && !s.getProperty(WitherStormModConstants.MOD_ID + ":is_playing_dead"))[0]) {
                            setProperty(player, "fog", undefined);
                            player.runCommand("fog @s push witherstormmod:phase4fog stormfog")
                        }
                    })
                    dimension.spawnEntity(WitherStormModConstants.MOD_ID + ":flaming_wither_skull" as VanillaEntityIdentifier, relativePosition(sourceEntity, -2, 8, -12))
                    sourceEntity.setProperty(`${mod}:rising`, true);
                    sourceEntity.setProperty(`${mod}:has_risen`, true);
                    dimension.spawnEntity(WitherStormModConstants.MOD_ID + ":block_cluster" as VanillaEntityIdentifier, offsetLocation(sourceEntity.location, 0, -1, 0), { spawnEvent: WitherStormModConstants.MOD_ID + ":auto_cluster7" })
                    await system.waitTicks(1)
                    sourceEntity.runCommand("function rise");
                    sourceEntity.runCommand(`scriptevent ${mod}:wissolve`);
                    playSound(sourceEntity.dimension, sourceEntity.location, 256, "mob.wither_storm.reactivate", 2.0)
                    await system.waitTicks(200);

                    sourceEntity.triggerEvent("has_risen");

                    await system.waitTicks(17);

                    sourceEntity.setProperty(`${mod}:rising`, false);

                    setProperty(sourceEntity, "has_split", false);
                    setProperty(sourceEntity, "fallingSpeed", -0.15);
                    setProperty(sourceEntity, "has_placed", false);
                    setProperty(sourceEntity, "segment_on_ground", false)
                    world.tickingAreaManager.removeTickingArea("WS_DeadBody")
                    break;
                case "has_risen": {
                    sourceEntity.setProperty(WitherStormModConstants.MOD_ID + ":is_playing_dead", false)
                    sourceEntity.triggerEvent(`phase${markVariantToPhase("minecraft:ender_dragon", sourceEntity.getComponent("mark_variant")?.value)}`)
                    await system.waitTicks(60)
                    sourceEntity.triggerEvent("bossbar")
                } break
            }
        }
        if (id === WitherStormModConstants.MOD_ID + ":spawn_heads") {
            if (sourceEntity.getProperty(WitherStormModConstants.MOD_ID + ":dragon_or_storm") == "storm") {
                const markVarComp = sourceEntity.getComponent("mark_variant");
                if (!markVarComp || sourceEntity.getProperty(WitherStormModConstants.MOD_ID + ":is_playing_dead") || sourceEntity.getProperty(WitherStormModConstants.MOD_ID + ":death")) return;
                const markVar = markVarComp.value;

                // Existing heads linked to this storm
                const existingHeads = sourceEntity.dimension.getEntities({
                    families: ["wither_storm_head"]
                }).filter(head =>
                    getProperty(head, "stormId") == sourceEntity.id && head.typeId == "minecraft:ender_dragon"
                );
                // Required amount
                const requiredHeads = markVar < 6 ? 3 : 9;

                // Already spawned enough
                if (existingHeads.length >= requiredHeads) {
                    return;
                }
                dimension.getPlayers({ location: sourceEntity.location, maxDistance: 256 }).forEach(player =>
                    playSound(dimension, player.location, 64, "mob.wither_storm.evolve")
                )

                // Spawn missing heads only
                for (let i = existingHeads.length; i < requiredHeads; i++) {
                    const head = sourceEntity.dimension.spawnEntity(
                        "minecraft:ender_dragon",
                        sourceEntity.location,
                        { spawnEvent: "head" }
                    );
                    head.setRotation(sourceEntity.getRotation());
                    head.nameTag = 'Wither Storm Head'

                    setProperty(head, "head_pos", i);
                    if (getProperty(head, "head_pos") as number > 2) {
                        head.addTag("wither_storm_head")
                    }

                    setProperty(head, "stormId", sourceEntity.id);
                    const players = dimension.getPlayers({ minDistance: 32, location: sourceEntity.location })
                    players.forEach(player => {
                        (async () => {
                            await system.waitTicks(1)
                            if (distance(player.location, sourceEntity.location) >= 76) fixStormDistance(player, sourceEntity.dimension)
                            await system.waitTicks(40)
                            player.camera.clear()
                        })()
                    })
                }
            }
        }
    } catch { }
})

// 6. Command Block, Wither Storm, and Head Entity Spawning handler
afterEvents.entitySpawn.subscribe(({ entity }) => {
    if (!entity.isValid) return
    const { dimension, location, typeId } = entity

    if (
        typeId === "minecraft:ender_dragon" &&
        entity.getProperty(WitherStormModConstants.MOD_ID + ":dragon_or_storm") == "storm"
    ) {
        const isPlayingDead = entity.getProperty(WitherStormModConstants.MOD_ID + ":is_playing_dead")
        const health = entity.getComponent("health");
        if (health) health.setCurrentValue(512);
        entity.runCommand(`scriptevent ${isPlayingDead ? `${WitherStormModConstants.MOD_ID}:dissolve` : `${WitherStormModConstants.MOD_ID}:wissolve`}`)
        if (isPlayingDead) entity.runCommand(`scriptevent ${WitherStormModConstants.MOD_ID}:play_dead play_dead`)
        setProperty(entity, "minecraft:life_time", system.currentTick)

    } else if (entity.getProperty(WitherStormModConstants.MOD_ID + ":dragon_or_storm") == "head") {
        if (WitherStormModConfig.blockClusterBeam) return
        else setProperty(entity, WitherStormModConstants.MOD_ID + ":tractor_beam_pick", false)
    }

    if (typeId === WitherStormModConstants.MOD_ID + ":command_block") {
        dimension.getEntities({
            location: location,
            closest: 1,
            type: "minecraft:ender_dragon"
        })?.forEach(storm => {
            entity.teleport(offsetLocation(storm.location, 0, 8, 0))
            const rot = storm.getRotation()
            entity.setRotation(rot)
            system.runTimeout(() => {
                if (!entity?.isValid) return
                const entityVector: Vector3 = {
                    x: storm.location.x,
                    y: storm.location.y + 8,
                    z: storm.location.z
                }
                entityVector.x = Math.floor(entityVector.x) + 0.5;
                entityVector.z = Math.floor(entityVector.z) + 0.5
                entity.teleport(entityVector)
            }, 2)
        })
    }
})

// 7. Wither Storm hurt sequence and rider effects
afterEvents.entityHurt.subscribe(({ damageSource: { damagingEntity }, hurtEntity }) => {
    const hurtId = hurtEntity.typeId
    if (!hurtEntity.isValid) return

    if (hurtId === "minecraft:ender_dragon") {
        if (hurtEntity.getProperty(WitherStormModConstants.MOD_ID + ":dragon_or_storm") != 'storm') return
        const dimension = hurtEntity.dimension

        dimension.getEntities({ families: ["wither_storm_head"] }).filter(sH => getProperty(sH, "stormId") == hurtEntity.id).forEach(stormHead => {
            stormHead.setProperty(WitherStormModConstants.MOD_ID + ":hurt_effect", true)
            stormHead.playAnimation("animation.wither_storm_head.hurt")
            system.runTimeout(() => { if (!stormHead.isValid) return; stormHead.setProperty(WitherStormModConstants.MOD_ID + ":hurt_effect", false) }, 9)
        })
        system.runTimeout(() => {
            if (!hurtEntity?.isValid) return;
            const healthComp = hurtEntity.getComponent("health");
            if (!healthComp) return;
            const healthValue = healthComp.currentValue ?? 1;
            if (healthValue > 1) return;
            hurtEntity.runCommand(`scriptevent ${WitherStormModConstants.MOD_ID}:dissolve`)
            const asyncFunction = (async () => {
                let i = healthComp.effectiveMax

                await system.waitTicks(1)

                world.getPlayers().forEach(player => {
                    if (!player.dimension.getEntities({ location: player.location, maxDistance: 310 }).filter(s => isWitherStorm(s) && !s.getProperty(WitherStormModConstants.MOD_ID + ":is_playing_dead"))[0]) {
                        setProperty(player, "fog", undefined);
                        player.runCommand("fog @s remove stormfog")
                    }
                })
                if (!hurtEntity?.isValid) return
                healthComp.resetToMaxValue()
                while (hurtEntity.isValid) {
                    i = Math.max(1, i - 3)
                    healthComp.setCurrentValue(i)
                    const topBlock1 = dimension.getTopmostBlock(relativePosition(hurtEntity, 80, 16, 32));

                    const topBlock2 = dimension.getTopmostBlock(relativePosition(hurtEntity, -80, 16, 32));

                    const offset1 = topBlock1 ? (topBlock1.y - hurtEntity.location.y) * 2 - 48 : -48;

                    const offset2 = topBlock2 ? (topBlock2.y - hurtEntity.location.y) * 2 - 48 : -48;
                    hurtEntity.setProperty("witherstormmod:segment1_y", offset1)
                    hurtEntity.setProperty("witherstormmod:segment2_y", offset2)
                    if (healthComp.currentValue <= 1) {
                        hurtEntity.triggerEvent("minecraft:start_death")
                        if (!world.gameRules.doMobLoot) break;
                        const players = dimension.getPlayers({ location: hurtEntity.location, closest: 1 })
                        players.forEach(player => {
                            const item = dimension.spawnItem(new ItemStack("witherstormmod:withered_nether_star"), players.length > 0 ? offsetLocation(player.location, 0, 4, 0) : hurtEntity.location)
                            const interval = system.runInterval(() => {
                                if (!item.isValid || !item) { system.clearRun(interval); return }
                                item.clearVelocity();
                            })
                            interval
                            dimension.spawnXp(offsetLocation(player.location, 0, 3, 0), 600)
                        })
                        break
                    }
                    await system.waitTicks(1)
                }
            })()
            asyncFunction
        }, 10)
    }

    if (hurtId === WitherStormModConstants.MOD_ID + ":wither_storm") {
        const rideable = hurtEntity.getComponent("rideable")
        if (rideable) {
            rideable.getRiders()
                .forEach(entity => {
                    if (!entity.isValid) return

                    entity.setProperty(WitherStormModConstants.MOD_ID + ":hurt_effect", true)
                    system.runTimeout(() => { if (!entity.isValid) return; entity.setProperty(WitherStormModConstants.MOD_ID + ":hurt_effect", false) }, 9)
                })
        }
    }
})
system.runInterval(() => {
    for (const dimension of dimensions) {
        const items = dimension.getEntities({ type: "minecraft:item" });
        const skulls = dimension.getEntities({ type: "witherstormmod:flaming_wither_skull" });
        const clusters = dimension.getEntities({ type: "witherstormmod:block_cluster" });
        items.push(...skulls)
        items.push(...clusters)
        for (const item of items) {
            if (item.typeId == "minecraft:item" && (item.getComponent("item")?.itemStack.hasTag(WitherStormModConstants.MOD_ID + ":command_block_tool") || !dimension.isChunkLoaded(item.location))) continue
            item.remove();
        }
    }
}, 3000);

const PROPERTY_RANGES = [
    { min: -50, max: 145 }, // segment1_x
    { min: -36, max: 36 }, // segment1_y_idle
    { min: -120, max: 120 }, // segment1_z
    { min: -145, max: 50 }, // segment2_x
    { min: -36, max: 36 }, // segment2_y_idle
    { min: -120, max: 120 }  // segment2_z
];

function uniqueRandomValues(ranges: { min: number; max: number }[]): number[] {
    const values: number[] = [];

    for (const range of ranges) {
        let value: number;

        do {
            value = rangeValue(range.min, range.max);
        } while (values.includes(value));

        values.push(value);
    }

    return values;
}

const entityValues = new Map<string, {
    current: number[];
    target: number[];
}>();

let speed = rangeValue(0.08, 0.25);

system.runInterval(() => {

    for (const dimension of dimensions) {
        for (const entity of dimension.getEntities({
            type: "minecraft:ender_dragon"
        }).filter(s => isWitherStorm(s))) {

            if (
                entity.getProperty(WitherStormModConstants.MOD_ID + ":is_playing_dead") ||
                entity.getComponent("mark_variant")?.value as number < 5
            ) continue;
            let data = entityValues.get(entity.id);

            if (!data) {
                data = {
                    current: PROPERTY_NAMES.map(() => 0),
                    target: uniqueRandomValues(PROPERTY_RANGES)
                };

                entityValues.set(entity.id, data);
            }

            let allReached = true;

            for (let i = 0; i < PROPERTY_NAMES.length; i++) {

                if (data.current[i] < data.target[i]) {
                    data.current[i] = Math.min(
                        data.current[i] + speed,
                        data.target[i]
                    );
                } else if (data.current[i] > data.target[i]) {
                    data.current[i] = Math.max(
                        data.current[i] - speed,
                        data.target[i]
                    );
                }

                entity.setProperty(PROPERTY_NAMES[i], data.current[i]);

                if (data.current[i] !== data.target[i]) {
                    allReached = false;
                }
            }

            if (allReached) {
                data.target = uniqueRandomValues(PROPERTY_RANGES);
                speed = rangeValue(0.08, 0.25);
            }
        }
    }
});