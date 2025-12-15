import { system, world, BlockTypes } from "@minecraft/server";
import { ActionFormData } from "@minecraft/server-ui";
//////////////////////////////////Book//////////////////////////////////////
//startup
world.afterEvents.itemUse.subscribe((event) => {
    const { itemStack: item //, source 
     } = event;
    if (item.typeId == "decayed:ivor_guide_book") {
        console.warn("Info Book opened");
        FormMain(event);
    }
});
//info form
function FormInfo(event) {
    const { //itemStack: item,
    source } = event;
    const form = new ActionFormData()
        .title("§6Decayed Reality V2 - Info§r")
        .body("Decayed Reality is a MCSM AU Add-on created by The Decayed Team! \nHaving the Wither Storm as the main beast, we have created a add-On full of lore, secrets and adventure!\n\nThis guide will help you understand the basics of it\n\nGood luck, and have fun!")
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
            default: break;
        }
    })
        .catch((error) => {
        console.warn(`Error showing form: ${error}`);
    });
}
//main form
function FormMain(event) {
    const { //itemStack: item,
    source } = event;
    const form = new ActionFormData()
        .title("§6Decayed Reality V2 Guide Book")
        .button("Info", "textures/guide/decayed_info")
        .body("Welcome! so, for now decayed is kinda conplex, so prepare yourself, and your device!");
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
            default: break;
        }
    })
        .catch((error) => {
        console.warn(`Error showing form: ${error}`);
    });
}
//structures form
function FormStructures(event) {
    const { //itemStack: item,
    source } = event;
    const form = new ActionFormData()
        .title("§6Decayed Reality V2 - Structures§r")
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
            default: break;
        }
    })
        .catch((error) => {
        console.warn(`Error showing form: ${error}`);
    });
}
//Form endertown
function FormEndertown(event) {
    const { //itemStack: item,
    source } = event;
    const form = new ActionFormData()
        .title("§6Decayed Reality V2 Guide Book - EnderTown§r")
        .body("EnderTown. A civil town in peace hosting events and pure creativity is shared among the people who live there. \nShops, Houses, Loot and secrets bundled in one to form a living paradise for the civilians.\nLocated in: X-500, Y?, Z-500");
    //.body("Endertown is the only structure in wich you can find the totem to summon the wither storm\nYou can find it at X-500 Z-500")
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
    const { //itemStack: item,
    source } = event;
    const form = new ActionFormData()
        .title("§6Decayed Reality V2 Guide Book - SkyCity§r")
        .body("A paradise set beyond the clouds hidden from those who dare trespass.\n To get to this utopia you will need to build a portal out of Quartz & Gold.\n To light the portal, you will need to obtain a Enchanted Flint & Steel crafted from 4 Diamond Blocks and a Flint & Steel. Good luck!");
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
    const { //temStack: item,
    source } = event;
    const form = new ActionFormData()
        .title("§6Decayed Reality V2 Guide Book - Wither Storm§r")
        .body("The Wither Storm. One of Decayed Reality's most chaotic beast to ever rampage the Overworld.\nThe Wither Storm starts as any old Wither but with a Command Block as it's core. Don't be too gullible over it's appearance. It consumes land to structure shield to grow until it is a beast. \nAs it rises to become the giant, living storm, tentacles encircle its body and uses Tractor Beams to abduct mobs and players until there is nothing left. Only chaos & decay awaits.");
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
    const { //itemStack: item,
    source } = event;
    const form = new ActionFormData()
        .title("§6Decayed Reality V2 Guide Book -Decayed Team§r")
        .body("This Minecraft: Story Mode Add-on was constructed by The Decayed Team. (also the creators of CWSM:BP). \nWe recommend joining our Discord community for extra teasers, secrets, news and event hosting!");
    //.body("This addon is made by the Decayed Team")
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