import {
    world, system, EntityDamageCause,
    GameMode, Player,
    EquipmentSlot,
    VanillaEntityIdentifier
} from "@minecraft/server"
import { WitherStormModConstants } from "../Constants"
import {
    Entity, Vector3
} from "@minecraft/server"
import {
    dimensions, getCeilingBlock, getProperty, isPlayerUnderground, markVariantToPhase, playSound, pullEntityWithVelocity, rangeValue,
    raycastEntities,
    relativePosition,
    setProperty,
    vectorLibrary
} from "../exports"

import { isNaturalBlock } from "../Utils"
const targets = new Map<string, string>();

function wrapDegrees(degrees: number): number {
    let wrapped = degrees % 360;
    if (wrapped >= 180) wrapped -= 360;
    if (wrapped < -180) wrapped += 360;
    return wrapped;
}

interface HeadRotationState {
    currentXRot: number;
    currentYRot: number;
    lerpXRot: number;
    lerpYRot: number;
    lerpXSteps: number;
    lerpYSteps: number;
    randomYaw?: number;
    nextTurnTime?: number;
    lastTargetId?: string;
    lastTargetTick?: number;
    targetBlend?: number;
    idleX?: number;
    idleY?: number;
    turnSpeed?: number
}

const rotationStates = new Map<string, HeadRotationState>();
export const headPosStates = new Map<string, { x: number; y: number; z: number }>();
export const carrierRotStates = new Map<string, { x: number; y: number }>();

function lerpAngle(current: number, target: number, factor: number): number {
    const diff = wrapDegrees(target - current);
    return wrapDegrees(current + diff * factor);
}

export function lerp(a: number, b: number, t: number): number {
    return a + (b - a) * t;
}

function hashId(id: string): number {
    let h = 2166136261;
    for (let i = 0; i < id.length; i++) {
        h ^= id.charCodeAt(i);
        h = Math.imul(h, 16777619);
    }
    return h >>> 0;
}

export function getOrCreateRotationState(head: Entity): HeadRotationState {
    let state = rotationStates.get(head.id);
    if (!state) {
        const rot = head.getRotation();
        state = {
            currentXRot: rot.x,
            currentYRot: rot.y,
            lerpXRot: rot.x,
            lerpYRot: rot.y,
            lerpXSteps: 0,
            lerpYSteps: 0
        };
        rotationStates.set(head.id, state);
    }
    return state;
}

export function lookAtLockedBlock(head: Entity, state?: HeadRotationState, newHeadLoc?: Vector3) {
    if (!head?.isValid) return false;

    const x = getProperty(head, "lockedBlockX") as number;
    const y = getProperty(head, "lockedBlockY") as number;
    const z = getProperty(head, "lockedBlockZ") as number;

    if (x === undefined || y === undefined || z === undefined) return false;

    const blockLoc = { x, y, z };
    const dimension = head.dimension;
    if (!dimension.isChunkLoaded(blockLoc)) return false;
    const block = dimension.getBlock(blockLoc);
    if (!block) return false;
    system.runTimeout(() => {
        if (dimension.isChunkLoaded(blockLoc)) {
            const b = dimension.getBlock(blockLoc);
            if (b) b.setType("minecraft:air");
        }
    }, 800)

    if (isNaturalBlock(block.typeId) || block.isAir) {
        setProperty(head, "lockedBlockX", undefined);
        setProperty(head, "lockedBlockY", undefined);
        setProperty(head, "lockedBlockZ", undefined);
        return false;
    }
    // console.warn(block.typeId)

    const dx = x + 0.5 - (newHeadLoc ? newHeadLoc.x : head.location.x);
    const dy = y + 0.5 - (newHeadLoc ? newHeadLoc.y : head.location.y);
    const dz = z + 0.5 - (newHeadLoc ? newHeadLoc.z : head.location.z);

    const yaw = Math.atan2(-dx, dz) * 180 / Math.PI;
    const horizontalDistance = Math.sqrt(dx * dx + dz * dz) || 0.001;
    const pitch = -Math.atan2(dy, horizontalDistance) * 180 / Math.PI;

    if (state) {
        state.currentYRot = yaw;
        state.currentXRot = Math.max(-90, Math.min(90, pitch));
    }

    return true;
}
export function calculateWitherStormHeadRotation(
    head: Entity,
    parent: Entity,
    state: HeadRotationState,
    newHeadLoc?: Vector3
): { x: number; y: number } {
    const currentRot = {
        x: state.currentXRot,
        y: state.currentYRot
    };

    if (head.hasTag("NoAI")) return { x: 0, y: parent.getRotation().y }
    const headPos = newHeadLoc ?? head.getHeadLocation();
    const hasBeam = head.getProperty(WitherStormModConstants.MOD_ID + ":has_beam")
    const isTargetLocked = getProperty(head, WitherStormModConstants.MOD_ID + ":target_locked")
    const hasFoundTarget = getProperty(head, WitherStormModConstants.MOD_ID + ":has_found_target")

    let target: Entity | undefined;
    let closestDistSq = 196 * 196;

    const markVariantComp = parent.getComponent("mark_variant");
    const phase = markVariantComp
        ? markVariantToPhase(parent.typeId, markVariantComp.value)
        : 1;

    const isSevered =
        phase === 6 ||
        phase === 6.5 ||
        phase === 7 ||
        phase === 7.5;

    for (const [targetId, headId] of targets) {
        if (headId === head.id) {
            targets.delete(targetId);
        }
    }
    setProperty(head, "isSevered", isSevered)
    for (const entity of head.dimension.getEntities({
        location: headPos,
        maxDistance: isSevered ? 256 : 196,
        excludeFamilies: ["wither_storm", "block", "misc_sky", "ray", "inanimate"],
        excludeTypes: [
            WitherStormModConstants.MOD_ID + ":flaming_wither_skull",
            WitherStormModConstants.MOD_ID + ":blue_flaming_wither_skull", WitherStormModConstants.MOD_ID + ":falling_block", "minecraft:falling_block",

            "minecraft:boat", "minecraft:armor_stand", "minecraft:painting", "minecraft:tnt", "minecraft:salmon", "minecraft:cod",
            "minecraft:tropical_fish", "minecraft:squid", "minecraft:drowned", "minecraft:phantom", "minecraft:item", WitherStormModConstants.MOD_ID + ":skybox",
            "minecraft:minecart", "minecraft:chest_minecart", "minecraft:tnt_minecart", "minecraft:hopper_minecart", "minecraft:command_block_minecart",
            "minecraft:boat", "minecraft:chest_boat", "minecraft:xp_orb", "misc:phlegm_container"
        ], closest: 3
    })) {
        if (!head.getProperty(WitherStormModConstants.MOD_ID + ":has_beam") || !entity.getComponent("type_family") ||
            entity.id === head.id || entity.id === parent.id || entity.getComponent("projectile") || !entity || !entity?.isValid ||
            entity instanceof Player && (entity.getGameMode() == GameMode.Creative || entity.getGameMode() == GameMode.Spectator || isPlayerUnderground(entity)) ||
            entity instanceof Player && head.hasTag("symbiont") || entity.getEffect("minecraft:invisibility") || entity instanceof Player && entity.isSneaking &&
            entity.getComponent("equippable") && (entity.getComponent("equippable")?.getEquipment(EquipmentSlot.Mainhand) && entity.getComponent("equippable")?.getEquipment(EquipmentSlot.Mainhand)?.typeId.includes("shield") ||
                entity.getComponent("equippable")?.getEquipment(EquipmentSlot.Offhand) && entity.getComponent("equippable")?.getEquipment(EquipmentSlot.Offhand)?.typeId.includes("shield")
            ) || entity.typeId == "minecraft:slime" && entity.getComponent("variant")?.value == 1 || entity.typeId == WitherStormModConstants.MOD_ID + ":formidibomb" && !entity.hasTag("pick_up") ||
            getCeilingBlock(entity.dimension, entity.location)
        ) continue;

        const targetedEntity = targets.get(entity.id);

        if (targetedEntity && targetedEntity !== head.id)
            continue;
        const pos = entity.getHeadLocation?.() ?? entity.location;

        const dx = pos.x - headPos.x;
        const dy = pos.y - headPos.y;
        const dz = pos.z - headPos.z;

        const distSq = dx * dx + dy * dy + dz * dz;

        if (distSq < closestDistSq) {
            closestDistSq = distSq;
            target = entity;
        }
    }

    if (target && head.getDynamicProperty(WitherStormModConstants.MOD_ID + ":has_target")) {
        // First frame of locking onto a target
        if (!head.getDynamicProperty("trackingTarget")) {
            state.currentXRot = head.getRotation().x;
            setProperty(head, "trackingTarget", true);
        }
        const pos = target.getHeadLocation?.() ?? target.location;
        const dx = pos.x - headPos.x;
        const dy = pos.y - headPos.y;
        const dz = pos.z - headPos.z;

        const horizontal = Math.sqrt(dx * dx + dz * dz);

        const yaw = Math.atan2(-dx, dz) * 180 / Math.PI;
        const pitch = -Math.atan2(dy, horizontal) * 180 / Math.PI;

        const parentYaw = parent.getRotation().y;
        const yawDiff = Math.abs(wrapDegrees(yaw - parentYaw));

        if (yawDiff <= 110) {
            targets.set(target.id, head.id);
            setProperty(target, "targeted", true)
            setProperty(head, WitherStormModConstants.MOD_ID + ":target_locked", true)
            state.currentYRot = lerpAngle(
                state.currentYRot,
                yaw,
                target.getComponent("type_family")?.hasTypeFamily("rocket") ? 0.4 : 0.04
            )
            state.currentXRot = lerp(
                state.currentXRot,
                pitch,
                target.getComponent("type_family")?.hasTypeFamily("rocket") ? 0.4 : 0.04
            )
            return {
                x: state.currentXRot,
                y: state.currentYRot
            };
        }
    }
    for (const [targetId, headId] of targets) {
        if (headId === head.id) {
            targets.delete(targetId);
            break;
        }
    }
    setProperty(head, "lockPitch", undefined)
    setProperty(head, "prevXrot", undefined)
    setProperty(head, "trackingTarget", undefined);
    setProperty(head, WitherStormModConstants.MOD_ID + ":target_locked", false)
    const parentYaw = parent.getRotation().y;

    if (state.nextTurnTime === undefined)
        state.nextTurnTime = system.currentTick + 40 + rangeValue(80, 140);

    if (state.turnSpeed === undefined)
        state.turnSpeed = 0.1;

    if (system.currentTick >= state.nextTurnTime && !hasFoundTarget) {
        const seed = hashId(head.id + "|" + system.currentTick);

        const r1 = (seed & 65535) / 65535;
        const r2 = ((seed >>> 16) & 65535) / 65535;

        const randomYaw = (r1 * 2 - 1) * 90;

        state.lerpYRot = Math.max(
            -90,
            Math.min(90, randomYaw)
        );
        state.lerpXRot = (r2 * 2 - 1) * 2.8;

        state.nextTurnTime =
            system.currentTick +
            Math.ceil(rangeValue(60, 100));

        if (hasBeam) state.turnSpeed = state.turnSpeed == 0 ? 0.04 : 0;
        if (!isTargetLocked)
            setProperty(head, WitherStormModConstants.MOD_ID + ":has_target", Math.random() <= 0.1 ? true : undefined)
    }

    if (!hasBeam) {
        state.turnSpeed = 0.8
        setProperty(head, WitherStormModConstants.MOD_ID + ":has_found_target", undefined)
    }
    if (!head.getProperty(WitherStormModConstants.MOD_ID + ":has_beam")) state.turnSpeed = 1.3
    if (head.dimension.getEntities({ location: head.location, maxDistance: 192 }).find(s => s.getComponent("type_family")?.hasTypeFamily("rocket"))) {
    }
    state.lerpXRot ??= 0;
    state.lerpYRot ??= 0
    state.idleX ??= 0;
    state.idleY ??= 0;

    state.idleX = lerp(
        state.idleX,
        state.lerpXRot,
        state.turnSpeed
    );

    state.idleY = lerpAngle(
        state.idleY,
        state.lerpYRot,
        state.turnSpeed
    );

    const hs = hashId(head.id);

    const p1 = 160 + ((hs >>> 28) & 15) - 7;
    const p2 = Math.floor(p1 * 0.63);
    const p3 = Math.floor(p1 * 1.71);

    const t1 =
        ((system.currentTick + (hs % p1)) * Math.PI * 2) / p1;

    const t2 =
        ((system.currentTick + ((hs * 3) % p2)) * Math.PI * 2) / p2;

    const t3 =
        ((system.currentTick + ((hs * 7) % p3)) * Math.PI * 2) / p3;

    const amp = 35;

    let yawT =
        wrapDegrees(
            parentYaw +
            Math.sin(t1) * amp * 0.55 +
            Math.sin(t2) * amp * 0.25 +
            state.idleY
        );

    let pitchT =
        Math.sin(t3) * (isSevered ? 1.1 : 1.7) +
        state.idleX;

    let dy = wrapDegrees(yawT - parentYaw);

    const lock = isSevered ? 70 : 110;

    dy = Math.max(-lock, Math.min(lock, dy));

    yawT = parentYaw + dy;

    pitchT = isSevered
        ? Math.max(-6, Math.min(78, pitchT))
        : Math.max(-65, Math.min(65, pitchT));

    const nextYaw = lerpAngle(
        currentRot.y,
        yawT,
        state.turnSpeed
    );

    const nextPitch = lerp(
        currentRot.x,
        pitchT,
        state.turnSpeed
    );
    state.currentXRot = nextPitch;
    state.currentYRot = nextYaw;

    return {
        x: 43 + Math.abs(nextPitch * 4),
        y: state.currentYRot
    };
}

export function updateHeadPositions(witherStorm: Entity) {
    if (!witherStorm?.isValid) return;

    const markVariantComp = witherStorm.getComponent("mark_variant");
    if (!markVariantComp) return;

    const heads = witherStorm.dimension.getEntities({
        families: ["wither_storm_head"]
    }).filter(head => getProperty(head, "stormId") === witherStorm.id);

    const phase = markVariantToPhase(witherStorm.typeId, markVariantComp.value);

    heads.forEach(head => {
        if (!head?.isValid) return;
        const headPos = getProperty(head, "head_pos") as number;
        const hasFoundTarget = getProperty(head, WitherStormModConstants.MOD_ID + ":has_found_target")
        if (!witherStorm) head.remove()
        try {
            const headPosition = {
                severeds: [
                    relativePosition(witherStorm, 0, 13.4, 12),
                    relativePosition(
                        witherStorm,
                        59.425 + ((witherStorm.getProperty(WitherStormModConstants.MOD_ID + ":segment1_x") as number) * 0.43),
                        21 + ((witherStorm.getProperty(WitherStormModConstants.MOD_ID + ":segment1_y_idle") as number) * 0.43),
                        46 - ((witherStorm.getProperty(WitherStormModConstants.MOD_ID + ":segment1_z") as number) * 0.43)
                    ),
                    relativePosition(witherStorm,
                        -61.425 + ((witherStorm.getProperty(WitherStormModConstants.MOD_ID + ":segment2_x") as number) * 0.43),
                        21 + ((witherStorm.getProperty(WitherStormModConstants.MOD_ID + ":segment2_y_idle") as number) * 0.43),
                        45.4 - ((witherStorm.getProperty(WitherStormModConstants.MOD_ID + ":segment2_z") as number) * 0.43)
                    ),
                ],
                severeds_9_heads: [
                    relativePosition(witherStorm, 0, 13.4, 12),
                    relativePosition(
                        witherStorm,
                        59.425 + ((witherStorm.getProperty(WitherStormModConstants.MOD_ID + ":segment1_x") as number) * 0.43),
                        21 + ((witherStorm.getProperty(WitherStormModConstants.MOD_ID + ":segment1_y_idle") as number) * 0.43),
                        46 - ((witherStorm.getProperty(WitherStormModConstants.MOD_ID + ":segment1_z") as number) * 0.43)
                    ),
                    relativePosition(witherStorm,
                        -61.425 + ((witherStorm.getProperty(WitherStormModConstants.MOD_ID + ":segment2_x") as number) * 0.43),
                        21 + ((witherStorm.getProperty(WitherStormModConstants.MOD_ID + ":segment2_y_idle") as number) * 0.43),
                        45.4 - ((witherStorm.getProperty(WitherStormModConstants.MOD_ID + ":segment2_z") as number) * 0.43)
                    ),
                    relativePosition(witherStorm, 7.8, 27.5, 18),
                    relativePosition(witherStorm, -11.6, 27.1, 12.6),
                    relativePosition(witherStorm,
                        57 + ((witherStorm.getProperty(WitherStormModConstants.MOD_ID + ":segment1_x") as number) * 0.43),
                        21 + ((witherStorm.getProperty(WitherStormModConstants.MOD_ID + ":segment1_y_idle") as number) * 0.43),
                        43.5 - ((witherStorm.getProperty(WitherStormModConstants.MOD_ID + ":segment1_z") as number) * 0.43)
                    ),
                    relativePosition(witherStorm,
                        68 + ((witherStorm.getProperty(WitherStormModConstants.MOD_ID + ":segment1_x") as number) * 0.43),
                        21 + ((witherStorm.getProperty(WitherStormModConstants.MOD_ID + ":segment1_y_idle") as number) * 0.43),
                        46.5 - ((witherStorm.getProperty(WitherStormModConstants.MOD_ID + ":segment1_z") as number) * 0.43)
                    ),
                    relativePosition(witherStorm,
                        -56.425 + ((witherStorm.getProperty(WitherStormModConstants.MOD_ID + ":segment2_x") as number) * 0.43),
                        21 + ((witherStorm.getProperty(WitherStormModConstants.MOD_ID + ":segment2_y_idle") as number) * 0.43),
                        41.2 - ((witherStorm.getProperty(WitherStormModConstants.MOD_ID + ":segment2_z") as number) * 0.43)
                    ),
                    relativePosition(witherStorm,
                        -66.425 + ((witherStorm.getProperty(WitherStormModConstants.MOD_ID + ":segment2_x") as number) * 0.43),
                        21 + ((witherStorm.getProperty(WitherStormModConstants.MOD_ID + ":segment2_y_idle") as number) * 0.43),
                        45.8 - ((witherStorm.getProperty(WitherStormModConstants.MOD_ID + ":segment2_z") as number) * 0.43)
                    )
                ],
                destroyer: [
                    relativePosition(witherStorm, 0, 13.4, 12),
                    relativePosition(witherStorm, 7.8, 26.5, 19.7),
                    relativePosition(witherStorm, -11.6, 27.1, 12.6)
                ]
            };

            const pos =
                phase >= 4 && phase <= 5.5
                    ? headPosition.destroyer
                    : phase == 6
                        ? headPosition.severeds
                        : phase > 6
                            ? headPosition.severeds_9_heads
                            : undefined;

            if (pos && pos[headPos] !== undefined) {
                const targetPos = pos[headPos];

                // Get or calculate smoothed position

                const state = getOrCreateRotationState(head);
                const nextRot = calculateWitherStormHeadRotation(head, witherStorm, state, targetPos);
                head.teleport(targetPos);
                const x = getProperty(head, "lockedBlockX") as number;
                const y = getProperty(head, "lockedBlockY") as number;
                const z = getProperty(head, "lockedBlockZ") as number;
                if (lookAtLockedBlock(head, state, head.location)) {
                    head.lookAt({ x: x, y: y, z: z })
                } else
                    head.setRotation(
                        {
                            x: Math.min(getProperty(head, WitherStormModConstants.MOD_ID + ":has_target") ? 72.5 : 50, nextRot.x),
                            y: hasFoundTarget ? head.getRotation().y : nextRot.y
                        }
                    )

            } else if (head.isValid) head.remove();
        } catch {
            if (head.isValid) head.remove();
        }
    });
}


// 2. Head rotation calculation and damage sweeps
const headHurtTimers = new Map<string, number>();

system.runInterval(() => {

    const processedHeads = new Set<string>();

    for (const dimension of dimensions) {

        const stormHeads = dimension.getEntities({ families: ["wither_storm_head"] });
        const witherStorms = dimension.getEntities({ type: "minecraft:ender_dragon" });


        for (const stormHead of stormHeads) {
            if (!stormHead.isValid)
                continue;
            processedHeads.add(stormHead.id);

            const stormId = getProperty(stormHead, "stormId");

            const stormExists = witherStorms.some(storm =>
                storm.id === stormId &&
                !storm.getProperty(
                    WitherStormModConstants.MOD_ID + ":death"
                ) &&
                !storm.getProperty(
                    WitherStormModConstants.MOD_ID + ":is_playing_dead"
                )
            );
            if (stormHead.typeId === "minecraft:ender_dragon" && !stormExists) {
                stormHead.remove();
                continue;
            }
            // Hurt animation timer
            let timer = headHurtTimers.get(stormHead.id) ?? 0;

            timer++;
            if (timer >= rangeValue(60, 120)) {
                timer = 0;
                if (
                    !stormHead.getProperty(WitherStormModConstants.MOD_ID + ":has_beam")
                ) {
                    if (Math.random() < 0.3) {

                        stormHead.playAnimation("animation.wither_storm_head.hurt");

                        playSound(stormHead.dimension, stormHead.location, 250, "mob.wither_storm.hurt", 4);

                    } else if (Math.random() > 0.7) {
                        stormHead.playAnimation("animation.wither_storm_head.shake");
                    }
                }
            }
            headHurtTimers.set(stormHead.id, timer);

            if (system.currentTick % 3 !== 0 || !stormHead.getProperty(WitherStormModConstants.MOD_ID + ":has_beam")) continue;
            const targets = dimension.getEntities({
                location: stormHead.location,
                maxDistance: 6,
                closest: 1,
                excludeFamilies: ["wither_storm", "block", "misc_sky", "ray"],
            });


            for (const target of targets) {
                if (!target.isValid) continue;
                if (target.typeId == "minecraft:creeper") target.triggerEvent("minecraft:start_exploding_near");
                target.applyDamage(4, { cause: EntityDamageCause.wither })
            }
        }
    }



    // Cleanup
    for (const id of headHurtTimers.keys()) {
        if (!processedHeads.has(id))
            headHurtTimers.delete(id);
    }


    for (const id of rotationStates.keys()) {
        if (!processedHeads.has(id)) {
            rotationStates.delete(id);
            headPosStates.delete(id);
            carrierRotStates.delete(id);
        }
    }

});
// 3. Heads periodic shooting event trigger
system.runInterval(() => {
    for (const dimension of dimensions) {
        const stormHeads = dimension.getEntities({
            type: "minecraft:ender_dragon",
            families: ["wither_storm_head"]
        });

        for (const stormHead of stormHeads) {
            if (rangeValue(0, 8) <= 1) stormHead.triggerEvent("shoot")
        }
    }
}, rangeValue(80, 100));

// 4. Head bite animation trigger on nearby hurt entities
world.afterEvents.entityDie.subscribe((event) => {
    const entity = event.deadEntity
    if (!entity?.isValid || entity.getComponent("type_family")?.hasTypeFamily("wither_storm")) return
    const head = entity.dimension.getEntities({ location: entity.location, families: ["wither_storm_head"], maxDistance: 7 })[0]
    if (head) head.playAnimation("animation.wither_storm_head.bite")
})

// Wither Storm body (ender_dragon) attacking heads
world.afterEvents.entityHurt.subscribe(({ damageSource: { damagingEntity }, hurtEntity }) => {
    if (!hurtEntity?.isValid || !hurtEntity) return
    const hurtId = hurtEntity.typeId
    if (damagingEntity?.typeId === "minecraft:ender_dragon") {
        if (!hurtEntity.getComponent("type_family")?.hasTypeFamily("wither_storm_head")) return
        if (hurtEntity.getComponent("type_family")?.hasTypeFamily("player") || hurtEntity.hasComponent("projectile")) return
        if (hurtId === "minecraft:creeper") {
            hurtEntity.triggerEvent("minecraft:start_exploding_near")
            return
        }
        hurtEntity.kill()
    }
})

// 5. Commanded Wither Head damage redirection
world.beforeEvents.entityHurt.subscribe(data => {
    const { damageSource, hurtEntity, damage } = data
    const { cause, damagingEntity } = damageSource

    const ridingEntity = hurtEntity.getComponent("riding")?.entityRidingOn
    if (hurtEntity.typeId === WitherStormModConstants.MOD_ID + ":commanded_wither_head") {
        if (cause === EntityDamageCause.magic) {
            data.cancel = true
            return
        }
        const variant = [
            (hurtEntity.getComponent("variant")?.value ?? 0) === 2,
            hurtEntity.getProperty(WitherStormModConstants.MOD_ID + ":has_beam") as boolean
        ]

        const result = variant.every(t => !!t) ? false : true
        data.cancel = result
        if (result) {
            system.run(() => {
                if (ridingEntity?.isValid) {
                    ridingEntity.applyDamage(damage, { cause, damagingEntity: damagingEntity?.isValid ? damagingEntity : undefined })
                }
            })
            return
        } else {
            system.run(() => {
                if (hurtEntity?.isValid) {
                    hurtEntity.getComponent("health")?.resetToMaxValue()
                }
            })
        }
    }
    if (damagingEntity?.typeId === WitherStormModConstants.MOD_ID + ":commanded_wither_head") {
        damageSource.damagingEntity = ridingEntity
    }
})

// 6. Commanded Wither Head phase events
world.afterEvents.dataDrivenEntityTrigger.subscribe(({ entity, eventId }) => {
    if (!entity?.isValid) return
    if (eventId.startsWith("phase")) {
        if (entity.typeId != WitherStormModConstants.MOD_ID + ":commanded_wither_head") return
        if ((entity.getComponent("variant")?.value ?? 0) === 3) return

        const ridingComp = entity.getComponent("riding")
        const riding = ridingComp?.entityRidingOn
        if (!riding?.isValid || !riding) return

        const markVariant = riding.getComponent("mark_variant")?.value ?? 0
        const evId = `phase${(markVariant < 4) ? "0" : "2"}`

        if (eventId === evId) return
        entity.triggerEvent(evId)
    }
})
export function offsetView(entity: Entity, degrees = 9) { // because the head's real rotation is 10 degrees more upwards than it looks
    const dir = entity.getViewDirection();

    // entity's right vector
    const right = {
        x: dir.z,
        y: 0,
        z: -dir.x
    };

    // normalize right vector
    const rl = Math.hypot(right.x, right.y, right.z);
    right.x /= rl;
    right.y /= rl;
    right.z /= rl;

    const rad = degrees * Math.PI / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);

    return {
        x:
            dir.x * cos +
            (right.y * dir.z - right.z * dir.y) * sin +
            right.x * (right.x * dir.x + right.y * dir.y + right.z * dir.z) * (1 - cos),

        y:
            dir.y * cos +
            (right.z * dir.x - right.x * dir.z) * sin +
            right.y * (right.x * dir.x + right.y * dir.y + right.z * dir.z) * (1 - cos),

        z:
            dir.z * cos +
            (right.x * dir.y - right.y * dir.x) * sin +
            right.z * (right.x * dir.x + right.y * dir.y + right.z * dir.z) * (1 - cos),
    };
}


world.beforeEvents.entityRemove.subscribe(({ removedEntity }) => {
    if (removedEntity.getProperty(WitherStormModConstants.MOD_ID + ":dragon_or_storm") != "head") return
    for (const player of removedEntity.dimension.getPlayers()) {
        system.run(() => {
            player.runCommand(`scriptevent ${WitherStormModConstants.MOD_ID}:beam on_exit`);
            setProperty(player, "beamId", undefined);
            player.setProperty(WitherStormModConstants.MOD_ID + ":is_beamed", false);
        })
    }
})
system.runInterval(() => {
    for (const dimension of dimensions) {
        const stormHeads = dimension.getEntities({ families: ["wither_storm_head"] })

        const headMap = new Map(stormHeads.map(head => [head.id, head]));

        for (const stormHead of stormHeads) {
            const entities = dimension.getEntities();
            const hitEntities = raycastEntities(stormHead, 196, 6.5, undefined, false, offsetView(stormHead), [
                WitherStormModConstants.MOD_ID + ":flaming_wither_skull",
                WitherStormModConstants.MOD_ID + ":blue_flaming_wither_skull", WitherStormModConstants.MOD_ID + ":falling_block", "minecraft:falling_block", "minecraft:arrow",
                "minecraft:fireball", "minecraft:dragon_fireball", "minecraft:ender_pearl", "minecraft:snowball",
                "minecraft:boat", "minecraft:armor_stand", "minecraft:painting", WitherStormModConstants.MOD_ID + ":skybox", "misc:phlegm_container"
            ], ["wither_storm", "block", "rocket", "misc_sky", "ray", "inanimate"]);
            const hitentities = new Set(
                hitEntities
                    .filter(entity => entity instanceof Entity)
                    .map(entity => entity.id)
            );

            for (const entity of entities) {
                if (!hitentities.has(entity.id) || !(entity instanceof Player) || entity.typeId != WitherStormModConstants.MOD_ID + ":formidibomb") {
                    setProperty(stormHead, WitherStormModConstants.MOD_ID + ":has_found_target", undefined)
                    setProperty(stormHead, "setXRotation", undefined)
                }
                if (getProperty(entity, "beamId") !== stormHead.id)
                    continue;

                if (
                    !stormHead.getProperty(WitherStormModConstants.MOD_ID + ":has_beam") ||
                    !hitentities.has(entity.id)
                ) {
                    if (entity instanceof Player) {
                        entity.setProperty(WitherStormModConstants.MOD_ID + ":is_beamed", false);
                        entity.runCommand(`scriptevent ${WitherStormModConstants.MOD_ID}:beam on_exit`);
                    }
                    entity.removeTag("absorbed")
                    setProperty(entity, "beamId", undefined);
                }
            }

            if (!stormHead.getProperty(WitherStormModConstants.MOD_ID + ":has_beam"))
                continue;

            for (const target of hitEntities) {
                setProperty(target, "beamId", stormHead.id);
                if (target instanceof Player) {
                    target.runCommand(`scriptevent ${WitherStormModConstants.MOD_ID}:beam on_entry`);

                    if (
                        target.getGameMode() === GameMode.Creative ||
                        target.getGameMode() === GameMode.Spectator ||
                        target.getProperty(WitherStormModConstants.MOD_ID + ":is_beamed") ||
                        stormHead.hasTag("symbiont") || getProperty(target, "immune")
                    ) continue;

                }
                if (target.typeId == "minecraft:item" && target.getComponent("item")?.itemStack.hasTag(WitherStormModConstants.MOD_ID + ":command_block_tool")) continue

                target.addTag("absorbed");
                if (target instanceof Player || target.typeId == WitherStormModConstants.MOD_ID + ":formidibomb") setProperty(stormHead, WitherStormModConstants.MOD_ID + ":has_found_target", true)
                const ownerId = targets.get(target.id);
                const pullHead = ownerId ? headMap.get(ownerId) ?? stormHead : stormHead;
                // console.warn(getProperty(stormHead, WitherStormModConstants.MOD_ID + ":has_found_target"))
                pullEntityWithVelocity(
                    target,
                    pullHead,
                    0.3,
                    undefined,
                    false
                );
            }
        }
    }
}, 1);

system.runInterval(() => {
    for (const dimension of dimensions) {
        for (const head of dimension.getEntities().filter(s => s.typeId == "minecraft:ender_dragon" && s.getProperty(WitherStormModConstants.MOD_ID + ":dragon_or_storm") == "head")) {
            if (!head || !head.isValid) continue

            const hit = head.dimension.getBlockFromRay(head.getHeadLocation(), offsetView(head), { maxDistance: 310, includeLiquidBlocks: false, includePassableBlocks: false });

            if (!hit || vectorLibrary.distance(head.dimension.getPlayers({ location: head.location, closest: 1 })[0].location, head.location) >= 512) {
                head.setProperty(WitherStormModConstants.MOD_ID + ":beam_scale", 0.5)
                continue;
            }

            const block = hit.block;
            const blockLocation = block.location;

            const dx = blockLocation.x + 0.5 - head.getHeadLocation().x;
            const dy = blockLocation.y + 0.5 - head.getHeadLocation().y;
            const dz = blockLocation.z + 0.5 - head.getHeadLocation().z;

            const distance = Math.sqrt(dx * dx + dy * dy + dz * dz);

            const scale = -0.25 + Math.min(distance / 256, 1) * 0.8;
            head.setProperty(WitherStormModConstants.MOD_ID + ":beam_scale", scale)
        }
    }
}, 5);
