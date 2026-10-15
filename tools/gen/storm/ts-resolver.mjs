export async function resolve(specifier, context, nextResolve) {
  if (specifier.startsWith("@minecraft/")) {
    return {
      shortCircuit: true,
      url: "data:text/javascript,export const world={};export const system={};export const Player={};export const InputButton={};export const ButtonState={};export class Vector3{};export default {};"
    };
  }
  try {
    return await nextResolve(specifier, context);
  } catch (err) {
    if (specifier.endsWith(".js") && (specifier.startsWith("./") || specifier.startsWith("../") || specifier.startsWith("/"))) {
      const tsSpec = specifier.slice(0, -3) + ".ts";
      try {
        return await nextResolve(tsSpec, context);
      } catch {}
    }
    throw err;
  }
}
