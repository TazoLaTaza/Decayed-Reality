import type {Dimension,TickingAreaManager} from "@minecraft/server";
import type {Position} from "./network.js";
type Lease = { name: string; dimension: string; x: number; z: number; ready: boolean; expires: number };
export class OutbreakChunkLeases {
  private leases = new Map<string, Lease>();
  private initialized = false;
  private sequence = 0;
  constructor(
    private manager: () => TickingAreaManager,
    private failed: (error: unknown) => void,
    private clock = () => Date.now(),
  ) {}
  private initialize(): void {
    if (this.initialized) return;
    const manager = this.manager();
    for (const area of manager.getAllTickingAreas())
      if (area.identifier.startsWith("decayed_outbreak_")) manager.removeTickingArea(area.identifier);
    this.initialized = true;
  }
  request(key: string, dimension: Dimension, pos: Position, time = this.clock()): boolean {
    this.initialize();
    const existing = this.leases.get(key);
    if (existing) return existing.ready;
    if (this.leases.size >= 8) return false;
    const x = Math.floor(pos.x / 16) * 16,
      z = Math.floor(pos.z / 16) * 16,
      options = { dimension, from: { x, y: 0, z }, to: { x: x + 15, y: 0, z: z + 15 } },
      manager = this.manager();
    if (!manager.hasCapacity(options)) return false;
    const lease: Lease = {
      name: "decayed_outbreak_" + this.sequence++,
      dimension: dimension.id,
      x,
      z,
      ready: false,
      expires: time + 50000,
    };
    this.leases.set(key, lease);
    const fail = (error: unknown) => {
      if (this.leases.get(key) === lease) lease.expires = this.clock();
      this.failed(error);
    };
    try {
      manager.createTickingArea(lease.name, options).then(() => {
        if (this.leases.get(key) !== lease) {
          try {
            if (manager.hasTickingArea(lease.name)) manager.removeTickingArea(lease.name);
          } catch (error) {
            this.failed(error);
          }
          return;
        }
        lease.ready = true;
        lease.expires = this.clock() + 50000;
      }, fail);
    } catch (error) {
      fail(error);
    }
    return lease.ready;
  }
  step(time = this.clock()): void {
    this.initialize();
    for (const [key, lease] of this.leases)
      if (time >= lease.expires) {
        try {
          const manager = this.manager();
          if (manager.hasTickingArea(lease.name)) manager.removeTickingArea(lease.name);
          this.leases.delete(key);
        } catch (error) {
          this.failed(error);
        }
        break;
      }
  }
  contains(dimension: string, pos: Position): boolean {
    return [...this.leases.values()].some(
      (lease) =>
        lease.ready &&
        lease.dimension === dimension &&
        pos.x >= lease.x &&
        pos.x < lease.x + 16 &&
        pos.z >= lease.z &&
        pos.z < lease.z + 16,
    );
  }
  diagnostics() {
    return {
      enabled: true,
      anchors: this.leases.size,
      loaded: [...this.leases.values()].filter((lease) => lease.ready).length,
      limit: 8,
      durationSeconds: 50,
    };
  }
}
