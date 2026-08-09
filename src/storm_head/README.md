# Decayed Reality v2.5 — Storm Head / Tractor Beam Runtime

This folder is the single runtime owner for Wither Storm head motion and tractor beams.

## Tick order

`availability -> heads -> beam -> ground clusters -> debug`

Head transforms resolve before beam origin/direction are sampled. This removes the one-tick transform mismatch that occurs when the beam follows an older head pose.

## Head modes

- `idle`: slow deterministic roaming around the shared carrier yaw.
- `tracking`: structures, fireworks, or a developer target.
- `attack`: a CWS-style pre-lock target, promoted to the live entity owned by that head's tractor beam after capture.
- `auto`: attack > tracking > idle.

All modes reuse persistent position/rotation state, so changing modes does not snap the head.

## Movement model

The storm body's translation is carried directly into the head state. Relative seat rotation uses a slow half-life filter and residual seat position uses a smaller half-life filter. Position and look both use the same smoothed carrier frame.

Idle, tracking and attack have small local seat offsets that are reached through the same position filter, giving each behavior a distinct movement posture without introducing a second movement system.

This intentionally keeps CWSMBP's slow target tracking (`~0.04` equivalent for normal targets) without copying its direct head-position teleport behavior blindly.

## Beam model

Targets are owned by one source at a time. Beam geometry is the Decayed Reality widening cone, but lock ownership and pulling follow the live head every tick.

- normal entities: bounded velocity-feedback pull; no `sourceDelta * 0.9` feed-forward.
- players: spring/damping controller plus manual escape.
- clusters: shrinking longitudinal `beamT` on the live ray, then bounded alignment to `origin + direction * beamT`.
- beam-created clusters use the canonical `createClusterFromBlock` lifecycle.
- beam-created terrain clusters may be singles or rigid glued groups; grouped clusters use one tractor-driven leader and Decayed's existing child-offset hierarchy.

## Terrain cluster generation

Autonomous body terrain generation belongs only to the actual Wither Storm body: `minecraft:ender_dragon` with the `main_wither_storm` family. Destroyer/body phases use skin `1`, Devour uses skin `3`, and Play Dead skin `2` is explicitly excluded from autonomous terrain generation. `decayed:commanded_wither` is not an autonomous body-cluster source.

The eligible dragon must have a solid, non-liquid surface within 20 blocks on one of the six world axes (`±X`, `±Y`, `±Z`), and every body-generated terrain member must remain inside the true 20-block body radius.

Body generation tuning lives in `src/clusters/clusterConfig.ts`. The main controls are:

- `radius`: maximum autonomous body generation radius.
- `surfaceRadius`: six-axis surface activation distance.
- `minimumRadius`: closest horizontal sampling distance from the storm center.
- `bodyCenterBias`: radial density curve. Values above `1` increasingly favor the center; values below `1` favor the outer edge.
- `bodySpawnChance`: chance each configured group/single survives a scheduled body wave.
- `body`: interval, group/single counts, group radius, and member counts for the main dragon body.

The default body distribution is center-weighted with `minimumRadius = 1`, `bodyCenterBias = 1.6`, and `bodySpawnChance = 0.9`. Queued body jobs are cancelled if their source stops being an eligible skin 1/3 main dragon or leaves the valid local surface/radius zone before extraction completes.

Beam terrain extraction is independent from the body radius. If the active beam reaches terrain anywhere inside that beam source's own configured range, it may generate terrain clusters there. Storm heads therefore retain their full beam terrain reach instead of being constrained to the local 20-block body-generation zone.

Beam output remains increased by 50%: each automatic beam terrain burst uses a base budget of 4 roots multiplied by `1.5`, yielding up to 6 cluster roots. A root can be either a single cluster or a glued multi-block group, so the physical block count may be higher when group generation is selected.

The compatibility `summonBeamCluster()` API follows the same ownership rule: its extraction jobs are beam-owned, not reassigned to the storm-body vortex, and its raycast uses the configured storm/commanded beam distance.

## Developer controls

`/decayed:stormsystem status`

`/decayed:stormsystem root`

`/decayed:stormsystem debug on|off`

`/decayed:stormsystem headmode auto|idle|tracking|attack`

`/decayed:stormsystem target` uses the entity under the player's crosshair. The optional entity-selector argument can also be used by tooling when an explicit target is needed.

`/decayed:stormsystem beam auto|on|off|release`

`/decayed:stormsystem clusters`

`/decayed:stormsystem bodyclusters` tests the nearest cached `main_wither_storm` dragon. It reports skin/variant, explicitly reports Play Dead skin `2`, reports when the 20-block six-axis surface gate is closed, and otherwise queues one glued body cluster group.

`/decayed:stormsystem reset`

## Health endpoints

Bedrock Script API does not host an HTTP server, so `/` and `/health` are exposed as in-process route adapters via `getStormSystemRoute()` and as ScriptEvent health checks:

`scriptevent decayed:storm_system health`

`scriptevent decayed:storm_system root`

A dedicated alias also exists:

`scriptevent decayed:storm_system_health health`

External dedicated-server tooling can bridge these route objects or ScriptEvents to HTTP if required without putting an HTTP listener inside gameplay code.

## Runtime validation

The system is intended to remain a draft until tested inside Bedrock. Validate at minimum: idle/tracking/attack transitions, pre-lock acquisition, beam disable/re-enable, multiple competing beam sources, player manual escape, full-range beam terrain extraction, glued beam-group pickup/absorption, skin 1/3 dragon-only autonomous body generation, skin 2 body suppression, direct body cluster suppression beyond 20 blocks, center-weighted body spawn density, six-axis surface detection, `stormsystem bodyclusters`, the 6-root beam burst, severed head binding, phase4 -> phase5 -> devour seat changes, and `stormsystem status` after sustained combat.
