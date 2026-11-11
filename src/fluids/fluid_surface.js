// Copied from bedrock-java-fluids/runtime/fluid_surface.js by gen_fluid.mjs. Edit the skill's copy, then regenerate.
// Java fluid surfaces on Bedrock (references/surface-rendering.md): a fluid block whose top isn't flat at its own
// height, or that shows the flowing texture, gets the `fluid_shaped` state (its block model keeps only the bottom) and
// one surface entity drawing Java's sloped top and sides from the four corner heights (fluid_render_math.js).
// Flat blocks (pool interiors, still sources) stay plain blocks with no entity.
//
// LOD (lodRadius, default 16): only shaped blocks within that many blocks of a player get their entity; farther ones
// show the plain stepped block, which animates with the block flipbook. The manager remembers every shaped block and
// re-checks them against player positions every 10 ticks (4 blocks of hysteresis), so the entity count follows what
// players can see closely, not the size of the fluid (an ocean shore was 600 entities; tests/bench.mjs).
// The entity also gets its pose (fluid_render_math.js planeParams) as properties, computed here once per change.
// Far tiles (farRadius, default 64; fluid_far_pack.js): shaped blocks past lodRadius and within farRadius are slots of
// packed tile entities (up to 16 blocks of one 8 x 8 area at one height each), which draw the same Java tops (the plain
// stepped block looked wrong past 16, 2026-10-27). They stay shaped; a far block showing a side keeps its own entity;
// past farRadius the plain block shows.
//
// Sheets (sheetOf; fluid_sheet_pack.js), when the fluid has a sheet entity: every shaped block within farRadius of a
// player is a member of its fluid's sheets instead (no per-block entities, no far tiles): a few entities per view, each
// a compressed stream of up to 96 exact tops and 48 side faces. Each 32 x 32 column tile has its own sheets, re-encoded
// at most every SHEET_TICKS when a member changed. Past farRadius the plain block shows.
//
// The driver (fluid_bedrock.js) calls mark() for every fluid change and neighbour update, and flush() right after its
// fluid ticks, so a new or changed block gets its slope in the same tick (no flat frame); the manager's own interval
// picks up the rest (neighbour updates, heals) within budgetMs per tick. Entities carry: <ns>:h_nw/h_ne/h_se/h_sw (blocks, 0..1) and <ns>:shape = faces bits
// (1 up, 2 north, 4 east, 8 south, 16 west) + 32 * cell (0 still, 1..K = FLOW_DIRS index + 1, Java's exact direction).
import { system, world } from "@minecraft/server";
import { fluidSurface, planeParams } from "./fluid_render_math.js";
import { flowCell } from "./fluid_blob_pack.js";
import { FAR_AREA, FAR_SLOTS, farOrigin, farPos, farWords, tileable } from "./fluid_far_pack.js";
import { sheetBlock, sheetEncode, sheetTile, SHEET_PROPS } from "./fluid_sheet_pack.js";
const EPS = 1e-4;
const SHEET_TICKS = 4; // a tile's sheets are re-encoded at most this often (a pour changes blocks every few ticks)

/**
 * Server time per part of the fluid runtime, summed and written to the ContentLog every PERF_TICKS as one warning line
 * ("[java-fluids] perf ..."): the sheets lagged the server in game (2026-10-28) with a clean log and no way to see
 * which part. Date.now() has 1 ms steps, so only sums over many calls mean much.
 * Off by default (it filled every pack's ContentLog every 10 s): set perf.log = true to profile.
 */
const PERF_TICKS = 200;
export const perf = {
    log: false,
    t: new Map(), // name -> [ms, calls, items]
    add(name, ms, items = 0) { const r = this.t.get(name) ?? [0, 0, 0]; r[0] += ms; r[1]++; r[2] += items; this.t.set(name, r); },
    time(name, fn, items = 0) { const s = Date.now(); try { return fn(); } finally { this.add(name, Date.now() - s, items); } },
    report() {
        if (!this.t.size) return;
        if (!this.log) { this.t.clear(); return; }
        const secs = PERF_TICKS / 20, parts = [...this.t].sort((a, b) => b[1][0] - a[1][0]).map(([n, [ms, calls, items]]) => `${n} ${(ms / secs).toFixed(1)} ms/s (${calls} calls${items ? `, ${items} items` : ""})`);
        console.warn(`[java-fluids] perf over ${secs} s: ${parts.join("; ")}`);
        this.t.clear();
    },
};
system.runInterval(() => perf.report(), PERF_TICKS);

/** Pure: the properties of a surface entity for this block, or null when the plain block model already matches Java. */
export function surfaceShape(core, p, plainHeight) {
    const s = fluidSurface(core, p);
    if (!s) return null;
    const c = s.corners;
    const flat = [c.nw, c.ne, c.se, c.sw].every((h) => Math.abs(h - plainHeight) < EPS);
    const flowing = s.faces.up && s.angle !== null;
    if (flat && !flowing) return null;
    const f = s.faces;
    const faces = (f.up ? 1 : 0) | (f.north ? 2 : 0) | (f.east ? 4 : 0) | (f.south ? 8 : 0) | (f.west ? 16 : 0);
    let cell = 0;
    if (s.angle !== null) {
        cell = flowCell(s.angle);
    }
    return { nw: c.nw, ne: c.ne, se: c.se, sw: c.sw, shape: faces + 32 * cell };
}

export class SurfaceManager {
    /**
     * surfaceOf: block id -> surface entity id; tileOf: block id -> far tile entity id (none: no far tiles); sheetOf:
     * block id -> sheet entity id (sheets replace both for those fluids).
     */
    constructor({ ns, states, core, inDim, surfaceOf, tileOf = new Map(), sheetOf = new Map(), budgetMs = 2, lodRadius = 16, farRadius = 64 }) {
        Object.assign(this, { ns, states, core, inDim, surfaceOf, tileOf, sheetOf, budgetMs, lodRadius, farRadius: lodRadius && tileOf.size ? farRadius : 0, sheetRadius: farRadius });
        this.sets = new Map(); // "dim|sheet type" -> { dimId, type, blocks: Map("x,y,z" -> sheetBlock), ents: sheet entities, dirty, at }
        this.memberOf = new Map(); // "dim|x,y,z" -> its set key, while the block belongs in a sheet
        // "dim|x,y,z" -> set key, while a written sheet draws the block. The shaped state (block top hidden) follows this,
        // not membership: a block is shaped when its sheet is written, never before (no hole while the set waits for
        // its next write), and stays shaped until a write leaves it out (no doubled top).
        this.drawnBy = new Map();
        this.sheetIds = new Set(); // ids of our sheet entities this session (others found by the sweep are stale)
        this.areas = new Map(); // "dim|type|x0,y,z0" -> { dimId, type, o: [x0, y, z0], blocks: Map(pos -> shape), pages: entities }
        this.slotOf = new Map(); // "dim|x,y,z" -> its area key, while the block is a far slot
        this.dirtyAreas = new Set();
        this.pageIds = new Set(); // ids of our tile entities this session (others found by the sweep are stale)
        this.wanted = new Map(); // "dim|x,y,z" -> { dimId, p }: every block whose top isn't the plain block's, near or far
        this.players = [];
        this.playersTick = -1;
        this.dirty = new Map(); // "dim|x,y,z" -> { dimId, p }
        this.healed = new Set();
        // Our own surface entities by block: rebuilds never search the world (getEntities was the lag: every change
        // marked 27 blocks and each non-fluid one searched for an entity to delete).
        this.ents = new Map(); // "dim|x,y,z" -> entity
        this.searched = new Set(); // blocks already searched once this session (entities saved in the world)
        system.runInterval(() => this.flush(), 1);
        system.runInterval(() => this.sweep(), 100);
        system.runInterval(() => this.lodPass(), 10);
    }

    /** Whether a player in dimension dimId is within r blocks of block p (always, with LOD off). */
    nearPlayer(dimId, p, r) {
        if (!this.lodRadius) return true;
        if (this.playersTick !== system.currentTick) {
            this.players = world.getAllPlayers().map((pl) => ({ d: pl.dimension.id, l: pl.location }));
            this.playersTick = system.currentTick;
        }
        const x = p[0] + 0.5, y = p[1] + 0.5, z = p[2] + 0.5;
        return this.players.some(({ d, l }) => d === dimId && (l.x - x) ** 2 + (l.y - y) ** 2 + (l.z - z) ** 2 <= r * r);
    }

    /**
     * "near" (own entity), "far" (a tile slot) or null (the plain block) for a shaped block, with 4 blocks of hysteresis.
     * farMode is what a block past lodRadius gets: "far" when a tile can draw it, "near" when it shows a side, else null.
     */
    lodOf(dimId, p, k, farMode) {
        if (!this.lodRadius) return "near";
        if (this.nearPlayer(dimId, p, this.ents.has(k) ? this.lodRadius + 4 : this.lodRadius)) return "near";
        if (this.farRadius && this.nearPlayer(dimId, p, this.slotOf.has(k) || this.ents.has(k) ? this.farRadius + 4 : this.farRadius)) return farMode;
        return null;
    }

    /** Shaped blocks whose entity or tile slot should appear or go as players move are rebuilt. */
    lodPass() {
        if (!this.lodRadius || !this.wanted.size) return;
        perf.time("lod pass", () => this.lodPassNow(), this.wanted.size);
    }
    lodPassNow() {
        for (const [k, v] of this.wanted) {
            if (v.farMode === "sheet") { if (this.sheetLod(v.dimId, v.p, k) !== this.memberOf.has(k)) this.dirty.set(k, v); continue; }
            const now = this.ents.has(k) ? "near" : this.slotOf.has(k) ? "far" : null;
            if (this.lodOf(v.dimId, v.p, k, v.farMode) !== now) this.dirty.set(k, v);
        }
    }

    /**
     * A fluid block or a neighbour changed at p. Surfaces that read p: the 3x3 at its level (corners, faces), the 3x3
     * below (a neighbour's height is 1 when the same fluid is above it), and the block above (its bottom face).
     */
    mark(dim, p) {
        const add = (q) => this.dirty.set(`${dim.id}|${q}`, { dimId: dim.id, p: q });
        for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
            add([p[0] + dx, p[1], p[2] + dz]);
            add([p[0] + dx, p[1] - 1, p[2] + dz]);
        }
        add([p[0], p[1] + 1, p[2]]);
    }

    /** Once per block per session (the block's slow tick): surfaces of worlds saved before this ran, or lost. */
    heal(dim, p) {
        const k = `${dim.id}|${p}`;
        if (this.healed.has(k)) return;
        this.healed.add(k);
        this.dirty.set(k, { dimId: dim.id, p: [...p] });
    }

    flush() {
        // (sheets flush even with no dirty block: a throttled tile waits for its next turn, not for another change)
        if (this.dirty.size) {
            const start = Date.now();
            let n = 0;
            for (const [k, v] of this.dirty) {
                if (Date.now() - start > this.budgetMs) break;
                this.dirty.delete(k); n++;
                try { const d = world.getDimension(v.dimId); this.inDim(d, () => this.rebuild(d, v.p)); } catch (e) { console.warn(`[java-fluids] surface ${k}: ${e}`); }
            }
            perf.add("surface rebuilds", Date.now() - start, n);
            this.flushAreas();
        }
        if (this.sets.size) this.flushSheets();
    }

    /** The surface entity of a block: from the map; the world is searched once per block per session at most. */
    entityAt(dim, p, type) {
        const k = `${dim.id}|${p}`;
        const known = this.ents.get(k);
        if (known?.isValid && known.typeId === type) return known;
        this.ents.delete(k);
        if (this.searched.has(k)) return undefined;
        this.searched.add(k);
        const center = { x: p[0] + 0.5, y: p[1], z: p[2] + 0.5 };
        const all = dim.getEntities({ type, location: center, maxDistance: 0.25 });
        for (const extra of all.slice(1)) extra.remove();
        if (all[0]) this.ents.set(k, all[0]);
        return all[0];
    }

    drop(dim, p) {
        const k = `${dim.id}|${p}`;
        const e = this.ents.get(k);
        this.ents.delete(k);
        try { if (e?.isValid) e.remove(); } catch { /* gone */ }
    }

    rebuild(dim, p) {
        let block;
        // unreadable (an unloaded chunk): forget it, or the LOD pass re-marks it every 10 ticks forever
        try { block = dim.getBlock({ x: p[0], y: p[1], z: p[2] }); } catch { this.wanted.delete(`${dim.id}|${p}`); return; }
        if (!block) return;
        const type = this.surfaceOf.get(block.typeId);
        const key = `${dim.id}|${p}`;
        if (!type) { this.wanted.delete(key); this.drop(dim, p); this.setSlot(dim, p, null, null); this.setMember(dim, p, null, null); return; } // not our fluid: drop a known entity, never search
        const perm = block.permutation;
        const S = this.states;
        const plain = perm.getState(S.falling) || perm.getState(S.covered) ? 1 : (perm.getState(S.amount) ?? 8) / 9;
        const shape = surfaceShape(this.core, p, plain);
        const sheetType = this.sheetOf.get(block.typeId);
        if (sheetType) {
            if (shape) this.wanted.set(key, { dimId: dim.id, p: [...p], farMode: "sheet" }); else this.wanted.delete(key);
            const on = !!shape && this.sheetLod(dim.id, p, key);
            this.setMember(dim, p, on ? sheetType : null, on ? shape : null);
            if (!on && !this.drawnBy.has(key) && perm.getState(S.shaped)) block.setPermutation(perm.withState(S.shaped, false)); // shaped in a saved world
            if (this.ents.has(key)) this.drop(dim, p); // a per-block entity from before sheets
            return;
        }
        const tileType = this.tileOf.get(block.typeId);
        const farMode = !shape || !tileType ? null : tileable(shape) ? "far" : shape.shape & 30 ? "near" : null;
        if (shape) this.wanted.set(key, { dimId: dim.id, p: [...p], farMode }); else this.wanted.delete(key);
        // near: its own entity; far: a tile slot; farther: the plain block draws it (LOD)
        const lod = shape ? this.lodOf(dim.id, p, key, farMode) : null;
        const far = lod === "far";
        this.setSlot(dim, p, far ? tileType : null, far ? shape : null);
        const shaped = lod === "near" || far;
        if (!!perm.getState(S.shaped) !== shaped) block.setPermutation(perm.withState(S.shaped, shaped));
        let e = this.entityAt(dim, p, type);
        if (lod !== "near") { if (e) this.drop(dim, p); return; }
        if (!e) {
            e = dim.spawnEntity(type, { x: p[0] + 0.5, y: p[1], z: p[2] + 0.5 });
            this.ents.set(`${dim.id}|${p}`, e);
            e.setRotation({ x: 0, y: 0 });
            // Flipbook clock: the client animates from the entity's age plus this world-tick phase, so every surface
            // shows the same frame at the same time (q.time_stamp does not advance on the client).
            e.setProperty(`${this.ns}:phase`, system.currentTick % 65536);
        }
        const ns = this.ns;
        for (const c of ["nw", "ne", "se", "sw"]) if (Math.abs((e.getProperty(`${ns}:h_${c}`) ?? -1) - shape[c]) > 1e-6) e.setProperty(`${ns}:h_${c}`, shape[c]);
        if (e.getProperty(`${ns}:shape`) !== shape.shape) e.setProperty(`${ns}:shape`, shape.shape);
        for (const [n, x] of Object.entries(planeParams(shape))) {
            const id = `${ns}:${n}`;
            if (!(Math.abs((e.getProperty(id) ?? NaN) - x) <= 1e-4)) e.setProperty(id, x);
        }
    }

    /** Block p is a far slot with shape in a tileType area (null: in none). The area is rewritten in flushAreas. */
    setSlot(dim, p, tileType, shape) {
        const k = `${dim.id}|${p}`, was = this.slotOf.get(k);
        const [x0, z0] = farOrigin(p[0], p[2]), ak = tileType ? `${dim.id}|${tileType}|${x0},${p[1]},${z0}` : null, pos = farPos(p[0], p[2]);
        if (was && was !== ak) { // left its area (or changed fluid)
            const a = this.areas.get(was);
            if (a) { a.blocks.delete(pos); this.dirtyAreas.add(was); }
            this.slotOf.delete(k);
        }
        if (!ak) return;
        let a = this.areas.get(ak);
        if (!a) this.areas.set(ak, (a = { dimId: dim.id, type: tileType, o: [x0, p[1], z0], blocks: new Map(), pages: [] }));
        const cur = a.blocks.get(pos);
        this.slotOf.set(k, ak);
        if (cur && ["nw", "ne", "se", "sw", "shape"].every((n) => cur[n] === shape[n])) return;
        a.blocks.set(pos, shape);
        this.dirtyAreas.add(ak);
    }

    /** Writes every changed area: its blocks in position order, FAR_SLOTS per tile entity (page). */
    flushAreas() {
        for (const ak of this.dirtyAreas) {
            this.dirtyAreas.delete(ak);
            const a = this.areas.get(ak);
            if (!a) continue;
            try {
                const dim = world.getDimension(a.dimId);
                this.inDim(dim, () => this.writeArea(dim, ak, a));
            } catch (e) { console.warn(`[java-fluids] far area ${ak}: ${e}`); }
        }
    }

    writeArea(dim, ak, a) {
        const sorted = [...a.blocks.entries()].sort((x, y) => x[0] - y[0]);
        const need = Math.ceil(sorted.length / FAR_SLOTS), [x0, y, z0] = a.o;
        for (let k = need; k < a.pages.length; k++) this.removePage(a.pages[k]);
        a.pages.length = need;
        if (!need) { this.areas.delete(ak); return; }
        for (let k = 0; k < need; k++) {
            const slots = sorted.slice(k * FAR_SLOTS, (k + 1) * FAR_SLOTS);
            const pos = slots[0][0], at = { x: x0 + (pos % FAR_AREA) + 0.5, y, z: z0 + Math.floor(pos / FAR_AREA) + 0.5 }; // on slot 0's block
            let e = a.pages[k];
            if (!e?.isValid) {
                e = a.pages[k] = dim.spawnEntity(a.type, at);
                this.pageIds.add(e.id);
                e.setRotation({ x: 0, y: 0 });
                e.setProperty(`${this.ns}:phase`, system.currentTick % 65536); // the shared flipbook clock (rebuild)
            }
            else if (Math.abs(e.location.x - at.x) > 0.01 || Math.abs(e.location.z - at.z) > 0.01 || Math.abs(e.location.y - y) > 0.01) e.teleport(at);
            for (const [n, v] of Object.entries(farWords(slots).words)) {
                const id = `${this.ns}:${n}`;
                if (e.getProperty(id) !== v) e.setProperty(id, v);
            }
        }
    }

    removePage(e) {
        try { if (e?.isValid) { this.pageIds.delete(e.id); e.remove(); } } catch { /* gone */ }
    }

    /** Whether shaped block p belongs in a sheet: within sheetRadius of a player (4 blocks of hysteresis). */
    sheetLod(dimId, p, k) {
        return !this.lodRadius || this.nearPlayer(dimId, p, this.memberOf.has(k) ? this.sheetRadius + 4 : this.sheetRadius);
    }

    /** Block p is a member of its fluid's sheets with shape (sheetType null: of none). Sheets are rewritten in flushSheets. */
    setMember(dim, p, sheetType, shape) {
        const k = `${dim.id}|${p}`, was = this.memberOf.get(k), sk = sheetType ? `${dim.id}|${sheetType}|${sheetTile(p)}` : null, bk = String(p);
        if (was && was !== sk) {
            const s = this.sets.get(was);
            if (s) { s.blocks.delete(bk); s.dirty = true; }
            this.memberOf.delete(k);
        }
        if (!sk) return;
        let s = this.sets.get(sk);
        if (!s) this.sets.set(sk, (s = { dimId: dim.id, type: sheetType, blocks: new Map(), ents: [], written: new Set(), dirty: false, at: -SHEET_TICKS }));
        this.memberOf.set(k, sk);
        const b = sheetBlock([...p], shape), cur = s.blocks.get(bk);
        if (cur && cur.cell === b.cell && cur.faces === b.faces && ["nw", "ne", "se", "sw"].every((c) => cur.c[c] === b.c[c])) return;
        s.blocks.set(bk, b);
        s.dirty = true;
    }

    /** Re-encodes every changed set (at most every SHEET_TICKS) and writes its sheet entities. */
    /**
     * Re-encodes changed tiles within budgetMs per tick (each at most every SHEET_TICKS), longest-waiting first. Without
     * the budget, after a load or while honey flows many tiles were due together: several encodes in one tick.
     */
    flushSheets() {
        const now = system.currentTick, start = Date.now();
        const due = [...this.sets].filter(([, s]) => s.dirty && now - s.at >= SHEET_TICKS).sort((a, b) => a[1].at - b[1].at);
        for (const [sk, s] of due) {
            if (Date.now() - start > this.budgetMs) break;
            s.dirty = false; s.at = now;
            try {
                const dim = world.getDimension(s.dimId);
                this.inDim(dim, () => this.writeSheets(dim, sk, s));
            } catch (e) { console.warn(`[java-fluids] sheets ${sk}: ${e}`); }
        }
    }

    writeSheets(dim, sk, s) {
        const list = perf.time("sheet encode", () => sheetEncode([...s.blocks.values()]), s.blocks.size);
        perf.time("sheet write", () => this.writeSheetEntities(dim, sk, s, list), list.length);
    }
    writeSheetEntities(dim, sk, s, list) {
        for (let i = list.length; i < s.ents.length; i++) this.removeSheet(s.ents[i]);
        s.ents.length = list.length;
        perf.time("sheet shaped states", () => this.writeShaped(dim, sk, s));
        if (!list.length) { this.sets.delete(sk); return; }
        list.forEach((sh, i) => {
            // on a member block near the sheet's centre: the entity's light is the sheet's light
            const at = { x: sh.at[0] + 0.5, y: sh.at[1], z: sh.at[2] + 0.5 };
            let e = s.ents[i];
            if (!e?.isValid) {
                e = s.ents[i] = dim.spawnEntity(s.type, at);
                this.sheetIds.add(e.id);
                e.setRotation({ x: 0, y: 0 });
                e.setProperty(`${this.ns}:phase`, system.currentTick % 65536); // the shared flipbook clock (rebuild)
            }
            else if (Math.abs(e.location.x - at.x) > 0.01 || Math.abs(e.location.z - at.z) > 0.01 || Math.abs(e.location.y - at.y) > 0.01) e.teleport(at);
            const values = [...sh.words, sh.org];
            SHEET_PROPS.forEach((n, j) => {
                const id = `${this.ns}:${n}`;
                if (e.getProperty(id) !== values[j]) e.setProperty(id, values[j]);
            });
        });
    }

    /** After a write: blocks the sheets now draw become shaped, blocks they no longer draw become plain. */
    writeShaped(dim, sk, s) {
        const now = new Set(s.blocks.keys());
        const set = (bk, on) => {
            const key = `${dim.id}|${bk}`;
            if (on) this.drawnBy.set(key, sk); else if (this.drawnBy.get(key) === sk) this.drawnBy.delete(key);
            const [x, y, z] = bk.split(",").map(Number);
            let b;
            try { b = dim.getBlock({ x, y, z }); } catch { return; }
            if (!b || !this.sheetOf.has(b.typeId)) return;
            if (!!b.permutation.getState(this.states.shaped) !== on) b.setPermutation(b.permutation.withState(this.states.shaped, on));
        };
        for (const bk of now) if (!s.written.has(bk)) set(bk, true);
        for (const bk of s.written) if (!now.has(bk)) set(bk, false);
        s.written = now;
    }

    removeSheet(e) {
        try { if (e?.isValid) { this.sheetIds.delete(e.id); e.remove(); } } catch { /* gone */ }
    }

    /**
     * Sheet mode: sheet entities this session did not spawn go (their blocks heal on their slow tick), and so do
     * per-block surface entities and far tiles of sheet fluids (an older layout), whose blocks are rechecked.
     */
    sweepSheets(d) {
        for (const t of new Set(this.sheetOf.values())) for (const e of d.getEntities({ type: t })) if (!this.sheetIds.has(e.id)) { try { e.remove(); } catch { /* gone */ } }
        const sheetFluids = [...this.sheetOf.keys()];
        const old = new Set([...sheetFluids.map((b) => this.surfaceOf.get(b)), ...sheetFluids.map((b) => this.tileOf.get(b))].filter(Boolean));
        const tiles = new Set(this.tileOf.values());
        for (const t of old) for (const e of d.getEntities({ type: t })) {
            const l = e.location, q = [Math.floor(l.x), Math.round(l.y), Math.floor(l.z)];
            try { e.remove(); } catch { /* gone */ }
            // its own block; a far tile, its 8 x 8 area (marking more kept every set re-encoding long after a load)
            if (!tiles.has(t)) { this.dirty.set(`${d.id}|${q}`, { dimId: d.id, p: q }); continue; }
            const [x0, z0] = farOrigin(q[0], q[2]);
            for (let i = 0; i < FAR_AREA * FAR_AREA; i++) { const r = [x0 + (i % FAR_AREA), q[1], z0 + Math.floor(i / FAR_AREA)]; this.dirty.set(`${d.id}|${r}`, { dimId: d.id, p: r }); }
        }
        return old;
    }

    /** Surface entities whose block is no longer shaped fluid (pistons, commands, other packs) are rechecked. */
    sweep() { perf.time("sweep", () => this.sweepNow()); }
    sweepNow() {
        const types = new Set(this.surfaceOf.values());
        for (const id of ["overworld", "nether", "the_end"]) {
            let d;
            try { d = world.getDimension(id); } catch { continue; }
            if (this.sheetOf.size) for (const t of this.sweepSheets(d)) types.delete(t);
            for (const t of new Set([...this.tileOf].filter(([b]) => !this.sheetOf.has(b)).map(([, t]) => t))) for (const e of d.getEntities({ type: t })) this.sweepTile(d, e);
            for (const t of types) for (const e of d.getEntities({ type: t })) {
                const l = e.location;
                // Off its block centre (pushed, or left from a version that let the current push it): never valid.
                if (Math.abs(l.x - Math.floor(l.x) - 0.5) > 0.01 || Math.abs(l.z - Math.floor(l.z) - 0.5) > 0.01 || Math.abs(l.y - Math.round(l.y)) > 0.01) {
                    const q = [Math.floor(l.x), Math.round(l.y), Math.floor(l.z)];
                    try { e.remove(); } catch { /* gone */ }
                    this.dirty.set(`${d.id}|${q}`, { dimId: d.id, p: q });
                    continue;
                }
                const p = [Math.floor(l.x), Math.floor(l.y + 0.01), Math.floor(l.z)];
                // register it, so rebuilds find (or remove) it without searching; a second one on the same block goes
                const k = `${d.id}|${p}`, known = this.ents.get(k);
                if (known?.isValid && known !== e) { try { e.remove(); } catch { /* gone */ } continue; }
                this.ents.set(k, e);
                this.searched.add(k);
                let b;
                try { b = d.getBlock({ x: p[0], y: p[1], z: p[2] }); } catch { continue; }
                if (!b || this.surfaceOf.get(b.typeId) !== t || !b.permutation.getState(this.states.shaped)) this.dirty.set(`${d.id}|${p}`, { dimId: d.id, p });
            }
        }
    }

    /**
     * A tile entity this session did not spawn (saved in an earlier one, or left by an older layout) goes, and the blocks
     * of the area it stood in are rechecked, so their own tiles are written.
     */
    sweepTile(d, e) {
        if (this.pageIds.has(e.id)) return;
        const l = e.location, y = Math.round(l.y), [x0, z0] = farOrigin(Math.floor(l.x), Math.floor(l.z));
        try { e.remove(); } catch { /* gone */ }
        for (let i = 0; i < FAR_AREA * FAR_AREA; i++) { const q = [x0 + (i % FAR_AREA), y, z0 + Math.floor(i / FAR_AREA)]; this.dirty.set(`${d.id}|${q}`, { dimId: d.id, p: q }); }
    }
}
