import { StickyType, system } from "@minecraft/server";
import { WitherStormModConstants } from "../Constants"
import type { Entity, VanillaEntityIdentifier } from "@minecraft/server";
import { dimensions, entityMap, getNearestEntity, spiralPull, vectorLibrary, checkPhaseTriggers, markVariantToPhase, rangeValue, getProperty, alignToMiddle, offsetLocation } from "../exports";
system.runInterval(() => {
    dimensions.forEach(dimension => {
        const segments = dimension.getEntities({ type: "minecraft:ender_dragon" }).filter(s => s.getProperty(WitherStormModConstants.MOD_ID + ":dragon_or_storm") === "head" && getProperty(s, "isSevered") == true && (getProperty(s, "head_pos") == 1 || getProperty(s, "head_pos") == 2))
        const witherStorms = [
            ...segments,
            ...dimension.getEntities({ type: WitherStormModConstants.MOD_ID + ":wither_storm" }).filter(s => !s.getProperty(WitherStormModConstants.MOD_ID + ":invulnerable")),
            ...dimension.getEntities({ type: "minecraft:ender_dragon" }).filter(s => s.getProperty(WitherStormModConstants.MOD_ID + ":dragon_or_storm") === "storm" && !s.getProperty(WitherStormModConstants.MOD_ID + ":death") && !s.getProperty(WitherStormModConstants.MOD_ID + ":is_playing_dead"))
        ];
        const witherStorm = witherStorms[0];

        witherStorms.forEach(storm => {
            if (!storm.isValid) return;
            const markVariant = storm.getComponent("mark_variant")?.value ?? 0;
            const phase = markVariantToPhase(storm.typeId, markVariant);
            let spawnerTicks = storm.getDynamicProperty(WitherStormModConstants.MOD_ID + ":cluster_spawn_ticks") as number | undefined ?? 0;
            spawnerTicks++;

            const consumed = storm.getProperty(WitherStormModConstants.MOD_ID + ":consumed_objects") as number ?? 0;
            let interval = 80;
            if (phase < 4) {
                interval = 60 - Math.round(consumed * 0.00375);
                if (interval < 20) interval = 20;
                if (interval > 60) interval = 60;
            }
            if (spawnerTicks >= interval) {
                let count = 0;
                const phaseFloor = Math.floor(phase);
                if (phaseFloor >= 4 || storm.getProperty(WitherStormModConstants.MOD_ID + ":dragon_or_storm") === "head") count = 1;
                if (phaseFloor >= 6) count = Math.floor(rangeValue(1, 4));
                if (phaseFloor == 3) count = 12;
                if (phaseFloor < 3) count = 3;

                if (count > 0) {
                    let radius = 12;
                    if (phase < 4 && storm.getProperty(WitherStormModConstants.MOD_ID + ":dragon_or_storm") !== "head") {
                        radius = 12 + Math.round(consumed * 0.00445);
                        if (radius < 12) radius = 12;
                        if (radius > 80) radius = 80;
                    } else {
                        // const stormWidth = storm.getProperty(WitherStormModConstants.MOD_ID + ":unmodified_width") as number | undefined ?? 5.0;
                        radius = storm.getProperty(WitherStormModConstants.MOD_ID + ":dragon_or_storm") === "head" ? 40 : 75
                    }

                    for (let i = 0; i < count; i++) {
                        let variant = 0;
                        if (phaseFloor > 5 || storm.getProperty(WitherStormModConstants.MOD_ID + ":dragon_or_storm") === "head") {
                            variant = 7
                        } else if (phaseFloor == 5) {
                            variant = Math.floor(rangeValue(5, 6));
                        } else if (phaseFloor == 4) {
                            variant = 5
                        }

                        const r = Math.random() * radius;
                        const theta = Math.random() * 4 * Math.PI;
                        const x = storm.location.x + r * Math.cos(theta);
                        const z = storm.location.z + r * Math.sin(theta);

                        try {
                            const topmostBlock = dimension.getTopmostBlock({ x, z });
                            if (topmostBlock) {
                                const spawnLoc = topmostBlock.location;
                                const spawnPos = alignToMiddle(offsetLocation(spawnLoc, 0, 2, 0));
                                dimension.spawnEntity(WitherStormModConstants.MOD_ID + ":block_cluster" as VanillaEntityIdentifier, spawnPos, {
                                    spawnEvent: WitherStormModConstants.MOD_ID + `:auto_cluster${variant}`
                                });
                            }
                        } catch (e) {
                            // Chunk might not be loaded or error
                        }
                    }
                }
                spawnerTicks = 0;
            }

            storm.setDynamicProperty(WitherStormModConstants.MOD_ID + ":cluster_spawn_ticks", spawnerTicks);
        });

        const skies = dimension.getEntities({ families: ["dark_sky"] });
        const clusters = [
            ...dimension.getEntities({ type: WitherStormModConstants.MOD_ID + ":block_cluster" }),
            ...dimension.getEntities({ type: "minecraft:item" }),
            ...dimension.getEntities({ type: "minecraft:slime" }).filter(s => s.getComponent("variant")?.value == 1)
        ];

        clusters.forEach(entity => {
            const allStormsAndSkies = [
                ...(!entity.hasTag("auto_cluster") ? segments : []),
                ...(witherStorm && witherStorm.typeId == WitherStormModConstants.MOD_ID + ":wither_storm" ? [witherStorm] : []),
                ...skies
            ];
            if (allStormsAndSkies.length === 0) return;
            if (!entity || !entity.isValid) return;
            const eLoc = entity.location;

            let closestStormOrSky: Entity | undefined;
            let closestDist = Infinity;
            for (const s of allStormsAndSkies) {
                if (!s.isValid) continue;
                if (s.typeId === WitherStormModConstants.MOD_ID + ":wither_storm" && s.getProperty(WitherStormModConstants.MOD_ID + ":invulnerable")) continue;
                const dist = vectorLibrary.distance(eLoc, s.location);
                if (dist < closestDist) {
                    closestDist = dist;
                    closestStormOrSky = s;
                }
            }
            if (entity.hasTag("non_absorb") && dimension.getEntities({ families: ["wither_storm_head"] }).filter(s => s.id == entity.getDynamicProperty("headId")).length == 0) {
                entity.removeTag("non_absorb")
            }
            const storm = closestStormOrSky;
            if (!storm) return;
            if (entity.typeId === "minecraft:item") {
                const item = entity.getComponent("item")?.itemStack;
                if (item?.hasTag(WitherStormModConstants.MOD_ID + ":command_block_tool") || !item) return;

                const distance = storm.typeId === WitherStormModConstants.MOD_ID + ":wither_storm" ? 10 : item.typeId == "minecraft:kelp" ? 140 : 76;
                if (item.hasTag(WitherStormModConstants.MOD_ID + ":command_block_tool") ||
                    getNearestEntity(entity, storm) > distance) return;
            }
            if (entity.typeId === "minecraft:slime") {
                const distance = storm.typeId === WitherStormModConstants.MOD_ID + ":wither_storm" ? 0 : 196;
                if (getNearestEntity(entity, storm) > distance) return;
            }


            if (!entity.isValid) {
                entityMap.delete(entity);
                return;
            }
            if (!entityMap.has(entity))
                entityMap.set(entity, storm);

            const nearbyStorm = entityMap.get(entity);
            if (!nearbyStorm?.isValid) {
                entityMap.delete(entity);
                return;
            }

            if (!nearbyStorm.getProperty(WitherStormModConstants.MOD_ID + ":has_beam")) entity.removeTag("absorbed_cluster");

            const variant = entity.getComponent("mark_variant")?.value ?? 0;
            let distance = 1;
            let step = 0.7;
            let spiralStrength = -(step / 2) / (variant + 1);

            // if (entity.typeId === WitherStormModConstants.MOD_ID + ":block_cluster") {
            //     const stormWidth = nearbyStorm.getProperty(WitherStormModConstants.MOD_ID + ":unmodified_width") as number | undefined ?? 5.0;
            //     distance = Math.max(4.0, stormWidth * 0.8);
            // }
            if (nearbyStorm.typeId.endsWith("sky") || !entity.hasTag("auto_cluster") && nearbyStorm.typeId.endsWith("dragon")) {
                const baseStep = (7 - variant) / 6;
                const isHalf = !entity.getProperty(WitherStormModConstants.MOD_ID + ":half1") && entity.getProperty(WitherStormModConstants.MOD_ID + ":half2");
                let bonus = (isHalf ? 0.435 : 0.535) + (nearbyStorm.hasTag("dark_sky") || nearbyStorm.typeId.endsWith("dragon") ? 0.2 : 0);

                step = baseStep + bonus ;
                spiralStrength = variant == 0 && entity.hasTag("auto_cluster") ? -(step * 3.3) : -(step * 0.7)
                distance = 5;
            } 
            if (nearbyStorm.hasComponent("is_charged")) {
                step *= 2.2;
                spiralStrength = -(step / 2.2);
            }
            if (!entity.hasTag("wait") && !entity.hasTag("wait_short") && !entity.hasTag("falling") && !entity.hasTag("non_absorb")) {
                spiralPull(entity, nearbyStorm, step, spiralStrength);
            }

            const nearEntity = getNearestEntity(nearbyStorm, entity);
            if (nearEntity <= distance) {
                if (witherStorm) {
                    const currentConsumed = witherStorm.getProperty(WitherStormModConstants.MOD_ID + ":consumed_objects") as number;
                    let added = 1;
                    if (entity.typeId === WitherStormModConstants.MOD_ID + ":block_cluster") {
                        const clusterSizes = [1, 10, 20, 30, 50, 80, 100, 125];
                        added = clusterSizes[variant] ?? 30;
                        if (nearbyStorm.typeId.endsWith("sky")) {
                            added = Math.round(added * 1.5);
                        }
                    } else {
                        added = nearbyStorm.typeId.endsWith("sky")
                            ? 10 * (variant === 0 ? 1 : variant)
                            : (variant === 0 ? 1 : variant * 5);
                    }

                    const consumedObjects = currentConsumed + added;
                    witherStorm.setProperty(WitherStormModConstants.MOD_ID + ":consumed_objects", consumedObjects);
                    // console.warn(consumedObjects)
                    checkPhaseTriggers(witherStorm, consumedObjects);
                }

                try {
                    if (entity.isValid) {
                        entity.remove();
                    }
                } catch {
                    try {
                        entity.kill();
                    } catch { }
                }
            }
        });
    });
});
