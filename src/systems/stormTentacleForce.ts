import type { Entity } from "@minecraft/server";
type Handler = (kind: "smack" | "slam" | "stab", token: string, source: Entity | undefined) => boolean;
let giantHandler: Handler | undefined;
export const registerGiantTentacleForce = (handler: Handler) => {
  giantHandler = handler;
};
export const routeGiantTentacleForce: Handler = (kind, token, source) =>
  giantHandler?.(kind, token, source) ?? false;
type Control = (message: string, source: Entity | undefined) => void;
let giantControl: Control | undefined;
export const registerGiantTentacleControl = (handler: Control) => {
  giantControl = handler;
};
export const routeGiantTentacleControl: Control = (message, source) => giantControl?.(message, source);
