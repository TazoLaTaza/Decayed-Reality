Stabilization pass on ohgod, based on ab2e36ebf081436a55dfd787d86a1505c5df5782. GitHub and tunnel reported the same commit. Changes remain uncommitted. No new CWSBP features or assets were imported.

The previous implementation wrote decayed:has_beam to the Commanded Wither before reconciling its heads. An unavailable property aborted the entire reconciliation pass. Two separate beam filters also accepted the Commanded actor. Both filters now reject it, reconciliation never writes its beam state, and its BP properties and active RP beam references have been removed. The Commanded BP format was updated from 1.12.0 to 1.21.10 for its existing property-based state and events.

Head slots still follow existing marks: none through 1.5, center at 1.6, center/right at 2.8, and all three at 3.0. Persistent owner and slot IDs remain authoritative. Normal reconciliation processes up to four owners every ten ticks; forced phase changes still reconcile immediately. Property synchronization writes only declared values that actually changed. The commanded-head spawn event now sets head_scale to 0.4 rather than overwriting it with 1, and native head spawn events initialize their own beam availability. Death tracking includes main-body heads, allowing repair of known dead saved slots. Head target queries rotate fairly, with at most two queries every four ticks; physical transforms retain their existing tick schedule.

Property ownership remains explicit:
- Commanded Wither: death, dash animation and separate_center/left/right visibility. No has_beam or beam_distance.
- Separated dragon head: has_beam, beam_distance, head_scale and commanded_head role.
- Main dragon body: storm_phases, storm_cycles, procedural growth and tentacle_attack.
- Cluster: pullability, group membership and beam/vortex ownership.
- Attack tentacle: its existing default attack and small event. It does not receive body tentacle_attack events.
- Player: bounce protection uses a decayed:bounce_no_fall_damage tag and a conditional fall damage sensor, rather than nonexistent player events.

Decayed deliberately overrides minecraft:ender_dragon for both bodies and heads. Entity properties are declared per entity type, so their declarations share that BP file; component groups do not provide separate property schemas. Plain dragons are excluded from head/beam work. Procedural activation rejects head actors and absent property schemas. Procedural setters check declarations. RP pre-animation expressions, relevant animation controllers and render controllers use query.has_property before custom property queries. Safe fallbacks disable unavailable effects instead of querying nonexistent properties.

The supplied warning descriptions do not prove why a particular live dragon lacked the whole property component. The repository contains the declarations, and no competing dragon definition was found in the scoped BP search. These repairs fix wrong actor accesses and unguarded rendering; they do not establish that the correct BP/RP versions are loaded in the user's world. A fresh world load with the matching packs and a new content-log capture is still required if actor-definition warnings persist.

Commanded pursuit now defaults to 0.16 blocks/tick horizontally, 0.10 vertically, acceleration 0.015 and yaw speed 1.2 degrees/tick, with eased velocity/rotation. Existing chase hysteresis, hover configuration and delayed-tick cap remain. Dashes use one shared runtime map; pursuit yields while a dash is active. Default forward duration is 50–70 ticks and side duration 40–60 ticks. Cooldown is at least 120 ticks after the dash ends, including debug requests. The old cooldown-shortening pass was removed. Dash movement uses a fixed initial direction and a smooth acceleration/deceleration envelope, with a 0.45 blocks/tick hard peak cap and a two-tick catch-up limit.

Cluster fixes:
- Each Commanded and main body has its own consumption cursor. Multiple storms can no longer repeatedly inspect disjoint fixed subsets and miss their own groups.
- Unlocked beam ownership resolves through the existing head binding to the owning body.
- Beam-created/captured clusters persist the body ID for reload recovery. That fallback applies only to beam ownership.
- Handoff has an 80-tick recapture cooldown.
- Existing grouped consumption and one-time growth credit are retained.
- Phase progress derives from existing Commanded marks and dragon skins/variants. Pull strength rises continuously through catalyst, destroyer and devour. Body wave intervals decrease from about 44 ticks at initial Destroyer to 20 ticks at final Devour, plus existing variance. Beam generation cooldown scales from 1.5 to 0.5 times its configured range, with a 20-tick floor. Extraction budgets and queue limits are unchanged.
- Pullable-leader discovery now caps scanned candidates at four times the processing budget.

Warning and hotspot repairs:
- The decay aura applies its existing health effect to a bounded eligible mob query. Unsupported decay/decay_out event calls were removed.
- Standalone large attack tentacles use their default spawn behavior. Small attacks use the declared small event.
- Body tentacle events are dispatched once, without a duplicate command fallback. Tentacle work selects one dragon and one Commanded owner per pass; optional mob queries return at most 24 candidates.
- Portal eligibility and dimension are checked before searching. One eligible player advances through at most 96 search positions per tick. Search state restarts after significant movement, cools down after completion/failure and is removed on player leave. The search no longer performs the whole 35,937-position cube synchronously.
- Bounciness processes at most two players per tick with 32-block downward rays. Tags change only when protection changes; spawn clears stale protection. Normal landings and dense multiplayer timing require native testing.

Validation:
- Build, tsc --noEmit and static audit pass. Audit covers 146 TypeScript files, with 12 existing legacy files still unchecked.
- npm run test:stabilization: 11/11 pass. Tests use actual BP property declarations for Commanded/head actors and reject undeclared writes.
- Content tests: 14/14 pass. Biological tests: 12/12 pass.
- Changed repair JSON: 11 files parse. git diff --check passes.
- No new foreign namespaces were found in changed TypeScript/JSON. Existing nakerdev block/tag contract keys are retained; their missing player event calls are gone.
- Both Commanded beam filters reject the actor before reading beam properties. Its BP/RP definitions contain neither has_beam nor beam_distance.
- No additional command system was registered. Existing head lifecycle subscription guards remain; the previous idempotence regression still passes.

The older suites are not fully green and were not rewritten:
- test:storm-behavior: 17/18. The remaining test requires a visible Commanded beam, contrary to this repair's requirements.
- npm test: 40/45. Three previously reported failures remain: underwater beam terrain contact, handoff/shrink tuning, and vortex acceleration tuning. One test requires a Commanded beam. One procedural fixture omits proc_active and assumes setProperty may create it. A new schema-backed test verifies that procedural activation/deactivation still works on a valid body.
- Node prints the existing MODULE_TYPELESS_PACKAGE_JSON warning for TypeScript test scripts.

Native validation checklist:
1. Fully reload matching BP/RP files. Spawn a new Commanded Wither and force 1.5, 1.6, 2.8, 3.0 and backward phases. Verify the correct head count, stable slots, 0.4 scale and modeled-head hiding.
2. Confirm the Commanded actor never emits a beam. Test each head's independent targeting, cone-edge capture, overlay, sound, outages and escape.
3. Test two nearby owners, owner/head death, dimension travel, save/reload and repeated phase repair. Verify no duplicates, stolen slots or stranded clusters.
4. Feed single and glued clusters to multiple owners. Verify live head-to-body handoff, growth credit once per group, reload recovery and faster late-phase pull/spawn cadence.
5. Check pursuit and long forward/side dashes, repeated debug requests, cooldown after completion, death and configuration disablement.
6. Test ordinary damaging falls, protected bouncy blocks, sneaking, walking off a bouncy surface, respawn and multiplayer load.
7. Trigger both small and large tentacle attacks and the decay aura near clusters/skybox helpers. Check the reported event warnings are absent.
8. Trigger the Nether portal event and profile portal_break, bounciness, tentacleattacks and storm-head tasks with multiple storms. The script budgets are verified; live millisecond costs and watchdog behavior are not.

An unrelated concurrent edit to Decayed_Reality_RP/models/entity/clusters/clusters.json was preserved and is excluded from this repair manifest. No textures, geometry, sounds or other asset folders were copied. The BP main.js was regenerated by the normal build.

Reference semantics checked against Microsoft's [entity property documentation](https://learn.microsoft.com/en-us/minecraft/creator/documents/introductiontoentityproperties?view=minecraft-bedrock-stable) and [damage sensor documentation](https://learn.microsoft.com/en-us/minecraft/creator/reference/content/entityreference/examples/entitycomponents/minecraftcomponent_damage_sensor?view=minecraft-bedrock-stable).

Repair file manifest:

- Decayed_Reality_BP/entities/important/player.json
- Decayed_Reality_BP/entities/wither_storm/wither_admin.json
- Decayed_Reality_BP/entities/wither_storm/wither_storm_maincode.json
- Decayed_Reality_BP/scripts/main.js
- Decayed_Reality_RP/animation_controllers/wither_admin_stages/wither_storm_phases.json
- Decayed_Reality_RP/animation_controllers/wither_storm.json
- Decayed_Reality_RP/animations/wither_storm_head/wither_storm_head.animation.json
- Decayed_Reality_RP/entity/wither_storm/wither_admin.json
- Decayed_Reality_RP/entity/wither_storm/wither_storm.json
- Decayed_Reality_RP/render_controllers/wither_storm/vortex.json
- Decayed_Reality_RP/render_controllers/wither_storm/wither_admin.json
- package.json
- src/beam_functions/beam_filters.ts
- src/clusters/clusterPull.ts
- src/clusters/floatingChunks.ts
- src/customComponents/bounciness.ts
- src/procedural/ProceduralManager.ts
- src/storm_head/availability.ts
- src/storm_head/beamClusters.ts
- src/storm_head/beamController.ts
- src/storm_head/commandedHeads.ts
- src/storm_head/headController.ts
- src/storm_head/runtime.ts
- src/storm_head/source.ts
- src/systems/WitherCombat.ts
- src/systems/portal_break.ts
- src/systems/stormMotionOwnership.ts
- src/systems/tentacleattacks.ts
- src/ticking/CommandedWitherTick.ts
- src/ticking/WitherStormTick_evolution.ts
- src/ticking/commandedMovement.ts
- src/world_mechanics/storm_related_scripts.ts
- scripts/storm-stabilization-tests.ts
- src/clusters/phaseProgress.ts
- src/core/entityProperties.ts
- src/ticking/commandedDash.ts
- docs/storm-stabilization.md
