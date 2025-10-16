import { system, BlockPermutation, world, Dimension } from "@minecraft/server";

// #region Utils
class Vector3 {
    /**
     * @param {number} x
     * @param {number} y
     * @param {number} z
     */
    constructor(x, y, z) {
        this.x = x;
        this.y = y;
        this.z = z;
    };
};

// typeId of the item, that will be used to light up the portal.
const USE_ITEM = 'decayed:powered_flint_and_steel',

    IGNORE_BLOCK_TYPE_ID = 'minecraftstorymode:blue_fire_block';


/**
 * @param {Vector3} triggerPosition
 * @param {Dimension} dimension
 * @returns {false|{ entrancesRaw: Vector3[] }}
 */
function FindMatch(triggerPosition, dimension) {
    const { x, y, z } = triggerPosition;
    let match,
        entrance;

    for (const [EntranceId, object] of BLOCK_STRUCTURE) {
        const GETTER = object.get,
            RAW_ENTRANCES = ENTRANCES_RAW[EntranceId];

        for (const offsetValue of object.offset) {
            match = true;
            entrance = RAW_ENTRANCES(offsetValue);
            const OBJECT = GETTER(offsetValue);

            for (const INNER_OBJECT of OBJECT) {
                const { x: x2, y: y2, z: z2 } = INNER_OBJECT.relativePosition,
                    BLOCK = dimension.getBlock(new Vector3(x + x2, y + y2, z + z2)),
                    BLOCK_TYPE_ID = BLOCK.typeId;

                if (BLOCK_TYPE_ID === IGNORE_BLOCK_TYPE_ID) {
                    continue;
                } else if (BLOCK_TYPE_ID !== INNER_OBJECT.blockTypeId) {
                    match = false;
                    break;
                };
            };
            if (match) {
                return {
                    entrancesRaw: entrance
                };
            };
        };
    };
    return false;
};
// #endregion

// #region Structure Data
const ENTRANCES = {
    Z: (offsetZ) => {
        return [
            { blockTypeId: "minecraft:air", relativePosition: new Vector3(0, 1, 0 + offsetZ) },
            { blockTypeId: "minecraft:air", relativePosition: new Vector3(0, 1, 1 + offsetZ) },
            { blockTypeId: "minecraft:air", relativePosition: new Vector3(0, 2, 0 + offsetZ) },
            { blockTypeId: "minecraft:air", relativePosition: new Vector3(0, 2, 1 + offsetZ) },
            { blockTypeId: "minecraft:air", relativePosition: new Vector3(0, 3, 0 + offsetZ) },
            { blockTypeId: "minecraft:air", relativePosition: new Vector3(0, 3, 1 + offsetZ) },
        ];
    },
    X: (offsetX) => {
        return [
            { blockTypeId: "minecraft:air", relativePosition: new Vector3(0 + offsetX, 1, 0) },
            { blockTypeId: "minecraft:air", relativePosition: new Vector3(1 + offsetX, 1, 0) },
            { blockTypeId: "minecraft:air", relativePosition: new Vector3(0 + offsetX, 2, 0) },
            { blockTypeId: "minecraft:air", relativePosition: new Vector3(1 + offsetX, 2, 0) },
            { blockTypeId: "minecraft:air", relativePosition: new Vector3(0 + offsetX, 3, 0) },
            { blockTypeId: "minecraft:air", relativePosition: new Vector3(1 + offsetX, 3, 0) },
        ];
    }
};

const ENTRANCES_RAW = {
    Z: (offsetZ) => {
        return [
            new Vector3(0, 1, 0 + offsetZ),
            new Vector3(0, 1, 1 + offsetZ),
            new Vector3(0, 2, 0 + offsetZ),
            new Vector3(0, 2, 1 + offsetZ),
            new Vector3(0, 3, 0 + offsetZ),
            new Vector3(0, 3, 1 + offsetZ),
        ];
    },
    X: (offsetX) => {
        return [
            new Vector3(0 + offsetX, 1, 0),
            new Vector3(1 + offsetX, 1, 0),
            new Vector3(0 + offsetX, 2, 0),
            new Vector3(1 + offsetX, 2, 0),
            new Vector3(0 + offsetX, 3, 0),
            new Vector3(1 + offsetX, 3, 0),
        ];
    }
};

const BLOCK_STRUCTURE = [
    [
        "Z",
        {
            offset: [0, -1],
            get: (offsetZ) => {
                return [
                    ...ENTRANCES.Z(offsetZ),

                    // Inner layer block typeIds
                    { blockTypeId: "minecraftstorymode:dark_chiseled_quartz", relativePosition: new Vector3(0, 0, 0 + offsetZ) },
                    { blockTypeId: "minecraftstorymode:dark_chiseled_quartz", relativePosition: new Vector3(0, 0, 1 + offsetZ) },
                    { blockTypeId: "minecraftstorymode:dark_chiseled_quartz", relativePosition: new Vector3(0, 4, 0 + offsetZ) },
                    { blockTypeId: "minecraftstorymode:dark_chiseled_quartz", relativePosition: new Vector3(0, 4, 1 + offsetZ) },
                    { blockTypeId: "minecraftstorymode:dark_chiseled_quartz", relativePosition: new Vector3(0, 5, 0 + offsetZ) },
                    { blockTypeId: "minecraftstorymode:dark_chiseled_quartz", relativePosition: new Vector3(0, 5, 1 + offsetZ) },
                    { blockTypeId: "minecraftstorymode:dark_chiseled_quartz", relativePosition: new Vector3(0, 2, -1 + offsetZ) },
                    { blockTypeId: "minecraftstorymode:dark_chiseled_quartz", relativePosition: new Vector3(0, 2, 2 + offsetZ) },
                    { blockTypeId: "minecraftstorymode:dark_chiseled_quartz", relativePosition: new Vector3(0, 3, -1 + offsetZ) },
                    { blockTypeId: "minecraftstorymode:dark_chiseled_quartz", relativePosition: new Vector3(0, 3, 2 + offsetZ) },
                    { blockTypeId: "minecraftstorymode:dark_chiseled_quartz", relativePosition: new Vector3(0, 4, -1 + offsetZ) },
                    { blockTypeId: "minecraftstorymode:dark_chiseled_quartz", relativePosition: new Vector3(0, 4, 2 + offsetZ) },

                    // Outer layer block typeIds
                    { blockTypeId: "minecraft:gold_block", relativePosition: new Vector3(0, 1, -1 + offsetZ) },
                    { blockTypeId: "minecraft:gold_block", relativePosition: new Vector3(0, 1, 2 + offsetZ) },
                    { blockTypeId: "minecraft:gold_block", relativePosition: new Vector3(0, 6, 0 + offsetZ) },
                    { blockTypeId: "minecraft:gold_block", relativePosition: new Vector3(0, 6, 1 + offsetZ) },
                    { blockTypeId: "minecraft:gold_block", relativePosition: new Vector3(0, 2, -2 + offsetZ) },
                    { blockTypeId: "minecraft:gold_block", relativePosition: new Vector3(0, 2, 3 + offsetZ) },
                    { blockTypeId: "minecraft:gold_block", relativePosition: new Vector3(0, 3, -2 + offsetZ) },
                    { blockTypeId: "minecraft:gold_block", relativePosition: new Vector3(0, 3, 3 + offsetZ) },
                    { blockTypeId: "minecraft:gold_block", relativePosition: new Vector3(0, 4, -2 + offsetZ) },
                    { blockTypeId: "minecraft:gold_block", relativePosition: new Vector3(0, 4, 3 + offsetZ) },
                ];
            }
        }
    ],
    [
        "X",
        {
            offset: [0, -1],
            get: (offsetX) => {
                return [
                    ...ENTRANCES.X(offsetX),

                    // Inner layer block typeIds
                    { blockTypeId: "minecraftstorymode:dark_chiseled_quartz", relativePosition: new Vector3(0 + offsetX, 0, 0) },
                    { blockTypeId: "minecraftstorymode:dark_chiseled_quartz", relativePosition: new Vector3(1 + offsetX, 0, 0) },
                    { blockTypeId: "minecraftstorymode:dark_chiseled_quartz", relativePosition: new Vector3(0 + offsetX, 4, 0) },
                    { blockTypeId: "minecraftstorymode:dark_chiseled_quartz", relativePosition: new Vector3(1 + offsetX, 4, 0) },
                    { blockTypeId: "minecraftstorymode:dark_chiseled_quartz", relativePosition: new Vector3(0 + offsetX, 5, 0) },
                    { blockTypeId: "minecraftstorymode:dark_chiseled_quartz", relativePosition: new Vector3(1 + offsetX, 5, 0) },
                    { blockTypeId: "minecraftstorymode:dark_chiseled_quartz", relativePosition: new Vector3(2 + offsetX, 2, 0) },
                    { blockTypeId: "minecraftstorymode:dark_chiseled_quartz", relativePosition: new Vector3(-1 + offsetX, 2, 0) },
                    { blockTypeId: "minecraftstorymode:dark_chiseled_quartz", relativePosition: new Vector3(2 + offsetX, 3, 0) },
                    { blockTypeId: "minecraftstorymode:dark_chiseled_quartz", relativePosition: new Vector3(-1 + offsetX, 3, 0) },
                    { blockTypeId: "minecraftstorymode:dark_chiseled_quartz", relativePosition: new Vector3(2 + offsetX, 4, 0) },
                    { blockTypeId: "minecraftstorymode:dark_chiseled_quartz", relativePosition: new Vector3(-1 + offsetX, 4, 0) },

                    // Outer layer block typeIds
                    { blockTypeId: "minecraft:gold_block", relativePosition: new Vector3(-1 + offsetX, 1, 0) },
                    { blockTypeId: "minecraft:gold_block", relativePosition: new Vector3(2 + offsetX, 1, 0) },
                    { blockTypeId: "minecraft:gold_block", relativePosition: new Vector3(0 + offsetX, 6, 0) },
                    { blockTypeId: "minecraft:gold_block", relativePosition: new Vector3(1 + offsetX, 6, 0) },
                    { blockTypeId: "minecraft:gold_block", relativePosition: new Vector3(-2 + offsetX, 2, 0) },
                    { blockTypeId: "minecraft:gold_block", relativePosition: new Vector3(3 + offsetX, 2, 0) },
                    { blockTypeId: "minecraft:gold_block", relativePosition: new Vector3(-2 + offsetX, 3, 0) },
                    { blockTypeId: "minecraft:gold_block", relativePosition: new Vector3(3 + offsetX, 3, 0) },
                    { blockTypeId: "minecraft:gold_block", relativePosition: new Vector3(-2 + offsetX, 4, 0) },
                    { blockTypeId: "minecraft:gold_block", relativePosition: new Vector3(3 + offsetX, 4, 0) },
                ];
            }
        }
    ]
];
// #endregion

///////////////////////////////////////////Magma Golem Script///////////////////////////////////////////////
/**
* script is created by @finnafinest_
* A script that summons entity when placing blocks like iron golem.
*/


const head = 'minecraft:lit_pumpkin',
    center = "minecraft:magma",
    east = "minecraft:magma",
    west = "minecraft:magma",
    bottom = "minecraft:magma",
    north = "minecraft:magma",
    south = "minecraft:magma";

world.afterEvents.playerPlaceBlock.subscribe((event) => {
    const { block, player } = event,
        blockHead = event.block

    if (blockHead.typeId === head) {
        const blockCenter = block.below(),
            blockWest = blockCenter.west(),
            blockEast = blockCenter.east(),
            blockBelow = blockCenter.below(),
            blockNorth = blockCenter.north(),
            blockSouth = blockCenter.south();

        if (blockCenter.typeId == center && blockBelow.typeId == bottom) {
            const East2West = blockEast.typeId === east && blockWest.typeId === west,
                North2South = blockNorth.typeId === north && blockSouth.typeId === south;

            if (East2West || North2South) {
                const air = BlockPermutation.resolve('minecraft:air');
                blockHead.setPermutation(air);
                blockCenter.setPermutation(air)
                blockBelow.setPermutation(air);

                if (East2West) {
                    blockEast.setPermutation(air);
                    blockWest.setPermutation(air);
                } else {
                    blockNorth.setPermutation(air);
                    blockSouth.setPermutation(air);
                };
                system.run(() => {
                    player.dimension.spawnEntity("minecraftstorymode:magma_golem", blockBelow.location);
                });
            };
        };
    };
});
///////////////////////////////////////////////Wither Storm Script//////////////////////////////////////////////////////////









world.afterEvents.playerPlaceBlock.subscribe(e => {
    if (e.block.typeId !== "minecraft:wither_skeleton_skull") return;
    const { block, player } = e

    let placedBlockBelow = e.block.below();

    function checkForWither(center_block) {
        // Check for skulls and soul sand in East-West alignment
        let middleSkull = center_block.above()?.typeId === "minecraft:wither_skeleton_skull";
        let westSkull = center_block.west()?.above()?.typeId === "minecraft:wither_skeleton_skull";
        let eastSkull = center_block.east()?.above()?.typeId === "minecraft:wither_skeleton_skull";
        let westSoulSand = center_block.west()?.typeId === "minecraft:soul_sand";
        let eastSoulSand = center_block.east()?.typeId === "minecraft:soul_sand";

        // Check for skulls and soul sand in North-South alignment
        let northSkull = center_block.north()?.above()?.typeId === "minecraft:wither_skeleton_skull";
        let southSkull = center_block.south()?.above()?.typeId === "minecraft:wither_skeleton_skull";
        let northSoulSand = center_block.north()?.typeId === "minecraft:soul_sand";
        let southSoulSand = center_block.south()?.typeId === "minecraft:soul_sand";

        // Check the center and below blocks
        let centerSoulSand = center_block.typeId === "minecraft:command_block" || center_block.typeId === "decayed:command_block";
        let belowSoulSand = center_block.below()?.typeId === "minecraft:soul_sand";

        const spawnLoc = center_block.below().location;

        // Define the air permutation to replace blocks
        const air = BlockPermutation.resolve("minecraft:air");

        function removeBlocksEastWest() {
            try {
                center_block.setPermutation(air);
                center_block.below()?.setPermutation(air);
                center_block.above()?.setPermutation(air);
                center_block.west()?.setPermutation(air);
                center_block.west()?.below()?.setPermutation(air);
                center_block.west()?.above()?.setPermutation(air);
                center_block.east()?.setPermutation(air);
                center_block.east()?.below()?.setPermutation(air);
                center_block.east()?.above()?.setPermutation(air);
            } catch (error) {
                console.error("Error clearing blocks (East-West):", error);
            }
        }

        function removeBlocksNorthSouth() {
            try {
                center_block.setPermutation(air);
                center_block.below()?.setPermutation(air);
                center_block.above()?.setPermutation(air);
                center_block.north()?.setPermutation(air);
                center_block.north()?.below()?.setPermutation(air);
                center_block.north()?.above()?.setPermutation(air);
                center_block.south()?.setPermutation(air);
                center_block.south()?.below()?.setPermutation(air);
                center_block.south()?.above()?.setPermutation(air);
            } catch (error) {
                console.error("Error clearing blocks (North-South):", error);
            }
        }

        // East-West alignment check
        if (centerSoulSand && belowSoulSand && middleSkull && westSkull && eastSkull && westSoulSand && eastSoulSand) {
            const entity = block.dimension.spawnEntity("decayed:commanded_wither", spawnLoc);
            entity.teleport(entity.location, { facingLocation: player.location });
            removeBlocksEastWest();
            entity.dimension.createExplosion(entity.location, 4);
            return true;
        }
        // North-South alignment check
        if (centerSoulSand && belowSoulSand && middleSkull && northSkull && southSkull && northSoulSand && southSoulSand) {
            const entity = block.dimension.spawnEntity("decayed:commanded_wither", spawnLoc);
            entity.teleport(entity.location, { facingLocation: player.location });
            removeBlocksNorthSouth();
            entity.dimension.createExplosion(entity.location, 4);
            return true;
        }

        return false;
    }

    // Check the current block below for the pattern
    if (checkForWither(placedBlockBelow)) return;

    // Check around the placed block (West, East, North, South)
    let westBlock = e.block.west()?.below();
    if (westBlock && checkForWither(westBlock)) return;

    let eastBlock = e.block.east()?.below();
    if (eastBlock && checkForWither(eastBlock)) return;

    let northBlock = e.block.north()?.below();
    if (northBlock && checkForWither(northBlock)) return;

    let southBlock = e.block.south()?.below();
    if (southBlock && checkForWither(southBlock)) return;
});