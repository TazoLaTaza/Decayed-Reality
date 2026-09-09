import {
    world, system, Difficulty, BlockPermutation
} from "@minecraft/server"
import { WitherStormModConstants } from "../Constants"
import type {
    Entity, Vector3, VanillaEntityIdentifier
} from "@minecraft/server"

const infectableEntities = new Set([
    "minecraft:bee",
    "minecraft:cat",
    "minecraft:chicken",
    "minecraft:cow",
    "minecraft:creeper",
    "minecraft:iron_golem",
    "minecraft:mooshroom",
    "minecraft:parrot",
    "minecraft:phantom",
    "minecraft:pig",
    "minecraft:pillager",
    "minecraft:skeleton",
    "minecraft:snow_golem",
    "minecraft:spider",
    "minecraft:villager_v2",
    "minecraft:vindicator",
    "minecraft:wolf",
    "minecraft:zombie_villager_v2",
    "minecraft:zombie"
])

// 1. Bowels spawn infection or removal
world.afterEvents.entitySpawn.subscribe(({ entity }) => {
    if (!entity.isValid) return
    const { dimension, location, typeId } = entity

    try {
        const blockBelow = dimension.getBlockBelow(location)
        if (!blockBelow) return

        if (blockBelow.typeId.includes(WitherStormModConstants.MOD_ID + ":")) {
            const bowelsPlayer = dimension.getPlayers().find(player => player.hasTag("bowels"))
            if (bowelsPlayer && !typeId.startsWith(WitherStormModConstants.MOD_ID + ":")) {
                if (infectableEntities.has(typeId)) {
                    entity.triggerEvent("infect")
                } else {
                    entity.remove()
                }
            }
        }
    } catch {
        // Chunk is unloaded or block is inaccessible
    }
})

// 2. Sickened phantom attack wither effect
world.afterEvents.entityHurt.subscribe(({ damageSource: { damagingEntity }, hurtEntity }) => {
    if (!hurtEntity?.isValid) return
    if (damagingEntity?.typeId === WitherStormModConstants.MOD_ID + ":sickened_phantom") {
        hurtEntity.addEffect("minecraft:wither", 100)
    }
})

// 3. Totem block placing for Sickened Golems
/*
    * will scrap this script later by golemStructure.ts
*/
world.afterEvents.playerPlaceBlock.subscribe(event => {
    const { block, player } = event
    if (world.getDifficulty() === Difficulty.Peaceful) return

    const structure = WitherStormModConstants.MOD_ID + ":tainted_carved_pumpkin",
        structureJack = WitherStormModConstants.MOD_ID + ":tainted_jack_o_lantern",
        centerIron = "minecraft:iron_block",
        centerSnow = "minecraft:snow",
        air = BlockPermutation.resolve("minecraft:air"),
        blockHead = block

    if (blockHead.typeId === structure || blockHead.typeId === structureJack) {

        const blockCenter = block.below();
        if (!blockCenter) return;

        const blockWest = blockCenter.west();
        const blockEast = blockCenter.east();
        const blockBelow = blockCenter.below();
        const blockNorth = blockCenter.north();
        const blockSouth = blockCenter.south();

        // Make sure all required blocks exist
        if (
            !blockWest ||
            !blockEast ||
            !blockBelow ||
            !blockNorth ||
            !blockSouth
        ) return;

        if (
            blockCenter.typeId === centerIron &&
            blockBelow.typeId === centerIron
        ) {

            const eastBelow = blockEast.below();
            const westBelow = blockWest.below();
            const northBelow = blockNorth.below();
            const southBelow = blockSouth.below();

            const East2West =
                blockEast.typeId === centerIron &&
                blockWest.typeId === centerIron &&
                eastBelow?.typeId === "minecraft:air" &&
                westBelow?.typeId === "minecraft:air";

            const North2South =
                blockNorth.typeId === centerIron &&
                blockSouth.typeId === centerIron &&
                northBelow?.typeId === "minecraft:air" &&
                southBelow?.typeId === "minecraft:air";

            if (East2West || North2South) {

                blockHead.setPermutation(air);
                blockCenter.setPermutation(air);
                blockBelow.setPermutation(air);

                if (East2West) {
                    blockEast.setPermutation(air);
                    blockWest.setPermutation(air);
                } else {
                    blockNorth.setPermutation(air);
                    blockSouth.setPermutation(air);
                }

                const spawnLoc = {
                    x: blockBelow.location.x,
                    y: blockBelow.location.y,
                    z: blockBelow.location.z
                };

                const playerDimension = player.dimension;
                const playerValid = player.isValid;

                system.run(() => {
                    if (playerValid) {
                        playerDimension.spawnEntity(
                            WitherStormModConstants.MOD_ID + ":sickened_iron_golem" as VanillaEntityIdentifier,
                            spawnLoc
                        );
                    }
                });
            }
        }

        if (
            blockCenter.typeId === centerSnow &&
            blockBelow.typeId === centerSnow
        ) {

            blockHead.setPermutation(air);
            blockCenter.setPermutation(air);
            blockBelow.setPermutation(air);

            const spawnLoc = {
                x: blockBelow.location.x,
                y: blockBelow.location.y,
                z: blockBelow.location.z
            };

            const playerDimension = player.dimension;
            const playerValid = player.isValid;

            system.run(() => {
                if (playerValid) {
                    playerDimension.spawnEntity(
                        WitherStormModConstants.MOD_ID + ":sickened_snow_golem" as VanillaEntityIdentifier,
                        spawnLoc
                    );
                }
            });
        }
    }
})
