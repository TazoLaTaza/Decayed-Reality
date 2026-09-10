# Proximity grabbing, construction budget, revive layout and corruption command

Implemented on `ohgod`. No commit or push was made.

## Reused behavior

- `src/clusters/floatingChunks.ts` already admits cached Commanded Withers alongside Destroyer bodies. It checks health/state and a cached nearby-surface ray, staggers waves, selects terrain and processes bounded cluster jobs. Pull ownership remains with the source body.
- Commanded sampling now includes terrain immediately beneath the body, instead of excluding the inner radius. Eligible sources schedule their first staggered wave immediately. Existing stage radii, surface checks, wave caps and destruction masks remain in use.
- Automatic body waves select natural terrain independently of construction targets. Beam jobs no longer reject natural contacts simply because a construction target is active.
- `src/storm_head/beamClusters.ts` retains the configured ordinary construction operation count and gives a natural job a processing opportunity. An additional shared construction slice permits up to 10 ms or 32 operations per scheduled invocation, whichever is reached first. It only processes jobs whose current contact is construction, rotates unfinished jobs, and disables the extra slice at scheduler pressure 2 or higher.
- The extra slice is cooperative. A single Bedrock API operation cannot be interrupted, so 10 ms is a stop-before-next-operation deadline, not a guaranteed native execution ceiling. The scheduler and natural terrain destruction caps were not increased.

## Revive lifecycle

At wakeup time 37.0, `decayed:revive_capture` records the center and corresponding left/right Play Dead entity IDs, positions and rotations. A one-time 256-block query matches legacy unowned sides to the closest Play Dead center and claims them with an owner property. No repeated owner scans are used.

At 60.72, `decayed:revive_complete` transforms surviving sides in place through the existing severed phase events. Missing sides are restored at their saved poses, never at the body origin. Unloaded saved locations defer completion and retry through the scheduler, processing at most two pending owners per second. Repeated completion does not create duplicates. The main body uses the existing Devour phase event without generic side-spawning commands. Existing rise sound is retained.

The repair path in `src/respawn.ts` no longer deletes all severed entities on player repairs. Body replacement retains rotation, layout and side ownership. Existing normal/head animation and phase systems remain responsible for subsequent motion.

Legacy layouts without a discoverable side cannot recover that side's unknown historical position. The code leaves that slot absent instead of inventing an origin fallback.

## Admin command

```text
/decayed:corruption [sickness|terrain|both|cure] [players] [location] [radius] [exposure]
/decayed:corruption sickness @s
/decayed:corruption both @s ~ ~ ~ 3 400
/decayed:corruption terrain @s ~ ~-1 ~ 3
/decayed:corruption cure @s
```

Admin permission is required. Default action is `both`; omitted targets use the executing player. An explicitly empty selector does not fall back to the executor. Terrain uses the first selected player's position and dimension unless an explicit location is provided in the command origin's dimension.

- Sickness calls the real `exposeSickness` function. Exposure is 1–400, default 400. Survival/Adventure restrictions, existing infection and cure immunity remain authoritative.
- Cure calls the real `cureSickness` function, including its existing immunity period.
- Terrain uses the same `corruptionMap` and conversion function as automatic tainted corruption. Radius is an integer 0–8, default 3, with at most eight queued requests.
- Automatic and requested corruption share the existing eight probes per 20 ticks. Pending admin work receives up to four probes first so active storms cannot starve it. Work resumes across ticks. Large radii intentionally take time.
- Protected/unmapped blocks and unloaded positions are skipped. `mobGriefing=false` rejects terrain requests. No separate infection progression, arbitrary duration or intensity multiplier was introduced.

## Files changed by this milestone

- `src/clusters/floatingChunks.ts`
- `src/clusters/constructionBudget.ts` (new)
- `src/storm_head/beamClusters.ts`
- `src/systems/reviveLayout.ts` (new)
- `src/respawn.ts`
- `src/biology/sickness.ts`
- `src/content/tainted.ts`
- `src/commands/corruptionCommands.ts` (new)
- `src/commands/registry.ts`
- `src/main.ts`
- `Decayed_Reality_BP/animations/witherstorm_basic.json`
- `Decayed_Reality_BP/entities/wither_storm/wither_storm_maincode.json`
- `Decayed_Reality_BP/scripts/main.js` (build output)
- `scripts/proximity-revive-tests.ts` (new)
- This report

No assets were copied. Concurrent edits to flat geometry, storm-head configuration, storm-related scripts and construction classification were left untouched; the generated bundle reflects the current workspace at build time.

## Validation

- Build completed: log regressions 6/6, TypeScript typecheck, static audit and esbuild succeeded. The audit reports 12 legacy files remain unchecked.
- New proximity/revive/command suite: 9/9 passed using mocked Bedrock host APIs and actual feature code.
- Biological regression suite: 12/12 passed.
- Content regression suite: 14/14 passed.
- Storm stabilization suite: 12/12 passed.
- Flat-cluster suite: 9/10 passed. Its direct geometry lookup fails against the existing array-based flat render controller, also present in HEAD.
- Latest general storm suite: 35/45 passed. Three additional classification assertions fail after a concurrent workspace edit classified logs/wood as construction. Before that edit, the suite was 38/45. Those original seven failures reproduce with HEAD versions of the touched cluster/beam sources and storm-head config loaded instead: procedural property fixture, two old impact-mask expectations, Commanded handoff fixture, underwater beam contact, shrink rate and vortex acceleration.
- Both changed behavior-pack JSON files parse successfully; the changed TypeScript files contain no stale CWSBP namespace identifiers. Git diff whitespace checks passed.
- No tests were weakened or removed.

## In-game checks remaining

1. Move an eligible Commanded Wither close to exposed natural terrain without leaves or an active beam. Check autonomous clusters and body ownership.
2. Place a structure beside natural terrain. Check simultaneous construction consumption and nearby natural clusters.
3. Run several storms near large structures, inspect scheduler pressure and verify work resumes after load falls.
4. Revive a Play Dead storm with visibly distinct left/right positions and rotations. Check no stacking, origin spawn or flash teleport. Repeat with two storms nearby and a temporarily unloaded side.
5. Rejoin or invoke the existing body repair after revival. Check preserved side positions and head behavior.
6. Test all four corruption actions, explicit locations, remote player targets, invalid inputs, creative players, cure immunity and `mobGriefing=false`.
