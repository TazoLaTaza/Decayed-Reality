import {
    world, system, Player, EntityDamageCause
} from "@minecraft/server"
import { WitherStormModConstants } from "../Constants"
import type {
    Entity, Vector3, VanillaEntityIdentifier
} from "@minecraft/server"
import {
    vectorLibrary, pullEntityWithVelocity, getNearestEntity, dimensions, rangeValue,
    getProperty,
    setProperty
} from "../exports"
import { WitherStormModConfig } from "../config"

export function hurtCancel(damagingEntity: Entity, hurtEntity: Entity): boolean {
    if (!hurtEntity?.isValid || !damagingEntity?.isValid) return false
    let toCancel = false
    if (hurtEntity.typeId !== WitherStormModConstants.MOD_ID + ":withered_symbiont") return toCancel

    const atLoc = damagingEntity.location
    const hViewDir = hurtEntity.getViewDirection()
    const huLoc = hurtEntity.location

    const toAttacker: Vector3 = {
        x: atLoc.x - huLoc.x,
        y: 0,
        z: atLoc.z - huLoc.z
    }

    const dirToAttacker = vectorLibrary.normalize(toAttacker)
    const vector = vectorLibrary.dot(hViewDir, dirToAttacker)

    if (vector >= -0.1) toCancel = true

    return toCancel
}

export async function tentacleSpikeSpawn(hitEntity: Entity, attackingEntity: Entity, location: Vector3 | undefined, quantity: number, radius: number): Promise<boolean> {
    if (!hitEntity?.isValid) return false
    let promise = false
    const hLoc: Vector3 = location ?? hitEntity.location

    for (let i = 0; i < quantity; i++) {
        if (!hitEntity.isValid) continue

        const sinCos = (mathType: "sin" | "cos" = "sin"): number => {
            const degree = i * Math.PI * 2 / quantity
            let result = Math.sin(degree)
            if (mathType === "cos") result = Math.cos(degree)

            return result * radius
        }
        const spikeVector: Vector3 = {
            x: hLoc.x + sinCos("cos"),
            y: hLoc.y,
            z: hLoc.z + sinCos()
        }
        const topBlock = hitEntity.dimension.getTopmostBlock(spikeVector, spikeVector.y)
        spikeVector.y = topBlock ? topBlock.location.y + 1 : spikeVector.y

        if (spikeVector.y < hLoc.y - 2 || spikeVector.y > hLoc.y + 2) continue

        const tentacleSpike = hitEntity.dimension.spawnEntity(WitherStormModConstants.MOD_ID + ":tentacle_spike" as VanillaEntityIdentifier, spikeVector)

        tentacleSpike.dimension.getEntities({ location: tentacleSpike.location, maxDistance: 1.6 })
            .filter(entity => entity !== attackingEntity)
            .forEach(entity =>
                entity.applyDamage(7, { cause: EntityDamageCause.magic, damagingEntity: attackingEntity })
            )

        if (i !== quantity - 1) await system.waitTicks(1)
        else promise = true
    }
    return promise
}

// 1. Damage negation (cancel frontal attack damage)
world.beforeEvents.entityHurt.subscribe(data => {
    const { damageSource, hurtEntity } = data
    const { damagingEntity } = damageSource

    if (!hurtEntity?.isValid || !damagingEntity?.isValid) return
    if (hurtEntity.typeId !== WitherStormModConstants.MOD_ID + ":withered_symbiont") return

    const cancel = hurtCancel(damagingEntity, hurtEntity)
    data.cancel = cancel
})

// 2. Knockback / explosion counters & tentacle spike spawn
world.afterEvents.entityHurt.subscribe(({ damageSource: { cause, damagingEntity }, hurtEntity }) => {
    const hurtId = hurtEntity.typeId
    if (hurtId !== WitherStormModConstants.MOD_ID + ":withered_symbiont") return
    if (!hurtEntity.isValid) return

    const health = hurtEntity.getComponent("health")
    if (!health) return

    if (getProperty(hurtEntity, "is_using_leap_spell") || cause === "void") return
    if (health.currentValue <= 1) {
        hurtEntity.clearDynamicProperties()
        return
    }

    if (cause === EntityDamageCause.entityExplosion || hurtEntity.hasComponent("is_stunned")) {
        if (getProperty(hurtEntity, "get_up")) return
        setProperty(hurtEntity, "get_up", true)
        hurtEntity.playAnimation("animation.withered_symbiont.casting", { blendOutTime: 2 })
        system.runTimeout(() => {
            if (!hurtEntity?.isValid) return
            if (health.currentValue <= 1) return
            hurtEntity.clearDynamicProperties()
            hurtEntity.triggerEvent("melee")
        }, 16)
    } else {
        const damagerLoc = damagingEntity?.location
        const hurtLoc = hurtEntity.location
        const getEntityBlock = (entity: Entity | undefined, location: Vector3 | undefined): number => {
            if (!entity?.isValid || !location) return 0
            const topBlock = entity.dimension.getTopmostBlock(location, location.y)
            return topBlock ? topBlock.location.y + 1 : (location.y + 1)
        }
        let blockLoc = getEntityBlock(damagingEntity, damagerLoc)

        if (!damagingEntity || !damagingEntity?.isValid) {
            blockLoc = getEntityBlock(hurtEntity, hurtLoc)
        }

        const asyncFunction = async () => {
            await system.waitTicks(1)
            if (!hurtEntity?.isValid || !damagingEntity?.isValid || !damagerLoc) return
            const damagerTP = {
                x: damagerLoc.x,
                y: blockLoc,
                z: damagerLoc.z
            }
            const pullStrength = getNearestEntity(hurtEntity, damagingEntity) / 9
            pullEntityWithVelocity(hurtEntity, damagerTP, pullStrength, 2.5)
            if (hurtEntity.hasComponent("is_saddled") && !hurtEntity.hasComponent("is_stunned")) {
                hurtEntity.triggerEvent("melee")
            }

            let flame: number | undefined = undefined
            try {
                const healthVal = hurtEntity.getComponent("health")?.currentValue ?? 0
                if (healthVal <= 30 && healthVal > 0) {
                    flame = system.runInterval(() => {
                        if (hurtEntity?.isValid) {
                            hurtEntity.dimension.spawnParticle("minecraft:basic_flame_particle", hurtEntity.location)
                        }
                    }, 2)
                }

                await system.waitTicks(26)
                if (!hurtEntity?.isValid) return

                hurtEntity.teleport(damagerTP)
                let expRange = 1.6
                const currentHealthVal = hurtEntity.getComponent("health")?.currentValue ?? 0
                if (currentHealthVal <= 30) {
                    expRange = 2.4
                    if (flame !== undefined) {
                        system.clearRun(flame)
                        flame = undefined
                    }
                }
                hurtEntity.dimension.createExplosion(damagerTP, expRange)
            } finally {
                if (flame !== undefined) {
                    system.clearRun(flame)
                    flame = undefined
                }
            }
        }
        asyncFunction()
    }
})

// Symbiont knockback on attack
world.afterEvents.entityHurt.subscribe(({ damageSource: { cause, damagingEntity }, hurtEntity }) => {
    if (damagingEntity?.typeId === WitherStormModConstants.MOD_ID + ":withered_symbiont") {
        if (cause !== EntityDamageCause.entityAttack) return
        hurtEntity.applyKnockback({ x: 0, z: 0 }, 1)
    }
})

// 3. Leap Spell loop
world.afterEvents.dataDrivenEntityTrigger.subscribe(async ({ entity, eventId }) => {
    if (!entity.isValid) return
    const { typeId, location, dimension } = entity
    if (typeId !== WitherStormModConstants.MOD_ID + ":withered_symbiont") return

    if (eventId === "leap_spell") {
        setProperty(entity, "is_using_leap_spell", true)
        const health = entity.getComponent("health")
        if (!health || health.currentValue <= 1) return

        let chance = 1
        const player = entity.target instanceof Player ? entity.target : dimension.getPlayers({ location: location })
            .find(p => entity.target === p)

        if (!player || !player.isValid) return

        let flame: number | undefined = undefined;

        try {
            while (chance > 0.4) {
                if (!entity?.isValid || !player?.isValid) break
                chance = Math.random()
                const firstTicks = health.currentValue <= 30 ? 25 : 40
                await system.waitTicks(firstTicks)
                if (!entity?.isValid || !player?.isValid) break

                const symbiontGetBlock = dimension.getTopmostBlock(location, location.y)
                if (!symbiontGetBlock) continue
                const blockTag = symbiontGetBlock.getTags()

                const pLoc = player.location
                if (!pLoc || isNaN(pLoc.x) || isNaN(pLoc.y) || isNaN(pLoc.z)) continue
                const topmost = player.dimension.getTopmostBlock(pLoc, pLoc.y)
                const topmostY = topmost?.location.y
                if (topmostY === undefined || isNaN(topmostY)) continue
                const blockLoc = topmostY + 1
                const playerTP: Vector3 = {
                    x: pLoc.x,
                    y: blockLoc,
                    z: pLoc.z
                }

                const blockId = symbiontGetBlock.typeId
                let blockSound: string = "stone"

                if ((blockTag.includes("dirt") || blockTag.includes("gravel")) && !blockId.startsWith("minecraft:grass"))
                    blockSound = "gravel"
                else if (blockId.startsWith("minecraft:grass"))
                    blockSound = "grass"
                else if (blockTag.includes("pumpkin") || blockTag.includes("wood"))
                    blockSound = "wood"
                else if (blockId === "minecraft:snow" || blockTag.includes("snow"))
                    blockSound = "snow"
                else if (blockTag.includes("stone"))
                    blockSound = "stone"
                else if (blockTag.includes("sand"))
                    blockSound = "sand"

                let soundId = `dig.${blockSound}`

                if (blockTag.includes("metal"))
                    soundId = "break.iron"
                else if (blockId.includes("glass") || blockId.endsWith("ice"))
                    soundId = "random.glass"

                try {
                    player.playSound(soundId)
                } catch (error) { }

                const pullStrength = getNearestEntity(entity, player) / 9
                pullEntityWithVelocity(entity, playerTP, pullStrength, 2.5)
                if (health.currentValue <= 1) break
                if (chance <= 0.4)
                    entity.triggerEvent("melee")

                if (health.currentValue <= 30) {
                    if (flame !== undefined) {
                        system.clearRun(flame)
                    }
                    flame = system.runInterval(() => {
                        if (entity?.isValid) {
                            dimension.spawnParticle("minecraft:basic_flame_particle", entity.location)
                        }
                    }, 2)
                }

                await system.waitTicks(26)
                if (!entity?.isValid || !player?.isValid) break

                entity.teleport(playerTP)
                let expRange = 1.6
                if (health.currentValue <= 30) {
                    expRange *= 1.5
                    if (flame !== undefined) {
                        system.clearRun(flame)
                        flame = undefined
                    }
                }
                entity.dimension.createExplosion(playerTP, expRange)
                if (health.currentValue <= 1 ||
                    getProperty(entity, "is_using_leap_spell")) break
            }
        } finally {
            if (flame !== undefined) {
                system.clearRun(flame)
                flame = undefined
            }
        }
    } else {
        setProperty(entity, "is_using_leap_spell", undefined)
    }
})

// On entity spawn
world.afterEvents.entitySpawn.subscribe(({ entity }) => {
    if (!entity.isValid) return
    if (entity.typeId === WitherStormModConstants.MOD_ID + ":withered_symbiont") {
        if (WitherStormModConfig.witheredSymbiontInvulnerability) return
        else entity.setProperty(WitherStormModConstants.MOD_ID + ":invulnerability", false)
    }
})
