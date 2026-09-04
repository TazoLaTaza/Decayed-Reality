import { reportCaughtError } from "../core/diagnostics.js";
import { scheduleInterval } from "../core/Scheduler.js";
import { system, world, EntityDamageCause, BlockVolume, BlockPermutation } from "@minecraft/server";
const DP = "n:a39ff56c-3488-4ac6-b8c8-85f1eddbda2e";
const PEBBLE_ID = "decayed:obsidian_pebbles";
const PEBBLE_RADIUS = 6;
const PEBBLE_CHANCE = 0.64;
const PEBBLE_LIMIT = 16;
const REPLACEABLE = new Set(["minecraft:air", "minecraft:cave_air", "minecraft:void_air"]);
const LIQUID_BLOCKS = new Set(["minecraft:water", "minecraft:flowing_water", "minecraft:lava", "minecraft:flowing_lava"]);
const SUPPORT_BLOCK_SKIP = new Set(["minecraft:air", "minecraft:cave_air", "minecraft:void_air", "minecraft:portal"]);
const DIRS = ["north", "south", "east", "west"];
world.afterEvents.playerDimensionChange.subscribe(({ player, fromDimension, toDimension }) => {
    if (fromDimension.id !== "minecraft:overworld" || toDimension.id !== "minecraft:nether")
        return player.setDynamicProperty(DP, false);
    let location;
    try {
        location = { ...player.location };
    }
    catch (error) {
        reportCaughtError("systems/portal_break", "location={...player.location} at source line 18", error);
        return player.setDynamicProperty(DP, false);
    }
    for (const entity of fromDimension.getEntities({ families: ["wither_storm_body"], location: { x: location.x * 8, y: location.y, z: location.z * 8 }, maxDistance: 256 })) {
        try {
            if (entity.isValid)
                return player.setDynamicProperty(DP, true);
        }
        catch (error) {
            reportCaughtError("systems/portal_break", "if(entity.isValid)return player.setDynamicProperty(DP,true) at source line 20", error);
        }
    }
    player.setDynamicProperty(DP, false);
});
world.afterEvents.entityHurt.subscribe(event => {
    const entity = event.hurtEntity, player = event.damageSource?.damagingEntity;
    if (!entity?.isValid || entity.typeId !== "minecraft:chicken")
        return;
    if (!player?.isValid || player.typeId !== "minecraft:player" || !player.hasTag?.("skyexplodingchicken"))
        return;
    try {
        entity.dimension.createExplosion(entity.location, 8);
    }
    catch (error) {
        reportCaughtError("systems/portal_break", "entity.dimension.createExplosion(entity.location,8) at source line 29", error);
    }
});
world.afterEvents.entityDie.subscribe(({ deadEntity }) => { if (deadEntity.typeId === "minecraft:player")
    try {
        deadEntity.setDynamicProperty(DP, false);
    }
    catch (error) {
        reportCaughtError("systems/portal_break", "deadEntity.setDynamicProperty(DP,false) at source line 32", error);
    } });
scheduleInterval("systems/portal_break", "gameplay", () => {
    for (const player of world.getPlayers()) {
        let dimension, playerLocation;
        try {
            if (!player.isValid)
                continue;
            dimension = player.dimension;
            playerLocation = { ...player.location };
        }
        catch (error) {
            reportCaughtError("systems/portal_break", "if(!player.isValid)continue;dimension=player.dimension;playerLocation={...player.location} at source line 37", error);
            continue;
        }
        const portal = findNearestBlock(dimension, playerLocation, 16, "minecraft:portal");
        if (Math.random() <= 0.67 || !portal || player.getDynamicProperty(DP) !== true)
            continue;
        const portalBlock = dimension.getBlock(portal);
        if (!portalBlock)
            continue;
        const axis = portalBlock.permutation.getState("portal_axis");
        let tentacle;
        try {
            tentacle = dimension.spawnEntity("misc:tentacle_break_portal", axis === "z" ? { x: portal.x - 1, y: portal.y - 1, z: portal.z + 0.5 } : { x: portal.x, y: portal.y - 1, z: portal.z + 1 });
            tentacle.setRotation({ x: 0, y: axis === "z" ? 90 : 0 });
        }
        catch (error) {
            reportCaughtError("systems/portal_break", "tentacle=dimension.spawnEntity(\"misc:tentacle_break_portal\",axis===\"z\"?{x:portal.x-1,y:portal.y-1,z:portal.z+0.5}:{x:portal.x,y:portal.y-1,z at source line 48", error);
            continue;
        }
        if (dimension.getEntities({ type: "misc:tentacle_break_portal", location: playerLocation, maxDistance: 10 }).length) {
            try {
                player.applyDamage(7, { cause: EntityDamageCause.wither });
            }
            catch (error) {
                reportCaughtError("systems/portal_break", "player.applyDamage(7,{cause:EntityDamageCause.wither}) at source line 51", error);
            }
        }
        let tentacleLocation;
        try {
            tentacleLocation = { ...tentacle.location };
        }
        catch (error) {
            reportCaughtError("systems/portal_break", "tentacleLocation={...tentacle.location} at source line 56", error);
            continue;
        }
        system.runTimeout(() => {
            try {
                if (player.isValid)
                    player.runCommand("camerashake add @s 1 0.65 positional");
            }
            catch (error) {
                reportCaughtError("systems/portal_break", "if(player.isValid)player.runCommand(\"camerashake add @s 1 0.65 positional\") at source line 59", error);
            }
            try {
                dimension.setBlockType(portal, "minecraft:air");
            }
            catch (error) {
                reportCaughtError("systems/portal_break", "dimension.setBlockType(portal,\"minecraft:air\") at source line 60", error);
            }
            try {
                const air = BlockPermutation.resolve("minecraft:air"), { x, y, z } = tentacleLocation;
                const volume = new BlockVolume({ x: x + 2, y: y + 4, z: z + 2 }, { x: x - 1, y: y + 2, z: z - 1 });
                dimension.fillBlocks(volume, air);
            }
            catch (error) {
                reportCaughtError("systems/portal_break", "const air=BlockPermutation.resolve(\"minecraft:air\"),{x,y,z}=tentacleLocation; const volume=new BlockVolume({x:x+2,y:y+4,z:z+2},{x:x-1,y:y+2, at source line 65", error);
            }
            scatterObsidianPebbles(dimension, portal);
        }, 165);
    }
}, 300);
const scatterObsidianPebbles = (dimension, center) => {
    const cx = Math.floor(center.x), cy = Math.floor(center.y), cz = Math.floor(center.z);
    let placed = 0;
    for (let dx = -PEBBLE_RADIUS; dx <= PEBBLE_RADIUS; dx++)
        for (let dz = -PEBBLE_RADIUS; dz <= PEBBLE_RADIUS; dz++) {
            if (placed >= PEBBLE_LIMIT)
                return;
            if (dx * dx + dz * dz > PEBBLE_RADIUS * PEBBLE_RADIUS || Math.random() > PEBBLE_CHANCE)
                continue;
            const x = cx + dx, z = cz + dz;
            for (let y = cy + 4; y >= cy - 5; y--) {
                const base = dimension.getBlock({ x, y, z }), top = dimension.getBlock({ x, y: y + 1, z });
                if (!base || !top || SUPPORT_BLOCK_SKIP.has(base.typeId) || LIQUID_BLOCKS.has(base.typeId) || !REPLACEABLE.has(top.typeId))
                    continue;
                try {
                    top.setPermutation(BlockPermutation.resolve(PEBBLE_ID, { "minecraft:cardinal_direction": DIRS[(Math.random() * DIRS.length) | 0] }));
                    placed++;
                }
                catch (error) {
                    reportCaughtError("systems/portal_break", "top.setPermutation(BlockPermutation.resolve(PEBBLE_ID,{\"minecraft:cardinal_direction\":DIRS[(Math.random()*DIRS.length)|0]}));placed++ at source line 81", error);
                }
                break;
            }
        }
};
const findNearestBlock = (dimension, origin, radius, id) => {
    for (let i = 1; i <= radius; i++)
        for (let x = -i; x <= i; x++)
            for (let y = -i; y <= i; y++)
                for (let z = -i; z <= i; z++) {
                    if (Math.abs(x) !== i && Math.abs(y) !== i && Math.abs(z) !== i)
                        continue;
                    const pos = { x: origin.x + x, y: origin.y + y, z: origin.z + z }, block = dimension.getBlock(pos);
                    if (block?.typeId === id)
                        return pos;
                }
    return null;
};
