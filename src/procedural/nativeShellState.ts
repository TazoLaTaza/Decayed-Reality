export type ShellForm = "destroyer" | "devour";
export type ShellLayout = {
  reference: number;
  capacityPoints: number;
  cap: number;
  regions: number;
  stageCounts: readonly number[];
};
export type ShellState = {
  front: number;
  from: number;
  goal: number;
  stretchFrom: number;
  stretchGoal: number;
  wave: number;
  epoch: number;
  hyper: number;
  morph: number;
};
export const shellSeed = (id: string) => {
  let hash = 2166136261;
  for (let i = 0; i < id.length; i++) hash = Math.imul(hash ^ id.charCodeAt(i), 16777619);
  return ((hash >>> 0) % 65535) + 1;
};
export const shellTarget = (raw: number, layout: ShellLayout) => {
  if (!Number.isFinite(raw) || raw < 0) throw new Error("Invalid native shell points");
  const points = Math.min(2147483647, Math.floor(raw)),
    [a, b, c] = layout.stageCounts,
    front =
      points <= layout.reference
        ? a * Math.sqrt(points / layout.reference)
        : points <= 20000
          ? a + ((b - a) * (points - layout.reference)) / (20000 - layout.reference)
          : b + (c - b) * Math.min(1, (points - 20000) / Math.max(1, layout.capacityPoints - 20000)),
    gain = Math.max(1, (points / layout.reference) ** (1 / 6) / layout.cap),
    stretch = gain > 1 ? Math.min(0.12, 0.06 * Math.log2(gain)) : 0;
  return { points, front, gain, stretch };
};
export const initialShellState = (): ShellState => ({
  front: 0,
  from: 1,
  goal: 1,
  stretchFrom: 0,
  stretchGoal: 0,
  wave: 14,
  epoch: 0,
  hyper: 0,
  morph: 0,
});
export const advanceShell = (
  state: ShellState,
  raw: number,
  layout: ShellLayout,
  seconds: number,
  paused = false,
) => {
  if (!Number.isFinite(seconds) || seconds < 0 || seconds > 0.5)
    throw new Error("Invalid native shell cadence");
  const target = shellTarget(raw, layout);
  if (paused) return target;
  const move = (layout.regions / 8) * seconds;
  state.front += Math.sign(target.front - state.front) * Math.min(move, Math.abs(target.front - state.front));
  const morph = Math.log2(1 + target.points / layout.reference);
  state.morph += Math.sign(morph - state.morph) * Math.min(0.5 * seconds, Math.abs(morph - state.morph));
  if (state.wave < 14) state.wave = Math.min(14, state.wave + seconds);
  if (state.wave >= 14) {
    state.from = state.goal;
    state.stretchFrom = state.stretchGoal;
    const goal = state.front >= layout.regions - 1e-6 ? target.gain : 1,
      stretch = state.front >= layout.regions - 1e-6 ? target.stretch : 0;
    if (Math.abs(goal - state.from) > 1e-9 || Math.abs(stretch - state.stretchFrom) > 1e-9) {
      state.goal = goal > state.from ? Math.min(goal, state.from * 1.5) : Math.max(goal, state.from / 1.5);
      state.stretchGoal = stretch;
      state.wave = 0;
      state.epoch = (state.epoch + 1) % 16777216;
    }
  }
  state.hyper = Math.max(
    0,
    Math.min(1, state.hyper + ((state.front >= layout.regions - 1e-6 ? 1 : -1) * seconds) / 4),
  );
  return target;
};
export const shellPhase = (
  skin: number,
  variant: number,
  cycle: unknown,
  phase: unknown,
  active: unknown,
  catalyst: unknown,
  chested: boolean,
  alive: boolean,
): ShellForm | undefined =>
  !active || catalyst || chested || !alive
    ? undefined
    : skin === 1 && variant === 12 && cycle === "destroyer" && phase === "phase5_5"
      ? "destroyer"
      : skin === 3 && variant === 22 && cycle === "devour" && phase === "phase_devour"
        ? "devour"
        : undefined;
