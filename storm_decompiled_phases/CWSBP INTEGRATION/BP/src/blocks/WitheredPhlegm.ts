import { Player, system, VanillaEntityIdentifier, world, DimensionLocation, ItemStack } from "@minecraft/server"
import { WitherStormModConstants } from "../Constants"
import { alignToMiddle, dimensions, distance, findNearestBlock, getProperty, playSound, pullEntityWithVelocity, rangeValue, setProperty } from "../exports"
import { bowels_general } from "../lootTables/bowels_general"
import { clamp } from "../entities/BlockCluster"

const { afterEvents } = world
afterEvents.entityContainerOpened.subscribe(({ entity, openSource }) => {
    if (!(openSource.entity instanceof Player) || entity.typeId != "misc:phlegm_container") return
    playSound(entity.dimension, entity.location, 16, "withered_phlegm_block.open")
})
afterEvents.entityContainerClosed.subscribe(({ entity, closeSource }) => {
    if (!(closeSource.entity instanceof Player) || entity.typeId != "misc:phlegm_container") return
    playSound(entity.dimension, entity.location, 16, "withered_phlegm_block.close")
})

afterEvents.playerPlaceBlock.subscribe(({ block }) => {
    if (block.typeId != WitherStormModConstants.MOD_ID + ":withered_phlegm_block") return
    block.dimension.spawnEntity("misc:phlegm_container" as VanillaEntityIdentifier, alignToMiddle(block.location))
})
afterEvents.entitySpawn.subscribe(({ entity, cause }) => {
    if (entity.typeId != "misc:phlegm_container" || cause != "Event") return
    for (let i = 0; i < 25; i++) {
        if (getProperty(entity, "has_generated_loot")) break
        const itemName = `${bowels_general[Math.floor(rangeValue(0, bowels_general.length))]}`
        if (Math.random() < 0.4) entity.getComponent("inventory")?.container.setItem(i, new ItemStack(itemName, clamp(Math.floor(rangeValue(1, 8)), 1, new ItemStack(itemName).maxAmount)))
        
        if (i >= 24) setProperty(entity, "has_generated_loot", true)
    }
})
system.runInterval(() => {
    for (const dimension of dimensions) {
        for (const entity of dimension.getEntities({ type: "misc:phlegm_container" })) {
            const block = entity.dimension.getBlock(entity.location);

            if (block?.typeId !== WitherStormModConstants.MOD_ID + ":withered_phlegm_block") {
                entity.triggerEvent("despawn");
                continue;
            }

            if (entity.nameTag !== "Withered Phlegm Block") entity.nameTag = "Withered Phlegm Block";

            const player = dimension.getPlayers({location: entity.location, maxDistance: 4, closest: 1 })[0];

            if (player) {
                entity.triggerEvent(player.isSneaking ? "enable_hitbox" : "disable_hitbox");
            }
        }

        for (const player of dimension.getPlayers()) {
            const nearestBeacon = findNearestBlock(dimension, player.location, 4, WitherStormModConstants.MOD_ID + ":super_beacon");

            if (!nearestBeacon) continue;

            const location = alignToMiddle(nearestBeacon.location);

            if (dimension.getEntities({location, type: "misc:crystal", closest: 1, maxDistance: 0 }).length === 0) {
                dimension.spawnEntity("misc:crystal" as VanillaEntityIdentifier, location);
            }
        }
    }
});

system.beforeEvents.startup.subscribe(({ blockComponentRegistry }) => {
    blockComponentRegistry.registerCustomComponent("witherstormmod:withered_phlegm_block", {
        onTick: ({ block }) => {
            if (!block.dimension.isChunkLoaded(block.location) || block.dimension.getPlayers({ location: block.location, maxDistance: 16 }).length < 1) return;

            const center = alignToMiddle(block.location);

            let phlegmContainer = block.dimension.getEntities({ type: "misc:phlegm_container", location: center, closest: 1, maxDistance: 0 });

            if (phlegmContainer.length < 1) {
                block.dimension.spawnEntity("misc:phlegm_container" as VanillaEntityIdentifier, center, { spawnEvent: "naturally_generated" });

                phlegmContainer = block.dimension.getEntities({type: "misc:phlegm_container", location: center, closest: 1, maxDistance: 0 });
            }

            const container = phlegmContainer[0];
            if (!container?.isValid) return;

            const inventory = container.getComponent("inventory")?.container;
            if (!inventory) return;

            const items = block.dimension.getEntities({ location: center, maxDistance: 8, minDistance: 0.1, type: "minecraft:item"});

            for (const entity of items) {
                if (!entity.isValid) continue;

                const dx = entity.location.x - center.x;
                const dy = entity.location.y - center.y;
                const dz = entity.location.z - center.z;
                const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);

                if (dist <= 0) continue;

                pullEntityWithVelocity(entity, center, 0.12 / (dist * 0.1), undefined, false);

                if (dist > 1.1) continue;

                const item = entity.getComponent("item")?.itemStack;
                if (!item) continue;

                for (let i = 0; i < 25; i++) {
                    const slot = inventory.getItem(i);

                    if (!slot || (slot.typeId === item.typeId && slot.amount < slot.maxAmount)) {
                        playSound(entity.dimension, entity.location, 16, "random.pop");
                        entity.remove();

                        inventory.setItem(i, slot ? new ItemStack(item.typeId, clamp(slot.amount + item.amount, 0, slot.maxAmount)) : item);

                        break;
                    }
                }
            }
        }
    });
});