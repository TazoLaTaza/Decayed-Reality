import {
    world, system, Player, GameMode, EquipmentSlot, ItemStack
} from "@minecraft/server"
import { WitherStormModConstants } from "../Constants"
import {
    Entity, Vector3, VanillaEntityIdentifier
} from "@minecraft/server"
import {
    playSound, rangeValue, itemDurabilityDecrease,
    isWitherStorm
} from "../exports"
import { offsetView } from "./WitherStormHead"

// 1. Deflection logic (hitting projectile with a sword deflects it)
world.afterEvents.entityHitEntity.subscribe(({ damagingEntity, hitEntity }) => {
    if (!damagingEntity?.isValid || !hitEntity.isValid || !(damagingEntity instanceof Player)) return

    const equippable = damagingEntity.getComponent("equippable")
    if (!equippable) return
    const itemMain = equippable.getEquipmentSlot(EquipmentSlot.Mainhand)
    const itemStack = itemMain?.getItem()
    if (!itemMain || !itemStack) return

    if (hitEntity.typeId.includes("flaming_wither_skull") && itemStack.hasTag("minecraft:is_sword")) {
        const durComp = itemStack.getComponent("durability")
        if (!durComp) return
        const durability = durComp.maxDurability + 1
        if (isNaN(durability)) return
        const skull = hitEntity
        const projComp = skull.getComponent("projectile")
        if (!projComp) return
        if (projComp.owner === damagingEntity) return

        const inventoryComp = damagingEntity.getComponent("inventory")
        if (!inventoryComp) return
        const inv = inventoryComp.container
        if (!inv) return

        const durDiv = ["diamond", "netherite", "iron"].some(tier => itemStack.hasTag(`minecraft:${tier}_tier`)) ? rangeValue(2, itemStack.hasTag("minecraft:iron_tier") ? 3 : 5) : 1

        const newItem = itemDurabilityDecrease(itemStack, damagingEntity, durability / durDiv)
        inv.setItem(damagingEntity.selectedSlotIndex, newItem)

        projComp.owner = damagingEntity
        const viewDir = damagingEntity.getViewDirection()
        projComp.shoot(viewDir)
    }
})

// 2. Owner synchronization on spawn & sound
world.afterEvents.entitySpawn.subscribe(({ entity, cause }) => {
    if (!entity.isValid) return
    const { dimension, location, typeId } = entity

    if (cause === "Event") {
        const sound = typeId.startsWith(WitherStormModConstants.MOD_ID + ":wither_skull") ? "wither" : typeId.endsWith("fireball") ? "blaze" : undefined
        if (!sound) return

        if (sound === "wither") dimension.spawnParticle(WitherStormModConstants.MOD_ID + ":smoke", location)
        playSound(dimension, location, 70, `mob.${sound}.shoot`, 0.4)
    }

    if (typeId === "minecraft:ender_pearl") {
        const projComp = entity.getComponent("projectile")
        if (!projComp) return
        const owner = projComp.owner

        if (!owner) {
            const velocity = entity.getVelocity()
            entity.remove()
            for (const key of Object.keys(velocity) as (keyof Vector3)[]) {
                location[key] -= velocity[key]
                velocity[key] /= 7
            }

            const item = dimension.spawnItem(new ItemStack(typeId), location)
            item.applyImpulse(velocity)
        }
    }

    if (typeId === WitherStormModConstants.MOD_ID + ":flaming_wither_skull") {
        const ids = [
            "_storm",
            "ed_symbiont",
            "_storm_head",
            "_dragon"
        ] as const
        const shooter = dimension.getEntities({ location: location, maxDistance: 24 })
            .find(({ typeId }) =>
                ids.some(id => typeId === `witherstormmod:wither${id}`)
            )

        if (!shooter) return

        let toPlaySound = false
        let toPlayAnimation = false
        if (shooter.typeId === WitherStormModConstants.MOD_ID + ":wither_storm") {
            if ((shooter.getComponent("variant")?.value ?? 0) < 4) {
                toPlaySound = true
            } else {
                toPlayAnimation = true
            }
        } else if (shooter.typeId === WitherStormModConstants.MOD_ID + ":withered_symbiont") {
            toPlaySound = true
        } else {
            toPlayAnimation = true
            if (!shooter) return

            if (!isWitherStorm(shooter)) entity.teleport(shooter.getHeadLocation())

            const projComp = entity.getComponent("projectile")
            if (!projComp) return
            projComp.owner = shooter
            const speedMulti = 0.85
            let shoot: Vector3

            const viewDir = shooter.getViewDirection()
            shoot = {
                x: viewDir.x * speedMulti,
                y: viewDir.y * speedMulti,
                z: viewDir.z * speedMulti
            }

            projComp.shoot(shoot)
        }

        if (toPlaySound) playSound(shooter.dimension, shooter.location, 70, "mob.commanded_wither.shoot", 0.9)
        if (toPlayAnimation) shooter.playAnimation("animation.wither_storm_head.roar")
    }

    if (typeId === WitherStormModConstants.MOD_ID + ":blue_flaming_wither_skull") {
        const shooter = dimension.getEntities({ location: location, maxDistance: 3 })
            .find(e => e.typeId === WitherStormModConstants.MOD_ID + ":commanded_wither_head" || e.typeId == "minecraft:ender_dragon")

        if (!shooter) return

        entity.teleport(shooter.getHeadLocation())

        const projComp = entity.getComponent("projectile")
        if (!projComp) return
        projComp.owner = shooter
        const speedMulti = 0.6
        let shoot: Vector3

        if (shooter.typeId === WitherStormModConstants.MOD_ID + ":commanded_wither_head") {
            shooter.playAnimation("animation.wither_storm_head.hurt_shot")

            const viewDir = shooter.getViewDirection()
            shoot = {
                x: viewDir.x * speedMulti,
                y: viewDir.y * speedMulti,
                z: viewDir.z * speedMulti
            }
        } else {
            if (!entity.hasComponent("is_sheared")) return
            const angle = Math.random() * Math.PI * 2
            shoot = {
                x: Math.cos(angle) * speedMulti,
                y: -45 * Math.PI / 180 * speedMulti,
                z: Math.sin(angle) * speedMulti
            }
        }

        projComp.shoot(shoot)
    }
})

// 3. Blue skull shoot & owner sync on trigger
world.afterEvents.dataDrivenEntityTrigger.subscribe(({ entity, eventId }) => {
    if (!entity.isValid) return
    const { typeId, location } = entity

    if (typeId === WitherStormModConstants.MOD_ID + ":flaming_wither_skull") {
        const shooter = entity.dimension.getEntities({ location: location, maxDistance: 24 })
            .find(e => e.typeId == "minecraft:ender_dragon")
        if (!shooter) return

        if (!isWitherStorm(shooter)) entity.teleport(shooter.getHeadLocation())

        const projComp = entity.getComponent("projectile")
        if (!projComp) return
        projComp.owner = shooter
        const speedMulti = 0.85
        let shoot: Vector3

        if (!isWitherStorm(shooter)) {

            const viewDir = offsetView(shooter, -7)
            shoot = {
                x: viewDir.x * speedMulti,
                y: viewDir.y * speedMulti,
                z: viewDir.z * speedMulti
            }
        } else {
            const angle = Math.random() * Math.PI * 4
            shoot = {
                x: Math.cos(angle) * 0.75,
                y: -45 * Math.PI / 180 * 0.75,
                z: Math.sin(angle) * 0.75
            }
        }

        projComp.shoot(shoot)
    }

    if (typeId === WitherStormModConstants.MOD_ID + ":blue_flaming_wither_skull") {
        const shooter = entity.dimension.getEntities({ location: entity.location, maxDistance: 3 })
            .find(e => e.typeId === WitherStormModConstants.MOD_ID + ":commanded_wither_head" && e.getComponent("variant")?.value == 2 || e.typeId == "minecraft:ender_dragon")

        if (!shooter) return

        entity.teleport(shooter.getHeadLocation(), { keepVelocity: false })

        const projComp = entity.getComponent("projectile")
        if (!projComp) return
        projComp.owner = shooter
        const speedMulti = 0.65
        let shoot: Vector3

        if (shooter.typeId === WitherStormModConstants.MOD_ID + ":commanded_wither_head") {
            shooter.playAnimation("animation.wither_storm_head.hurt_shot")

            const viewDir = shooter.getViewDirection()
            shoot = {
                x: viewDir.x * speedMulti,
                y: viewDir.y * speedMulti,
                z: viewDir.z * speedMulti
            }
        } else {
            if (!entity.hasComponent("is_sheared")) return
            const angle = Math.random() * Math.PI * 2
            shoot = {
                x: Math.cos(angle) * speedMulti,
                y: -45 * Math.PI / 180 * speedMulti,
                z: Math.sin(angle) * speedMulti
            }
        }

        projComp.shoot(shoot)
    }
})

// 4. Raycast entity removal owner sync
world.beforeEvents.entityRemove.subscribe(({ removedEntity }) => {
    if (removedEntity.typeId !== "misc:raycast") return

    const viewDir = removedEntity.getVelocity()
    const { location, dimension } = removedEntity

    const [stormHead] = dimension.getEntities({
        families: ["wither_storm_head"],
        location: location,
        closest: 1
    })

    if (!stormHead) return

    system.runTimeout(() => {
        if (!stormHead?.isValid) return
        const [entity] = dimension.getEntities({
            type: WitherStormModConstants.MOD_ID + ":blue_flaming_wither_skull",
            location: location,
            closest: 1,
            maxDistance: 12
        })
        if (!entity?.isValid || entity.hasComponent("is_sheared")) return

        const projComp = entity.getComponent("projectile")
        if (!projComp) return

        const speedMulti = 0.6
        const shoot: Vector3 = {
            x: viewDir.x * speedMulti,
            y: viewDir.y * speedMulti,
            z: viewDir.z * speedMulti
        }
        projComp.owner = stormHead
        projComp.shoot(shoot)
    }, 4)
})

// 5. Skull block/entity explosion events
world.afterEvents.projectileHitBlock.subscribe(({ projectile }) => {
    if (projectile?.isValid && projectile.typeId.includes("flaming_wither_skull")) {
        projectile.triggerEvent("minecraft:explode")
    }
})

// Explosion impact camerashake/sound
world.beforeEvents.explosion.subscribe(({ source }) => {
    if (!source) return

    const { dimension, location, typeId } = source
    if (typeId.includes("flaming_wither_skull")) {
        const command = `execute positioned ${location.x} ${location.y} ${location.z} run camerashake add @a[r=64] 0.01 `
        system.run(() => {
            for (let i = 1; i < 2; i += 2 / 15) {
                dimension.runCommand(command + `${i.toFixed(2)} positional`)
            }
            dimension.playSound("random.flaming_skull.explode_impact", location, { volume: 2 })
        })
    }
})
