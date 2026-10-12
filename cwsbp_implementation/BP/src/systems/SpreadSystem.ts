import { Block, Dimension, Entity, system, VanillaEntityIdentifier, Vector3 } from "@minecraft/server";
import { WitherStormModConstants } from "../Constants"
import { alignToMiddle, offsetLocation, rangeValue } from "../exports";
import { isNaturalBlock } from "../Utils";
system.afterEvents.scriptEventReceive.subscribe((event) => {
    const entity = event.sourceEntity;
    if (!entity || !entity.isValid) return;
    const dimension = entity.dimension;
    const origin = entity.location;
    if (event.id == WitherStormModConstants.MOD_ID + ":spread") {
        const spreadType = event.message.trim()
        if (!entity || !entity.isValid) return;


        const MAX_ATTEMPTS = 125;

        for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
            const distance = Math.floor(rangeValue(1, (spreadType == "beam" ? 5 : spreadType == "commanded" ? 28 : 80)));
            const angle = Math.random() * Math.PI * 2;

            const x = Math.floor(origin.x + Math.cos(angle) * distance);
            const z = Math.floor(origin.z + Math.sin(angle) * distance);

            const startY = Math.floor(origin.y + 20);
            const minY = Math.floor(origin.y - 40);

            if (!dimension.isChunkLoaded({ x, y: startY, z })) continue;

            for (let y = startY; y >= minY; y--) {
                const ground = dimension.getBlock({ x, y, z });
                const feet = dimension.getBlock({ x, y: y + 1, z });
                const head = dimension.getBlock({ x, y: y + 2, z });

                if (!ground || !feet || !head) continue;

                if (!ground.isAir && !ground.isLiquid && ground.typeId != "minecraft:kelp") {
                    if (entity.isValid) {
                        entity.teleport({
                            x: x + 0.5,
                            y: y + 2,
                            z: z + 0.5
                        });
                    }
                    return;
                }
            }
        }
    }
});

