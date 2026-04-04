import { world } from "@minecraft/server";

world.beforeEvents.worldInitialize.subscribe(({ itemComponentRegistry }) => {
    const register = (id, data) => itemComponentRegistry.registerCustomComponent(id, data);

    register("decayed_enchanted_command_book:trigger", {
        onUse: ({ source }) => {
            source?.sendMessage("The command book hums with power.");
        }
    });
});
