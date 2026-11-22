import { system } from "@minecraft/server";
import {stormReloadDiagnostics} from "../systems/stormReload.js";
import {getSchedulerDiagnostics,getSchedulerHealth} from "../core/Scheduler.js";
import { ADMIN, commandGroup, stringParam } from "./common.js";
import type { CommandContext } from "./common.js";
import { fail, getStorms, ok, sourcePlayer } from "../systems/commandHelpers.js";
import { clearStormDebugMode, setStormDebugOverlay } from "../systems/stormHunt.js";
import { previewTentacleIndependence } from "../systems/tentacleControl.js";
import { TENTACLE_CHANNELS } from "../systems/tentacleControl.js";
import type { TentacleChannel } from "../systems/tentacleControl.js";
import { contactForm, getContactTuning, setContactTuning } from "../systems/tentacleContactProfiles.js";
import { clearContactDebug, contactDebugReport, toggleContactDebug } from "../systems/tentacleContact.js";
import { runStormTiltControl } from "../storm_head/orientation.js";
import { readStormA1, stormA1Eligible } from "../systems/stormTentacle.js";
import { readStormGiant, readStormGiantRuntime, stormGiantEligible } from "../systems/stormGiantTentacle.js";
import { STORM_GIANT_RIGS } from "../systems/stormGiantRigData.js";
import { clearGiantContactDebug } from "../systems/stormGiantContact.js";
import { routeGiantTentacleControl, routeGiantTentacleForce } from "../systems/stormTentacleForce.js";

const contactCommand = (ctx: CommandContext, key?: "scale" | "offset", report = false) => {
  const player = sourcePlayer(ctx.origin);
  if (!player) return fail("Debug commands require a player origin.");
  const storm = getStorms()
    .filter((e) => e.dimension.id === player.dimension.id && contactForm(e))
    .sort(
      (a, b) =>
        Math.hypot(
          a.location.x - player.location.x,
          a.location.y - player.location.y,
          a.location.z - player.location.z,
        ) -
        Math.hypot(
          b.location.x - player.location.x,
          b.location.y - player.location.y,
          b.location.z - player.location.z,
        ),
    )[0];
  if (!storm) return fail("No active Destroyer or Devour Storm in this dimension.");
  const name = ctx.args.owner,
    owner = name as TentacleChannel | undefined;
  if (name !== undefined && !TENTACLE_CHANNELS.includes(owner!))
    return fail(`Unknown owner. Use: ${TENTACLE_CHANNELS.join(", ")}`);
  if (report) return ok(contactDebugReport(storm));
  if (key) {
    const value = { x: Number(ctx.args.x), y: Number(ctx.args.y), z: Number(ctx.args.z) };
    if (!owner || !Object.values(value).every((n) => typeof n === "number" && Number.isFinite(n)))
      return fail(`Usage: tentacle_${key} <owner> <x> <y> <z>`);
    if (!setContactTuning(storm.id, owner, key, value as { x: number; y: number; z: number }))
      return fail("Scale must be 0.1..4; offsets must be -256..256.");
    return ok(
      `${owner}: ${JSON.stringify(getContactTuning(storm.id, owner))}. Runtime only, scoped to Storm ${storm.id}.`,
    );
  }
  return ok(
    `Contact particles ${toggleContactDebug(storm, owner) ? "ON for 1200 ticks" : "OFF"}: ${owner ?? "sampled owners"}${owner ? ` ${JSON.stringify(getContactTuning(storm.id, owner))}` : ""}.`,
  );
};

const preview = (ctx: Parameters<typeof sourcePlayer>[0], pair: boolean) => {
  const player = sourcePlayer(ctx);
  if (!player) return fail("Debug commands require a player origin.");
  const storm = getStorms()
    .filter(
      (e) =>
        e.typeId === "minecraft:ender_dragon" &&
        e.dimension.id === player.dimension.id &&
        (e.getComponent("minecraft:skin_id")?.value === 1 ||
          (e.getComponent("minecraft:skin_id")?.value === 3 &&
            (e.getComponent("minecraft:variant")?.value ?? 0) >= 16)),
    )
    .sort(
      (a, b) =>
        Math.hypot(
          a.location.x - player.location.x,
          a.location.y - player.location.y,
          a.location.z - player.location.z,
        ) -
        Math.hypot(
          b.location.x - player.location.x,
          b.location.y - player.location.y,
          b.location.z - player.location.z,
        ),
    )[0];
  if (!storm) return fail("No active Destroyer or Devour Storm in this dimension.");
  return ok(
    `Tentacle preview: ${previewTentacleIndependence(storm, pair)} for 200 ticks. Other channels retain phase idle and damage behavior.`,
  );
};

const tentacleCommand = (ctx: CommandContext) => {
  const player = sourcePlayer(ctx.origin);
  if (!player) return fail("Debug commands require a player origin.");
  if (ctx.args.owner === undefined) return preview(ctx.origin, false);
  const requested = String(ctx.args.owner).toLowerCase();
  if ((requested === "nearest" && String(ctx.args.x).toLowerCase() === "a") || /^a[1-5]$/.test(requested)) {
    const action = String(
        requested === "nearest" ? (ctx.args.y ?? "status") : (ctx.args.x ?? "status"),
      ).toLowerCase(),
      host = getStorms()
        .filter(
          (e) =>
            stormA1Eligible(e) &&
            e.dimension.id === player.dimension.id &&
            Math.hypot(
              e.location.x - player.location.x,
              e.location.y - player.location.y,
              e.location.z - player.location.z,
            ) <= 160,
        )
        .sort(
          (a, b) =>
            Math.hypot(
              a.location.x - player.location.x,
              a.location.y - player.location.y,
              a.location.z - player.location.z,
            ) -
            Math.hypot(
              b.location.x - player.location.x,
              b.location.y - player.location.y,
              b.location.z - player.location.z,
            ),
        )[0];
    if (!host) return fail("No active A1-A5 Destroyer within 160 blocks.");
    const owners = [1, 2, 3, 4, 5]
      .map((owner) => ({ owner, state: readStormA1(host.id, owner) }))
      .filter((s) => s.state?.grip);
    owners.sort(
      (a, b) =>
        Math.hypot(
          a.state!.grip!.x - player.location.x,
          a.state!.grip!.y - player.location.y,
          a.state!.grip!.z - player.location.z,
        ) -
        Math.hypot(
          b.state!.grip!.x - player.location.x,
          b.state!.grip!.y - player.location.y,
          b.state!.grip!.z - player.location.z,
        ),
    );
    const owner = requested === "nearest" ? owners[0]?.owner : Number(requested.slice(1));
    if (!owner || !readStormA1(host.id, owner)) return fail("No initialized A owner.");
    if (["smack", "slam", "stab"].includes(action)) {
      player.runCommand("scriptevent decayed:tentacle_force_" + action + " a" + owner);
      return;
    }
    if (!["grab", "release", "status", "dump", "history", "profile_on", "profile_off"].includes(action))
      return fail("A owners support grab, smack, slam, stab, release and status.");
    player.runCommand(
      "scriptevent decayed:storm_tentacle_a" +
        owner +
        " " +
        (action === "status" ? "read" : action) +
        (action === "profile_on" && ctx.args.y !== undefined
          ? " " + String(requested === "nearest" ? (ctx.args.z ?? 50) : ctx.args.y)
          : ""),
    );
    return;
  }

  const storm = getStorms()
    .filter(
      (e) =>
        stormGiantEligible(e) &&
        e.dimension.id === player.dimension.id &&
        Math.hypot(
          e.location.x - player.location.x,
          e.location.y - player.location.y,
          e.location.z - player.location.z,
        ) <= 160,
    )
    .sort(
      (a, b) =>
        Math.hypot(
          a.location.x - player.location.x,
          a.location.y - player.location.y,
          a.location.z - player.location.z,
        ) -
        Math.hypot(
          b.location.x - player.location.x,
          b.location.y - player.location.y,
          b.location.z - player.location.z,
        ),
    )[0];
  if (!storm) return fail("No initialized Phase 5 Destroyer within 160 blocks.");
  let owner = String(ctx.args.owner).toLowerCase(),
    action = String(ctx.args.x ?? "status").toLowerCase(),
    value = ctx.args.y;
  if (owner === "nearest") {
    const category = ["lower", "side", "giant"].includes(action) ? action : undefined;
    if (category) {
      action = String(ctx.args.y ?? "status").toLowerCase();
      value = ctx.args.z;
    }
    const candidates = STORM_GIANT_RIGS.filter((r) => !category || (category === "lower" ? !r.side : r.side))
      .map((r) => ({ id: r.id, state: readStormGiant(storm.id, r.id) }))
      .filter((c) => c.state?.grip);
    candidates.sort(
      (a, b) =>
        Math.hypot(
          a.state!.grip!.x - player.location.x,
          a.state!.grip!.y - player.location.y,
          a.state!.grip!.z - player.location.z,
        ) -
        Math.hypot(
          b.state!.grip!.x - player.location.x,
          b.state!.grip!.y - player.location.y,
          b.state!.grip!.z - player.location.z,
        ),
    );
    owner = candidates[0]?.id ?? "";
  }
  if (!STORM_GIANT_RIGS.some((r) => r.id === owner) && owner !== "all")
    return fail("Use nearest [a|lower|side], lower1..lower6, giant_left, giant_right or all.");
  if (["smack", "slam", "stab"].includes(action)) {
    if (owner === "all") return fail("Choose one attack owner.");
    routeGiantTentacleForce(action as "smack" | "slam" | "stab", owner, player);
    return;
  }
  if (
    ![
      "contact_debug",
      "smack_random",
      "grab",
      "hurt",
      "damage",
      "damage_clear",
      "release",
      "status",
      "profile_on",
      "profile_off",
      "summary",
      "history",
      "dump",
      "debug_on",
      "debug_off",
    ].includes(action)
  )
    return fail(
      "Use contact_debug on/off, grab, smack, slam, stab, hurt, damage <tier>, damage_clear, release or status.",
    );
  routeGiantTentacleControl([owner, action, value].filter((v) => v !== undefined).join(" "), player);
};

export default commandGroup({
  group: "stormdebug",
  description: "Wither Storm overlay controls",
  permissionLevel: ADMIN,
  parameters: [
    stringParam("owner", true),
    stringParam("x", true),
    stringParam("y", true),
    stringParam("z", true),
  ],
  commands: {
    reload: {
      description: "Report reload runtime, phases, ownership maps and original removal",
      run: (ctx) => {
        const report = stormReloadDiagnostics(sourcePlayer(ctx.origin)?.dimension);
        console.info("[StormReloadDebug] " + JSON.stringify(report));
        return ok(JSON.stringify(report));
      },
    },
    tilt: {
      description: "Tilt status, auto, hold <pitch> <roll>, target_on/off, or <setting> <value>",
      run: (ctx) => {
        const command = String(ctx.args.owner ?? "status"),
          args = [ctx.args.x, ctx.args.y, ctx.args.z].filter((value) => value !== undefined);
        const lines: string[] = [];
        runStormTiltControl(
          `${args.length === 1 && command !== "hold" ? "set " : ""}${command}${args.length ? " " + args.join(" ") : ""}`,
          sourcePlayer(ctx.origin) ?? undefined,
          (message) => lines.push(message),
        );
        return ok(lines.join("\n"));
      },
    },
    tentacle_contact: {
      description: "Toggle terrain contact particles for the nearest Storm",
      run: (ctx) => contactCommand(ctx),
    },
    tentacle_offset: {
      description: "Set one owner's local contact offset",
      run: (ctx) => contactCommand(ctx, "offset"),
    },
    tentacle_scale: {
      description: "Set one owner's physical contact scale",
      run: (ctx) => contactCommand(ctx, "scale"),
    },
    tentacle_contact_report: {
      description: "Report sampled owner contact statistics",
      run: (ctx) => contactCommand(ctx, undefined, true),
    },
    tentacle: {
      description: "Control a real lower/giant owner or nearest [lower|giant]",
      run: (ctx) => tentacleCommand(ctx),
    },
    tentacle_pair: {
      description: "Preview two independent tentacles for 200 ticks",
      run: (ctx) => preview(ctx.origin, true),
    },
    on: {
      description: "Enable the Wither Storm debug overlay",
      run(ctx) {
        const p = sourcePlayer(ctx.origin);
        if (!p) return fail("§cDebug commands require a player origin.");
        return ok(`§aStorm debug overlay ${setStormDebugOverlay(p, true) ? "ON" : "OFF"}.`);
      },
    },
    off: {
      description: "Disable the Wither Storm debug overlay",
      run(ctx) {
        const p = sourcePlayer(ctx.origin);
        if (!p) return fail("§cDebug commands require a player origin.");
        for (const storm of getStorms())
          if (storm.dimension.id === p.dimension.id) {
            clearContactDebug(storm);
            clearGiantContactDebug(storm.id);
          }
        return ok(`§aStorm debug overlay ${setStormDebugOverlay(p, false) ? "ON" : "OFF"}.`);
      },
    },
    toggle: {
      description: "Toggle the Wither Storm debug overlay",
      run(ctx) {
        const p = sourcePlayer(ctx.origin);
        if (!p) return fail("§cDebug commands require a player origin.");
        return ok(
          `§aStorm debug overlay ${setStormDebugOverlay(p, !p.hasTag("storm_debug_overlay")) ? "ON" : "OFF"}.`,
        );
      },
    },
    clear: {
      description: "Clear forced debug modes",
      run(ctx) {
        const p = sourcePlayer(ctx.origin);
        if (!p) return fail("§cDebug commands require a player origin.");
        const count = clearStormDebugMode(p);
        for (const storm of getStorms())
          if (storm.dimension.id === p.dimension.id) {
            clearContactDebug(storm, true);
            clearGiantContactDebug(storm.id);
          }
        setStormDebugOverlay(p, false);
        return ok(`§aCleared debug mode on ${count} storm(s) and disabled overlay.`);
      },
    },
    performance: {
      description: "Print a small storm performance summary",
      run() {
        return ok(
          "[StormPerf] " +
            JSON.stringify({
              tick: system.currentTick,
              giant: readStormGiantRuntime(),
              scheduler: getSchedulerHealth(),
              scheduled: getSchedulerDiagnostics().filter(
                (task) => task.scope.includes("stormGiant") || task.scope.includes("stormTentacleCombat"),
              ),
            }),
        );
      },
    },
  },
});
