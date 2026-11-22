import type {Player} from "@minecraft/server";
const effects = [
  { id: "wither", amplifier: 0 },
  { id: "speed", amplifier: 0 },
  { id: "regeneration", amplifier: 2 },
] as const;
export const applyTwistedMushroomEffect = (
  itemId: string,
  consumer: Pick<Player, "addEffect">,
  random = Math.random,
): void => {
  if (itemId !== "decayed:twisted_withered_mushroom") return;
  const effect = effects[Math.floor(random() * effects.length)];
  consumer.addEffect(effect.id, 200, { amplifier: effect.amplifier });
};
