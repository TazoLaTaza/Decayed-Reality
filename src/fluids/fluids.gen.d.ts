// Types for the module gen_fluid.mjs generates. With the pixelusion_java_fluids filter it exists only in the build
// workspace; commit this file next to the import so the project still typechecks.
export const FLUID_NS: string;
export const FLUID_STATES: { amount: string; falling: string; covered: string; shaped: string };
export const FLUID_DEFS: readonly object[];
/** Java #minecraft:washed_away_by_fluids as Bedrock ids. */
export const WASHABLE: readonly string[];
