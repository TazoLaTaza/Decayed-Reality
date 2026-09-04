import { system } from "@minecraft/server";
const interactionCooldown = new Map();
system.beforeEvents.startup.subscribe(({ blockComponentRegistry }) => {
    blockComponentRegistry.registerCustomComponent("kai:on_interact", {
        onPlayerInteract: event => {
            const { block, player } = event;
            const centerBlock = block.center();
            const playerId = player?.id;
            if (!playerId)
                return;
            if (interactionCooldown.has(playerId)) {
                return;
            }
            const currentPermutation = block.permutation;
            const isPowered = currentPermutation.getState("block:powered");
            if (isPowered === false) {
                block.setPermutation(currentPermutation.withState("block:powered", true));
                player.runCommand("playsound random.lever_click @a[r=8] ~~~ 1 0.6 1");
            }
            else if (isPowered === true) {
                block.setPermutation(currentPermutation.withState("block:powered", false));
                player.runCommand("playsound random.lever_click @a[r=8] ~~~ 1 0.5 1");
            }
            interactionCooldown.set(playerId, true);
            system.runTimeout(() => {
                interactionCooldown.delete(playerId);
            }, 2);
        }
    });
});
