import { startProceduralManager } from "../procedural";
import { startCommandedWitherTick } from "./CommandedWitherTick";
import { startTickBus } from "./TickBus";
import { startMainStormTick } from "./WitherStormTick_modular";

startTickBus();
startProceduralManager();
startMainStormTick();
startCommandedWitherTick();

export * from "./CommandedWitherTick";
export * from "./TickBus";
export * from "./TickingConfig";
export * from "./WitherStormTick_evolution";
export * from "./WitherStormTick_modular";
