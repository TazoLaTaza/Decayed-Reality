export type DecadenceCategory = "veins" | "terrain" | "branches" | "ecology" | "support" | "decoration";
const order: DecadenceCategory[] = ["branches", "veins", "terrain", "support", "ecology", "decoration"];
const clock = (): number => {
  const performance = (globalThis as typeof globalThis & { performance?: { now: () => number } }).performance;
  return performance?.now?.() ?? Date.now();
};
type Lane = {
  lastService: number;
  lastAttempt: number;
  budgetDeferrals: number;
  blockedPasses: number;
  maxServiceWait: number;
  reads: number;
  writes: number;
  failed: number;
  last: number;
  runs: number;
  deferred: number;
  wait: number;
  maxWait: number;
  duration: number;
  max: number;
  samples: number[];
};
export class DecadenceWorkScheduler {
  private lanes: Record<string, Lane> = Object.fromEntries(
    order.map((key) => [
      key,
      {
        lastService: 0,
        lastAttempt: 0,
        budgetDeferrals: 0,
        blockedPasses: 0,
        maxServiceWait: 0,
        reads: 0,
        writes: 0,
        failed: 0,
        last: 0,
        runs: 0,
        deferred: 0,
        wait: 0,
        maxWait: 0,
        duration: 0,
        max: 0,
        samples: [] as number[],
      },
    ]),
  );
  private samples: {
    tick: number;
    ms: number;
    reads: number;
    writes: number;
    at: number;
    converted: number;
    placed: number;
    removed: number;
    radius: number;
  }[] = [];
  private cursor = 0;
  private service = 0;
  private enabled = false;
  private previousTick = 0;
  private started = 0;
  private allowance = Infinity;
  private frameTick = 0;
  private frames = 0;
  private readTotal = 0;
  private writeTotal = 0;
  private failures = 0;
  private captureMaximum = 0;
  private stressUntil = 0;
  private gap = 0;
  private currentCategory: DecadenceCategory | undefined;
  private scale = 1;
  private pressureScaling = true;
  private chunks = new Map<string, boolean>();
  private external: Record<string, { calls: number; ms: number; max: number }> = {};
  get active(): boolean {
    return this.enabled;
  }
  get budgetScale(): number {
    return this.scale;
  }
  get exhausted(): boolean {
    return clock() - this.started >= this.allowance * this.scale;
  }
  enable(value: boolean): void {
    this.enabled = value;
  }
  reset(): void {
    this.samples = [];
    this.cursor = 0;
    this.frames = 0;
    this.readTotal = 0;
    this.writeTotal = 0;
    this.failures = 0;
    this.captureMaximum = 0;
    this.chunks.clear();
    this.external = {};
    for (const lane of Object.values(this.lanes)) {
      lane.samples = [];
      lane.budgetDeferrals = 0;
      lane.blockedPasses = 0;
      lane.maxServiceWait = 0;
      lane.reads = 0;
      lane.writes = 0;
      lane.failed = 0;
      lane.runs = 0;
      lane.deferred = 0;
      lane.duration = 0;
      lane.max = 0;
      lane.maxWait = 0;
    }
  }
  stress(tick: number): void {
    this.reset();
    this.enable(true);
    this.stressUntil = tick + 1200;
  }
  begin(tick: number, allowance = Infinity, pressureScaling = true): void {
    this.allowance = allowance;
    this.pressureScaling = pressureScaling;
    if (!pressureScaling) this.scale = 1;
    this.gap = this.previousTick ? Math.max(0, tick - this.previousTick - 1) : 0;
    this.frameTick = tick;
    this.started = clock();
    this.frames++;
    if (this.stressUntil && tick >= this.stressUntil) {
      this.stressUntil = 0;
      this.enabled = false;
    }
  }
  failure(): void {
    if (this.enabled) {
      this.failures++;
      if (this.currentCategory) this.lanes[this.currentCategory].failed++;
    }
  }
  chunk(dimension: string, pos: { x: number; z: number }, loaded: boolean): void {
    if (!this.enabled) return;
    const key = dimension + ":" + Math.floor(pos.x / 16) + "," + Math.floor(pos.z / 16);
    if (!this.chunks.has(key) && this.chunks.size >= 256)
      this.chunks.delete(this.chunks.keys().next().value!);
    this.chunks.set(key, loaded);
  }
  measure<T>(name: string, run: () => T): T {
    if (!this.enabled) return run();
    const started = clock();
    try {
      return run();
    } finally {
      const entry = this.external[name] ?? { calls: 0, ms: 0, max: 0 },
        ms = Math.max(0, clock() - started);
      entry.calls++;
      entry.ms += ms;
      entry.max = Math.max(entry.max, ms);
      this.external[name] = entry;
    }
  }
  run(
    work: Partial<Record<DecadenceCategory, () => void | boolean>>,
    pressure: number,
    counters?: () => { reads: number; writes: number },
    terrainFirst = false,
  ): void {
    this.scale = this.pressureScaling
      ? pressure >= 3
        ? 0.5
        : pressure >= 2
          ? 0.65
          : pressure >= 1
            ? 0.85
            : 1
      : 1;
    const service = ++this.service,
      due = order.filter((key) => work[key]);
    due.sort((a, b) => {
      const age = (key: DecadenceCategory) =>
        Math.min(12, Math.max(0, service - this.lanes[key].lastService));
      const rank = (key: DecadenceCategory) => (terrainFirst && key === "terrain" ? -1 : order.indexOf(key));
      return rank(a) - rank(b) - (age(a) - age(b)) * 0.75;
    });
    let attempted = false;
    for (const key of due) {
      const lane = this.lanes[key],
        wait = this.frameTick - lane.last;
      if (
        (attempted && this.exhausted) ||
        (pressure >= 2 &&
          ((key === "decoration" && service % 4 !== 0) || (key === "ecology" && service % 2 !== 0)))
      ) {
        lane.budgetDeferrals++;
        continue;
      }
      attempted = true;
      lane.maxServiceWait = Math.max(lane.maxServiceWait, this.frameTick - lane.lastAttempt);
      const start = this.enabled ? clock() : 0;
      lane.lastAttempt = this.frameTick;
      let progressed = true;
      const operations = this.enabled ? counters?.() : undefined;
      this.currentCategory = key;
      try {
        progressed = work[key]!() !== false;
      } catch (error) {
        this.failures++;
        throw error;
      } finally {
        if (this.enabled) {
          const elapsed = Math.max(0, clock() - start);
          if (operations && counters) {
            const after = counters();
            lane.reads += after.reads - operations.reads;
            lane.writes += after.writes - operations.writes;
          }
          lane.duration += elapsed;
          lane.max = Math.max(lane.max, elapsed);
          lane.samples[lane.runs % 256] = elapsed;
        }
        this.currentCategory = undefined;
        lane.runs++;
        lane.lastService = service;
        if (progressed) {
          lane.last = this.frameTick;
          lane.wait = 0;
        } else {
          lane.deferred++;
          lane.blockedPasses++;
          lane.wait = wait;
          lane.maxWait = Math.max(lane.maxWait, wait);
        }
      }
    }
  }
  end(reads: number, writes: number, totals = { converted: 0, placed: 0, removed: 0, radius: 0 }): void {
    const ms = Math.max(0, clock() - this.started);
    if (this.enabled) {
      this.captureMaximum = Math.max(this.captureMaximum, ms);
      this.readTotal += reads;
      this.writeTotal += writes;
      this.samples[this.cursor++ % 256] = {
        tick: this.frameTick,
        ms,
        reads,
        writes,
        at: Date.now(),
        ...totals,
      };
    }
    this.previousTick = this.frameTick;
    this.allowance = Infinity;
  }
  snapshot() {
    const quantiles = (values: number[]) => {
      const sorted = [...values].sort((a, b) => a - b),
        at = (p: number) =>
          sorted.length >= 20 ? sorted[Math.max(0, Math.ceil(sorted.length * p) - 1)] : undefined;
      return {
        samples: sorted.length,
        p50: at(0.5),
        p95: at(0.95),
        p99: at(0.99),
        maximum: sorted[sorted.length - 1],
      };
    };
    const samples = [...this.samples].sort((a, b) => a.tick - b.tick),
      first = samples[0],
      last = samples[samples.length - 1],
      seconds = first && last ? (last.at - first.at) / 1000 : 0,
      ticks = first && last ? last.tick - first.tick : 0,
      rate = (key: "converted" | "placed" | "removed" | "radius") =>
        seconds >= 0.05 ? (last[key] - first[key]) / seconds : undefined;
    return {
      enabled: this.enabled,
      clock: "performance.now when available, otherwise Date.now",
      resolution:
        "Date.now fallback resolves whole milliseconds; zero samples do not establish zero CPU time. Quantiles require 20 samples.",
      measurement:
        "synchronous Decadence callbacks only; independent connection worker, engine and other scripts excluded",
      budgetScale: this.scale,
      expansionThrottle: this.pressureScaling
        ? "scheduler-pressure allocation within fixed caps; cosmetic work retains bounded service"
        : "configured spread credits; no scheduler-pressure reduction",
      frames: this.frames,
      sampleCapacity: 256,
      historyTicks: ticks,
      elapsedWallSeconds: seconds,
      conversionsPerWallSecond: rate("converted"),
      veinPlacementsPerWallSecond: rate("placed"),
      veinRemovalsPerWallSecond: rate("removed"),
      radialBlocksPerWallSecond: rate("radius"),
      radialMeasurement: "estimate from realized terrain frontiers, not a historical surface scan",
      reads: this.readTotal,
      writes: this.writeTotal,
      failures: this.failures,
      observedChunks: this.chunks.size,
      observedLoadedChunks: [...this.chunks.values()].filter(Boolean).length,
      observedUnavailableChunks: [...this.chunks.values()].filter((value) => !value).length,
      chunkMeasurement:
        "last observed availability in a bounded 256-chunk capture cache; not the whole world",
      externalCosts: this.external,
      callbackMs: {
        last: last?.ms,
        average: samples.length ? samples.reduce((n, s) => n + s.ms, 0) / samples.length : undefined,
        ...quantiles(samples.map((s) => s.ms)),
        captureMaximum: this.captureMaximum,
      },
      subsystems: Object.fromEntries(
        order.map((key) => {
          const lane = this.lanes[key];
          return [
            key,
            {
              budgetDeferrals: lane.budgetDeferrals,
              blockedPasses: lane.blockedPasses,
              schedulerWaitTicks: Math.max(0, this.frameTick - lane.lastAttempt),
              maxSchedulerWaitTicks: lane.maxServiceWait,
              reads: lane.reads,
              writes: lane.writes,
              failed: lane.failed,
              runs: lane.runs,
              deferred: lane.deferred,
              waitTicks: lane.wait,
              maxWaitTicks: lane.maxWait,
              totalMs: lane.duration,
              captureMaximumMs: lane.max,
              ...quantiles(lane.samples),
            },
          ];
        }),
      ),
      lastTick: this.previousTick,
      schedulerGapTicks: this.gap,
      stressCaptureUntil: this.stressUntil || undefined,
    };
  }
}
