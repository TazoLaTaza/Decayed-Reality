# Independent Storm tentacle animation

Active Destroyer and Devour now have 28 logical tentacle owners. The old system combined shared idle clips, a separate A1-A5 controller, and global B1/B2 body states behind `decayed:tentacle_attack`.

Each owner now contains its own phase motion controller and the applicable layout, damage, and procedural layers. These layers preserve intentional additive phase/damage transforms within that owner. Active body controllers contain only the remaining body, head, particle, and sound channels. Play Dead and severed forms keep their existing controllers and full shared phase/damage animations.

## Ownership and files

| Channels | Count | Roots |
| --- | ---: | --- |
| `destroyer_a1` through `destroyer_a5` | 5 | `Tentacle6`, `Tentacle1`, `Tentacle3`, `Tentacle4`, `Tentacle5` |
| `large_right`, `large_left` | 2 | Destroyer `StageC_tentaclesRight/Left`; Devour `Devour_Big_tentaclesRight/Left` |
| `lower_1` through `lower_6` | 6 | `Tentacle_1` through `Tentacle_6` |
| `procedural_left_1` through `procedural_left_8`, `procedural_right_2` through `procedural_right_8` | 15 | `Tendril_left_proc`, numbered left/right procedural roots |

There is no procedural right-1 root in the current geometry. `tail` and `little_tail` remain body-owned.

- `Decayed_Reality_RP/animation_controllers/wither_storm/tentacles/`: one file per owner and one body phase/damage file.
- `Decayed_Reality_RP/animations/wither_storm/tentacles/`: extracted clips grouped under `destroyer`, `devour`, `shared`, and `procedural`, plus body and birth timing files.
- `scripts/fixtures/tentacle-animation-ownership.json`: complete source/destination bone mapping, geometry membership, animation aliases, and original data hashes.
- `src/systems/tentacleControl.ts`: synchronized control, per-channel timers, reload cleanup, and previews.

The 364 extracted clips retain original keyframes, interpolation, Molang, lengths, loops, and timing fields. Owner motion controllers retain phase, health, camera-distance, and birth transition rules and blend durations. Procedural descendant names and two colliding `offset2` names were made unique. Geometry cubes, pivots, transforms, and hierarchy are unchanged.

The obsolete shared A1-A5 attack definitions and `animation.wither_storm_phase5.5.idle` are removed: all their bone channels belong to owner clips, and they had no remaining body/event/timing role. The shared Phase 5.5 body state retains its transitions and blend with no animation list. A state that plays no animation omits `animations`; an animation must never contain `bones: {}`. The existing birth clock remains a meaningful timing-only clip with no `bones` property.

The fixture marks these six body definitions `bodyRemoved`. Reconstruction derives their metadata from the surviving owner clips and checks the original body and source hashes without changing those hashes. All 45 source hashes were also compared against pre-migration commit `89bf1a04` during the resource repair. No missing body channels required restoration.

## Control interface

Five client-synchronized integer properties, `decayed:tentacles_0` through `decayed:tentacles_4`, store six base-8 slots each. The last bank uses four slots. The entity now defines 29 properties. Slot order is exported as `TENTACLE_CHANNELS` and recorded in the ownership fixture.

| Slot value | Meaning |
| ---: | --- |
| 0 | Automatic phase/health-driven motion |
| 1 | Existing independent attack |
| 2 | Existing agitated motion, forced for this owner |
| 3, 4 | Legacy B1/B2 choreography |

Values 5-7 have no implemented states. Do not write banks directly from new gameplay code. Bedrock defers property visibility, so the API retains same-tick pending writes by entity ID to preserve other slots, including calls using separate wrappers for the same entity.

```ts
import { setTentacleActions } from "../systems/tentacleControl.js";

setTentacleActions(storm,{large_right:"attack",large_left:"agitated"},80);
setTentacleActions(storm,{large_right:"auto"});
```

Only named channels change. Each action has its own cancelable reset timer, with a duration of 1-4000 ticks. `auto` cancels that channel's timer. Entity reload clears all actions because script timers do not survive unload/reload. `resetTentacleActions(storm)` clears all banks, timers, legacy action, and preview state.

Attack data currently exists for the five A channels and the two large arms. Agitated requests are accepted only for owners with existing agitated channels. Unsupported requests throw before mutation. The caller must choose an owner present in the current phase; the low-level API does not choose a combat target or enforce geometry visibility.

## Compatibility

The A1-A5, B1/B2, and disable events remain. They set the legacy property and translate the old exclusive action into the new banks. Existing targeting and cooldown behavior in `tentacleattacks.ts` remains. These legacy events replace the entire legacy choreography; they are not additive independent requests. Future concurrent combat should use the API instead.

B1/B2 originally move more than the named large arm, including body/head recoil and other tentacles. Their compatibility events preserve those channels. The main controller therefore retains body-only reaction states with the original transition/blend rules; it no longer owns B tentacle bones. Independent API calls do not change the global property or enter those body states. A large-arm preview plays only that arm's existing channels, without duplicating B body recoil or sounds.

Procedural idle remains an additive owner layer during automatic and legacy B motion, as before. Independent attack/agitated requests suppress that owner's procedural idle layer. Layout and damage layers remain active.

## Developer preview

Run near an active Storm, with administrator permission:

```text
/decayed:stormdebug tentacle
/decayed:stormdebug tentacle_pair
```

The command selects the nearest active Storm in the player's dimension. Early Destroyer previews A1, or A1+A2. Later Destroyer and Devour preview the right arm, or both large arms. Birth must be finished. Previews last 200 ticks, then reset. The existing area-attack dispatcher pauses its tentacle requests during the preview so it cannot replace the selected channels.

With the [physical contact system](tentacle-contact.md) enabled, these owner previews also activate bounded terrain contact.

Check default idle, camera close/far transitions, low health, procedural evolution, birth, and Play Dead separately in Minecraft. Static controller simulation cannot establish visual blending, engine playback, or TPS behavior.

## Verification

`npm run test:tentacles` checks exact animation reconstruction, references, ownership, geometry descendants, compatibility events, preserved transition/blend rules, simultaneous attacks, same-tick writes, independent resets, invalid requests, and reload cleanup. It rejects empty bone objects and state animation lists, checks all 28 owner aliases and their `scripts.animate` calls, and verifies all 364 destination files, bone payloads and controller callers. Removed definitions cannot retain client aliases. It also keeps a strict full-pack duplicate identifier assertion.

Two separate BP repairs are covered: `spawn_cluster` resolves to `animation.cluster_summon3`; the existing 30-second birth animation captures `query.life_time` at time zero into `variable.storm_birth_time` and invokes `decayed:record_storm_birth_time` to persist it. Entity event `set_property` can read that variable but cannot call `query.life_time`. The existing Play Dead property consumer and 580-second threshold are unchanged. This follows the documented [Entity Property change restrictions](https://learn.microsoft.com/en-us/minecraft/creator/documents/introductiontoentityproperties?view=minecraft-bedrock-stable#property-change-restrictions).

The current pack has 21 duplicate animation identifiers already present in `HEAD`. That strict assertion remains failing; migrated identifiers are unique. Existing tests were not weakened.

The project build runs log tests, typecheck, static audit, generated cleanup, and esbuild in that order. Broader Storm suites have existing failures, reported separately from this migration's focused checks. Minecraft playback has not been validated in this milestone.

Later gameplay work includes per-owner targeting, hit timing/damage, action arbitration with the legacy dispatcher, and additional authored attacks. None is introduced here.
