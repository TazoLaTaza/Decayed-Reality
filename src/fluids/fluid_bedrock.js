// Copied from bedrock-java-fluids/runtime/fluid_bedrock.js by gen_fluid.mjs. Edit the skill's copy, then regenerate.
// Bedrock driver for fluid_core.js: reads and writes real blocks, runs Java's scheduled fluid ticks on game ticks
// (with a time budget), forwards block changes as Java neighbour updates, and pushes entities along the current.
//
//   import { startJavaFluids } from "./fluid_bedrock.js";
//   import { FLUID_NS, FLUID_STATES, FLUID_DEFS, WASHABLE } from "./fluids.gen.js";
//   startJavaFluids({ ns: FLUID_NS, states: FLUID_STATES, defs: FLUID_DEFS, washable: WASHABLE });
//
// Other systems that change blocks next to a fluid call notifyFluids(dimension, location), as Java's neighbour updates
// would. Buckets: placeFluidSource / pickupFluidSource. A pack's own block logic (Burnt's tar catching fire) changes a
// fluid with setFluidState and reads Java's surface with surfaceHeightAt; code that only does that imports them from
// fluid_api.js, which has no Bedrock imports. Fluids generated with surfaces get Java's
// sloped tops and sides:
// from blob entities (defs[].blob, fluid_blob.js: one tile entity per 10x10 area) or one entity per block
// (defs[].surface, fluid_surface.js).
import { system, world, BlockPermutation, GameMode, ItemStack, LiquidType } from "@minecraft/server";
import { FluidCore, VANILLA, HORIZONTAL, DIR } from "./fluid_core.js";
import { SurfaceManager, perf } from "./fluid_surface.js";
import { fluidSurface } from "./fluid_render_math.js";
import { setFluidApi } from "./fluid_api.js";
import { BlobManager } from "./fluid_blob.js";

const WATER_IDS = new Set(["minecraft:water", "minecraft:flowing_water"]);
const LAVA_IDS = new Set(["minecraft:lava", "minecraft:flowing_lava"]);
const WATER = LiquidType?.Water ?? "Water";

// isWashable(block): the pack's own washed-away blocks beyond the id list (e.g. any block with minecraft:replaceable).
// surfaceLod: exact surface entities only within this many blocks of a player (0: everywhere; fluid_surface.js).
// surfaceFar: past surfaceLod, far tile entities draw the same surfaces out to this many blocks (fluid_far_pack.js);
// for fluids with sheets (fluid_sheet_pack.js), every shaped block within it is drawn by the fluid's sheets.
export function startJavaFluids({ ns, states, defs, washable, isWashable, budgetMs = 3, entityPush = true, surfaceBudgetMs = 2, surfaceLod = 16, surfaceFar = 64 }) {
    const byBlock = new Map(defs.map((d) => [d.block, d]));
    const byId = new Map(defs.map((d) => [d.id, d]));
    const wash = new Set(washable);
    let dim = null; // the dimension the core is working in right now
    const pending = new Map(); // "dim|x,y,z" -> { due, seq, dimId, p }
    // Keys by due tick, in schedule order, so a tick never scans or sorts the whole queue (an ocean's slow ticks put
    // thousands in it). carry: due keys the budget left over, run first next tick.
    const buckets = new Map();
    let carry = [];
    let seq = 0;

    const decodeLegacy = (type, d) => (d === 0 ? { type, amount: 8, falling: false, source: true } : { type, amount: d >= 8 ? 8 - (d - 8) : 8 - d, falling: d >= 8, source: false });
    const view = {
        get(x, y, z) {
            let b;
            try { b = dim.getBlock({ x, y, z }); } catch { b = undefined; }
            if (!b) return { id: "minecraft:unloaded", solid: true, washable: false, container: false, fluid: null };
            const id = b.typeId;
            const def = byBlock.get(id);
            if (def) {
                const amount = b.permutation.getState(states.amount) ?? 8;
                const falling = !!b.permutation.getState(states.falling);
                return { id, solid: false, washable: false, container: false, fluid: { type: def.id, amount, falling, source: amount === 8 && !falling } };
            }
            if (WATER_IDS.has(id) || LAVA_IDS.has(id)) {
                const type = WATER_IDS.has(id) ? "minecraft:water" : "minecraft:lava";
                return { id, solid: false, washable: true, container: false, fluid: decodeLegacy(type, b.permutation.getState("liquid_depth") ?? 0) };
            }
            let washableHere = b.isAir || wash.has(id);
            if (!washableHere && isWashable) { try { washableHere = !!isWashable(b); } catch { washableHere = false; } }
            if (!washableHere && typeof b.canBeDestroyedByLiquidSpread === "function") {
                try { washableHere = !!(b.canBeDestroyedByLiquidSpread(WATER) || b.liquidSpreadCausesSpawn?.(WATER)); } catch { washableHere = false; }
            }
            let container = false;
            if (!washableHere) { try { container = !!b.isWaterlogged || (typeof b.canContainLiquid === "function" && b.canContainLiquid(WATER)); } catch { container = false; } }
            let solid = false;
            if (!washableHere && typeof b.isLiquidBlocking === "function") {
                try { solid = !!b.isLiquidBlocking(WATER); } catch { solid = false; }
            }
            return { id, solid, washable: washableHere, container, fluid: null };
        },
        setFluid(x, y, z, fs) {
            const b = dim.getBlock({ x, y, z });
            if (!b) return;
            surfaces?.mark(dim, [x, y, z]);
            if (!fs) { b.setType("minecraft:air"); refreshCovered(x, y - 1, z); return; }
            const def = byId.get(fs.type);
            if (!def) return; // vanilla water/lava are the engine's; never written from here
            const st = { [states.amount]: fs.amount, [states.falling]: !!fs.falling, [states.covered]: isSameAbove(def, x, y, z) };
            if (states.shaped && (def.surface || def.blob)) st[states.shaped] = b.typeId === def.block && !!b.permutation.getState(states.shaped); // the surface pass decides; no flat frame meanwhile
            // The pack's own states on the block (extra_states, e.g. Burnt's flaming tar spread flag) survive a flow update.
            let perm = b.typeId === def.block ? b.permutation : BlockPermutation.resolve(def.block);
            for (const [k, v] of Object.entries(st)) perm = perm.withState(k, v);
            b.setPermutation(perm);
            refreshCovered(x, y - 1, z);
        },
        destroy(x, y, z, how) {
            if (how === "fizz") { this.setBlock(x, y, z, "minecraft:air"); this.fizz(x, y, z); return; }
            dim.runCommand(`setblock ${x} ${y} ${z} air destroy`); // Block.dropResources
        },
        setBlock(x, y, z, id) { try { dim.getBlock({ x, y, z })?.setType(id); } catch { /* unloaded */ } },
        fizz(x, y, z) { dim.playSound("random.fizz", { x: x + 0.5, y: y + 0.5, z: z + 0.5 }, { volume: 0.5, pitch: 2.6 }); }, // levelEvent 1501
        schedule(x, y, z, type, delay) {
            const key = `${dim.id}|${x},${y},${z}`;
            if (pending.has(key)) return;
            const due = system.currentTick + delay;
            pending.set(key, { due, seq: seq++, dimId: dim.id, p: [x, y, z] });
            const b = buckets.get(due);
            if (b) b.push(key); else buckets.set(due, [key]);
        },
        random: Math.random,
    };
    const isSameAbove = (def, x, y, z) => { try { return dim.getBlock({ x, y: y + 1, z })?.typeId === def.block; } catch { return false; } };
    function refreshCovered(x, y, z) {
        let b; try { b = dim.getBlock({ x, y, z }); } catch { return; }
        const def = b && byBlock.get(b.typeId);
        if (!def) return;
        const want = isSameAbove(def, x, y, z);
        if (!!b.permutation.getState(states.covered) !== want) b.setPermutation(b.permutation.withState(states.covered, want));
    }

    const core = new FluidCore(view, [
        ...defs.map((d) => ({ ...d, interactions: d.lava ? [lavaContact(d.lava)] : [] })),
        { ...VANILLA.water, foreign: true },
        { ...VANILLA.lava, foreign: true },
    ]);
    const inDim = (d, fn) => { const prev = dim; dim = d; try { return fn(); } finally { dim = prev; } };
    const surfaceOf = new Map(defs.filter((d) => d.surface).map((d) => [d.block, d.surface]));
    const tileOf = new Map(defs.filter((d) => d.surface && d.far).map((d) => [d.block, d.far]));
    const sheetOf = new Map(defs.filter((d) => d.surface && d.sheet).map((d) => [d.block, d.sheet]));
    const blobs = new Map(defs.filter((d) => d.blob).map((d) => [d.block, { type: d.id, ...d.blob }]));
    const managers = !states.shaped ? [] : [
        ...(surfaceOf.size ? [new SurfaceManager({ ns, states, core, inDim, surfaceOf, tileOf, sheetOf, budgetMs: surfaceBudgetMs, lodRadius: surfaceLod, farRadius: surfaceFar })] : []),
        ...(blobs.size ? [new BlobManager({ ns, states, core, inDim, blobs, budgetMs: surfaceBudgetMs })] : []),
    ];
    const surfaces = managers.length ? {
        mark: (d, p) => { for (const m of managers) m.mark(d, p); },
        heal: (d, p) => { for (const m of managers) m.heal(d, p); },
        flush: () => { for (const m of managers) m.flush(); },
    } : null;

    // ---- scheduled ticks, in due order, within the budget (the rest wait a tick: Java runs them all)
    system.runInterval(() => {
        if (!pending.size) return;
        const now = system.currentTick, start = Date.now();
        let due = carry;
        for (const t of [...buckets.keys()].filter((t) => t <= now).sort((a, b) => a - b)) { due = due.concat(buckets.get(t)); buckets.delete(t); }
        let i = 0;
        for (; i < due.length && Date.now() - start <= budgetMs; i++) {
            const k = due[i], v = pending.get(k);
            if (!v) continue;
            pending.delete(k);
            try { inDim(world.getDimension(v.dimId), () => core.tick(v.p)); } catch (e) { console.warn(`[java-fluids] tick ${k}: ${e}`); }
        }
        perf.add("fluid ticks", Date.now() - start, i);
        carry = due.slice(i);
        // Surfaces in the same tick as the blocks that changed them: Java never shows a flat top for a frame before
        // the slope, so neither may we (the block write and the entity update reach the client together).
        surfaces?.flush();
    }, 1);

    // ---- Java neighbour updates from the world
    const notify = (d, loc) => inDim(d, () => {
        const p = [Math.floor(loc.x), Math.floor(loc.y), Math.floor(loc.z)];
        core.onPlace(p);
        core.updateNeighbors(p);
        refreshCovered(p[0], p[1] - 1, p[2]);
        surfaces?.mark(d, p);
    });
    world.afterEvents.playerPlaceBlock.subscribe((e) => notify(e.block.dimension, e.block.location));
    world.afterEvents.playerBreakBlock.subscribe((e) => notify(e.block.dimension, e.block.location));
    world.afterEvents.blockExplode.subscribe((e) => notify(e.dimension, e.block.location));
    world.afterEvents.pistonActivate.subscribe((e) => { for (const l of e.piston.getAttachedBlocksLocations?.() ?? []) notify(e.dimension, l); notify(e.dimension, e.block.location); });

    // ---- custom component: placement by anything (setType, commands, structures) and the slow heal/lava tick (missed
    // neighbour updates, ticks lost on reload)
    system.beforeEvents.startup.subscribe(({ blockComponentRegistry }) => {
        // The heal: surfaces of saved worlds, Java ticks lost on reload, missed neighbour updates, vanilla lava contact.
        // Random ticks by default (gen_fluid.mjs: cost follows chunks, not fluid blocks); the looping tick only on
        // blocks of packs that set tick_interval.
        const heal = (b) => {
            inDim(b.dimension, () => {
                const p = [b.location.x, b.location.y, b.location.z];
                const fs = view.get(...p).fluid;
                if (!fs) return;
                surfaces?.heal(b.dimension, p);
                const def = core.def(fs.type);
                if (def?.interactions?.length && core.interact(def, p)) return;
                // Sources too: Bedrock reports no event for some neighbour changes (a sticky piston pulling a block
                // out, other scripts, commands), and Java's tick on an unchanged block does nothing new.
                view.schedule(...p, fs.type, def.tickDelay);
            });
        };
        blockComponentRegistry.registerCustomComponent(`${ns}:java_fluid`, {
            onPlace(e) { system.run(() => notify(e.block.dimension, e.block.location)); },
            onRandomTick(e) { heal(e.block); },
        });
        blockComponentRegistry.registerCustomComponent(`${ns}:java_fluid_tick`, {
            onTick(e) {
                // A block that ticks faster than 20 (tick_interval, for the pack's own components on it) does this slow
                // work about once every 20 ticks.
                const every = byBlock.get(e.block.typeId)?.tickInterval || 20;
                if (every < 20 && Math.random() * 20 >= every) return;
                heal(e.block);
            },
        });
    });

    // Java's current pushes mobs, players and items, never our own surface entities (they would drift with the flow).
    const noPush = new Set([...surfaceOf.values(), ...tileOf.values(), ...sheetOf.values(), ...[...blobs.values()].flatMap((b) => [b.tile, b.sides])]);
    if (entityPush) system.runInterval(() => perf.time("entity current", () => pushEntities(core, byBlock, inDim, noPush)), 1);

    // ---- buckets (defs[].bucket): Java BucketItem.emptyContents. The clicked block takes the source when the fluid can
    // replace it (air, washable, flowing fluid of this kind), else the block in front of the clicked face. Decided in
    // the before event (read-only) so the interaction is cancelled only when the pour will happen.
    const byBucket = new Map(defs.filter((d) => d.bucket).map((d) => [d.bucket, d]));
    const FACE = { Up: [0, 1, 0], Down: [0, -1, 0], North: [0, 0, -1], South: [0, 0, 1], West: [-1, 0, 0], East: [1, 0, 0] };
    if (byBucket.size) world.beforeEvents.playerInteractWithBlock.subscribe((e) => {
        const def = byBucket.get(e.itemStack?.typeId);
        if (!def || e.isFirstEvent === false) return;
        const d = e.block.dimension;
        const takes = (p) => inDim(d, () => { const b = view.get(...p); return b.washable || (b.fluid?.type === def.id && !b.fluid.source); });
        const c = [e.block.location.x, e.block.location.y, e.block.location.z];
        const o = FACE[e.blockFace] ?? [0, 1, 0];
        const target = takes(c) ? c : takes([c[0] + o[0], c[1] + o[1], c[2] + o[2]]) ? [c[0] + o[0], c[1] + o[1], c[2] + o[2]] : null;
        if (!target) return;
        e.cancel = true;
        const player = e.player;
        system.run(() => inDim(d, () => {
            const b = view.get(...target);
            if (b.washable && b.id !== "minecraft:air") view.destroy(...target, "drop");
            core.setAndUpdate(target, { type: def.id, amount: 8, falling: false, source: true });
            try { d.playSound("bucket.empty_water", { x: target[0] + 0.5, y: target[1] + 0.5, z: target[2] + 0.5 }); } catch { /* sound */ }
            try {
                if (player.getGameMode() === GameMode.Creative) return;
                const inv = player.getComponent("inventory")?.container;
                const slot = player.selectedSlotIndex;
                if (inv?.getItem(slot)?.typeId === def.bucket) inv.setItem(slot, new ItemStack("minecraft:bucket", 1));
            } catch { /* inventory */ }
        }));
    });

    const api = {
        core, notify,
        place(d, loc, fluidId) { const def = byId.get(fluidId); if (!def) return false; inDim(d, () => core.setAndUpdate([Math.floor(loc.x), Math.floor(loc.y), Math.floor(loc.z)], { type: fluidId, amount: 8, falling: false, source: true })); return true; },
        pickup(d, loc) {
            return inDim(d, () => {
                const p = [Math.floor(loc.x), Math.floor(loc.y), Math.floor(loc.z)];
                const fs = view.get(...p).fluid;
                if (!fs || !fs.source || !byId.has(fs.type)) return null;
                core.setAndUpdate(p, null);
                return fs.type;
            });
        },
        fluidAt(d, loc) { return inDim(d, () => view.get(Math.floor(loc.x), Math.floor(loc.y), Math.floor(loc.z)).fluid); },
        set(d, loc, fs) {
            if (fs && !byId.has(fs.type)) return false;
            const p = [Math.floor(loc.x), Math.floor(loc.y), Math.floor(loc.z)];
            const amount = fs ? Math.max(1, Math.min(8, Math.round(fs.amount))) : 0;
            inDim(d, () => core.setAndUpdate(p, fs ? { type: fs.type, amount, falling: !!fs.falling, source: amount === 8 && !fs.falling } : null));
            return true;
        },
        surfaceY(d, loc, lx, lz) {
            return inDim(d, () => {
                const p = [Math.floor(loc.x), Math.floor(loc.y), Math.floor(loc.z)];
                const s = fluidSurface(core, p);
                if (!s) return null;
                const u = Math.max(0, Math.min(1, lx)), v = Math.max(0, Math.min(1, lz)), c = s.corners;
                return (c.nw * (1 - u) + c.ne * u) * (1 - v) + (c.sw * (1 - u) + c.se * u) * v;
            });
        },
        isOurs(type) { return byId.has(type); },
    };
    setFluidApi(api);
    return api;
}

// The query side lives in fluid_api.js (no imports), so code that only reads fluids needn't load this driver.
export { notifyFluids, placeFluidSource, pickupFluidSource, fluidAt, setFluidState, surfaceHeightAt, findFluidSourceInView } from "./fluid_api.js";

/**
 * Java FluidInteractionRegistry rule registered on LAVA (Create: honey/chocolate): lava whose UP or horizontal
 * neighbour is this fluid becomes `source` (lava source) or `flowing` (flowing lava). Seen from this fluid: lava below
 * it or beside it. The fluid itself is not consumed, so the rule never stops its tick.
 */
function lavaContact({ source, flowing }) {
    return (core, p) => {
        for (const d of ["DOWN", ...HORIZONTAL]) {
            const o = DIR[d];
            const lp = [p[0] + o[0], p[1] + o[1], p[2] + o[2]];
            const fs = core.get(lp).fluid;
            if (fs?.type !== "minecraft:lava") continue;
            core.view.setBlock(lp[0], lp[1], lp[2], fs.source ? source : flowing);
            core.view.fizz(lp[0], lp[1], lp[2]);
        }
        return false;
    };
}

// ---- Java EntityFluidInteraction current: sum getFlow over the fluid blocks the entity overlaps, scale by the
// fluid's motionScale (water 0.014), players get the average, others the normalized sum, minimum push 0.0045.
function pushEntities(core, byBlock, inDim, noPush) {
    for (const player of world.getAllPlayers()) {
        const d = player.dimension;
        // Surface entities are filtered by the engine (family), before any script object exists: a pour or a shore puts
        // hundreds within 24 blocks, and the push ran over each of them every tick.
        for (const e of d.getEntities({ location: player.location, maxDistance: 24, excludeFamilies: ["fluid_surface"] })) {
            if (noPush.has(e.typeId)) continue;
            const loc = e.location;
            let acc = [0, 0, 0], n = 0, scale = 0;
            inDim(d, () => {

                for (const dy of [0, 1]) {
                    const p = [Math.floor(loc.x), Math.floor(loc.y) + dy, Math.floor(loc.z)];
                    const b = core.get(p);
                    const def = b.fluid && byBlock.get(b.id);
                    if (!def) continue;
                    const top = p[1] + core.height(b.fluid, p);
                    if (top < loc.y) continue;
                    let f = core.getFlow(p);
                    const h = top - loc.y;
                    if (h < 0.4) f = f.map((v) => v * h);
                    acc = [acc[0] + f[0], acc[1] + f[1], acc[2] + f[2]];
                    n++;
                    scale = def.motionScale ?? 0.014;
                }
            });
            if (!n || acc[0] ** 2 + acc[1] ** 2 + acc[2] ** 2 < 1e-5) continue;
            const isPlayer = e.typeId === "minecraft:player";
            const len = Math.hypot(...acc);
            let imp = isPlayer ? acc.map((v) => v / n) : acc.map((v) => v / len);
            imp = imp.map((v) => v * scale);
            const vel = e.getVelocity();
            if (Math.abs(vel.x) < 0.003 && Math.abs(vel.z) < 0.003 && Math.hypot(...imp) < 0.0045) { const l = Math.hypot(...imp) || 1; imp = imp.map((v) => (v / l) * 0.0045); }
            try {
                if (isPlayer) e.applyKnockback({ x: imp[0], z: imp[2] }, imp[1]);
                else e.applyImpulse({ x: imp[0], y: imp[1], z: imp[2] });
            } catch { /* entities that refuse impulses */ }
        }
    }
}
