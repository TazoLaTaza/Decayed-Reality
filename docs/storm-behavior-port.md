Implemented against branch ohgod at afea6c221c5986ebe13ceb8c656d59eb2cfb6e0c. Changes remain uncommitted. This milestone covers storm movement, owned heads, absorption and storm administration.

Decayed's existing TickBus, Scheduler, caches, growth scoreboards, native phase events and hunt controller remain the behavior owners. CWSBP's CommandedWitherHead.ts, WitherStormFlying.ts, ClusterAbsorbSystem.ts and WitherStormMod.ts were used as references. Rider order, nearest-owner searches, dimension-wide scans and the external phase numbering were not imported.

Progressive Commanded Wither heads use the existing stages:

| Existing stage | Small dragon heads |
| --- | --- |
| 0 through 1.5 | None |
| 1.6 through 2.7 | Center |
| 2.8 through 2.9 | Center and right |
| 3.0 through 3.9 | Center, left and right |
| Transformation to Destroyer | Commanded heads removed; the resulting main body owns its heads |

Each small head has a persistent owner ID and center/left/right slot. The owner stores the corresponding head IDs. Reconciliation restores known entities by ID, removes duplicate slots, carries heads across dimensions, removes orphaned heads and hides every bone beneath the corresponding modeled head. Independent aim and beam state continue through the existing head controller. Native radius-based head summons, scale events and head kills were removed from Commanded stage events. Existing unowned small heads are retired and replaced by owned slots.

Normal main-body birth keeps its cinematic timeline. At the existing head appearance time it sends a script event with the body as source, creating three owned slots. Forced main-body phases reconcile these slots immediately. Commanded-to-Destroyer transformation removes the specific previous owner, avoiding the old nearest-Commanded despawn behavior. Clusters retain the previous owner through that transition and resolve its successor through a cached source alias.

Commanded movement retains the existing tick interval and motion ownership check. It uses acceleration-limited steering, a 16-block stop distance, a 24-block resume distance, an 8-block target-relative hover height and a default maximum horizontal speed of 0.32 blocks per tick. Vertical-only following no longer stalls. Delayed updates catch up at most four ticks. The existing stage movement gate remains in place. Settings use Config under stormBehavior.commandedMovement: stop_distance, chase_hysteresis, speed and hover_height.

Gameplay contact uses separating-axis intersection between the widening rectangular beam mesh and Entity.getAABB(), including corners and end caps. Player contact is checked independently of nearby mob query limits. Capture starts the existing overlay, capture sound and pull feedback. Survival and Adventure players are eligible; Creative and Spectator players are excluded. Existing escape input, teleport release and outages remain active.

Dragon beam width and height are derived from the existing mesh and native head scale. Beam length animation compensates for small and severed head scaling. Stage 1.5 uses one explicit central Commanded beam with the existing beam material and texture; its half-width widens from 0.15 to 5.5 blocks. This replaces the old three modeled-head beam meshes and particle emitters for that stage. Its terrain-clipped length and gameplay length share decayed:beam_distance, with a maximum of 128 blocks. Separated Commanded heads also cap at 128; other dragon heads retain the 196-block cap.

Acquisition processes one source every two ticks, rotating through four longitudinal query regions with at most 64 returned candidates. Player contact has a separate cap of 128 player/source pairs per acquisition pass. There are at most 512 active locks, with separate 96-lock budgets for clusters and other non-player entities. Commanded body consumption checks at most 64 cached clusters per owner update; main-body consumption checks at most 96. Existing Scheduler pressure handling still applies. Very crowded encounters can delay acquisition.

Cluster groups retain exclusive beam/vortex ownership. A head hands a group to its recorded owner without deleting it; the body consumes the group and credits its represented block count once. Bodies reject clusters owned by another body or an active beam. Absorbed mobs and eligible dropped items contribute growth through the existing feed functions. Command-block tools remain protected.

Commands use the existing shared registry. There is one witherstorm group and one witherstormhead group. The separate stormsystem diagnostic command keeps its distinct name. Registration has an idempotence guard and duplicate group-name detection. Entity selectors and location parameters retain their native values instead of being reduced to strings.

The portable spelling is /decayed:witherstorm because the Bedrock custom command API requires a namespace. Check shorthand /witherstorm resolution in the target client.

Examples:

~~~text
/decayed:witherstorm spawn catalyst
/decayed:witherstorm phases setcatalyst 1.6
/decayed:witherstorm phases setcatalyst 2.8
/decayed:witherstorm phases setcatalyst 3.0
/decayed:witherstorm phases setdestroyer 4.5
/decayed:witherstorm phases setdestroyer 5.5 selected @e[type=minecraft:ender_dragon,tag=test_storm]
/decayed:witherstorm phases get
/decayed:witherstorm phases evolve
/decayed:witherstorm devour start
/decayed:witherstorm devour set 3
/decayed:witherstorm devour end
/decayed:witherstorm head repair
/decayed:witherstorm beam off
/decayed:witherstorm beam auto
/decayed:witherstorm growth add 100
/decayed:witherstorm sethealth 500
/decayed:witherstorm debug on
/decayed:witherstorm help
~~~

Parameters after the action are operation, value, scope, entity selector, player selector and location. Use _ for an unused text position when supplying later parameters. For example, info _ _ all selects all loaded bodies. A selected scope accepts at most 32 valid bodies. Phase values are exact, validated and never rounded. Catalyst 4.0 transforms into the main body. Devour end returns to Destroyer 5.5. Forced phases reset the relevant growth counters, procedural state and native phase groups; catalyst changes also clear queued growth events.

Legacy setcatalystphase, setdestroyerphase, setdevourphase and procedural growth actions route through the new implementation. The old free-standing head spawn behavior is replaced with owned-slot repair; /decayed:witherstormhead spawn is a repair alias. Target set/clear updates the owner-specific follow target and bound-head targets, using the existing hunt override path for main bodies.

Validation:

- npm run build passes, including tsc --noEmit and the repository static audit.
- npm run test:storm-behavior: 18/18 pass.
- npm run test:content: 14/14 pass.
- npm run test:biology: 12/12 pass.
- All nine changed/new JSON files parse successfully.
- Changed TypeScript and JSON contain no imported CWSBP namespaces. The regenerated bundle still includes two pre-existing keys, falling_block:layers and falling_block:custom_component, from Decayed's unchanged falling-block implementation; both were verified in the base commit.
- No duplicate command group names or new competing witherstorm registrar were found.
- Original npm test remains 42/45, matching the pre-edit baseline. The unchanged failures are live underwater beam terrain contact, beam handoff/shrink tuning expectations, and vortex acceleration tuning expectations. Existing tests were not weakened or rewritten.
- Native Bedrock rendering and gameplay have not been executed in this workspace.

Remaining in-game checks:

1. Walk stages 1.5, 1.6, 2.7, 2.8, 2.9 and 3.0 forward and backward. Confirm 0/1/2/3 small heads, the same persistent slots and no visible modeled-head overlap.
2. Put two Commanded Withers close together, cross their paths, teleport one across dimensions, save/reload, kill a head and remove an owner. Confirm recovery and cleanup never attach a head to the other owner.
3. Force phases while growth is queued, repeat the same phase, and transform only one of two nearby owners. Check growth continuity, native group cleanup and the birth sequence.
4. Enter each beam with only the player's feet, shoulder or corner of the collision box. Test near/far ends, upward/downward aim, body stage 1.5, small heads and severed heads. Check emitter placement, mesh winding, native animation timing and gameplay alignment in third person.
5. Confirm pull, overlay, sound, escape input, Creative/Spectator exclusion, death, dimension changes and outages. Also test sickness and phaseometer presentation during capture.
6. Feed single and glued clusters from different heads near competing bodies. Verify one growth credit per group, live handoff, successor ownership after transformation and no cross-owner stealing.
7. Exercise valid/invalid phase, devour, selected-scope, health, growth, target, beam, head and debug commands. Check malformed numbers, non-storm selectors, console/block origins and shorthand command resolution.
8. Stress multiple storms and dense mob/cluster populations under Scheduler pressure. Confirm bounded query work, acceptable capture latency and no watchdog termination.

A saved head ID that is temporarily unavailable is reserved until it can be resolved, preventing duplicate creation during loading. World reload order, forced phase event timing and the new central beam's native rendering still require the checks above. The three pre-existing regression failures remain unresolved in this milestone.

No external asset folder or bundled/minified source was copied. Existing Decayed dragon visuals, overlay, sounds, beam texture and material were reused. Two resource files were added: a central cone geometry derived from Decayed's existing mesh, and its distance animation. The behavior-pack main.js was regenerated only by the build.

Modified and added files, relative to the repository root:

- Decayed_Reality_BP/animations/witherstorm_basic.json
- Decayed_Reality_BP/entities/wither_storm/wither_admin.json
- Decayed_Reality_BP/entities/wither_storm/wither_storm_maincode.json
- Decayed_Reality_BP/scripts/main.js
- Decayed_Reality_RP/animations/wither_admin/commanded_tractor_cone.animation.json
- Decayed_Reality_RP/animations/wither_storm_head/wither_storm_head.animation.json
- Decayed_Reality_RP/entity/wither_storm/wither_admin.json
- Decayed_Reality_RP/models/entity/wither_storm_models/commanded_phases/commanded_tractor_cone.geo.json
- Decayed_Reality_RP/render_controllers/wither_storm/wither_admin.json
- docs/storm-behavior-port.md
- package.json
- scripts/storm-behavior-regression-tests.ts
- src/clusters/clusterPull.ts
- src/commands/registry.ts
- src/commands/stormArguments.ts
- src/commands/stormCommands.ts
- src/storm_head/absorption.ts
- src/storm_head/beamClusters.ts
- src/storm_head/beamController.ts
- src/storm_head/beamShape.ts
- src/storm_head/commandedHeads.ts
- src/storm_head/config.ts
- src/storm_head/headController.ts
- src/storm_head/runtime.ts
- src/storm_head/source.ts
- src/storm_head/state.ts
- src/systems/stormHunt.ts
- src/ticking/CommandedWitherTick.ts
- src/ticking/WitherStormTick_evolution.ts
- src/ticking/commandedMovement.ts
