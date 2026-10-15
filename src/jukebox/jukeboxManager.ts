import { scheduleNextTick as deferNextTick, scheduleTimeout as deferTimeout } from "../core/Scheduler.js";
import { reportCaughtError } from "../core/diagnostics.js";
import { clearScheduledRun, scheduleInterval } from "../core/Scheduler.js";
import { EquipmentSlot, EntityEquippableComponent, GameMode, system, ItemStack, BlockInventoryComponent } from '@minecraft/server';
import type { Block, Dimension, Entity, BlockPermutation, Vector3, Player } from '@minecraft/server';
import { musicDiscs } from './musicDiscs.js';
import { randomNum, randomWholeNum } from '../utils/randomNumbers.js';

export enum JukeboxStates {
    Playing_Disc = "moremusicdiscs:playing_disc",
    Vanilla_Disc_1 = "moremusicdiscs:vanilla_disc_1",
    Vanilla_Disc_2 = "moremusicdiscs:vanilla_disc_2",
    Custom_Disc_1 = "moremusicdiscs:custom_disc_1"
}

const states = [
    JukeboxStates.Vanilla_Disc_1,
    JukeboxStates.Vanilla_Disc_2,
    JukeboxStates.Custom_Disc_1
];

export enum HopperLocations {
    Up = "up",
    North = "north",
    South = "south",
    East = "east",
    West = "west"
}

interface JukeboxPlayback {
    checkRun?: number;
    endRun?: number;
    noteRun?: number;
}

const playingJukeboxes: Record<string, JukeboxPlayback> = {};

export class jukeboxManager {
    static jukeboxID = 'moremusicdiscs:jukebox';

    static tick(block: Block, dimension: Dimension) {
        const center = block.center();
        const players = this.getPlayersInRadius(center, dimension, 40);
        if (!players[0])
            return;
        const isPlayingDisc = (block.permutation as any).getState(JukeboxStates.Playing_Disc);
        if (isPlayingDisc) {
            if (!playingJukeboxes[`${block.dimension.id}.${JSON.stringify(block.location)}`]) {
                block.setPermutation((block.permutation as any).withState(JukeboxStates.Playing_Disc, false));
                const discData = this.getPlayingDisc(block.permutation);
                if (discData)
                    this.stopSoundInRadius(discData.data.sound.id, block.location, block.dimension, 100);
            }
            return;
        }
        const discData = this.getPlayingDisc(block.permutation);
        if (discData) {
            const hopper = this.getOutputHopper(block);
            if (!hopper)
                return;
            const inv = this.getInventory(hopper);
            if (!inv)
                return;
            if (!inv.container)
                return;
            if (inv.container.emptySlotsCount <= 0)
                return;
            const item = new ItemStack(discData.id, 1);
            inv.container.addItem(item);
            this.clearDisc(block);
        }
        else {
            const hoppers = this.getConnectedHoppers(block, dimension);
            if (!hoppers[0])
                return;
            let found = false;
            for (const hopper of hoppers) {
                if (found)
                    return;
                const inv = this.getInventory(hopper);
                if (!inv)
                    continue;
                if (!inv.container)
                    continue;
                for (let i = 0; i < inv.container.size; i++) {
                    if (found)
                        return;
                    const item = inv.container.getItem(i);
                    if (!item)
                        continue;
                    const disc = (musicDiscs as Record<string, any>)[item.typeId];
                    if (!disc)
                        continue;
                    this.playDisc(block, dimension, disc, item.typeId);
                    inv.container.setItem(i, undefined);
                    found = true;
                }
            }
        }
    }
    static getInventory(block: Block): BlockInventoryComponent | undefined {
        const inv = block.getComponent(BlockInventoryComponent.componentId);
        return inv as BlockInventoryComponent | undefined;
    }
    static interactWithJukebox(block: Block, player?: Player): void {
        if (!player) return;
        const dimension = block.dimension;
        const disc = this.getPlayingDisc(block.permutation);
        const center = block.center();
        if (!disc) {
            const equippable = player.getComponent(EntityEquippableComponent.componentId) as EntityEquippableComponent | undefined;
            const mainhand = equippable?.getEquipmentSlot(EquipmentSlot.Mainhand);
            if (!mainhand)
                return;
            const item = mainhand.getItem();
            if (!item)
                return;
            const discdata = (musicDiscs as Record<string, any>)[item.typeId];
            if (!discdata)
                return;
            if(player.getGameMode()!==GameMode.Creative)
                mainhand.setItem(undefined);
            this.playDisc(block, dimension, discdata, item.typeId);
        }
        else {
            this.stopSoundInRadius(disc.data.sound.id, center, dimension, 100);
            const item = new ItemStack(disc.id, 1);
            const itemEntity = this.spawnItemAnywhere(item, { x: center.x, y: center.y + 0.5, z: center.z }, block.dimension);
            itemEntity.applyImpulse({ x: randomNum(-0.2, 0.2), y: 0.2, z: randomNum(-0.2, 0.2) });
            this.clearDisc(block);
            this.stopPlayback(block.location,dimension);
        }
    }
    static getConnectedHoppers(mainblock: Block, dimension: Dimension): Block[] {
        const blockLoc = mainblock.location;
        const hoppers: Block[] = [];
        const directions = [HopperLocations.Up, HopperLocations.North, HopperLocations.South, HopperLocations.East, HopperLocations.West];
        for (const dir of directions) {
            let loc: Vector3 | undefined = undefined;
            switch (dir) {
                case HopperLocations.Up:
                    loc = { x: 0, y: 1, z: 0 };
                    break;
                case HopperLocations.North:
                    loc = { x: 0, y: 0, z: -1 };
                    break;
                case HopperLocations.South:
                    loc = { x: 0, y: 0, z: 1 };
                    break;
                case HopperLocations.East:
                    loc = { x: 1, y: 0, z: 0 };
                    break;
                case HopperLocations.West:
                    loc = { x: -1, y: 0, z: 0 };
                    break;
            }
            let block: Block | undefined = undefined;
            if (loc == undefined)
                continue;
            try {
                block = dimension.getBlock({ x: blockLoc.x + loc.x, y: blockLoc.y + loc.y, z: blockLoc.z + loc.z });
            }
            catch(error){reportCaughtError("jukebox/jukeboxManager","block = dimension.getBlock({ x: blockLoc.x + loc.x, y: blockLoc.y + loc.y, z: blockLoc.z + loc.z }); at source line 147",error); }
            if (!block)
                continue;
            if (block.typeId != "minecraft:hopper")
                continue;
            let connectedValue: HopperLocations | undefined = undefined;
            const facing = block.permutation.getState("facing_direction");
            switch (facing) {
                case 0:
                    connectedValue = HopperLocations.Up;
                    break;
                case 3:
                    connectedValue = HopperLocations.North;
                    break;
                case 2:
                    connectedValue = HopperLocations.South;
                    break;
                case 4:
                    connectedValue = HopperLocations.East;
                    break;
                case 5:
                    connectedValue = HopperLocations.West;
                    break;
            }
            if (connectedValue == undefined)
                continue;
            if (connectedValue != dir)
                continue;
            hoppers.push(block);
        }
        return hoppers;
    }
    static getOutputHopper(block: Block): Block | undefined {
        let hopper: Block | undefined = undefined;
        try {
            hopper = block.below(1);
        }
        catch(error){reportCaughtError("jukebox/jukeboxManager","hopper = block.below(1); at source line 184",error); }
        if (!hopper)
            return undefined;
        if (hopper.typeId != "minecraft:hopper")
            return undefined;
        return hopper;
    }
    static playDisc(block: Block, dimension: Dimension, discdata: any, discName: string): void {
        const center = block.center();
        const location = block.location;
        const key=`${dimension.id}.${JSON.stringify(location)}`;
        this.stopPlayback(location,dimension);
        const playback: JukeboxPlayback={};
        playingJukeboxes[key]=playback;
        dimension.playSound(discdata.sound.id, center, { volume: discdata.sound.volume });
        this.setDisc(block, discName);
        this.getPlayersInRadius(center, dimension, 20).forEach((player: Player) => {
            player.onScreenDisplay.setActionBar(`§dNow Playing: ${discdata.musicName} - ${discdata.artist}`);
        });
        this.playNotes(location, dimension, discName,playback);
        let canceled = false;
        let tick = 0;
        const interval = scheduleInterval("jukebox/jukeboxManager","background",() => {
            if(playingJukeboxes[key]!==playback){clearScheduledRun(interval);return;}
            tick++;
            if ((tick * 10) > discdata.sound.tickLength) {
                clearScheduledRun(interval);
                return;
            }
            let newBlock = undefined;
            try {
                newBlock = dimension.getBlock(location);
            }
            catch(error){reportCaughtError("jukebox/jukeboxManager","newBlock = dimension.getBlock(location); at source line 213",error); }
            if (!newBlock)
                return;
            if (newBlock.typeId != this.jukeboxID) {
                canceled = true;
                this.stopPlayback(location,dimension);
                return;
            }
            const newdiscdata = this.getPlayingDisc(newBlock.permutation);
            if (!newdiscdata) {
                canceled = true;
                this.stopPlayback(location,dimension);
                return;
            }
            if (newdiscdata.id != discName) {
                canceled = true;
                this.stopPlayback(location,dimension);
                return;
            }
        }, 10);
        playback.checkRun=interval;
        playback.endRun=deferTimeout("jukebox/jukeboxManager","gameplay",() => {
            if(playingJukeboxes[key]!==playback)return;
            this.stopPlayback(location,dimension);
            if (canceled)
                return;
            let newBlock = undefined;
            try {
                newBlock = dimension.getBlock(location);
            }
            catch(error){reportCaughtError("jukebox/jukeboxManager","newBlock = dimension.getBlock(location); at source line 240",error); }
            if (!newBlock)
                return;
            if (newBlock.typeId != this.jukeboxID)
                return;
            const newdiscdata = this.getPlayingDisc(newBlock.permutation);
            if (!newdiscdata)
                return;
            if (newdiscdata.id != discName)
                return;
            (newBlock.permutation as any).withState(JukeboxStates.Playing_Disc, false);
            this.stopSoundInRadius(newdiscdata.data.sound.id, center, dimension, 100);
        }, discdata.sound.tickLength);
    }
    static breakJukebox(data: { block: Block; dimension: Dimension; player?: Player; destroyedBlockPermutation: BlockPermutation }): void {
        const { block, dimension } = data;
        this.stopPlayback(block.location,dimension);
        const playingDisc = this.getPlayingDisc(data.destroyedBlockPermutation);
        if (!playingDisc)
            return;
        const item = new ItemStack(playingDisc.id, 1);
        const center = block.center();
        const itemEntity = this.spawnItemAnywhere(item, { x: center.x, y: center.y + 0.5, z: center.z }, block.dimension);
        itemEntity.applyImpulse({ x: randomNum(-0.2, 0.2), y: 0.2, z: randomNum(-0.2, 0.2) });
        this.stopSoundInRadius(playingDisc.data.sound.id, center, block.dimension, 100);
    }
    static stopSoundInRadius(soundID: string, location: Vector3, dimension: Dimension, radius: number): void {
        const players = this.getPlayersInRadius(location, dimension, radius);
        for (const player of players) {
            if (player.isValid)
                player.runCommand(`stopsound @s  ${soundID}`);
        }
    }
    static getPlayingDisc(permutation: BlockPermutation): { id: string; data: any } | undefined {
        let disc: { id: string; data: any } | undefined = undefined;
        for (const state of states) {
            const data = (permutation as any).getState(state);
            if (data && data != "none") {
                disc = { id: data, data: (musicDiscs as Record<string, any>)[data] };
                break;
            }
        }
        return disc;
    }
    static getPlayersInRadius(location: Vector3, dimension: Dimension, radius: number): Player[] {
        return dimension.getPlayers({ location: location, maxDistance: radius });
    }
    static spawnItemAnywhere(item: ItemStack, location: Vector3, dimension: Dimension): Entity {
        const itemEntity = dimension.spawnItem(item, { x: location.x, y: 100, z: location.z });
        itemEntity.teleport(location);
        return itemEntity;
    }
    static clearDisc(block: Block): void {
        block.setPermutation((block.permutation as any).withState("moremusicdiscs:playing_disc", false));
        for (const state of states) {
            block.setPermutation((block.permutation as any).withState(state, "none"));
        }
    }
    static setDisc(block: Block, id: string): void {
        for (const state of states) {
            block.setPermutation((block.permutation as any).withState("moremusicdiscs:playing_disc", true));
            try {
                block.setPermutation((block.permutation as any).withState(state, id));
            }
            catch(error){reportCaughtError("jukebox/jukeboxManager","block.setPermutation(block.permutation.withState(state, id)); at source line 306",error); }
        }
    }
    static stopPlayback(location: Vector3, dimension: Dimension): void {
        const key=`${dimension.id}.${JSON.stringify(location)}`,playback=playingJukeboxes[key];
        if(!playback)return;
        for(const handle of [playback.noteRun,playback.checkRun,playback.endRun])if(handle!==undefined)clearScheduledRun(handle);
        delete playingJukeboxes[key];
    }
    static playNotes(location: Vector3, dimension: Dimension, playingID: string, playback: JukeboxPlayback): void {
        function tick() {
            if(playingJukeboxes[`${dimension.id}.${JSON.stringify(location)}`]!==playback)return;
            const players = jukeboxManager.getPlayersInRadius(location, dimension, 30);
            if (players[0] != undefined) {
                let block: Block | undefined = undefined;
                try {
                    block = dimension.getBlock(location);
                }
                catch(error){reportCaughtError("jukebox/jukeboxManager","block = dimension.getBlock(location); at source line 317",error); }
                if (block == undefined)
                    return;
                const isPlayingDisc = (block.permutation as any).getState(JukeboxStates.Playing_Disc);
                if (!isPlayingDisc)
                    return;
                if (block.typeId != jukeboxManager.jukeboxID)
                    return;
                const playingDisc = jukeboxManager.getPlayingDisc(block.permutation);
                if (!playingDisc)
                    return;
                if (playingDisc.id != playingID)
                    return;
                const center = block.center();
                try {
                    dimension.spawnParticle("minecraft:note_particle", { x: center.x, y: center.y + 0.6, z: center.z });
                }
                catch(error){reportCaughtError("jukebox/jukeboxManager","dimension.spawnParticle(\"minecraft:note_particle\", { x: center.x, y: center.y + 0.6, z: center.z }); at source line 334",error); }
            }
            let randomtick = randomWholeNum(10, 20);
            playback.noteRun=deferTimeout("jukebox/jukeboxManager","gameplay",() => {
                tick();
            }, randomtick);
        }
        tick();
    }
}
