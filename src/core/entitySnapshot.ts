import {world} from "@minecraft/server";
import type {Entity,Vector2,Vector3} from "@minecraft/server";

export type DynamicValue = boolean | number | string | Vector3 | undefined;
export interface EntitySnapshot {
  id: string;
  typeId: string;
  position: Vector3;
  rotation: Vector2;
  health?: number;
  nameTag: string;
  tags: string[];
  dynamic: Record<string, DynamicValue>;
  properties: Record<string, boolean | number | string>;
  scores: Record<string, number>;
}
export const snapshotEntity = (entity: Entity, properties: readonly string[]): EntitySnapshot => ({
  id: entity.id,
  typeId: entity.typeId,
  position: { ...entity.location },
  rotation: { ...entity.getRotation() },
  health: entity.getComponent("minecraft:health")?.currentValue,
  nameTag: entity.nameTag,
  tags: entity.getTags(),
  dynamic: Object.fromEntries(
    entity.getDynamicPropertyIds().map((id) => [id, entity.getDynamicProperty(id)]),
  ),
  properties: Object.fromEntries(
    properties.flatMap((id) => {
      const value = entity.getProperty(id);
      return value === undefined ? [] : [[id, value]];
    }),
  ),
  scores: Object.fromEntries(
    world.scoreboard.getObjectives().flatMap((objective) => {
      const value = entity.scoreboardIdentity ? objective.getScore(entity.scoreboardIdentity) : undefined;
      return value === undefined ? [] : [[objective.id, value]];
    }),
  ),
});
export const restoreEntity = (entity: Entity, state: EntitySnapshot): void => {
  entity.teleport(state.position, { rotation: state.rotation, checkForBlocks: false });
  entity.nameTag = state.nameTag;
  for (const tag of entity.getTags())
    if (!state.tags.includes(tag) && tag !== "decayed:reload_rehydrating") entity.removeTag(tag);
  for (const tag of state.tags) entity.addTag(tag);
  for (const id of entity.getDynamicPropertyIds()) if (!(id in state.dynamic)) entity.setDynamicProperty(id);
  for (const [id, value] of Object.entries(state.dynamic)) entity.setDynamicProperty(id, value);
  for (const [id, value] of Object.entries(state.properties)) entity.setProperty(id, value);
  for (const [id, value] of Object.entries(state.scores)) {
    const objective = world.scoreboard.getObjective(id);
    if (!objective) throw new Error(`Reload objective disappeared: ${id}`);
    objective.setScore(entity, value);
  }
  if (state.health !== undefined) {
    const health = entity.getComponent("minecraft:health");
    if (!health) throw new Error("Reload health component missing");
    health.setCurrentValue(state.health);
  }
};
