import { world, ItemStack } from "@minecraft/server"
import { WitherStormModConstants } from "../Constants"
import type { Vector3, Dimension, Block, BlockPermutation } from "@minecraft/server"

/**
 * Collection of falling block definitions.
 * Each key corresponds to a falling block identifier.
 * 
 * Each falling block object can include:
 * - config: Configuration options for the falling block.
 * - onStartFalling: Callback called when the block starts falling.
 * - onRemove: Callback called when the block is destroyed.
 * - onGround: Callback called when the block is successfully placed.
 */
export type FallingBlocksType = {
    [key: string]: {
        /**
         * Configuration options for the falling block.
         * @property `type` Defines the behavior of the falling block. Valid values: `'default'`, `'powder'`, `'layers'`.  
         * @default 'default'
         * @property `destroyOnFall` If `true`, the block will be destroyed upon falling instead of being placed.  
         * @default false
         * @property `fallingSpeed` Additional falling speed. Must be between `0` and `1`.  
         * @default 0
         * @property `solidBlock` Only used for the `'powder'` type. This block is placed when falling into water.
         * @property `maxLayers` Only used for the `'layers'` type. Sets the maximum number of layers for the block.
         */
        config: {
            type: "default" | "powder" | "layers",
            destroyOnFall?: boolean,
            fallingSpeed: number,
            solidBlock?: BlockPermutation,
            maxLayers?: number
        },
        /**
         * @property Called when a block starts falling.
         * @param dimension - The dimension where the block is falling.
         * @param location - The location of the block.
         */
        onStartFalling?: (dimension: Dimension, location: Vector3) => void, // code
        /**
         * @property Called when the block is destroyed.
         * @param dimension - The dimension where the block is destroyed.
         * @param location - The location of the block where the entity was removed.
         */
        onRemove?: (dimension: Dimension, location: Vector3) => void, // code
        /**
         * @property Called when the block is successfully placed.
         * @param block - The block placed.
         */
        onGround?: (block: Block) => void // code
    }
    // Add more falling blocks here!
}


function dropFallingBlock(blockId: string, dimension: Dimension, location: Vector3): void {
    if (!location) return
    const centerLocation: Vector3 = { x: location.x + 0.5, y: location.y + 0.5, z: location.z + 0.5 }
    if (world.gameRules.doEntityDrops) dimension.spawnItem(new ItemStack(blockId), centerLocation)
    dimension.spawnParticle(`${blockId}.break_particle`, centerLocation)
}

export const FallingBlocks: FallingBlocksType = {
    [WitherStormModConstants.MOD_ID + ":tainted_sand"]: {
        config: {
            type: "default",
            fallingSpeed: 0.15
        },
        onRemove: (dimension, location) => dropFallingBlock(WitherStormModConstants.MOD_ID + ":tainted_sand", dimension, location)
    }
}