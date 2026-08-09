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

## Terrain cluster generation

Direct storm-body cluster groups are enabled only while the owning storm has a solid, non-liquid surface within 40 blocks on one of the six world axes (`±X`, `±Y`, `±Z`). Their terrain anchors are also constrained to a true 40-block radius around the storm, and queued body jobs are cancelled if the storm leaves that radius before extraction completes.

Beam terrain extraction uses the same 40-block owning-storm boundary. A head may keep a longer tractor-beam targeting range, but it cannot use that range to create terrain clusters outside the local storm surface zone.

Nearby beam extraction is weighted more heavily than body extraction by raising each beam burst from a base budget of 4 clusters to `4 × 1.5 = 6` clusters. The 1.5 multiplier is explicit in `GROUND_BEAM_CFG` so this tuning can be changed independently from the normal beam physics.

## Developer controls

`/decayed:stormsystem status`

`/decayed:stormsystem root`

`/decayed:stormsystem debug on|off`

`/decayed:stormsystem headmode auto|idle|tracking|attack`

`/decayed:stormsystem target` uses the entity under the player's crosshair. The optional entity-selector argument can also be used by tooling when an explicit target is needed.

`/decayed:stormsystem beam auto|on|off|release`

`/decayed:stormsystem clusters`

`/decayed:stormsystem reset`

## Health endpoints

Bedrock Script API does not host an HTTP server, so `/` and `/health` are exposed as in-process route adapters via `getStormSystemRoute()` and as ScriptEvent health checks:

`scriptevent decayed:storm_system health`

`scriptevent decayed:storm_system root`

A dedicated alias also exists:

`scriptevent decayed:storm_system_health health`

External dedicated-server tooling can bridge these route objects or ScriptEvents to HTTP if required without putting an HTTP listener inside gameplay code.

## Runtime validation

The system is intended to remain a draft until tested inside Bedrock. Validate at minimum: idle/tracking/attack transitions, pre-lock acquisition, beam disable/re-enable, multiple competing beam sources, player manual escape, beam-created cluster pickup/absorption, direct body cluster suppression above/beyond 40 blocks, six-axis surface detection, the 6-cluster beam burst near terrain, severed head binding, phase4 -> phase5 -> devour seat changes, and `stormsystem status` after sustained combat.
