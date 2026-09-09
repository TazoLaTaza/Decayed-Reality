import {
    BlockComponentRegistry,
    Block,
    PlayerBreakBlockBeforeEvent,
    system, VanillaEntityIdentifier,
    world, GameMode, Vector3
} from "@minecraft/server"
import { WitherStormModConstants } from "../Constants"
import { itemDurabilityDecrease, offsetLocation, rangeValue } from "../exports"

const pulseSound = (block: Block) => block.dimension.playSound("block.fbomb.pulse", block.location, { volume: 0.5 })
const getKey = (id: string, loc: Vector3): string => {
    const key = `${id}:${loc.x},${loc.y},${loc.z}`
    return key
}

type SystemNumber = number & { readonly __brand: "SystemNumber" }
const formidibombParticles = new Map<string, SystemNumber>()

system.runInterval(() =>
    world.getAllPlayers().forEach(player => {
        if (player.getGameMode() === GameMode.Creative) return
        const pLoc = player.location
        pLoc.x += 0.5
        pLoc.z += 0.5
        const inventory = player.getComponent("inventory")!.container
        for (let i = 0; i < inventory.size; i++) {
            const item = inventory.getItem(i)
            if (!item) continue

            const itemId = item.typeId
            if (itemId !== `${WitherStormModConstants.MOD_ID}:formidibomb`) continue

            const newItem = itemDurabilityDecrease(item, player)
            const durability = item.getComponent("durability")
            const detonate = durability!.maxDurability - durability!.damage
            const guiText = "description.formidibomb.fuse"
            item.setLore([{ translate: guiText, with: [detonate.toString()] }])
            inventory.setItem(i, newItem)
            if (detonate < 150) {
                const tnt = player.dimension.spawnEntity(itemId as VanillaEntityIdentifier, pLoc)
                tnt.applyImpulse({ x: rangeValue(-0.1, 0.1), y: 0.2, z: rangeValue(-0.1, 0.1) })
                inventory.setItem(i, undefined)
            }
        }
    }), 20
)

export function registerFormidibomb(registry: BlockComponentRegistry) {
    registry.registerCustomComponent(`${WitherStormModConstants.MOD_ID}:interactable`, {})
    registry.registerCustomComponent(`${WitherStormModConstants.MOD_ID}:formidibomb_pulse`, {
        onPlace: ({ block }) => {
            pulseSound(block)
            const { dimension: { id }, location } = block
            const key = getKey(id, location)
            const particle = system.runInterval(() => {
                block.dimension.spawnParticle(`${WitherStormModConstants.MOD_ID}:formidibomb`, offsetLocation(location, 0.5, 0, 0.5))
            }, 5) as SystemNumber
            formidibombParticles.set(key, particle)
            system.runTimeout(() => {
                if (formidibombParticles.get(key) === particle) {
                    system.clearRun(particle)
                    formidibombParticles.delete(key)
                }
            }, 200)
        },
        onTick: ({ block }) => {
            pulseSound(block)
            const { dimension: { id }, location } = block
            const key = getKey(id, location)
            if (formidibombParticles.has(key))
                system.clearRun(formidibombParticles.get(key) as SystemNumber)

            const particle = system.runInterval(() => {
                block.dimension.spawnParticle(`${WitherStormModConstants.MOD_ID}:formidibomb`, offsetLocation(location, 0.5, 0, 0.5))
            }, 10) as SystemNumber
            formidibombParticles.set(key, particle)
        },
        onBreak: ({ block }) => {
            const { dimension: { id }, location } = block
            const key = getKey(id, location)
            const particle = formidibombParticles.get(key)
            if (particle !== undefined) {
                system.clearRun(particle)
                formidibombParticles.delete(key)
            }
            block.dimension.runCommand("stopsound @p block.fbomb.pulse")
        }
    })
}