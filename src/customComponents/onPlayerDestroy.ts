// @ts-nocheck Legacy Bedrock module: migrated to TypeScript; typing follows in focused passes.
// Import necessary modules from Minecraft server API
import { world, system, ItemStack, EquipmentSlot } from "@minecraft/server";
// Subscribe to the "worldInitialize" event to register custom components
system.beforeEvents.startup.subscribe(({ blockComponentRegistry }) => {
    // Register a custom component named kai:on_player_destroy for slab destroyal 
    blockComponentRegistry.registerCustomComponent("kai:on_player_destroy", {
        // Define behavior when a player destroys the slab
        onPlayerDestroy: ({ block, player }) => {
            // Check if player and equipment are valid
            if (!player || !player.getComponent("equippable"))
                return;
            // Get the item in the player"s main hand   
            const selectedItem = player.getComponent("equippable").getEquipment(EquipmentSlot.Mainhand);
            // Check if the selected item is a pickaxe
            const isPickaxe = selectedItem && selectedItem.hasTag("minecraft:is_pickaxe");
            // If the item is a pickaxe, spawn one slab in the block"s position
            if (isPickaxe) {
                const slabItem = new ItemStack("kai:slab", 1);
                block.dimension.spawnItem(slabItem, block.location);
            }
        }
    });
}); // so when do we use this
