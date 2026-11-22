import {system,world,GameMode} from "@minecraft/server";
import type {Entity,Vector3} from "@minecraft/server";
import {countRuntimeOperation,setRuntimeGauge} from "../core/RuntimePerformance.js";
import {reportCaughtError} from "../core/diagnostics.js";

export type TentacleCandidate = {
  key: string;
  encounter: string;
  dimension: string;
  points: readonly Vector3[];
  exempt?: boolean;
};
export type TentaclePlayer = { dimension: string; position: Vector3 };
const segmentDistance = (p: Vector3, a: Vector3, b: Vector3) => {
  const x = b.x - a.x,
    y = b.y - a.y,
    z = b.z - a.z,
    length = x * x + y * y + z * z,
    t = length ? Math.max(0, Math.min(1, ((p.x - a.x) * x + (p.y - a.y) * y + (p.z - a.z) * z) / length)) : 0;
  return Math.hypot(p.x - a.x - t * x, p.y - a.y - t * y, p.z - a.z - t * z);
};
export const selectTentacles = (
  candidates: readonly TentacleCandidate[],
  players: readonly TentaclePlayer[],
  prior: ReadonlySet<string>,
  tick: number,
  switched: ReadonlyMap<string, number>,
): Set<string> => {
  const groups = new Map<string, { key: string; distance: number; score: number }[]>(),
    selected = new Set<string>();
  for (const c of candidates) {
    if (c.exempt) {
      selected.add(c.key);
      continue;
    }
    let distance = Infinity;
    for (const p of players)
      if (p.dimension === c.dimension)
        for (let i = 1; i < c.points.length; i++)
          distance = Math.min(distance, segmentDistance(p.position, c.points[i - 1], c.points[i]));
    if (distance > 160) continue;
    const list = groups.get(c.encounter) ?? [];
    list.push({ key: c.key, distance, score: distance - (prior.has(c.key) ? 6 : 0) });
    groups.set(c.encounter, list);
  }
  for (const [encounter, list] of groups) {
    const retained = list.filter((c) => prior.has(c.key));
    const ordered =
      tick - (switched.get(encounter) ?? -Infinity) < 40
        ? [
            ...retained.sort((a, b) => a.score - b.score),
            ...list
              .filter((c) => !prior.has(c.key))
              .sort((a, b) => a.score - b.score || a.key.localeCompare(b.key)),
          ]
        : list.sort((a, b) => a.score - b.score || a.key.localeCompare(b.key));
    for (const c of ordered.slice(0, 3)) selected.add(c.key);
  }
  return selected;
};
const providers: (() => TentacleCandidate[])[] = [],
  switched = new Map<string, number>();
let next = 0,
  selected = new Set<string>(),
  snapshot: TentacleCandidate[] = [];
export const registerTentacleCandidates = (provider: () => TentacleCandidate[]): void => {
  providers.push(provider);
};
export const tentacleEncounter = (storm: Entity): string => {
  const owner = storm.getDynamicProperty("decayed:revive_owner");
  return typeof owner === "string" ? owner : storm.id;
};
export const tentacleSelected = (key: string): boolean => {
  if (system.currentTick >= next) {
    next = system.currentTick + 10;
    const candidates: TentacleCandidate[] = [];
    for (const provider of providers)
      try {
        candidates.push(...provider());
      } catch (error) {
        reportCaughtError("tentacleSelection", "sample eligible chains", error, { cooldownTicks: 100 });
      }
    countRuntimeOperation("entityQueries");
    const players = world
      .getAllPlayers()
      .filter(
        (p) =>
          p.isValid &&
          p.getGameMode() !== GameMode.Spectator &&
          (p.getComponent("minecraft:health")?.currentValue ?? 0) > 0,
      )
      .map((p) => ({ dimension: p.dimension.id, position: p.location }));
    const chosen = selectTentacles(candidates, players, selected, system.currentTick, switched),
      encounters = new Set(candidates.map((c) => c.encounter));
    for (const encounter of encounters)
      if (candidates.some((c) => c.encounter === encounter && selected.has(c.key) !== chosen.has(c.key)))
        switched.set(encounter, system.currentTick);
    for (const encounter of switched.keys()) if (!encounters.has(encounter)) switched.delete(encounter);
    selected = chosen;
    snapshot = candidates;
    setRuntimeGauge(
      "tentacles/selection",
      "activeEntities",
      candidates.filter((c) => !c.exempt && chosen.has(c.key)).length,
    );
  }
  return selected.has(key);
};
export const readTentacleSelection = () => ({
  intervalTicks: 10,
  cooldownTicks: 40,
  hysteresisBlocks: 6,
  limitPerEncounter: 3,
  selected: [...selected],
  candidates: snapshot.map((c) => ({
    key: c.key,
    encounter: c.encounter,
    exempt: !!c.exempt,
    selected: selected.has(c.key),
  })),
});
