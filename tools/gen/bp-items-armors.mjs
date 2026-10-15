#!/usr/bin/env node
// GENERATED-FILE AUTHOR: bp-items-armors. The ONLY author of Decayed_Reality_BP/items/armors/<name>.json.
import fs from "node:fs";
import path from "node:path";

const OUT_DIR = "Decayed_Reality_BP/items/armors";
const FORMAT = { indent: "\t", eol: "\r\n", bom: false };

const SETS = [
  "adamantium",
  "dragonsbane",
  "ender_defender",
  "golden_goliath",
  "infinity_shield",
  "redstone_riot",
  "star_shield",
  "swordbreaker"
];

const SPECIAL_ITEMS = {
  "decayed_ellegard_chestplate": {
    "format_version": "1.21.10",
    "minecraft:item": {
      "description": {
        "identifier": "decayed:ellegard_chestplate",
        "menu_category": {
          "category": "equipment",
          "group": "itemGroup.name.chestplate"
        }
      },
      "components": {
        "minecraft:icon": "decayed_ellegard_chestplate",
        "minecraft:hover_text_color": "yellow",
        "minecraft:max_stack_size": 1,
        "minecraft:enchantable": {
          "value": 10,
          "slot": "armor_torso"
        },
        "minecraft:durability": {
          "max_durability": 2000,
          "damage_chance": {
            "min": 60,
            "max": 100
          }
        },
        "minecraft:hand_equipped": false,
        "minecraft:wearable": {
          "slot": "slot.armor.chest",
          "protection": 7
        },
        "minecraft:repairable": {
          "repair_items": [
            {
              "items": [
                "minecraft:emerald",
                "decayed:ellegard_chestplate"
              ],
              "repair_amount": 1000
            }
          ]
        },
        "minecraft:allow_off_hand": false,
        "tag:minecraft:is_armor": {},
        "tag:minecraft:transformable_items": {},
        "tag:minecraft:trimmable_armors": {},
        "minecraft:glint": false
      }
    }
  },
  "decayed_ellegard_leggins": {
    "format_version": "1.21.10",
    "minecraft:item": {
      "description": {
        "identifier": "decayed:ellegard_leggins",
        "menu_category": {
          "category": "equipment",
          "group": "itemGroup.name.leggings"
        }
      },
      "components": {
        "minecraft:icon": "decayed_ellegard_leggins",
        "minecraft:hover_text_color": "yellow",
        "minecraft:max_stack_size": 1,
        "minecraft:enchantable": {
          "value": 10,
          "slot": "armor_torso"
        },
        "minecraft:durability": {
          "max_durability": 2000,
          "damage_chance": {
            "min": 60,
            "max": 100
          }
        },
        "minecraft:hand_equipped": false,
        "minecraft:wearable": {
          "slot": "slot.armor.legs",
          "protection": 7
        },
        "minecraft:repairable": {
          "repair_items": [
            {
              "items": [
                "minecraft:emerald",
                "decayed:ellegard_leggins"
              ],
              "repair_amount": 10
            }
          ]
        },
        "minecraft:allow_off_hand": false,
        "tag:minecraft:is_armor": {},
        "tag:minecraft:transformable_items": {},
        "tag:minecraft:trimmable_armors": {},
        "minecraft:glint": false
      }
    }
  },
  "decayed_magnus_chestplate": {
    "format_version": "1.21.10",
    "minecraft:item": {
      "description": {
        "identifier": "decayed:magnus_chestplate",
        "menu_category": {
          "category": "equipment",
          "group": "itemGroup.name.chestplate"
        }
      },
      "components": {
        "minecraft:icon": "decayed_magnus_chestplate",
        "minecraft:hover_text_color": "yellow",
        "minecraft:max_stack_size": 1,
        "minecraft:enchantable": {
          "value": 10,
          "slot": "armor_torso"
        },
        "minecraft:durability": {
          "max_durability": 2000,
          "damage_chance": {
            "min": 60,
            "max": 100
          }
        },
        "minecraft:hand_equipped": false,
        "minecraft:wearable": {
          "slot": "slot.armor.chest",
          "protection": 7
        },
        "minecraft:repairable": {
          "repair_items": [
            {
              "items": [
                "minecraft:emerald",
                "decayed:magnus_chestplate"
              ],
              "repair_amount": 10
            }
          ]
        },
        "minecraft:allow_off_hand": false,
        "tag:minecraft:is_armor": {},
        "tag:minecraft:transformable_items": {},
        "tag:minecraft:trimmable_armors": {},
        "minecraft:glint": false
      }
    }
  },
  "decayed_magnus_leggins": {
    "format_version": "1.21.10",
    "minecraft:item": {
      "description": {
        "identifier": "decayed:magnus_leggins",
        "menu_category": {
          "category": "equipment",
          "group": "itemGroup.name.leggings"
        }
      },
      "components": {
        "minecraft:icon": "decayed_magnus_leggins",
        "minecraft:hover_text_color": "yellow",
        "minecraft:max_stack_size": 1,
        "minecraft:enchantable": {
          "value": 10,
          "slot": "armor_torso"
        },
        "minecraft:durability": {
          "max_durability": 2000,
          "damage_chance": {
            "min": 60,
            "max": 100
          }
        },
        "minecraft:wearable": {
          "slot": "slot.armor.legs",
          "protection": 7
        },
        "minecraft:repairable": {
          "repair_items": [
            {
              "items": [
                "minecraft:emerald",
                "decayed:magnus_leggins"
              ],
              "repair_amount": 10
            }
          ]
        },
        "minecraft:allow_off_hand": false,
        "tag:minecraft:is_armor": {},
        "tag:minecraft:transformable_items": {},
        "tag:minecraft:trimmable_armors": {},
        "minecraft:glint": false
      }
    }
  }
};

export function build() {
  const out = {};
  for (const set of SETS) {
    // Boots
    out[`${OUT_DIR}/${set}_boots.json`] = {
      "format_version": "1.21.30",
      "minecraft:item": {
        "description": {
          "identifier": `decayed:${set}_boots`,
          "menu_category": {
            "category": "equipment",
            "group": "itemGroup.name.boots"
          }
        },
        "components": {
          "minecraft:tags": {
            "tags": [
              "minecraft:transformable_items",
              "minecraft:is_armor",
              "minecraft:trimmable_armors"
            ]
          },
          "minecraft:max_stack_size": 1,
          "minecraft:durability": {
            "max_durability": 627,
            "damage_chance": {
              "min": 60,
              "max": 100
            }
          },
          "minecraft:icon": `${set}_boots`,
          "minecraft:hover_text_color": "yellow",
          "minecraft:wearable": {
            "protection": 5,
            "slot": "slot.armor.feet"
          },
          "minecraft:enchantable": {
            "value": 20,
            "slot": "armor_feet"
          }
        }
      }
    };

    // Chesplate
    const chestComponents = {
      "minecraft:tags": {
        "tags": [
          "minecraft:transformable_items",
          "minecraft:is_armor",
          "minecraft:trimmable_armors"
        ]
      },
      "minecraft:max_stack_size": 1,
      "minecraft:durability": {
        "max_durability": 771,
        "damage_chance": {
          "min": 60,
          "max": 100
        }
      },
      "minecraft:icon": `${set}_chestplate`,
      "minecraft:hover_text_color": "yellow",
      "minecraft:wearable": {
        "protection": 10,
        "slot": "slot.armor.chest"
      },
      "minecraft:enchantable": {
        "value": 20,
        "slot": "armor_torso"
      }
    };
    if (set === "adamantium") {
      chestComponents["minecraft:rarity"] = "rare";
    }
    out[`${OUT_DIR}/${set}_chesplate.json`] = {
      "format_version": "1.21.30",
      "minecraft:item": {
        "description": {
          "identifier": `decayed:${set}_chestplate`,
          "menu_category": {
            "category": "equipment",
            "group": "itemGroup.name.chestplate"
          }
        },
        "components": chestComponents
      }
    };

    // Leggings
    out[`${OUT_DIR}/${set}_leggings.json`] = {
      "format_version": "1.21.30",
      "minecraft:item": {
        "description": {
          "identifier": `decayed:${set}_leggings`,
          "menu_category": {
            "category": "equipment",
            "group": "itemGroup.name.leggings"
          }
        },
        "components": {
          "minecraft:tags": {
            "tags": [
              "minecraft:transformable_items",
              "minecraft:is_armor",
              "minecraft:trimmable_armors"
            ]
          },
          "minecraft:max_stack_size": 1,
          "minecraft:durability": {
            "max_durability": 693,
            "damage_chance": {
              "min": 60,
              "max": 100
            }
          },
          "minecraft:icon": `${set}_leggings`,
          "minecraft:hover_text_color": "yellow",
          "minecraft:wearable": {
            "protection": 8,
            "slot": "slot.armor.legs"
          },
          "minecraft:enchantable": {
            "value": 20,
            "slot": "armor_legs"
          }
        }
      }
    };
  }

  for (const [name, doc] of Object.entries(SPECIAL_ITEMS)) {
    out[`${OUT_DIR}/${name}.json`] = doc;
  }

  return out;
}

const serialize = (doc) => (FORMAT.bom ? "\uFEFF" : "") + JSON.stringify(doc, null, FORMAT.indent).replace(/\n/g, FORMAT.eol) + FORMAT.eol;

const files = build();
if (process.argv.includes("--dump")) {
  process.stdout.write(JSON.stringify(files));
} else if (process.argv.includes("--check")) {
  const stale = Object.entries(files).filter(([p, d]) => {
    if (!fs.existsSync(p)) return true;
    const cur = fs.readFileSync(p, "utf8").replace(/\r\n/g, "\n");
    const exp = serialize(d).replace(/\r\n/g, "\n");
    try {
      return JSON.stringify(JSON.parse(cur)) !== JSON.stringify(JSON.parse(exp));
    } catch {
      return cur !== exp;
    }
  }).map(([p]) => p);
  for (const p of stale) console.error(`bp-items-armors: out of date: ${p}`);
  if (stale.length) { console.error("bp-items-armors: stale. Run: node tools/gen/bp-items-armors.mjs and commit the result"); process.exitCode = 1; }
  else console.log(`bp-items-armors: ${Object.keys(files).length} files up to date`);
} else {
  for (const [p, d] of Object.entries(files)) { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, serialize(d)); }
  console.log(`bp-items-armors: wrote ${Object.keys(files).length} files`);
}
