import { world, PlayerPlaceBlockAfterEvent } from "@minecraft/server"

world.afterEvents.playerPlaceBlock.subscribe(({ block, dimension }: PlayerPlaceBlockAfterEvent) => {
  if (block.typeId !== "decayed:command_block") return

  try {
    dimension.spawnEntity("decayed:command_block_visuals", block.location)
  } catch (error) {
    console.warn(`[commandBlock.js] Error executing ${error}`)
  }
})
