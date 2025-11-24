import { system } from "@minecraft/server";
import { cache } from "./cache";

function getRandomValue(range) {
  return Math.floor(Math.random() * (range * 2 + 1)) - range;
}

function removeBlockAfterDelay(block) {
  if (!block) return;

  system.runTimeout(() => {
    try {
      const blockLocation = block.location;
      const blockToRemove = block.dimension.getBlock(blockLocation);
      if (blockToRemove) {
        blockToRemove.setType("minecraft:air");
      }
    } catch (error) {
      console.error(`Failed to remove block: ${error}`);
    }
  }, 20);
}

system.afterEvents.scriptEventReceive.subscribe(({ id, sourceEntity: entity }) => {
  if (id !== "enderman:tp" || !entity || !entity.isValid?.()) return;

  let storm = null;
  try {
    storm = cache.dragons.find(dragon => {
      try {
        if (!dragon || !dragon.isValid?.()) return false;
        const variantComponent = dragon.getComponent("minecraft:variant");
        if (!variantComponent) return false;
        const variant = variantComponent.value;
        return ![0, 13, 14, 15].includes(variant);
      } catch {
        return false;
      }
    });
  } catch {
    storm = null;
  }

  if (!storm) return;

  const range = 17;
  const targetLocation = {
    x: storm.location.x + getRandomValue(range),
    y: storm.location.y + getRandomValue(range),
    z: storm.location.z + getRandomValue(range)
  };

  try {
    entity.teleport(targetLocation);
    const block = entity.dimension.getBlock(targetLocation);
    if (block) {
      block.setType("decayed:pulse");
      removeBlockAfterDelay(block);
    }

    const intervalId = system.runInterval(() => {
      try {
        if (!entity || !entity.isValid?.()) {
          system.clearRun(intervalId);
          return;
        }
        entity.teleport(targetLocation);
      } catch {
        system.clearRun(intervalId);
      }
    }, 5);

    system.runTimeout(() => {
      system.clearRun(intervalId);
      try {
        entity.runCommand("/particle decayed:enderman_halo ~ ~1.5 ~");
        entity.runCommand("/spreadplayers ~ ~ 10 31 @s");
        entity.runCommand("/damage @e[type=ender_dragon,c=1] 10 entity_attack entity @p");
        entity.runCommand("/playsound mob.wither.hurt @a[r=100]");
        entity.runCommand("/playsound mob.wither_storm.shield @a[r=100]");
      } catch (commandError) {
        console.error(`Failed to run command: ${commandError}`);
      }
    }, 20);
  } catch (error) {
    console.error(`Teleport or block placement failed: ${error}`);
  }
});
