import { system, ItemStack, EquipmentSlot } from "@minecraft/server";
system.beforeEvents.startup.subscribe(({ blockComponentRegistry }) => {
    blockComponentRegistry.registerCustomComponent("kai:on_player_destroy", {
        onPlayerDestroy: ({ block, player }) => {
            if (!player || !player.getComponent("equippable"))
                return;
            const selectedItem = player.getComponent("equippable").getEquipment(EquipmentSlot.Mainhand);
            const isPickaxe = selectedItem && selectedItem.hasTag("minecraft:is_pickaxe");
            if (isPickaxe) {
                const slabItem = new ItemStack("kai:slab", 1);
                block.dimension.spawnItem(slabItem, block.location);
            }
        }
    });
});
