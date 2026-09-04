// @ts-nocheck Legacy Bedrock module: migrated to TypeScript; typing follows in focused passes.
import { world, system } from "@minecraft/server";

system.beforeEvents.startup.subscribe(({ itemComponentRegistry }) => {
    const register = (id, data) => itemComponentRegistry.registerCustomComponent(id, data);

    register("decayed_enchanted_command_book:trigger", {
        onUse: ({ source }) => {
            source?.sendMessage("The command book hums with power.");
        }
    });
});
