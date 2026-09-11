# Catalyst on the persistent dragon host

Branch: `ohgod`. Baseline: `d278b4534426767bfcd68a17466c34a74384e3d3`.

The source migration is implemented and the runtime bundle is generated. The targeted checks pass. The full project validation is still failing, and Minecraft engine validation has not been performed.

## 1. Architecture and migration map

The main storm now starts as `minecraft:ender_dragon` with the `decayed:catalyst_spawn` event. Its normal lifecycle keeps that same entity and ID.

| Area | Previous owner | Migrated owner |
| --- | --- | --- |
| Structure/admin Catalyst spawn | Separate Commanded entity | Dragon with Catalyst initialization |
| Catalyst BP behavior | `wither_admin.json` | Namespaced Catalyst groups in `wither_storm_maincode.json` |
| Growth, movement, absorption | `CommandedWitherTick.ts` | Same module, state-based role checks |
| Head slots and beams | Commanded entity ID | Persistent dragon ID, existing owned-head system |
| Phase 4 transition | Replacement main dragon | Component/property transition on the same dragon |
| Play Dead/revival | Existing dragon and segment layout | Same main ID with persisted, owned segment layout |
| Catalyst visuals | Commanded client entity | Gated aliases on the dragon client entity |
| Saved old entities | Active old implementation | Inert compatibility shell and one-time importer |

## 2. Role identification

`src/core/stormIdentity.ts` centralizes detection. A storm body must be a valid dragon with `main_wither_storm` or `wither_storm_body`, excluding skin 10 and the head family. Side variants 14/15 and `s_l`/`s_r` tags distinguish segments from the main host.

Catalyst requires the main host, skin 4, and `decayed:catalyst=true`. Active later bodies use skins 1/3. Vanilla skin-0 dragons retain their existing BP behavior and five vanilla client animation entries. Heads keep their own skin-10 presentation and ownership.

Molang family conditions use `query.has_any_family`. BP event filters still use the separate, valid `is_family` filter. No `q.is_family(...)` or `query.is_family(...)` calls remain in the migrated runtime assets.

## 3. Properties, behavior and assets

The dragon declares the Catalyst death/dash/separate-head properties alongside its existing properties. Catalyst initialization sets both lifecycle enums to `catalyst`, preserves mark-variant growth, 115 health, startup/aggressive behavior, targeting, shooting, heartbeat and stage events. `decayed:agressive_wither_mode` keeps its existing spelling and callers.

Catalyst component groups are namespaced to avoid later-storm group collisions. Their timer references still target the original event names. Catalyst events and later phase transitions have state guards.

The dragon client entity reuses Commanded geometry, textures and materials. New `catalyst_host.json` animation, animation-controller and render-controller files isolate aliases that would collide with existing dragon aliases. Sound/particle references are adapted; hurt/death/shoot sounds have Catalyst-specific aliases. No placeholder art or new dependencies were added.

## 4. Runtime references and performance

Semantic checks were migrated across cluster caches/progression/pulling, beam source/location/filtering, head ownership, AI/combat/flight, commands/helpers, amulet, phase display, teleport items, skybox and spawn structures.

Catalyst candidates come from the existing dragon cache. Scheduler lanes, cluster/beam budgets and watchdog protections remain in place. Head repair processes a rotating maximum of four bodies per invocation. Legacy import runs on spawn/load through the scheduler.

## 5. Catalyst to Phase 4

`transformCommandedWither` triggers `decayed:catalyst_to_destroyer` on the same entity, removes Catalyst groups, resets Catalyst transient state and motion, clears owned Commanded heads, and reconciles three normal heads. Position, rotation, scores and custom dynamic properties stay on the host.

`decayed:storm_birth_time` records the transition time so later age-based Play Dead conditions do not accidentally count time spent in Catalyst. Stale Catalyst cache entries cannot continue its mechanics after transition.

## 6. Formidibomb and Play Dead

The existing head controller still attracts Formidibombs. Later phase families preserve explosion selection. Catalyst cannot enter Play Dead through the later-state event.

Play Dead clears the selected body's heads through a script event. Segment creation is owned and idempotent: left/right IDs, positions and rotations are persisted on the main host. Global nearby-head deletion and repeated unowned head summons in the touched lifecycle/respawn paths were replaced with ownership-based operations.

## 7. Revival, Devour and cleanup

Revival uses saved segment locations, waits for unloaded chunks, persists pending work and retries through the scheduler. The main host becomes Devour in place; left/right segments retain their recorded locations and receive their appropriate head variants.

Head restoration validates owner and slot, removes duplicates, and distinguishes an unloaded owner from a confirmed removed owner. Explicit admin removal records a persisted removal marker so a head loaded later is retired. Reconciliation does not turn a deliberately disabled beam back on.

The old body-replacement camera repair now refreshes the existing host. Its ability to repair an engine-side visual glitch needs live verification.

## 8. Intentionally retained legacy identifiers

- `src/ticking/legacyCatalyst.ts`: the only source module that checks the old entity type. It copies properties, tags, health, rotation, name, scores and head pointers before removing the saved old entity. Failure during data transfer removes the new candidate and retains the original.
- `Decayed_Reality_BP/entities/wither_storm/wither_admin.json`: non-summonable, non-spawnable inert shell retaining saved state components. It has no active AI/events/scripts competing with the dragon implementation.
- `Decayed_Reality_RP/entity/wither_storm/wither_admin.json` and its `sounds.json` entry: presentation for old saved instances until import.
- Existing language/spawn-egg keys: compatibility text.
- Commanded detector particle identifiers and shared Commanded asset names: asset identifiers, not runtime entity checks.

A saved entity with the old type requires one replacement because Script API exposes `typeId` as readonly. Loaded head owners are redirected immediately; unloaded heads use a persisted old-to-new ID mapping when they load. `decayed:previous_commanded` preserves existing cluster-owner lookup compatibility. Newly spawned storms never need this conversion.

Arbitrary third-party references to an old entity ID are not rewritten. Legacy import restores stage and active state; it does not preserve elapsed startup-timer or animation progress. Migration/removal mappings remain in world dynamic properties to support entities that may load much later.

## 9. Files changed

Runtime:
```text
src/core/stormIdentity.ts
src/ticking/legacyCatalyst.ts
src/ticking/CommandedWitherTick.ts
src/ticking/WitherStormTick_evolution.ts
src/storm_head/commandedHeads.ts
src/storm_head/absorption.ts
src/storm_head/beamController.ts
src/storm_head/source.ts
src/clusters/cache.ts
src/clusters/clusterDarkness.ts
src/clusters/clusterPull.ts
src/clusters/clusterUtils.ts
src/clusters/floatingChunks.ts
src/clusters/phaseProgress.ts
src/beam_functions/beam_filters.ts
src/beam_functions/beam_loc.ts
src/systems/StormDynamicFlight.ts
src/systems/WitherCombat.ts
src/systems/commandHelpers.ts
src/systems/reviveLayout.ts
src/systems/skybox.ts
src/systems/stormAI.ts
src/systems/stormHuntEligibility.ts
src/systems/stormMotionOwnership.ts
src/commands/stormCommands.ts
src/content/stormState.ts
src/customComponents/Items.ts
src/SpawningStructures.ts
src/amulet.ts
src/respawn.ts
```

Assets, tooling and report:
```text
Decayed_Reality_BP/entities/wither_storm/wither_storm_maincode.json
Decayed_Reality_BP/entities/wither_storm/wither_admin.json
Decayed_Reality_BP/animations/witherstorm_basic.json
Decayed_Reality_BP/animation_controllers/wither_storm.json
Decayed_Reality_BP/scripts/main.js
Decayed_Reality_RP/entity/wither_storm/wither_storm.json
Decayed_Reality_RP/animations/catalyst_host.json
Decayed_Reality_RP/animation_controllers/catalyst_host.json
Decayed_Reality_RP/render_controllers/catalyst_host.json
scripts/catalyst-migration-tests.ts
package.json
docs/catalyst-host-migration.md
```

Concurrent changes in `src/clusters/clusterConfig.ts` were preserved and are not part of this migration's authored edits. No commit, push or PR was created.

## 10. Validation and remaining work

| Check | Result |
| --- | --- |
| `npm run test:catalyst` | 12/12 pass |
| `npm run typecheck` | Pass |
| `npm run audit` | Pass, 153 TypeScript files; 12 existing unchecked files |
| Direct esbuild of `src/main.ts` with the project's build flags | Pass; runtime bundle generated |
| `git diff --check` | Pass |
| `npm run test:biology` | 12/12 pass |
| `npm run build` / `test:log` | Blocked: 5/6 log tests pass; the remaining test requires an active sensor on the old entity file |
| `npm test` | 35/48 pass; baseline 36/48. The additional failure constructs a headless old-type Catalyst |
| `npm run test:storm-behavior` | 7/18 pass; baseline 16/18. Additional failures use old-type owners, old replacement semantics or fixed global listener counts |
| `npm run test:content` | Stops after 8 passes on its old-type phase-display fixture; baseline 14/14 |
| `npm run test:stabilization` | Blocked in both baseline/current: Scheduler mock lacks `CLUSTER_WATCHDOG_LIMITS_ENABLED` |
| `npm run validate:biology` | Blocked: missing `docs/biological-assets.json`, also absent from HEAD |
| `npm run validate:content` | Fails on pre-existing `misc:beam`/`misc:crystal` exclusions in three touched files |

Existing tests were not deleted, rewritten or weakened. The new suite loads real migrated modules against mocked Bedrock APIs and interprets actual BP events. It covers role isolation, stage slots, radial cluster pulling, identity-preserving Phase 4, Formidibomb attraction, Play Dead/Devour layout, fresh-module reloads in all four states, legacy transfer/rollback, unloaded-head retirement, phase display and asset alias/property checks.

The direct esbuild success does not make the failing `npm run build` successful. Reconcile the legacy test fixtures with the approved architecture before treating the branch as fully validated.

### Required Minecraft checks

The mock harness cannot prove native dragon behavior, event/property scheduling, Molang execution, rendering, sounds, native health/AI or real chunk persistence. Use a disposable world copy for:

1. Structure summon and stage 0 through 3.9, including aggressive mode, skulls, beams, cluster creation/pulling and every visual stage.
2. Phase 4 transition while recording the main ID, coordinates, rotation and growth scores.
3. Formidibomb attraction/explosion, Play Dead timing, music and segment positions.
4. Revival, Devour growth, procedural growth, all nine owned heads and multi-storm isolation.
5. Save/reload and separated chunk loads during Catalyst, Destroyer, Play Dead and Devour.
6. Vanilla Ender Dragon behavior/rendering; head variants never showing body assets.
7. Old-save conversion, including unloaded heads/clusters, and camera/admin repair.
8. The Bedrock content log for property, Molang, controller, native AI and asset errors.

Documentation: [Molang family query](https://learn.microsoft.com/en-us/minecraft/creator/reference/content/molangreference/examples/molangconcepts/queryfunctions/query_has_any_family?view=minecraft-bedrock-stable), [Entity identity API](https://learn.microsoft.com/en-us/minecraft/creator/scriptapi/minecraft/server/entity?view=minecraft-bedrock-stable).
