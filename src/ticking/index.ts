import { startProceduralManager } from "../procedural/index.js";
import { startCommandedWitherTick } from "./CommandedWitherTick.js";
import { startTickBus } from "./TickBus.js";
import { startMainStormTick } from "./WitherStormTick_modular.js";

startTickBus();
startProceduralManager();
startMainStormTick();
startCommandedWitherTick();

export * from "./CommandedWitherTick.js";
export * from "./TickBus.js";
export * from "./TickingConfig.js";
export * from "./WitherStormTick_evolution.js";
export * from "./WitherStormTick_modular.js";
