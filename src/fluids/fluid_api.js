// Copied from bedrock-java-fluids/runtime/fluid_api.js by gen_fluid.mjs. Edit the skill's copy, then regenerate.
// The Java fluid engine's query side, with no imports: code that only reads or sets fluids (surface heights for
// particles, a projectile meeting a fluid, a block catching fire) imports this instead of the driver, so it doesn't pull
// in the driver's Bedrock modules. fluid_bedrock.js registers the running engine here and re-exports these.
let api = null;

/** Called by startJavaFluids (fluid_bedrock.js) with the running engine. */
export function setFluidApi(next) { api = next; }

/** Other systems: a block next to (or at) loc changed. */
export const notifyFluids = (dimension, location) => api?.notify(dimension, location);
/** Buckets: place a source (true when placed) / take a source (its fluid id, or null). */
export const placeFluidSource = (dimension, location, fluidId) => api?.place(dimension, location, fluidId) ?? false;
export const pickupFluidSource = (dimension, location) => api?.pickup(dimension, location) ?? null;
export const fluidAt = (dimension, location) => api?.fluidAt(dimension, location) ?? null;
/**
 * Sets the fluid at location as Java's setBlockAndUpdate does (the block and its fluid neighbours schedule their ticks).
 * fs: { type, amount 1..8, falling } of one of these fluids, or null for air. True when written.
 */
export const setFluidState = (dimension, location, fs) => api?.set(dimension, location, fs) ?? false;
/** Java's surface height (blocks above the block's floor) at (lx, lz) in 0..1 of the fluid block at location, or null. */
export const surfaceHeightAt = (dimension, location, lx = 0.5, lz = 0.5) => api?.surfaceY(dimension, location, lx, lz) ?? null;

/**
 * Java BucketItem raytrace with ClipContext.Fluid.SOURCE_ONLY: the first source block of one of these fluids along the
 * player's view, stopping at a solid block. Fluid blocks have no selection box (Java fluids are not targetable), so an
 * empty bucket must find the source this way. Returns the block location or null.
 */
export function findFluidSourceInView(player, maxDistance = 5) {
    if (!api || typeof player?.getHeadLocation !== "function" || typeof player.getViewDirection !== "function") return null;
    let eye, d;
    try { eye = player.getHeadLocation(); d = player.getViewDirection(); } catch { return null; }
    let last = "";
    for (let t = 0; t <= maxDistance; t += 0.05) {
        const p = { x: Math.floor(eye.x + d.x * t), y: Math.floor(eye.y + d.y * t), z: Math.floor(eye.z + d.z * t) };
        const key = `${p.x},${p.y},${p.z}`;
        if (key === last) continue;
        last = key;
        const fs = api.fluidAt(player.dimension, p);
        if (fs && api.isOurs(fs.type)) { if (fs.source) return p; continue; }
        let b;
        try { b = player.dimension.getBlock(p); } catch { return null; }
        let solid = false;
        if (b && typeof b.isLiquidBlocking === "function") { try { solid = !!b.isLiquidBlocking("Water"); } catch { solid = false; } }
        if (!b || solid) return null;
    }
    return null;
}
