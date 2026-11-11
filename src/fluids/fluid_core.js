// Copied from bedrock-java-fluids/runtime/fluid_core.js by gen_fluid.mjs. Edit the skill's copy, then regenerate.
// Java FlowingFluid, ported line by line (net.minecraft.world.level.material.FlowingFluid, 1.21.x / 26.x decompiled
// via NeoForm; NeoForge BaseFlowingFluid for modded fluids). No Bedrock imports: it runs against a world view, so the
// same code drives the game (fluid_bedrock.js) and the headless tests (tests/sim.mjs).
//
// World view (all synchronous):
//   get(x, y, z) -> { id, solid, washable, container, fluid: { type, amount, falling, source } | null }
//       solid     = Java "collision shape is a full block" (Shapes.block()); Bedrock: block.isLiquidBlocking(LiquidType.Water)
//       washable  = in Java's #washed_away_by_fluids (air, plants, torches, ...), see data/washed_away.json
//       container = a LiquidBlockContainer (waterloggable); custom fluids never enter one
//       fluid     = the fluid in the block, or null. type is a fluid id ("create:honey", "minecraft:water").
//   setFluid(x, y, z, fluidState | null)   null = air
//   destroy(x, y, z, how)                  break the replaced block first: "drop" (water, modded) or "fizz" (lava)
//   schedule(x, y, z, type, delay)         a scheduled fluid tick; ignored when one is already pending (LevelTicks)
//   random()                               [0, 1)
//
// Fluid def: { id, dropOff, tickDelay, slopeFindDistance, canConvertToSource, inWashedTag, destroyMode,
//              replaceRule: "modded" | "water" | "lava", spreadDelay?(old, new, view, x, y, z) }
// Foreign fluids (vanilla water and lava in a Bedrock world) are defs too, used only for their replace rules.

export const DIR = {
    DOWN: [0, -1, 0], UP: [0, 1, 0], NORTH: [0, 0, -1], SOUTH: [0, 0, 1], WEST: [-1, 0, 0], EAST: [1, 0, 0],
};
// Direction.Plane.HORIZONTAL iteration order, and the EnumMap order getSpread's result is applied in.
export const HORIZONTAL = ["NORTH", "EAST", "SOUTH", "WEST"];
const ENUM_ORDER = ["DOWN", "UP", "NORTH", "SOUTH", "WEST", "EAST"];
const OPPOSITE = { DOWN: "UP", UP: "DOWN", NORTH: "SOUTH", SOUTH: "NORTH", WEST: "EAST", EAST: "WEST" };
const MAX_FLUID_HEIGHT = 8 / 9; // 0.8888889F

export const EMPTY = null;
export const flowing = (type, amount, falling) => ({ type, amount, falling: !!falling, source: false });
export const source = (type, falling = false) => ({ type, amount: 8, falling: !!falling, source: true });
const same = (a, b) => !!a && !!b && a.type === b.type && a.amount === b.amount && a.falling === b.falling && a.source === b.source;

export class FluidCore {
    constructor(view, defs) {
        this.view = view;
        this.defs = new Map(defs.map((d) => [d.id, { slopeFindDistance: 4, dropOff: 1, tickDelay: 5, canConvertToSource: false, inWashedTag: false, destroyMode: "drop", replaceRule: "modded", ...d }]));
    }
    def(type) { return this.defs.get(type); }
    at(p, d) { const o = DIR[d]; return [p[0] + o[0], p[1] + o[1], p[2] + o[2]]; }
    get(p) { return this.view.get(p[0], p[1], p[2]); }

    // ---- FluidState helpers
    ownHeight(fs) { return fs ? fs.amount / 9 : 0; }
    height(fs, p) { // FlowingFluid.getHeight: full when the same fluid is above
        if (!fs) return 0;
        const above = this.get(this.at(p, "UP")).fluid;
        return above && above.type === fs.type ? 1 : this.ownHeight(fs);
    }
    isSourceOf(def, fs) { return !!fs && fs.type === def.id && fs.source; }
    canHoldAnyFluid(b) { // container ? true : #washed_away_by_fluids (fluid blocks only when their fluid is in the tag)
        if (b.container) return true;
        if (b.fluid) return this.defs.get(b.fluid.type)?.inWashedTag ?? false;
        return !!b.washable;
    }
    canHoldSpecificFluid(b, type) { return b.container ? type === "minecraft:water" : true; }
    canPassThroughWall(srcB, tgtB) { // full-block collision on either side blocks; other shapes are washed-away plants etc.
        if (tgtB.solid || srcB.solid) return false;
        return true;
    }
    canMaybePassThrough(def, srcB, tgtB) {
        return !this.isSourceOf(def, tgtB.fluid) && this.canHoldAnyFluid(tgtB) && this.canPassThroughWall(srcB, tgtB);
    }
    canPassThrough(def, srcB, tgtB, type) { return this.canMaybePassThrough(def, srcB, tgtB) && this.canHoldSpecificFluid(tgtB, type); }
    canBeReplacedWith(tgtFs, tgtP, otherType, dir) {
        if (!tgtFs) return true; // EmptyFluid.canBeReplacedWith -> true
        const d = this.defs.get(tgtFs.type);
        const rule = d?.replaceRule ?? "modded";
        if (rule === "water") return dir === "DOWN" && !(otherType === "minecraft:water");
        if (rule === "lava") return this.height(tgtFs, tgtP) >= 0.44444445 && otherType === "minecraft:water";
        return dir === "DOWN" && tgtFs.type !== otherType; // BaseFlowingFluid
    }

    // ---- getNewLiquid
    getNewLiquid(def, p, b) {
        let highest = 0, sources = 0;
        for (const d of HORIZONTAL) {
            const rp = this.at(p, d);
            const rb = this.get(rp);
            const fs = rb.fluid;
            if (fs && fs.type === def.id && this.canPassThroughWall(b, rb)) {
                if (fs.source && def.canConvertToSource) sources++;
                highest = Math.max(highest, fs.amount);
            }
        }
        if (sources >= 2) {
            const below = this.get(this.at(p, "DOWN"));
            if (below.solid || this.isSourceOf(def, below.fluid)) return source(def.id, false);
        }
        const above = this.get(this.at(p, "UP"));
        if (above.fluid && above.fluid.type === def.id && this.canPassThroughWall(b, above)) return flowing(def.id, 8, true);
        const amount = highest - def.dropOff;
        return amount <= 0 ? EMPTY : flowing(def.id, amount, false);
    }

    // ---- spread
    spread(def, p, b, fs) {
        if (!fs) return;
        const bp = this.at(p, "DOWN");
        const bb = this.get(bp);
        if (this.canMaybePassThrough(def, b, bb)) {
            const nb = this.getNewLiquid(def, bp, bb);
            const nType = nb ? nb.type : null;
            if (this.canBeReplacedWith(bb.fluid, bp, nType, "DOWN") && this.canHoldSpecificFluid(bb, nType)) {
                this.spreadTo(def, bp, bb, "DOWN", nb);
                if (this.sourceNeighborCount(def, p) >= 3) this.spreadToSides(def, p, fs, b);
                return;
            }
        }
        if (fs.source || !this.isWaterHole(def, b, bb)) this.spreadToSides(def, p, fs, b);
    }
    spreadToSides(def, p, fs, b) {
        let neighbor = fs.amount - def.dropOff;
        if (fs.falling) neighbor = 7;
        if (neighbor > 0) {
            const spreads = this.getSpread(def, p, b);
            for (const d of ENUM_ORDER) {
                if (!spreads.has(d)) continue;
                const np = this.at(p, d);
                this.spreadTo(def, np, this.get(np), d, spreads.get(d));
            }
        }
    }
    spreadTo(def, p, b, dir, target) {
        if (def.spreadTo && def.spreadTo(this, p, b, dir, target)) return; // e.g. lava onto water -> stone
        if (b.container) return; // custom fluids never fill waterloggable blocks
        if (!(b.id === "minecraft:air" && !b.fluid)) this.view.destroy(p[0], p[1], p[2], def.destroyMode);
        this.setAndUpdate(p, target);
    }
    sourceNeighborCount(def, p) {
        let n = 0;
        for (const d of HORIZONTAL) if (this.isSourceOf(def, this.get(this.at(p, d)).fluid)) n++;
        return n;
    }
    isWaterHole(def, topB, bottomB) {
        if (!this.canPassThroughWall(topB, bottomB)) return false;
        return bottomB.fluid && bottomB.fluid.type === def.id ? true : this.canHoldAnyFluid(bottomB) && this.canHoldSpecificFluid(bottomB, def.id);
    }
    getSlopeDistance(def, p, pass, from, b, ctx) {
        let lowest = 1000;
        for (const d of HORIZONTAL) {
            if (d === from) continue;
            const tp = this.at(p, d);
            const tb = ctx.get(tp);
            if (this.canPassThrough(def, b, tb, def.id)) {
                if (ctx.isHole(tp)) return pass;
                if (pass < def.slopeFindDistance) {
                    const v = this.getSlopeDistance(def, tp, pass + 1, OPPOSITE[d], tb, ctx);
                    if (v < lowest) lowest = v;
                }
            }
        }
        return lowest;
    }
    getSpread(def, p, b) {
        let lowest = 1000;
        const result = new Map();
        let ctx = null;
        for (const d of HORIZONTAL) {
            const tp = this.at(p, d);
            const tb = this.get(tp);
            if (this.canMaybePassThrough(def, b, tb)) {
                const nf = this.getNewLiquid(def, tp, tb);
                if (this.canHoldSpecificFluid(tb, nf ? nf.type : null)) {
                    ctx ??= this.spreadContext(def, p);
                    const distance = ctx.isHole(tp) ? 0 : this.getSlopeDistance(def, tp, 1, OPPOSITE[d], tb, ctx);
                    if (distance < lowest) result.clear();
                    if (distance <= lowest) {
                        if (this.canBeReplacedWith(tb.fluid, tp, nf ? nf.type : null, d)) result.set(d, nf);
                        lowest = distance;
                    }
                }
            }
        }
        return result;
    }
    spreadContext(def, origin) {
        const states = new Map(), holes = new Map();
        const key = (p) => `${p[0]},${p[1]},${p[2]}`;
        const core = this;
        return {
            get(p) { const k = key(p); if (!states.has(k)) states.set(k, core.get(p)); return states.get(k); },
            isHole(p) {
                const k = key(p);
                if (!holes.has(k)) holes.set(k, core.isWaterHole(def, this.get(p), core.get(core.at(p, "DOWN"))));
                return holes.get(k);
            },
        };
    }

    // ---- tick (FlowingFluid.tick) and the block-level hooks (LiquidBlock.onPlace / neighborChanged)
    tick(p) {
        let b = this.get(p);
        let fs = b.fluid;
        if (!fs) return;
        const def = this.defs.get(fs.type);
        if (!def || def.foreign) return;
        if (!fs.source) {
            const nf = this.getNewLiquid(def, p, b);
            const delay = def.spreadDelay ? def.spreadDelay(fs, nf, this, p) : def.tickDelay;
            if (!nf) {
                fs = null;
                this.setAndUpdate(p, null);
                b = this.get(p);
            } else if (!same(nf, fs)) {
                // setBlockAndUpdate runs LiquidBlock.onPlace first (schedules tickDelay), so this second schedule is a
                // no-op in Java too: lava's 4x "rising" spreadDelay never takes effect. Kept for parity.
                fs = nf;
                this.setAndUpdate(p, fs);
                this.view.schedule(p[0], p[1], p[2], fs.type, delay);
                b = this.get(p);
            }
        }
        this.spread(def, p, b, fs);
    }
    /** setBlockAndUpdate: the new fluid block schedules itself (onPlace) and its fluid neighbours (neighborChanged). */
    setAndUpdate(p, fs) {
        this.view.setFluid(p[0], p[1], p[2], fs);
        if (fs) this.onPlace(p);
        this.updateNeighbors(p);
    }
    onPlace(p) {
        const fs = this.get(p).fluid;
        const def = fs && this.defs.get(fs.type);
        if (!def || def.foreign) return;
        if (this.interact(def, p)) return;
        this.view.schedule(p[0], p[1], p[2], fs.type, def.tickDelay);
    }
    updateNeighbors(p) {
        for (const d of ENUM_ORDER) this.onPlace(this.at(p, d));
    }
    /** LiquidBlock.shouldSpreadLiquid for this fluid's contact rules (Create: lava next to honey/chocolate). */
    interact(def, p) {
        for (const rule of def.interactions || []) if (rule(this, p)) return true;
        return false;
    }

    // ---- getFlow (entity current and the flowing texture's angle)
    getFlow(p) {
        const fs = this.get(p).fluid;
        if (!fs) return [0, 0, 0];
        let fx = 0, fz = 0;
        for (const d of HORIZONTAL) {
            const np = this.at(p, d);
            const nb = this.get(np);
            const nfs = nb.fluid;
            if (!nfs || nfs.type === fs.type) { // affectsFlow: empty or same
                let nh = this.ownHeight(nfs);
                let dist = 0;
                if (nh === 0) {
                    if (!nb.solid) { // gate-allow: verbatim upstream Java spec wording from bedrock-java-fluids/runtime/fluid_core.js (approximates #blocks_fluid_flow)
                        const below = this.get(this.at(np, "DOWN")).fluid;
                        if (!below || below.type === fs.type) {
                            nh = this.ownHeight(below);
                            if (nh > 0) dist = this.ownHeight(fs) - (nh - MAX_FLUID_HEIGHT);
                        }
                    }
                } else if (nh > 0) dist = this.ownHeight(fs) - nh;
                if (dist !== 0) { fx += DIR[d][0] * dist; fz += DIR[d][2] * dist; }
            }
        }
        let v = [fx, 0, fz];
        if (fs.falling) {
            for (const d of HORIZONTAL) {
                const np = this.at(p, d);
                if (this.isSolidFace(fs, np) || this.isSolidFace(fs, this.at(np, "UP"))) { v = add(norm(v), [0, -6, 0]); break; }
            }
        }
        return norm(v);
    }
    isSolidFace(fs, p) {
        const b = this.get(p);
        if (b.fluid && b.fluid.type === fs.type) return false;
        return b.solid; // isFaceSturdy for a horizontal face of a full block
    }
}
const norm = (v) => { const l = Math.hypot(v[0], v[1], v[2]); return l < 1e-4 ? [0, 0, 0] : [v[0] / l, v[1] / l, v[2] / l]; };
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];

// ---- vanilla parameters (WaterFluid / LavaFluid / BaseFlowingFluid defaults), for configs and tests
export const VANILLA = {
    water: { id: "minecraft:water", dropOff: 1, tickDelay: 5, slopeFindDistance: 4, canConvertToSource: true, inWashedTag: true, destroyMode: "drop", replaceRule: "water" },
    lava: { id: "minecraft:lava", dropOff: 2, tickDelay: 30, slopeFindDistance: 2, canConvertToSource: false, inWashedTag: true, destroyMode: "fizz", replaceRule: "lava" },
    lava_nether: { id: "minecraft:lava", dropOff: 1, tickDelay: 10, slopeFindDistance: 4, canConvertToSource: false, inWashedTag: true, destroyMode: "fizz", replaceRule: "lava" },
    neoforge_default: { dropOff: 1, tickDelay: 5, slopeFindDistance: 4, canConvertToSource: false, inWashedTag: false, destroyMode: "drop", replaceRule: "modded" },
};
/** LavaFluid.getSpreadDelay: a rising, non-falling lava level waits 4x as long 3 times in 4. */
export function lavaSpreadDelay(oldFs, newFs, core, p) {
    const def = core.def(oldFs.type);
    let r = def.tickDelay;
    if (oldFs && newFs && !oldFs.falling && !newFs.falling && core.height(newFs, p) > core.height(oldFs, p) && Math.floor(core.view.random() * 4) !== 0) r *= 4;
    return r;
}
