
// ---------------------------
// Underground Shake – Ultra Optimized + Deferred Effects
// ---------------------------

import { world, system } from "@minecraft/server";

// ===============================
// CONFIG (TUNABLE)
// ===============================
const SHAKE_TICK_INTERVAL = 25;          // main loop every ~0.25s
const EFFECT_DELAY = 5;                  // delay heavy FX by 5 ticks (prevents spikes)
const PLAYER_DETECT_RADIUS = 80;
const PARTICLE_COUNT = 6;
const PARTICLE_RADIUS = 2.2;

// Strong frequency boost (4× shake increase)
const BASE_DENOM = 10;                   // was 30 → now 10 (stronger shaking)
const MIN_DENOM = 4;                     // was 10 → now 4 (aggressive rumble)
const BASE_COOLDOWN_TICKS = 45;          // was 100 → now shorter cooldown
const COOLDOWN_VARIANT_REDUCTION = 1.5;  // higher variant lowers cooldown
const COOLDOWN_MARKVAR_REDUCTION = 0.4;

// Per-player rumble cooldown
const playerNextAllowedTick = new Map();


// ===============================
// FAST Underground Check
// ===============================
function isPlayerUndergroundFast(player) {
    try {
        if (!player || !player.dimension) return false;
        if (player.dimension.id !== "minecraft:overworld") return false;

        const pLoc = player.location;
        if (pLoc.y > 62) return false;

        const top = player.dimension.getTopmostBlock(pLoc);
        if (!top) return false;

        if (pLoc.y >= top.location.y) return false;

        // If top block is solid → underground (cheap)
        return (!top.isAir && !top.isLiquid);
    } catch {
        return false;
    }
}


// ===============================
// Deferred FX Queue
// ===============================
function scheduleShakeEffect(player, storm, tickDelay) {
    const targetName = player.name;

    system.runTimeout(() => {
        const overworld = world.getDimension("overworld");
        if (!overworld) return;

        // Validate still exists
        const pl = world.getPlayers().find(p => p.name === targetName);
        if (!pl || !pl.isValid()) return;

        // Sound
        try { pl.runCommand(`playsound ambient.world.rumble @s`); } catch {}

        // Particles
        try {
            for (let i = 0; i < PARTICLE_COUNT; i++) {
                const rx = pl.location.x + (Math.random() - 0.5) * PARTICLE_RADIUS;
                const ry = pl.location.y + 1.0 + Math.random() * 1.4;
                const rz = pl.location.z + (Math.random() - 0.5) * PARTICLE_RADIUS;
                overworld.spawnParticle("decayed:falling_ash", { x: rx, y: ry, z: rz });
            }
        } catch {}

        // Camera shake (positional)
        try {
            const sLoc = storm.location;
            overworld.runCommandAsync(
                `execute positioned ${sLoc.x.toFixed(2)} ${sLoc.y.toFixed(2)} ${sLoc.z.toFixed(2)} run camerashake add @a[r=16] 0.18 2 positional`
            );
        } catch {}

    }, tickDelay);
}


// ===============================
// MAIN LOOP
// ===============================
let _shakeTick = 0;
system.runInterval(() => {
    _shakeTick++;
    if (_shakeTick % SHAKE_TICK_INTERVAL !== 0) return;

    const overworld = world.getDimension("overworld");
    if (!overworld) return;

    const storm = overworld.getEntities({ families: ["main_wither_storm"] })[0];
    if (!storm) return;

    const sLoc = storm.location;
    const detectRadSq = PLAYER_DETECT_RADIUS ** 2;

    const stormVariant = storm.getComponent?.("minecraft:variant")?.value ?? 0;
    const stormMarkVar = storm.getComponent?.("minecraft:mark_variant")?.value ?? 0;

    for (const player of world.getPlayers()) {
        try {
            if (!player || !player.isValid()) continue;

            const dx = player.location.x - sLoc.x;
            const dy = player.location.y - sLoc.y;
            const dz = player.location.z - sLoc.z;
            if (dx*dx + dy*dy + dz*dz > detectRadSq) continue;

            if (!isPlayerUndergroundFast(player)) {
                try { player.resetProperty("minecraft:in_cave"); } catch {}
                continue;
            }

            try { player.setProperty("minecraft:in_cave", true); } catch {}

            const nowTick = system.currentTick ?? _shakeTick;
            const next = playerNextAllowedTick.get(player.name) ?? 0;
            if (nowTick < next) continue;

            // ---- Probability (stronger shaking) ----
            const denomReduction = (stormVariant * 2.5) + (stormMarkVar * 1.4);
            let denom = Math.max(MIN_DENOM, BASE_DENOM - denomReduction);

            if (Math.floor(Math.random() * denom) !== 0)
                continue;

            // -------------------------
            // Schedule FX in 5 ticks
            // -------------------------
            scheduleShakeEffect(player, storm, EFFECT_DELAY);

            // Set cooldown
            const cd = Math.max(
                10,
                Math.floor(BASE_COOLDOWN_TICKS -
                    (stormVariant * COOLDOWN_VARIANT_REDUCTION) -
                    (stormMarkVar * COOLDOWN_MARKVAR_REDUCTION))
            );

            playerNextAllowedTick.set(player.name, nowTick + cd);

        } catch {}
    }

}, SHAKE_TICK_INTERVAL);
