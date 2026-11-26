import { countRuntimeOperation } from "../core/RuntimePerformance.js";
import { profileCallback } from "../core/RuntimePerformance.js";
import { logDiagnostic, reportCaughtError } from "../core/diagnostics.js";
import { StructureAnimationMode, StructureRotation, system, world } from "@minecraft/server";
import type { Dimension, Player, Vector3 } from "@minecraft/server";
import { MessageFormData } from "@minecraft/server-ui";

const GENERATED_PROP = "endertown_generated";
const BASE_Y = 45;
const ANIMATION_SECONDS = 2;
const ANIMATION_TICKS = ANIMATION_SECONDS * 20;
const LAUNCH_INTERVAL_TICKS = 16;
const ENTRANCE = { x: 238, y: 65, z: -290 };

// endertown is a 6x6 grid of sections, named endertown1a ... endertown6f
// number = x step, letter = z step. last z step is only 38 blocks, not 64
const SECTION_X = [0, 64, 128, 192, 256, 320];
const SECTION_Z = [0, -64, -128, -192, -256, -294];
const SECTION_LETTERS = ["a", "b", "c", "d", "e", "f"];
const FORM_DELAY_TICKS = 60;
const FORM_RETRY_TICKS = 40;
const FORM_MAX_RETRIES = 5;
interface StructurePiece {
  id: string;
  location: Vector3;
}
const STRUCTURE_GRID: StructurePiece[] = [];

SECTION_X.forEach((x, xi) => {
  SECTION_Z.forEach((z, zi) => {
    STRUCTURE_GRID.push({
      id: `mystructure:endertown${xi + 1}${SECTION_LETTERS[zi]}`,
      location: { x, y: BASE_Y, z },
    });
  });
});

let generating = false;
let index = 0;
let activeDimension: Dimension | undefined;

const players = (): Player[] => {
  try {
    return (countRuntimeOperation("entityQueries"), world.getAllPlayers());
  } catch (error) {
    reportCaughtError("systems/endertownGenerator", "enumerate players", error);
    return [];
  }
};

const sendAll = (message: string): void => {
  for (const player of players()) {
    try {
      player.sendMessage(message);
    } catch (error) {
      reportCaughtError("systems/endertownGenerator", "player.sendMessage(message) at source line 40", error);
    }
  }
};

const reset = (): void => {
  generating = false;
  index = 0;
  activeDimension = undefined;
};

const fail = (message: string, detail?: string): void => {
  reset();
  if (detail) logDiagnostic("Endertown", "error", detail);
  sendAll(message);
};

const validateStructures = (): StructurePiece[] | null => {
  try {
    const ids = new Set(world.structureManager.getPackStructureIds());
    const missing = STRUCTURE_GRID.filter((piece) => !ids.has(piece.id));

    for (const piece of missing) {
      logDiagnostic("Endertown", "error", "missing required structure", { id: piece.id });
    }

    return missing;
  } catch (error) {
    reportCaughtError("Endertown", "validate required structures", error, { level: "error" });
    return null;
  }
};

const showTeleportPrompt = (player: Player, dimension: Dimension, retry = 0): void => {
  if (!player?.isValid) return;

  const form = new MessageFormData()
    .title("§5Endertown")
    .body("§fEndertown has been generated.\n\n§7Would you like to teleport to the entrance?")
    .button1("§fStay here")
    .button2("§aTeleport");

  try {
    form
      .show(player)
      .then(
        profileCallback("systems/endertownGenerator/then:0", (result) => {
          if (!player.isValid) return;

          if (result.canceled || result.selection === undefined) {
            const reason = result.cancelationReason ?? "Unknown";

            logDiagnostic("Endertown", "warn", "teleport prompt canceled", {
              player: player.name,
              reason,
              attempt: retry + 1,
              maxAttempts: FORM_MAX_RETRIES + 1,
            });

            if (reason === "UserBusy" && retry < FORM_MAX_RETRIES) {
              system.runTimeout(
                profileCallback("systems/endertownGenerator/runTimeout", () =>
                  showTeleportPrompt(player, dimension, retry + 1),
                ),
                FORM_RETRY_TICKS,
              );
            }

            return;
          }

          if (result.selection !== 1) return;

          try {
            player.teleport(ENTRANCE, {
              dimension,
              keepVelocity: false,
              checkForBlocks: false,
            });
          } catch (error) {
            reportCaughtError("Endertown", `teleport player ${player.name}`, error, { level: "error" });
          }
        }),
      )
      .catch(
        profileCallback("systems/endertownGenerator/catch:0", (error) => {
          reportCaughtError("Endertown", `show teleport form for ${player.name}`, error, { level: "error" });
        }),
      );
  } catch (error) {
    reportCaughtError("Endertown", `open teleport form for ${player.name}`, error, { level: "error" });
  }
};

const complete = (): void => {
  if (!generating) return;

  const dimension = activeDimension;
  if (!dimension) {
    fail("§5[Endertown] §cGeneration state was lost.", "Active dimension disappeared before completion.");
    return;
  }

  try {
    (countRuntimeOperation("dynamicWrites"), world.setDynamicProperty(GENERATED_PROP, true));
  } catch (error) {
    reportCaughtError(
      "systems/endertownGenerator",
      "world.setDynamicProperty(GENERATED_PROP,true); at source line 129",
      error,
    );
    fail(
      "§5[Endertown] §cGeneration failed. Check the server log.",
      `Could not save generated state: ${error}`,
    );
    return;
  }

  reset();

  console.info("[Endertown] Generation completed successfully: 36/36 structures.");
  sendAll("§5[Endertown] §aEndertown generated successfully! §7(36/36 sections placed)");

  system.runTimeout(
    profileCallback("systems/endertownGenerator/runTimeout", () => {
      for (const player of players()) {
        showTeleportPrompt(player, dimension);
      }
    }),
    FORM_DELAY_TICKS,
  );
};

const placeNext = (): void => {
  if (!generating) return;

  const piece = STRUCTURE_GRID[index];

  if (!piece || !activeDimension) {
    fail("§5[Endertown] §cGeneration failed. Check the server log.", "Generation state became invalid.");
    return;
  }

  try {
    world.structureManager.place(piece.id, activeDimension, piece.location, {
      rotation: StructureRotation.Rotate270,
      includeEntities: true,
      waterlogged: false,
      animationMode: StructureAnimationMode.Blocks,
      animationSeconds: ANIMATION_SECONDS,
    });
  } catch (error) {
    reportCaughtError(
      "systems/endertownGenerator",
      "world.structureManager.place(piece.id,activeDimension,piece.location,{ rotation:StructureRotation.Rotate270, includeEntities:true, waterlogg at source line 170",
      error,
    );
    fail(
      "§5[Endertown] §cGeneration failed. Check the server log.",
      `Failed ${piece.id} at (${piece.location.x}, ${piece.location.y}, ${piece.location.z}): ${error}`,
    );
    return;
  }

  index++;

  if (index < STRUCTURE_GRID.length) {
    system.runTimeout(
      profileCallback("systems/endertownGenerator/runTimeout", placeNext),
      LAUNCH_INTERVAL_TICKS,
    );
    return;
  }

  system.runTimeout(profileCallback("systems/endertownGenerator/runTimeout", complete), ANIMATION_TICKS);
};

export function tryGenerateEndertown(dimension: Dimension | null | undefined): void {
  if (generating) return;

  try {
    if ((countRuntimeOperation("dynamicReads"), world.getDynamicProperty(GENERATED_PROP)) === true) return;
  } catch (error) {
    reportCaughtError(
      "systems/endertownGenerator",
      "if(world.getDynamicProperty(GENERATED_PROP)===true)return; at source line 193",
      error,
    );
    fail(
      "§5[Endertown] §cGeneration failed. Check the server log.",
      `Could not read generated state: ${error}`,
    );
    return;
  }

  if (!dimension || dimension.id !== "minecraft:overworld") {
    fail(
      "§5[Endertown] §cGeneration failed: Overworld unavailable.",
      "No valid Overworld dimension was supplied.",
    );
    return;
  }

  const missing = validateStructures();

  if (missing === null) {
    fail("§5[Endertown] §cCould not inspect pack structures.");
    return;
  }

  if (missing.length) {
    sendAll(`§5[Endertown] §cGeneration failed: ${missing.length}/36 structures are missing.`);
    return;
  }

  generating = true;
  index = 0;
  activeDimension = dimension;

  console.info("[Endertown] Starting 30-second animated generation.");
  system.run(profileCallback("systems/endertownGenerator/run", placeNext));
}
