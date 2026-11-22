import type {CommandAction} from "./common.js";
import {sourcePlayer} from "../systems/commandHelpers.js";
import {triggerRumble} from "../shake.js";
import {startStormPursuit} from "../systems/stormPursuit.js";
import {isStormHuntEligible} from "../systems/stormHuntEligibility.js";
import {cache} from "../clusters/cache.js";
import {boundedNumber} from "./stormArguments.js";
export const atmosphereCommands: Record<string, CommandAction> = {
  rumble: {
    description: "Trigger nearby falling rumble clusters: rumble [intensity 1..4] [radius 4..32]",
    run: (ctx) => {
      const player = sourcePlayer(ctx.origin);
      if (!player) throw Error("A player must execute this command.");
      return (
        "Queued " +
        triggerRumble(
          player,
          boundedNumber(ctx.args.operation ?? 2, 1, 4, true),
          boundedNumber(ctx.args.value ?? 16, 4, 32, true),
        ) +
        " falling cluster candidates."
      );
    },
  },
  pursuit: {
    description: "Activate 15 seconds of pursuit and head barrage",
    run: (ctx) => {
      const player = sourcePlayer(ctx.origin);
      if (!player) throw Error("A player must execute this command.");
      const p = player.location,
        storm = cache.mainStormDragons
          .filter(
            (s) =>
              isStormHuntEligible(s) &&
              s.dimension.id === player.dimension.id &&
              Math.hypot(s.location.x - p.x, s.location.y - p.y, s.location.z - p.z) <= 256,
          )
          .sort(
            (a, b) =>
              Math.hypot(a.location.x - p.x, a.location.z - p.z) -
              Math.hypot(b.location.x - p.x, b.location.z - p.z),
          )[0];
      if (!storm || !startStormPursuit(storm))
        throw Error("No eligible nearby Storm, or pursuit already active.");
      return "Pursuit active for 15 seconds.";
    },
  },
};
