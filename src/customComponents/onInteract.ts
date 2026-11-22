import { profileBlockComponent, profileCallback } from "../core/RuntimePerformance.js";
import { scheduleTimeout as deferTimeout } from "../core/Scheduler.js";
// Import necessary modules from Minecraft server API
import { system } from "@minecraft/server";
const interactionCooldown = new Set<string>();
// Subscribe to the "worldInitialize" event to register custom components
system.beforeEvents.startup.subscribe(
  profileCallback(
    "customComponents/onInteract/event:StartupBeforeEventSignal",
    ({ blockComponentRegistry }) => {
      // Register a custom component named kai:on_interact for slab interaction
      blockComponentRegistry.registerCustomComponent(
        "kai:on_interact",
        profileBlockComponent("customComponents/onInteract/block:kai:on_interact", {
          // Define the behavior when a player interacts with the slab
          onPlayerInteract: (event) => {
            const { block, player } = event; // Destructure event data for easier access
            const playerId = player?.id; // Get the player's ID to track cooldowns
            if (!playerId) return;
            // Check if the player is on cooldown
            if (interactionCooldown.has(playerId)) {
              return; // If cooldown is active, ignore this interaction
            }
            // Check the block state and toggle it
            const currentPermutation = block.permutation;
            const isPowered = currentPermutation.getState("block:powered" as never);
            if (isPowered === false) {
              // Set block to powered and play sound
              block.setPermutation(currentPermutation.withState("block:powered" as never, true as never));
              player.runCommand("playsound random.lever_click @a[r=8] ~~~ 1 0.6 1");
            } else if (isPowered === true) {
              // Set block to unpowered and play sound
              block.setPermutation(currentPermutation.withState("block:powered" as never, false as never));
              player.runCommand("playsound random.lever_click @a[r=8] ~~~ 1 0.5 1");
            }
            // Add player to cooldown map and set a 0.1 second (2 tick) delay
            interactionCooldown.add(playerId);
            deferTimeout(
              "customComponents/onInteract",
              "gameplay",
              () => {
                interactionCooldown.delete(playerId); // Remove player from cooldown after 2 ticks
              },
              2,
            ); // 0.1 seconds (2 ticks)
            //}, 4); // 0.1 seconds (2 ticks) TF U MEAN 2 TICKS:sob:
          },
        }),
      );
    },
  ),
);
