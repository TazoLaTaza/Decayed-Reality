import { system, Block, world, Player, ItemStack, BlockTypes } from "@minecraft/server";
import { ActionFormData, MessageFormData, ModalFormData } from "@minecraft/server-ui";
//wtf am i looking at - Persom
world.afterEvents.itemStartUseOn.subscribe(event => {
    const item = event.itemStack;
    const block = event.block;
    const dimension = event.source.dimension;
    if (!block || !item)
        return;
    if (item.typeId === "decayed:ore_pile" &&
        block.typeId === "decayed:storymode_crafting_table") {
        const facing = block.permutation.getState("minecraft:block_face");
        const location = block.location;
        const targetBlock = dimension.getBlock(location);
        if (!targetBlock)
            return;
        // Step 1: Set the new block type
        targetBlock.setType(BlockTypes.get("decayed:crafting_table_items"));
        // Step 2: Get the new block and its default permutation
        const updatedBlock = dimension.getBlock(location);
        const permutation = updatedBlock.permutation;
        // Step 3: Apply the old facing direction
        if (facing !== undefined) {
            try {
                const updated = permutation.withState("minecraft:block_face", facing);
                updatedBlock.setPermutation(updated);
            }
            catch (e) {
                console.warn("Could not apply facing:", facing, e);
            }
        }
        // Step 4: Optionally consume the item
        item.amount -= 1;
    }
});
//////////////////////////////////Book//////////////////////////////////////
//startup
world.afterEvents.itemUse.subscribe((event) => {
    const { itemStack: item, source } = event;
    if (item.typeId == "decayed:ivor_guide_book") {
        console.warn("Info Book opened");
       FormMain(event)
    }
});

//info form
function FormInfo(event) {
    const { itemStack: item, source } = event;
    const form = new ActionFormData()
        .title("§l§6Ivor's Guide Book - Info§r")
        .body("Info:")
        .button("Structures", "textures/guide/decayed_structures")
        .button("Wither Storm", "textures/guide/decayed_ws")
        .button("Decayed Team", "textures/guide/decayed_team");
    form.show(source)
        .then((form) => {
            if (form.canceled) {
                FormMain(event);
                return;
            }
            const response = form.selection;
            switch (response) {
                case 0:
                    FormStructures(event);
                    break;
                case 1:
                    FormWS(event);
                    break;
                case 2:
                    FormDT(event);
                    break;
                default:
            }
        })
        .catch((error) => {
            console.warn(`Error showing form: ${error}`);
        });
}
//main form
function FormMain(event) {
    const { itemStack: item, source } = event;
    const form = new ActionFormData()
            .title("§l§6Ivor's Guide Book§r")
            .button("Info", "textures/guide/decayed_info")
            .body("Welcome! so, for now, decayed is kinda conplex, so prepare yourself!");
        form.show(source)
            .then((form) => {
                if (form.canceled) {
                    return;
                }
                const response = form.selection;
                switch (response) {
                    case 0:
                        FormInfo(event);
                        break;
                    default: 
               }
    })
    .catch((error) => {
        console.warn(`Error showing form: ${error}`);
    });
}
//structures form
function FormStructures(event) {
    const { itemStack: item, source } = event;
    const form = new ActionFormData()
            .title("§l§6Ivor's Guide Book - Structures§r")
            .button("EnderTown", "textures/guide/endertown")
            .button("SkyCity", "textures/guide/skycity")
            .body("In decayed there are 2 structures:");
        form.show(source)
            .then((form) => {
                if (form.canceled) {
                    FormInfo(event);
                    return;
                }
                const response = form.selection;
                switch (response) {
                    case 0:
                        FormEndertown(event);
                        break;
                    case 1:
                        FormSkyCity(event);
                        break;
                    default: 
               }
    })
    .catch((error) => {
        console.warn(`Error showing form: ${error}`);
    });
}
//Form endertown
function FormEndertown(event) {
    const { itemStack: item, source } = event;
    const form = new ActionFormData()
            .title("§l§6Ivor's Guide Book - EnderTown§r")
            .body("Endertown is the only structure in wich you can find the totem to summon the wither storm\nYou can find it at X-500 Z-500");
        form.show(source)
            .then((form) => {
                if (form.canceled) {
                    FormStructures(event);
                    return;
                }
    })
    .catch((error) => {
        console.warn(`Error showing form: ${error}`);
    });
}
//Form Sky city
function FormSkyCity(event) {
    const { itemStack: item, source } = event;
    const form = new ActionFormData()
            .title("§l§6Ivor's Guide Book - SkyCity§r")
            .body("WIP");
        form.show(source)
            .then((form) => {
                if (form.canceled) {
                    FormStructures(event);
                    return;
                }
    })
    .catch((error) => {
        console.warn(`Error showing form: ${error}`);
    });
}
//Form WS
function FormWS(event) {
    const { itemStack: item, source } = event;
    const form = new ActionFormData()
            .title("§l§6Ivor's Guide Book - Wither Storm§r")
            .body("The wither storm is the most destructive entity in Decayed reality, it starts as a normal wither with a command block but then it starts absorbing blocks and becoming bigger and bigger");
        form.show(source)
            .then((form) => {
                if (form.canceled) {
                    FormInfo(event);
                    return;
                }
    })
    .catch((error) => {
        console.warn(`Error showing form: ${error}`);
    });
}
function FormDT(event) {
    const { itemStack: item, source } = event;
    const form = new ActionFormData()
            .title("§l§6Ivor's Guide Book - Decayed Team§r")
            .body("This addon is made by the Decayed Team");
        form.show(source)
            .then((form) => {
                if (form.canceled) {
                    FormInfo(event);
                    return;
                }
    })
    .catch((error) => {
        console.warn(`Error showing form: ${error}`);
    });
}
/////////////////////////////////End book////////////////////////////////////////
world.afterEvents.itemUse.subscribe((event) => {
    const { itemStack: item, source } = event;
    if (item.typeId == "decayed:tp_storm") {
        source.runCommand('tp @e[type=ender_dragon] @p');
        source.runCommand('tp @e[type=decayed:commanded_wither] @p');
    }
});
world.afterEvents.itemUse.subscribe((event) => {
    const { itemStack: item, source } = event;
    if (item.typeId == "decayed:resolve_lag") {
        source.runCommand('kill @e[type=item]');
        source.runCommand('kill @e[type=decayed:witherstorm_skull]');
        world.sendMessage({ rawtext: [{ text: "§a<!>§r The lag has been fixed!" }] });
    }
});
world.afterEvents.itemUse.subscribe((event) => {
    const { itemStack: item, source } = event;
    if (item.typeId == "decayed:place_storm_beacon") {
        source.runCommand('summon decayed:powered_beacon');
    }
});
////////////////////////////////////Eatable///////////////////////////////////////
const { afterEvents } = world;
afterEvents.itemCompleteUse.subscribe((event) => {
    const { itemStack: item, source } = event;
    if (item.typeId == "decayed:raw_storm_flesh") {
        source.runCommand(`say This food is... Disgusting...`);
        source.runCommand('effect @p nausea 15 1 true');
        source.runCommand('effect @p weakness 30 1 true');
        source.runCommand('effect @p wither 5 1 true');
    }
    if (item.typeId == "decayed:withered_flesh") {
        source.runCommand('effect @p nausea 15 1 true');
        source.runCommand('effect @p wither 5 1 true');
    }
    if (item.typeId == "decayed:raw_storm_flesh") {
        source.runCommand('effect @p nausea 15 1 true');
        source.runCommand('effect @p weakness 30 1 true');
        source.runCommand('effect @p wither 5 1 true');
    }
    if (item.typeId == "decayed:withered_human_eye") {
        source.runCommand('effect @p nausea 15 1 true');
        source.runCommand('effect @p strength 30 1 true');
        source.runCommand('effect @p wither 2 1 true');
    }
    if (item.typeId == "decayed:storm_tendril") {
        source.runCommand('effect @p nausea 5 1 true');
        source.runCommand('effect @p speed 10 2 true');
        source.runCommand('effect @p wither 5 1 true');
    }
    if (item.typeId == "decayed:withered_spider_eye") {
        source.runCommand('effect @p nausea 5 1 true');
        source.runCommand('effect @p poison 10 1 true');
        source.runCommand('effect @p wither 5 1 true');
    }
});
///////////////////////////////////////Command Block Powers///////////////////////////////////////
world.afterEvents.itemUse.subscribe(event => {
    const { source: player, itemStack } = event;
    // Only run for our custom item
    if (itemStack?.typeId !== "decayed:command_block")
        return;
    // Get the first entity the player is looking at within 15 blocks
    const targets = player.getEntitiesFromViewDirection({
        maxDistance: 15
    });
    // Find the first non-player entity (ignore self)
    const target = targets.find(t => t.entity.id !== player.id)?.entity;
    if (!target)
        return;
    // List of protected entity types
    const protectedEntities = [
        "decayed:storm_head",
        "minecraft:ender_dragon",
        "decayed:severed_config",
        "decayed:cluster"
    ];
    // Do not remove protected entities
    if (protectedEntities.includes(target.typeId))
        return;
    // Remove the target entity
    target.remove();
    // Run visual/audio effects shortly after
    system.runTimeout(() => {
        player.runCommand('playsound block.command_block.disappear @a[r=64]');
        player.runCommand('camera @a[r=30] fade time 0 0.5 1 color 255 255 255');
    });
});
world.afterEvents.itemStartUseOn.subscribe(eventData => {
    const player = eventData.source;
    const block = eventData.block;
    const item = eventData.itemStack;
    const blockPos = block.location; // Get the block's location
    const dimension = block.dimension;
    eventData.cancel = true;
    if (!block || !item) {
        return;
    }
    // Check if the item used is Flint and Steel AND the block is a Gold Block
    if (item.typeId === "decayed:command_block" && block.typeId === "minecraft:tnt") {
        eventData.cancel = true;
        player.runCommand('block.command_block_resonates @a[r=32]');
        player.runCommand('camera @a[r=30] fade time 0 0.5 1 color 255 255 255');
        // Remove the block (replace it with air)
        block.setType("decayed:super_tnt");
    }
});
world.afterEvents.playerSpawn.subscribe(({ initialSpawn }) => {
    if (!initialSpawn)
        return;
    system.runTimeout(() => {
        console.warn("Items.js LOADED SUCCESSULLY");
    }, 60);
});
