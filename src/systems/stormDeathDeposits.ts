import {system} from "@minecraft/server";
import type {Dimension,Vector3} from "@minecraft/server";
import {scheduleInterval} from "../core/Scheduler.js";
import {profileCallback,countRuntimeOperation,setRuntimeGauge} from "../core/RuntimePerformance.js";
import {reportCaughtError} from "../core/diagnostics.js";
import {isPermanentMainStormDeath} from "./stormDeathSky.js";

export const stormDeathDepositCount = (growth: number): number =>
  Number.isFinite(growth) ? Math.min(160, Math.ceil(Math.max(0, growth) / 100) * 2) : 0;
const recorded = new WeakSet<object>(),
  jobs: {
    dimension: Dimension;
    origin: Vector3;
    remaining: number;
    total: number;
    radius: number;
    until: number;
  }[] = [];
system.afterEvents.scriptEventReceive.subscribe(
  profileCallback("systems/stormDeathDeposits/start", ({ id, sourceEntity }) => {
    if (
      id !== "decayed:storm_death_deposits" ||
      !sourceEntity?.isValid ||
      recorded.has(sourceEntity) ||
      !isPermanentMainStormDeath(sourceEntity)
    )
      return;
    try {
      const growth = Math.max(
          ...["decayed:procedural_level", "decayed:mass"].map((key) => {
            const value = sourceEntity.getDynamicProperty(key);
            return typeof value === "number" && Number.isFinite(value) ? value : 0;
          }),
        ),
        total = stormDeathDepositCount(growth);
      if (!total) return;
      if (jobs.length >= 8) {
        reportCaughtError(
          "systems/stormDeathDeposits",
          "queue death debris",
          new Error("Eight death debris bursts already active"),
        );
        return;
      }
      jobs.push({
        dimension: sourceEntity.dimension,
        origin: { ...sourceEntity.location },
        remaining: total,
        total,
        radius: Math.min(48, 6 + Math.sqrt(growth) * 0.35),
        until: system.currentTick + 600,
      });
      recorded.add(sourceEntity);
    } catch (error) {
      reportCaughtError("systems/stormDeathDeposits", "capture dying Storm growth", error);
    }
  }),
);
scheduleInterval(
  "systems/stormDeathDeposits",
  "gameplay",
  () => {
    for (let n = 0; n < 2 && jobs.length; n++) {
      const job = jobs.shift()!;
      if (system.currentTick > job.until) {
        reportCaughtError(
          "systems/stormDeathDeposits",
          "finish death debris",
          new Error("Death debris expired in unavailable chunks"),
        );
        continue;
      }
      const angle = (job.total - job.remaining) * 2.399963229728653,
        radius = job.radius * Math.sqrt((job.total - job.remaining + 0.5) / job.total),
        point = {
          x: job.origin.x + Math.cos(angle) * radius,
          y: Math.max(
            job.dimension.heightRange.min + 1,
            Math.min(job.dimension.heightRange.max - 4, job.origin.y + 4),
          ),
          z: job.origin.z + Math.sin(angle) * radius,
        };
      try {
        if (job.dimension.isChunkLoaded(point)) {
          countRuntimeOperation("entityEvents");
          job.dimension.spawnEntity("decayed:flesh_deposit", point);
          job.remaining--;
        }
      } catch (error) {
        reportCaughtError("systems/stormDeathDeposits", "spawn falling flesh deposit", error, {
          cooldownTicks: 100,
        });
      }
      if (job.remaining) jobs.push(job);
    }
    setRuntimeGauge("systems/stormDeathDeposits", "queueDepth", jobs.length);
  },
  1,
);
