const stormPlayers = new Set<string>();
export const setStormFogPriority = (id: string, active: boolean): void => {
  if (active) stormPlayers.add(id);
  else stormPlayers.delete(id);
};
export const hasStormFogPriority = (id: string): boolean => stormPlayers.has(id);
