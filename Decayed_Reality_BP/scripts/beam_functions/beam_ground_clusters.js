import { GROUND_BEAM_CFG } from "../storm_head/config.js";
import { summonGroundClusters, tickBeamClusters } from "../storm_head/beamClusters.js";
export const GROUND_CLUSTER_CFG = GROUND_BEAM_CFG;
export { summonGroundClusters };
export const tickGroundClusters = () => tickBeamClusters();
export default function beamGroundClusters(source) { return source ? summonGroundClusters(source) : 0; }
