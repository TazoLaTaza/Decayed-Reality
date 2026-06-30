import { EquipmentSlot, ItemStack, system } from "@minecraft/server";

export function createDisplayEntity(dimension, location, itemTypeId) {
  const displayEntity = dimension.spawnEntity("decayed:cluster", location);
  try {
    const equippable = displayEntity.getComponent("minecraft:equippable");
    if (equippable?.setEquipment?.(EquipmentSlot.Mainhand, new ItemStack(itemTypeId))) return displayEntity;
  } catch {}
  system.run(() => {
    try {
      if (displayEntity?.isValid) displayEntity.runCommand(`replaceitem entity @s slot.weapon.mainhand 0 ${itemTypeId}`);
    } catch {}
  });
  return displayEntity;
}
