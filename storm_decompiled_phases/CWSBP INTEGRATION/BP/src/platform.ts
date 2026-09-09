import { BlockVolume, StructureRotation } from "@minecraft/server"
import { WitherStormModConstants } from "./Constants"
import type { World, System, Dimension, Vector3 } from "@minecraft/server"
import { awaitChunkLoad, getProperty, setProperty } from "./exports"

const platforms = [
    "", //first normal platform
    "desert_", "forest_", "jungle_",
    "order_temple_", "savanna_",
    "snowy_", "taiga_"
] as const
type Platforms = typeof platforms[number]
type PlatformSizes = Platforms | "ruins_"


const platformBiomes: Record<Platforms, string[]> = {
    "desert_": ["minecraft:desert", "minecraft:desert_hills", "minecraft:desert_mutated"],
    "forest_": ["minecraft:forest", "minecraft:forest_hills", "minecraft:flower_forest",
        "minecraft:birch_forest", "minecraft:birch_forest_hills", "minecraft:birch_forest_hills_mutated"],
    "jungle_": ["minecraft:jungle", "minecraft:jungle_hills", "minecraft:jungle_mutated",
        "minecraft:jungle_edge", "minecraft:jungle_edge_mutated", "minecraft:bamboo_jungle",
        "minecraft:bamboo_jungle_hills"],
    "order_temple_": ["minecraft:roofed_forest", "minecraft:roofed_forest_mutated"],
    "savanna_": ["minecraft:savanna", "minecraft:savanna_plateau", "minecraft:savanna_mutated",
        "minecraft:savanna_plateau_mutated", "minecraft:mesa", "minecraft:mesa_plateau_stone", "minecraft:mesa_plateau_stone_mutated",
        "minecraft:mesa_plateau", "minecraft:mesa_plateau_mutated", "minecraft:mesa_bryce"],
    "snowy_": ["minecraft:ice_plains", "minecraft:ice_mountains", "minecraft:ice_plains_spikes", "minecraft:cold_beach", "minecraft:cold_taiga", "minecraft:cold_taiga_hills", "minecraft:cold_taiga_mutated", "minecraft:snowy_slopes"],
    "taiga_": ["minecraft:taiga", "minecraft:taiga_hills", "minecraft:taiga_mutated",
        "minecraft:cold_taiga", "minecraft:cold_taiga_hills", "minecraft:cold_taiga_mutated",
        "minecraft:mega_taiga", "minecraft:mega_taiga_hills", "minecraft:redwood_taiga_mutated",
        "minecraft:redwood_taiga_hills_mutated"],
    "": ["minecraft:ocean", "minecraft:deep_ocean", "minecraft:cold_ocean",
        "minecraft:deep_cold_ocean", "minecraft:lukewarm_ocean", "minecraft:deep_lukewarm_ocean",
        "minecraft:warm_ocean", "minecraft:deep_warm_ocean", "minecraft:river",
        "minecraft:beach", "minecraft:stone_beach", "minecraft:plains",
        "minecraft:sunflower_plains", "minecraft:cherry_grove"],
}
const platformSizes: Record<PlatformSizes, Vector3> = {
    "": { x: -15, y: 0, z: -13 },
    "desert_": { x: -15, y: 0, z: -13 },
    "forest_": { x: -23, y: 0, z: -21 },
    "jungle_": { x: -15, y: 0, z: -13 },
    "order_temple_": { x: -22, y: 0, z: -23 },
    "ruins_": { x: -20, y: 0, z: -20 },
    "savanna_": { x: -15, y: 0, z: -13 },
    "snowy_": { x: -15, y: 0, z: -13 },
    "taiga_": { x: -16, y: 0, z: -13 }
}
export async function setSpawnPlatform(world: World, system: System, dimension: Dimension): Promise<void> {

    if (getProperty(world, WitherStormModConstants.MOD_ID + ":spawned_platform")) return

    const chance = Math.random() < 0.3
    const zeroPoint: Vector3 = { x: 0, y: -64, z: 0 }


    await awaitChunkLoad(dimension, zeroPoint);
    setProperty(world, WitherStormModConstants.MOD_ID + ":spawned_platform", true)

    const topBlock = dimension.getTopmostBlock(zeroPoint)
    const topBlockAbove = topBlock ? topBlock.above() : undefined
    const ifWater = (topBlock && topBlockAbove) ? topBlockAbove.isLiquid : false
    const topLoc = topBlock ? topBlock.location.y : -64

    zeroPoint.y = topLoc

    const platLocY = Math.max(ifWater ? 62 : -64, topLoc)

    for (const platform of platforms) {
        const containBiome = dimension.containsBiomes(new BlockVolume(zeroPoint, zeroPoint), { includeBiomes: platformBiomes[platform] }, true)
        let p: PlatformSizes = chance && platform === "forest_" ? "ruins_" : platform as PlatformSizes;

        if (!containBiome) p = "";

        const id = `${p}storm_spawn_platform`;

        const size = { ...platformSizes[p] };
        for (const key in size) {
            const k = key as keyof Vector3
            if (k === "y") {
                size[k] = platLocY
                continue
            }

            size[k] /= 2
        }
        world.structureManager.place(`mystructure:${id}`, dimension, size, { rotation: StructureRotation.Rotate180 })
        break
    }
}


/* biome ids and tags
minecraft:ocean,
monster,ocean,overworld,fast_fishing,high_seas
minecraft:plains,
animal,monster,overworld,plains,bee_habitat
minecraft:flower_forest,
animal,flower_forest,monster,mutated,overworld,bee_habitat
minecraft:swampland,
animal,monster,overworld,swamp,spawns_slimes_on_surface,slime,swamp_water_huge_mushroom
minecraft:forest,
animal,forest,monster,overworld,bee_habitat
minecraft:redwood_taiga_hills_mutated,
animal,forest,hills,mega,monster,mutated,taiga,overworld_generation,spawns_cold_variant_farm_animals
minecraft:desert,
desert,monster,overworld,spawns_gold_rabbits,spawns_warm_variant_farm_animals,spawns_warm_variant_frogs
minecraft:extreme_hills,
animal,extreme_hills,monster,overworld,spawns_cold_variant_farm_animals
minecraft:taiga,
animal,forest,monster,overworld,taiga,has_structure_trail_ruins,spawns_cold_variant_farm_animals
minecraft:river,
overworld,spawns_more_frequent_drowned,spawns_reduced_water_ambient_mobs,spawns_river_mobs,river
minecraft:beach,
beach,monster,overworld,warm
minecraft:legacy_frozen_ocean,
legacy,frozen,ocean,overworld,spawns_cold_variant_farm_animals,spawns_polar_bears_on_alternate_blocks,fast_fishing,high_seas
minecraft:cold_taiga,
animal,cold,forest,monster,overworld,taiga,has_structure_trail_ruins,spawns_cold_variant_farm_animals
minecraft:crimson_forest,nether,netherwart_forest,crimson_forest,spawn_few_zombified_piglins,spawn_piglin,spawns_warm_variant_farm_animals
minecraft:frozen_river,
frozen,overworld,river,spawns_cold_variant_farm_animals,spawns_cold_variant_frogs,spawns_river_mobs,spawns_snow_foxes,spawns_white_rabbits
minecraft:ice_plains,
frozen,ice,ice_plains,overworld,spawns_cold_variant_farm_animals,spawns_cold_variant_frogs,spawns_snow_foxes,spawns_white_rabbits
minecraft:desert_mutated,
desert,monster,mutated,overworld_generation,spawns_gold_rabbits,spawns_warm_variant_farm_animals
minecraft:ice_mountains,
frozen,ice,mountain,overworld,spawns_cold_variant_farm_animals,spawns_cold_variant_frogs,spawns_snow_foxes,spawns_white_rabbits
minecraft:redwood_taiga_mutated,
animal,forest,mega,monster,mutated,overworld,taiga,has_structure_trail_ruins,spawns_cold_variant_farm_animals
minecraft:cold_taiga_mutated,
animal,cold,forest,monster,mutated,taiga,overworld_generation,spawns_cold_variant_farm_animals
minecraft:desert_hills,
desert,hills,monster,overworld,spawns_gold_rabbits,spawns_warm_variant_farm_animals
minecraft:cold_beach,
beach,cold,monster,overworld,spawns_cold_variant_farm_animals,spawns_cold_variant_frogs,spawns_snow_foxes,spawns_white_rabbits
minecraft:forest_hills,
animal,hills,monster,overworld,forest,bee_habitat
minecraft:taiga_hills,
animal,hills,monster,overworld,forest,taiga,spawns_cold_variant_farm_animals
minecraft:jungle,
animal,has_structure_trail_ruins,jungle,monster,overworld,rare,spawns_jungle_mobs,spawns_warm_variant_farm_animals
minecraft:extreme_hills_edge,
animal,edge,extreme_hills,monster,mountain,overworld,spawns_cold_variant_farm_animals
minecraft:jungle_hills,
animal,hills,jungle,monster,overworld,spawns_jungle_mobs,spawns_warm_variant_farm_animals
minecraft:jungle_edge,
animal,edge,jungle,monster,overworld,spawns_jungle_mobs,spawns_warm_variant_farm_animals
minecraft:deep_ocean,
deep,monster,ocean,overworld,spawns_warm_variant_farm_animals,fast_fishing,high_seas
minecraft:deep_warm_ocean,
deep,monster,ocean,overworld,warm,spawns_warm_variant_farm_animals,fast_fishing,high_seas
minecraft:mega_taiga,
animal,forest,mega,monster,overworld,rare,taiga,has_structure_trail_ruins,spawns_cold_variant_farm_animals
minecraft:stone_beach,
beach,monster,overworld,stone
minecraft:extreme_hills_plus_trees,animal,
extreme_hills,forest,monster,mountain,overworld,spawns_cold_variant_farm_animals
minecraft:birch_forest,
animal,birch,forest,monster,overworld,bee_habitat
minecraft:roofed_forest,
animal,forest,monster,no_legacy_worldgen,overworld,roofed
minecraft:birch_forest_hills,
animal,birch,forest,hills,monster,overworld,bee_habitat
minecraft:cold_taiga_hills,
animal,cold,forest,hills,monster,overworld,taiga,spawns_cold_variant_farm_animals,spawns_cold_variant_frogs,spawns_white_rabbits
minecraft:deep_frozen_ocean,
deep,frozen,monster,ocean,overworld,spawns_cold_variant_farm_animals,spawns_cold_variant_frogs,spawns_polar_bears_on_alternate_blocks,fast_fishing,high_seas
minecraft:mega_taiga_hills,
animal,forest,hills,mega,monster,overworld,taiga,spawns_cold_variant_farm_animals
minecraft:roofed_forest_mutated,
animal,forest,monster,mutated,roofed,overworld_generation
minecraft:birch_forest_hills_mutated,
animal,birch,forest,hills,monster,mutated,overworld_generation
minecraft:savanna
,animal,monster,overworld,savanna,spawns_savanna_mobs,spawns_warm_variant_farm_animals
minecraft:savanna_plateau,
animal,monster,overworld,plateau,savanna,spawns_savanna_mobs,spawns_warm_variant_farm_animals
minecraft:mesa,
animal,mesa,monster,overworld,spawns_mesa_mobs,spawns_warm_variant_farm_animals,surface_mineshaft
minecraft:mesa_plateau_stone,
animal,mesa,monster,overworld,plateau,rare,stone,spawns_mesa_mobs,spawns_warm_variant_farm_animals,surface_mineshaft
minecraft:lukewarm_ocean,
lukewarm,monster,ocean,overworld,spawns_warm_variant_farm_animals,fast_fishing,high_seas
minecraft:mesa_plateau,
animal,mesa,monster,overworld,plateau,rare,spawns_mesa_mobs,spawns_warm_variant_farm_animals,surface_mineshaft,
minecraft:warm_ocean,
monster,ocean,overworld,warm,spawns_warm_variant_farm_animals,spawns_warm_variant_frogs,fast_fishing,high_seas
minecraft:deep_lukewarm_ocean,
deep,lukewarm,monster,ocean,overworld,spawns_warm_variant_farm_animals,fast_fishing,high_seas
minecraft:cold_ocean,
cold,monster,ocean,overworld,spawns_cold_variant_farm_animals,fast_fishing,high_seas
minecraft:birch_forest_mutated,
animal,birch,forest,monster,mutated,bee_habitat,overworld_generation,has_structure_trail_ruins
minecraft:swampland_mutated,
animal,monster,mutated,swamp,overworld_generation,spawns_slimes_on_surface,slime,swamp_water_huge_mushroom
minecraft:deep_cold_ocean,
cold,deep,monster,ocean,overworld,spawns_cold_variant_farm_animals,fast_fishing,high_seas
minecraft:frozen_ocean,
frozen,monster,ocean,overworld,spawns_polar_bears_on_alternate_blocks,spawns_cold_variant_farm_animals,spawns_cold_variant_frogs,spawns_snow_foxes,spawns_white_rabbits,fast_fishing,high_seas
minecraft:bamboo_jungle,
animal,bamboo,jungle,monster,overworld,spawns_jungle_mobs,spawns_warm_variant_farm_animals
minecraft:bamboo_jungle_hills,
animal,bamboo,hills,jungle,monster,overworld,spawns_jungle_mobs,spawns_warm_variant_farm_animals
minecraft:taiga_mutated,
animal,forest,monster,mutated,taiga,overworld_generation,spawns_cold_variant_farm_animals
minecraft:sunflower_plains,
animal,monster,mutated,overworld,plains,bee_habitat
minecraft:extreme_hills_mutated,
animal,extreme_hills,monster,mutated,overworld,spawns_cold_variant_farm_animals
minecraft:ice_plains_spikes,
frozen,ice_plains,monster,mutated,overworld,spawns_cold_variant_farm_animals,spawns_cold_variant_frogs,spawns_white_rabbits
minecraft:jungle_mutated,
animal,jungle,monster,mutated,overworld_generation,spawns_warm_variant_farm_animals
minecraft:jungle_edge_mutated,
animal,edge,jungle,monster,mutated,overworld_generation,spawns_jungle_mobs,spawns_warm_variant_farm_animals
minecraft:extreme_hills_plus_trees_mutated,
animal,extreme_hills,forest,monster,mutated,overworld,spawns_cold_variant_farm_animals,minecraft:savanna_mutated,animal,monster,mutated,overworld,savanna,spawns_savanna_mobs,spawns_warm_variant_farm_animals
minecraft:savanna_plateau_mutated,
animal,monster,mutated,overworld,plateau,savanna,spawns_savanna_mobs,spawns_warm_variant_farm_animals
minecraft:mesa_bryce,
animal,mesa,monster,mutated,overworld,spawns_mesa_mobs,spawns_warm_variant_farm_animals,surface_mineshaft
minecraft:mesa_plateau_stone_mutated,
animal,mesa,monster,mutated,overworld,plateau,spawns_mesa_mobs,spawns_warm_variant_farm_animals,surface_mineshaft
minecraft:mesa_plateau_mutated,
animal,mesa,monster,mutated,overworld,plateau,stone,spawns_mesa_mobs,spawns_warm_variant_farm_animals,surface_mineshaft
minecraft:jagged_peaks,
mountains,monster,overworld,frozen,jagged_peaks,spawns_cold_variant_farm_animals,spawns_cold_variant_frogs,spawns_snow_foxes,spawns_white_rabbits
minecraft:soulsand_valley,
nether,soulsand_valley,spawn_ghast,spawn_endermen,spawns_warm_variant_farm_animals
minecraft:frozen_peaks,
mountains,monster,overworld,frozen,frozen_peaks,spawns_cold_variant_farm_animals,spawns_cold_variant_frogs,spawns_snow_foxes,spawns_white_rabbits
minecraft:snowy_slopes,
mountains,monster,overworld,frozen,spawns_cold_variant_frogs,spawns_snow_foxes,spawns_white_rabbits,snowy_slopes,spawns_cold_variant_farm_animals
minecraft:grove,
mountains,cold,monster,overworld,grove,spawns_cold_variant_farm_animals,spawns_cold_variant_frogs,spawns_snow_foxes,spawns_white_rabbits
minecraft:meadow,
mountains,monster,overworld,meadow,bee_habitat,minecraft:lush_caves,caves,lush_caves,overworld,monster,spawns_tropical_fish_at_any_height
minecraft:dripstone_caves,
caves,overworld,dripstone_caves,monster
minecraft:stony_peaks,
mountains,monster,overworld,spawns_cold_variant_farm_animals
minecraft:mangrove_swamp,
mangrove_swamp,overworld,monster,spawns_slimes_on_surface,spawns_warm_variant_farm_animals,spawns_warm_variant_frogs,slime
minecraft:cherry_grove,
mountains,monster,overworld,cherry_grove,bee_habitat
minecraft:pale_garden,
monster,overworld,pale_garden
minecraft:sulfur_caves,
caves,sulfur_caves,overworld,monster
*/