# Integrated tentacle contact

The physical contact system uses the post-migration 28-owner channels. It does not read `decayed:tentacle_attack`, parse RP animation JSON at runtime, simulate every bone, or spawn collision helpers. `getTentacleActionValues()` reads the five synchronized banks, including pending same-tick API writes.

## Combat migration

| Previous helper path | Current behavior |
| --- | --- |
| `spawnSmall()` in Commanded point strikes | Existing configured explosion and cooldown, plus a direct shockwave after 8 ticks |
| Dragon/Commanded `underSlam()` | Existing immediate radius-2 damage explosion and cooldown, plus a shockwave after 8 ticks; Dragons also request an available integrated owner |
| Close-proximity Dragon/Commanded strike | Existing radius-3 configured explosion, proximity test, and cooldown, plus a shockwave after 8 ticks; Dragons also request an available integrated owner |
| Obstruction drilling | Deduplicated, expiring block-contact requests plus the first radius-3 damage/feedback blast; remaining repeated blasts removed |

The 8-tick delay comes from the old helper's BP animation timeline, which summoned `decayed:shockwave` at 0.4 seconds. The helper's BP/RP files remain available for manual/legacy use. Its exclusion from the Storm aura remains intentional.

A1-A5/B1/B2 still use their compatibility events, existing targeting sectors/radii, immediate shockwave spawn, configured impact explosion, and cooldown/reset paths. `tentacles.shockwave_ring_radius` remains 22. Commanded strikes do not use Ender Dragon owners.

The shockwave roar changed only these values:

| Physical field | Before | After |
| --- | ---: | ---: |
| Range | 6 | 3 |
| Damage | 6 | 3 |
| Horizontal strength | 5 | 2.5 |
| Vertical strength | 5 | 2.5 |

Attack time 2.5 seconds, duration 3 seconds, cooldown, family filters, and despawn event are unchanged.

`tentacles.cmd_spawn_attack_tentacle` and `tentacles.cmd_attack_tentacle_event` are retired and ignored. Stored values are harmless compatibility no-ops. Use `tentacles.big_phase_enabled` to disable close strikes; the old `tentacles.big_phase_attack_tentacle` key is also retired. Existing close-radius and cooldown keys remain.

## Approximate contact profiles

`tentacleContactProfiles.ts` contains internal sectors, root distances, heights, reaches, sag, radii, periods, and phase offsets. The local yaw convention matches the existing A/B dispatcher. Profiles rotate and translate with the Storm. Attack periods are taken from the existing A/B clip lengths; idle periods approximate the authored phase motion. Attack motion sweeps the owner sector over that clip duration, stopping early if the action resets. Samples alternate along 40%, 65%, and 90% of the shaft.

Visibility follows the phase clips: A tentacles disappear progressively before variant 7; the lower group starts partially visible at variant 4; large arms start at variant 7; Devour has large/lower owners. Procedural owners require `decayed:proc_active` at variant 12 or 22. Birth, Play Dead, severed forms, and Catalyst are excluded. Damage below 300 disables the hidden `lower_6`; damaged large/lower/procedural reaches shrink conservatively. Growth scaling is capped at 2x to keep contact local and bounded.

Value 1 gives that owner attack sampling. Legacy value 3 gives `large_right` attack priority and value 4 gives `large_left` priority. Other legacy choreography participants retain their ordinary sampling tier. An `auto` reset immediately removes attack priority and invalidates queued obstruction work for that owner.

## Scheduling and limits

The dedicated `tentacle-contact` TickBus task runs every tick in the gameplay lane at priority 75, without budget exemption. At most eight cached Storm candidates are considered per tick, rotating across larger populations. Native block work processes only selected owners.

Default limits:

- Up to 4 attack owner selections and 2 idle owner selections per tick globally.
- An attacking owner is eligible every 2 ticks, with up to 3 short rays along its shaft.
- An idle owner is eligible every 10 ticks, with 1 ray for small/procedural owners or 2 for a large arm. Round-robin contention can increase the interval.
- At most 12 contact probes globally and 6 per Storm per tick, including obstruction work.
- At most 96 explicit block reads, 24 removed blocks globally, and 8 removed blocks per Storm per tick.
- Rays are at most 8 blocks long. Each hit examines at most 7 sparse radius offsets, never a volume scan.
- Successful contact destruction can spawn one `decayed:storm_explosion` effect per Storm every 10 ticks, capped at 4 globally per tick. The effect uses `decayed:contact_effect` and despawns after 0.25 seconds.
- At most 4 queued obstruction candidates are considered per tick. The queue holds at most 64 jobs, each expires after 40 ticks, and each corridor advances at most 12 blocks. Dragon corridors are restricted to the selected owner's sector/reach/height envelope.

All sources share the same removal budget and recent-location cache. Block locations are deduplicated for 10 ticks, rays for 4 ticks, and unloaded chunks are backed off for 20 ticks. Height and loaded-chunk guards precede block work. The recent cache is capped at 2048 entries; owner state is capped at 128 Storms and expires when stale.

Work order is active attacks, attack obstruction requests, large idle arms, then small/procedural idle owners. With the default pressure scale, scheduler pressure 1 halves the block and owner quotas; pressure 2/3 disables idle sampling and scales block limits to 6/3. At least one attack selection remains eligible when attack sampling is enabled. Scheduler deferral can skip the whole task when the gameplay lane is exhausted.

## Configuration

These keys use the existing `Config` store and refresh every 40 ticks:

| Key under `tentacles.contact.` | Default | Allowed range |
| --- | ---: | --- |
| `enabled` | true | Boolean |
| `idle_probes_per_tick` | 2 | 0-4 owner selections |
| `attack_probes_per_tick` | 4 | 0-8 owner selections |
| `blocks_per_tick` | 24 | 0-64 |
| `blocks_per_storm` | 8 | 0-16 |
| `idle_radius_scale` | 1 | 0.25-2 |
| `attack_radius_scale` | 2 | 0.25-2 |
| `pressure_scale` | 0.5 | 0.1-0.75, raised to pressure level |
| `player_distance` | 256 | 0-1024 blocks; 0 disables cutoff |

The owner-selection knobs cannot raise the hard 12-probe/96-read ceilings. Contact has its own enable flag; ordinary `stormBehavior.destruction.enabled` still controls the existing destruction task.

## Shared protection and deliberate limits

`stormBlockRules.ts` supplies both ordinary destruction and contact with the same `stormBehavior.destruction.filters.*` settings. Air is skipped. Liquids, bedrock, command blocks including `decayed:command_block`, barriers, structure blocks/void, and obsidian remain protected unless their existing setting permits removal. Contact caches the air permutation and calls `setPermutation()` without block drops. After successful removal, a bounded `decayed:storm_explosion` entity plays its existing particle and sound through an effect-only spawn event. Its normal power-6 explosion event is unchanged and is not used by contact.

Attack contact and queued obstruction clearing default to twice the profile radius: A1-A5 use 1.6 blocks and large arms use 3 blocks. Idle radius stays unchanged. Radius spreads the seven sampled offsets; it does not fill a sphere or increase block quotas. Existing explicit `attack_radius_scale` settings still override the default.

Existing final impact explosions retain their original block-breaking configuration. Obstruction clearing uses only the contact task; the old drilling chain is gone. A newly accepted obstruction request retains the first original radius-3 blast after 2 ticks, with block breaking disabled. This keeps damage/feedback without duplicate terrain removal or the remaining repeated blasts. Duplicate queued requests do not create additional feedback blasts.

The profiles approximate visible contact. They do not reproduce RP bone matrices, client camera distance, interpolation, per-segment amputations, or exact idle animation start times. Legacy underbody targeting can reach below the physical profile; its existing direct impact still works there, while environmental contact stays near the integrated tentacle. Remote obstacles outside an owner's envelope are not carved by that owner. These boundaries need Minecraft visual tuning, especially procedural growth, Devour reach, and yaw alignment.

Run `npm run test:tentacle-contact` and `npm run test:tentacles`, then `npm run build`. The focused contact tests use a mocked Script API. They verify behavior and ceilings, not Minecraft rendering, TPS, or watchdog performance.
