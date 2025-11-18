import { world } from "@minecraft/server";
import { jukeboxManager } from "../jukebox/jukeboxManager";
const fireTimers = new Map();
const blockComponents = [
    {
        id: "moremusicdiscs:jukebox",
        data: {
            onPlayerInteract: data => {
                jukeboxManager.interactWithJukebox(data.block, data.player);
            },
            onPlayerDestroy: data => {
                jukeboxManager.breakJukebox(data);
            }
            //onPlace: data => { }
        }
    },
    {
        id: "decayed:fire",
        data: {
            onTick: data => {
                const entities = data.block.dimension.getEntitiesAtBlockLocation(data.block.location);
                entities.forEach(entity => {
                    if (entity.typeId === "minecraft:item") {
                        const itemId = entity.getComponent("item").itemStack.typeId;
                        if (itemId.includes("ancient_debris") ||
                            itemId.includes("netherite"))
                            return; // Items that can't be removed by fire
                        entity.remove();
                        return;
                    }
                    entity.setOnFire(7);
                });
            }
        }
    },

{
    id: "decayed:fire_behavior",
    data: {
        onTick(event) {
            try {
                const block = event.block;
                const dim = block.dimension;

                const x = block.location.x;
                const y = block.location.y;
                const z = block.location.z;

                const key = `${x},${y},${z}`;

                // Block below check
                const below = dim.getBlock({ x, y: y - 1, z });

                if (!below || below.typeId === "minecraft:air") {
                    fireTimers.delete(key);
                    block.setType("minecraft:air");
                    return;
                }

                // -------- TIMER UPDATE --------
                let timer = fireTimers.get(key) ?? 0;
                timer++;
                fireTimers.set(key, timer);

                // -------- RANDOM EXTINGUISH (20–30 ticks) --------
                const lifetime = 20 + Math.floor(Math.random() * 11); // 20–30

                if (timer >= lifetime) {
                    fireTimers.delete(key);
                    block.setType("minecraft:air");
                    return;
                }

                // -------- RANDOM PARTICLE (10% chance per tick) --------
                if (Math.random() < 0.10) {
                    dim.spawnParticle("decayed:fire_smoke", {
                        x: x + 0.5,
                        y: y + 0.7,
                        z: z + 0.5
                    });
                }

                // -------- RANDOM SOUND (3% chance per tick ≈ 1.5s average) --------
                if (Math.random() < 0.03) {
                    dim.runCommandAsync(
                        `playsound fire.fire @a ${x + 0.5} ${y + 0.7} ${z + 0.5} 1 1`
                    );
                }

            } catch (e) {
                console.warn("decayed:fire_behavior error:", e);
            }
        }
    }
}
];
world.beforeEvents.worldInitialize.subscribe((data) => {
    for (const comp of blockComponents) {
        data.blockComponentRegistry.registerCustomComponent(comp.id, comp.data);
    }
});
