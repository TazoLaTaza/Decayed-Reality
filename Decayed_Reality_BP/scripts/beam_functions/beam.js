import { BEAM_CFG as CONFIG } from "../storm_head/config.js";
import { beamRadiusAt as radiusAt, getBeamHits as hitsFor, tickBeamController } from "../storm_head/beamController.js";
import { collectBeamSources, makeBeamSource } from "../storm_head/source.js";
export const BEAM_CFG = CONFIG;
export const collectBeamSourceData = (dimension) => collectBeamSources().filter(source => !dimension || source.entity.dimension.id === dimension.id);
export const makeBeamSourceData = (source) => makeBeamSource(source) ?? null;
export const beamRadiusAt = (source, t) => radiusAt(source, t);
export const beamPullPoint = (source) => source.origin;
export const getBeamHits = (source) => hitsFor(source).map(hit => hit.entity);
export const raycastEntity = (_rayEntity, sourceEntity) => { if (!sourceEntity)
    return; const source = makeBeamSource(sourceEntity); if (source)
    hitsFor(source); };
export default function beam(_dimension) { tickBeamController(); }
