import { system, VanillaEntityIdentifier, world } from "@minecraft/server"
import { WitherStormModConstants } from "../Constants"
import { alignToMiddle, dimensions, playSound } from "../exports"
import { beaconEntities } from "./BlockInteractions"

world.beforeEvents.playerBreakBlock.subscribe(({ block, player }) => {
    const blockId = block.type.id
    if (blockId != `${WitherStormModConstants.MOD_ID}:super_beacon`) return
    const key = `${block.dimension.id}:${block.location.x},${block.location.y},${block.location.z}`;
    block.dimension.getEntities({ location: alignToMiddle(block.location), maxDistance: 0.1, families: ["inanimate"] }).forEach(entity =>
        system.run(() => {
            player.stopSound("ambient.super_beacon")
            if (entity.typeId == "misc:beacon_items") { entity.kill() } else { entity.remove() }
        }))
    beaconEntities.delete(key);
})

const BEAM_OWNER = "ownerCrystal";

system.runInterval(() => {

    for (const dimension of dimensions) {
        const beams = dimension.getEntities({ type: "misc:beam" });
        try {

            for (const crystal of dimension.getEntities({ type: "misc:crystal" })) {
                const { x, y, z } = crystal.location;

                const bx = Math.floor(x);
                const by = Math.floor(y) - 1;
                const bz = Math.floor(z);

                let valid = true;

                // Check the 3x3 platform
                for (let dx = -1; dx <= 1 && valid; dx++) {
                    for (let dz = -1; dz <= 1; dz++) {

                        const block = dimension.getBlock({
                            x: bx + dx,
                            y: by,
                            z: bz + dz
                        });

                        if (!block || block.typeId !== "minecraft:lapis_block") {
                            valid = false;
                            break;
                        }
                    }
                }
                if (dimension.getBlock(crystal.location)?.typeId !== "witherstormmod:super_beacon") crystal.remove()

                // Find this crystal's beam
                let beam = beams.find(e =>
                    e.getDynamicProperty(BEAM_OWNER) === crystal.id
                );

                if (valid) {

                    // Spawn if missing
                    if (!beam) {
                        beam = dimension.spawnEntity(
                            "misc:beam" as VanillaEntityIdentifier,
                            crystal.location
                        );
                        beam.setDynamicProperty(BEAM_OWNER, crystal.id);
                        playSound(dimension, beam.location, 64, "ambient.super_beacon.activate")
                    }

                } else {

                    // Remove beam if platform is invalid
                    if (beam?.isValid) {
                        dimension.getPlayers({ location: beam.location, maxDistance: 64 }).forEach(player => {
                            if (!beam) return
                            player.stopSound("ambient.super_beacon")
                            playSound(dimension, beam.location, 64, "ambient.super_beacon.deactivate")
                        })
                        beam.remove();
                    }
                }
            }

            // Remove orphaned beams
            const crystals = new Set(
                dimension.getEntities({
                    type: "misc:crystal"
                }).map(e => e.id)
            );

            for (const beam of beams) {

                const owner = beam.getDynamicProperty(BEAM_OWNER);

                if (
                    typeof owner === "string" &&
                    !crystals.has(owner)
                ) {
                    beam.remove();
                }
            }
        } catch { }
    }

}, 1);