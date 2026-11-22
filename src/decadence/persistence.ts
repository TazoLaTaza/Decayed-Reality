import {DECADENCE_CONFIG as C} from "./config.js";
import type {DecadenceNetwork} from "./network.js";
export interface PropertyStore {
  get: (key: string) => unknown;
  set: (key: string, value: string) => void;
}
type SaveManifest = { version: 1; bank: 0 | 1; parts: number; hash: number; length: number };
export const decadenceHash = (text: string): number => {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
  return hash >>> 0;
};
const HEAD = "decayed:decadence_head",
  BACKUP = "decayed:decadence_backup";
export class DecadencePersistence {
  blocked = false;
  hasCommitted = false;
  warning = "";
  private bank: 0 | 1 = 0;
  private pending: { manifest: SaveManifest; parts: string[]; cursor: number; previous?: string } | undefined;
  constructor(
    private readonly store: PropertyStore,
    private readonly network: DecadenceNetwork,
  ) {}
  load = (): void => {
    const head = this.store.get(HEAD);
    if (head === undefined) return;
    const load = (raw: unknown): void => {
      if (typeof raw !== "string") throw new Error("Malformed Decadence manifest.");
      const m = JSON.parse(raw) as SaveManifest;
      if (
        m.version !== 1 ||
        ![0, 1].includes(m.bank) ||
        !Number.isInteger(m.parts) ||
        m.parts < 1 ||
        m.parts > C.maxSaveParts ||
        !Number.isInteger(m.length) ||
        m.length < 1 ||
        m.length > C.maxSaveChars ||
        !Number.isInteger(m.hash)
      )
        throw new Error("Unsupported or malformed Decadence manifest.");
      let text = "";
      for (let i = 0; i < m.parts; i++) {
        const part = this.store.get(`decayed:decadence_${m.bank}_${i}`);
        if (typeof part !== "string" || part.length > C.savePartChars)
          throw new Error("Missing Decadence save part.");
        text += part;
      }
      if (text.length !== m.length || decadenceHash(text) !== m.hash)
        throw new Error("Decadence save integrity failure.");
      const parked = this.network.restoreCompatible(text);
      if (parked)
        this.warning = "Recovered legacy active-front overflow: " + parked + " fronts retained as dormant.";
      this.bank = m.bank;
      this.hasCommitted = true;
    };
    try {
      load(head);
    } catch (error) {
      this.warning = String(error);
      if (this.warning.includes("Unsupported")) {
        this.blocked = true;
        throw error;
      }
      try {
        load(this.store.get(BACKUP));
        this.warning += " Recovered previous committed save.";
      } catch {
        this.blocked = true;
        throw new Error(this.warning + " Writes disabled; saved data retained.");
      }
    }
  };
  step = (): void => {
    if (this.blocked) return;
    if (!this.pending) {
      if (!this.network.dirty) return;
      const text = JSON.stringify(this.network.snapshot());
      if (text.length > C.maxSaveChars) throw new Error("Decadence save exceeds configured cap.");
      const parts: string[] = [];
      for (let i = 0; i < text.length; i += C.savePartChars) parts.push(text.slice(i, i + C.savePartChars));
      if (parts.length > C.maxSaveParts) throw new Error("Too many Decadence save parts.");
      const bank = this.bank === 0 ? 1 : 0,
        previous = this.store.get(HEAD);
      this.pending = {
        manifest: { version: 1, bank, parts: parts.length, hash: decadenceHash(text), length: text.length },
        parts,
        cursor: 0,
        previous: typeof previous === "string" ? previous : undefined,
      };
      this.network.dirty = false;
    }
    const pending = this.pending;
    try {
      if (pending.cursor < pending.parts.length) {
        this.store.set(
          `decayed:decadence_${pending.manifest.bank}_${pending.cursor}`,
          pending.parts[pending.cursor],
        );
        pending.cursor++;
        return;
      }
      if (pending.previous) this.store.set(BACKUP, pending.previous);
      this.store.set(HEAD, JSON.stringify(pending.manifest));
      this.bank = pending.manifest.bank;
      this.pending = undefined;
      this.hasCommitted = true;
    } catch (error) {
      this.network.dirty = true;
      this.pending = undefined;
      throw error;
    }
  };
  get saving(): boolean {
    return !!this.pending;
  }
}
