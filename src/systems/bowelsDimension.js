import { system } from "@minecraft/server";

// =============================================================================
// Bowels Dimension Registration
// Registers the custom void dimension "decayed:bowels" during engine startup.
// The dimension is a void world — terrain is generated on-demand by bowelsGenerator.js.
// =============================================================================

system.beforeEvents.startup.subscribe((event) => {
    event.dimensionRegistry.registerCustomDimension("decayed:bowels");
    console.info("[Bowels] Registered custom dimension: decayed:bowels");
});
