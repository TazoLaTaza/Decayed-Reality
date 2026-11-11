// Copied from bedrock-java-fluids/runtime/fluid_blob_pack.js by gen_fluid.mjs. Edit the skill's copy, then regenerate.
// Blob surfaces (references/surface-rendering.md "Blobs"): one tile entity draws Java's tops for a whole TILE x TILE area
// of a fluid at one height, and side entities draw its open sides, instead of one surface entity per block. Pure (no
// Bedrock imports): the runtime (fluid_blob.js), the generator (tools/blob_assets.mjs) and tests/blob.mjs share it.
//
// Tile entity: the 4.7-bit code of every cell in the tile plus a one-block border (GRID x GRID cells), 5 codes per int
// property (base 27). The client rebuilds Java's corner heights, faces and flow direction from the codes in Molang
// (fluid_render_math.js, line for line), so neighbouring cells share exact corners and the server does no surface maths.
// Side entity: SLOTS slots of one word each: the open side of one cell, with its two corner heights as exact indexes
// into CORNER_VALUES (Java's corners can take only those values).
import { fluidSurface } from "./fluid_render_math.js";
import { FLOW_DIRS } from "./fluid_flow_angles.js";

export const TILE = 10;
export const GRID = TILE + 2;
export const BASE = 27, PER_WORD = 5; // 27^5 = 14,348,907 < 2^24: exact in an int property (float32)
export const CODE_WORDS = Math.ceil((GRID * GRID) / PER_WORD); // 29
export const SLOTS = 30;
export const SIDE_VALID = 1 << 23;
// Cell codes. OPEN_b: not solid and not this fluid, with b = the amount of this fluid in the block below (0 for none or
// another fluid): Java getFlow's drop-off term. Other fluids count as open: same height (0), faces and flow (no term).
export const OPEN = 0, SOLID = 9, FLUID = 9, COVERED = 17; // FLUID + k: amount k with the top shown; COVERED + k: same fluid above
// CAPPED: amount 8 whose full-height top Java hides under a solid block (isFaceOccludedByNeighbor). The same case at
// other amounts has no code left in base 27; there the top is drawn just under the block (seen only from inside).
export const CAPPED = 26;

// The values Java's corner average can take (FluidRenderer.calculateAverageHeight over heights -1, 0, k/9 and 1), sorted.
export const CORNER_VALUES = (() => {
    const H = [-1, 0, 1, 2, 3, 4, 5, 6, 7, 8].map((k) => (k < 1 ? k : k / 9)).concat([1]);
    const add = (acc, h) => { if (h >= 0.8) { acc[0] += h * 10; acc[1] += 10; } else if (h >= 0) { acc[0] += h; acc[1] += 1; } };
    const vals = new Map([["1", 1]]);
    for (let k = 1; k <= 8; k++) for (const h1 of H) for (const h2 of H) for (const hc of H) {
        if (h1 >= 1 || h2 >= 1) continue;
        const acc = [0, 0];
        if (h1 > 0 || h2 > 0) { if (hc >= 1) continue; add(acc, hc); }
        add(acc, k / 9); add(acc, h1); add(acc, h2);
        const r = acc[0] / acc[1];
        vals.set(r.toFixed(12), r);
    }
    return [...vals.values()].sort((a, b) => a - b);
})();
export function cornerIndex(h) {
    let best = 0;
    for (let i = 1; i < CORNER_VALUES.length; i++) if (Math.abs(CORNER_VALUES[i] - h) < Math.abs(CORNER_VALUES[best] - h)) best = i;
    if (Math.abs(CORNER_VALUES[best] - h) > 1e-9) throw new Error(`corner height ${h} is not a Java corner value`);
    return best;
}

// One exact atlas cell per Java flow direction seen in real pours (tools/flow_angles.mjs); others take the nearest.
const DIR_ANGLES = FLOW_DIRS.map(([x, z]) => Math.atan2(z, x) - Math.PI / 2);
/** Atlas cell (1..FLOW_DIRS.length) for a flow angle (Java: atan2(z, x) - PI / 2, radians). */
export function flowCell(angle) {
    let best = 0, err = Infinity;
    for (let i = 0; i < DIR_ANGLES.length; i++) {
        const e = Math.abs(Math.atan2(Math.sin(DIR_ANGLES[i] - angle), Math.cos(DIR_ANGLES[i] - angle)));
        if (e < err) { err = e; best = i; }
    }
    return 1 + best;
}

/** The tile holding block (x, z): its min corner. */
export const tileOrigin = (x, z) => [Math.floor(x / TILE) * TILE, Math.floor(z / TILE) * TILE];

/** The code of the cell at p for fluid type t (core: FluidCore or a view of one). */
export function cellCode(core, t, p) {
    const b = core.get(p);
    if (b.fluid && b.fluid.type === t) {
        const up = core.get([p[0], p[1] + 1, p[2]]);
        if (up.fluid && up.fluid.type === t) return COVERED + b.fluid.amount;
        if (up.solid && b.fluid.amount === 8 && !fluidSurface(core, p).faces.up) return CAPPED;
        return FLUID + b.fluid.amount;
    }
    if (b.fluid) return OPEN; // another fluid
    if (b.solid) return SOLID;
    const below = core.get([p[0], p[1] - 1, p[2]]).fluid;
    return OPEN + (below && below.type === t ? below.amount : 0);
}

// Sides, in slot direction order (0..3 = the side bone's yaw / 90): the corner at the cube's u = 0 end, then u = 1.
export const SIDE_DIRS = [["north", "nw", "ne"], ["east", "ne", "se"], ["south", "se", "sw"], ["west", "sw", "nw"]];

/**
 * Everything the entities of the tile at (x0, y, z0) show for fluid t:
 *   active  some cell's top isn't the plain block's (sloped, or the flowing texture), so the tile draws its cells
 *   words   CODE_WORDS packed code words      sides  side slot words (open sides of the tile's fluid cells)
 *   cells   the tile's fluid cells [x, y, z]
 */
export function tileState(core, t, x0, y, z0) {
    const codes = [];
    for (let gz = 0; gz < GRID; gz++) for (let gx = 0; gx < GRID; gx++) codes.push(cellCode(core, t, [x0 - 1 + gx, y, z0 - 1 + gz]));
    const words = [];
    for (let w = 0; w < CODE_WORDS; w++) {
        let v = 0;
        for (let r = PER_WORD - 1; r >= 0; r--) v = v * BASE + (codes[w * PER_WORD + r] ?? OPEN);
        words.push(v);
    }
    let active = false;
    const sides = [], cells = [];
    for (let i = 0; i < TILE; i++) for (let k = 0; k < TILE; k++) {
        const code = codes[(k + 1) * GRID + i + 1];
        if (code <= SOLID) continue;
        const p = [x0 + i, y, z0 + k];
        cells.push(p);
        const s = fluidSurface(core, p);
        const amount = core.get(p).fluid.amount;
        const plain = (code > COVERED && code !== CAPPED) || core.get(p).fluid.falling ? 1 : amount / 9;
        const c = s.corners;
        if (!([c.nw, c.ne, c.se, c.sw].every((h) => Math.abs(h - plain) < 1e-4) && !(s.faces.up && s.angle !== null))) active = true;
        SIDE_DIRS.forEach(([face, c0, c1], d) => {
            if (!s.faces[face] || Math.max(c[c0], c[c1]) <= 0.01 / 16) return;
            sides.push(SIDE_VALID + (k * TILE + i) * 65536 + d * 16384 + cornerIndex(c[c1]) * 128 + cornerIndex(c[c0]));
        });
    }
    return { active, words, sides, cells };
}
