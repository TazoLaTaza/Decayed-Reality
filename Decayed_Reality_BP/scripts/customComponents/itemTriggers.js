import { world } from "@minecraft/server";

world.beforeEvents.worldInitialize.subscribe(({ itemComponentRegistry }) => {
    const register = (id, data) => itemComponentRegistry.registerCustomComponent(id, data);

    register("decayed_enchanted_command_book:trigger", {
        onUse: ({ source }) => {
            source?.sendMessage("The command book hums with power.");
        }
    });

    register("decayed_decayed_queso:trigger", {
        onCompleteUse: ({ source }) => {
            source?.addEffect("saturation", 40, { amplifier: 0, showParticles: false });
        }
    });

    register("decayed_endertown_queso:trigger", {
        onCompleteUse: ({ source }) => {
            source?.addEffect("regeneration", 60, { amplifier: 0, showParticles: false });
        }
    });
});
