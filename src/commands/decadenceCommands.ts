import {ADMIN,boolParam,commandGroup,intParam,locParam,stringParam} from "./common.js";
import {resolveCommandOrigin} from "../systems/commandHelpers.js";
import {decadence,decadenceDebug,decadenceDiagnostics,decadenceReady,setDecadenceDebug,startDecadenceColony,startDecadenceOutbreak} from "../decadence/runtime.js";
import type {Position} from "../decadence/network.js";
export default commandGroup({
  group: "decadence",
  description:
    "Decadence colonies: info/start/outbreak, pause/resume/remove <ID>, energy <ID> <amount>, debug on/off",
  permissionLevel: ADMIN,
  defaultAction: "info",
  parameters: [
    stringParam("colony", true),
    intParam("amount", true),
    locParam("location", true),
    boolParam("enabled", true),
  ],
  commands: Object.fromEntries(
    [
      "start",
      "outbreak",
      "pause",
      "resume",
      "remove",
      "remove_all",
      "info",
      "energy",
      "explore",
      "debug",
    ].map((action) => [
      action,
      {
        run: (ctx) => {
          decadenceReady();
          const origin = resolveCommandOrigin(ctx.origin);
          if (action === "remove_all")
            return (
              "Stopped " +
              decadence.removeAll() +
              " Decadence colonies. Colony-owned corruption will dissipate in bounded patches as its chunks load."
            );
          if (action === "info" && ctx.args.colony === undefined) {
            const diagnostics = decadenceDiagnostics();
            console.info("[DecadenceDiagnostics] " + diagnostics);
            return diagnostics;
          }
          if (action === "debug") {
            const value = ctx.args.enabled ?? ctx.args.colony;
            if (value !== undefined && ![true, false, "on", "off"].includes(value as boolean | string))
              throw new Error("Use debug on or off.");
            setDecadenceDebug(value === undefined ? !decadenceDebug : value === true || value === "on");
            return "Decadence debug " + (decadenceDebug ? "enabled." : "disabled.");
          }
          if (action === "start" || action === "outbreak") {
            const location = (ctx.args.location as Position | undefined) ?? origin?.location;
            if (!origin || !location) throw new Error("Start requires a dimension and location.");
            const colony = (action === "outbreak" ? startDecadenceOutbreak : startDecadenceColony)(
              origin.dimension,
              { x: Math.floor(location.x), y: Math.floor(location.y), z: Math.floor(location.z) },
            );
            return (
              "Decadence colony " +
              colony.id +
              " started at " +
              colony.origin.x +
              " " +
              colony.origin.y +
              " " +
              colony.origin.z +
              "."
            );
          }
          const id = Number(ctx.args.colony);
          if (!Number.isInteger(id) || !decadence.colonies.has(id))
            throw new Error("Choose an existing colony ID from /decayed:decadence info.");
          if (action === "info") {
            const c = decadence.colonies.get(id)!;
            return JSON.stringify({
              id: c.id,
              dimension: c.dimension,
              origin: c.origin,
              energy: c.energy,
              paused: c.paused,
              nodes: c.nodes.length,
              fronts: c.fronts.length,
              signals: c.signals.length,
            });
          }
          if (action === "pause" || action === "resume") decadence.setPaused(id, action === "pause");
          else if (action === "remove") decadence.remove(id);
          else if (action === "energy") decadence.addEnergy(id, Number(ctx.args.amount));
          else if (action === "explore") decadence.explore(id);
          return "Decadence " + action + " applied to colony " + id + ".";
        },
      },
    ]),
  ),
});
