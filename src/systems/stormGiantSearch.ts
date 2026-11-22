import type {Vector3} from "@minecraft/server";
import type {solveGiantSteps} from "./stormGiantRig.js";
import {beginGiantProfile,giantCount,measureGiant} from "./stormGiantDiagnostics.js";
type Search = ReturnType<typeof solveGiantSteps>;
type Result = Extract<ReturnType<Search["next"]>, { done: true }>["value"];
type Job = {
  owner: string;
  point: Vector3;
  requested: number;
  created: number;
  completed?: number;
  valid: () => boolean;
  search: Search;
  result?: Result;
};
const jobs = new Map<string, Job>();
let cursor = 0;
export const GIANT_SEARCH_METRICS = {
  pending: 0,
  steps: 0,
  completed: 0,
  cancelled: 0,
  lastMs: 0,
  maxMs: 0,
  oldestAge: 0,
  maxAge: 0,
};
export const cancelGiantSearches = (owner: string) => {
  for (const [key, job] of jobs) if (job.owner === owner) jobs.delete(key);
};
export const requestGiantSearch = (
  key: string,
  owner: string,
  point: Vector3,
  tick: number,
  valid: () => boolean,
  create: () => Search,
  tracking: boolean,
) => {
  let job = jobs.get(key);
  if (
    job &&
    (!job.valid() ||
      Math.hypot(point.x - job.point.x, point.y - job.point.y, point.z - job.point.z) > 16 ||
      (job.completed !== undefined && tick - job.completed > (tracking ? 4 : 60)))
  ) {
    jobs.delete(key);
    job = undefined;
  }
  if (!job) {
    const owned = [...jobs].filter(([, entry]) => entry.owner === owner);
    if (owned.length >= 3) jobs.delete(owned.sort((a, b) => a[1].requested - b[1].requested)[0][0]);
    job = { owner, point: { ...point }, requested: tick, created: tick, valid, search: create() };
    jobs.set(key, job);
  }
  job.requested = tick;
  return job.result;
};
export const advanceGiantSearches = (tick: number, budgetMs: number) => {
  const started = Date.now();
  let steps = 0;
  for (const [key, job] of jobs)
    if (!job.valid() || tick - job.requested > 20 || tick - job.created > 160) {
      jobs.delete(key);
      GIANT_SEARCH_METRICS.cancelled++;
    }
  const pending = [...jobs.values()].filter((job) => !job.result);
  while (pending.length && steps < 12 && (steps === 0 || Date.now() - started < budgetMs)) {
    const job = pending[cursor % pending.length];
    cursor = (cursor + 1) % pending.length;
    if (job.result) {
      if (pending.every((entry) => !!entry.result)) break;
      continue;
    }
    beginGiantProfile(job.owner, tick);
    giantCount(job.owner, "searchSteps");
    const step = measureGiant(job.owner, "search", () => job.search.next());
    steps++;
    if (step.done) {
      job.result = step.value;
      job.completed = tick;
      GIANT_SEARCH_METRICS.completed++;
    }
  }
  GIANT_SEARCH_METRICS.pending = [...jobs.values()].filter((job) => !job.result).length;
  GIANT_SEARCH_METRICS.steps = steps;
  GIANT_SEARCH_METRICS.lastMs = Date.now() - started;
  GIANT_SEARCH_METRICS.maxMs = Math.max(GIANT_SEARCH_METRICS.maxMs, GIANT_SEARCH_METRICS.lastMs);
  GIANT_SEARCH_METRICS.oldestAge = 0;
  for (const job of jobs.values())
    if (!job.result)
      GIANT_SEARCH_METRICS.oldestAge = Math.max(GIANT_SEARCH_METRICS.oldestAge, tick - job.created);
  GIANT_SEARCH_METRICS.maxAge = Math.max(GIANT_SEARCH_METRICS.maxAge, GIANT_SEARCH_METRICS.oldestAge);
};
