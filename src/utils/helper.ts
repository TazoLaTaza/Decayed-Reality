import { ItemStack, Direction, GameMode } from '@minecraft/server';
import type { Block, Dimension, Player, Vector3 } from '@minecraft/server';
export function decrementStack(player:Player):void {
    if(player.getGameMode()===GameMode.Creative)
        return;
    const inventory=player.getComponent('minecraft:inventory')?.container;
    const item=inventory?.getItem(player.selectedSlotIndex);
    if(!inventory||!item)return;
    if (item.amount == 1)
        inventory.setItem(player.selectedSlotIndex, undefined);
    else
        inventory.setItem(player.selectedSlotIndex, new ItemStack(item.typeId, item.amount - 1));
}
export function updateLiquidBlock(dimension:Dimension,location:Vector3):void {
    dimension.setBlockType(location, 'minecraft:bedrock');
    dimension.setBlockType(location, 'minecraft:air');
}
export function updateIfAir(dimension:Dimension,block:Block,blockLocation:Vector3):void {
    if (block.typeId == 'minecraft:air')
        updateLiquidBlock(dimension, blockLocation);
}
export const DirectionType = {
    HORIZONTAL: [
        Direction.North,
        Direction.South,
        Direction.West,
        Direction.East
    ]
};
export function getOppositeDirection(direction:Direction):Direction|undefined {
    switch (direction) {
        case Direction.Up:
            return Direction.Down;
        case Direction.Down:
            return Direction.Up;
        case Direction.North:
            return Direction.South;
        case Direction.East:
            return Direction.West;
        case Direction.South:
            return Direction.North;
        case Direction.West:
            return Direction.East;
        default:
            break;
    }
}
export function doesBlockBlockMovement(block:Block):boolean {
    return (block.typeId != 'minecraft:cobweb' &&
        block.typeId != 'minecraft:bamboo_sapling' &&
        !block.isLiquid &&
        !block.isAir);
}
export const cardinalSides = Object.freeze({
    north: { left: 'east', right: 'west', },
    south: { left: 'west', right: 'east', },
    west: { left: 'north', right: 'south', },
    east: { left: 'south', right: 'north', }
});
