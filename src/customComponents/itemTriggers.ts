import { profileCallback, profileItemComponent } from "../core/RuntimePerformance.js";
import { system } from "@minecraft/server";
import type { ItemCustomComponent } from "@minecraft/server";

system.beforeEvents.startup.subscribe(
  profileCallback(
    "customComponents/itemTriggers/event:StartupBeforeEventSignal",
    ({ itemComponentRegistry }) => {
      const register = (id: string, data: ItemCustomComponent): void =>
        itemComponentRegistry.registerCustomComponent(
          id,
          profileItemComponent("customComponents/itemTriggers/item", data),
        );

      register("decayed_enchanted_command_book:trigger", {
        onUse: ({ source }) => {
          source?.sendMessage("The command book hums with power.");
        },
      });
    },
  ),
);
