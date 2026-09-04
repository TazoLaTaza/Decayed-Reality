# Decayed Reality runtime regression tests

The test harness is opt-in. It does not summon, kill, teleport, or edit gameplay entities.

## Run the automated suite

From a world with cheats enabled, run:

```mcfunction
/tag @s add decayed:runtime_tester
/scriptevent decayed:test all
```

Expected final line:

```text
[DR Tests] 14/14 passed.
```

Individual groups:

```mcfunction
/scriptevent decayed:test scheduler
/scriptevent decayed:test config
/scriptevent decayed:test cache
/scriptevent decayed:test diagnostics
/scriptevent decayed:test api
```

The scheduler group intentionally creates two logged task failures. They must end as `PASS`, and neither test task may remain active after the suite.

## What each test exposes

| Test | Regression exposed |
| --- | --- |
| Invalid-input atomicity | Empty IDs, invalid lanes, `NaN`, fractional/string tick values, invalid error limits, infinite priorities, and partial registry mutation |
| Failed replacement | A throwing interval provider deleting the existing task |
| Same-tick cancellation | A removed task still executing from a stale due-task snapshot |
| Tracked one-shot | Repeating timeouts, leaked handles, unsafe double-clear, and native/custom handle mixing |
| Failure quarantine | Deterministic callbacks becoming permanent poison tasks and stale quarantine counters after disposal |
| Async exclusion | Overlapping Promise callbacks and missing async-lifetime metrics |
| Async timeout | A never-settling Promise silently disabling its task forever |
| Background pressure | Background starvation whenever scheduler pressure is non-zero |
| Configuration round trip | Startup-empty configuration, failed persistence, unsafe reload, cyclic/oversize values, non-finite numbers, functions silently discarded by JSON, and reserved keys |
| Transaction fallback | Loss of the active configuration revision during a partial/corrupt write |
| Cache coverage | Root-time empty cache, missing vanilla dimensions, and a cache refresh that never advances |
| Diagnostic limit | More than eight log entries per tick and missing suppression accounting |
| Stable command API | Dependence on removed `runCommandAsync` APIs |
| Runtime state | Invalid pressure state and a storm-repair queue already stuck before testing |

## Manual Bedrock scenarios

These depend on real world lifecycle events and cannot be simulated safely by a unit ScriptEvent.

### Configuration restart

1. Change one runtime setting in Ivor's guidebook.
2. Wait two seconds.
3. Fully close and reopen the world or restart the dedicated server.
4. Reopen the guidebook.
5. The changed value must remain without requiring the original player to join first.

This exposes player-owned configuration, early-execution initialization, missing-owner behavior, and save/reload corruption.

### No-player storm continuity

1. Leave an active storm in the Overworld.
2. Have all players move to the Nether for at least 30 seconds.
3. Return to the Overworld.
4. Run `/scriptevent decayed:runtime_debug`.
5. Storm state must have continued advancing, and scheduler errors must remain at zero.

This exposes caches restricted to player dimensions and stale entity references.

### Concurrent spawn and dimension change

1. Keep one active main storm in the destination dimension.
2. Join the world and immediately enter a Nether portal.
3. While changing dimension, run `/scriptevent test:playerjoin` once.
4. Wait five seconds, then run `/scriptevent decayed:runtime_debug`.
5. There must be one main storm repair sequence, no duplicate replacement storm, no stuck camera, and no quarantined `respawn/camera-clear` task.

This exposes unhandled Promise rejections, non-player assumptions, overlapping repair calls, invalid entities, and camera-loop leaks.

### Sustained load

1. Run the normal storm encounter with clusters and destruction enabled for five minutes.
2. Run `/scriptevent decayed:runtime_debug` every minute.
3. No task may remain quarantined. Background work must continue increasing its run count while pressure is 1–3. Cache tasks must execute before storm tasks and must not accumulate permanent deferrals.

This exposes lane misclassification, starvation, unbounded callback work, repeated failure loops, and misleading duration metrics.

### Clean build and pack import

From a clean repository checkout:

```sh
npm ci
npm run build
```

Then import `Decayed_Reality_BP` together with its matching resource pack. Failure exposes missing local sibling dependencies, missing TypeScript, a missing manifest, stale build inputs, or a bundle that is not reproducible.

### Script API 2.8 component smoke tests

Run each test once in Survival and keep the Content Log open. Any `TypeError`, unknown callback warning, or quarantined task is a failure.

1. Place and break `kai:slab` with a pickaxe. Exactly one slab item must drop. This exposes the removed `onPlayerDestroy` callback and incorrect equipment-component access.
2. Place and break a `moremusicdiscs:jukebox` while a disc is playing. The disc must drop and the sound must stop. Repeat in Creative; the held disc must not be consumed. This exposes the renamed block-break event, renamed permutation field, and lowercase `GameMode` members.
3. Place `decayed:command_block`, wait for its visual entity, then break the block. The visual must disappear. This exposes checking the post-break air block instead of `brokenBlockPermutation` and a stale command-block index.
4. Fall onto a block carrying `nakerdev:bounciness`. The entity must bounce once without a Script API argument error. This exposes the Script API 2.x two-argument `applyKnockback` signature.
5. In Survival, hold a `decayed:formidibomb` near a crafting table until its check fires. It must prime according to config and consume one item. This exposes lowercase `GameMode.survival` and an uninitialized air permutation.
6. Use a `decayed:command_block` item on TNT. TNT must become `decayed:super_tnt`; the Content Log must not report an attempt to assign `cancel` on an after-event.
7. Run `/decayed:stormhelp`, `/decayed:stormhunt status`, and `/decayed:stormhunt scan` with an active storm. Output must contain real `lock`, player-validity, and node `reason/strength/age` values; it must not print removed fields such as `chaseRemaining`, `accepted`, `reasons`, or `vertical`.
8. Trigger a custom falling block above air. It must become its falling entity, preserve the custom layer state when applicable, and drop/play its configured item, particle, and sound. This exposes missing-neighbor access and unsafe optional layer/sound data.

### Scheduler and diagnostic log checks

After any suite or smoke test, run:

```mcfunction
/scriptevent decayed:runtime_debug
```

The summary must show separate `critical`, `gameplay`, `visual`, and `background` timing, a pressure value from 0–3, no test tasks left behind, and zero quarantined tasks. A deliberately failing regression probe may log its task ID and stack once; repeated identical errors must be summarized rather than flooding every tick.
