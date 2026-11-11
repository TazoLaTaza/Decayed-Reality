// Copied from bedrock-java-fluids/runtime/fluid_far_pack.js by gen_fluid.mjs. Edit the skill's copy, then regenerate.
// Far tiles (references/performance-plan.md "Far tiles"): past the exact per-block surface entities (fluid_surface.js
// lodRadius), tile entities draw the same Java tops for far blocks, out to farRadius. Pure (no Bedrock imports): the
// runtime (fluid_surface.js), the generator (tools/surface_assets.mjs farTileAssets) and tests share this one layout
// (bedrock-entity-bitpack: 24 exact bits per int property).
//
// Packed, not a fixed grid: the first fixed 4 x 4 grid posed all 16 slots' bones (and 401 side bones) for about 6
// blocks per tile, and the client lagged (2026-10-27). Now a tile holds up to FAR_SLOTS far blocks of one fluid at one
// height inside a FAR_AREA x FAR_AREA area, each slot with its own position, so its bones are nearly all in use. An
// area with more blocks gets more tiles (pages). Only tops: a far block showing a side keeps its per-block entity.
//
// Properties (30 + phase):
//   fc<i>  slot i's corners, 6 bits each (h * 63, 0.25 px steps): nw | ne << 6 | se << 12 | sw << 18
//   fx<j>  slots 2j and 2j+1, 11 bits each: 0 empty, else 1 + pos + 64 * group (pos = dx + 8 * dz in the area)
//   fg<j>  groups 3j..3j+2, 7 bits each: 0 unused, else 1 + flow cell (atlas cell: 0 still, 1..K a direction)
// The client draws one top pass per group (one flow direction): about 1.2 per tile (tests/bench.mjs).
// The entity stands on slot 0's block (its light is the tile's light); slots are drawn relative to it.
export const FAR_AREA = 8, FAR_SLOTS = 16;
export const CORNER_STEPS = 63, SLOT_BITS = 11, CELL_BITS = 7, GROUPS_PER_WORD = 3;
export const X_WORDS = FAR_SLOTS / 2, G_WORDS = Math.ceil(FAR_SLOTS / GROUPS_PER_WORD);
export const FAR_PROPS = [
    ...Array.from({ length: FAR_SLOTS }, (_, i) => `fc${i}`),
    ...Array.from({ length: X_WORDS }, (_, j) => `fx${j}`),
    ...Array.from({ length: G_WORDS }, (_, j) => `fg${j}`),
];

/** The area holding block (x, z): its min corner, and the block's position in it (dx + FAR_AREA * dz). */
export const farOrigin = (x, z) => [Math.floor(x / FAR_AREA) * FAR_AREA, Math.floor(z / FAR_AREA) * FAR_AREA];
export const farPos = (x, z) => { const [x0, z0] = farOrigin(x, z); return (x - x0) + FAR_AREA * (z - z0); };
export const q6 = (h) => Math.max(0, Math.min(CORNER_STEPS, Math.round(h * CORNER_STEPS)));
/** A shaped block a tile can draw: its top shown and no side (a side keeps the per-block entity). */
export const tileable = (shape) => !!shape && (shape.shape & 1) === 1 && (shape.shape & 30) === 0;

/**
 * slots: up to FAR_SLOTS [pos, shape] (shape: surfaceShape's { nw, ne, se, sw (blocks), shape: faces + 32 * cell }),
 * slot 0 first (the entity's block) -> { words: { prop: value } for every FAR_PROPS name, groups: cells }.
 */
export function farWords(slots) {
    const groups = [], out = {};
    const code = Array.from({ length: FAR_SLOTS }, (_, i) => {
        const s = slots[i];
        if (!s) return 0;
        const cell = s[1].shape >> 5;
        let g = groups.indexOf(cell);
        if (g < 0) { g = groups.length; groups.push(cell); }
        return 1 + s[0] + 64 * g;
    });
    for (let i = 0; i < FAR_SLOTS; i++) { const s = slots[i]?.[1]; out[`fc${i}`] = s ? q6(s.nw) + 64 * q6(s.ne) + 4096 * q6(s.se) + 262144 * q6(s.sw) : 0; }
    for (let j = 0; j < X_WORDS; j++) out[`fx${j}`] = code[2 * j] + code[2 * j + 1] * 2 ** SLOT_BITS;
    for (let j = 0; j < G_WORDS; j++) {
        let w = 0;
        for (let k = GROUPS_PER_WORD - 1; k >= 0; k--) { const g = groups[GROUPS_PER_WORD * j + k]; w = w * 2 ** CELL_BITS + (g === undefined ? 0 : g + 1); }
        out[`fg${j}`] = w;
    }
    return { words: out, groups };
}

/** farWords read back the way the generated Molang reads it (tests): slots { pos, group, nw..sw } or null, group cells. */
export function unpackFar(words) {
    const field = (w, shift, bits) => Math.floor(w / 2 ** shift) % 2 ** bits;
    const slots = [];
    for (let i = 0; i < FAR_SLOTS; i++) {
        const c = words[`fc${i}`], x = field(words[`fx${i >> 1}`], (i & 1) * SLOT_BITS, SLOT_BITS);
        slots.push(x ? { pos: (x - 1) % 64, group: Math.floor((x - 1) / 64), nw: field(c, 0, 6) / CORNER_STEPS, ne: field(c, 6, 6) / CORNER_STEPS, se: field(c, 12, 6) / CORNER_STEPS, sw: field(c, 18, 6) / CORNER_STEPS } : null);
    }
    const groups = Array.from({ length: G_WORDS * GROUPS_PER_WORD }, (_, g) => field(words[`fg${Math.floor(g / GROUPS_PER_WORD)}`], (g % GROUPS_PER_WORD) * CELL_BITS, CELL_BITS) - 1);
    return { slots, groups };
}
