import { system, Player, world, GameMode, EquipmentSlot, EntityDamageCause, BlockVolume, Dimension, TextPrimitive } from "@minecraft/server";
import { WitherStormModConstants } from "../Constants"
import { Entity, VanillaEntityIdentifier, Vector2, Vector3 } from "@minecraft/server";
import { alignToMiddle, awaitChunkLoad, dimensions, distance, getProperty, getCeilingBlock, isPlayerUnderground, isWitherStorm, offsetLocation, phaseTriggers, playSound, randomizeLocation, rangeValue, setProperty, vectorLibrary } from "../exports";
import { amuletAndOthers } from "../items/Amulet";
import { activePhasometers } from "../items/Phasometer";
import { WitherStormModConfig } from "../config";
import { clamp, getDistance } from "../entities/BlockCluster";
import { lerp, offsetView } from "../entities/WitherStormHead";

const { afterEvents } = world
afterEvents.entityDie.subscribe(({ deadEntity }) => {
    if (deadEntity instanceof Player) {
        setProperty(deadEntity, "sicknessTime", "pending")
        deadEntity.runCommand(`scriptevent ${WitherStormModConstants.MOD_ID}beam on_exit`)
        const skyboxes = deadEntity.dimension.getEntities({ type: "witherstormmod:skybox" }).filter(e => e.getDynamicProperty("playerId") == deadEntity.id)
        skyboxes.forEach(async skybox => {
            await system.waitTicks(6)
            skybox.remove()
        })
    }
})
const playerRumbleTicks = new Map<string, number>();

function music(player: Player, entities: (Entity | undefined)[]): void {
    const isUnderground = isPlayerUnderground(player);
    const cWither = entities[0],
        storm = entities[1],
        symbiont = entities[2];

    const music = getProperty(player, "music") as number;
    const stormMusic = "music.wither_storm.theme";

    if (symbiont) {
        const health = symbiont.getComponent("health")?.currentValue ?? 0;
        const beforeMusic = health > 30 ? 4 : 5 as const;
        const ifIntense = health > 30 ? "" : ".intense" as const;

        if (music === beforeMusic) return;

        setProperty(player, "music", beforeMusic);
        player.playMusic("music.withered_symbiont.theme" + ifIntense, {
            loop: true,
            fade: 1
        });

        player.onScreenDisplay.setActionBar({
            translate: "witherstormmod.watermark.withered_symbiont_theme"
        });

    } else if (cWither) {

        if (music === 1) return;

        setProperty(player, "music", 1);
        player.playMusic(stormMusic, {
            loop: true,
            volume: 0.6,
            fade: 3
        });

    } else if (storm && distance(storm.location, player.location) <= 330) {

        const markVariant = storm.getComponent("mark_variant")?.value ?? 0;

        if (isUnderground) {

            player.setProperty("minecraft:in_cave", true);

            const RUMBLE_INTERVAL = 20 * rangeValue(5, 28);
            const currentTick = system.currentTick;
            const lastRumbleTick = playerRumbleTicks.get(player.id) ?? 0;

            if (currentTick - lastRumbleTick >= RUMBLE_INTERVAL) {

                playerRumbleTicks.set(player.id, currentTick);

                for (let attempts = 0; attempts < Math.floor(rangeValue(32, 80)); attempts++) {

                    const pLoc = player.location;
                    const pos = randomizeLocation(
                        player.dimension,
                        pLoc,
                        800,
                        rangeValue(32, 48)
                    );

                    const block = getCeilingBlock(player.dimension, pos);

                    if (block) {
                        block.dimension.spawnEntity(
                            "witherstormmod:falling_block" as VanillaEntityIdentifier,
                            alignToMiddle(offsetLocation(block.location, 0, 1, 0)),
                            { spawnEvent: "cave_blocks" }
                        );
                    }
                }

                player.runCommand("playsound ambient.world.rumble @s");
                player.runCommand("camerashake stop @s");

                for (let duration = 1; duration <= 5; duration++) {
                    player.runCommand(
                        `camerashake add @s 0.1 ${duration.toFixed(1)} positional`
                    );
                }
            }

            // Music fade out logic
            if (music <= 0) return;

            setProperty(player, "music", 0);
            player.playMusic("mob.zombie.say", { fade: 5 });

            system.runTimeout(() => player.stopMusic(), 99);

        } else {

            player.resetProperty("minecraft:in_cave");

            const musicOpt = {
                loop: true,
                volume: 0.6,
                fade: 3
            };

            const musicId = markVariant > 7 ? stormMusic + ".exposed" : markVariant == 3 ? stormMusic + ".formidibomb" : stormMusic;

            const musicNum = markVariant > 7 ? 3 : markVariant == 3 ? 2 : 1;

            if (music === musicNum) return;

            setProperty(player, "music", musicNum);
            player.playMusic(musicId, musicOpt);
        }

    } else {

        player.resetProperty("minecraft:in_cave");

        if (music <= 0) return;

        setProperty(player, "music", 0);
        player.playMusic("mob.zombie.say", { fade: 5 });

        system.runTimeout(() => player.stopMusic(), 99);
    }
}


function fog(player: Player, groupEntities: Array<Entity | undefined>) {
    if (!player?.isValid) return;

    const [witherStorm, nearbyStorm] = groupEntities;

    if (!witherStorm && !nearbyStorm) return;

    const stormMark = nearbyStorm?.getComponent("mark_variant")?.value ?? 0;

    // Only calculate distance if nearbyStorm exists
    const stormDist = nearbyStorm
        ? distance(nearbyStorm.location, player.location)
        : Infinity;

    let fogId: string | undefined;

    if (player.dimension.id === WitherStormModConstants.MOD_ID + ":bowels") {
        fogId = WitherStormModConstants.MOD_ID + ":bowels_fog";

    } else if (nearbyStorm && stormDist <= 296) {

        const mark = stormMark;

        const consumedObjects = (nearbyStorm?.getProperty(WitherStormModConstants.MOD_ID + ":consumed_objects") as number | undefined) ?? (witherStorm?.getProperty(WitherStormModConstants.MOD_ID + ":consumed_objects") as number | undefined) ?? 0;

        if (mark > 3 && stormDist < 256) {
            fogId = WitherStormModConstants.MOD_ID + ":phase5.5fog";
        } else if (mark === 3 || (mark > 3 && stormDist >= 256)) {
            fogId = WitherStormModConstants.MOD_ID + ":phase5.25fog";
        } else if (consumedObjects >= 240700 && consumedObjects < 250700 && mark === 2) {
            fogId = WitherStormModConstants.MOD_ID + ":phase5fog";
        } else if (consumedObjects >= 250700 && consumedObjects < 270700 && mark === 2) {
            fogId = WitherStormModConstants.MOD_ID + ":post_phase5fog";
        } else {
            fogId = WitherStormModConstants.MOD_ID + ":phase4fog";
        }

    } else if (witherStorm) {
        fogId = WitherStormModConstants.MOD_ID + ":phase4fog";
    }


    const command = "fog @s push %s stormfog";
    const fogVal = getProperty(player, "fog") as string;
    if (fogId) {
        if (fogVal !== fogId) {
            if (fogVal) player.runCommand("fog @s remove stormfog");
            setProperty(player, "fog", fogId);
            (async () => {
                if (stormMark <= 2 && WitherStormModConfig.skybox) player.runCommand("fog @s remove stormfog")
                await system.waitTicks(15)
                player.runCommand(command.replace("%s", fogId));
            })()
        }
    } else {
        (async () => {
            if (!fogVal) return;
            setProperty(player, "fog", undefined);
            player.runCommand("fog @s remove stormfog");
            if (!nearbyStorm || !WitherStormModConfig.skybox) return
            await system.waitTicks(45)
            player.runCommand("fog @s push witherstormmod:phase4fog stormfog")
        })()
    }
}


system.runInterval(() => {
    dimensions.forEach(dimension => {
        const players = dimension.getPlayers();
        if (players.length === 0) return;

        players.forEach(player => {
            const pLoc = player.location;

            const [nearbyWither] = player.dimension.getEntities({
                type: WitherStormModConstants.MOD_ID + ":wither_storm",
                location: pLoc,
                closest: 1,
                maxDistance: 256
            });
            const nearbyStorm = player.dimension.getEntities({
                type: "minecraft:ender_dragon",
                location: pLoc
            }).find(entity => entity.getProperty(WitherStormModConstants.MOD_ID + ":dragon_or_storm") === "storm" && !entity.getProperty(WitherStormModConstants.MOD_ID + ":death") && (!entity.getProperty(WitherStormModConstants.MOD_ID + ":is_playing_dead") || entity.getProperty(WitherStormModConstants.MOD_ID + ":rising")));
            const nearbySymbiont = player.dimension.getEntities({
                type: WitherStormModConstants.MOD_ID + ":withered_symbiont",
                location: pLoc,
                maxDistance: 60
            }).find(entity =>
                !entity.getProperty(WitherStormModConstants.MOD_ID + ":is_bowels") &&
                !entity.getProperty(WitherStormModConstants.MOD_ID + ":death")
            );
            const groupEntities = [
                nearbyWither,
                nearbyStorm,
                nearbySymbiont
            ];
            const skyboxes = player.dimension.getEntities({ type: "witherstormmod:skybox" }).filter(e => e.getDynamicProperty("playerId") == player.id)

            updateSicknessHealth(player)
            if (player.hasComponent("minecraft:is_charged")) {
                scriptevent(player, WitherStormModConstants.MOD_ID + ":sickness", "infect", undefined)
            } else setProperty(player, WitherStormModConstants.MOD_ID + ":sickness_amplifier", 1)
            if (!groupEntities) return
            amuletAndOthers(player);
            music(player, groupEntities);
            fog(player, groupEntities);
            if (!nearbyStorm || !WitherStormModConfig.skybox) {
                for (const skybox of skyboxes) skybox.remove()
                if (!nearbyStorm) return
            }
            const consumedObjects = nearbyStorm.getProperty(WitherStormModConstants.MOD_ID + ":consumed_objects") as number
            const stormDist = distance(nearbyStorm.location, player.location)
            let darkSky: Entity
            if (WitherStormModConfig.skybox) {
                if (skyboxes.length == 0 && !(consumedObjects < 240700 && stormDist <= 330)) {
                    (async () => {
                        let trigger =
                            nearbyStorm && WitherStormModConfig.skybox ?
                                consumedObjects < 240700 && stormDist <= 330 ? "despawn" : "phase5.5" : "despawn"

                        const skybox = player.dimension.spawnEntity(WitherStormModConstants.MOD_ID + ":skybox" as VanillaEntityIdentifier, offsetLocation(player.location, 0, 1, 0), { spawnEvent: skyboxes.length == 0 ? trigger : "despawn" })
                        setProperty(skybox, "playerId", player.id)
                        skybox.setProperty(WitherStormModConstants.MOD_ID + ":render_distance", player.getProperty(WitherStormModConstants.MOD_ID + ":render_distance") ?? 12)
                    })()
                } else {
                    skyboxes.forEach(async skybox => {

                        if (skyboxes[0].isValid && skyboxes.length > 1 || !player.isValid || distance(player.location, skybox.location) >= 16) skyboxes[0].remove()

                        const alpha = clamp(Math.max(consumedObjects < 351400 ? consumedObjects < 240700 ? 0.75 : 0.25 : 0, getDistance(skybox, 330, nearbyStorm) as number), 0, 0.75) as number
                        const currentAlpha = skybox.getProperty(WitherStormModConstants.MOD_ID + ":alpha") as number

                        let trigger =
                            nearbyStorm && WitherStormModConfig.skybox ?
                                currentAlpha >= 0.68 && consumedObjects < 240700 && stormDist <= 330 ? "despawn" : "phase5.5" : "despawn"

                        skybox.triggerEvent(trigger)

                        if ((currentAlpha <= 0.25 || !WitherStormModConfig.skybox) && stormDist <= 330) {
                            (async () => {
                                darkSky = dimension.spawnEntity((currentAlpha <= 0.25 && distance(nearbyStorm.location, player.location) > 300 ? "misc:sky_ambient" : "misc:dark_sky_ambient") as VanillaEntityIdentifier, offsetLocation(pLoc, 0, 10, 0));
                                try {
                                    await system.waitTicks(3)
                                    if (darkSky.isValid) darkSky.remove();
                                } catch { }
                            })()
                        } else if (darkSky) darkSky.remove()


                        if (currentAlpha < alpha) {
                            if (consumedObjects < 240700 && stormDist <= 330 && currentAlpha >= 0.68) {
                                skybox.remove();
                                return
                            }
                            skybox.setProperty(WitherStormModConstants.MOD_ID + ":alpha", Math.min(
                                currentAlpha + 0.01,
                                alpha
                            ))
                        } else if (currentAlpha > alpha) {
                            skybox.setProperty(WitherStormModConstants.MOD_ID + ":alpha", Math.max(
                                alpha,
                                currentAlpha - 0.01
                            ))
                        }
                    })
                }
            } else {
                if (!nearbyStorm) return
                if (stormDist <= 330 && consumedObjects >= 240700) {
                    (async () => {
                        darkSky = dimension.spawnEntity((distance(nearbyStorm.location, player.location) > 300 ? "misc:sky_ambient" : "misc:dark_sky_ambient") as VanillaEntityIdentifier, offsetLocation(pLoc, 0, 10, 0));
                        try {
                            await system.waitTicks(3)
                            if (darkSky.isValid) darkSky.remove();
                        } catch { }
                    })()
                }
            }
        })
    })
})

export function scriptevent(sourceEntity: Entity, id: string, message?: string, target?: Entity): void {
    const boatTick = getProperty(sourceEntity, "boatTicks") as number;
    if (!sourceEntity) return
    if (id == WitherStormModConstants.MOD_ID + ":boating") {
        switch (message) {
            case "on_exit": {
                if (boatTick == undefined) break;
                sourceEntity.setDynamicProperty("boatTicks", undefined);
                break;
            }

            case "on_entry": {
                if (boatTick != undefined) break;
                sourceEntity.setDynamicProperty("boatTicks", system.currentTick);
                break;
            }
            case "primitiveTextTest": {
                world.primitiveShapesManager.addText(new TextPrimitive({ x: 0, y: 0, z: 0, dimension: world.getDimension("overworld") }, "wowza"))
                break;
            }

            case "on_tick": {
                const elapsed = system.currentTick - boatTick;
                if (!target) return
                if (elapsed >= 1200) { // 60 seconds
                    if (Math.random() < 0.6) {
                        if (target.hasTag("distracted")) break
                        target.triggerEvent("distract")
                    } else scriptevent(sourceEntity, WitherStormModConstants.MOD_ID + ":boating", "on_exit", undefined)
                }

                break;
            }
        }
    }
    if (id == WitherStormModConstants.MOD_ID + ":sickness") {
        const sicknessTime = getProperty(sourceEntity, "sicknessTime") as number;
        const elapsed = system.currentTick - sicknessTime;
        switch (message) {
            case "infect": {
                const amplifier = getProperty(sourceEntity, WitherStormModConstants.MOD_ID + ":sickness_amplifier") as number ?? 1

                if (sicknessTime == undefined) {
                    setProperty(sourceEntity, "sicknessTime", system.currentTick)
                    return
                }
                if (elapsed > Math.floor(12000 / (amplifier >= 10 ? amplifier * amplifier : amplifier))) {
                    const health = sourceEntity.getComponent("health");

                    if (health && health.currentValue <= 1) {
                        sourceEntity.applyDamage(2, { cause: EntityDamageCause.wither })
                    }

                    setProperty(sourceEntity, "sicknessTime", undefined);

                    if (!sourceEntity.hasComponent("minecraft:is_charged")) return

                    const trigger = sourceEntity.hasTag("eaten_soup") ? "sickness_remove" : "sickness"

                    sourceEntity.triggerEvent(trigger)
                }
            }
        }
    }
}
system.afterEvents.scriptEventReceive.subscribe(async ({ sourceEntity, id, message }) => {
    if (!(sourceEntity instanceof Player)) return;
    if (id == WitherStormModConstants.MOD_ID + ":scriptevent") {
        const scriptMessage = message.split(";")
        scriptevent(sourceEntity, scriptMessage?.at(0) as string, scriptMessage?.at(1))
    }
    if (id == WitherStormModConstants.MOD_ID + ":beam") {

        const beamTick = getProperty(sourceEntity, "beamTicks") as number;
        const hasPhasometer = activePhasometers.has(sourceEntity.id);
        const elapsed = system.currentTick - beamTick;

        switch (message) {
            case "on_entry": {
                if (elapsed == 380 &&
                    (sourceEntity.getGameMode() != GameMode.Creative && sourceEntity.getGameMode() != GameMode.Spectator)
                ) sourceEntity.triggerEvent("sickness")
                if (beamTick !== undefined) break;

                sourceEntity.setDynamicProperty("beamTicks", system.currentTick);
                sourceEntity.setProperty(
                    WitherStormModConstants.MOD_ID + ":is_on_beam",
                    true
                );

                playSound(
                    sourceEntity.dimension,
                    sourceEntity.location,
                    64,
                    "mob.wither_storm.tractor_beam" +
                    (Math.random() < 0.5 ? Math.floor(rangeValue(2, 3)) : ""),
                    0.58
                );

                if (!hasPhasometer) {
                    sourceEntity.onScreenDisplay.setTitle("§o§u§t§l§i§n§e");
                }

                break;
            }

            case "on_exit": {
                (async () => {
                    if (beamTick !== undefined) {
                        await system.waitTicks(8);

                        sourceEntity.stopSound("mob.wither_storm.tractor_beam");
                        sourceEntity.stopSound("mob.wither_storm.tractor_beam2");
                        sourceEntity.stopSound("mob.wither_storm.tractor_beam3");
                    }

                    sourceEntity.setDynamicProperty("beamTicks", undefined);
                    sourceEntity.setProperty(
                        WitherStormModConstants.MOD_ID + ":is_on_beam",
                        false
                    );

                    if (hasPhasometer || beamTick === undefined) return;


                    if (elapsed > 100) {
                        sourceEntity.onScreenDisplay.setTitle("§o§u§t§l§i§n§e§n§d");
                    } else if (elapsed > 30) {
                        sourceEntity.onScreenDisplay.setTitle("§o§u§t§l§i§n§e§n§e§d");
                    } else {
                        sourceEntity.onScreenDisplay.setTitle("§");
                    }
                })();

                break;
            }

            case "debug":
                console.warn(
                    beamTick,
                    system.currentTick,
                    beamTick === undefined ? "undefined" : system.currentTick - beamTick
                );
                break;
        }
    }
});
const playerVelocity = new Map<string, Vector3>();
system.runInterval(() => {
    world.getPlayers().forEach(player => {
        updateSicknessHealth(player)
        const renderDistance = player.getProperty("witherstormmod:render_distance") ?? 12
        if (player.hasComponent("minecraft:is_charged")) {
            scriptevent(player, WitherStormModConstants.MOD_ID + ":sickness", "infect", undefined)
        } else setProperty(player, WitherStormModConstants.MOD_ID + ":sickness_amplifier", 1)
        const skyboxes = player.dimension.getEntities({ type: "witherstormmod:skybox" }).filter(e => e.getDynamicProperty("playerId") == player.id)
        skyboxes.forEach(skybox => {
            updateSkyboxPosition(player, skybox)
            skybox.setProperty("witherstormmod:render_distance", renderDistance)
        })
    })
})

function updateSkyboxPosition(player: Player, skybox: Entity) {
    const velocity = player.getVelocity();
    const previous = playerVelocity.get(player.id) ?? velocity;

    const ax = velocity.x - previous.x;
    const ay = velocity.y - previous.y;
    const az = velocity.z - previous.z;

    playerVelocity.set(player.id, velocity);

    const prediction = 4;
    const accelerationStrength = 8;
    const maxOffset = 8;

    const clamp = (v: number) => Math.max(-maxOffset, Math.min(maxOffset, v));

    const offsetX = clamp(velocity.x * prediction + ax * accelerationStrength);

    const offsetY = clamp(velocity.y * prediction + ay * accelerationStrength);

    const offsetZ = clamp(velocity.z * prediction + az * accelerationStrength);

    skybox.teleport(offsetLocation(player.location, offsetX, offsetY + 1, offsetZ));
}
export function updateSicknessHealth(player: Player) {
    try {
        const equipment = player.getComponent("equippable")
        const health = player.getComponent("health")
        if (!equipment || !player || !health) return
        if (player.getGameMode() != GameMode.Creative &&
            player.getGameMode() != GameMode.Spectator &&
            player.hasComponent("minecraft:is_charged") &&
            !activePhasometers.has(player.id) && !(player.isSneaking && equipment.getEquipment(EquipmentSlot.Mainhand)?.typeId.includes("amulet")) &&
            !player.getEffect("minecraft:wither")
        ) {
            player.onScreenDisplay.setActionBar(`!ws.${Math.ceil(health.currentValue)}`)
            setProperty(player, "alreadyShown", false)
        } else {
            if (getProperty(player, "alreadyShown")) return
            player.onScreenDisplay.setActionBar("!ws.")
            setProperty(player, "alreadyShown", true)
        }
    } catch { }
}