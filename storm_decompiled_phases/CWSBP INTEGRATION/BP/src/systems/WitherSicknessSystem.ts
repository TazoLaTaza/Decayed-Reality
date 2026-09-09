import { EntityDamageCause, Player, system } from "@minecraft/server";
import { WitherStormModConstants } from "../Constants"
import { dimensions } from "../exports";

system.runInterval(() => {
    dimensions.forEach(dimension => {
        const entities = [
            ...dimension.getPlayers(),
            ...dimension.getEntities({ families: ["mob"] })
        ];

        entities.forEach(entity => {
            if (!entity.isValid) return;
            const id = entity.typeId === "minecraft:player" ? "charged" : "stunned";
            if (entity.typeId == WitherStormModConstants.MOD_ID + ":withered_symbiont") return
            if (entity.hasComponent(`minecraft:is_${id}`)) {
                const { dimension: dim, location } = entity;
                const aabb = entity.getAABB().extent;

                for (const key of ["x", "y", "z"] as const) {
                    location[key] += Math.random() * aabb[key];
                }
                try { dim.spawnParticle(WitherStormModConstants.MOD_ID + ":wither_sickness", location); }
                catch (error) { }
            }
        })
    })
}, 2)