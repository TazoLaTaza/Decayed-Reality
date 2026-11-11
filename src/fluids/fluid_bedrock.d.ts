// Types for runtime/fluid_bedrock.js. With the pixelusion_java_fluids filter the module exists only in the build
// workspace; commit this file next to the import (the generated folder) so the project still typechecks.
import type { Block } from "@minecraft/server";

export type { FluidState } from "./fluid_api.js";
export { notifyFluids, placeFluidSource, pickupFluidSource, fluidAt, setFluidState, surfaceHeightAt, findFluidSourceInView } from "./fluid_api.js";

export function startJavaFluids(options: {
    ns: string;
    states: Record<string, string>;
    defs: readonly object[];
    washable: readonly string[];
    /** The pack's own washed-away blocks beyond `washable` (fluids flow into and break them). */
    isWashable?: (block: Block) => boolean;
    budgetMs?: number;
    entityPush?: boolean;
    surfaceBudgetMs?: number;
}): unknown;
