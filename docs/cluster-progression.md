# Cluster progression
Implemented on ohgod without committing or pushing. Model numbers below are one-based geometry names; normal entity shape values remain zero-based. Flat clusters retain shape 14 and use decayed:flat_variant (0..13) to select their model.

## Mapping
| Destroyer phase | Normal and flat model range |
| --- | --- |
| 4, 4.1 | 1 |
| 4.2, 4.3 | 1..2 |
| 4.4, 4.5 | 1..3 |
| 5, 5.1 | 1..4 |
| 5.2, 5.3 | 1..5 |
| 5.4 | 1..6 |
| 5.5 | 1..7 |

| Devour phase | Normal | Flat |
| --- | --- | --- |
| 1 | 4..8 | 4..8 |
| 2 | 5..9 | 5..9 |
| 3 | 6..10 | 6..10 |
| 4 | 7..11 | 7..11 |
| 5 | 8..11 | 8..12 |
| 6 | 8..11 | 8..13 |
| 7 | 8..11 | 8..14 |

Selection reads existing skin/variant state: Destroyer variants 1..12, Devour variants 16..22. No parallel storm phases were added. Devour weighting increasingly favors larger model numbers with phase and the maximum existing proc_scale_x/y/z value. Growth changes weighting inside the unlocked range; it does not bypass unlocks. Authored model numbers are not perfectly monotonic in physical volume, so individual selections can have smaller footprints than neighboring model numbers.

## Terrain rules
Grass and grass_block require the existing 12-of-13 flat support/exposure test. Ineligible grass is skipped, including normal single/glued capture paths. The terrain marker also rejects grass for normal variants. Other qualifying natural surfaces retain a deterministic 60% flat preference.
Higher neighboring ground or a covered center rejects a terrain anchor. Body sampling checks up to three columns top-down within the existing scan distance, prefers the highest candidate, and removes the old buried fallback. Beam natural-surface sampling checks highest-first within its existing bounded contact column. Construction targeting, beam locks, pulls, scheduler intervals, queue limits and extraction budgets remain unchanged.
Flat model selection has corresponding precomputed masks for all 14 authored models; meshes themselves were not changed. Model-mask generation remains offline.

setdevourphase now requires all selected targets to already be Devour dragons. Validation occurs before any mutation. Explicit Devour transition commands remain available.

## Files changed
- src/clusters/variantSelection.ts (new)
- src/clusters/clusterConfig.ts
- src/clusters/clusterData.ts
- src/clusters/clusterShape.ts
- src/clusters/floatingChunks.ts
- src/clusters/terrainModelMasks.ts
- src/storm_head/beamClusters.ts
- src/commands/stormCommands.ts
- Decayed_Reality_BP/entities/wither_storm/cluster.json
- Decayed_Reality_RP/render_controllers/entity_blocks/cluster.json
- scripts/generate-terrain-masks.ts
- scripts/cluster-progression-tests.ts (new)
- Decayed_Reality_BP/scripts/main.js (rebuilt)
- docs/cluster-progression.md (new)

The concurrent Decayed_Reality_RP/textures/ui/beam_overlay.png edit was not made by this task.

## Validation
Build/typecheck/static audit passed. Log checks 6/6, progression checks 9/9, stabilization checks 12/12 passed. Legacy flat-cluster checks 9/10: one assertion still assumes a fixed Geometry.flat_cluster3 instead of the new array selection. Existing tests were not weakened or changed. Both modified JSON documents parsed; git diff --check passed.
Bedrock checks remain: phase 5.4 versus 5.5 unlocks, Devour 1..7 plus growth, grass slopes versus broad surfaces, repeated extraction near craters, and all flat model visuals/masks at rotated spawn angles.
