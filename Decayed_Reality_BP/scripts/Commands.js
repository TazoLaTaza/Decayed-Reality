/*import { world, Player, system } from "@minecraft/server"


yeah this is outdated asf


world.beforeEvents.chatSend.subscribe((eventData) => {
    const player = eventData.sender;
    switch (eventData.message) {
        case '!Decayed':
            eventData.cancel = true;
            //Conditions when using run commands from text

            system.runTimeout(() => {
                player.runCommand('tellraw @s {"rawtext":[{"text":"§cSyntax error: Unexpected : at !decayed>><<§r"}]}')
            });
    }
});
world.beforeEvents.chatSend.subscribe((eventData) => {
    const player = eventData.sender;
    switch (eventData.message) {
        case '!Decayed phase':
            eventData.cancel = true;
            system.runTimeout(() => {
                player.runCommand('tellraw @s {"rawtext":[{"text":"§cSyntax error: Unexpected : at !decayed phase>><<§r"}]}')
            });
    }
});
world.beforeEvents.chatSend.subscribe((eventData) => {
    const player = eventData.sender;
    switch (eventData.message) {
        case '!Decayed phase 4':
            eventData.cancel = true;
            system.runTimeout(() => {
                player.runCommand('event entity @e[type=ender_dragon,tag=devour] minecraftstorymode:devour');
                player.runCommand('tellraw @s {"rawtext":[{"text":"Succesfully updated phases of Wither Storm"}]}')
            });
    }
});
world.beforeEvents.chatSend.subscribe((eventData) => {
    const player = eventData.sender;
    switch (eventData.message) {
        case '!Decayed phase 4.1':
            eventData.cancel = true;
            system.runTimeout(() => {
                player.runCommand('event entity @e[type=ender_dragon,tag=devour] minecraftstorymode:devour2');
                player.runCommand('tellraw @s {"rawtext":[{"text":"Succesfully updated phases of Wither Storm"}]}')
            });
    }
});
world.beforeEvents.chatSend.subscribe((eventData) => {
    const player = eventData.sender;
    switch (eventData.message) {
        case '!Decayed phase 4.2':
            eventData.cancel = true;
            system.runTimeout(() => {
                player.runCommand('event entity @e[type=ender_dragon,tag=devour] minecraftstorymode:devour3');
                player.runCommand('tellraw @s {"rawtext":[{"text":"Succesfully updated phases of Wither Storm"}]}')
            });
    }
});
world.beforeEvents.chatSend.subscribe((eventData) => {
    const player = eventData.sender;
    switch (eventData.message) {
        case '!Decayed phase 4.3':
            eventData.cancel = true;
            system.runTimeout(() => {
                player.runCommand('event entity @e[type=ender_dragon,tag=devour] minecraftstorymode:devour4');
                player.runCommand('tellraw @s {"rawtext":[{"text":"Succesfully updated phases of Wither Storm"}]}')
            });
    }
});
world.beforeEvents.chatSend.subscribe((eventData) => {
    const player = eventData.sender;
    switch (eventData.message) {
        case '!Decayed phase 4.4':
            eventData.cancel = true;
            system.runTimeout(() => {
                player.runCommand('event entity @e[type=ender_dragon,tag=devour] minecraftstorymode:devour5');
                player.runCommand('tellraw @s {"rawtext":[{"text":"Succesfully updated phases of Wither Storm"}]}')
            });
    }
});
world.beforeEvents.chatSend.subscribe((eventData) => {
    const player = eventData.sender;
    switch (eventData.message) {
        case '!Decayed phase 5':
            eventData.cancel = true;
            system.runTimeout(() => {
                player.runCommand('event entity @e[type=ender_dragon,tag=devour] minecraftstorymode:devour6');
                player.runCommand('tellraw @s {"rawtext":[{"text":"Succesfully updated phases of Wither Storm"}]}')
            });
    }
});
world.beforeEvents.chatSend.subscribe((eventData) => {
    const player = eventData.sender;
    switch (eventData.message) {
        case '!Decayed phase 5.3':
            eventData.cancel = true;
            system.runTimeout(() => {
                player.runCommand('event entity @e[type=ender_dragon,tag=devour] minecraftstorymode:devour7');
                player.runCommand('tellraw @s {"rawtext":[{"text":"Succesfully updated phases of Wither Storm"}]}')
            });
    }
});
world.beforeEvents.chatSend.subscribe((eventData) => {
    const player = eventData.sender;
    switch (eventData.message) {
        case '!Decayed phase 5.5':
            eventData.cancel = true;
            system.runTimeout(() => {
                player.runCommand('event entity @e[type=ender_dragon,tag=devour] minecraftstorymode:devour8');
                player.runCommand('tellraw @s {"rawtext":[{"text":"Succesfully updated phases of Wither Storm"}]}')
            });
    }
});
world.beforeEvents.chatSend.subscribe((eventData) => {
    const player = eventData.sender;
    switch (eventData.message) {
        case '!Decayed ripped':
            eventData.cancel = true;
            system.runTimeout(() => {
                player.runCommand('event entity @e[type=ender_dragon,tag=devour] minecraftstorymode:ripped');
                player.runCommand('tellraw @s {"rawtext":[{"text":"Succesfully ripped Wither Storm"}]}')
            });
    }
});
world.beforeEvents.chatSend.subscribe((eventData) => {
    const player = eventData.sender;
    switch (eventData.message) {
        case '!Decayed damaged':
            eventData.cancel = true;
            system.runTimeout(() => {
                player.runCommand('event entity @e[type=ender_dragon,tag=devour] minecraftstorymode:play_dead');
                player.runCommand('tellraw @s {"rawtext":[{"text":"Succesfully killed Wither Storm"}]}')
            });
    }
});
world.beforeEvents.chatSend.subscribe((eventData) => {
    const player = eventData.sender;
    switch (eventData.message) {
        case '!Decayed summon_D':
            eventData.cancel = true;
            system.runTimeout(() => {
                player.runCommand('summon ender_dragon ~~~ facing @p minecraftstorymode:ripped');
                player.runCommand('tellraw @s {"rawtext":[{"text":"Succesfully summoned Devour Wither Storm"}]}')
            });
    }
});
world.beforeEvents.chatSend.subscribe((eventData) => {
    const player = eventData.sender;
    switch (eventData.message) {
        case '!Decayed summon_B':
            eventData.cancel = true;
            system.runTimeout(() => {
                player.runCommand('summon minecraftstorymode:wither_storm');
                player.runCommand('tellraw @s {"rawtext":[{"text":"Succesfully summoned Devour Wither Storm"}]}')
            });
    }
});
world.beforeEvents.chatSend.subscribe((eventData) => {
    const player = eventData.sender;
    switch (eventData.message) {
        case '!Decayed summon_A':
            eventData.cancel = true;
            system.runTimeout(() => {
                player.runCommand('summon minecraftstorymode:wither_admin');
                player.runCommand('tellraw @a {"rawtext":[{"text":"Succesfully summoned Small Wither Storm"}]}')
            });
    }
});
world.beforeEvents.chatSend.subscribe((eventData) => {
    const player = eventData.sender;
    switch (eventData.message) {
        case '!Decayed remove':
            eventData.cancel = true;
            system.runTimeout(() => {
                player.runCommand('kill @e[type=ender_dragon]');
                player.runCommand('kill @e[type=minecraftstorymode:storm_head]');
                player.runCommand('kill @e[type=minecraftstorymode:wither_admin]');
                player.runCommand('tellraw @a {"rawtext":[{"text":"Succesfully removed Wither Storm"}]}')
            });
    }
});
world.beforeEvents.chatSend.subscribe((eventData) => {
    const player = eventData.sender;
    switch (eventData.message) {
        case '!Decayed credits':
            eventData.cancel = true;
            system.runTimeout(() => {
                player.runCommand('tellraw @a {"rawtext":[{"text":"§5Decayed Reality  §6Developers:§r\n\n§6§lCreator:§r§6\n\n Tazo!, ArthurTheBg\n\n§lLead Developers:§r§6\n\n Tazo!, ArthurTheBg\n\n§lCoders:§r§6\n\n Tazo!, ArthurTheBg, Spud! (Minor Code Changes) & bibiboy35\n\n§lScripters:§r§6\n\n Cryptoking8087, Minecat775, Arthurthebg & Gioxdgames\n\n§lModellers (Wither Storm):§r§6\n\n Cosmo, FireSG, Spud! & ArthurTheBg\n\n§lModellers (Original Content):§r§6\n\n Tainted, Spud!, asdfg1114 & Tazo!\n\n§lTexturing & Animation:\n\n§r§6 Spud!, Pandaboi, asdfg1114,  ArthurTheBg, .shagsterlmao.\n\n§lMusic Remixer:§r§6\n\n XDTS23\n\n§lSpecial Thanks (People who helped on minor or upcoming stuff!):§r§6\n\n witherstorm0.0, RefractedLight, persom, .shagsterlmao, finnafinest_, emptycoso, Fakest, PAMA, theholypeanut, !EnderExplorer, EnderPlays!\n\n§lENDERTOWN BUILDERS:§r§6\n\n xMarineDogox, Camilo TuberYT, ChickenCrafty, Chickenuggetlover, gonmie, Plurtey, adrian_kazimierak, Ende 534"}]}')

            });
    }
});
world.beforeEvents.chatSend.subscribe((eventData) => {
    const player = eventData.sender;
    switch (eventData.message) {
        case '!Decayed help':
            eventData.cancel = true;
            system.runTimeout(() => {
                player.runCommand('tellraw @a {"rawtext":[{"text":"§l§dDecayed Reality §5Commands§r\n\n- §l!Decayed Phase§r\nSpecify the stage you want the storm to grow (from 4 to 5.5)\n\n§l- !Decayed summon_\n§rSpecify a letter after the _ (A= Commanded Wither, B= Devour, C= Big Brain (§4NOT ADDED§r), D= Ripped\n\n§l- !Decayed ripped\n§rSeperates the storm into 3.\n\n§l- !Decayed damaged§r\nDamages tne storm, temporarly becomes dead (Playing dead stage)\n\n§l- !Decayed remove§r\nRemoves every storm.\n\n§l- !Decayed Credits§r\nShows the credits."}]}')
            });
    }
});*/ 
