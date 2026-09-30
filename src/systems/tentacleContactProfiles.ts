import type { Entity, Vector3 } from "@minecraft/server";
import { TENTACLE_CHANNELS } from "./tentacleControl.js";
import type { TentacleChannel } from "./tentacleControl.js";

export type ContactForm = {
  variant: number;
  devour: boolean;
  procedural: boolean;
  growth: number;
  health: number;
};
export type ContactTuning = { scale: Vector3; offset: Vector3 };
export const CONTACT_DEFAULTS: Record<TentacleChannel, ContactTuning> =
  Object.fromEntries(
    TENTACLE_CHANNELS.map((owner) => [
      owner,
      { scale: { x: 0.7, y: 1.5, z: 0.5 }, offset: { x: 0, y: 15, z: 0 } },
    ]),
  ) as Record<TentacleChannel, ContactTuning>;
const tuning = new Map<string, Map<TentacleChannel, ContactTuning>>();
export const getContactTuning = (
  stormId: string,
  owner: TentacleChannel,
): ContactTuning => {
  const value = tuning.get(stormId)?.get(owner) ?? CONTACT_DEFAULTS[owner];
  return { scale: { ...value.scale }, offset: { ...value.offset } };
};
export const setContactTuning = (
  stormId: string,
  owner: TentacleChannel,
  key: keyof ContactTuning,
  value: Vector3,
) => {
  if (
    !TENTACLE_CHANNELS.includes(owner) ||
    ![value.x, value.y, value.z].every(
      (n) =>
        Number.isFinite(n) &&
        (key === "scale" ? n >= 0.1 && n <= 4 : Math.abs(n) <= 256),
    )
  )
    return false;
  const current = getContactTuning(stormId, owner);
  current[key] = { ...value };
  let owners = tuning.get(stormId);
  if (!owners) {
    owners = new Map();
    tuning.set(stormId, owners);
  }
  owners.set(owner, current);
  while (tuning.size > 128) tuning.delete(tuning.keys().next().value!);
  return true;
};
export const clearContactTuning = (stormId: string) => tuning.delete(stormId);
type ProfileShape = {
  owner: TentacleChannel;
  slot: number;
  sector: number;
  root: number;
  height: number;
  reach: number;
  drop: number;
  radius: number;
  amplitude: number;
  period: number;
  attackTicks: number;
  large: boolean;
};
export type ContactProfile = ProfileShape & ContactTuning;
const radians = Math.PI / 180;
export const contactForm = (storm: Entity): ContactForm | undefined => {
  if (
    !storm.isValid ||
    storm.typeId !== "minecraft:ender_dragon" ||
    storm.getProperty("decayed:catalyst") ||
    storm.getComponent("minecraft:is_chested") ||
    storm.getComponent("minecraft:health")?.currentValue === 0
  )
    return;
  const skin = storm.getComponent("minecraft:skin_id")?.value,
    variant = storm.getComponent("minecraft:variant")?.value ?? 0;
  if (
    !(
      (skin === 1 && variant >= 1 && variant <= 12) ||
      (skin === 3 && variant >= 16 && variant <= 22)
    )
  )
    return;
  const procedural =
    !!storm.getProperty("decayed:proc_active") &&
    (variant === 12 || variant === 22);
  const scale = Number(storm.getProperty("decayed:proc_scale_y") ?? 0);
  return {
    variant,
    devour: skin === 3,
    procedural,
    growth:
      procedural && Number.isFinite(scale)
        ? Math.min(2, 1 + Math.max(0, scale) * 0.001)
        : 1,
    health: storm.getComponent("minecraft:health")?.currentValue ?? 1000,
  };
};
export const contactProfiles = (
  form: ContactForm,
  stormId = "",
): ContactProfile[] =>
  TENTACLE_CHANNELS.flatMap<ProfileShape>((owner, slot) => {
    const { variant, devour, procedural, health, growth } = form,
      damage =
        health <= 300 ? 0.5 : health < 500 ? 0.65 : health < 600 ? 0.85 : 1;
    if (slot < 5) {
      if (
        devour ||
        variant > 6 ||
        (slot === 4 && variant >= 5) ||
        ((slot === 2 || slot === 3) && variant >= 6)
      )
        return [];
      return [
        {
          owner,
          slot,
          sector: [135, 225, 315, 270, 45][slot],
          root: 7,
          height: slot < 2 ? -2 : 5,
          reach: (slot < 2 ? 28 : 24) * (1 + (variant - 1) * 0.07),
          drop: slot < 2 ? 24 : 10,
          radius: 0.8,
          amplitude: 18,
          period: 321,
          attackTicks: [81, 140, 56, 69, 82][slot],
          large: false,
        },
      ];
    }
    if (slot < 7) {
      if (!devour && variant < 7) return [];
      return [
        {
          owner,
          slot,
          sector: slot === 5 ? 135 : 225,
          root: devour ? 13 : 10,
          height: devour ? 12 : 6,
          reach: (devour ? 58 : variant >= 12 ? 50 : 42) * growth * damage,
          drop: (devour ? 42 : 32) * damage,
          radius: 1.5,
          amplitude: 24,
          period: devour ? 300 : 140,
          attackTicks: 180,
          large: true,
        },
      ];
    }
    if (slot < 13) {
      const lower = slot - 7;
      if (lower === 5 && health <= 300) return [];
      if (
        !devour &&
        (variant < 4 ||
          (variant === 4 && [0, 1, 5].includes(lower)) ||
          (variant === 5 && [0, 1].includes(lower)))
      )
        return [];
      return [
        {
          owner,
          slot,
          sector: [120, 240, 290, 70, 180, 0][lower],
          root: 7,
          height: devour ? 8 : 2,
          reach: (devour ? 28 : variant < 7 ? 15 : 23) * growth * damage,
          drop: (devour ? 32 : 24) * damage,
          radius: 0.75,
          amplitude: 14,
          period: devour ? 300 : 140,
          attackTicks: 180,
          large: false,
        },
      ];
    }
    if (!procedural) return [];
    const left = slot < 21,
      index = left ? slot - 13 : slot - 21;
    return [
      {
        owner,
        slot,
        sector: (left ? 210 : 90) + (index - 3) * 9,
        root: 20 * growth,
        height: (22 + index * 1.5) * growth,
        reach: (20 + index * 2) * growth * damage,
        drop: (24 + index) * growth * damage,
        radius: 0.65,
        amplitude: 12,
        period: 303,
        attackTicks: 180,
        large: false,
      },
    ];
  }).map((p) => ({ ...p, ...getContactTuning(stormId, p.owner) }));
export const ownerIsAttacking = (profile: ContactProfile, value: number) =>
  value === 1 ||
  (profile.slot === 5 && value === 3) ||
  (profile.slot === 6 && value === 4);
// Same local sector convention as the existing A/B dispatcher: yaw zero starts on +X.
export const contactPoint = (
  position: Vector3,
  yaw: number,
  profile: ContactProfile,
  tick: number,
  attackAge: number | undefined,
  fraction: number,
): Vector3 => {
  const attack = attackAge !== undefined,
    progress = attack ? Math.min(1, attackAge / profile.attackTicks) : 0;
  const swing = attack
    ? -profile.amplitude +
      2 * profile.amplitude * Math.sin((progress * Math.PI) / 2)
    : Math.sin((tick * 2 * Math.PI) / profile.period + profile.slot * 0.83) *
      profile.amplitude;
  const angle = (profile.sector + swing) * radians,
    reach = profile.root + profile.reach * fraction;
  const local = {
    x: Math.cos(angle) * reach * profile.scale.x + profile.offset.x,
    y:
      (profile.height -
        profile.drop *
          fraction *
          (attack
            ? 0.65 + 0.35 * Math.sin(progress * Math.PI)
            : 0.8 +
              0.2 *
                Math.sin(
                  (tick * 2 * Math.PI) / profile.period + profile.slot,
                ))) *
        profile.scale.y +
      profile.offset.y,
    z: Math.sin(angle) * reach * profile.scale.z + profile.offset.z,
  };
  const rotated = rotateContactVector(local, yaw);
  return {
    x: position.x + rotated.x,
    y: position.y + rotated.y,
    z: position.z + rotated.z,
  };
};
export const rotateContactVector = (local: Vector3, yaw: number): Vector3 => {
  const angle = yaw * radians;
  return {
    x: local.x * Math.cos(angle) - local.z * Math.sin(angle),
    y: local.y,
    z: local.x * Math.sin(angle) + local.z * Math.cos(angle),
  };
};
export const contactVolume = (
  p: ContactProfile,
  yaw: number,
  multiplier: number,
): Vector3[] =>
  [
    { x: 0, y: 0, z: 0 },
    { x: 1, y: 0, z: 0 },
    { x: -1, y: 0, z: 0 },
    { x: 0, y: 1, z: 0 },
    { x: 0, y: -1, z: 0 },
    { x: 0, y: 0, z: 1 },
    { x: 0, y: 0, z: -1 },
  ].map((v) =>
    rotateContactVector(
      {
        x: v.x * p.radius * p.scale.x * multiplier,
        y: v.y * p.radius * p.scale.y * multiplier,
        z: v.z * p.radius * p.scale.z * multiplier,
      },
      yaw,
    ),
  );
