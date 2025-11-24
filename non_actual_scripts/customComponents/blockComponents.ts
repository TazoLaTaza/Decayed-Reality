import { world, BlockCustomComponent } from "@minecraft/server"
import { jukeboxManager } from "../jukebox/jukeboxManager"

interface BlockComponents {
    id: string,
    data: BlockCustomComponent
}
const blockComponents: BlockComponents[] = [
    {
        id: "moremusicdiscs:jukebox",
        data: {
            onPlayerInteract: data => {
                jukeboxManager.interactWithJukebox(data.block, data.player)
            },
            onPlayerDestroy: data => {
                jukeboxManager.breakJukebox(data)
            }
            //onPlace: data => { }
        }
    },
    {
        id: "decayed:fire",
        data: {
            onTick: data => {
                const entities = data.block.dimension.getEntitiesAtBlockLocation(data.block.location)

                entities.forEach(entity => {
                    if (entity.typeId === "minecraft:item") {
                        const itemId = entity.getComponent("item").itemStack.typeId
                        if (itemId.includes("ancient_debris") ||
                            itemId.includes("netherite")) return // Items that can't be removed by fire

                        entity.remove()
                        return
                    }
                    entity.setOnFire(7)
                })
            }
        }
    }
]

world.beforeEvents.worldInitialize.subscribe((data) => {
    for (const comp of blockComponents) {
        data.blockComponentRegistry.registerCustomComponent(comp.id, comp.data)
    }
})