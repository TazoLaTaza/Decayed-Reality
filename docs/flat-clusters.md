# Flat terrain clusters
Branch: ohgod. No commit or push made. Existing storm stabilization changes and current user-edited normal geometry were preserved.

## Behavior
- The existing decayed:cluster entity remains the owner. Normal geometry IDs stay zero-based, 0 through 10. Shape 14 exclusively selects geometry.cluster3.flat, the authored broad shallow model (approximately 3 by 2 blocks horizontally and 1 block deep).
- Renamed grass_cluster geometry aliases and the render controller to flat_cluster; renamed clusters.grass.json to clusters.flat.json and its geometry identifiers from .grass to .flat. All 14 authored assets are retained. Only the third is selected by shape 14. The terrain_grass property remains material metadata, not geometry selection.
- Corrected terrain_shape range from 1..11 to 0..14. Normal rendering clamps its array to 0..10; unused ambient rendering clamps to its own 0..7 range. Values 11..13 are reserved and are not spawned.
- Existing progression/size selection remains in place. On progress >= 0.18, a deterministic 60% share of eligible anchors use shape 14. Eligibility requires 12 of 13 radius-two circular samples to be natural ground at the anchor height and 12 to have replaceable space above. The same support samples still feed normal size selection. Maximum 26 block reads per selection; no new world-wide scan.
- Precomputed horizontal model slices replace generic randomly mirrored ellipsoids. The generator reads the current authored poly_mesh edges offline, takes one horizontal section per block layer, and approximates each section with a rectangle. Tiny placeholder cubes are ignored. Runtime uses only compact block offsets, no mesh collision.
- Normal footprints have 3..23 block positions; flat has 6 positions in one shallow layer. Each footprint is rotated by the entity yaw captured when extraction is queued. Rounded offsets are deduplicated. Later flight/shake/spin animation does not rotate the already extracted cavity.
- Existing material selection, darkening, absorption, beam ownership, grouped cluster extraction, animations and size classes remain. Animation speed calculations clamp the shape index to prevent shape 14 reversing their old size-dependent factors.
- Terrain jobs retain the queue limit of 16, six removals and 24 probes per update, loaded-chunk checks and natural-block filtering. No fill commands added.

## Files changed in this task
- Decayed_Reality_BP/entities/wither_storm/cluster.json
- Decayed_Reality_BP/scripts/main.js (build output)
- Decayed_Reality_RP/entity/wither_storm/cluster.json
- Decayed_Reality_RP/render_controllers/entity_blocks/cluster.json
- Decayed_Reality_RP/animations/cluster.animation.json
- Decayed_Reality_RP/models/entity/clusters/clusters.grass.json -> clusters.flat.json
- src/clusters/clusterConfig.ts
- src/clusters/clusterData.ts
- src/clusters/clusterShape.ts
- src/clusters/floatingChunks.ts
- src/clusters/terrainModelMasks.ts (new)
- scripts/generate-terrain-masks.ts (new)
- scripts/flat-cluster-tests.ts (new)
- docs/flat-clusters.md (new)

No external assets copied. The existing flat-family asset file was renamed without changing its mesh content. The normal clusters.json was read but not edited by this task.

## Validation
- npm run build: passed, including TypeScript and static audit.
- node --experimental-strip-types scripts/flat-cluster-tests.ts: 9/9 passed.
- test:stabilization: 11/11 passed.
- test:content: 14/14 passed.
- test:biology: 12/12 passed.
- General storm regressions: 38/45 passed, 7 failed. Two assertions still require old generic impact-mask counts/specs. Five other failures match the earlier stabilization report: procedural property fixture, Commanded beam handoff, underwater contact, beam shrink distance and vortex acceleration.
- test:storm-behavior: 17/18 passed. The remaining test expects the previously removed Commanded-body cone.
- Existing tests were not changed or weakened.
- All five touched JSON documents parsed. No functional grass_cluster or old geometry.clusterN.grass references remain in the inspected source/RP/BP entity paths. Mask regeneration is byte-identical.
- Native Bedrock rendering and live behavior have not been tested.

## In-game checks
1. Compare broad natural surfaces with slopes, cliffs, roofs, trees and buried rock; flat clusters should appear only on broad exposed terrain after the existing medium threshold.
2. Inspect shape 0 and all normal shapes, then shape 14, for missing geometry/texture errors.
3. Compare initial extraction cavities to model silhouettes at yaw 0, 90, 180 and 270 degrees, plus an oblique angle. Confirm Bedrock yaw alignment and the half-block vertical approximation.
4. Check normal tall slices and flat shallow slices, including protected construction and chunk boundaries.
5. Exercise body and beam spawning, darkening, shaking, flight, grouped absorption and cleanup with several storms while watching watchdog/tick behavior.

## Approximation limits
Layer rectangles fill small concavities and omit sloped edge fragments narrower than a block center. Arbitrary-yaw rounding can merge neighboring offsets. The footprints match the initial full-size authored model approximately, not its subsequent animated tilt or shrink. Regenerate masks after model edits with node --experimental-strip-types scripts/generate-terrain-masks.ts, then rerun the focused tests and build.
