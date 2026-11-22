import type {Entity} from "@minecraft/server";
import {STORM_POSE_PROPERTIES} from "./stormTentaclePose.js";
import {severedTentacleLane} from "./stormTentacleForms.js";
export const devourOwnershipDiagnostics = (storm: Entity, publicationTick?: number) => {
  const skin = storm.getComponent("minecraft:skin_id")?.value,
    variant = storm.getComponent("minecraft:variant")?.value ?? 0,
    phase = storm.getProperty("decayed:storm_phases"),
    cycle = storm.getProperty("decayed:storm_cycles"),
    visible = skin === 3 && variant >= 16 && !storm.getProperty("decayed:catalyst");
  const procedural =
    visible &&
    variant <= 22 &&
    !storm.getComponent("minecraft:is_chested") &&
    (storm.getComponent("minecraft:health")?.currentValue ?? 0) > 0 &&
    Number(storm.getProperty("decayed:death") ?? 0) === 0 &&
    phase === "phase_devour" &&
    cycle === "devour";
  const activeSevered =
      skin === 3 &&
      (storm.getComponent("minecraft:health")?.currentValue ?? 0) > 0 &&
      Number(storm.getProperty("decayed:death") ?? 0) === 0,
    proceduralSevered =
      !!severedTentacleLane(storm) &&
      activeSevered &&
      !storm.getComponent("minecraft:is_chested") &&
      !storm.getProperty("decayed:catalyst");
  const lane = variant === 14 ? "left" : variant === 15 ? "right" : undefined,
    severed =
      lane && (skin === 2 || skin === 3) && !storm.getProperty("decayed:catalyst")
        ? {
            lane,
            logicalSEnabled: proceduralSevered,
            expectedProceduralOwners: proceduralSevered
              ? Array.from({ length: 6 }, (_, i) => ({
                  owner: "severed_" + lane + "_lower" + (i + 1),
                  transportIndex: i,
                  aliases: ["idle", "idle55", "pose", "grab"].map(
                    (kind) => "t_severed_" + lane + "_lower" + (i + 1) + "_" + kind,
                  ),
                }))
              : [],
            geometry: "geometry.severed_" + lane,
            expectedOwner:
              skin === 2 ? "play_dead_severed_" + lane : activeSevered ? "severed_" + lane : null,
            expectedFallback: activeSevered
              ? "animation.wither_storm.severed_" + lane + ".owned_idle"
              : skin === 2
                ? "authored Play Dead controller"
                : null,
            phaseSynchronized: phase === "severed_" + lane && cycle === "severed",
            birth: !!storm.getComponent("minecraft:is_chested"),
            death: storm.getProperty("decayed:death"),
            engineControllerObserved: false,
          }
        : undefined;
  return {
    phase,
    cycle,
    skin,
    variant,
    visible,
    logicalDEnabled: procedural,
    severed,
    expectedLower1Controller: procedural ? "devour_control" : "authored devour_phase_idle fallback",
    expectedProceduralOwners: Array.from({ length: 8 }, (_, i) => ({
      transportIndex: i,
      owner: i < 6 ? "lower_" + (i + 1) : i === 6 ? "large_right" : "large_left",
      expectedController: procedural ? "devour_control" : "authored fallback",
      aliases: ["idle", "idle55", "pose", ...(i < 6 ? ["grab"] : []), "smack", "agitated"].map(
        (name) => "t_devour_" + i + "_" + name,
      ),
    })),
    lastServerPosePublicationTick: publicationTick ?? null,
    packedPose: [
      ...STORM_POSE_PROPERTIES,
      ...Array.from({ length: 5 }, (_, i) => "decayed:tentacles_" + i),
    ].map((key) => ({ property: key, value: storm.getProperty(key) })),
    proceduralAliases: ["idle", "idle55", "pose", "grab", "smack", "agitated"].map(
      (name) => "t_devour_0_" + name,
    ),
    authoredOwners: [
      "procedural_left_5",
      "procedural_left_6",
      "procedural_left_7",
      "procedural_left_8",
      "procedural_right_3",
      "procedural_right_4",
    ].map((name) => ({ owner: name, idleAlias: "t_" + name + "_devour_phase_idle" })),
    aliasCheck:
      "Run validate:devour-tentacle; expected owners describe server inputs, engine controller state requires native observation",
  };
};
