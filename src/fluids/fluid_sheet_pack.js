// Copied from bedrock-java-fluids/runtime/fluid_sheet_pack.js by gen_fluid.mjs. Edit the skill's copy, then regenerate.
// Fluid sheets (references/performance-plan.md "Sheets"): every shaped block near a player is drawn by a few sheet
// entities, each a compressed bit stream of up to SHEET_SLOTS blocks in its 30 int properties. The client decodes the
// stream once per change (a Molang loop, tools/sheet_assets.mjs) into the same exact Java tops and sides the per-block
// entity draws. Pure (no Bedrock imports): the runtime, the generator and the tests share this codec.
//
// Why a code and not fields: a block's exact surface is fixed by Java's corner heights, flow cell and faces, and the
// corners are shared: two fluid blocks of one fluid at one height always agree on the corner between them
// (FluidRenderer.calculateAverageHeight sees the same four heights from both sides, and both are fluid, so the
// diagonal always counts). So a block only pays for corners no decoded neighbour has given yet, and for what its
// neighbours don't predict. Measured on tests/bench.mjs scenes: about 6 bits per block on an ocean or coast and 13 on
// a river, against 46 in the far tiles' fixed fields; a coast's 466 shaped blocks in view fit in 6 sheets.
//
// Stream (bits read LSB first from w0, then w1, ...; Huffman codewords MSB first; fixed fields LSB first):
//   per block, sorted by (y, z, x):
//     OP     Huffman (OP table): END, or pos * 4 + hit * 2 + top
//            pos NEXT x + 1 | GAP x + 1 + g, then 3 bits g - 1 | ROW z + 1, x = row start + d, then 3 bits d + 4 |
//                ROWX z + dz, then 2 bits dz (0..3) and 5 bits x | FARZ (same y) 5 bits z, 5 bits x |
//                LAYER 4 bits y, 5 bits z, 5 bits x
//            hit: the flow cell is the predicted one (the west block's, else the north block's, else 0 still)
//            top: faces are exactly "top only" (1)
//     CELL   Huffman (CELL table), when !hit
//     FACES  5 bits (1 up, 2 north, 4 east, 8 south, 16 west), when !top
//     corners nw, sw, ne, se: each either known (west block's ne / se; else the north block's sw / se) or a CORNER
//            Huffman code: an index into CORNER_VALUES, or SAME_LAST (the corner before it in this order),
//            SAME_PARTNER (PARTNER: the one on its edge) or SAME_DIAG (nw: the north-west block's se; ne: the
//            north-east block's sw)
//   Positions are offsets from the sheet's frame: x, z in 0..31 (5 bits), y in 0..15. The runtime gives each 32 x 32
//   tile its own sheets; wider sets are cut into x strips first (and a sheet closes when its frame would overflow).
// The north / diagonal blocks come from a column buffer (x -> the last block decoded in that column), as the decoder
// keeps it: valid when that block is one row back at the same y. A diagonal block's corner is only a hint (SAME_DIAG):
// Java agrees across a corner only when the blocks between are fluid too, and the decoder can't see them.
import { CORNER_VALUES, cornerIndex } from "./fluid_blob_pack.js";
import { FLOW_DIRS } from "./fluid_flow_angles.js";

export const SHEET_WORDS = 30, WORD_BITS = 24, SHEET_BITS = SHEET_WORDS * WORD_BITS;
// Slots: SHEET_SLOTS block tops (8 bones each) and SHEET_FACES side faces (6 bones each; a block with sides shows 1.5
// on average), so a sheet poses 8 * 96 + 6 * 48 + 2 = 1,058 bones.
export const SHEET_SLOTS = 96, SHEET_FACES = 48, SHEET_GROUPS = 16;
export const sideCount = (faces) => ((faces >> 1) & 1) + ((faces >> 2) & 1) + ((faces >> 3) & 1) + ((faces >> 4) & 1);
export const XZ_BITS = 5, SHEET_SPAN = 2 ** XZ_BITS, SHEET_HALF = SHEET_SPAN / 2, SHEET_YS = 16;
// The runtime keeps one set of sheets per SHEET_TILE x SHEET_TILE column tile: a change re-encodes (server) and
// re-decodes (client) only its tile's sheets. One stream for the whole view shifted the bits of every later sheet on
// any change, so every client re-decoded all of them (about 260k Molang ops in one frame on a coast) several times a
// second, and the server re-encoded the whole view every 4 ticks: the user found it lagging hard (2026-10-28).
// Measured at 32: still 3 to 9 sheets per view (tests/bench.mjs). A tile is one frame (SHEET_SPAN), so positions are
// 5-bit fields and the client's column buffer is 32 wide.
export const SHEET_TILE = SHEET_SPAN;
/** The tile a block's sheets belong to. */
export const sheetTile = (p) => `${Math.floor(p[0] / SHEET_TILE)},${Math.floor(p[2] / SHEET_TILE)}`;
export const SHEET_PROPS = [...Array.from({ length: SHEET_WORDS }, (_, i) => `w${i}`), "org"];
export const POS = { NEXT: 0, GAP: 1, ROW: 2, ROWX: 3, FARZ: 4, LAYER: 5 };
export const END = 24, OP_SYMBOLS = 25, CELLS = FLOW_DIRS.length + 1, CORNERS = CORNER_VALUES.length;
// A new corner usually repeats one its block already has (77% on a river, 61% on a coast): two extra CORNER symbols.
export const SAME_LAST = CORNERS, SAME_PARTNER = CORNERS + 1, SAME_DIAG = CORNERS + 2, CORNER_SYMBOLS = CORNERS + 3;
/** The corner on the same edge decoded before it (sw and ne share an edge with nw, se with sw). */
export const PARTNER = { nw: null, sw: "nw", ne: "nw", se: "sw" };
const MAXLEN = 15;

// Symbol counts over tests/bench.mjs scenes (water and honey; `node tests/bench.mjs --sheet-counts` prints them). Every
// symbol gets at least a long code, so any stream can be written.
export const SHEET_COUNTS = {
    op: [27,191,213,4049,0,0,0,0,27,33,17,948,0,9,0,0,0,0,0,0,10,51,0,0,22],
    cell: [3,9,43,39,51,29,44,18,43,11,11,7,7,6,9,10,6,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1,0,0,0,0,0,0,0,0,0,0,0,1],
    corner: [67,5,39,0,93,0,0,7,2,0,82,0,1,22,0,0,73,0,0,5,2,0,82,0,0,17,0,0,68,0,0,35,0,0,43,0,0,0,0,0,0,39,0,0,1,1,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,10,0,0,0,0,0,0,0,0,0,0,0,0,0,0,9,0,0,0,0,0,0,0,0,0,0,19,0,0,0,0,0,0,0,19,0,0,0,26,38,3801,3093,7],
};

/** Huffman code lengths for counts (length-limited to MAXLEN by flattening, every symbol coded). */
export function codeLengths(counts) {
    let c = counts.map((x) => x + 0.25);
    for (;;) {
        const nodes = c.map((w, s) => ({ w, s }));
        const len = new Array(c.length).fill(0);
        const heap = [...nodes];
        while (heap.length > 1) {
            heap.sort((a, b) => a.w - b.w);
            const a = heap.shift(), b = heap.shift();
            heap.push({ w: a.w + b.w, kids: [a, b] });
        }
        const walk = (n, d) => { if (n.kids) n.kids.forEach((k) => walk(k, d + 1)); else len[n.s] = Math.max(1, d); };
        walk(heap[0], 0);
        if (Math.max(...len) <= MAXLEN) return len;
        c = c.map((x) => x / 2 + 1);
    }
}
/** Canonical code from lengths: { len, code (MSB-first value), first[L], count[L], offset[L], sorted, maxLen }. */
export function canonical(len) {
    const maxLen = Math.max(...len);
    const sorted = len.map((l, s) => [l, s]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map(([, s]) => s);
    const count = new Array(maxLen + 1).fill(0), first = new Array(maxLen + 1).fill(0), offset = new Array(maxLen + 1).fill(0);
    for (const l of len) count[l]++;
    const code = new Array(len.length);
    let c = 0, k = 0;
    for (let L = 1; L <= maxLen; L++) {
        first[L] = c; offset[L] = k;
        for (let i = 0; i < count[L]; i++) code[sorted[k + i]] = c + i;
        c = (c + count[L]) * 2; k += count[L];
    }
    return { len, code, first, count, offset, sorted, maxLen };
}
const uniform = (n) => new Array(n).fill(1);
export const CODES = {
    op: canonical(codeLengths(SHEET_COUNTS.op ?? uniform(OP_SYMBOLS))),
    cell: canonical(codeLengths(SHEET_COUNTS.cell ?? uniform(CELLS))),
    corner: canonical(codeLengths(SHEET_COUNTS.corner ?? uniform(CORNER_SYMBOLS))),
};

// ---- the shared model: column buffer, predictions, known corners
function model() {
    return { prev: null, rowStart: 0, col: new Map(), prevCell: 0, prevC: null };
}
const key = (y, z) => y * 512 + z;
/** What the decoder can predict for a block at (x, y, z) in state m: west, north, nw, ne entries and the cell. */
function predict(m, x, y, z) {
    const p = m.prev;
    const west = !!p && p.y === y && p.z === z && p.x === x - 1;
    const at = (cx) => { const e = m.col.get(cx); return e && e.k === key(y, z - 1) ? e : null; };
    const N = at(x), NW = at(x - 1), NE = at(x + 1);
    const cell = west ? m.prevCell : N ? N.cell : 0;
    // Edge neighbours share corners exactly (both are fluid); a diagonal one only hints.
    const known = { nw: west ? m.prevC.ne : N ? N.sw : null, sw: west ? m.prevC.se : null, ne: N ? N.se : null, se: null };
    const diag = { nw: NW ? NW.se : null, sw: null, ne: NE ? NE.sw : null, se: null };
    return { cell, known, diag };
}
function commit(m, b) {
    if (!m.prev || m.prev.y !== b.y || m.prev.z !== b.z) m.rowStart = b.x; // the first block of its row
    m.prev = { x: b.x, y: b.y, z: b.z }; m.prevCell = b.cell; m.prevC = b.c;
    m.col.set(b.x, { k: key(b.y, b.z), sw: b.c.sw, se: b.c.se, cell: b.cell });
}
export const CORNER_ORDER = ["nw", "sw", "ne", "se"];

// ---- bit writer / reader
class Bits {
    constructor() { this.bits = []; }
    fixed(v, n) { for (let i = 0; i < n; i++) this.bits.push((v >> i) & 1); }
    huff(t, s) { const L = t.len[s], c = t.code[s]; for (let i = L - 1; i >= 0; i--) this.bits.push((c >> i) & 1); }
}
/**
 * Position ops that can reach b from state m: [pos, fields [value, bits, axis?][]], cheapest first is the caller's job.
 * axis (0 x, 1 y, 2 z) marks an absolute field: its value is re-based on the sheet's frame when written.
 */
function posOptions(m, b) {
    const p = m.prev, out = [];
    if (p && p.y === b.y && p.z === b.z && b.x === p.x + 1) out.push([POS.NEXT, []]);
    if (p && p.y === b.y && p.z === b.z && b.x - p.x - 1 >= 1 && b.x - p.x - 1 <= 8) out.push([POS.GAP, [[b.x - p.x - 2, 3]]]);
    if (p && p.y === b.y && b.z === p.z + 1 && b.x - m.rowStart >= -4 && b.x - m.rowStart <= 3) out.push([POS.ROW, [[b.x - m.rowStart + 4, 3]]]);
    if (p && p.y === b.y && b.z - p.z >= 0 && b.z - p.z <= 3 && (b.z > p.z || b.x > p.x)) out.push([POS.ROWX, [[b.z - p.z, 2], [b.x, XZ_BITS, 0]]]);
    if (p && p.y === b.y) out.push([POS.FARZ, [[b.z, XZ_BITS, 2], [b.x, XZ_BITS, 0]]]);
    out.push([POS.LAYER, [[b.y, 4, 1], [b.z, XZ_BITS, 2], [b.x, XZ_BITS, 0]]]);
    return out;
}
/** The tokens for block b in state m (the model is not changed): [kind, table or bits, value, axis?][] and their bit cost. */
function blockTokens(m, b) {
    const { cell, known, diag } = predict(m, b.x, b.y, b.z);
    const hit = b.cell === cell, top = b.faces === 1;
    let best = null;
    for (const [pos, fields] of posOptions(m, b)) {
        const sym = pos * 4 + (hit ? 2 : 0) + (top ? 1 : 0);
        const bits = CODES.op.len[sym] + fields.reduce((n, [, w]) => n + w, 0);
        if (!best || bits < best.bits) best = { bits, toks: [["h", "op", sym], ...fields.map(([v, w, axis]) => ["f", w, v, axis])] };
    }
    const toks = best.toks;
    let bits = best.bits;
    if (!hit) { toks.push(["h", "cell", b.cell]); bits += CODES.cell.len[b.cell]; }
    if (!top) { toks.push(["f", 5, b.faces]); bits += 5; }
    let last = null;
    for (const cn of CORNER_ORDER) {
        const v = b.c[cn];
        if (known[cn] !== null) { if (known[cn] !== v) throw new Error(`sheet: corner ${cn} of ${b.x},${b.y},${b.z} disagrees with its decoded neighbour`); last = v; continue; }
        const sym = v === last ? SAME_LAST : PARTNER[cn] && v === b.c[PARTNER[cn]] ? SAME_PARTNER : v === diag[cn] ? SAME_DIAG : v;
        toks.push(["h", "corner", sym]); bits += CODES.corner.len[sym];
        last = v;
    }
    return { toks, bits };
}

/**
 * A shaped block for the codec, from surfaceShape's { nw, ne, se, sw (blocks), shape: faces + 32 * cell }, at world p.
 */
export const sheetBlock = (p, shape) => ({ p, c: Object.fromEntries(CORNER_ORDER.map((n) => [n, cornerIndex(shape[n])])), cell: shape.shape >> 5, faces: shape.shape & 31 });
/** Blocks -> x strips at most SHEET_SPAN wide (equal widths), each sorted in stream order (y, z, x). */
export function sheetStrips(blocks) {
    if (!blocks.length) return [];
    const xs = blocks.map((b) => b.p[0]), x0 = Math.min(...xs), width = Math.max(...xs) - x0 + 1;
    const n = Math.ceil(width / SHEET_SPAN), w = Math.ceil(width / n);
    const strips = Array.from({ length: n }, () => []);
    for (const b of blocks) strips[Math.floor((b.p[0] - x0) / w)].push(b);
    return strips.filter((l) => l.length).map((l) => l.sort((a, b) => a.p[1] - b.p[1] || a.p[2] - b.p[2] || a.p[0] - b.p[0]));
}

/**
 * Blocks (sheetBlock; one fluid in one dimension) -> sheets [{ at: [x, y, z] (world block the entity stands on), frame
 * (world block of offset 0), org (property), words: SHEET_WORDS ints, blocks: [world p], bits, slots, sides (faces),
 * cells }]. Greedy in (y, z, x) order: a sheet closes when the next block would overflow its bits, top slots, side
 * face slots, flow-cell groups or its frame.
 */
export function sheetEncode(blocks) {
    // One pass in world coordinates: bit costs don't depend on the frame (x and z are fixed-width either way), so each
    // block's tokens are kept and only their absolute fields are re-based on the frame, which centres the sheet's
    // bounding box, once the sheet is closed.
    const groups = [];
    let cur = null;
    const open = () => { cur = { m: model(), blocks: [], toks: [], bits: 0, sides: 0, cells: new Set(), lo: null, hi: null }; groups.push(cur); };
    for (const list of sheetStrips(blocks)) {
    open();
    for (const b of list) {
        const lb = { x: b.p[0], y: b.p[1], z: b.p[2], c: b.c, cell: b.cell, faces: b.faces };
        for (let attempt = 0; attempt < 2; attempt++) {
            const { bits, toks } = blockTokens(cur.m, lb);
            const side = sideCount(b.faces);
            const cells = new Set(cur.cells); if (b.faces & 1) cells.add(b.cell);
            const lo = cur.lo ? cur.lo.map((v, i) => Math.min(v, b.p[i])) : [...b.p], hi = cur.hi ? cur.hi.map((v, i) => Math.max(v, b.p[i])) : [...b.p];
            const framed = hi[0] - lo[0] < SHEET_SPAN && hi[2] - lo[2] < SHEET_SPAN && hi[1] - lo[1] < SHEET_YS;
            const fits = framed && cur.bits + bits + CODES.op.len[END] <= SHEET_BITS && cur.blocks.length < SHEET_SLOTS && cur.sides + side <= SHEET_FACES && cells.size <= SHEET_GROUPS;
            if (!fits && cur.blocks.length) { open(); continue; }
            if (!fits) throw new Error("sheet: a single block does not fit an empty sheet");
            cur.bits += bits; cur.sides += side; cur.cells = cells; cur.blocks.push(b); cur.toks.push(toks); cur.lo = lo; cur.hi = hi;
            commit(cur.m, lb);
            break;
        }
    }
    }
    return groups.map((g) => {
        // The frame (offset 0) centres the sheet's bounding box; offsets are x, z in 0..SHEET_SPAN - 1, y in 0..15.
        const xs = g.blocks.map((b) => b.p[0]), zs = g.blocks.map((b) => b.p[2]), ys = g.blocks.map((b) => b.p[1]);
        const cx = Math.floor((Math.min(...xs) + Math.max(...xs) + 1) / 2), cz = Math.floor((Math.min(...zs) + Math.max(...zs) + 1) / 2);
        const frame = [cx - SHEET_HALF, Math.min(...ys), cz - SHEET_HALF];
        // The entity stands on the member block nearest the centre: its light is the sheet's light (a solid block's
        // position would be dark). org tells the client where the frame is from there.
        const at = g.blocks.reduce((a, b) => (Math.hypot(b.p[0] - cx, b.p[2] - cz) < Math.hypot(a.p[0] - cx, a.p[2] - cz) ? b : a)).p;
        const w = new Bits();
        for (const toks of g.toks) for (const [k, t, v, axis] of toks) {
            if (k === "h") { w.huff(CODES[t], v); continue; }
            const x = axis === undefined ? v : v - frame[axis];
            if (x < 0 || x >= 2 ** t) throw new Error(`sheet: a block lies outside its sheet's frame`);
            w.fixed(x, t);
        }
        w.huff(CODES.op, END);
        if (w.bits.length > SHEET_BITS) throw new Error(`sheet: ${w.bits.length} bits re-based (costed ${g.bits})`);
        const words = new Array(SHEET_WORDS).fill(0);
        w.bits.forEach((bit, i) => { if (bit) words[Math.floor(i / WORD_BITS)] += 2 ** (i % WORD_BITS); });
        const org = (at[0] - frame[0]) + SHEET_SPAN * (at[2] - frame[2]) + SHEET_SPAN ** 2 * (at[1] - frame[1]);
        return { at, frame, org, words, blocks: g.blocks.map((b) => b.p), bits: w.bits.length, slots: g.blocks.length, sides: g.sides, cells: [...g.cells] };
    });
}
/** org -> the frame's offset from the entity's block: [dx, dy, dz] (all <= 0). */
export const orgOffset = (org) => [-(org % SHEET_SPAN), -Math.floor(org / SHEET_SPAN ** 2), -(Math.floor(org / SHEET_SPAN) % SHEET_SPAN)];

/**
 * Reference decoder (what the generated Molang does): words -> { blocks: [{ x, y, z (offsets in the frame), c (corner
 * indices), cell, faces }], bits }. Throws on a malformed stream.
 */
export function sheetDecode(words) {
    let pos = 0;
    const bit = () => { if (pos >= SHEET_BITS) throw new Error("sheet: read past the end"); const v = Math.floor(words[Math.floor(pos / WORD_BITS)] / 2 ** (pos % WORD_BITS)) % 2; pos++; return v; };
    const fixed = (n) => { let v = 0; for (let i = 0; i < n; i++) v += bit() * 2 ** i; return v; };
    const huff = (t) => { let c = 0; for (let L = 1; L <= t.maxLen; L++) { c = c * 2 + bit(); if (c - t.first[L] < t.count[L]) return t.sorted[t.offset[L] + c - t.first[L]]; } throw new Error("sheet: bad code"); };
    const m = model(), out = [];
    for (;;) {
        const sym = huff(CODES.op);
        if (sym === END) break;
        const P = Math.floor(sym / 4), hit = !!(sym & 2), top = !!(sym & 1);
        const p = m.prev ?? { x: 0, y: 0, z: 0 };
        let x, y = p.y, z = p.z;
        if (P === POS.NEXT) x = p.x + 1;
        else if (P === POS.GAP) x = p.x + 2 + fixed(3);
        else if (P === POS.ROW) { z = p.z + 1; x = m.rowStart + fixed(3) - 4; }
        else if (P === POS.ROWX) { z = p.z + fixed(2); x = fixed(XZ_BITS); }
        else if (P === POS.FARZ) { z = fixed(XZ_BITS); x = fixed(XZ_BITS); }
        else { y = fixed(4); z = fixed(XZ_BITS); x = fixed(XZ_BITS); }
        const pr = predict(m, x, y, z);
        const cell = hit ? pr.cell : huff(CODES.cell);
        const faces = top ? 1 : fixed(5);
        const c = {};
        let last = null;
        for (const cn of CORNER_ORDER) {
            if (pr.known[cn] !== null) c[cn] = pr.known[cn];
            else {
                const sym = huff(CODES.corner);
                c[cn] = sym === SAME_LAST ? last : sym === SAME_PARTNER ? c[PARTNER[cn]] : sym === SAME_DIAG ? pr.diag[cn] : sym;
                if (c[cn] === null || c[cn] === undefined) throw new Error("sheet: a corner repeats one that is not there");
            }
            last = c[cn];
        }
        const b = { x, y, z, c, cell, faces };
        commit(m, b);
        out.push(b);
    }
    return { blocks: out, bits: pos };
}
/** A corner index's height in pixels (0..16). */
export const cornerPx = (i) => CORNER_VALUES[i] * 16;

/** Symbol counts of blocks coded as one stream per strip (tests/bench.mjs --sheet-counts sums them into SHEET_COUNTS). */
export function sheetCounts(blocks, into = { op: new Array(OP_SYMBOLS).fill(0), cell: new Array(CELLS).fill(0), corner: new Array(CORNER_SYMBOLS).fill(0) }) {
    for (const list of sheetStrips(blocks)) {
        const m = model();
        for (const b of list) {
            const lb = { x: b.p[0], y: b.p[1], z: b.p[2], c: b.c, cell: b.cell, faces: b.faces };
            for (const [k, t, v] of blockTokens(m, lb).toks) if (k === "h") into[t][v]++;
            commit(m, lb);
        }
        into.op[END]++;
    }
    return into;
}
