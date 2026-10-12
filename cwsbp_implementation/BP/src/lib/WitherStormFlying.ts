import { Entity, Vector3 } from "@minecraft/server"
import { WitherStormModConstants } from "../Constants"
import { rangeValue, setProperty } from "../exports"
import { WitherStormModConfig } from "../config"

export interface FlyingConfig {
    dynamicFlyingHeight: boolean       // Java: WitherStormModConfig.SERVER.dynamicFlyingHeight
    flyingHeight: number               // Java: WitherStormModConfig.SERVER.flyingHeight (default 10)
    dynamicFlyingHeightTime: number    // Java: WitherStormModConfig.SERVER.dynamicFlyingHeightTime (default 30, in seconds)
    normalFlyingSpeed: number          // Java: WitherStormModConfig.SERVER.normalFlyingSpeed (default 0.06)
    chasingFlyingSpeed: number         // Java: WitherStormModConfig.SERVER.chasingFlyingSpeed (default 0.15)
    shouldChaseWhenTargetStopped: boolean // Java: WitherStormModConfig.SERVER.shouldChaseWhenTargetStopped
}

export const DEFAULT_FLYING_CONFIG: FlyingConfig = {
    dynamicFlyingHeight: true,
    flyingHeight: 95,
    dynamicFlyingHeightTime: 30,
    normalFlyingSpeed: 0.06,
    chasingFlyingSpeed: 0.15,
    shouldChaseWhenTargetStopped: true,
}

export class WitherStormFlying {
    private currentFlyingHeight: number = 95
    private lastFlyingSwitchTime: number = 0

    // Java line 705-729: Scans radius for highest terrain, returns Y velocity
    getHeightToAscendTo(
        storm: Entity,
        currentVelocityY: number,
        desiredHeight: number,
        ascendSpeed: number,
        phase: number
    ): number {
        let finalHeightY = currentVelocityY
        const dimension = storm.dimension
        const loc = storm.location

        // Approximate radius from phase
        let radius = 2
        if (phase === 4) radius = 6
        else if (phase === 5) radius = 12
        else if (phase >= 6) radius = 18

        let highest = -140

        const checkCoords = [
            { x: 0, z: 0 },
            { x: -radius, z: 0 },
            { x: radius, z: 0 },
            { x: 0, z: -radius },
            { x: 0, z: radius }
        ]

        for (const coord of checkCoords) {
            try {
                const block = dimension.getTopmostBlock({
                    x: loc.x + coord.x,
                    z: loc.z + coord.z
                })
                if (block && block.location.y > highest) {
                    highest = block.location.y
                }
            } catch (e) {
                // ignore
            }
        }

        if (highest === -140) {
            try {
                const block = dimension.getTopmostBlock(loc)
                if (block) highest = block.location.y
            } catch (e) { }
        }

        const heightToAscendTo = highest + desiredHeight
        if (loc.y < heightToAscendTo || (loc.y < heightToAscendTo + 5.0)) {
            finalHeightY = (heightToAscendTo - loc.y) * ascendSpeed
        }
        // console.warn(finalHeightY)
        return finalHeightY
    }

    // Java line 580-587: Phase-aware speed calculation
    getFlyingSpeed(
        phase: number,
        distToTarget: number,
        isChasing: boolean,
        config: FlyingConfig
    ): number {
        if (phase > 3) {
            let flyingSpeed = 0.05 // Base speed equivalent
            if (isChasing) {
                flyingSpeed += Math.min(config.chasingFlyingSpeed, distToTarget * 0.001)
            } else if (distToTarget > 205.0) {
                flyingSpeed += config.normalFlyingSpeed + 0.15
            } else {
                flyingSpeed += config.normalFlyingSpeed
            }
            return flyingSpeed
        }
        return 0.03 // SLOW_FLYING_SPEED
    }

    // Java line 568-578: Should the storm speed up to chase?
    shouldSpeedUp(
        storm: Entity,
        targetPos: Vector3 | undefined,
        phase: number,
        isDistracted: boolean,
        config: FlyingConfig,
        isTargetStationary: boolean
    ): boolean {
        if (phase >= 4 && config.shouldChaseWhenTargetStopped && targetPos) {
            const loc = storm.location
            const dx = targetPos.x - loc.x
            const dy = targetPos.y - loc.y
            const dz = targetPos.z - loc.z
            const dist = Math.sqrt(dx * dx + dy * dy + dz * dz)
            return isTargetStationary && dist > 122.0 && !isDistracted
        }
        return false
    }

    // Java line 661-702: Full velocity calculation
    doFlying(
        storm: Entity,
        currentVelocity: Vector3,
        target: Entity | Vector3 | undefined,
        phase: number,
        config: FlyingConfig,
        isDistracted: boolean,
        currentTick: number,
        isTargetStationary: boolean
    ): Vector3 {
        let ascendSpeed = 0.02
        if (phase > 3) {
            if (!config.dynamicFlyingHeight) {
                this.currentFlyingHeight = config.flyingHeight
                ascendSpeed = 0.005
            } else {
                const timeDiff = currentTick - this.lastFlyingSwitchTime
                if (this.lastFlyingSwitchTime === 0 || timeDiff >= config.dynamicFlyingHeightTime * 20) {
                    this.lastFlyingSwitchTime = currentTick
                    this.currentFlyingHeight = Math.floor(rangeValue(60, 80)) // 60-80
                }
            }
        } else {
            this.currentFlyingHeight = 10
        }
        setProperty(storm, WitherStormModConstants.MOD_ID + ":is_chasing", isTargetStationary)

        const finalHeight = this.getHeightToAscendTo(storm, currentVelocity.y, this.currentFlyingHeight, ascendSpeed, phase)
        let velX = currentVelocity.x
        let velY = 0
        let velZ = currentVelocity.z

        const targetPos = target instanceof Entity ? target.location : target
        if (targetPos) {
            const loc = storm.location
            const dx = targetPos.x - loc.x
            const dz = targetPos.z - loc.z
            const horizontalDist = Math.sqrt(dx * dx + dz * dz)
            const getTopmostBlock = storm.dimension.getTopmostBlock(storm.location, storm.location.y)?.y
            const heightAboveGround = Math.floor(storm.location.y - (getTopmostBlock ? getTopmostBlock : 0))
            const isChasing = this.shouldSpeedUp(storm, targetPos, phase, isDistracted, config, isTargetStationary)
            const speed = this.getFlyingSpeed(phase, horizontalDist, isChasing, config) + (isChasing && target instanceof Entity && isTargetStationary ? phase >= 6 ? 0.28 : 0.1 : 0)

            if (phase < 4) {
                if (horizontalDist > 4) {
                    const normX = dx / horizontalDist
                    const normZ = dz / horizontalDist
                    velX = velX * 0.4 + normX * 0.3
                    velZ = velZ * 0.4 + normZ * 0.3
                }
            } else {
                const minDistanceSq = target instanceof Entity ? 19200.0 : 6000.0
                const distSq = dx * dx + dz * dz
                if (distSq > minDistanceSq) {
                    const normX = dx / horizontalDist
                    const normZ = dz / horizontalDist
                    velX = velX * 0.4 + normX * speed
                    velZ = velZ * 0.4 + normZ * speed
                }
                const targetHeight = WitherStormModConfig.flyingHeight;
                const heightDifference = heightAboveGround - targetHeight;

                if (heightDifference > 3) {
                    velY = -0.1;
                } else if (heightDifference < -3) {
                    velY = finalHeight;
                } else {
                    velY = 0;
                }
            }
        }

        return { x: velX, y: velY, z: velZ }
    }
}