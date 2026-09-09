import { Dimension, Vector3, BlockRecordPlayerComponent } from "@minecraft/server"

export class VanillaJukeBox {
    private activeJukeboxes = new Map<string, Vector3>()

    static posKey(pos: Vector3): string {
        return `${Math.floor(pos.x)},${Math.floor(pos.y)},${Math.floor(pos.z)}`
    }

    scanForActiveJukeboxes(dimension: Dimension, center: Vector3, radius: number): void {
        // Find players within range of the storm (e.g. radius)
        const players = dimension.getPlayers({
            location: center,
            maxDistance: radius
        })

        for (const player of players) {
            if (!player.isValid) continue
            const ploc = player.location
            const px = Math.floor(ploc.x)
            const pz = Math.floor(ploc.z)
            
            // Scan X/Z in a 24-block radius around player, checking topmost block and 8 blocks below
            const scanRadius = 24
            for (let x = px - scanRadius; x <= px + scanRadius; x += 2) {
                for (let z = pz - scanRadius; z <= pz + scanRadius; z += 2) {
                    try {
                        const block = dimension.getTopmostBlock({ x, z })
                        if (!block) continue
                        const by = block.location.y
                        for (let y = by; y >= by - 8; y--) {
                            const checkBlock = dimension.getBlock({ x, y, z })
                            if (!checkBlock) continue
                            if (checkBlock.typeId === "minecraft:jukebox") {
                                const recordPlayer = checkBlock.getComponent("record_player") as BlockRecordPlayerComponent | undefined
                                if (recordPlayer && recordPlayer.isPlaying()) {
                                    const key = VanillaJukeBox.posKey(checkBlock.location)
                                    this.activeJukeboxes.set(key, { x: checkBlock.location.x, y: checkBlock.location.y, z: checkBlock.location.z })
                                }
                            }
                        }
                    } catch (e) {
                        // ignore chunk loading error
                    }
                }
            }
        }
    }

    prune(dimension: Dimension, center: Vector3, maxDistance: number): void {
        for (const [key, pos] of this.activeJukeboxes.entries()) {
            try {
                // Check distance
                const dx = pos.x - center.x
                const dy = pos.y - center.y
                const dz = pos.z - center.z
                const distSq = dx * dx + dy * dy + dz * dz
                if (distSq > maxDistance * maxDistance) {
                    this.activeJukeboxes.delete(key)
                    continue
                }

                // Check if still playing
                const block = dimension.getBlock(pos)
                if (!block || block.typeId !== "minecraft:jukebox") {
                    this.activeJukeboxes.delete(key)
                    continue
                }

                const recordPlayer = block.getComponent("record_player") as BlockRecordPlayerComponent | undefined
                if (!recordPlayer || !recordPlayer.isPlaying()) {
                    this.activeJukeboxes.delete(key)
                }
            } catch (e) {
                this.activeJukeboxes.delete(key)
            }
        }
    }

    getActivePositions(): Vector3[] {
        return Array.from(this.activeJukeboxes.values())
    }

    hasActiveJukeboxes(): boolean {
        return this.activeJukeboxes.size > 0
    }

    getNearestJukebox(pos: Vector3): Vector3 | undefined {
        let nearest: Vector3 | undefined = undefined
        let minDistSq = Infinity

        for (const jpos of this.activeJukeboxes.values()) {
            const dx = jpos.x - pos.x
            const dy = jpos.y - pos.y
            const dz = jpos.z - pos.z
            const distSq = dx * dx + dy * dy + dz * dz
            if (distSq < minDistSq) {
                minDistSq = distSq
                nearest = jpos
            }
        }

        return nearest
    }

    clear(): void {
        this.activeJukeboxes.clear()
    }
}
