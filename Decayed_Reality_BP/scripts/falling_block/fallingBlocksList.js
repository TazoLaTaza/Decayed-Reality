export const fallingBlocks = [
    {
        identifier: "decayed:withered_sand_block",
        entity: "decayed:withered_sand_block_entity",
        item: "decayed:withered_sand_block",
        particle: "custom:sand_block_particle",
        sound: {
            name: "dig.sand",
            volume: 100,
            pitch: 1
        }
    },
    {
        identifier: "decayed:concrete_powder",
        entity: "decayed:concrete_powder_entity",
        item: "decayed:concrete_powder",
        particle: "custom:concrete_powder_particle",
        sound: "dig.gravel",
        type: "concrete_powder",
        inWaterBlock: "minecraft:white_concrete"
    },
    {
        identifier: "decayed:withered_roots",
        entity: "decayed:withered_roots_entity",
        type: "layers",
        maxLayers: 8,
        layerState: "custom:layer_state",
        layerProperty: "falling_block:layers"
    }
];
