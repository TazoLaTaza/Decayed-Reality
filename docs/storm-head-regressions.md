# Storm head and beam regression checks

Branch: `refactor/procedural-ticking-ts`. Script API: `@minecraft/server` 2.8.0.

Run `npm test` and `npm run build` from the repository root. The 17 Node regressions execute the TypeScript controllers against a small simulated Bedrock host. They check the task cap removal, lane budgets/delays, rotation continuity, beam alignment and ownership, absorption completion, source loss, player escape, construction selection, scan limits and exact block capture. They do not measure Bedrock rendering or watchdog time. The build runs TypeScript and the project's static audit; 13 existing legacy files still have `@ts-nocheck`.

## In-game checks

Use a test world with cheats, the rebuilt behavior pack and its matching resource pack. Spawn an active Wither Storm using the normal add-on flow. Repeat with main and severed heads. `/decayed:stormsystem` controls affect the nearest head/source, so approach the head being tested.

| Check | Minimal reproduction | Expected result |
|---|---|---|
| Scheduler and spawn pressure | Enable the Content Log, spawn one Storm, then run `/decayed:stormsystem status`. Compare the same world/device before and after the change. | Heads, pursuit and absorption progress; tasks retain their delays. Record the spawn peak and sustained warning times. A 10–15 ms result requires an actual device measurement. |
| Calmer motion | Run `/decayed:stormsystem headmode idle`, watch for 20 seconds, then restore `headmode auto`. Move a normal mob between the left and right sides of the head. | Idle motion remains alive; turns accelerate/decelerate gradually, with no seat swaps or large yaw/pitch jumps. Normal turns are capped at 1.5° yaw and 1° pitch per controller update. |
| Build preference | In Creative, put a glass/plank wall and a dirt/stone patch 30–60 blocks in front of the Storm, in loaded chunks. Include stairs, slabs, stone bricks, doors and iron blocks. Use `/decayed:stormsystem reset` to clear explicit target overrides. | After staggered discovery, heads hold visible construction blocks in preference to ordinary mobs/terrain. Raw stone and dirt cannot be distinguished from player-placed versions and receive no construction priority. Terrain absorption still works when no build is found. |
| Destroyed/hidden target | Let a head focus on the wall, then remove its target block or obstruct it with natural terrain. | The next cached-target validation drops the old target. A roof found by a vertical sample needs a direct line-of-sight check before being selected. Scans use at most three rays for one head every four scheduled ticks; discovery is not immediate. |
| Exact thin-wall capture | Aim a head at a one-block-thick glass wall. While its beam is on the wall, run `/decayed:stormsystem clusters`. | At least the actual impact block is sampled first. A construction hit does not substitute dirt above/below it. Nearby cells outside the current beam are skipped. |
| Beam lock during rotation | Run `/decayed:stormsystem beam on`. Wait for beam-generated clusters to finish their existing ~80-tick activation, then lead the head toward another target while observing absorption. | Cluster leaders stay on the moving beam centerline and travel toward the origin; glued members remain attached. They do not drift into the body vortex, become head aim targets, or stall at the absorption boundary. |
| Release and failure recovery | With captured clusters visible, run `/decayed:stormsystem beam off`; repeat by removing the source or moving it to another dimension. Restore `beam auto` afterwards. | Locks are removed, ownership is released and surviving clusters can resume their existing vortex/fall behavior. Failed movement logs the entity and source IDs. |
| Player escape | In Survival, enter the beam and hold movement/jump; separately teleport away while captured. | Existing player escape controls and teleport detection still release the player. Cluster movement changes do not teleport players. |

Existing opt-in scheduler probes: `/tag @s add decayed:runtime_tester`, then `/scriptevent decayed:test scheduler`. Intentional diagnostic errors are part of those probes. The >2048 registration test is in `npm test`, so it does not allocate thousands of tasks in the live world.

## Particle research

The installed 2.8.0 declarations and [Microsoft's Dimension reference](https://learn.microsoft.com/en-us/minecraft/creator/scriptapi/minecraft/server/dimension?view=minecraft-bedrock-stable#spawnparticle) expose `spawnParticle(...): void`. Script has no particle instance handle, enumeration API, or setter for the velocity/direction of an already emitted particle. [MolangVariableMap](https://learn.microsoft.com/en-us/minecraft/creator/scriptapi/minecraft/server/molangvariablemap?view=minecraft-bedrock-stable) supplies variables when creating an emitter; it is not a live particle controller.

Custom particle definitions can evolve their motion through [particle_motion_dynamic](https://learn.microsoft.com/en-us/minecraft/creator/reference/content/particlesreference/particlecomponents/minecraftparticle_motion_dynamic?view=minecraft-bedrock-stable) and Molang. [Bedrock Wiki's particle overview](https://wiki.bedrock.dev/particles/particles) describes the distinction between emitters and individual particle instances. This does not provide script access to arbitrary particles already in the world. The proposed wind system that edits existing particles is discarded; no wind code was added.

Reference inspected: attached `CWSMBP_LASTEST_EXAMPLE.zip`, `BP/src/entities/BlockCluster.ts`, `WitherStormHead.ts`, `Utils.ts` and `beam.ts`. The beam-local distance constraint was adapted to this project's scheduler and cluster lifecycle. CWS's broad natural-block substring checks were not copied: those also misclassify some constructed blocks.
