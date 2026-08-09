# Wither Storm Play Dead / Death Cluster Scatter

## CWSBP reference behavior

The `Main-Development` CWSBP implementation is split between `BP/src/entities/WitherStorm.ts` and `BP/src/entities/BlockCluster.ts`.

CWSBP separates debris emission from debris motion:

1. During the storm death state, `WitherStorm.ts` rolls `Math.random() < 0.4` and emits one temporary falling-block root. A death root also has a 40% chance to use the larger `big_cluster` event.
2. While the storm is Playing Dead and descending above its landing threshold, the controller rolls `Math.random() < 0.3` and emits a normal falling-block root.
3. `BlockCluster.ts` assigns the visible wither/tainted payload and launches each root with independent X/Z impulse plus positive Y impulse.
4. Normal horizontal impulse is approximately `-8..8`; the reduced late-stage/Devour-style range is `-6.5..6.5`; Y is `1..2`.

Because X and Z are independently randomized, repeated roots naturally scatter around the entire body rather than following one target direction.

## Decayed Reality mapping

`src/clusters/stormDeathScatter.ts` recreates that emitter/scatter model with the existing `decayed:cluster` system only. No new debris entity definition is introduced.

### Body identity and triggers

Only the real composite body is accepted:

- entity type: `minecraft:ender_dragon`
- family: `main_wither_storm`
- skin 10 heads are rejected

Play Dead is detected from skin `2`. The system also listens to `world.afterEvents.dataDrivenEntityTrigger`, so data-driven Play Dead/death events can start the emitter directly instead of relying only on a cached skin transition.

Final death has two entry paths:

- the entity definition's `decayed:death` data-driven event
- `world.afterEvents.entityDie` as a fallback

The last known body dimension/location/skin is retained so the death shower can continue after the dragon becomes invalid.

### Visible payload

The first implementation used several legacy names that were not reliable live block definitions for the held-item cluster renderer. The palette now uses actual Decayed block identifiers:

- `decayed:storm_flesh_a`
- `decayed:storm_flesh_b`
- `decayed:storm_flesh_c`
- `decayed:storm_flesh_d`
- `decayed:storm_flesh_e`
- `decayed:storm_flesh_f`
- `decayed:storm_flesh_g`
- `decayed:burned_storm_flesh`
- `decayed:bleeding_storm_flesh`
- `decayed:hardened_storm_flesh`

Every root/member is created through `createDisplayEntity()` in the TypeScript implementation, so stored block data, held-item rendering, cluster tags, and lifecycle metadata remain consistent with the rest of the cluster framework.

### Directional scattering

The launch vector intentionally preserves CWSBP's component-style randomization:

- X: random `-horizontalImpulse..horizontalImpulse`
- Z: random `-horizontalImpulse..horizontalImpulse`
- Y: random `1..2`
- normal body horizontal impulse: `8`
- Devour-style body horizontal impulse: `6.5`

A near-zero horizontal result is converted to a random radial direction so a generated cluster never appears stationary inside the body.

### Big clusters / glued groups

CWSBP's 40% `big_cluster` death roll maps onto the existing Decayed rigid hierarchy:

1. create one `decayed:cluster` leader
2. create additional `decayed:cluster` members
3. attach them with the existing leader/child offset metadata (`registerGluedChild()` in TypeScript)
4. apply physics only to the leader
5. allow normal cluster hierarchy recovery/synchronization to keep the group rigid

No separate big-cluster entity exists.

### Lifecycle handoff

The scatter system owns only the initial launch. After the ejection window, the normal cluster framework remains authoritative for pullability, falling, child synchronization, terrain contact, restoration, and cleanup.

Play Dead skin 2 is not an active body-vortex source, and a dead body no longer exists as a vortex source, so scatter debris is not immediately sucked back into the source that emitted it.

## Packaged-runtime bridge

The Bedrock manifest executes `Decayed_Reality_BP/scripts/main.js`, which is the generated esbuild artifact. The initial scatter implementation was added to `src/` after that generated bundle had last been rebuilt, so the checked-in pack could not execute the new module at all.

To make the feature work immediately on the branch without hand-editing the large minified bundle:

- manifest entry is now `scripts/runtime.js`
- `scripts/runtime.js` imports the existing generated `main.js`
- it then imports `scripts/stormDeathScatter.runtime.js`
- the runtime adapter uses the same `decayed:cluster` entity, block-data dynamic properties, managed/group tags, and launch rules
- both the TypeScript implementation and runtime adapter share the global guard `__decayedStormDeathScatterV25`

After a normal `npm run build`, `src/clusters/stormDeathScatter.ts` becomes part of generated `main.js`. Since `main.js` is imported first, the TypeScript system takes the guard and the compatibility runtime adapter becomes a no-op. This prevents duplicate emitters while keeping the checked-in branch runnable before a local rebuild.

## CWS parity tuning

`STORM_DEATH_SCATTER_CONFIG` keeps the main CWS-derived values together:

- `playDeadChance = 0.30`
- `deathChance = 0.40`
- `deathGroupChance = 0.40`
- `playDeadMinGroundDistance = 8`
- `horizontalImpulse = 8`
- `devourHorizontalImpulse = 6.5`
- `verticalImpulseMin = 1`
- `verticalImpulseMax = 2`

The Decayed-specific bounded emitter durations and group-member limits are also centralized there.

## Runtime validation

Before merge, verify in Bedrock:

1. Pack startup logs `[StormDeathScatter] packaged runtime bridge active` when using the current checked-in generated bundle.
2. Transition the main dragon to Play Dead skin 2 while it is more than ~8 blocks above terrain; visible flesh clusters should begin scattering immediately over the descent window.
3. Confirm Play Dead scattering stops near the landing threshold.
4. Kill the main storm body; the death shower should continue from its last position after removal.
5. Confirm some death roots are multi-block glued formations.
6. Confirm every visible payload is one of the real `storm_flesh_*`/flesh variants rather than an invisible held item.
7. Confirm skin-10 heads never start the body scatter.
8. Run a normal `npm run build`; the generated `main.js` should contain the TypeScript scatter system and the compatibility adapter should remain inactive because of the shared guard.
