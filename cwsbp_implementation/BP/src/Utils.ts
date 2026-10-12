import { Block, Entity, VanillaEntityIdentifier } from "@minecraft/server";
import { WitherStormModConstants } from "./Constants"
import { alignToMiddle } from "./exports";
export function isNaturalBlock(typeId: string): boolean {
    const id = typeId.replace("minecraft:", "");
    if (id.includes("witherstormmod:") || id.includes("command_block")) return true
    if (id.includes("air") || id.includes("water") || id.includes("lava") || id.includes("fire") || id.startsWith(WitherStormModConstants.MOD_ID + ":")) return true;
    if (id.includes("_ore") || id === "ancient_debris" || id === "quartz_ore") return true;
    if (id.includes("_log") && !id.includes("stripped") || id.includes("waterlily") || id == "melon_block" || id == "pumpkin" || id == "mangrove_roots" || id.includes("_leaves") || id === "cactus" || id === "bamboo") return true;
    if (id.startsWith("stone") || id.startsWith("deepslate") || id.includes("tuff") || id.includes("granite") || id.includes("diorite") || id.includes("andesite") || id === "calcite" || id === "obsidian") return true;
    if (id.includes("dirt_path") || id.includes("dirt") || id.includes("grass") || id === "podzol") return true;
    if (id.includes("sand") || id === "gravel" || id === "hay_block") return true;
    if (id.includes("sculk") || id === "clay" || id === "mycelium" || id === "mud") return true;
    if (id.includes("ice") || id.includes("snow") || id.includes("dripstone") || id === "moss" || id === "vine") return true;
    if (id === "netherrack" || id.includes("basalt") || id.includes("blackstone") || id === "magma" || id === "bedrock") return true;
    if (id.includes("mushroom") || id.includes("terracotta") || id === "hardened_clay" || id === "leaf_litter") return true;
    return false;
}
type Ingredient = string | string[];
type BeaconRecipe = {
    ingredients: Ingredient[];
    requirements?: {
        all4supports?: boolean;
        layers?: number;
        centralBeacon?: boolean;
    };
    result: {
        entity?: {
            typeId: VanillaEntityIdentifier;
            spawnEvent?: string;
            nameTag?: string
        };
        item?: {
            typeId: string;
            amount?: number;
        };
    };
};
export function meetsRequirements(recipe: BeaconRecipe, block: Block) {
    const req = recipe.requirements;

    if (!req)
        return true;

    if (
        req.centralBeacon &&
        block.dimension.getEntities({ type: "misc:beam", location: alignToMiddle(block.location), maxDistance: 0.1 }).length > 0 != req.centralBeacon
    )
        return false;

    //.. add more here

    return true;
}
export function matchesRecipe(entities: Entity[], recipe: BeaconRecipe): boolean {
    if (entities.length !== recipe.ingredients.length)
        return false;

    const remaining = entities.map(e => String(e.getDynamicProperty("itemId")));

    for (const ingredient of recipe.ingredients) {
        const index = remaining.findIndex(item =>
            Array.isArray(ingredient)
                ? ingredient.includes(item)
                : item === ingredient
        );

        if (index === -1)
            return false;

        remaining.splice(index, 1);
    }

    return true;
}
// beacon recipes here
export const BEACON_RECIPES: BeaconRecipe[] = [
    // mobs
    {

        ingredients: [
            "minecraft:wither_skeleton_skull",
            "minecraft:wither_skeleton_skull",
            "minecraft:wither_skeleton_skull"
        ],
        result: {
            entity: {
                typeId: "minecraft:ender_dragon" as VanillaEntityIdentifier,
                spawnEvent: "storm_phase4"
            }
        }
    },

    {
        ingredients: [
            "minecraft:wither_skeleton_skull",
            "witherstormmod:tainted_dust_block",
            "witherstormmod:infected_flesh_block",
            "witherstormmod:withered_bone",
            ...Array(2).fill("witherstormmod:withered_flesh")
        ],
        requirements: {
            centralBeacon: true
        },
        result: {
            entity: {
                typeId: "witherstormmod:withered_symbiont" as VanillaEntityIdentifier
            }
        }
    },

    {
        ingredients: [
            "minecraft:name_tag",
            "witherstormmod:withered_flesh",
            ...Array(8).fill([
                "minecraft:wheat_seeds",
                "minecraft:pitcher_pod",
                "minecraft:torchflower_seeds",
                "minecraft:melon_seeds",
                "minecraft:beetroot_seeds",
                "minecraft:pumpkin_seeds"
            ])
        ],
        result: {
            entity: {
                typeId: "witherstormmod:sickened_parrot" as VanillaEntityIdentifier
            }
        }
    },

    {
        ingredients: [
            "minecraft:feather",
            "witherstormmod:withered_flesh",
            "witherstormmod:withered_bone"
        ],
        result: {
            entity: {
                typeId: "witherstormmod:sickened_chicken" as VanillaEntityIdentifier
            }
        }
    },

    {
        ingredients: [
            ...Array(3).fill("minecraft:gunpowder"),
            ...Array(3).fill("witherstormmod:tainted_dust")
        ],
        result: {
            entity: {
                typeId: "witherstormmod:sickened_creeper" as VanillaEntityIdentifier
            }
        }
    },

    {
        ingredients: [
            ...Array(3).fill("minecraft:porkchop"),
            ...Array(3).fill("witherstormmod:withered_flesh")
        ],
        result: {
            entity: {
                typeId: "witherstormmod:sickened_pig" as VanillaEntityIdentifier
            }
        }
    },
    {
        ingredients: [
            ...Array(16).fill("minecraft:porkchop"),
        ],
        result: {
            entity: {
                typeId: "minecraft:pig" as VanillaEntityIdentifier,
                nameTag: "Reuben",
                spawnEvent: "minecraft:entity_born"
            }
        }
    },

    {
        ingredients: [
            ...Array(3).fill("minecraft:bone"),
            ...Array(3).fill("witherstormmod:withered_bone")
        ],
        result: {
            entity: {
                typeId: "witherstormmod:sickened_skeleton" as VanillaEntityIdentifier
            }
        }
    },

    {
        ingredients: [
            "minecraft:crossbow",
            ...Array(2).fill("minecraft:arrow"),
            ...Array(3).fill("witherstormmod:withered_flesh")
        ],
        result: {
            entity: {
                typeId: "witherstormmod:sickened_pillager" as VanillaEntityIdentifier
            }
        }
    },

    {
        ingredients: [
            "minecraft:iron_axe",
            "minecraft:emerald",
            ...Array(4).fill("witherstormmod:withered_flesh")
        ],
        result: {
            entity: {
                typeId: "witherstormmod:sickened_vindicator" as VanillaEntityIdentifier
            }
        }
    },

    {
        ingredients: [
            "minecraft:name_tag",
            ...Array(2).fill("minecraft:bone"),
            ...Array(3).fill("witherstormmod:withered_flesh")
        ],
        result: {
            entity: {
                typeId: "witherstormmod:sickened_wolf" as VanillaEntityIdentifier
            }
        }
    },

    {
        ingredients: [
            ...Array(2).fill("minecraft:beef"),
            ...Array(2).fill("minecraft:leather"),
            ...Array(2).fill("witherstormmod:withered_flesh")
        ],
        result: {
            entity: {
                typeId: "witherstormmod:sickened_cow" as VanillaEntityIdentifier
            }
        }
    },

    {
        ingredients: [
            ...Array(2).fill("minecraft:beef"),
            ...Array(2).fill("witherstormmod:tainted_mushroom"),
            ...Array(2).fill("witherstormmod:withered_flesh")
        ],
        result: {
            entity: {
                typeId: "witherstormmod:sickened_cow" as VanillaEntityIdentifier
            }
        }
    },

    {
        ingredients: [
            "minecraft:name_tag",
            ...Array(2).fill([
                "minecraft:salmon",
                "minecraft:cooked_salmon",
                "minecraft:cod",
                "minecraft:cooked_cod",
                "minecraft:pufferfish",
                "minecraft:tropical_fish"
            ])
        ],
        result: {
            entity: {
                typeId: "witherstormmod:sickened_cat" as VanillaEntityIdentifier
            }
        }
    },

    {
        ingredients: [
            "minecraft:phantom_membrane",
            ...Array(2).fill("witherstormmod:withered_bone"),
            ...Array(2).fill("witherstormmod:withered_flesh")
        ],
        result: {
            entity: {
                typeId: "witherstormmod:sickened_phantom" as VanillaEntityIdentifier
            }
        }
    },

    {
        ingredients: [
            "minecraft:golden_apple",
            ...Array(2).fill("minecraft:emerald"),
            ...Array(2).fill("minecraft:rotten_flesh"),
            ...Array(2).fill("witherstormmod:withered_flesh")
        ],
        result: {
            entity: {
                typeId: "witherstormmod:sickened_zombie_villager" as VanillaEntityIdentifier
            }
        }
    },

    {
        ingredients: [
            ...Array(2).fill("witherstormmod:withered_spider_eye"),
            ...Array(2).fill("witherstormmod:withered_flesh")
        ],
        result: {
            entity: {
                typeId: "witherstormmod:sickened_spider" as VanillaEntityIdentifier
            }
        }
    },

    {
        ingredients: [
            ...Array(4).fill("minecraft:honeycomb"),
            ...Array(2).fill("minecraft:honey_bottle"),
            ...Array(2).fill("witherstormmod:withered_flesh")
        ],
        result: {
            entity: {
                typeId: "witherstormmod:sickened_bee" as VanillaEntityIdentifier
            }
        }
    },
    // items & blocks
    {
        ingredients: [
            ...Array(6).fill("minecraft:sand")
        ],
        requirements: {
            centralBeacon: true
        },
        result: {
            item: {
                typeId: "witherstormmod:tainted_sand",
                amount: 1
            }
        }
    },
    {
        ingredients: [
            ...Array(4).fill("witherstormmod:tainted_flesh_block"),
            "witherstormmod:tainted_dust",
            "minecraft:carrot",
            "witherstormmod:command_block_sword"
        ],
        requirements: {
            centralBeacon: true
        },
        result: {
            item: {
                typeId: "witherstormmod:eye_of_the_storm",
                amount: 1
            }
        }
    },
    {
        ingredients: [
            ...Array(6).fill("minecraft:end_crystal"),
            "witherstormmod:formidibomb",
            "witherstormmod:command_block_sword"
        ],
        requirements: {
            centralBeacon: true
        },
        result: {
            item: {
                typeId: "witherstormmod:formidi_blade",
                amount: 1
            }
        }
    },

    {
        ingredients: [
            ...Array(3).fill("minecraft:torch")
        ],
        requirements: {
            centralBeacon: true
        },
        result: {
            item: {
                typeId: "witherstormmod:tainted_torch",
                amount: 1
            }
        }
    },
    {
        ingredients: [
            ...Array(6).fill("minecraft:redstone")
        ],
        requirements: {
            centralBeacon: true
        },
        result: {
            item: {
                typeId: "witherstormmod:tainted_dust",
                amount: 1
            }
        }
    },
    {
        ingredients: [
            ...Array(6).fill("minecraft:rotten_flesh")
        ],
        requirements: {
            centralBeacon: true
        },
        result: {
            item: {
                typeId: "witherstormmod:withered_flesh",
                amount: 1
            }
        }
    },
    {
        ingredients: [
            ...Array(6).fill("minecraft:spider_eye")
        ],
        requirements: {
            centralBeacon: true
        },
        result: {
            item: {
                typeId: "witherstormmod:withered_spider_eye",
                amount: 1
            }
        }
    },
    {
        ingredients: [
            ...Array(6).fill("minecraft:bone")
        ],
        requirements: {
            centralBeacon: true
        },
        result: {
            item: {
                typeId: "witherstormmod:withered_bone",
                amount: 1
            }
        }
    },
    {
        ingredients: [
            ...Array(6).fill("minecraft:cobblestone")
        ],
        requirements: {
            centralBeacon: true
        },
        result: {
            item: {
                typeId: "witherstormmod:tainted_cobblestone",
                amount: 1
            }
        }
    },

    {
        ingredients: [
            ...Array(6).fill("minecraft:dirt")
        ],
        requirements: {
            centralBeacon: true
        },
        result: {
            item: {
                typeId: "witherstormmod:tainted_dirt",
                amount: 1
            }
        }
    }
];

export const tainted_blocks = [
    WitherStormModConstants.MOD_ID + ":tainted_jack_o_lantern",
    WitherStormModConstants.MOD_ID + ":tainted_carved_pumpkin",
    WitherStormModConstants.MOD_ID + ":tainted_dirt",
    WitherStormModConstants.MOD_ID + ":tainted_cobblestone",
    WitherStormModConstants.MOD_ID + ":tainted_cobblestone_stairs",
    WitherStormModConstants.MOD_ID + ":tainted_cobblestone_slab",
    WitherStormModConstants.MOD_ID + ":tainted_stone",
    WitherStormModConstants.MOD_ID + ":tainted_dust_block",
    WitherStormModConstants.MOD_ID + ":tainted_planks",
    WitherStormModConstants.MOD_ID + ":tainted_slab",
    WitherStormModConstants.MOD_ID + ":tainted_stairs",
    WitherStormModConstants.MOD_ID + ":tainted_glass",
    WitherStormModConstants.MOD_ID + ":tainted_sand",
    WitherStormModConstants.MOD_ID + ":tainted_pumpkin",
    WitherStormModConstants.MOD_ID + ":tainted_skeleton_wall",
    WitherStormModConstants.MOD_ID + ":tainted_zombie_lying",
    WitherStormModConstants.MOD_ID + ":tainted_zombie_sitting",
    WitherStormModConstants.MOD_ID + ":tainted_zombie_wall",
    WitherStormModConstants.MOD_ID + ":tainted_skull_ceiling",
    WitherStormModConstants.MOD_ID + ":tainted_leaves",
    WitherStormModConstants.MOD_ID + ":tainted_flesh_veins",
    WitherStormModConstants.MOD_ID + ":tainted_flesh_block",
    WitherStormModConstants.MOD_ID + ":tainted_mushroom",
    WitherStormModConstants.MOD_ID + ":tainted_cut_sandstone",
    WitherStormModConstants.MOD_ID + ":stripped_tainted_log",
    WitherStormModConstants.MOD_ID + ":tainted_wood",
    WitherStormModConstants.MOD_ID + ":withered_phlegm_block",
    WitherStormModConstants.MOD_ID + ":stripped_tainted_wood"
]
