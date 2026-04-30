const fs = require('fs');
const path = require('path');

// ---------------------------------------------------------
// ADD NEW ENCHANTMENTS HERE TO AUTO-GENERATE THEIR BOOKS
// ---------------------------------------------------------
const enchants = [
    { id: "decayed:wither_shot", name: "Wither Shot" }
];

const bpItemsPath = path.join(__dirname, "Decayed_Reality_BP", "items", "decayed_stuff");
const rpLangPath = path.join(__dirname, "Decayed_Reality_RP", "texts", "en_US.lang");
const rpItemTexPath = path.join(__dirname, "Decayed_Reality_RP", "textures", "item_texture.json");

function build() {
    console.log("Generating custom enchantment books...");
    let itemTexture = JSON.parse(fs.readFileSync(rpItemTexPath, "utf-8"));
    let langContent = fs.readFileSync(rpLangPath, "utf-8");

    for (const ench of enchants) {
        const [namespace, nameId] = ench.id.split(':');
        const bookId = `${namespace}:${nameId}_book`;
        
        // 1. Generate Book JSON
        const bookJson = {
            "format_version": "1.20.50",
            "minecraft:item": {
                "description": {
                    "identifier": bookId,
                    "menu_category": {
                        "category": "equipment",
                        "group": "itemGroup.name.enchantedBook"
                    }
                },
                "components": {
                    "minecraft:icon": `enchanted_book_${nameId}`,
                    "minecraft:max_stack_size": 1,
                    "minecraft:glint": true
                }
            }
        };
        fs.writeFileSync(path.join(bpItemsPath, `${nameId}_book.json`), JSON.stringify(bookJson, null, 4));

        // 2. Update item_texture.json
        itemTexture.texture_data[`enchanted_book_${nameId}`] = {
            "textures": "textures/items/book_enchanted"
        };

        // 3. Update lang (handling multiline \\n replacements)
        const langKey = `item.${bookId}`;
        const langVal = `§5Enchanted Book§r\\n§7${ench.name} I`;
        
        // Remove old entry if exists so we don't duplicate
        const lines = langContent.split('\n').filter(l => !l.startsWith(langKey));
        // Add new entry
        lines.push(`${langKey}=${langVal}`);
        langContent = lines.join('\n');
        
        console.log(` -> Generated ${bookId}`);
    }

    fs.writeFileSync(rpItemTexPath, JSON.stringify(itemTexture, null, '\t'));
    fs.writeFileSync(rpLangPath, langContent);
    console.log("Enchantment generation complete!\n");
}

build();
