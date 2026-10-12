import { BlockPermutation, Block, Dimension, system, VanillaEntityIdentifier, world, Vector3 } from "@minecraft/server"
// REALLY prototype
const entities = [
    "witherstormmod:sickened_snow_golem",
    "witherstormmod:sickened_iron_golem",
    "witherstormmod:wither_storm"
] as const
// also persom u do this one
type BlockPosition = number
type BlockId = string
const golemDetection: Record<typeof entities[number], Record<BlockPosition, Record<BlockPosition, BlockId | BlockId[]>>> = {
    "witherstormmod:sickened_snow_golem": {
        2: {
            0: "minecraft:snow"
        },
        1: {
            0: "minecraft:snow"
        }
    },
    "witherstormmod:sickened_iron_golem": {
        2: {
            0: "minecraft:iron_block"
        },
        1: {
            0: "minecraft:iron_block",
            1: "minecraft:iron_block"
        }
    },
    "witherstormmod:wither_storm": {
        2: {
            0: ["minecraft:soul_sand", "minecraft:soul_soil"]
        },
        1: {
            0: "minecraft:command_block",
            1: ["minecraft:soul_sand", "minecraft:soul_soil"]
        },
        0: {
            1: "minecraft:wither_skeleton_skull"
        }
    }
}
const vectors = ["z", "x", "y"] as const


export default function golemStructure(block: Block, dimension: Dimension): void {

}
world.afterEvents.playerPlaceBlock.subscribe(async (event) => {
    const { block, player } = event
    if (!player) return
    const { dimension } = player
    if (!dimension) return

    //golem spawning structure blocks
    const structure = ["witherstormmod:tainted_carved_pumpkin",
        "witherstormmod:tainted_jack_o_lantern"],
        centerIron = "minecraft:iron_block",
        centerSnow = "minecraft:snow"

    // wither spawning structure blocks
    const structureSkull = "minecraft:wither_skeleton_skull",
        centerCommand = "minecraft:command_block",
        soulSands = ["minecraft:soul_sand",
            "minecraft:soul_soil"]

    const air = BlockPermutation.resolve("minecraft:air"),
        { location: bLoc, typeId: bId } = block,
        blockHead = block

    let spawnEntity: string | null
    const spawnLoc: Vector3 = {
        x: bLoc.x + 0.5,
        y: bLoc.y + 0.06,
        z: bLoc.z + 0.5
    }
    const removeBlockVolume: Vector3 = { x: 0, y: 0, z: 0 }

    const dirs = ["z", "x", "y"] as const
    function detectTotem(spawnEntity: "witherstormmod:sickened_snow_golem" | "witherstormmod:sickened_iron_golem" | "witherstormmod:wither_storm", direction: typeof dirs[number]): string | null {
        const changeDir = {
            z: ["x", "y"],
            x: ["z", "y"],
            y: ["x", "z"]
        } as const
        const dir = changeDir[direction]
        const cuboid = spawnEntity.includes("snow") ? 0 : 1
        const golemDetection: Record<typeof spawnEntity, Record<number, Record<number, string | string[]>>> = {
            "witherstormmod:sickened_snow_golem": {
                2: {
                    0: centerSnow
                },
                1: {
                    0: centerSnow
                }
            },
            "witherstormmod:sickened_iron_golem": {
                2: {
                    0: centerIron
                },
                1: {
                    0: centerIron,
                    1: centerIron
                }
            },
            "witherstormmod:wither_storm": {
                2: {
                    0: soulSands
                },
                1: {
                    0: centerCommand,
                    1: soulSands
                },
                0: {
                    1: structureSkull
                }
            }
        }
        const possibleVectors = golemDetection[spawnEntity]

        for (const vec of dir) {
            for (let i = 0; i < 6; i++) {
                let mustBreak = false
                const value: number = i < 2 ? (-2 + i) : i === 2 ? 0 : i <= 2 * 2 ? (2 - (i - 2 - 1)) : 0

                for (let j = -cuboid; j <= cuboid; j++) {
                    if (Math.abs(value) === 1 && !j) {

                    }
                    if (cuboid > 0 && !j && !value) continue
                    const end = !value && j > 0
                    if (!value && !cuboid) { console.error("this"); return spawnEntity }


                    const bLoc: Vector3 = { x: 0, y: 0, z: 0 }
                    for (const key in bLoc) {
                        const k = key as keyof Vector3
                        if (direction === k) bLoc[k] = value
                        if (!cuboid) continue

                        if (vec === k) bLoc[k] = j
                    }
                    const block = blockHead.offset(bLoc)
                    if (!block) continue
                    const blockId = block.typeId

                    const detectBlockId: string | string[] = possibleVectors[Math.abs(value)]?.[Math.abs(j)] ?? "minecraft:air"
                    const isDifferent = Array.isArray(detectBlockId) ? !detectBlockId.includes(blockId) : detectBlockId !== blockId
                    console.error(spawnEntity, direction + value, vec + j, detectBlockId, "block that got detected: " + blockId, isDifferent ? "Skipping the loop." : "")

                    const ifBlock = isDifferent
                    if (!end && !ifBlock) continue
                    if (ifBlock) {
                        if (value < 0) { i = 3; continue }
                        mustBreak = true; break
                    }

                    if (end) { console.error("that"); return spawnEntity }
                }
                if (mustBreak) break
            }
            if (!cuboid) break
        }
        return null
    }

    const ifSkull = bId === structureSkull
    //golem totem structure
    if (structure.some(id => bId === id) || ifSkull) {
        const spawnEntities = ifSkull ? ["witherstormmod:wither_storm"] as const :
            ["witherstormmod:sickened_snow_golem", "witherstormmod:sickened_iron_golem"] as const

        const detect = (): void => {
            for (const dir of dirs) {
                let found = false
                for (const entity of spawnEntities) {
                    spawnEntity = detectTotem(entity, dir)
                    if (spawnEntity) { found = true; break }
                }
                if (found) break
            }
        }

        if (ifSkull) {
            const foo = [

            ]

            for (const e of foo) {

            }
        }
        else detect()
    }

    if (!spawnEntity) return
    system.run(() => {
        dimension.spawnEntity(spawnEntity as VanillaEntityIdentifier, spawnLoc)
        if (ifSkull) dimension.playSound("mob.wither.spawn", spawnLoc)
    })
})