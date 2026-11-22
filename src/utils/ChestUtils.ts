import type { Block, Entity, EntityInventoryComponent } from "@minecraft/server";
import { clearScheduledRun, scheduleInterval } from "../core/Scheduler.js";

const getOpenState = (block: Block): number | undefined =>
  block.permutation.getState("custom:open" as never) as number | undefined;
const withOpenState = (block: Block, value: number) =>
  block.permutation.withState("custom:open" as never, value as never);

export class ChestUtils {
  private readonly maxOpen = 5;
  private readonly maxClose = -1;
  private readonly cooldown = 1;
  private interval: number | undefined;

  constructor(private readonly chestEntity: Entity) {}

  open(): void {
    if (!this.chestEntity.isValid || !this.chestEntity.hasTag("custom_open")) return;
    const chest = this.getChest(this.chestEntity);
    if (!chest) return;
    const { dimension, location } = this.chestEntity;
    if (chest.hasTag("custom_chest")) {
      if (this.interval !== undefined) clearScheduledRun(this.interval);
      dimension.playSound("random.chestopen", location);
      this.chestEntity.setDynamicProperty("isOpen", true);
      let handle = 0;
      handle = scheduleInterval(
        "utils/ChestUtils",
        "gameplay",
        () => {
          try {
            if (!this.chestEntity.isValid) {
              clearScheduledRun(handle);
              return;
            }
            const current = getOpenState(chest);
            if (typeof current !== "number") {
              clearScheduledRun(handle);
              throw new TypeError("custom:open block state is not numeric");
            }
            const next = Math.min(this.maxOpen, current + 1);
            chest.setPermutation(withOpenState(chest, next));
            if (next >= this.maxOpen) {
              clearScheduledRun(handle);
              if (this.interval === handle) this.interval = undefined;
            }
          } catch (error) {
            clearScheduledRun(handle);
            if (this.interval === handle) this.interval = undefined;
            throw error;
          }
        },
        this.cooldown,
      );
      this.interval = handle;
      return;
    }
    dimension.playSound("block.barrel.open", location);
    this.chestEntity.setDynamicProperty("isOpen", true);
    chest.setPermutation(withOpenState(chest, 1));
  }

  close(): void {
    if (!this.chestEntity.isValid || this.chestEntity.hasTag("custom_open")) return;
    const chest = this.getChest(this.chestEntity);
    if (!chest) return;
    const { dimension, location } = this.chestEntity,
      current = getOpenState(chest);
    if (typeof current !== "number") return;
    if (chest.hasTag("custom_chest")) {
      const next = current - 1;
      if (next <= this.maxClose) return;
      chest.setPermutation(withOpenState(chest, next));
      if (this.chestEntity.getDynamicProperty("isOpen") === true) {
        this.chestEntity.setDynamicProperty("isOpen", false);
        dimension.playSound("random.chestclosed", location);
      }
      return;
    }
    if (this.chestEntity.getDynamicProperty("isOpen") === true) {
      this.chestEntity.setDynamicProperty("isOpen", false);
      chest.setPermutation(withOpenState(chest, 0));
      dimension.playSound("block.barrel.close", location);
    }
  }

  drop(): void {
    if (!this.chestEntity.isValid || this.getChest(this.chestEntity)) return;
    const { dimension, location } = this.chestEntity;
    const inventory = this.chestEntity.getComponent("minecraft:inventory") as
      | EntityInventoryComponent
      | undefined;
    const container = inventory?.container;
    if (!container) return;
    for (let index = 0; index < container.size; index++) {
      const item = container.getItem(index);
      if (!item) continue;
      dimension.spawnItem(item, location);
      container.setItem(index, undefined);
    }
    this.chestEntity.remove();
  }

  private getChest(entity: Entity): Block | undefined {
    if (!entity.isValid) return undefined;
    const chest = entity.dimension.getBlock(entity.location);
    return chest && (chest.hasTag("custom_chest") || chest.hasTag("custom_barrel")) ? chest : undefined;
  }
}
