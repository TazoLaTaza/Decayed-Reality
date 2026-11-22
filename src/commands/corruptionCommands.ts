import { Player } from "@minecraft/server";
import type { Vector3 } from "@minecraft/server";
import { ADMIN,commandGroup,intParam,locParam,playerParam } from "./common.js";
import { normalizeMany,resolveCommandOrigin } from "../systems/commandHelpers.js";
import { exposeSickness,cureSickness,setSicknessStage } from "../biology/sickness.js";
import { SICKNESS_EXPOSURE } from "../biology/rules.js";
import {playSicknessReaction} from "../biology/sicknessReactions.js";
import { startTerrainCorruption } from "../decadence/terrainCommand.js";
import decadenceCommands from "./decadenceCommands.js";
import type {CommandAction} from "./common.js";
const commands: Record<string, CommandAction> = Object.fromEntries(
  ["sickness", "stage", "terrain", "both", "cure", "headache"].map((action) => [
    action,
    {
      run: (ctx) => {
        const origin = resolveCommandOrigin(ctx.origin),
          players = normalizeMany(ctx.args.players).filter((e): e is Player => e instanceof Player);
        if (ctx.args.players === undefined && origin?.entity instanceof Player) players.push(origin.entity);
        if (players.length > 16) throw new Error("Select at most 16 players.");
        if (action === "headache") {
          const severity = Number(ctx.args.severity ?? ctx.args.value ?? 1);
          if (!Number.isInteger(severity) || severity < 1 || severity > 2)
            throw new Error("Headache severity must be 1 (normal) or 2 (massive).");
          if (!players.length) throw new Error("Select a player for the headache.");
          let affected = 0;
          for (const player of players)
            if (playSicknessReaction(player, severity === 2 ? 3 : 2, true)) affected++;
          return (
            "Triggered " +
            (severity === 2 ? "massive" : "normal") +
            " headache for " +
            affected +
            " player(s)."
          );
        }
        const radius = Number(ctx.args.radius ?? 3),
          exposure = Number(
            ctx.args.exposure ??
              (action === "sickness" || action === "both" ? ctx.args.value : undefined) ??
              SICKNESS_EXPOSURE,
          );
        if (!Number.isInteger(radius) || radius < 0 || radius > 8)
          throw new Error("Radius must be an integer from 0 to 8.");
        if (!Number.isInteger(exposure) || exposure < 1 || exposure > SICKNESS_EXPOSURE)
          throw new Error("Exposure must be an integer from 1 to " + SICKNESS_EXPOSURE + ".");
        if (action !== "terrain" && !players.length) throw new Error("Select a player for sickness or cure.");
        if (action === "stage") {
          const stage = Number(ctx.args.stage ?? ctx.args.value);
          if (!Number.isInteger(stage) || stage < 0 || stage > 5)
            throw new Error("Sickness stage must be 0 through 5.");
          for (const player of players) setSicknessStage(player, stage);
          return "Set sickness stage " + stage + " for " + players.length + " player(s).";
        }
        const dimension = ctx.args.location
            ? origin?.dimension
            : (players[0]?.dimension ?? origin?.dimension),
          location = (ctx.args.location as Vector3 | undefined) ?? players[0]?.location ?? origin?.location;
        let terrainFeedback = "";
        if (action === "terrain" || action === "both") {
          if (!dimension || !location) throw new Error("Terrain corruption needs a world location.");
          terrainFeedback = startTerrainCorruption(dimension, location, radius);
        }
        let affected = 0;
        for (const player of players)
          if (action === "cure") {
            cureSickness(player);
            affected++;
          } else if (action === "sickness" || action === "both") {
            if (exposeSickness(player, exposure)) affected++;
          }
        return action === "terrain"
          ? terrainFeedback
          : action === "cure"
            ? "Cured " + affected + " player(s)."
            : (action === "both" ? terrainFeedback + " " : "") +
              "Applied sickness exposure to " +
              affected +
              " player(s); game-mode and cure immunity rules are respected.";
      },
    },
  ]),
);
export default [
  commandGroup({
    group: "decadence_sickness",
    description:
      "Decadence sickness: sickness [exposure], stage <0..5>, cure, headache [1|2], both; optional players/location/radius",
    permissionLevel: ADMIN,
    parameters: [
      intParam("value", true),
      playerParam("players", true),
      locParam("location", true),
      intParam("radius", true),
    ],
    commands: Object.fromEntries(
      ["sickness", "stage", "cure", "headache", "both"].map((action) => [action, commands[action]]),
    ),
  }),
  commandGroup({
    group: "decadence_terrain",
    description: "Decadence terrain: start/outbreak [location], spread [location] [radius 0..8]",
    permissionLevel: ADMIN,
    parameters: [locParam("location", true), intParam("radius", true)],
    commands: {
      start: decadenceCommands.commands.start,
      outbreak: decadenceCommands.commands.outbreak,
      spread: commands.terrain,
    },
  }),
];
