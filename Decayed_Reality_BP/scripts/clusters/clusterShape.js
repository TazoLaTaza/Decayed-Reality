import { reportCaughtError } from "../core/diagnostics.js";
import { SPAWN_CONFIG } from "./clusterConfig.js";
import { clamp, isChunkError, isValidTerrainBlock } from "./clusterUtils.js";
const CARDINALS = [
    { x: 1, y: 0, z: 0 }, { x: -1, y: 0, z: 0 }, { x: 0, y: 1, z: 0 },
    { x: 0, y: -1, z: 0 }, { x: 0, y: 0, z: 1 }, { x: 0, y: 0, z: -1 }
];
export const seededRandom = (seed) => () => {
    seed |= 0;
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    return (seed >>> 0) / 4294967296;
};
const key = (x, y, z) => `${x}|${y}|${z}`;
const blockAt = (dimension, center, offset) => {
    try {
        return dimension.getBlock({ x: center.x + offset.x, y: center.y + offset.y, z: center.z + offset.z });
    }
    catch (error) {
        reportCaughtError("clusters/clusterShape", "return dimension.getBlock({x:center.x+offset.x,y:center.y+offset.y,z:center.z+offset.z}) at source line 21", error);
        if (isChunkError(error))
            return undefined;
    }
    return undefined;
};
const makeProfile = (random, radius) => {
    const angle = random() * Math.PI * 2;
    return {
        axisX: clamp(radius * (0.45 + random() * 0.25), 1.25, Math.max(1.5, radius * 0.75)),
        axisY: clamp(radius * (1.05 + random() * 0.7), 1.6, Math.max(radius * 1.25, radius * 1.6)),
        axisZ: clamp(radius * (0.45 + random() * 0.25), 1.25, Math.max(1.5, radius * 0.75)),
        biasX: Math.cos(angle) * (0.15 + random() * 0.2),
        biasZ: Math.sin(angle) * (0.15 + random() * 0.2),
        surfaceBias: 0.7 + random() * 0.35,
        compactness: 0.85 + random() * 0.45
    };
};
const exposedFaces = (dimension, center, offset) => {
    let exposed = 0;
    for (const direction of CARDINALS)
        if (!isValidTerrainBlock(blockAt(dimension, center, { x: offset.x + direction.x, y: offset.y + direction.y, z: offset.z + direction.z })))
            exposed++;
    return exposed;
};
const selectedContacts = (candidate, selected) => {
    let contacts = 0;
    for (const direction of CARDINALS)
        if (selected.has(key(candidate.x + direction.x, candidate.y + direction.y, candidate.z + direction.z)))
            contacts++;
    return contacts;
};
const scoreCandidate = (dimension, center, candidate, selected, profile, random) => {
    const nx = (candidate.x - profile.biasX) / profile.axisX, ny = candidate.y / profile.axisY, nz = (candidate.z - profile.biasZ) / profile.axisZ;
    const ellipsoid = nx * nx + ny * ny + nz * nz;
    if (ellipsoid > 1.12)
        return -Infinity;
    const contacts = selectedContacts(candidate, selected), exposure = exposedFaces(dimension, center, candidate);
    const deepPenalty = candidate.y < 0 ? Math.abs(candidate.y) * 0.12 : 0;
    const depthReward = candidate.y < 0 ? Math.abs(candidate.y) * 0.22 : 0;
    const surfaceReward = candidate.y >= 0 ? profile.surfaceBias * 0.22 : 0;
    const compactReward = Math.max(0, contacts - 1) * profile.compactness;
    const branchPenalty = contacts === 1 ? 0.55 : 0;
    return random() * 0.7 + compactReward + surfaceReward + exposure * 0.05 + depthReward - branchPenalty - deepPenalty - ellipsoid * 0.28;
};
export const createTerrainClusterShape = (dimension, center, members, radius, seed) => {
    const limit = Math.max(1, Math.floor(members)), r = Math.max(1, Math.floor(radius)), random = seededRandom(seed);
    if (!isValidTerrainBlock(blockAt(dimension, center, { x: 0, y: 0, z: 0 })))
        return [];
    const profile = makeProfile(random, r), selected = new Set([key(0, 0, 0)]);
    const offsets = [{ x: 0, y: 0, z: 0, d2: 0 }];
    let attempts = 0;
    while (offsets.length < limit && attempts++ < SPAWN_CONFIG.shapeCandidateLimit) {
        const candidates = new Map();
        for (const origin of offsets)
            for (const direction of CARDINALS) {
                const x = origin.x + direction.x, y = origin.y + direction.y, z = origin.z + direction.z, id = key(x, y, z);
                if (selected.has(id) || candidates.has(id) || y < -1)
                    continue;
                const d2 = x * x + y * y + z * z;
                if (d2 > SPAWN_CONFIG.shapeProbeRadius ** 2 && d2 > r * r * 2.1)
                    continue;
                const block = blockAt(dimension, center, { x, y, z });
                if (isValidTerrainBlock(block))
                    candidates.set(id, { x, y, z, d2 });
            }
        if (!candidates.size)
            break;
        const ranked = [...candidates.values()]
            .map(candidate => ({ candidate, score: scoreCandidate(dimension, center, candidate, selected, profile, random) }))
            .filter(entry => Number.isFinite(entry.score))
            .sort((a, b) => b.score - a.score)
            .slice(0, Math.min(8, candidates.size));
        if (!ranked.length)
            break;
        const pick = ranked[Math.floor(random() * random() * ranked.length)]?.candidate ?? ranked[0].candidate;
        offsets.push(pick);
        selected.add(key(pick.x, pick.y, pick.z));
    }
    return offsets;
};
