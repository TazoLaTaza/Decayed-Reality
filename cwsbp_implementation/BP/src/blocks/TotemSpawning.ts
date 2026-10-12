import {
    world,
    system,
    BlockPermutation,
    BlockVolume,
    Difficulty,
    VanillaEntityIdentifier
} from "@minecraft/server"
import { WitherStormModConstants } from "../Constants"
import { alignToMiddle } from "../exports"

world.afterEvents.playerPlaceBlock.subscribe(event => {
    const { block, player } = event
    if (!player) return

    /*
    * The script under summons an entity when making a golem like totem structure, created by @finnafinest_
    * Modified by @persom
    * will scrap this script later by golemStructure.ts
    */
    if (world.getDifficulty() === Difficulty.Peaceful) return

    const structure = WitherStormModConstants.MOD_ID + ":tainted_carved_pumpkin",
        structureJack = WitherStormModConstants.MOD_ID + ":tainted_jack_o_lantern",
        centerIron = "minecraft:iron_block",
        centerSnow = "minecraft:snow",

        structureSkull = "minecraft:wither_skeleton_skull",
        centerCommand = "minecraft:command_block",
        soulSand = "minecraft:soul_sand",
        soulSoil = "minecraft:soul_soil",

        air = BlockPermutation.resolve("minecraft:air"),
        blockHead = block

    if (blockHead.typeId === structure || blockHead.typeId === structureJack) {
        const blockCenter = block.below()
        if (!blockCenter) return
        const blockWest = blockCenter.west(),
            blockEast = blockCenter.east(),
            blockBelow = blockCenter.below(),
            blockNorth = blockCenter.north(),
            blockSouth = blockCenter.south()

        if (!blockWest || !blockEast || !blockBelow || !blockNorth || !blockSouth) return

        if (blockCenter.typeId === centerIron && blockBelow.typeId === centerIron) {
            const East2West = blockEast.typeId === centerIron && blockWest.typeId === centerIron && blockEast.below()?.typeId === "minecraft:air" && blockWest.below()?.typeId === "minecraft:air",
                North2South = blockNorth.typeId === centerIron && blockSouth.typeId === centerIron && blockNorth.below()?.typeId === "minecraft:air" && blockSouth.below()?.typeId === "minecraft:air"

            if (East2West || North2South) {
                blockHead.setPermutation(air)
                blockCenter.setPermutation(air)
                blockBelow.setPermutation(air)

                if (East2West) {
                    blockEast.setPermutation(air)
                    blockWest.setPermutation(air)
                } else {
                    blockNorth.setPermutation(air)
                    blockSouth.setPermutation(air)
                }
                const spawnLoc = { x: blockBelow.location.x, y: blockBelow.location.y, z: blockBelow.location.z };
                const playerDimension = player.dimension;
                const playerValid = player?.isValid;
                system.run(() => {
                    if (playerValid) {
                        playerDimension.spawnEntity(WitherStormModConstants.MOD_ID + ":sickened_iron_golem" as VanillaEntityIdentifier, spawnLoc)
                    }
                })
            }
        }
        if (blockCenter.typeId === centerSnow && blockBelow.typeId === centerSnow) {
            blockHead.setPermutation(air)
            blockCenter.setPermutation(air)
            blockBelow.setPermutation(air)
            const spawnLoc = { x: blockBelow.location.x, y: blockBelow.location.y, z: blockBelow.location.z };
            const playerDimension = player.dimension;
            const playerValid = player?.isValid;
            system.run(() => {
                if (playerValid) {
                    playerDimension.spawnEntity(WitherStormModConstants.MOD_ID + ":sickened_snow_golem" as VanillaEntityIdentifier, spawnLoc)
                }
            })
        }
    }

    //wither totem structure
    if (blockHead.typeId === structureSkull) {
        let blockCenter = block.below()
        if (!blockCenter) return
        let blockEast = block.east(),
            blockWest = block.west(),
            blockNorth = block.north(),
            blockSouth = block.south(),
            blockCenEast = blockCenter.east(),
            blockCenWest = blockCenter.west(),
            blockCenNorth = blockCenter.north(),
            blockCenSouth = blockCenter.south(),
            blockBelow = blockCenter.below()

        if (!blockEast || !blockWest || !blockNorth || !blockSouth || !blockCenEast || !blockCenWest || !blockCenNorth || !blockCenSouth || !blockBelow) return

        //set rotations
        if (blockCenter.east()?.typeId === centerCommand) {
            blockCenter = blockCenter.east()!;
            blockEast = blockEast.east()!;
            blockWest = blockWest.east()!;
            blockNorth = blockNorth.east()!;
            blockSouth = blockSouth.east()!;
            blockCenEast = blockCenEast.east()!;
            blockCenWest = blockCenWest.east()!;
            blockCenNorth = blockCenNorth.east()!;
            blockCenSouth = blockCenSouth.east()!;
            blockBelow = blockBelow.east()!;
        } else if (blockCenter.west()?.typeId === centerCommand) {
            blockCenter = blockCenter.west()!;
            blockEast = blockEast.west()!;
            blockWest = blockWest.west()!;
            blockNorth = blockNorth.west()!;
            blockSouth = blockSouth.west()!;
            blockCenEast = blockCenEast.west()!;
            blockCenWest = blockCenWest.west()!;
            blockCenNorth = blockCenNorth.west()!;
            blockCenSouth = blockCenSouth.west()!;
            blockBelow = blockBelow.west()!;
        } else if (blockCenter.north()?.typeId === centerCommand) {
            blockCenter = blockCenter.north()!;
            blockEast = blockEast.north()!;
            blockWest = blockWest.north()!;
            blockNorth = blockNorth.north()!;
            blockSouth = blockSouth.north()!;
            blockCenEast = blockCenEast.north()!;
            blockCenWest = blockCenWest.north()!;
            blockCenNorth = blockCenNorth.north()!;
            blockCenSouth = blockCenSouth.north()!;
            blockBelow = blockBelow.north()!;
        } else if (blockCenter.south()?.typeId === centerCommand) {
            blockCenter = blockCenter.south()!;
            blockEast = blockEast.south()!;
            blockWest = blockWest.south()!;
            blockNorth = blockNorth.south()!;
            blockSouth = blockSouth.south()!;
            blockCenEast = blockCenEast.south()!;
            blockCenWest = blockCenWest.south()!;
            blockCenNorth = blockCenNorth.south()!;
            blockCenSouth = blockCenSouth.south()!;
            blockBelow = blockBelow.south()!;
        }

        //default structure
        if (blockCenter.typeId === centerCommand && (blockBelow.typeId === soulSand || blockBelow.typeId === soulSoil)) {
            const East2West = blockCenter.above()?.typeId === structureSkull && blockEast.typeId === structureSkull && blockWest.typeId === structureSkull && (blockCenEast.typeId === soulSand || blockCenEast.typeId === soulSoil) && (blockCenWest.typeId === soulSand || blockCenWest.typeId === soulSoil) && blockCenEast.below()?.typeId === "minecraft:air" && blockCenWest.below()?.typeId === "minecraft:air",
                North2South = blockCenter.above()?.typeId === structureSkull && blockNorth.typeId === structureSkull && blockSouth.typeId === structureSkull && (blockCenNorth.typeId === soulSand || blockCenNorth.typeId === soulSoil) && (blockCenSouth.typeId === soulSand || blockCenSouth.typeId === soulSoil) && blockCenNorth.below()?.typeId === "minecraft:air" && blockCenSouth.below()?.typeId === "minecraft:air",
                { x, y, z } = blockCenter.location

            if (East2West || North2South) {
                let volume: BlockVolume
                if (East2West) {
                    volume = new BlockVolume({ x: x - 1, y: y - 1, z: z }, { x: x + 1, y: y + 1, z: z })
                } else {
                    volume = new BlockVolume({ x: x, y: y - 1, z: z - 1 }, { x: x, y: y + 1, z: z + 1 })
                }
                block.dimension.fillBlocks(volume, air)
                const blockBelowLoc = { x: blockBelow.location.x, y: blockBelow.location.y, z: blockBelow.location.z };
                const spawnLoc = {
                    x: blockBelowLoc.x + 0.5,
                    y: blockBelowLoc.y,
                    z: blockBelowLoc.z + 0.5
                };
                const blockDimension = block.dimension;
                const playerDimension = player.dimension;
                const playerValid = player?.isValid;
                system.run(() => {
                    blockDimension.playSound("mob.commanded_wither.activate", blockBelowLoc);
                    if (playerValid) {
                        playerDimension.spawnEntity(WitherStormModConstants.MOD_ID + ":wither_storm" as VanillaEntityIdentifier, spawnLoc, { spawnEvent: "minecraft:spawned_invulnerable" })
                    }
                })
            }
        }
    }
})
