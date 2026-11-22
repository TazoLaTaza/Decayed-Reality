export const stormTentacleVictims = new Map<string, string>();
export const stormTentacleMobClaims = new Map<string, Map<string, string>>();
const owners = new Map<string, (id: string) => boolean>();
export const registerStormTentacleReservation = (key: string, valid?: (id: string) => boolean) => {
  if (valid) owners.set(key, valid);
  else owners.delete(key);
};
export const stormTentacleClaimed = (claims: Map<string, string> | undefined, id: string, key: string) => {
  const other = claims?.get(id);
  if (!other || other === key) return false;
  if (!owners.get(other)?.(id)) {
    claims!.delete(id);
    return false;
  }
  return true;
};
