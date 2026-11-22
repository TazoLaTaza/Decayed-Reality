import type { Dimension, Entity, Vector3 } from "@minecraft/server";
import { BEAM_CFG as CONFIG } from "../storm_head/config.js";
import { beamRadiusAt as radiusAt, getBeamHits as hitsFor, tickBeamController } from "../storm_head/beamController.js";
import { collectBeamSources, makeBeamSource } from "../storm_head/source.js";
import type { BeamSourceData } from "../storm_head/source.js";

export type { BeamSourceData };
export const BEAM_CFG = CONFIG;
export const collectBeamSourceData = (dimension?: Dimension | null): BeamSourceData[] =>
  collectBeamSources().filter((source) => !dimension || source.entity.dimension.id === dimension.id);
export const makeBeamSourceData = (source: Entity): BeamSourceData | null => makeBeamSource(source) ?? null;
export const beamRadiusAt = (source: BeamSourceData, t: number): number => radiusAt(source, t);
export const beamPullPoint = (source: BeamSourceData): Vector3 => source.origin;
export const getBeamHits= (source: BeamSourceData): Entity[] => hitsFor(source).map((hit) => hit.entity);
export const raycastEntity = (_rayEntity: Entity, sourceEntity?: Entity): void => {
  if (!sourceEntity) return;
  const source = makeBeamSource(sourceEntity);
  if (source) hitsFor(source);
};
export default function beam(_dimension?: Dimension | null): void {
  tickBeamController();
}
