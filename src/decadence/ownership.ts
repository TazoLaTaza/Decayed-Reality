import {validProvenance} from "./provenance.js";
import type {Provenance} from "./provenance.js";
import type {Position} from "./network.js";
import {DECADENCE_CONFIG as C,DECADENCE_STARTER} from "./config.js";
import {isDecadenceCorruptionBlock} from "./palette.js";
export type OwnershipPage = { types: string[]; spans: number[] };
export type OwnedCell = { key: string; index: number; owner: number; type: string; kind: number; pos: Position; dimension: string };
export interface OwnershipStore { get: (key: string) => unknown; set: (key: string, value: string | undefined) => void; keys: () => string[]; }
const PREFIX = "decayed:decadence_owned_", MAX_PAGES = 16384, MAX_CHARS = 24000;
const REGISTRY = "decayed:decadence_owners_v1";
const validOwnedType = (type: string) => type === DECADENCE_STARTER || isDecadenceCorruptionBlock(type);
export type CorruptionOwner = Provenance & { expired?: true; automatic?: true; id: number; dimension: string; origin: Position };
const validPosition = (p: Position): boolean => !!p && [p.x, p.y, p.z].every(Number.isSafeInteger) && Math.abs(p.x) <= 30000000 && Math.abs(p.z) <= 30000000 && p.y >= -2048 && p.y < 2048;
const validDimension = (dimension: string): boolean => typeof dimension === "string" && /^[a-zA-Z0-9_:.-]{1,128}$/.test(dimension);
const address = (dimension: string, p: Position) => ({ key: dimension + "|" + Math.floor(p.x / 16) + "," + p.y + "," + Math.floor(p.z / 16), index: ((p.z % 16 + 16) % 16) * 16 + (p.x % 16 + 16) % 16 });
const decode = (key: string, index: number): { dimension: string; pos: Position } => { const split = key.lastIndexOf("|"), [x, y, z] = key.slice(split + 1).split(",").map(Number); return { dimension: key.slice(0, split), pos: { x: x * 16 + index % 16, y, z: z * 16 + Math.floor(index / 16) } } };
export class CorruptionOwnership {
  readonly pages = new Map<string, OwnershipPage>();
  readonly dirty = new Set<string>();
  private readonly dirtyOwners = new Map<number, Set<string>>();
  readonly owners = new Map<number, Set<string>>();
  readonly counts = new Map<number, number>();
  readonly countsByKind = [0, 0, 0, 0, 0, 0];
  readonly registrations = new Map<number, CorruptionOwner>();
  private readonly kindPages = new Map<number, Map<number, Set<string>>>();
  nextOwner = 1;
  registryLoaded = false;
  private loadKeys: string[] = [];
  private loadCursor = 0;
  blocked = false;
  constructor(private readonly store?: OwnershipStore) { }
  beginLoad = (): void => { const raw = this.store?.get(REGISTRY); if (raw !== undefined) { if (typeof raw !== "string" || raw.length > MAX_CHARS) throw new Error("Malformed Decadence owner registry."); const registry = JSON.parse(raw) as { next: number; owners: CorruptionOwner[] }; if (!Number.isSafeInteger(registry.next) || registry.next < 1 || !Array.isArray(registry.owners) || registry.owners.length > C.maxStoredColonies) throw new Error("Malformed Decadence owner registry."); for (const owner of registry.owners) { if (owner.expired !== undefined && owner.expired !== true || !validProvenance(owner) || owner.automatic !== undefined && owner.automatic !== true || !Number.isSafeInteger(owner.id) || owner.id < 1 || owner.id >= registry.next || this.registrations.has(owner.id) || !validDimension(owner.dimension) || !validPosition(owner.origin)) throw new Error("Malformed Decadence owner registration."); this.registrations.set(owner.id, owner) } this.nextOwner = registry.next; this.registryLoaded = true } this.loadKeys = this.store?.keys().filter(k => k.startsWith(PREFIX)) ?? []; if (this.loadKeys.length > MAX_PAGES) throw new Error("Decadence ownership page limit exceeded."); this.loadCursor = 0 };
  loadStep = (): boolean => { if (this.loadCursor >= this.loadKeys.length) return true; const property = this.loadKeys[this.loadCursor++], key = property.slice(PREFIX.length), raw = this.store!.get(property); if (typeof raw !== "string" || raw.length > MAX_CHARS) throw new Error("Malformed Decadence ownership page."); const page = JSON.parse(raw) as OwnershipPage; this.validate(key, page); this.pages.set(key, page); for (let i = 0; i < page.spans.length; i += 5)this.index(key, page.spans[i + 2], page.spans[i + 1] - page.spans[i] + 1, page.spans[i + 4]); return this.loadCursor >= this.loadKeys.length };
  private validate = (key: string, page: OwnershipPage): void => {
    if (!/^[a-zA-Z0-9_:.-]{1,128}\|-?\d+,-?\d+,-?\d+$/.test(key) || !validPosition(decode(key, 0).pos) || !validPosition(decode(key, 255).pos) || !page || !Array.isArray(page.types) || page.types.length > 256 || page.types.some(t => typeof t !== "string" || !validOwnedType(t)) || !Array.isArray(page.spans) || page.spans.length % 5 || page.spans.length > 1280) throw new Error("Malformed Decadence ownership page.");
    let end = -1; for (let i = 0; i < page.spans.length; i += 5) { const [a, b, owner, type, kind] = page.spans.slice(i, i + 5); if (![a, b, owner, type, kind].every(Number.isSafeInteger) || a <= end || a < 0 || b < a || b > 255 || owner < 1 || type < 0 || type >= page.types.length || kind < 0 || kind > 5 || page.types[type] === DECADENCE_STARTER && kind !== 4) throw new Error("Malformed Decadence ownership span."); end = b }
  };
  private saveRegistry = (): void => { const text = JSON.stringify({ next: this.nextOwner, owners: [...this.registrations.values()] }); if (text.length > MAX_CHARS) throw Error("Decadence owner registry exceeds save limit."); this.store?.set(REGISTRY, text) };
  registerOwners = (owners: readonly CorruptionOwner[]): void => {
    const additions = new Map<number, CorruptionOwner>();
    for (const owner of owners) { const previous = this.registrations.get(owner.id) ?? additions.get(owner.id); if (previous) { if (previous.storm !== owner.storm || JSON.stringify(previous.territory) !== JSON.stringify(owner.territory) || previous.automatic !== owner.automatic || previous.dimension !== owner.dimension || JSON.stringify(previous.origin) !== JSON.stringify(owner.origin)) throw new Error("Conflicting Decadence owner registration."); continue } if (owner.expired !== undefined && owner.expired !== true || !validProvenance(owner) || owner.automatic !== undefined && owner.automatic !== true || !Number.isSafeInteger(owner.id) || owner.id < 1 || !validDimension(owner.dimension) || !validPosition(owner.origin) || this.registrations.size + additions.size >= C.maxStoredColonies) throw new Error("Invalid Decadence owner registration."); additions.set(owner.id, { ...owner, origin: { ...owner.origin } }) }
    if (!additions.size) return; const oldNext = this.nextOwner; for (const owner of additions.values()) { this.registrations.set(owner.id, owner); this.nextOwner = Math.max(this.nextOwner, owner.id + 1) } try { this.saveRegistry() } catch (error) { for (const id of additions.keys()) this.registrations.delete(id); this.nextOwner = oldNext; throw error }
  };
  raiseStormGrowth = (storm: string, growth: number): boolean => { if (!Number.isInteger(growth) || growth < 1 || growth > 4) throw Error("Invalid Storm coverage growth."); const changed: [CorruptionOwner, number][] = []; for (const owner of this.registrations.values()) if (owner.storm === storm && owner.territory && !owner.reclaiming && owner.territory.growth < growth) { changed.push([owner, owner.territory.growth]); owner.territory.growth = growth } if (!changed.length) return false; try { this.saveRegistry() } catch (error) { for (const [owner, previous] of changed) owner.territory!.growth = previous; throw error } return true };
  reclaimStorm = (storm: string): void => { const changed: CorruptionOwner[] = []; for (const owner of this.registrations.values()) if (owner.storm === storm && !owner.reclaiming) { changed.push(owner); owner.reclaiming = true } if (!changed.length) return; try { this.saveRegistry() } catch (error) { for (const owner of changed) delete owner.reclaiming; throw error } };
  registerOwner = (owner: CorruptionOwner): void => this.registerOwners([owner]);
  expireOwner = (id: number): void => { const owner = this.registrations.get(id); if (!owner || owner.expired) return; owner.expired = true; try { this.saveRegistry() } catch (error) { delete owner.expired; throw error } };
  forgetPage = (id: number): boolean => {
    const key = this.owners.get(id)?.values().next().value; if (key === undefined || this.dirty.size >= 8 && !this.dirty.has(key)) return false; const page = this.pages.get(key)!;
    for (let i = page.spans.length - 5; i >= 0; i -= 5)if (page.spans[i + 2] === id) { const count = page.spans[i + 1] - page.spans[i] + 1; this.counts.set(id, (this.counts.get(id) ?? 0) - count); this.countsByKind[page.spans[i + 4]] -= count; page.spans.splice(i, 5) }
    this.owners.get(id)!.delete(key); for (const pages of this.kindPages.get(id)?.values() ?? []) pages.delete(key); if (!page.spans.length) this.pages.delete(key); this.markDirty(key, id); return true;
  };
  retireOwner = (id: number): void => { const previous = this.registrations.get(id); if (!previous) return; this.registrations.delete(id); try { this.saveRegistry(); if (!this.counts.get(id)) { this.counts.delete(id); this.owners.delete(id); this.kindPages.delete(id) } } catch (error) { this.registrations.set(id, previous); throw error } };
  private index = (key: string, owner: number, amount: number, kind: number): void => { let keys = this.owners.get(owner); if (!keys) { keys = new Set(); this.owners.set(owner, keys) } keys.add(key); this.counts.set(owner, (this.counts.get(owner) ?? 0) + amount); this.countsByKind[kind] += amount; let kinds = this.kindPages.get(owner); if (!kinds) { kinds = new Map(); this.kindPages.set(owner, kinds) } let pages = kinds.get(kind); if (!pages) { pages = new Set(); kinds.set(kind, pages) } pages.add(key) };
  keysOfKind = (owner: number, kind: number): ReadonlySet<string> => this.kindPages.get(owner)?.get(kind) ?? new Set<string>();
  ownersOfKind = (kind: number): number[] => [...this.kindPages].filter(([, kinds]) => kinds.get(kind)?.size).map(([owner]) => owner);
  private markDirty = (key: string, owner: number): void => { this.dirty.add(key); const keys = this.dirtyOwners.get(owner) ?? new Set<string>(); keys.add(key); this.dirtyOwners.set(owner, keys) };
  hasPending = (owner: number): boolean => (this.dirtyOwners.get(owner)?.size ?? 0) > 0;
  canClaim = (dimension: string, pos: Position): boolean => { const { key } = address(dimension, pos); return !this.blocked && (this.pages.has(key) || this.pages.size < MAX_PAGES) && (this.dirty.has(key) || this.dirty.size < 8) };
  canClaimAll = (dimension: string, positions: readonly Position[]): boolean => {
    if (this.blocked) return false;
    const keys = new Set(positions.map(pos => address(dimension, pos).key)); let pages = this.pages.size, dirty = this.dirty.size;
    for (const key of keys) { if (!this.pages.has(key)) pages++; if (!this.dirty.has(key)) dirty++; }
    return pages <= MAX_PAGES && dirty <= 8;
  };
  get = (dimension: string, pos: Position): OwnedCell | undefined => { const { key, index } = address(dimension, pos), page = this.pages.get(key); if (!page) return; for (let i = 0; i < page.spans.length; i += 5) { if (page.spans[i] > index) break; if (page.spans[i + 1] >= index) return { key, index, owner: page.spans[i + 2], type: page.types[page.spans[i + 3]], kind: page.spans[i + 4], pos, dimension } } };
  claim = (dimension: string, pos: Position, owner: number, type: string, kind = 0): boolean => {
    if (!Number.isSafeInteger(owner) || owner < 1 || !validDimension(dimension) || !validPosition(pos) || (!validOwnedType(type) || type === DECADENCE_STARTER && kind !== 4) || !Number.isInteger(kind) || kind < 0 || kind > 5 || !this.canClaim(dimension, pos) || this.get(dimension, pos)) return false;
    const { key, index } = address(dimension, pos), page = this.pages.get(key) ?? { types: [], spans: [] }; let typeIndex = page.types.indexOf(type); if (typeIndex < 0) { typeIndex = page.types.length; page.types.push(type) }
    let at = 0; while (at < page.spans.length && page.spans[at] < index) at += 5; page.spans.splice(at, 0, index, index, owner, typeIndex, kind);
    for (let i = Math.max(0, at - 5); i + 5 < page.spans.length;) { if (page.spans[i + 1] + 1 === page.spans[i + 5] && page.spans[i + 2] === page.spans[i + 7] && page.spans[i + 3] === page.spans[i + 8] && page.spans[i + 4] === page.spans[i + 9]) { page.spans[i + 1] = page.spans[i + 6]; page.spans.splice(i + 5, 5) } else i += 5 }
    this.pages.set(key, page); this.index(key, owner, 1, kind); this.markDirty(key, owner); return true;
  };
  release = (dimension: string, pos: Position): boolean => {
    const owned = this.get(dimension, pos); if (!owned) return false; const page = this.pages.get(owned.key)!;
    for (let i = 0; i < page.spans.length; i += 5)if (page.spans[i] <= owned.index && page.spans[i + 1] >= owned.index) { const [start, end, owner, type, kind] = page.spans.slice(i, i + 5), replacement: number[] = []; if (start < owned.index) replacement.push(start, owned.index - 1, owner, type, kind); if (end > owned.index) replacement.push(owned.index + 1, end, owner, type, kind); page.spans.splice(i, 5, ...replacement); break }
    this.counts.set(owned.owner, (this.counts.get(owned.owner) ?? 1) - 1); this.countsByKind[owned.kind]--; if (!page.spans.some((n, i) => i % 5 === 2 && n === owned.owner)) this.owners.get(owned.owner)?.delete(owned.key);
    const kinds = this.kindPages.get(owned.owner), kindKeys = kinds?.get(owned.kind); if (!page.spans.some((n, i) => i % 5 === 2 && n === owned.owner && page.spans[i + 2] === owned.kind)) kindKeys?.delete(owned.key); if (!kindKeys?.size) kinds?.delete(owned.kind); if (!kinds?.size) this.kindPages.delete(owned.owner);
    if (!page.spans.length) this.pages.delete(owned.key); this.markDirty(owned.key, owned.owner); return true;
  };
  first = (key: string, owner: number, kind?: number): OwnedCell | undefined => { const page = this.pages.get(key); if (!page) return; let best = -1; for (let i = 0; i < page.spans.length; i += 5)if (page.spans[i + 2] === owner && (kind === undefined || page.spans[i + 4] === kind) && (best < 0 || page.spans[i + 4] < page.spans[best + 4])) best = i; if (best < 0) return; const index = page.spans[best], decoded = decode(key, index); return { key, index, owner, type: page.types[page.spans[best + 3]], kind: page.spans[best + 4], ...decoded } };
  cells = (owner: number): OwnedCell[] => { const cells: OwnedCell[] = []; for (const key of this.owners.get(owner) ?? []) { const page = this.pages.get(key)!; for (let i = 0; i < page.spans.length; i += 5)if (page.spans[i + 2] === owner) for (let index = page.spans[i]; index <= page.spans[i + 1]; index++)cells.push({ key, index, owner, type: page.types[page.spans[i + 3]], kind: page.spans[i + 4], ...decode(key, index) }); } return cells; };
  cleanupKeys = (owner: number, origin: Position): string[] => [...(this.owners.get(owner) ?? [])].sort((a, b) => { const p = decode(a, 136).pos, q = decode(b, 136).pos; return Math.hypot(q.x - origin.x, q.z - origin.z) - Math.hypot(p.x - origin.x, p.z - origin.z) });
  pageDistance = (key: string, origin: Position): number => { const p = decode(key, 136).pos; return Math.floor(Math.hypot(p.x - origin.x, p.z - origin.z) / 16) };
  flush = (): boolean => { const key = this.dirty.values().next().value; if (key === undefined) return false; const page = this.pages.get(key), text = page ? JSON.stringify(page) : undefined; if (text && text.length > MAX_CHARS) { this.blocked = true; throw new Error("Decadence ownership page exceeds save limit; growth disabled.") } this.store?.set(PREFIX + key, text); this.dirty.delete(key); for (const [owner, keys] of this.dirtyOwners) { keys.delete(key); if (!keys.size) this.dirtyOwners.delete(owner) } return true };
  diagnostics = () => ({ ownedBlocks: [...this.counts.values()].reduce((a, b) => a + b, 0), ownedByKind: [...this.countsByKind], ownershipPages: this.pages.size, dirtyOwnershipPages: this.dirty.size, ownershipSpans: [...this.pages.values()].reduce((n, p) => n + p.spans.length / 5, 0) });
}
