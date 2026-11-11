// Copied from bedrock-java-fluids/runtime/fluid_blob.js by gen_fluid.mjs. Edit the skill's copy, then regenerate.
// Blob surfaces on Bedrock (fluid_blob_pack.js): per fluid and TILE x TILE area at one height, one tile entity draws
// Java's tops and one side entity per SLOTS open sides draws the sides, instead of one surface entity per block.
// Same contract as fluid_surface.js's SurfaceManager (the driver calls mark, heal and flush): a fluid change marks the
// tiles whose codes it touches, and a dirty tile is rebuilt from one cached read of its blocks within budgetMs per tick.
// A tile is active while some cell's top isn't the plain block's; then all its fluid cells are shaped (the blocks keep
// only their bottoms) and drawn by its entities. Inactive tiles (flat pools) stay plain blocks with no entity.
import { system, world } from "@minecraft/server";
import { TILE, SLOTS, tileOrigin, tileState } from "./fluid_blob_pack.js";

export class BlobManager {
    /** blobs: block id -> { type (fluid id), tile (entity id), sides (entity id) }. */
    constructor({ ns, states, core, inDim, blobs, budgetMs = 2 }) {
        Object.assign(this, { ns, states, core, inDim, blobs, budgetMs });
        this.dirty = new Map(); // "dim|x0,y,z0" -> { dimId, x0, y, z0 }
        this.tiles = new Map(); // "dim|block|x0,y,z0" -> { tile, words, sides: [{ e, words }] } (words: last written)
        this.searched = new Set();
        this.healed = new Set();
        this.types = new Set([...blobs.values()].flatMap((b) => [b.tile, b.sides]));
        system.runInterval(() => this.flush(), 1);
        system.runInterval(() => this.sweep(), 100);
    }

    /** A block changed at p: its code and the codes above and below it (covered, drop-off) sit in up to 4 tiles each. */
    mark(dim, p) {
        for (const y of [p[1] - 1, p[1], p[1] + 1]) {
            const xs = new Set([tileOrigin(p[0] - 1, 0)[0], tileOrigin(p[0] + 1, 0)[0]]);
            const zs = new Set([tileOrigin(0, p[2] - 1)[1], tileOrigin(0, p[2] + 1)[1]]);
            for (const x0 of xs) for (const z0 of zs) this.dirty.set(`${dim.id}|${x0},${y},${z0}`, { dimId: dim.id, x0, y, z0 });
        }
    }

    /** Once per tile per session (a block's slow tick): tiles of worlds saved before this ran, or lost. */
    heal(dim, p) {
        const [x0, z0] = tileOrigin(p[0], p[2]);
        const k = `${dim.id}|${x0},${p[1]},${z0}`;
        if (this.healed.has(k)) return;
        this.healed.add(k);
        this.dirty.set(k, { dimId: dim.id, x0, y: p[1], z0 });
    }

    flush() {
        if (!this.dirty.size) return;
        const start = Date.now();
        for (const [k, v] of this.dirty) {
            if (Date.now() - start > this.budgetMs) break;
            this.dirty.delete(k);
            try { const d = world.getDimension(v.dimId); this.inDim(d, () => this.rebuild(d, v)); } catch (e) { console.warn(`[java-fluids] tile ${k}: ${e}`); }
        }
    }

    rebuild(dim, { x0, y, z0 }) {
        // One read per block for the whole tile: every surface query below goes through this cache.
        const cache = new Map(), core = this.core;
        const view = Object.create(core);
        view.get = (p) => { const k = `${p[0]},${p[1]},${p[2]}`; let b = cache.get(k); if (!b) { b = core.get(p); cache.set(k, b); } return b; };
        const present = new Set();
        for (let i = 0; i < TILE; i++) for (let k = 0; k < TILE; k++) { const f = view.get([x0 + i, y, z0 + k]).fluid; if (f) present.add(f.type); }
        for (const [block, b] of this.blobs) {
            const key = `${dim.id}|${block}|${x0},${y},${z0}`;
            if (!present.has(b.type) && !this.tiles.has(key) && this.searched.has(key)) continue;
            this.apply(dim, key, block, b, x0, y, z0, tileState(view, b.type, x0, y, z0));
        }
    }

    /** The tile's entities from the world: searched once per tile per session at most. */
    entry(dim, key, b, centre) {
        let t = this.tiles.get(key);
        if (t) return t;
        t = { tile: undefined, words: [], sides: [] };
        if (!this.searched.has(key)) {
            this.searched.add(key);
            const found = dim.getEntities({ type: b.tile, location: centre, maxDistance: 0.25 });
            for (const extra of found.slice(1)) extra.remove();
            t.tile = found[0];
            t.sides = dim.getEntities({ type: b.sides, location: centre, maxDistance: 0.25 }).map((e) => ({ e, words: [] }));
        }
        this.tiles.set(key, t);
        return t;
    }

    apply(dim, key, block, b, x0, y, z0, st) {
        const centre = { x: x0 + TILE / 2, y, z: z0 + TILE / 2 };
        const t = this.entry(dim, key, b, centre);
        const shaped = this.states.shaped;
        const setShaped = (on) => {
            for (const p of st.cells) {
                const blk = dim.getBlock({ x: p[0], y: p[1], z: p[2] });
                if (blk?.typeId === block && !!blk.permutation.getState(shaped) !== on) blk.setPermutation(blk.permutation.withState(shaped, on));
            }
        };
        if (!st.active) {
            setShaped(false);
            for (const e of [t.tile, ...t.sides.map((s) => s.e)]) { try { if (e?.isValid) e.remove(); } catch { /* gone */ } }
            this.tiles.delete(key);
            return;
        }
        const ns = this.ns;
        const spawn = (type) => {
            const e = dim.spawnEntity(type, centre);
            e.setRotation({ x: 0, y: 0 });
            // Flipbook clock: the client animates from the entity's age plus this world-tick phase, so every surface
            // shows the same frame at the same time (q.time_stamp does not advance on the client).
            e.setProperty(`${ns}:phase`, system.currentTick % 65536);
            return e;
        };
        const write = (e, names, values, last) => {
            names.forEach((n, i) => {
                const cur = last[i] ?? e.getProperty(`${ns}:${n}`);
                if (cur !== values[i]) e.setProperty(`${ns}:${n}`, values[i]);
                last[i] = values[i];
            });
        };
        if (!t.tile?.isValid) { t.tile = spawn(b.tile); t.words = []; }
        write(t.tile, st.words.map((_, i) => `c${i}`), st.words, t.words);
        const groups = Math.ceil(st.sides.length / SLOTS);
        t.sides = t.sides.filter((s) => s.e?.isValid);
        while (t.sides.length > groups) { try { t.sides.pop().e.remove(); } catch { /* gone */ } }
        while (t.sides.length < groups) t.sides.push({ e: spawn(b.sides), words: [] });
        t.sides.forEach((s, g) => {
            const words = Array.from({ length: SLOTS }, (_, j) => st.sides[g * SLOTS + j] ?? 0);
            write(s.e, words.map((_, j) => `s${j}`), words, s.words);
        });
        setShaped(true);
    }

    /** Tile and side entities not at a tile centre are removed; the others are registered and their tiles rechecked. */
    sweep() {
        for (const id of ["overworld", "nether", "the_end"]) {
            let d;
            try { d = world.getDimension(id); } catch { continue; }
            for (const [block, b] of this.blobs) for (const type of [b.tile, b.sides]) for (const e of d.getEntities({ type })) {
                const l = e.location, x0 = Math.round(l.x - TILE / 2), z0 = Math.round(l.z - TILE / 2), y = Math.round(l.y);
                if (Math.abs(l.x - x0 - TILE / 2) > 0.01 || Math.abs(l.z - z0 - TILE / 2) > 0.01 || Math.abs(l.y - y) > 0.01 || x0 % TILE || z0 % TILE) {
                    try { e.remove(); } catch { /* gone */ }
                    continue;
                }
                const key = `${d.id}|${block}|${x0},${y},${z0}`;
                const t = this.tiles.get(key) ?? { tile: undefined, words: [], sides: [] };
                if (type === b.tile) {
                    if (t.tile === e) continue;
                    if (t.tile?.isValid) { try { e.remove(); } catch { /* gone */ } continue; }
                    t.tile = e;
                    t.words = [];
                } else if (t.sides.some((s) => s.e === e)) continue;
                else t.sides.push({ e, words: [] });
                // a new one (left from a reload or another pack): register it and recheck its tile
                this.tiles.set(key, t);
                this.searched.add(key);
                this.dirty.set(`${d.id}|${x0},${y},${z0}`, { dimId: d.id, x0, y, z0 });
            }
        }
    }
}
