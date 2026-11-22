import type { Vector3 } from "@minecraft/server";

export type HeadMode = "auto" | "idle" | "tracking" | "attack";
export type BeamForceMode = "auto" | "on" | "off";
export type StormGroup = "main" | "s_l" | "s_r" | "commanded";
export type SeatSet = readonly (readonly [number, number, number])[];
export const BEAM_RUNTIME_TUNING = { enabled: true, playerEffects: true, maxClusters: 512 };
export { STORM_TILT_PIVOT, STORM_TILT_DEFAULTS } from "./orientationConfig.js";
export type { TiltConfig } from "./orientationConfig.js";

export const HEAD_SEATS = {
  commanded: [
    [0, 3.2, 0.5],
    [-1.8, 3.0, 0.4],
    [1.8, 3.2, 0.4],
  ],
  destroyer: [
    [-2.2, -1.5, 13],
    [-15, 5.5, 13.5],
    [7, 5.5, 22],
  ],
  hugeDestroyer: [
    [-1.2, -0.5, 12],
    [-11, 6, 12.5],
    [9, 6.5, 20],
  ],
  devour: [
    [-1.4, 0, 12.5],
    [-13, 6, 11],
    [11, 7, 13],
  ],
  severed: [
    [-1.4, 3, 10],
    [-6, 2.4, 10],
    [3, 2, 8],
  ],
} as const;

// Stage values use tenths: 16 = Catalyst 1.6. Offsets are local X/Y/Z.
export const COMMANDED_HEAD_RIDES: readonly {
  stage: number;
  center: readonly [number, number, number];
  left: readonly [number, number, number];
  right: readonly [number, number, number];
}[] = [
  { stage: 16, center: [-0.5, 3, 1], left: [0, 0, 0], right: [0, 0, 0] },
  { stage: 19, center: [-0.5, 3, 1], left: [0, 0, 0], right: [0, 0, 0] },
  { stage: 22, center: [-0.5, 3, 2], left: [0, 0, 0], right: [0, 0, 0] },
  { stage: 25, center: [-0.5, 3, 1], left: [0, 0, 0], right: [0, 0, 0] },
  { stage: 28, center: [-0.5, 3.2, 1], left: [0, 0, 0], right: [3.5, 4.2, 0.4] },
  { stage: 31, center: [-0.5, 3.2, 1], left: [-4.5, 4.2, 0.4], right: [3.5, 4.2, 0.4] },
  { stage: 34, center: [-0.5, 3.2, 2], left: [-4.5, 4.2, 2], right: [3.5, 4.2, 2] },
  { stage: 37, center: [-0.5, 3.2, 2], left: [-4.5, 7.2, 5], right: [3.5, 6.2, 5] },
  { stage: 39, center: [-0.5, 3.2, 1], left: [-4.5, 7.2, 5], right: [3.5, 7.2, 5.4] },
];
export const commandedHeadSeats = (stage: number): SeatSet => {
  let ride = COMMANDED_HEAD_RIDES[0];
  for (const checkpoint of COMMANDED_HEAD_RIDES) {
    if (stage < checkpoint.stage) break;
    ride = checkpoint;
  }
  return [ride.center, ride.left, ride.right];
};
export const COMMANDED_LOOK_LIMITS = { up: 45, down: 5, left: 30, right: 30 };
export const clampCommandedLook = (pitch: number, yaw: number, bodyYaw: number): { x: number; y: number } => {
  const wrap = (v: number): number => ((((v + 180) % 360) + 360) % 360) - 180,
    limit = COMMANDED_LOOK_LIMITS;
  return {
    x: Math.max(-limit.up, Math.min(limit.down, pitch)),
    y: wrap(
      bodyYaw + Math.max(-Math.min(89, limit.left), Math.min(Math.min(89, limit.right), wrap(yaw - bodyYaw))),
    ),
  };
};
export const HEAD_MODE_OFFSET = {
  idle: [0, 0, 0] as const,
  tracking: [0, 0, 0] as const,
  attack: [0, 0, 0] as const,
};

export const HEAD_CFG = {
  maxHeads: 3,
  acquireDistance: 512,
  keepDistance: 256,
  helperDistance: 180,
  positionSnapDistance: 28,
  carrierHalfLifeMain: 10,
  carrierHalfLifeSide: 12,
  positionHalfLifeMain: 7,
  positionHalfLifeSide: 8,
  idleLookHalfLife: 24,
  trackingLookHalfLife: 24,
  attackLookHalfLife: 20,
  fastAttackLookHalfLife: 8,
  maxYawStep: 1.5,
  fastMaxYawStep: 2.5,
  maxPitchStep: 1,
  fastMaxPitchStep: 1.8,
  angularAcceleration: 0.12,
  yawLimit: 85,
  severedYawLimit: 34,
  playerLookYaw: 89,
  severedPlayerLookYaw: 68,
  playerLookPitchMin: -80,
  playerLookPitchMax: 82,
  severedPlayerLookPitchMin: -45,
  pitchMin: -68,
  pitchMax: 68,
  severedPitchMin: -6,
  severedPitchMax: 78,
  idlePitch: 68,
  idleYawRange: 58,
  idleRethinkMin: 160,
  idleRethinkMax: 300,
  severedIdleRethinkMin: 180,
  severedIdleRethinkMax: 340,
  idleMicroYaw: 1.6,
  idleMicroPitch: 0.9,
  fireworkSpread: 1.5,
  swaySpeed: 0.012,
  positionSwayX: 0.55,
  positionSwayY: 0.35,
  positionSwayZ: 0.45,
  trackingSwayScale: 0.7,
  structureSwayScale: 0.45,
  trackingAimSwayYaw: 0.28,
  trackingAimSwayPitch: 0.18,
  structureAimSwayYaw: 0.12,
  structureAimSwayPitch: 0.08,
} as const;

export const STRUCTURE_TARGET_CFG = {
  detectionDistance: 120,
  keepDistance: 132,
} as const;

export const BEAM_CFG = {
  stormMaxDistance: 196,
  commandedMaxDistance: 128,
  stormRadius: 1,
  stormEndRadius: 5,
  commandedRadius: 0.15,
  commandedEndRadius: 5.5,
  releaseRadiusScale: 1.35,
  lockGraceTicks: 30,
  entitySpeed: 0.4,
  entityNearSpeed: 0.18,
  entityNearDistance: 4,
  entityAbsorbDistance: 3.5,
  entityMaxImpulse: 0.3,
  entityVelocityDamping: 0.72,
  playerRampTicks: 30,
  playerMaxSpeed: 0.65,
  playerNearSpeed: 0.12,
  playerGravityCompensation: 0.0784,
  playerEscapeGraceTicks: 20,
  playerReleaseMargin: 3,
  playerFallProtectionTicks: 200,
  playerFallPenaltyCooldown: 100,
  playerSpring: 0.034,
  playerDamping: 0.3,
  playerLateralSpring: 0.068,
  playerLateralDamping: 0.42,
  playerAxialMaxImpulse: 0.14,
  playerAxialSpeedScale: 1 / 3,
  playerLateralMaxImpulse: 0.12,
  playerMaxImpulse: 0.2,
  playerManualPullScale: 0.82,
  manualEscapeInput: 0.78,
  manualEscapeTicks: 80,
  escapeCooldownTicks: 35,
  teleportEscapeDistance: 15,
  sourceTeleportReleaseDistance: 12,
  sourceFollowPlayer: 0.045,
  sourceFollowMaxImpulse: 0.035,
  clusterBeamShrinkFar: 0.646,
  clusterBeamShrinkNear: 1.058,
  clusterNearDistance: 42,
  clusterHandoffDistance: 3,
  clusterBeamMaxStep: 2.4,
  clusterOutsideAxialScale: 0.25,
  clusterCaptureMargin: 0.35,
  clusterReleaseCooldownTicks: 80,
  commandedRotateDistance: 7,
  commandedRotateAlpha: 0.16,
  playerFeedbackInterval: 8,
  playerFeedbackText: "Move:touch_virtual_joystick_left: or jump:tip_virtual_button_fly_up: to escape",
} as const;

export const BEAM_AIM = {
  stormHead: { yaw: 0, pitch: 0 },
  dragon10: { yaw: 0, pitch: -1 },
  commanded: { yaw: 0, pitch: 0 },
  stormOffset: { x: 0, y: 1, z: 0 } as Vector3,
  dragon10Offset: { x: 0, y: -1, z: 0 } as Vector3,
  commandedOffset: { x: 0, y: 3.3, z: 0.6 } as Vector3,
} as const;

export const FORMIDIBOMB_TARGET_CFG = {
  entityType: "decayed:primed_formidibomb",
  explosionType: "decayed:formidi_explosion",
  detectionRadius: 50,
  keepRadius: 58,
  lostGraceTicks: 20,
  scanInterval: 4,
  pullSpeed: 0.2,
  pullMaxImpulse: 0.095,
  pullDamping: 0.65,
  contactRadius: 2.25,
} as const;

export const OUTAGE_CFG = {
  enabled: true,
  tickInterval: 5,
  firstMin: 100,
  firstMax: 640,
  intervalMin: 8400,
  intervalMax: 12600,
  durationMin: 200,
  durationMax: 340,
} as const;

export const BEAM_VISUAL_CFG = {
  radiusScale: 1.35,
  interval: 2,
  contactRefreshInterval: 1,
  contactMaxAge: 6,
  minDistance: 3,
  shrinkAlpha: 0.28,
  extendAlpha: 0.18,
  syncEpsilon: 0.25,
} as const;

export const GROUND_BEAM_CFG = {
  enabled: true,
  interval: 1,
  cooldownMin: 3,
  cooldownMax: 6,
  maxDistance: 196,
  radius: 12,
  baseClusters: 3,
  outputMultiplier: 0.75,
  generalOutputScale: 0.75,
  operationsPerTick: 8,
  maxOperationsPerTick: 32,
  generationBudgetMs: 2,
  terrainModelsPerTick: 6,
  maxJobs: 32,
  startsPerTick: 4,
  pendingCaptureLimit: 256,
  constructionMultiplier: 4,
  constructionOperationsPerTick: 3,
  surfaceScan: 6,
  sweepContactDistance: 1.5,
  sweepCooldown: 1.5,
  contactDedupeTicks: 40,
  contactDedupeCell: 2,
  contactHistoryLimit: 32,
} as const;

export const DEBUG_CFG = {
  tag: "decayed:storm_system_debug",
  tickInterval: 5,
  renderDistance: 96,
  step: 8,
} as const;
