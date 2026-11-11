// Types for runtime/fluid_api.js (the engine's query side, no Bedrock imports). With the pixelusion_java_fluids filter
// the module may exist only in the build workspace; commit this file next to the import so the project typechecks.
import type { Dimension, Player, Vector3 } from "@minecraft/server";

export interface FluidState {
    /** Fluid id, e.g. "pu_vp:milk". */
    type: string;
    /** Java level: 8 for a source, 1..7 flowing. */
    amount: number;
    falling: boolean;
    source: boolean;
}

/** Called by startJavaFluids with the running engine. */
export function setFluidApi(api: unknown): void;
/** A block next to (or at) location changed. */
export function notifyFluids(dimension: Dimension, location: Vector3): void;
/** Places a source; true when placed. */
export function placeFluidSource(dimension: Dimension, location: Vector3, fluidId: string): boolean;
/** Takes a source; its fluid id, or null. */
export function pickupFluidSource(dimension: Dimension, location: Vector3): string | null;
export function fluidAt(dimension: Dimension, location: Vector3): FluidState | null;
/** Sets the fluid as Java's setBlockAndUpdate does (amount 1..8; null = air). True when written. */
export function setFluidState(dimension: Dimension, location: Vector3, fs: { type: string; amount: number; falling?: boolean } | null): boolean;
/** Java's surface height above the block's floor (0..1) at (localX, localZ) of the fluid block, or null. */
export function surfaceHeightAt(dimension: Dimension, location: Vector3, localX?: number, localZ?: number): number | null;
/** Java's SOURCE_ONLY bucket raytrace: the first source along the view, or null. */
export function findFluidSourceInView(player: Player, maxDistance?: number): Vector3 | null;
