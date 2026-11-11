// Copied from bedrock-java-fluids/runtime/fluid_render_math.js by gen_fluid.mjs. Edit the skill's copy, then regenerate.
// Java FluidRenderer.tesselate, the numbers only (net.minecraft.client.renderer.block.FluidRenderer): corner heights,
// which faces render, and the flowing texture's UV rotation. Pure: give it a FluidCore (fluid_core.js).

const H = (core, type, p) => { // FluidRenderer.getHeight(level, type, pos)
    const b = core.get(p);
    if (b.fluid && b.fluid.type === type) {
        const above = core.get([p[0], p[1] + 1, p[2]]).fluid;
        return above && above.type === type ? 1 : b.fluid.amount / 9;
    }
    return !b.solid ? 0 : -1;
};
function addWeighted(acc, h) {
    if (h >= 0.8) { acc[0] += h * 10; acc[1] += 10; }
    else if (h >= 0) { acc[0] += h; acc[1] += 1; }
}
function averageHeight(core, type, hSelf, h2, h1, corner) {
    if (h1 >= 1 || h2 >= 1) return 1;
    const acc = [0, 0];
    if (h1 > 0 || h2 > 0) {
        const hc = H(core, type, corner);
        if (hc >= 1) return 1;
        addWeighted(acc, hc);
    }
    addWeighted(acc, hSelf);
    addWeighted(acc, h1);
    addWeighted(acc, h2);
    return acc[0] / acc[1];
}

/**
 * Surface of the fluid block at p, exactly as Java draws it:
 *   corners { nw, ne, sw, se } in blocks (0..1; the top face is drawn 0.001 lower when visible),
 *   faces   { up, down, north, south, west, east } true when Java renders that face,
 *   flow    the getFlow vector, and angle (radians, Java's atan2(z, x) - PI/2) when the top uses the flowing texture.
 */
export function fluidSurface(core, p) {
    const self = core.get(p).fluid;
    if (!self) return null;
    const t = self.type;
    const n = (dx, dy, dz) => [p[0] + dx, p[1] + dy, p[2] + dz];
    const nb = (dx, dy, dz) => core.get(n(dx, dy, dz));
    const sameAt = (b) => !!b.fluid && b.fluid.type === t;
    const up = nb(0, 1, 0), down = nb(0, -1, 0);
    const faces = {
        up: !sameAt(up),
        down: !sameAt(down) && !down.solid,
        north: !sameAt(nb(0, 0, -1)) && !nb(0, 0, -1).solid,
        south: !sameAt(nb(0, 0, 1)) && !nb(0, 0, 1).solid,
        west: !sameAt(nb(-1, 0, 0)) && !nb(-1, 0, 0).solid,
        east: !sameAt(nb(1, 0, 0)) && !nb(1, 0, 0).solid,
    };
    const hSelf = H(core, t, p);
    let c;
    if (hSelf >= 1) c = { nw: 1, ne: 1, sw: 1, se: 1 };
    else {
        const hN = H(core, t, n(0, 0, -1)), hS = H(core, t, n(0, 0, 1)), hE = H(core, t, n(1, 0, 0)), hW = H(core, t, n(-1, 0, 0));
        c = {
            ne: averageHeight(core, t, hSelf, hN, hE, n(1, 0, -1)),
            nw: averageHeight(core, t, hSelf, hN, hW, n(-1, 0, -1)),
            se: averageHeight(core, t, hSelf, hS, hE, n(1, 0, 1)),
            sw: averageHeight(core, t, hSelf, hS, hW, n(-1, 0, 1)),
        };
    }
    // The top is hidden only by a full opaque block above when the surface reaches the top (isFaceOccludedByNeighbor UP).
    if (faces.up && up.solid && Math.min(c.nw, c.ne, c.sw, c.se) >= 1) faces.up = false;
    const flow = core.getFlow(p);
    const still = flow[0] === 0 && flow[2] === 0;
    return { corners: c, faces, flow, angle: still ? null : Math.atan2(flow[2], flow[0]) - Math.PI / 2, falling: self.falling };
}

/** The flowing sprite's UVs for the top face (0..1 within the sprite), corners in Java's vertex order NW, SW, SE, NE. */
export function flowUvs(angle) {
    const s = Math.sin(angle) * 0.25, c = Math.cos(angle) * 0.25;
    return {
        nw: [0.5 + (-c - s), 0.5 + (-c + s)],
        sw: [0.5 + (-c + s), 0.5 + (c + s)],
        se: [0.5 + (c + s), 0.5 + (c - s)],
        ne: [0.5 + (c - s), 0.5 + (-c - s)],
    };
}
/** Side face UVs: u 0..0.5 of the flowing sprite, v from (1 - h) * 0.5 down to 0.5 (Java samples the top-left quarter). */
export const sideUv = (h) => ({ u0: 0, u1: 0.5, v0: (1 - h) * 0.5, v1: 0.5 });

// ---- Surface entity pose (tools/surface_assets.mjs "plane"): what changes only when the fluid does, computed once here
// and sent as entity properties, so no client evaluates atan2 or sqrt per frame.
// Sides: name, plus-end corner, minus-end corner (the side's quad runs from the minus end to the plus end).
export const PLANE_SIDES = [["n", "ne", "nw"], ["e", "se", "ne"], ["s", "sw", "se"], ["w", "nw", "sw"]];
/** Property name -> [min, max] for the pose values planeParams returns. */
export const PLANE_PARAM_RANGES = {
    c1: [-32, 48], c2: [-32, 48], p1: [-180, 180], p2: [-180, 180], g1: [0, 4], g2: [0, 4],
    ...Object.fromEntries(PLANE_SIDES.flatMap(([s]) => [[`wa${s}`, [-90, 90]], [`wb${s}`, [-90, 90]], [`ws${s}`, [0, 4]]])),
};
/**
 * Corner heights (blocks) -> the surface entity's pose, in pixels and degrees as Molang uses them:
 *   top half i (1: NW-NE-SE, 2: NW-SW-SE) lies on y = c + a x + b z; g = |(a, b)|, p = atan2(b, a)
 *   side wedge: shear y' = y + k x (k = (plus - minus) / 16) as two Z rotations around a stretch (the SVD of
 *   [[1, 0], [k, 1]]): wa = -(zb + za) / 2, wb = -(zb - za) / 2, ws = sqrt(1 + k^2/4) + |k|/2 (the other stretch is 1 / ws)
 */
export function planeParams(c) {
    const DEG = 180 / Math.PI;
    const h = { nw: c.nw * 16, ne: c.ne * 16, se: c.se * 16, sw: c.sw * 16 };
    const a1 = (h.ne - h.nw) / 16, b1 = (h.ne - h.se) / 16, a2 = (h.se - h.sw) / 16, b2 = (h.nw - h.sw) / 16;
    const out = {
        c1: h.ne - 8 * a1 - 8 * b1, c2: h.sw + 8 * a2 + 8 * b2,
        p1: Math.atan2(b1, a1) * DEG, p2: Math.atan2(b2, a2) * DEG, g1: Math.hypot(a1, b1), g2: Math.hypot(a2, b2),
    };
    for (const [s, plus, minus] of PLANE_SIDES) {
        const k = (h[plus] - h[minus]) / 16;
        const za = Math.atan2(k / 2, 0) * DEG, zb = Math.atan2(k / 2, 1) * DEG;
        out[`wa${s}`] = -(zb + za) / 2;
        out[`wb${s}`] = -(zb - za) / 2;
        out[`ws${s}`] = Math.sqrt(1 + (k * k) / 4) + Math.abs(k) / 2;
    }
    return out;
}
