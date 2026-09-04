import type { Vector3 } from "@minecraft/server";

export type HeadMode="auto"|"idle"|"tracking"|"attack";
export type BeamForceMode="auto"|"on"|"off";
export type StormGroup="main"|"s_l"|"s_r";
export type SeatSet=readonly (readonly [number,number,number])[];

export const HEAD_SEATS={
  destroyer:[[-2.2,-1.5,15],[-15,5.5,14.5],[8,5.5,22]],
  hugeDestroyer:[[-1.2,-0.5,14],[-14,6,13.5],[9,6.5,20]],
  devour:[[-1.4,0,12.5],[-13,6,11],[11,7,13]],
  severed:[[-1.4,3,7],[-6,2.4,7],[3,2,5]]
} as const;

export const HEAD_MODE_OFFSET={
  idle:[0,0,0] as const,
  // Aim state must never move a mounted head away from its physical seat. The
  // former forward offsets visibly snapped whenever a beam target changed.
  tracking:[0,0,0] as const,
  attack:[0,0,0] as const
};

export const HEAD_CFG={
  maxHeads:3,
  acquireDistance:512,
  keepDistance:256,
  helperDistance:180,
  positionSnapDistance:28,
  carrierHalfLifeMain:7.5,
  carrierHalfLifeSide:9,
  positionHalfLifeMain:4,
  positionHalfLifeSide:5,
  idleLookHalfLife:15,
  trackingLookHalfLife:17,
  attackLookHalfLife:11,
  fastAttackLookHalfLife:1.7,
  maxYawStep:7,
  fastMaxYawStep:11,
  maxPitchStep:5,
  fastMaxPitchStep:8,
  yawLimit:85,
  severedYawLimit:34,
  pitchMin:-78,
  pitchMax:78,
  severedPitchMin:-6,
  severedPitchMax:78,
  idlePitch:48,
  idleYawRange:72,
  idleRethinkMin:90,
  idleRethinkMax:200,
  severedIdleRethinkMin:120,
  severedIdleRethinkMax:240,
  idleMicroYaw:3.2,
  idleMicroPitch:1.8,
  structureSpread:6,
  fireworkSpread:1.5
} as const;

export const BEAM_CFG={
  stormMaxDistance:196,
  commandedMaxDistance:128,
  stormRadius:2.25,
  stormEndRadius:11.25,
  commandedRadius:5.5,
  commandedEndRadius:5.5,
  releaseRadiusScale:1.35,
  lockGraceTicks:30,
  entitySpeed:0.40,
  entityNearSpeed:0.18,
  entityNearDistance:4,
  entityAbsorbDistance:3.5,
  entityMaxImpulse:0.30,
  entityVelocityDamping:0.72,
  playerSpring:0.0255,
  playerDamping:0.30,
  playerMaxImpulse:0.080,
  playerManualPullScale:0.58,
  manualEscapeInput:0.78,
  manualEscapeTicks:80,
  escapeCooldownTicks:35,
  teleportEscapeDistance:15,
  sourceTeleportReleaseDistance:12,
  sourceFollowPlayer:0.045,
  sourceFollowMaxImpulse:0.035,
  clusterSpring:0.12,
  clusterDamping:0.55,
  clusterMaxImpulse:0.24,
  clusterBeamShrinkFar:0.34,
  clusterBeamShrinkNear:0.82,
  clusterNearDistance:42,
  clusterAbsorbDistance:8.5,
  clusterReleaseCooldownTicks:80,
  commandedRotateDistance:7,
  commandedRotateAlpha:0.16,
  playerFeedbackInterval:8,
  playerFeedbackText:"Move:touch_virtual_joystick_left: or jump:tip_virtual_button_fly_up: to escape"
} as const;

export const BEAM_AIM={
  stormHead:{yaw:0,pitch:0},
  dragon10:{yaw:0,pitch:-1},
  commanded:{yaw:0,pitch:0},
  stormOffset:{x:0,y:0,z:0} as Vector3,
  dragon10Offset:{x:0,y:0,z:0} as Vector3,
  commandedOffset:{x:0,y:0,z:0} as Vector3
} as const;

export const OUTAGE_CFG={
  enabled:true,
  tickInterval:5,
  firstMin:100,
  firstMax:640,
  intervalMin:2800,
  intervalMax:4200,
  durationMin:200,
  durationMax:340
} as const;

export const GROUND_BEAM_CFG={
  enabled:true,
  interval:5,
  cooldownMin:22,
  cooldownMax:36,
  maxDistance:196,
  radius:3,
  baseClusters:4,
  outputMultiplier:0.7,
  surfaceScan:4
} as const;

export const DEBUG_CFG={
  tag:"decayed:storm_system_debug",
  tickInterval:5,
  renderDistance:96,
  step:8
} as const;
