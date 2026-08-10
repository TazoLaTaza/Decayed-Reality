# Wither Storm Play Dead / Death Cluster Scatter

## CWSBP reference

The `Main-Development` CWSBP implementation is split between `BP/src/entities/WitherStorm.ts` and `BP/src/entities/BlockCluster.ts`.

CWSBP separates debris emission from motion: Play Dead emits debris during the descent, death emits a denser shower, and each visible block receives an outward randomized launch. Decayed Reality keeps that visual language while reusing its own cluster renderer.

## Decayed Reality implementation

`src/clusters/stormDeathScatter.ts` uses the existing `decayed:cluster` entity only. No new falling-block/debris entity is introduced.

These storm-death clusters are now explicitly **display only**. They reuse the cluster entity's held-block renderer and stored block data, but do not participate in normal cluster mechanics.

### Body identity / triggers

Only the real main body can start the effect:

- `minecraft:ender_dragon`
- family `main_wither_storm`
- skin 10 heads rejected

Play Dead is detected from skin `2`, with the data-driven Play Dead events acting as an additional trigger path.

Death uses both:

- the body's data-driven `decayed:death` event
- `world.afterEvents.entityDie` fallback

The death emitter is idempotent so both events can safely fire without restarting the shower or duplicating its initial burst. Last-known dimension/location/skin are retained so the effect continues if Bedrock invalidates the dragon during the death sequence.

## Visible payload

The display-only roots use real Decayed flesh block identifiers:

- `decayed:storm_flesh_a` through `decayed:storm_flesh_g`
- `decayed:burned_storm_flesh`
- `decayed:bleeding_storm_flesh`
- `decayed:hardened_storm_flesh`

`createDisplayOnlyEntity()` was added to `src/clusters/displayEntity.ts`. It configures the same `decayed:cluster` block renderer but does **not** call `primeClusterState()`.

The entity receives `cluster_display_only`, and `src/clusters/clusterSpawn.ts` skips that tag completely. Therefore the normal pullability, fall/restoration lifecycle, glued-group handling, vortex ownership, and terrain restoration never own this debris after a normal source rebuild.

## Play Dead density: x5

The original Play Dead emitter produced one root when its 30% emission roll succeeded. It now uses:

- `playDeadChance = 0.30`
- `playDeadBurst = 5`

So every successful Play Dead emission creates five independent display roots instead of one: exactly 5x the previous root amount.

At the default 120-tick transition window this produces a much denser visual shell without changing the original probability rhythm.

## Scripted ballistic scattering

`decayed:cluster` has entity gravity disabled, so using `applyImpulse()` caused the old debris to drift upward until the separate cluster lifecycle eventually took over.

The scatter system no longer uses `applyImpulse()`.

Each display root receives a short custom trajectory:

- uniformly random horizontal angle, covering all directions around the storm
- horizontal speed `0.48..1.05` blocks/tick
- initial Y speed `-0.05..0.35`
- gravity `0.065` every tick
- horizontal drag `0.985`
- lifetime `38..54` ticks

Because the initial vertical component is intentionally small and gravity is applied from the first update, the debris starts moving outward immediately and begins dropping after only a few ticks instead of floating upward for seconds.

The system teleports the visual root along this trajectory, rotates it, clears any inherited velocity, and continuously forces `decayed:pullable = false`.

A root is removed when it:

- reaches solid terrain, or
- reaches its short display lifetime.

It never restores a block into the world and never becomes a persistent normal cluster.

## Death shower

Death is deliberately more deterministic than the earlier CWS-style probability-only implementation so flesh debris is always visible during the sequence.

Defaults:

- `deathInitialBurst = 8`
- `deathRootsPerTick = 2`
- `deathBurstTicks = 140`

The data-driven `decayed:death` event starts the emitter immediately while the entity position is still available. `entityDie` is a fallback and cannot duplicate an already-running emitter.

While the body is still valid, the emitter follows its current death-animation position. Once invalid, it continues from the last recorded position.

## Packaged-runtime compatibility

The manifest currently enters through `scripts/runtime.js`, which imports the checked-in generated `main.js` and then `stormDeathScatter.runtime.js`.

The packaged adapter mirrors the same display-only behavior and logs:

`[StormDeathScatter] packaged display-only runtime active`

The checked-in generated bundle predates the newest TypeScript cluster-lifecycle exclusion. For immediate compatibility, the runtime adapter therefore also clears velocity, pullability, falling/pull tags, and ownership metadata every tick before applying its own position.

Both implementations share `__decayedStormDeathScatterV25`. After `npm run build` includes the TypeScript system in `main.js`, the source implementation claims the guard first and the runtime adapter becomes a no-op.

## Tuning

Main controls in `STORM_DEATH_SCATTER_CONFIG`:

- `playDeadChance`
- `playDeadBurst`
- `playDeadMaxTicks`
- `playDeadMinGroundDistance`
- `deathBurstTicks`
- `deathRootsPerTick`
- `deathInitialBurst`
- `spawnSpread`
- `horizontalSpeedMin` / `horizontalSpeedMax`
- `devourSpeedScale`
- `verticalSpeedMin` / `verticalSpeedMax`
- `gravity`
- `horizontalDrag`
- `lifetimeMin` / `lifetimeMax`
- `maxDisplayDebris`

## Runtime validation

Before merge, validate in Bedrock:

1. Startup logs `[StormDeathScatter] packaged display-only runtime active` with the current checked-in bundle.
2. Enter Play Dead above the landing threshold and confirm five-root bursts appear across all horizontal directions.
3. Confirm debris arcs downward almost immediately instead of floating upward.
4. Confirm display debris disappears on terrain contact/TTL and never restores blocks.
5. Confirm the body vortex/beam does not take ownership of the display debris.
6. Trigger `decayed:death` and confirm the immediate 8-root flesh burst followed by continuous 2-roots-per-tick emission.
7. Confirm `entityDie` does not create a second duplicate death emitter.
8. Confirm skin-10 heads never trigger the body effect.
9. After a normal `npm run build`, verify `cluster_display_only` is skipped by the canonical cluster lifecycle and the packaged adapter remains inactive through the shared guard.
