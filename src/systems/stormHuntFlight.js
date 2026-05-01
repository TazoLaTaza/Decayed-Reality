const TAU = Math.PI * 2;

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

export const FLIGHT_STYLE_DEFAULTS = {
  motionStyleIntensity: 2,
  verticalBreathAmp: 2.8,
  horizontalSwayAmp: 0.244,
  wobbleSpeed: 0.051,
  randomOffsetStrength: 0.1,
  randomOffsetLerp: 0.06,
};

export function sampleFlightOffsets(state, tick, style = FLIGHT_STYLE_DEFAULTS) {
  const s = {
    motionStyleIntensity: clamp(Number(style.motionStyleIntensity ?? 1), 0.2, 3),
    verticalBreathAmp: clamp(Number(style.verticalBreathAmp ?? 2.8), 0, 12),
    horizontalSwayAmp: clamp(Number(style.horizontalSwayAmp ?? 0.24), 0, 2),
    wobbleSpeed: clamp(Number(style.wobbleSpeed ?? 0.021), 0.001, 0.2),
    randomOffsetStrength: clamp(Number(style.randomOffsetStrength ?? 0.1), 0, 2),
    randomOffsetLerp: clamp(Number(style.randomOffsetLerp ?? 0.06), 0.005, 1),
  };
  const intensity = s.motionStyleIntensity;
  const t = tick * s.wobbleSpeed;
  const phaseA = state.seedA * TAU;
  const phaseB = state.seedB * TAU;
  const breath = Math.sin(t + phaseA) * s.verticalBreathAmp * intensity;
  const swayX = Math.cos(t * 1.13 + phaseA * 0.7) * s.horizontalSwayAmp * intensity;
  const swayZ = Math.sin(t * 0.97 + phaseB * 0.8) * s.horizontalSwayAmp * intensity;
  const targetRX = Math.sin(t * 0.73 + phaseB * 0.5) * s.randomOffsetStrength * intensity;
  const targetRZ = Math.cos(t * 0.67 + phaseA * 0.5) * s.randomOffsetStrength * intensity;
  state.randOffsetX = (state.randOffsetX ?? 0) + (targetRX - (state.randOffsetX ?? 0)) * s.randomOffsetLerp;
  state.randOffsetZ = (state.randOffsetZ ?? 0) + (targetRZ - (state.randOffsetZ ?? 0)) * s.randomOffsetLerp;
  return {
    vertical: breath,
    swayX,
    swayZ,
    randomX: state.randOffsetX ?? 0,
    randomZ: state.randOffsetZ ?? 0,
  };
}
