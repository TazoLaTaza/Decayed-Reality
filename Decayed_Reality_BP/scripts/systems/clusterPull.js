// clusterPull v10 — Perfect Cinematic Spiral (MCSM Accurate)
// ✔ Full manual spiral control
// ✔ Zero physics hacks
// ✔ Always collapses
// ✔ Slow and elegant like Story Mode
// ✔ No infinite orbiting
// ✔ No jitter
// ✔ Smooth vertical alignment

import { system, world } from "@minecraft/server";
import { cache } from "./cache";

const MAX_DIST = 140;

// Commanded Wither: smaller & tighter funnel
const CW_SPIRAL = {
    angleSpeed: 0.12,      // slow rotation
    shrinkRate: 0.035,     // slow inward collapse
    baseImpulse: 0.35,     // soft movement toward spiral target
    verticalLerp: 0.08     // slow vertical convergence
};

// Dragon: larger, cinematic funnel
const DR_SPIRAL = {
    angleSpeed: 0.085,
    shrinkRate: 0.02,
    baseImpulse: 0.25,
    verticalLerp: 0.06
};

// Cluster states
// angle, radius
const spiralState = new WeakMap();

// Cache eligible clusters
system.runInterval(() => {
    const dim = world.getDimension("overworld");
    try {
        cache.shakingClusters = dim.getEntities({
            type: "decayed:cluster",
            tags: ["cluster_finished_shaking", "hasfinishedshaking"]
        });
    } catch {
        cache.shakingClusters = [];
    }
}, 20);

// MAIN LOOP — fully manual MCSM-style spiral
system.runInterval(() => {
    const dim = world.getDimension("overworld");

    const storm = dim.getEntities({ families: ["main_wither_storm"] })[0];
    if (!storm?.isValid?.()) return;

    const sLoc = storm.location;
    const clusters = cache.shakingClusters;
    if (!clusters?.length) return;

    // Choose funnel style
    let vortex = CW_SPIRAL;

    if (storm.typeId === "minecraft:ender_dragon") {
        const skin = storm.getComponent("minecraft:skin_id")?.value ?? 0;
        if (skin === 1 || skin === 3) vortex = DR_SPIRAL;
    }

    // True "mouth" of the vortex
    let coreY = sLoc.y - 4;
    if (storm.typeId === "minecraft:ender_dragon") coreY = sLoc.y - 6;

    for (const c of clusters) {
        if (!c?.isValid?.()) continue;

        const cLoc = c.location;

        // compute 3d distance
        const dx = sLoc.x - cLoc.x;
        const dy = coreY - cLoc.y;
        const dz = sLoc.z - cLoc.z;

        const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (!dist || dist > MAX_DIST) continue;

        // Initialize spiral state
        let st = spiralState.get(c);
        if (!st) {
            const angle = Math.random() * Math.PI * 2;
            const radius = Math.sqrt(dx * dx + dz * dz); // horizontal distance
            st = { angle, radius };
            spiralState.set(c, st);
        }

        // shrink radius (slow collapse)
        st.radius -= vortex.shrinkRate;
        if (st.radius < 0) st.radius = 0;

        // rotate smoothly
        st.angle += vortex.angleSpeed;

        // target point on the spiral curve
        const targetX = sLoc.x + Math.cos(st.angle) * st.radius;
        const targetZ = sLoc.z + Math.sin(st.angle) * st.radius;

        // vertical target
        const targetY = cLoc.y + dy * vortex.verticalLerp;

        // direction to the target point
        const dirX = targetX - cLoc.x;
        const dirY = targetY - cLoc.y;
        const dirZ = targetZ - cLoc.z;

        const mag = Math.sqrt(dirX * dirX + dirY * dirY + dirZ * dirZ) || 1;

        const impulse = {
            x: (dirX / mag) * vortex.baseImpulse,
            y: (dirY / mag) * vortex.baseImpulse,
            z: (dirZ / mag) * vortex.baseImpulse
        };

        // beam override (slightly stronger inward motion)
        if (c.hasTag("beam")) {
            impulse.x *= 1.45;
            impulse.y *= 1.45;
            impulse.z *= 1.45;
        }

        try {
            c.applyImpulse(impulse);
        } catch {}
    }
}, 2);
