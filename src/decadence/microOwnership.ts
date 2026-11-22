import {world} from "@minecraft/server";
import {CorruptionOwnership} from "./ownership.js";
import type {Position} from "./network.js";
import {countRuntimeOperation} from "../core/RuntimePerformance.js";
const prefix = "decayed:micro_",
  key = (name: string) => prefix + name.slice("decayed:".length);
export const microOwnership = new CorruptionOwnership({
  get: (name) => {
    countRuntimeOperation("dynamicReads");
    return world.getDynamicProperty(key(name));
  },
  set: (name, value) => {
    countRuntimeOperation("dynamicWrites");
    world.setDynamicProperty(key(name), value);
  },
  keys: () =>
    world
      .getDynamicPropertyIds()
      .filter((name) => name.startsWith(prefix))
      .map((name) => "decayed:" + name.slice(prefix.length)),
});
export const isMicroCorruption = (dimension: string, pos: Position): boolean =>
  !!microOwnership.get(dimension, pos);
