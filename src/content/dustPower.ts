export type DustInput = { power: number; wire: boolean; source: boolean };
export const dustPower = (inputs: readonly DustInput[]): number =>
  Math.max(
    0,
    ...inputs.map((input) => Math.max(0, Math.min(15, input.power) - (input.wire || !input.source ? 1 : 0))),
  );
