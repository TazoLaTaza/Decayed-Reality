import {
    world, system, BlockVolume, BlockPermutation, EquipmentSlot,
    ItemStack
} from "@minecraft/server"
import { WitherStormModConstants } from "../Constants"
import { WitherStormModConfig } from "../config"
import type {
    Entity, Dimension, Vector3, VanillaEntityIdentifier
} from "@minecraft/server"
import {
    dimensions, rangeValue, markVariantToPhase,
    alignToMiddle,
    offsetLocation,
    setProperty,
    getProperty,
    playSound,
    pullEntityWithVelocity
} from "../exports"
import { isNaturalBlock, tainted_blocks } from "../Utils"
import { offsetView } from "./WitherStormHead"
const { afterEvents } = world

export function getDistance(entity: Entity, radius: number, e: Entity) {
    if (e.id === entity.id || radius <= 0) return;

    const dx = e.location.x - entity.location.x;
    const dy = e.location.y - entity.location.y;
    const dz = e.location.z - entity.location.z;

    const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);

    const closest = Math.min(dist, radius);

    const t = closest / radius;
    return t ** 8;
}
function distance(v1: Vector3, v2: Vector3): number {
    return Math.sqrt((v1.x - v2.x) ** 2 + (v1.y - v2.y) ** 2 + (v1.z - v2.z) ** 2);
}
export function calculateDistance(startLoc: Vector3, endLoc: Vector3) {
    return Math.sqrt(
        (startLoc.x - endLoc.x) ** 2 +
        (startLoc.y - endLoc.y) ** 2 +
        (startLoc.z - endLoc.z) ** 2
    );
}

function getClusterSpeed(cluster: Entity, storm: Entity, absorptionPoint: Vector3, ticks: number, isBeamed: boolean): number {
    const clusterLoc = cluster.location;
    const dx = absorptionPoint.x - clusterLoc.x;
    const dy = absorptionPoint.y - clusterLoc.y;
    const dz = absorptionPoint.z - clusterLoc.z;
    const distanceToStorm = Math.sqrt(dx * dx + dy * dy + dz * dz);

    const markVariant = storm.getComponent("mark_variant")?.value ?? 0;
    const phase = markVariantToPhase(storm.typeId, markVariant);

    let speed = phase <= 3 ? 0.125 : (distanceToStorm >= 240 && !isBeamed ? 0.375 : 0.0625);
    speed += ticks * 0.005;

    const configSpeedModifier = 1.0;
    speed *= configSpeedModifier;

    const clampDist = distanceToStorm / configSpeedModifier;
    const clampFactor = Math.max(0.1, Math.min(1.0, clampDist));
    speed *= clampFactor;

    return speed;
}

function getClusterRotationSpeed(ticks: number, phase: number, size: number): number {
    const rotationSpeed = 2.0E-4 + ticks * 15.0 * 4.0;
    const clusterSize = Math.pow(size, -0.25);
    let clusterRotationSpeed = phase <= 3
        ? Math.min(rotationSpeed * 10000.0 + ticks * 15.0 * clusterSize, clusterSize)
        : Math.min(rotationSpeed + ticks * 15.0 * clusterSize, clusterSize);

    if (clusterRotationSpeed > 5.0 && phase >= 4) {
        clusterRotationSpeed = 5.0;
    } else if (clusterRotationSpeed > 2.0 && phase <= 3) {
        clusterRotationSpeed = 2.0;
    }
    return clusterRotationSpeed;
}

export function calculateClusterPullVelocity(
    cluster: Entity,
    storm: Entity,
    stormHead: Entity,
    isBeamed: boolean,
    ticks: number
): Vector3 {
    const clusterLoc = cluster.location;
    const markVariant = storm.getComponent("mark_variant")?.value ?? 0;
    const phase = markVariantToPhase(storm.typeId, markVariant);
    const absorptionPoint = storm.location;

    const defaultSpeed = getClusterSpeed(cluster, storm, absorptionPoint, ticks, isBeamed);

    const toBody = {
        x: absorptionPoint.x - clusterLoc.x,
        y: absorptionPoint.y - clusterLoc.y,
        z: absorptionPoint.z - clusterLoc.z
    };
    const distanceToStorm = Math.sqrt(toBody.x * toBody.x + toBody.y * toBody.y + toBody.z * toBody.z);

    const dirToBody = {
        x: toBody.x / (distanceToStorm || 1),
        y: toBody.y / (distanceToStorm || 1),
        z: toBody.z / (distanceToStorm || 1)
    };
    const defaultVelocity = {
        x: dirToBody.x * defaultSpeed,
        y: dirToBody.y * defaultSpeed,
        z: dirToBody.z * defaultSpeed
    };

    const stormWidth = storm.getProperty(WitherStormModConstants.MOD_ID + ":unmodified_width") as number | undefined ?? 5.0;

    if (distanceToStorm > stormWidth * 1.5) {
        const variant = cluster.getComponent("mark_variant")?.value ?? 0;
        const size = variant + 1;
        const clusterRotationSpeed = getClusterRotationSpeed(ticks, phase, size);

        const rotateCounterClockwise = cluster.hasTag("RotateClockwise");
        const ySign = rotateCounterClockwise ? 1.0 : -1.0;

        const cross = {
            x: dirToBody.z * ySign,
            y: 0,
            z: -dirToBody.x * ySign
        };
        const crossLen = Math.sqrt(cross.x * cross.x + cross.z * cross.z);
        const rotationVector = {
            x: (cross.x / (crossLen || 1)) * clusterRotationSpeed,
            y: 0,
            z: (cross.z / (crossLen || 1)) * clusterRotationSpeed
        };

        if (isBeamed) {
            const headLoc = stormHead.location;
            const distToHead = distance(clusterLoc, headLoc);
            if (distToHead > 25.0 && stormHead.getProperty(WitherStormModConstants.MOD_ID + ":has_beam")) {
                const view = stormHead.getViewDirection();
                let cutoff = 300;
                let distanceToHead = distToHead;
                distanceToHead = Math.max(0.0, Math.min(cutoff, distanceToHead));

                const pos = {
                    x: headLoc.x + view.x * distanceToHead,
                    y: headLoc.y + view.y * distanceToHead + 16,
                    z: headLoc.z + view.z * distanceToHead
                };

                const distanceToRay = distance(clusterLoc, pos);
                const distanceFromHead = distance(clusterLoc, headLoc);

                const tractDistance = 4.0 * ((distanceFromHead + 20.0) * 0.015);
                const thresholdVal = 20.0;
                const threshold = thresholdVal * Math.max(0.0, Math.min(1.0, (distanceFromHead - 60.0) * 0.1));
                const tractorAlignSpeed = Math.max(0.0, Math.min(4.0, distanceToRay + threshold - tractDistance));

                const toRay = {
                    x: pos.x - clusterLoc.x,
                    y: pos.y - (clusterLoc.y),
                    z: pos.z - clusterLoc.z
                };
                const toRayLen = Math.sqrt(toRay.x * toRay.x + toRay.y * toRay.y + toRay.z * toRay.z);
                const delta = {
                    x: (toRay.x / (toRayLen || 1)) * tractorAlignSpeed,
                    y: (toRay.y / (toRayLen || 1)) * tractorAlignSpeed,
                    z: (toRay.z / (toRayLen || 1)) * tractorAlignSpeed
                };

                const toHead = {
                    x: headLoc.x - clusterLoc.x,
                    y: headLoc.y - clusterLoc.y,
                    z: headLoc.z - clusterLoc.z
                };
                const toHeadLen = Math.sqrt(toHead.x * toHead.x + toHead.y * toHead.y + toHead.z * toHead.z);
                const toHeadDelta = {
                    x: (toHead.x / (toHeadLen || 1)) * defaultSpeed,
                    y: (toHead.y / (toHeadLen || 1)) * defaultSpeed,
                    z: (toHead.z / (toHeadLen || 1)) * defaultSpeed
                };

                return {
                    x: toHeadDelta.x + delta.x,
                    y: toHeadDelta.y + delta.y,
                    z: toHeadDelta.z + delta.z
                };
            }
        }

        return {
            x: defaultVelocity.x + rotationVector.x,
            y: defaultVelocity.y + rotationVector.y,
            z: defaultVelocity.z + rotationVector.z
        };
    }

    return defaultVelocity;
}


export async function teleportClusters(stormHead: Entity, cluster: Entity, distanceVal: number) {
    if (isNaN(distanceVal) || distanceVal === undefined) return;

    const interval = async () => {
        let ticks = 0;
        const runInterval = system.runInterval(() => {
            if (!cluster.isValid || !stormHead.isValid || !stormHead.getProperty(WitherStormModConstants.MOD_ID + ":has_beam")) {
                try {
                    cluster.remove();
                } catch { }
                system.clearRun(runInterval)
                return;
            }

            const parent = stormHead.dimension.getEntities({
                families: ["wither_storm_body"]
            }).filter(s => getProperty(stormHead, "stormId") === s.id)[0];

            if (!parent || !parent.isValid) {
                try { cluster.remove(); } catch { }
                system.clearRun(runInterval);
                return;
            }

            const vel = calculateClusterPullVelocity(cluster, parent, stormHead, true, ticks);
            ticks++;

            if (!cluster.hasTag("wait_short")) {
                const clusterLoc = cluster.location;
                cluster.teleport({
                    x: clusterLoc.x + vel.x,
                    y: clusterLoc.y + vel.y,
                    z: clusterLoc.z + vel.z
                });
            }

            const distToStorm = distance(cluster.location, parent.location);
            const stormWidth = parent.getProperty(WitherStormModConstants.MOD_ID + ":unmodified_width") as number | undefined ?? 5.0;
            if (distToStorm <= Math.max(4.0, stormWidth * 0.8) && cluster.isValid) {
                cluster.removeTag("non_absorb");
                system.clearRun(runInterval);
                return;
            }
        })
    }
    interval()
}

export function clusterRevert(entity: Entity, dimension: Dimension): void {
    const CLUSTERS = {
        0: {
            pos: 1,
            locs: [
                [
                    { x: 0, y: 0, z: 0 }
                ]
            ]
        },
        1: {
            pos: 1,
            locs: [
                [
                    { x: 0, y: 0, z: 0 },
                    { x: 0, y: 0, z: -1 }
                ],
                [
                    { x: 1, y: 0, z: 0 },
                    { x: 1, y: 0, z: 0 }
                ]
            ]
        },

        2: {
            pos: 1,
            locs: [
                [
                    { x: 1, y: 0, z: -1 },
                    { x: -1, y: -1, z: 1 }
                ]
            ],
            toDirtLocs: { x: -1, y: -1, z: 1 }
        },

        3: {
            pos: 1,
            locs: [
                [
                    { x: 0, y: 0, z: 0 },
                    { x: 0, y: -1, z: -1 }
                ],
                [
                    { x: 1, y: 0, z: 0 },
                    { x: 1, y: -1, z: 0 }
                ]
            ],
            toDirtLocs: { x: 0, y: -2, z: 0 }
        },

        4: {
            pos: 2,
            locs: [
                [
                    { x: -1, y: -1, z: -1 },
                    { x: 1, y: -1, z: 1 }
                ]
            ],
            toDirtLocs: [
                [
                    { x: 0, y: -2, z: -1 },
                    { x: 0, y: -2, z: 1 }
                ],
                [
                    { x: 1, y: -2, z: 0 },
                    { x: -1, y: -2, z: 0 }
                ]
            ]
        },

        5: {
            pos: 3,
            locs: [
                [
                    { x: -2, y: -1, z: -2 },
                    { x: 2, y: -1, z: 2 }
                ],
                [
                    { x: 1, y: -1, z: 2 },
                    { x: -1, y: -1, z: -2 }
                ],
                [
                    { x: 2, y: -1, z: 1 },
                    { x: -2, y: -1, z: -1 }
                ]
            ],
            toDirtLocs: [
                [
                    { x: 1, y: -2, z: 2 },
                    { x: -1, y: -2, z: -2 }
                ],
                [
                    { x: 2, y: -2, z: 1 },
                    { x: -2, y: -2, z: -1 }
                ],
                [
                    { x: 1, y: -3, z: 1 },
                    { x: -1, y: -3, z: -1 }
                ],
                [
                    { x: 2, y: -3, z: 0 },
                    { x: -2, y: -3, z: 0 }
                ],
                [
                    { x: 0, y: -3, z: 2 },
                    { x: 0, y: -3, z: -2 }
                ]
            ]
        },

        6: {
            pos: 3,
            locs: [
                [
                    { x: 2, y: -1, z: 3 },
                    { x: -2, y: -1, z: -3 }
                ],
                [
                    { x: 3, y: -1, z: 2 },
                    { x: -3, y: -1, z: -2 }
                ]
            ],
            toDirtLocs: [
                [
                    { x: 1, y: -2, z: 3 },
                    { x: -1, y: -2, z: -3 }
                ],
                [
                    { x: 3, y: -2, z: 1 },
                    { x: -3, y: -2, z: -1 }
                ],
                [
                    { x: 2, y: -2, z: 2 },
                    { x: -2, y: -2, z: -2 }
                ],
                [
                    { x: 1, y: -3, z: 2 },
                    { x: -1, y: -3, z: -2 }
                ],
                [
                    { x: 2, y: -3, z: 1 },
                    { x: -2, y: -3, z: -1 }
                ]
            ]
        },

        7: {
            pos: 5,
            locs: [
                [
                    { x: 4, y: -1, z: 2 },
                    { x: -4, y: -1, z: -2 }
                ],
                [
                    { x: 2, y: -1, z: 4 },
                    { x: -2, y: -1, z: -4 }
                ],
                [
                    { x: 3, y: -1, z: 3 },
                    { x: -3, y: -1, z: -3 }
                ]
            ],
            toDirtLocs: [
                [
                    { x: 4, y: -2, z: 2 },
                    { x: -4, y: -3, z: -2 }
                ],
                [
                    { x: 2, y: -2, z: 4 },
                    { x: -2, y: -3, z: -4 }
                ],
                [
                    { x: 3, y: -2, z: 3 },
                    { x: -3, y: -3, z: -3 }
                ],
                [
                    { x: 3, y: -4, z: 2 },
                    { x: -3, y: -4, z: -2 }
                ],
                [
                    { x: 1, y: -4, z: 3 },
                    { x: -1, y: -4, z: -3 }
                ],
                [
                    { x: 2, y: -4, z: 3 },
                    { x: -2, y: -4, z: -3 }
                ],
                [
                    { x: 2, y: -4, z: 2 },
                    { x: -2, y: -4, z: -2 }
                ],
                [
                    { x: 2, y: -5, z: 2 },
                    { x: -2, y: -5, z: -2 }
                ]
            ]
        }
    } as const;
    const tag = getProperty(entity, WitherStormModConstants.MOD_ID + ":block_type") as string;
    if (!tag) return;
    //@ts-ignore
    const cluster = CLUSTERS[entity.getComponent("minecraft:mark_variant").value];

    if (!cluster) return;

    const permutation = BlockPermutation.resolve(tag);
    const dirtPermutation = BlockPermutation.resolve("minecraft:dirt");
    const variant = entity.getComponent("minecraft:variant")?.value;

    const base = entity.location;
    const yOffset = cluster.pos;

    // Restore the center block
    dimension.getBlock(base)?.setPermutation(permutation);

    // Restore all normal blocks
    for (const [from, to] of cluster.locs) {

        dimension.fillBlocks(
            new BlockVolume(
                {
                    x: Math.floor(base.x + from.x),
                    y: Math.floor(base.y + yOffset + from.y),
                    z: Math.floor(base.z + from.z)
                },
                {
                    x: Math.floor(base.x + to.x),
                    y: Math.floor(base.y + yOffset + to.y),
                    z: Math.floor(base.z + to.z)
                }
            ),
            permutation
        );
    }

    // Restore dirt/tag blocks
    if (cluster.toDirtLoc) {
        dimension
            .getBlock({
                x: Math.floor(base.x + cluster.toDirtLoc.x),
                y: Math.floor(base.y + yOffset + cluster.toDirtLoc.y),
                z: Math.floor(base.z + cluster.toDirtLoc.z)
            })
            ?.setPermutation(variant == 1 ? dirtPermutation : permutation);
    }

    for (const [from, to] of cluster.toDirtLocs ?? []) {
        dimension.fillBlocks(
            new BlockVolume(
                {
                    x: Math.floor(base.x + from.x),
                    y: Math.floor(base.y + yOffset + from.y),
                    z: Math.floor(base.z + from.z)
                },
                {
                    x: Math.floor(base.x + to.x),
                    y: Math.floor(base.y + yOffset + to.y),
                    z: Math.floor(base.z + to.z)
                }
            ),
            variant === 1 ? dirtPermutation : permutation
        );
    }
}

export function getInverseDistance(entity: Entity, radius: number, e: Entity) {
    let closest = radius;

    if (e.id == entity.id || !closest || !closest) return;

    const dx = e.location.x - entity.location.x;
    const dy = e.location.y - entity.location.y;
    const dz = e.location.z - entity.location.z;

    const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);

    if (dist < closest)
        closest = dist;

    const t = 1 - (closest / (radius ?? 1));
    const value = (t ** 8);

    return value * 1.3;
}

function getPullSpeed(entity: Entity, radius: number, e: Entity) {
    let closest = radius;

    if (e.id == entity.id) return;

    const dx = e.location.x - entity.location.x;
    const dy = e.location.y - entity.location.y;
    const dz = e.location.z - entity.location.z;

    const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);

    if (dist < closest)
        closest = dist;
    return 1.4 - (closest / radius);
}

export function clamp(value: number | undefined, min = 0, max = 3) {
    if (!value) return
    return Number.isNaN(value) ? min : Math.min(Math.max(value, min), max);
}
const activeBeamClusters = new Map<string, { cluster: Entity; stormHead: Entity; distance: number; storm: number }>();

const stormCache = new Map<string, Entity>();

function updateStormCache(dimension: Dimension) {
    stormCache.clear();

    for (const entity of dimension.getEntities({ type: "minecraft:ender_dragon" })) {
        stormCache.set(entity.id, entity);
    }
}


system.runInterval(() => {
    for (const dimension of dimensions) {
        updateStormCache(dimension);

        const stormHeads = dimension.getEntities({ type: "minecraft:ender_dragon", families: ["wither_storm_head"] });

        for (const stormHead of stormHeads) {
            if (!stormHead?.isValid) continue;

            if (!stormHead.getProperty(WitherStormModConstants.MOD_ID + ":has_beam") || stormHead.target || !getProperty(stormHead, WitherStormModConstants.MOD_ID + ":tractor_beam_pick")) continue;

            const nextTick = getProperty(stormHead, "nextTractorBeamTick") as number | undefined;
            if (nextTick !== undefined && system.currentTick < nextTick) continue;

            const stormId = getProperty(stormHead, "stormId") as string;
            const stormEntity = stormCache.get(stormId);
            if (!stormEntity?.isValid) continue;

            const mark = stormEntity.getComponent("mark_variant")?.value;
            if (mark === undefined) continue;

            const block = dimension.getBlockFromRay(
                stormHead.getHeadLocation(),
                offsetView(stormHead),
                { maxDistance: 319 }
            )?.block;

            if (!block || !block.dimension.isChunkLoaded(block.location)) continue;

            const cluster = dimension.spawnEntity(WitherStormModConstants.MOD_ID + ":block_cluster" as VanillaEntityIdentifier, block.location, { spawnEvent: mark >= 5 ? "absorb3" : "absorb2" });

            if (!cluster?.isValid) continue;

            cluster.addTag("non_absorb");

            setProperty(cluster, "targetBlockX", block.location.x);
            setProperty(cluster, "targetBlockZ", block.location.z);
            setProperty(cluster, "headId", stormHead.id);

            activeBeamClusters.set(cluster.id, { cluster, stormHead, distance: calculateDistance(cluster.location, stormHead.location) || 0, storm: mark });

            const delay = WitherStormModConfig.blockClusterBeamDelay;

            setProperty(
                stormHead,
                "nextTractorBeamTick",
                system.currentTick + Math.floor(rangeValue(delay, delay + (mark >= 5 ? rangeValue(-10, -8) : rangeValue(-10, -6))))
            );

            if (!isNaturalBlock(block.typeId) && !block.typeId.endsWith("_roots")) {
                setProperty(stormHead, "lockedBlockX", block.location.x);
                setProperty(stormHead, "lockedBlockY", block.location.y);
                setProperty(stormHead, "lockedBlockZ", block.location.z);
            }
        }
    }
}, 2);


system.runInterval(() => {
    for (const [id, data] of activeBeamClusters) {
        const { cluster, stormHead } = data;

        if (!cluster.isValid || !stormHead.isValid || !stormHead.getProperty(WitherStormModConstants.MOD_ID + ":has_beam")) {
            activeBeamClusters.delete(id);

            try {
                cluster.removeTag("non_absorb");
            } catch { }
            continue;
        }
        if (cluster.hasTag("wait_short")) continue
        const view = offsetView(stormHead);
        const head = stormHead.location;
        const pos = cluster.location;

        const dx = head.x + view.x * data.distance - pos.x;
        const dy = head.y + view.y * data.distance - pos.y;
        const dz = head.z + view.z * data.distance - pos.z;

        const distance = Math.sqrt(dx * dx + dy * dy + dz * dz);

        if (distance > 0.05) {
            const speed = Math.min(20, distance);

            cluster.teleport({
                x: pos.x + dx / distance * speed,
                y: pos.y + dy / distance * speed,
                z: pos.z + dz / distance * speed
            });
        }

        data.distance -= 2.3 * ((clamp(getPullSpeed(cluster, 64, stormHead)) ?? 1) * (data.storm >= 5 ? 1.2 : 0.75));

        if (data.distance <= 2) {
            cluster.removeTag("non_absorb");

            if (data.storm >= 5) {
                cluster.remove();
            }

            activeBeamClusters.delete(id);
        }
    }
});
// 2. Revert trigger event logic on landing
world.afterEvents.dataDrivenEntityTrigger.subscribe(async ({ entity, eventId }) => {
    if (!entity.isValid) return
    if (entity.typeId !== WitherStormModConstants.MOD_ID + ":block_cluster") return
    const { location, dimension } = entity
    const markvariant = entity.getComponent("mark_variant")?.value ?? 0

    if (eventId === "revert") {
        try {
            if (!entity.getProperty(WitherStormModConstants.MOD_ID + ":has_gravity")) return

            await system.waitTicks(1)

            const blockTag = getProperty(entity, WitherStormModConstants.MOD_ID + ":block_type") as string
            if (!blockTag) {
                entity.remove();
                return
            }

            await system.waitTicks(1)
            const getBlock = dimension.getBlock({ x: location.x, y: location.y - 1, z: location.z })
            if (!getBlock || getBlock?.isAir || getBlock?.isLiquid) return
            try {
                clusterRevert(entity, entity.dimension)
            } catch { }

            await system.waitTicks(1)
            entity.remove()
        } catch { }
    }
    if (eventId === "toggle_gravity") {
        let spreadTarget: Vector3;
        const wx = getProperty(entity, "spreadX") as number | undefined;
        const wy = getProperty(entity, "spreadY") as number | undefined;
        const wz = getProperty(entity, "spreadZ") as number | undefined;

        if (wx === undefined || wy === undefined || wz === undefined) {
            const angle = Math.random() * Math.PI * 2;
            const dist = markvariant < 3 || entity.hasTag("beamed_cluster") ? rangeValue(8, 13) : rangeValue(16, 32);

            spreadTarget = {
                x: entity.location.x + Math.cos(angle) * dist,
                y: entity.location.y + dist / 4,
                z: entity.location.z + Math.sin(angle) * dist
            };
            setProperty(entity, "spreadX", spreadTarget.x);
            setProperty(entity, "spreadY", spreadTarget.y);
            setProperty(entity, "spreadZ", spreadTarget.z);
        }

        const interval = system.runInterval(() => {
            if (!entity || !entity.isValid) {
                system.clearRun(interval)
                return
            }
            const location = {
                x: getProperty(entity, "spreadX") as number,
                y: getProperty(entity, "spreadY") as number,
                z: getProperty(entity, "spreadZ") as number
            }
            if (distance(location, entity.location) <= 8) {
                setProperty(entity, "spreadX", undefined);
                setProperty(entity, "spreadY", undefined);
                setProperty(entity, "spreadZ", undefined);
                system.clearRun(interval)
                return
            }
            if (!location) { entity.remove(); system.clearRun(interval); return }
            pullEntityWithVelocity(entity, location, 0.15, undefined, true)
        })
    }
})

// 3. World load tag cleanup
world.afterEvents.worldLoad.subscribe(() => {
    const players = world.getPlayers()
    for (const player of players) {
        const clusters = player.dimension.getEntities({ type: WitherStormModConstants.MOD_ID + ":block_cluster" })
        clusters.forEach(cluster => { cluster.remove() })
    }
})

// 4. Distance properties updater
system.runInterval(() => {
    for (const dimension of dimensions) {
        for (const cluster of dimension.getEntities({ families: ["wither_storm_darken"] })) {
            for (const entity of cluster.dimension.getEntities({ location: cluster.location, families: ["cluster_absorb"], closest: 1 })) {
                let value = clamp(getInverseDistance(cluster, entity.typeId == WitherStormModConstants.MOD_ID + ":wither_storm" ? 64 : 256, entity)) ?? 0
                cluster.setProperty(
                    WitherStormModConstants.MOD_ID + ":stormdist",
                    value + 0.15
                );
            }
        }
    }
}, 1);

const denyBlocks = [
    "minecraft:air",
    "minecraft:bedrock",
    "minecraft:command_block",
    "minecraft:repeating_command_block",
    "minecraft:chain_command_block",
    "minecraft:structure_block",
    "minecraft:structure_void",
    "minecraft:jigsaw",
    "minecraft:allow",
    "minecraft:deny",
    "minecraft:jukebox",
    "minecraft:border",
    WitherStormModConstants.MOD_ID + ":withered_phlegm_block",
    WitherStormModConstants.MOD_ID + ":hardened_flesh",
    WitherStormModConstants.MOD_ID + ":formidibomb",
    WitherStormModConstants.MOD_ID + ":super_tnt"
]
// 5. Script events (witherstormmod:block, witherstormmod:block_cluster1)
system.afterEvents.scriptEventReceive.subscribe(async ({ id, sourceEntity }) => {
    try {
        if (!sourceEntity || !sourceEntity.isValid) return
        const eLoc = sourceEntity.location
        const dimension = sourceEntity.dimension
        const command = "function clusters/"
        const markvariant = sourceEntity.getComponent("mark_variant")?.value ?? 0
        const topLoc = dimension.getBlock(offsetLocation(eLoc, 0, -1, 0))
        if (!topLoc) return
        switch (id) {

            case WitherStormModConstants.MOD_ID + ":block": {
                const blockLoc = dimension.getBlock(offsetLocation(eLoc, 0, -2, 0))
                if (!blockLoc || denyBlocks.includes(blockLoc.typeId)) {
                    sourceEntity.remove();
                    return
                }

                let blockType = blockLoc.typeId.split(":").at(1)
                switch (topLoc.typeId) {
                    case "minecraft:snow_layer": if (blockType == "grass_block") blockType = "snowy_grass"; break;
                    case "minecraft:fire": {
                        if (markvariant < 5) {
                            blockType = "fire"; sourceEntity.teleport(offsetLocation(eLoc, 0, 1, 0))
                        } break
                    };
                    case "minecraft:short_grass": {
                        if (markvariant < 5) {
                            blockType = "short_grass"; sourceEntity.teleport(offsetLocation(eLoc, 0, 1, 0))
                        } break
                    };
                    case "minecraft:oak_leaves": {
                        if (markvariant < 5) {
                            blockType = "oak_leaves"; sourceEntity.teleport(offsetLocation(eLoc, 0, 1, 0))
                        } break
                    };
                    case "minecraft:birch_leaves": {
                        if (markvariant < 5) {
                            blockType = "birch_leaves"; sourceEntity.teleport(offsetLocation(eLoc, 0, 1, 0))
                        } break
                    };
                    case "minecraft:dark_oak_leaves": {
                        if (markvariant < 5) {
                            blockType = "dark_oak_leaves"; sourceEntity.teleport(offsetLocation(eLoc, 0, 1, 0))
                        } break
                    };
                    case "minecraft:cherry_leaves": {
                        if (markvariant < 5) {
                            blockType = "cherry_leaves"; sourceEntity.teleport(offsetLocation(eLoc, 0, 1, 0))
                        } break
                    };
                    case "minecraft:spruce_leaves": {
                        if (markvariant < 5) {
                            blockType = "spruce_leaves"; sourceEntity.teleport(offsetLocation(eLoc, 0, 1, 0))
                        } break
                    };
                    case "minecraft:jungle_leaves": {
                        if (markvariant < 5) {
                            blockType = "jungle_leaves"; sourceEntity.teleport(offsetLocation(eLoc, 0, 1, 0))
                        } break
                    };
                    case "minecraft:acacia_leaves": {
                        if (markvariant < 5) {
                            blockType = "acacia_leaves"; sourceEntity.teleport(offsetLocation(eLoc, 0, 1, 0))
                        } break
                    };
                    default: break;
                }
                if (!sourceEntity.isValid) return

                if (!blockLoc.isAir) {
                    setProperty(sourceEntity, WitherStormModConstants.MOD_ID + ":block_type", blockLoc.typeId)
                } else {
                    sourceEntity.remove();
                }

                sourceEntity.runCommand(`event entity @s ${blockType}`)
                sourceEntity.runCommand(`${command}cluster${markvariant + 1}`)
                await system.waitTicks(rangeValue(12, 25))
                await system.waitTicks(rangeValue(26, 85))
                if (Math.random() <= 0.35 && markvariant >= 5) sourceEntity.triggerEvent("split")
            } break

            case WitherStormModConstants.MOD_ID + ":block_cluster1": {
                const blockLoc = dimension.getBlock(offsetLocation(eLoc, 0, -2, 0))
                if (!sourceEntity.isValid) return;
                sourceEntity.addTag("beamed_cluster")

                if (!blockLoc || blockLoc.isAir || denyBlocks.includes(blockLoc.typeId)) {
                    sourceEntity.remove()
                    return;
                }
                let blockType = blockLoc.typeId.split(":").at(1)
                setProperty(sourceEntity, WitherStormModConstants.MOD_ID + ":block_type", blockLoc.typeId)
                switch (topLoc.typeId) {
                    case "minecraft:snow_layer": if (blockType == "grass_block") blockType = "snowy_grass"; break;
                    case "minecraft:fire": {
                        if (markvariant < 5) {
                            blockType = "fire"; sourceEntity.teleport(offsetLocation(eLoc, 0, 1, 0))
                        }
                    } break;
                    case "minecraft:short_grass": {
                        if (markvariant < 5) {
                            blockType = "short_grass"; sourceEntity.teleport(offsetLocation(eLoc, 0, 1, 0))
                        }
                    } break;
                    default: break;
                }
                sourceEntity.runCommand(`event entity @s ${blockType}`)
                sourceEntity.runCommand(`execute positioned ~ ~4 ~ run ${command}cluster${markvariant + 1}`)
                dimension.setBlockType(offsetLocation(eLoc, 0, -2, 0), "minecraft:air")
                system.runTimeout(() => {
                    if (!sourceEntity.isValid) return
                    sourceEntity.removeTag("wait_short")
                    const targetLocX = getProperty(sourceEntity, "targetBlockX") as number
                    const targetLocZ = getProperty(sourceEntity, "targetBlockZ") as number
                    if (!sourceEntity.isValid) return
                    setProperty(sourceEntity, "xOffset", Math.floor(targetLocX - sourceEntity.location.x) + 1.5)
                    setProperty(sourceEntity, "zOffset", Math.floor(targetLocZ - sourceEntity.location.z) + 1.5)
                }, 4)
            } break

            case WitherStormModConstants.MOD_ID + ":revert_tainted_blocks": {
                if (markvariant == 4 && sourceEntity.isOnGround && getProperty(sourceEntity, WitherStormModConstants.MOD_ID + ":block_picked")) {
                    try {
                        dimension.setBlockType(eLoc, getProperty(sourceEntity, WitherStormModConstants.MOD_ID + ":block_type") as VanillaEntityIdentifier)
                    } catch {
                        sourceEntity.remove()
                    }
                    sourceEntity.remove()
                }
                if (markvariant == 4)
                    return

                dimension.setBlockType(eLoc, getProperty(sourceEntity, WitherStormModConstants.MOD_ID + ":block_type") as VanillaEntityIdentifier)

                if (markvariant == 5)
                    world.structureManager.place(`flesh${Math.floor(rangeValue(1, 6))}`, dimension, eLoc)
                sourceEntity.remove()
            } break

            case WitherStormModConstants.MOD_ID + ":cluster_split": {
                if (markvariant < 5 || sourceEntity.getProperty(WitherStormModConstants.MOD_ID + ":has_gravity")) return
                sourceEntity.triggerEvent("half1")
                const cluster = dimension.spawnEntity("witherstormmod:block_cluster" as VanillaEntityIdentifier, eLoc, { spawnEvent: `split_cluster${markvariant}` })
                const string = (getProperty(sourceEntity, WitherStormModConstants.MOD_ID + ":block_type") as string).split(":").at(1) ?? "on:death"
                cluster.triggerEvent(string)
                cluster.triggerEvent("half2")
            } break
        }
    } catch { }
})

afterEvents.entitySpawn.subscribe(async ({ entity }) => {
    if (entity.typeId != "witherstormmod:falling_block") return
    const markvariant = entity.getComponent("mark_variant")?.value ?? 0
    if (markvariant != 4) {
        const blocks = tainted_blocks[Math.floor(rangeValue(0, tainted_blocks.length))]

        entity.applyImpulse({ x: rangeValue(markvariant == 5 ? -6.5 : -8, markvariant == 5 ? 6.5 : 8), y: rangeValue(1, 2), z: rangeValue(markvariant == 5 ? -6.5 : -8, markvariant == 5 ? 6.5 : 8) })
        entity.runCommand(`replaceitem entity @s slot.weapon.mainhand 1 ${blocks}`)

        setProperty(entity, WitherStormModConstants.MOD_ID + ":block_type", blocks)
        entity.applyImpulse({ x: rangeValue(-0.38, 0.38), y: 0, z: rangeValue(-0.38, 0.38) })
        return
    }
    try {
        const getBlock = entity.dimension.getBlock(offsetLocation(entity.location, 0, -1, 0))
        const blocks = getBlock ? getBlock.typeId : "minecraft:air"
        entity.dimension.spawnParticle("witherstormmod:falling_dust_particle", offsetLocation(entity.location, 0, -1, 0))

        if (Math.random() > 0.7 || denyBlocks.includes(blocks)) { entity.remove(); return }
        entity.dimension.setBlockType(offsetLocation(entity.location, 0, -1, 0), "minecraft:air")
        entity.runCommand(`replaceitem entity @s slot.weapon.mainhand 1 ${blocks}`)

        setProperty(entity, WitherStormModConstants.MOD_ID + ":block_type", blocks)
        await system.waitTicks(3)

        setProperty(entity, WitherStormModConstants.MOD_ID + ":block_picked", true)
        await system.waitTicks(2)
        entity.applyImpulse({ x: rangeValue(-0.38, 0.38), y: 0, z: rangeValue(-0.38, 0.38) })
    } catch { }
})
system.runInterval(() => {
    for (const dimension of dimensions) {
        const items = dimension.getEntities({ type: "minecraft:item" });
        for (const item of items) {
            if (!item.getComponent("item")?.itemStack.hasTag(WitherStormModConstants.MOD_ID + ":command_block_tool") || !dimension.isChunkLoaded(item.location)) continue
            item.dimension.spawnParticle(WitherStormModConstants.MOD_ID + ":command_block_item", item.location);
        }
    }
}, 1);