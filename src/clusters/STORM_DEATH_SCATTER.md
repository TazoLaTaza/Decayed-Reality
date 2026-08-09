# Wither Storm Play Dead / Death Cluster Scatter

## CWSBP reference behavior

The `Main-Development` CWSBP implementation is split between `BP/src/entities/WitherStorm.ts` and `BP/src/entities/BlockCluster.ts`.

CWSBP does not calculate the debris flight inside the storm controller itself. Instead:

1. While the Wither Storm is in its death state, `WitherStorm.ts` rolls `Math.random() < 0.4` and spawns a `witherstormmod:falling_block` root. The death path also gives that spawn a 40% chance to use its `big_cluster` event.
2. While the storm is Playing Dead and still descending above the ground threshold, the same controller rolls `Math.random() < 0.3` and spawns a normal `falling_block` root.
3. `BlockCluster.ts` listens for those spawned falling blocks. For the wither-themed variants it chooses a tainted block payload and calls `applyImpulse()` with independently randomized X/Z values and a positive Y value. The normal horizontal range is approximately `-8..8`, the reduced late-stage range is `-6.5..6.5`, and Y is `1..2`.
4. The result is not a targeted projectile. Each root receives an independent randomized launch vector, so repeated spawns naturally fill all directions around the dying/falling body.

The CWSBP temporary `falling_block` entity is implementation-specific and is intentionally not copied into Decayed Reality.

## Decayed Reality adaptation

`src/clusters/stormDeathScatter.ts` recreates the same emitter/scatter model using only the existing `decayed:cluster` framework.

### Triggering

- Play Dead is detected from the real `minecraft:ender_dragon` main body changing to `minecraft:skin_id = 2`.
- Play Dead emission uses the CWSBP 30% per-tick roll and stops once the body reaches the equivalent ~8-block downward terrain threshold. A bounded maximum transition window prevents an already-landed dormant storm from producing debris forever.
- Final death uses `world.afterEvents.entityDie` for the real `main_wither_storm` dragon and starts a detached death emitter at its last body position. This lets the CWS-style debris shower continue after Bedrock invalidates/removes the dead dragon entity.
- Skin-10 storm heads are explicitly rejected as body identities.

### Cluster payload

Every spawned root is `decayed:cluster` through `createDisplayEntity()`. The wither-themed palette reuses blocks already shipped by Decayed Reality:

- `decayed:wither_storm_death_block1`
- `decayed:wither_storm_death_block2`
- `decayed:wither_storm_death_block3`
- `decayed:wither_storm_death_block4`
- `decayed:witherstorm_flesh_black`
- `decayed:witherstorm_flesh_dark_purple`
- `decayed:withered_dust_block`
- `decayed:withered_bone_block`

No new debris/falling-block entity is created.

### Directional scattering

The launch vector deliberately preserves CWSBP's component-style randomization rather than aiming at a target:

- X: random `-horizontalImpulse..horizontalImpulse`
- Z: random `-horizontalImpulse..horizontalImpulse`
- Y: random `1..2`
- normal body horizontal impulse: `8`
- Devour-style body horizontal impulse: `6.5`

A very small horizontal result is rerolled into a random radial vector so a generated Decayed cluster never appears stationary at the body center. This is the only intentional correction to the CWS random-vector behavior.

### Big clusters / glued groups

CWSBP's death path has a 40% `big_cluster` roll. Decayed maps that directly onto its existing glued-group system:

1. Create one `decayed:cluster` leader.
2. Create 2–5 additional `decayed:cluster` members from the same wither-themed palette.
3. Attach them to the leader with `registerGluedChild()` and integer offsets.
4. Apply the launch impulse only to the leader.
5. Existing `syncGluedChildren()` logic keeps the group rigid during flight/fall.

This avoids separate physics controllers for every block and keeps group ownership identical to beam/body-created glued clusters.

### Lifecycle handoff

Fresh scatter clusters begin with the normal Decayed delayed/pullable state, preventing the active vortex system from immediately undoing the outward launch. After a short scatter delay, `markClusterActivated()` + `beginClusterFall()` hand the root to the existing cluster lifecycle.

From that point the normal system handles:

- downward acceleration,
- horizontal damping,
- glued-child synchronization,
- terrain contact,
- whole-group placement/restoration,
- entity cleanup.

This is important: the scatter system only owns the initial ejection. It does not duplicate Decayed's cluster falling, placement, or hierarchy code.

## Tuning

The CWS parity values are centralized in `STORM_DEATH_SCATTER_CONFIG` inside `stormDeathScatter.ts`:

- `playDeadChance`
- `deathChance`
- `deathGroupChance`
- `playDeadMaxTicks`
- `deathBurstTicks`
- `playDeadMinGroundDistance`
- `spawnSpread`
- `horizontalImpulse`
- `devourHorizontalImpulse`
- `verticalImpulseMin` / `verticalImpulseMax`
- `settleDelayTicks`
- `groupMinMembers` / `groupMaxMembers`
- `maxLiveEmitters`

The emitter is started by `src/clusters/index.ts` alongside the cache, lifecycle, pull, darkness, and terrain-cluster subsystems.

## Runtime checks

Because the repository currently has no successful TypeScript/Bedrock CI result for this feature branch, validate these cases in-game before merge:

1. Transition a skin-1 or skin-3 main dragon into Play Dead and confirm many wither-themed clusters eject in randomized directions while it descends.
2. Confirm Play Dead scattering stops near the ground instead of continuing throughout the full dormant state.
3. Kill a main storm dragon and confirm the 40%-per-tick death shower continues from the last body position.
4. Confirm some death roots are glued multi-block groups and move as one rigid object.
5. Confirm scatter debris is not instantly pulled back toward the Play Dead/dead storm.
6. Confirm the ejected clusters eventually enter the existing fall/restoration lifecycle.
7. Confirm killing a skin-10 head does not trigger a body death scatter.
