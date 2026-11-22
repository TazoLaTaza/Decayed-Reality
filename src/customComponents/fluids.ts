import { BlockPermutation, ItemStack, GameMode, system, world } from "@minecraft/server";
import type { Block, Dimension, Player, Vector3 } from "@minecraft/server";
import { scheduleInterval, scheduleNextTick } from "../core/Scheduler.js";
import { countRuntimeOperation, setRuntimeGauge, profileCallback, profileBlockComponent } from "../core/RuntimePerformance.js";
import { reportCaughtError } from "../core/diagnostics.js";
import { state } from "../content/blockState.js";
import { advanceFluid, FLUID_NEIGHBORS, offsetFluid } from "../content/fluidFlow.js";
import type { FluidState, FluidBlock } from "../content/fluidFlow.js";

const ids = ["stormed_blood", "liquified_decadence", "stormed_stomach_acid"];
const canonical = (id: string): string => id === "decayed:concentrated_decay" ? "decayed:liquified_decadence" : id;
const isFluid = (id: string): boolean => id === "decayed:concentrated_decay" || ids.some(name => id === `decayed:${name}`);
const fluidOf = (block: Block): FluidState | undefined => {
    const id = block.typeId;
    if (!isFluid(id)) {
        return;
    }
    const permutation = block.permutation;
    return {
        id: canonical(id),
        source: state(permutation, "decayed:source") === true,
        level: Number(state(permutation, "decayed:level")),
        falling: state(permutation, "decayed:falling") === true,
        covered: state(permutation, "decayed:covered") === true
    };
};

const permutation = (fluid: FluidState) => BlockPermutation.resolve(fluid.id, {
    "decayed:source": fluid.source,
    "decayed:level": fluid.level,
    "decayed:falling": fluid.falling,
    "decayed:covered": !!fluid.covered
});
const pending = new Map<string, {
    dimension: Dimension;
    p: Vector3;
}>();
const key = (dimension: Dimension, p: Vector3) => `${dimension.id}:${p.x},${p.y},${p.z}`;
// Jittered native ticks retry cells that could not enter the bounded queue.
const enqueue = (dimension: Dimension, p: Vector3): void => {
    if (pending.size < 2048) {
        pending.set(key(dimension, p), { dimension, p: { ...p } });
    }
};

const wake = (dimension: Dimension, p: Vector3): void => {
    enqueue(dimension, p);
    for (const d of FLUID_NEIGHBORS) {
        enqueue(dimension, offsetFluid(p, d));
    }
};

const lookup = (dimension: Dimension, p: Vector3, range = dimension.heightRange): Block | undefined => {
    if (p.y < range.min || p.y >= range.max) {
        return;
    }
    try {
        countRuntimeOperation("blockQueries");
        return dimension.getBlock(p);
    } catch (error) {
        if (!/UnloadedChunks|OutOfWorldBoundaries/.test(String(error))) {
            reportCaughtError("content/fluids", "read fluid cell", error);
        }
        return;
    }
};

const step = (dimension: Dimension, p: Vector3, cache: Map<string, FluidBlock | undefined>): void => {
    const range = dimension.heightRange;
    const read = (q: Vector3): FluidBlock | undefined => {
        const k = `${q.x},${q.y},${q.z}`;
        if (cache.has(k)) {
            return cache.get(k);
        }
        const block = lookup(dimension, q, range);
        const value = q.y < range.min || q.y >= range.max ? { empty: false } : block ? { empty: block.isAir, fluid: fluidOf(block) } : undefined;
        cache.set(k, value);
        return value;
    };
    const write = (q: Vector3, fluid?: FluidState): void => {
        const block = lookup(dimension, q, range);
        if (!block || !block.isAir && !isFluid(block.typeId)) {
            return;
        }
        block.setPermutation(fluid ? permutation(fluid) : BlockPermutation.resolve("minecraft:air"));
        cache.set(`${q.x},${q.y},${q.z}`, { empty: !fluid, fluid });
    };
    for (const q of advanceFluid({ read, write }, p)) {
        wake(dimension, q);
    }
};

scheduleInterval("content/fluids", "gameplay", () => {
    const batch: Array<[
        string,
        {
            dimension: Dimension;
            p: Vector3;
        }
    ]> = [];
    const reads = new Map<Dimension, Map<string, FluidBlock | undefined>>();
    for (const entry of pending) {
        batch.push(entry);
        if (batch.length === 64) {
            break;
        }
    }
    for (const [k, job] of batch) {
        pending.delete(k);
        let cache = reads.get(job.dimension);
        if (!cache) {
            cache = new Map();
            reads.set(job.dimension, cache);
        }
        try {
            step(job.dimension, job.p, cache);
        } catch (error) {
            cache.clear();
            reportCaughtError("content/fluids", "advance fluid", error);
        }
    }
    setRuntimeGauge("content/fluids", "retainedEntries", pending.size);
}, 2);
system.beforeEvents.startup.subscribe(({ blockComponentRegistry, itemComponentRegistry }) => {
    blockComponentRegistry.registerCustomComponent("decayed:fluid", profileBlockComponent("content/fluids", {
        onPlace: ({ block }) => wake(block.dimension, block.location),
        onTick: ({ block }) => {
            if (block.typeId === "decayed:concentrated_decay") {
                block.setPermutation(permutation(fluidOf(block)!));
            }
            enqueue(block.dimension, block.location);
        },
        onBreak: ({ block }) => wake(block.dimension, block.location)
    }));
    itemComponentRegistry.registerCustomComponent("decayed:fluid_bucket", {
        onUse: ({ source }) => queueUse(source), onUseOn: ({ source }) => {
            if (source.typeId === "minecraft:player") {
                queueUse(source as Player);
            }
        }
    });
});
const faces: Record<string, Vector3> = {
    Up: { x: 0, y: 1, z: 0 }, Down: { x: 0, y: -1, z: 0 }, North: { x: 0, y: 0, z: -1 }, South: { x: 0, y: 0, z: 1 }, East: { x: 1, y: 0, z: 0 }, West: { x: -1, y: 0, z: 0 }
};

const queued = new Map<string, number>();
const bucketFluid = (id: string): string | undefined => id.endsWith("_bucket") && isFluid(id.slice(0, -7)) ? canonical(id.slice(0, -7)) : undefined;
const useBucket = (player: Player, dimension: Dimension, slot: number, itemId: string, p: Vector3, face: string): void => {
    if (!player.isValid || player.dimension.id !== dimension.id || player.selectedSlotIndex !== slot) {
        return;
    }
    const mode = player.getGameMode();
    if (mode === GameMode.Adventure || mode === GameMode.Spectator) {
        return;
    }
    const inventory = player.getComponent("minecraft:inventory")?.container;
    const held = inventory?.getItem(slot);
    const block = lookup(dimension, p);
    if (!inventory || !held || held.typeId !== itemId || !block || Math.hypot(player.location.x - p.x, player.location.y - p.y, player.location.z - p.z) > 7) {
        return;
    }
    const fluid = bucketFluid(itemId);
    if (fluid) {
        const direction = faces[face];
        if (!direction) {
            return;
        }
        const target = lookup(dimension, offsetFluid(p, direction));
        if (!target?.isAir) {
            return;
        }
        target.setPermutation(permutation({ id: fluid, source: true, falling: false, level: 0 }));
        wake(dimension, target.location);
        if (mode !== GameMode.Creative) {
            inventory.setItem(slot, new ItemStack("minecraft:bucket"));
        }
    } else if (itemId === "minecraft:bucket") {
        const source = fluidOf(block);
        if (!source?.source) {
            return;
        }
        let destination = slot;
        if (held.amount > 1) {
            destination = -1;
            for (let i = 0; i < inventory.size; i++)
                if (!inventory.getItem(i)) {
                    destination = i;
                    break;
                }
            if (destination < 0) {
                return;
            }
        }
        const filled = new ItemStack(`${source.id}_bucket`);
        block.setPermutation(BlockPermutation.resolve("minecraft:air"));
        wake(dimension, p);
        if (destination !== slot) {
            held.amount--;
            inventory.setItem(slot, held);
        }
        inventory.setItem(destination, filled);
    }
};

const queueUse = (player: Player, hit?: {
    p: Vector3;
    face: string;
}): void => {
    try {
        const inventory = player.getComponent("minecraft:inventory")?.container;
        const slot = player.selectedSlotIndex;
        const held = inventory?.getItem(slot);
        if (!held || !bucketFluid(held.typeId) && held.typeId !== "minecraft:bucket") {
            return;
        }
        if (queued.get(player.id) === system.currentTick) {
            return;
        }
        if (!hit) {
            const ray = player.getBlockFromViewDirection({ maxDistance: 6, includeLiquidBlocks: true, includePassableBlocks: true });
            if (!ray) {
                return;
            }
            hit = { p: { ...ray.block.location }, face: ray.face };
        }
        const dimension = player.dimension;
        const id = held.typeId;
        const p = { ...hit.p };
        const face = hit.face;
        queued.set(player.id, system.currentTick);
        scheduleNextTick("content/fluid-bucket", "gameplay", () => {
            queued.delete(player.id);
            try {
                useBucket(player, dimension, slot, id, p, face);
            } catch (error) {
                reportCaughtError("content/fluids", "use bucket", error);
            }
        });
    } catch (error) {
        reportCaughtError("content/fluids", "target bucket", error);
    }
};

world.beforeEvents.playerInteractWithBlock.subscribe(profileCallback("content/fluids/interact", event => {
    const id = event.itemStack?.typeId;
    if (!id || !bucketFluid(id) && !(id === "minecraft:bucket" && isFluid(event.block.typeId))) {
        return;
    }
    event.cancel = true;
    if (event.isFirstEvent) {
        queueUse(event.player, { p: { ...event.block.location }, face: event.blockFace });
    }
}));
world.beforeEvents.itemUse.subscribe(profileCallback("content/fluids/use", event => {
    const id = event.itemStack.typeId;
    if (bucketFluid(id)) {
        event.cancel = true;
        queueUse(event.source);
    } else if (id === "minecraft:bucket") {
        try {
            const hit = event.source.getBlockFromViewDirection({ maxDistance: 6, includeLiquidBlocks: true, includePassableBlocks: true });
            if (hit && isFluid(hit.block.typeId)) {
                event.cancel = true;
                queueUse(event.source, { p: { ...hit.block.location }, face: hit.face });
            }
        } catch (error) {
            reportCaughtError("content/fluids", "target empty bucket", error);
        }
    }
}));
