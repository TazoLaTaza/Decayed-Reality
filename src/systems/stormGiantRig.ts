import type { Vector3 } from "@minecraft/server";
import type { AttachmentFrame } from "../storm_head/orientationMath.js";
import { stormSkeleton } from "./stormSkeleton.js";
import type { SkeletonBone,SkeletonTransform,SkeletonCache } from "./stormSkeleton.js";
import { sampleStormTrack } from "./stormTentacleRig.js";
import { closestTentacleDistalContact,tentacleDistance } from "./proceduralTentacleMath.js";
import { STORM_BODY_CONSTRAINT } from "./stormBodyConstraint.js";
import { GIANT_REST,quantizeGiantPose } from "./stormGiantFrame.js";
import type { GiantPose } from "./stormGiantFrame.js";
import { STORM_GIANT_RIGS } from "./stormGiantRigData.js";
import { STORM_DEVOUR_RIGS } from "./stormDevourRigData.js";
import { STORM_SEVERED_RIGS } from "./stormSeveredRigData.js";
type XYZ = [number, number, number];
type Clip = {
  animation_length: number;
  bones: Record<
    string,
    {
      rotation?: Parameters<typeof sampleStormTrack>[0];
      position?: Parameters<typeof sampleStormTrack>[0];
      scale?: Parameters<typeof sampleStormTrack>[0];
    }
  >;
};
export type GiantRig = {
  id: string;
  channel: string;
  slot: number;
  side: boolean;
  joints: string[];
  controls: {
    name: string;
    yaw: number;
    pitch: number;
    bend: XYZ;
    smack?: { yaw: number; pitch: number; bend: XYZ };
    slam?: { yaw: number; pitch: number; bend: XYZ };
    stab?: { yaw: number; pitch: number; bend: XYZ };
  }[];
  bones: SkeletonBone[];
  tip: XYZ;
  tipBone: string;
  radius: number;
  radii: number[];
  idle: Clip;
  idle55: Clip;
  damage: Record<number, Clip>;
  grab?: Clip;
  smack?: Clip;
  visibleVariants: number[];
  terminalGrip?: boolean;
  idlePhase?: number;
  attachment?: Clip;
  attachment55?: Clip;
  body?: { bone: string; bones: SkeletonBone[]; center: XYZ; axes: XYZ[] };
};
export type GiantPlayback = {
  time: number;
  weight: number;
  extra: number;
  growth?: XYZ;
  damage?: number;
  grab?: number;
  extension?: number;
  smackTime?: number;
  smackWeight?: number;
  attack?: "smack" | "slam" | "stab";
};
const rigs = [...STORM_GIANT_RIGS, ...STORM_DEVOUR_RIGS, ...STORM_SEVERED_RIGS],
  maps = rigs.map((r) => ({
    bones: new Map(r.bones.map((b) => [b.name, b])),
    controls: new Map(r.controls.map((c) => [c.name, c])),
  })),
  bodyMaps = rigs.map((r) => (r.body ? new Map(r.body.bones.map((b) => [b.name, b])) : undefined));
const fixedBones = maps.map(
  ({ bones, controls }) =>
    new Set(
      [...bones.keys()].filter((name) => {
        for (let bone = bones.get(name); bone; bone = bone.parent ? bones.get(bone.parent) : undefined)
          if (controls.has(bone.name)) return false;
        return true;
      }),
    ),
);
const localBones = maps.map(
  ({ bones, controls }) => new Set([...bones.keys()].filter((name) => !controls.has(name))),
);
const grabBones = rigs.map((rig) => new Set(rig.joints.slice(-4).filter((name) => !!rig.grab?.bones[name])));
const skeletonCaches: { key: (number | string | undefined)[]; cache: SkeletonCache }[][] = [];
const giantSkeletonCache = (
  owner: number,
  origin: Vector3,
  rotation: { x: number; y: number },
  scale: number,
  play: GiantPlayback,
) => {
  const key=[origin.x,origin.y,origin.z,rotation.x,rotation.y,scale,play.time,
      play.weight,
      play.extra,
      play.growth?.[0],
      play.growth?.[1],
      play.growth?.[2],
      play.damage,
      play.grab,
      play.extension,
      play.smackTime,
      play.smackWeight,
      play.attack,
    ],
    frames = skeletonCaches[owner] ?? (skeletonCaches[owner] = []),
    previous = frames[0];
  if (previous && key.every((value, i) => Object.is(value, previous.key[i]))) return previous.cache;
  const index = frames.findIndex(
    (frame, index) => index > 0 && key.every((value, i) => Object.is(value, frame.key[i])),
  );
  if (index >= 0) {
    const frame = frames[index];
    if (index) {
      frames.splice(index, 1);
      frames.unshift(frame);
    }
    return frame.cache;
  }
  const cache={bones:fixedBones[owner],
    matrices: new Map<string, number[]>(),
    localBones: localBones[owner],
    locals:new Map<string,number[]>(),
  };
  frames.unshift({ key, cache });
  if(frames.length>4)frames.pop();
  return cache;
};
const sampledFrames: { key: (number | string | undefined)[]; bones: Map<string, SkeletonTransform> }[][] = [];
const sampledGiantFrame = (owner: number, play: GiantPlayback) => {
  const key=[play.time,
      play.weight,
      play.extra,
      play.growth?.[0],
      play.growth?.[1],
      play.growth?.[2],
      play.damage,
      play.grab,
      play.extension,
      play.smackTime,
      play.smackWeight,
      play.attack,
    ],
    frames = sampledFrames[owner] ?? (sampledFrames[owner] = []);
  let frame = frames.find((frame) => key.every((value, i) => Object.is(value, frame.key[i])));
  if (!frame) {
    frame = { key, bones: new Map() };
    frames.unshift(frame);
    if (frames.length > 4) frames.pop();
  }
  return frame;
};
const transformGiantBone = (
  owner: number,
  name: string,
  pose: GiantPose,
  play: GiantPlayback,
  frame: ReturnType<typeof sampledGiantFrame>,
): SkeletonTransform => {
  let base = frame.bones.get(name);
  if (!base) {
    base = sampleGiantBoneTransform(owner, name, GIANT_REST, play);
    frame.bones.set(name, base);
  }
  const rig = rigs[owner],
    baseControl = maps[owner].controls.get(name);
  if (!baseControl) return base;
  const attackControl = play.attack && baseControl[play.attack],
    control = attackControl
      ? {
          yaw: baseControl.yaw + (attackControl.yaw - baseControl.yaw) * pose.bend,
          pitch: baseControl.pitch + (attackControl.pitch - baseControl.pitch) * pose.bend,
          bend: attackControl.bend,
        }
      : baseControl,
    grabWeight = play.grab ?? 0,
    distalGrab = grabBones[owner].has(name),
    weight =
      play.weight *
      (distalGrab ? 1 - grabWeight : 1) *
      (rig.side && name !== rig.joints[0] ? 1 - (play.smackWeight ?? 0) : 1),
    rotation = [...base.rotation] as XYZ;
  for (let axis = 0; axis < 3; axis++) rotation[axis] += pose.bend * control.bend[axis] * weight;
  rotation[1] += pose.yaw * control.yaw * weight;
  rotation[2] += pose.pitch * control.pitch * weight;
  return { rotation, position: base.position, scale: base.scale };
};
export const giantBoneTransform= (
  owner: number,
  name: string,
  pose: GiantPose,
  play: GiantPlayback,
): SkeletonTransform => transformGiantBone(owner, name, pose, play, sampledGiantFrame(owner, play));
const sampleGiantBoneTransform = (
  owner: number,
  name: string,
  pose: GiantPose,
  play: GiantPlayback,
): SkeletonTransform => {
  const rig = rigs[owner],
    baseControl = maps[owner].controls.get(name),
    attackControl = play.attack && baseControl?.[play.attack],
    control =
      attackControl && baseControl
        ? {
            yaw: baseControl.yaw + (attackControl.yaw - baseControl.yaw) * pose.bend,
            pitch: baseControl.pitch + (attackControl.pitch - baseControl.pitch) * pose.bend,
            bend: attackControl.bend,
          }
        : baseControl,
    grabWeight = play.grab ?? 0,
    grab = rig.grab?.bones[name],
    distalGrab = !!grab && rig.joints.indexOf(name) >= rig.joints.length - 4,
    rotation: XYZ = [0, 0, 0],
    position: XYZ = [0, 0, 0],
    scale: XYZ = [1, 1, 1];
  if (play.weight < 1)
    for (const [clip, mix] of [
      [rig.idle, 1 - play.extra],
      [rig.idle55, play.extra],
    ] as const) {
      if (mix === 0) continue;
      const b = clip.bones[name];
      if (!b) continue;
      const time = play.time % clip.animation_length;
      for (const [key, out, base] of [
        ["rotation", rotation, 0],
        ["position", position, 0],
        ["scale", scale, 1],
      ] as const) {
        const values = sampleStormTrack(b?.[key], time, [base, base, base]);
        for (let axis = 0; axis < 3; axis++)
          out[axis] += (values[axis] - base) * mix * (1 - play.weight) * (1 - grabWeight);
      }
    }
  if (rig.idlePhase !== undefined && name === rig.joints[0]) {
    rotation[1] += Math.sin((play.time * 21 * Math.PI) / 180 + rig.idlePhase) * 3 * (1 - play.weight);
    rotation[2] +=
      Math.sin((play.time * 17 * Math.PI) / 180 + rig.idlePhase + (43 * Math.PI) / 180) *
      2 *
      (1 - play.weight);
  }
  if (control) {
    const weight =
      play.weight *
      (distalGrab ? 1 - grabWeight : 1) *
      (rig.side && name !== rig.joints[0] ? 1 - (play.smackWeight ?? 0) : 1);
    for (let axis = 0; axis < 3; axis++) rotation[axis] += pose.bend * control.bend[axis] * weight;
    rotation[1] += pose.yaw * control.yaw * weight;
    rotation[2] += pose.pitch * control.pitch * weight;
  }
  if (distalGrab && grabWeight > 0) {
    const values = sampleStormTrack(grab!.rotation, 0, [0, 0, 0]);
    for (let axis = 0; axis < 3; axis++) rotation[axis] += values[axis] * grabWeight;
  }
  if (name === rig.joints[0] && !rig.side) scale[0] *= play.extension ?? 1;
  if (rig.side && rig.smack && (play.smackWeight ?? 0) > 0) {
    const bone = rig.smack.bones[name];
    for (const [key, out, base] of [
      ["rotation", rotation, 0],
      ["position", position, 0],
      ["scale", scale, 1],
    ] as const) {
      const values = sampleStormTrack(bone?.[key], play.smackTime ?? 0, [base, base, base]);
      for (let axis = 0; axis < 3; axis++) out[axis] += (values[axis] - base) * (play.smackWeight ?? 0);
    }
  }
  const damaged = rig.damage[play.damage ?? 0]?.bones[name];
  if (damaged)
    for (const [key, out, base] of [
      ["rotation", rotation, 0],
      ["position", position, 0],
      ["scale", scale, 1],
    ] as const) {
      const values = sampleStormTrack(damaged?.[key], 0, [base, base, base]);
      for (let axis = 0; axis < 3; axis++)
        if (key === "scale") out[axis] *= values[axis];
        else out[axis] += values[axis];
    }
  if (rig.attachment) {
    for (const [clip, mix] of rig.attachment55
      ? ([
          [rig.attachment, 1 - play.extra],
          [rig.attachment55, play.extra],
        ] as const)
      : ([[rig.attachment, 1]] as const)) {
      const bone = clip.bones[name];
      if (!bone || mix === 0) continue;
      for (const [key, out, base] of [
        ["rotation", rotation, 0],
        ["position", position, 0],
        ["scale", scale, 1],
      ] as const) {
        if (bone[key] === undefined) continue;
        const values = sampleStormTrack(bone[key], play.time % clip.animation_length, [base, base, base]);
        for (let axis = 0; axis < 3; axis++)
          if (key === "scale") out[axis] *= 1 + (values[axis] - 1) * mix;
          else out[axis] += values[axis] * mix;
      }
    }
    return { rotation, position, scale };
  }
  if (name === "wither_storm")
    return { rotation: [0, 0, 0], position: [20, -408, 33], scale: [1.3, 1.3, 1.3] };
  if (name === "skM0_witherstormStageC_tentaclesLower") position[1] -= 50;
  if (name === "huge_tentacles" && play.growth) {
    position[1] += 1 + 0.001 * play.growth[1];
    for (let i = 0; i < 3; i++) scale[i] *= 1 + (i === 1 ? 0.0007 : 0.001) * play.growth[i];
  }
  return { rotation, position, scale };
};
export const giantDamageStage= (health: number) =>
  health < 200
    ? 8
    : health < 300
      ? 7
      : health < 500
        ? 6
        : health < 600
          ? 5
          : health < 800
            ? 4
            : health < 850
              ? 3
              : health < 900
                ? 2
                : health < 950
                  ? 1
                  : 0;
export const giantChainVisible = (owner: number, damage: number) =>
  !rigs[owner].joints.some((name) =>
    sampleStormTrack(rigs[owner].damage[damage]?.bones[name]?.scale, 0, [1, 1, 1]).some((v) => v <= 0.001),
  );
export const GIANT_BODY_CACHE_METRICS = { builds: 0, reuses: 0 };
const sharedBodies: { key: number[]; shape: { center: Vector3; axes: Vector3[] } }[] = [];
const devourBody = (
  owner: number,
  origin: Vector3,
  rotation: { x: number; y: number },
  scale: number,
  transform: (name: string) => SkeletonTransform,
  tilt?: AttachmentFrame,
) => {
  const body = rigs[owner].body!,
    map = bodyMaps[owner]!,
    key = [origin.x, origin.y, origin.z, rotation.x, rotation.y, scale, ...body.center, ...body.axes.flat()];
  for (let bone = map.get(body.bone); bone; bone = bone.parent ? map.get(bone.parent) : undefined) {
    const t = transform(bone.name);
    key.push(...bone.pivot, ...bone.rotation, ...t.rotation, ...t.position, ...t.scale);
  }
  if (tilt)
    key.push(
      Number(tilt.active),
      tilt.pivot.x,
      tilt.pivot.y,
      tilt.pivot.z,
      ...tilt.localPivot,
      ...[tilt.basis.left, tilt.basis.up, tilt.basis.forward].flatMap((p) => [p.x, p.y, p.z]),
    );
  const previous = sharedBodies[0];
  if (previous && key.length === previous.key.length && key.every((v, i) => Object.is(v, previous.key[i]))) {
    GIANT_BODY_CACHE_METRICS.reuses++;
    return previous.shape;
  }
  const index = sharedBodies.findIndex(
    (frame, index) =>
      index > 0 && key.length === frame.key.length && key.every((v, i) => Object.is(v, frame.key[i])),
  );
  if (index >= 0) {
    GIANT_BODY_CACHE_METRICS.reuses++;
    const frame = sharedBodies[index];
    if (index) {
      sharedBodies.splice(index, 1);
      sharedBodies.unshift(frame);
    }
    return frame.shape;
  }
  const point = stormSkeleton(map, origin, rotation, scale, transform, tilt),
    center = point(body.center, body.bone),
    shape = {
      center,
      axes: body.axes.map((p) => {
        const end = point(p, body.bone);
        return { x: end.x - center.x, y: end.y - center.y, z: end.z - center.z };
      }),
    };
  GIANT_BODY_CACHE_METRICS.builds++;
  sharedBodies.unshift({ key, shape });
  if (sharedBodies.length > 4) sharedBodies.pop();
  return shape;
};
export const giantArticulation = (
  owner: number,
  origin: Vector3,
  rotation: { x: number; y: number },
  scale: number,
  pose: GiantPose,
  play: GiantPlayback,
  tilt?: AttachmentFrame,
) => {
  const rig = rigs[owner],
    map = maps[owner].bones,
    frame = sampledGiantFrame(owner, play),
    transform = (name: string) => transformGiantBone(owner, name, pose, play, frame),
    point = stormSkeleton(
      map,
      origin,
      rotation,
      scale,
      transform,
      tilt,
      giantSkeletonCache(owner, origin, rotation, scale, play),
    ),
    joints = rig.joints.map((name) => point(map.get(name)!.pivot, name)),
    tip = point(rig.tip, rig.tipBone),
    bodyPoint = point,
    bodyBone = "main_body",
    center = rig.body ? origin : bodyPoint([-924.35534, 307.15873, 871.7382], bodyBone),
    axis = (p: XYZ) => {
      const end = bodyPoint(p, bodyBone);
      return { x: end.x - center.x, y: end.y - center.y, z: end.z - center.z };
    };
  return {
    body: rig.body
      ? devourBody(owner, origin, rotation, scale, transform, tilt)
      : {
          center,
          axes: [
            [-716.35534, 307.15873, 871.7382],
            [-924.35534, 499.15873, 871.7382],
            [-924.35534, 307.15873, 1055.7382],
          ].map((p) => axis(p as XYZ)),
        },
    points: [...joints, tip],
    joints,
    root: joints[0],
    tip,
    grip: rig.terminalGrip ? tip : joints[joints.length - 3],
  };
};
export const giantSelfPenalty = (points: Vector3[], radius: number) => {
  let penalty=0;for(let i=4; i < points.length; i++)
    for (let j = 1; j < i - 2; j++) {
      const p = points[i],
        a = points[j - 1],
        b = points[j],
        dx = b.x - a.x,
        dy = b.y - a.y,
        dz = b.z - a.z,
        length = dx * dx + dy * dy + dz * dz,
        t = length
          ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy + (p.z - a.z) * dz) / length))
          : 0;
      penalty = Math.max(
        penalty,
        radius * 0.6 - Math.hypot(p.x - a.x - dx * t, p.y - a.y - dy * t, p.z - a.z - dz * t),
      );
    }
  return Math.max(0, penalty);
};
const giantClearances = new WeakMap<object, number[]>();
const giantClearance = (chain: ReturnType<typeof giantArticulation>) => {
  const cached=giantClearances.get(chain);
  if (cached) return cached;
  const {center,axes}=chain.body,
    inverse = axes.map((a) => 1 / (a.x * a.x + a.y * a.y + a.z * a.z) / STORM_BODY_CONSTRAINT.coreScale),
    values: number[] = [],
    a = [0, 0, 0],
    d = [0, 0, 0];
  for (let i = 1; i < chain.points.length; i++) {
    const from = chain.points[i - 1],
      to = chain.points[i];
    for (let k = 0; k < 3; k++) {
      const axis = axes[k];
      a[k] =
        ((from.x - center.x) * axis.x + (from.y - center.y) * axis.y + (from.z - center.z) * axis.z) *
        inverse[k];
      d[k] = ((to.x - from.x) * axis.x + (to.y - from.y) * axis.y + (to.z - from.z) * axis.z) * inverse[k];
    }
    const length = d[0] * d[0] + d[1] * d[1] + d[2] * d[2],
      t = length ? Math.max(0, Math.min(1, -(a[0] * d[0] + a[1] * d[1] + a[2] * d[2]) / length)) : 0;
    values.push(Math.hypot(a[0] + d[0] * t, a[1] + d[1] * t, a[2] + d[2] * t) - 1);
  }
  giantClearances.set(chain, values);
  return values;
};
export const giantBodyPenalty = (
  chain: ReturnType<typeof giantArticulation>,
  authored: ReturnType<typeof giantArticulation>,
) => {
  if (!STORM_BODY_CONSTRAINT.enabled) return 0;
  const current = giantClearance(chain),
    base = giantClearance(authored);
  let penalty = 0;
  for (let i = 0; i < current.length; i++)
    penalty = Math.max(penalty, Math.min(0, base[i]) - current[i] - STORM_BODY_CONSTRAINT.tolerance);
  return Math.max(0, penalty);
};
export const solveGiantSteps = function* (
  owner: number,
  target: Vector3,
  current: GiantPose,
  evaluate: (p: GiantPose) => ReturnType<typeof giantArticulation>,
  tipOnly = true,
  steps: readonly number[] = [24, 12, 6, 3, 360 / 126],
  bend?: number,
) {
  const rig = rigs[owner],
    rest = evaluate(GIANT_REST),
    radius = rig.radius,
    cache = new Map<number, { score: number; error: number; valid: boolean }>();
  let evaluations = 0,
    iterations = 0;
  const restSelf = rig.side ? giantSelfPenalty(rest.points, radius) : 0,
    movementCost = (pose: GiantPose) =>
      (Math.abs(pose.yaw - current.yaw) + Math.abs(pose.pitch - current.pitch)) * 0.01 +
      Math.abs(pose.bend - current.bend) * (rig.terminalGrip ? 5 : 2);
  const score = function* (pose: GiantPose) {
    const key =
        Math.round((pose.yaw * 126) / 360 + 63) +
        Math.round((pose.pitch * 126) / 360 + 63) * 128 +
        Math.round(pose.bend * 6) * 16384,
      prior = cache.get(key);
    if (prior) return prior;
    yield;
    const chain = evaluate(pose);
    evaluations++;
    const error =
        tipOnly || rig.terminalGrip
          ? tentacleDistance(chain.tip, target)
          : closestTentacleDistalContact(chain.points, target, Math.max(2, chain.points.length - 5)).distance,
      penalty =
        giantBodyPenalty(chain, rest) + Math.max(0, giantSelfPenalty(chain.points, radius) - restSelf),
      valid = Number.isFinite(error + penalty) && penalty <= 0.01,
      value = {
        error: Number.isFinite(error) ? error : Infinity,
        valid,
        score: valid
          ? error +
            (Math.abs(pose.yaw - current.yaw) + Math.abs(pose.pitch - current.pitch)) * 0.01 +
            Math.abs(pose.bend - current.bend) * (rig.terminalGrip ? 5 : 2)
          : Infinity,
      };
    cache.set(key, value);
    return value;
  };
  const improve = function* (start: GiantPose, search: readonly number[]) {
    let pose = start,
      best = yield* score(pose);
    for (const step of search) {
      iterations++;
      for (const key of ["yaw", "pitch"] as const)
        for (const sign of [-1, 1]) {
          const next = quantizeGiantPose({ ...pose, [key]: pose[key] + step * sign }, rig.side);
          if (movementCost(next) >= best.score - 0.01) continue;
          const value = yield* score(next);
          if (value.score < best.score - 0.01) {
            pose = next;
            best = value;
          }
        }
    }
    return { pose, best };
  };
  let seed = quantizeGiantPose({ ...current, bend: bend ?? current.bend }, rig.side);
  if (rig.side && steps[0] >= 24 && (yield* score(seed)).error > 60) {
    let best = yield* score(seed);
    for (const yaw of [-90, -45, 0, 45, 90])
      for (const pitch of [-90, -45, 0, 45, 90]) {
        const next = quantizeGiantPose({ ...seed, yaw, pitch }, true),
          value = yield* score(next);
        if (value.score < best.score - 0.01) {
          seed = next;
          best = value;
        }
      }
  }
  let result = yield* improve(seed, bend === undefined ? steps.slice(0, 2) : steps);
  if (bend === undefined) {
    for (const b of rig.side ? [0, 1] : [0, 1 / 6, 1 / 3, 1 / 2, 2 / 3, 5 / 6, 1]) {
      if (Math.abs(b - current.bend) * (rig.terminalGrip ? 5 : 2) >= result.best.score - 0.01) continue;
      const next = yield* improve(
        quantizeGiantPose({ ...current, bend: b }, rig.side),
        rig.terminalGrip ? steps : steps.slice(0, 2),
      );
      if (next.best.score < result.best.score - 0.01) result = next;
    }
    result = yield* improve(result.pose, steps.slice(2));
  }
  return {
    pose: result.best.valid ? result.pose : quantizeGiantPose(current, rig.side),
    error: result.best.error,
    score: result.best.score,
    valid: result.best.valid,
    evaluations,
    iterations,
  };
};
export const solveGiant= (...args: Parameters<typeof solveGiantSteps>) => {
  const search = solveGiantSteps(...args);
  let step = search.next();
  while (!step.done) step = search.next();
  return step.value;
};
