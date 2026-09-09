import {
    world, system, GameMode, ItemStack, Block, SpawnEntityOptions, VanillaEntityIdentifier,
    BlockPermutation,
    Entity,
    Player
} from "@minecraft/server"
import { WitherStormModConstants } from "../Constants"
import type * as minecraftvanilladata from "@minecraft/vanilla-data"
import {
    rangeValue, playSound, itemDurabilityDecrease,
    alignToMiddle,
    offsetLocation
} from "../exports"
import { BEACON_RECIPES, matchesRecipe, meetsRequirements } from "../Utils";
export const beaconEntities = new Map<string, Entity[]>();
const tnts = ["formidibomb", "super_tnt", "firework_bundle"] as const

const { beforeEvents, afterEvents } = world

beforeEvents.playerBreakBlock.subscribe(({ block }) => {
    const blockId = block.type.id
    if (blockId != `${WitherStormModConstants.MOD_ID}:firework_bundle`) return
    block.dimension.getEntities({ type: `${WitherStormModConstants.MOD_ID}:firework_bundle`, location: alignToMiddle(block.location), maxDistance: 0.1 }).forEach(entity =>
        system.run(() => entity.remove()))
})
afterEvents.blockExplode.subscribe(({ block, explodedBlockPermutation }) => {
    const blockId = explodedBlockPermutation.type.id
    if (tnts.every(b => blockId !== `${WitherStormModConstants.MOD_ID}:${b}`)) return

    const bLoc = block.location
    let spawnOptions: SpawnEntityOptions | undefined
    if (blockId !== `${WitherStormModConstants.MOD_ID}:${tnts[2]}`) spawnOptions = {
        spawnEvent: "from_explosion"
    }

    let changeRotation: number | undefined
    console.warn(blockId)
    if (blockId === `${WitherStormModConstants.MOD_ID}:${tnts[0]}`) {
        const fDirection = explodedBlockPermutation.getState("minecraft:cardinal_direction")
        if (fDirection) {
            const checkRotation: Record<typeof fDirection, number> = {
                "north": 0,
                "south": 180,
                "east": 90,
                "west": -90
            }

            changeRotation = checkRotation[fDirection]
        }


        block.dimension.runCommand("stopsound @a block.fbomb.pulse")
        playSound(block.dimension, bLoc, 256, "block.fbomb.fuse_fast")
    }

    const tnt = block.dimension.spawnEntity(blockId as VanillaEntityIdentifier, bLoc, spawnOptions)
    if (tnt && changeRotation !== undefined) tnt.setRotation({ x: 0, y: changeRotation })

})

beforeEvents.playerInteractWithBlock.subscribe(async data => {
    const { block, itemStack, player, blockFace, isFirstEvent } = data

    if (!isFirstEvent) return

    const { typeId: blockId,
        permutation,
        location: bLoc, dimension
    } = block
    let decreaseAmount: (() => void) | undefined
    let afterFunc: (() => void) | undefined

    if (block.typeId === "witherstormmod:super_beacon") {
        const key = `${block.dimension.id}:${block.location.x},${block.location.y},${block.location.z}`;

        let entities = beaconEntities.get(key);
        if (!entities) {
            entities = [];
            beaconEntities.set(key, entities);
        }
        const blockPermutation = block.permutation
        const isLocked = blockPermutation.getState("witherstormmod:is_locked" as keyof minecraftvanilladata.BlockStateSuperset) == true
        if (itemStack) {
            data.cancel = true
            afterFunc = () => {
                if (!isLocked && entities.length <= 15) {
                    const slot = player.selectedSlotIndex
                    if (player.getGameMode() != GameMode.Creative) {
                        if (itemStack.amount <= 1) {
                            inv.setItem(slot, undefined)
                        } else {
                            itemStack.amount--
                            inv.setItem(slot, itemStack)
                        }
                    }
                    const entity = block.dimension.spawnEntity("misc:beacon_items" as VanillaEntityIdentifier, alignToMiddle(block.location))
                    entities.push(entity)
                    player.dimension.playSound("random.pop", player.location)
                    entity.runCommand(`replaceitem entity @s slot.weapon.mainhand 0 ${itemStack.typeId}`);
                    entity.setDynamicProperty("itemId", itemStack.typeId)
                    entity.setRotation({ x: 0, y: player.getRotation().y + rangeValue(-180, 180) })
                    for (const recipe of BEACON_RECIPES) {

                        if (!matchesRecipe(entities, recipe))
                            continue;
                        if (!meetsRequirements(recipe, block))
                            continue;


                        const { result } = recipe;

                        if (result.entity) {
                            for (const entity of entities) {
                                (async () => {
                                    block.setPermutation(blockPermutation.withState("witherstormmod:is_locked" as keyof minecraftvanilladata.BlockStateSuperset, true))
                                    await system.waitTicks(1)
                                    dimension.getEntities({ type: "misc:beam", location: alignToMiddle(block.location), closest: 1 }).forEach(beam => beam.playAnimation("animation.beam.deactivate"))
                                    entity.playAnimation("animation.beacon_items.activate")
                                    await system.waitTicks(80)
                                    beaconEntities.delete(key);
                                    if (!entity.isValid) return
                                    entity.remove();
                                })()
                            }
                            (async () => {
                                await system.waitTicks(1)
                                playSound(dimension, bLoc, 64, "bowels.hurt")
                                playSound(dimension, bLoc, 64, "ambient.tremble")
                                await system.waitTicks(70)
                                if (!entity.isValid || !result.entity) return
                                const spawnedEntity = block.dimension.spawnEntity(
                                    result.entity.typeId,
                                    offsetLocation(alignToMiddle(bLoc), 0, 1, 0),
                                    result.entity.spawnEvent
                                        ? { spawnEvent: result.entity.spawnEvent }
                                        : undefined
                                );
                                spawnedEntity.nameTag = result.entity.nameTag ? result.entity.nameTag : ""
                                dimension.spawnParticle("witherstormmod:smoke", offsetLocation(alignToMiddle(bLoc), 0, 1, 0))
                                playSound(dimension, bLoc, 64, "mob.commanded_wither.activate")
                                if (result.entity.typeId == "minecraft:ender_dragon") {
                                    const [crystal] = block.dimension.getEntities({
                                        type: "misc:crystal",
                                        location: alignToMiddle(bLoc),
                                        maxDistance: 0,
                                        closest: 1
                                    });

                                    crystal?.remove();
                                }
                                await system.waitTicks(6)
                                block.setPermutation(blockPermutation.withState("witherstormmod:is_locked" as keyof minecraftvanilladata.BlockStateSuperset, false))
                            })()
                        }

                        if (result.item) {
                            (async () => {
                                if (entity.isValid) {
                                    const item = block.dimension.spawnItem(
                                        new ItemStack(
                                            result.item?.typeId as string,
                                            result.item?.amount ?? 1
                                        ),
                                        offsetLocation(alignToMiddle(bLoc), 0, 2, 0)
                                    );
                                    item.applyImpulse({ x: rangeValue(-0.1, 0.1), y: 0, z: rangeValue(-0.1, 0.1) })
                                    dimension.spawnParticle("witherstormmod:smoke", offsetLocation(alignToMiddle(bLoc), 0, 2, 0))
                                    playSound(dimension, bLoc, 64, "mob.commanded_wither.activate")
                                    await system.waitTicks(1)
                                    for (const entity of entities) {
                                        beaconEntities.delete(key);
                                        if (entity.isValid) {
                                            entity.remove();
                                        }
                                    }
                                }
                            })()
                        }
                        break;
                    }
                }
            }
        } else if (!isLocked) {
            system.run(() => {

                const entities = beaconEntities.get(key);

                if (entities && entities.length > 0) {
                    const entity = entities.pop();

                    if (entity?.isValid) {
                        entity.kill();
                    }

                    if (entities.length === 0) {
                        beaconEntities.delete(key);
                    }
                }
            });
        }
    }
    if (!itemStack) return
    const { typeId: itemId } = itemStack
    const { selectedSlotIndex: slot } = player

    type BlockOffset = "above" | "below" | "north" | "south" | "east" | "west"
    const directionFaces = blockFace.toLowerCase() as minecraftvanilladata.CardinalDirection
    const directionMap: Record<string, BlockOffset> = {
        "up": "above",
        "down": "below"
    }

    const direction = permutation.getState("minecraft:block_face")
    const inventoryComp = player.getComponent("inventory")
    if (!inventoryComp) return
    const inv = inventoryComp.container
    if (!inv) return

    // slab stacking
    const offsetFuncName = directionMap[directionFaces] || directionFaces;
    if (typeof block[offsetFuncName as keyof Block] !== "function") return
    let blockOffset = (block[offsetFuncName as keyof Block] as () => Block | undefined)()
    if (!blockOffset) return
    let blockOffId = blockOffset.typeId

    if (blockOffId === itemId && blockOffId.endsWith("slab")) {
        const [namespace] = blockOffId.split(":")
        if (namespace !== WitherStormModConstants.MOD_ID) return

        const isDouble = namespace + ":is_double" as keyof minecraftvanilladata.BlockStateSuperset
        const sound = blockOffset.hasTag("wood") ? "wood" : "stone"

        if ((blockFace === "Up" || blockFace === "Down") && blockOffId === blockId)
            blockOffset = block

        if (player.getGameMode() !== GameMode.Creative) {
            const { amount } = itemStack
            const newItem = amount > 1 ? itemStack : undefined
            if (newItem) newItem.amount--

            system.run(() => decreaseAmount = () => inv.setItem(slot, newItem))
        }

        afterFunc = () => {
            if (decreaseAmount) decreaseAmount()
            blockOffset!.dimension.playSound(`place.${sound}`, blockOffset!.location, { pitch: 0.8 })
            blockOffset!.setPermutation(blockOffset!.permutation.withState(isDouble, true))
            blockOffset!.setWaterlogged(false)
        }
    }

    // TNT ignition
    if (tnts.some(typeId => blockId === `${WitherStormModConstants.MOD_ID}:${typeId}`)) {
        const itemIds = [
            "minecraft:flint_and_steel",
            "minecraft:fire_charge"
        ] as const
        if (itemIds.some(id => itemId === id)) {
            data.cancel = true
            if (
                blockId == `${WitherStormModConstants.MOD_ID}:firework_bundle` &&
                block.permutation.getState("witherstormmod:has_lit" as keyof minecraftvanilladata.BlockStateSuperset)
            ) return
            let newItem: ItemStack | undefined
            if (itemId === itemIds[0])
                newItem = itemDurabilityDecrease(itemStack, player)
            else if (player.getGameMode() !== GameMode.Creative) {
                const { amount } = itemStack
                newItem = amount > 1 ? itemStack : undefined
                if (newItem) newItem.amount--
            }
            system.run(() => decreaseAmount = () => inv.setItem(slot, newItem))

            let stopSoundId: string | undefined
            let soundId: string
            let distance: number | undefined
            let changeRotation: number | undefined

            if (blockId === `${WitherStormModConstants.MOD_ID}:${tnts[1]}`)
                soundId = "block.super.fuse"
            else if (blockId === `${WitherStormModConstants.MOD_ID}:${tnts[0]}`) {
                stopSoundId = "block.fbomb.pulse"
                soundId = "block.fbomb.fuse"
                distance = 256

                const fDirection = permutation.getState("minecraft:cardinal_direction")
                if (fDirection) {
                    const checkRotation: Record<typeof fDirection, number> = {
                        "north": 0,
                        "south": 180,
                        "east": 90,
                        "west": -90
                    }
                    changeRotation = checkRotation[fDirection]
                }
            } else
                soundId = "random.fuse"

            afterFunc = () => {
                if (decreaseAmount) decreaseAmount()
                if (stopSoundId) block.dimension.runCommand(`stopsound @a ${stopSoundId}`)
                if (distance) playSound(block.dimension, bLoc, distance, soundId)
                else block.dimension.playSound(soundId, bLoc)

                const tnt = block.dimension.spawnEntity(blockId as VanillaEntityIdentifier, { x: bLoc.x + 0.5, y: bLoc.y, z: bLoc.z + 0.5 })
                if (tnt) {
                    if (changeRotation !== undefined) tnt.setRotation({ x: 0, y: changeRotation })
                    tnt.applyImpulse({ x: rangeValue(-0.1, 0.1), y: 0.2, z: rangeValue(-0.1, 0.1) })
                }
                if (!block.typeId.includes("firework_bundle")) {
                    block.setType("minecraft:air")
                } else {
                    block.setPermutation(BlockPermutation.resolve("witherstormmod:firework_bundle", { "witherstormmod:has_lit": true }))
                    system.runTimeout(() => block.setType("minecraft:air"), 600)
                }
            }
        }
    }

    // pumpkin carving
    if (itemId === "minecraft:shears" && blockId === WitherStormModConstants.MOD_ID + ":tainted_pumpkin") {
        afterFunc = () => {
            block.setType(blockId.replace("_", "_carved_"))
            block.dimension.playSound("pumpkin.carve", bLoc)
            block.setPermutation(block.permutation.withState("minecraft:cardinal_direction", directionFaces))

            if (world.gameRules.doTileDrops)
                block.dimension.spawnItem(new ItemStack("minecraft:pumpkin_seeds", 1), bLoc)

            const newItem = itemDurabilityDecrease(itemStack, player)
            inv.setItem(slot, newItem)
        }
    }

    // wood/log stripping
    if (itemStack.hasTag("minecraft:is_axe") && ["log", "wood"].some(id => blockId === `witherstormmod:tainted_${id}`)) {
        afterFunc = () => {
            block.setType(blockId.replace(":", ":stripped_"))
            block.dimension.playSound("use.wood", bLoc)
            if (blockId.endsWith("_log"))
                block.setPermutation(block.permutation.withState("minecraft:block_face", direction))

            const newItem = itemDurabilityDecrease(itemStack, player)
            inv.setItem(slot, newItem)
        }
    }

    if (afterFunc) system.run(() => {
        try {
            if (afterFunc) afterFunc()
        } catch (error) { }
    })
})