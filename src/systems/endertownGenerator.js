import { StructureAnimationMode, StructureRotation, system, world } from "@minecraft/server";
import { MessageFormData } from "@minecraft/server-ui";

const GENERATED_PROP="endertown_generated";
const BASE_Y=45;
const ANIMATION_SECONDS=2;
const ANIMATION_TICKS=ANIMATION_SECONDS*20;
const LAUNCH_INTERVAL_TICKS=16;
const ENTRANCE={x:238,y:65,z:-290};

const X_OFFSETS=[0,64,128,192,256,320];
const Z_OFFSETS=[0,-64,-128,-192,-256,-294];
const COLS=["a","b","c","d","e","f"];

const STRUCTURE_GRID=[];

for(let xIndex=0;xIndex<X_OFFSETS.length;xIndex++){
  for(let zIndex=0;zIndex<COLS.length;zIndex++){
    STRUCTURE_GRID.push({
      id:`mystructure:endertown${xIndex+1}${COLS[zIndex]}`,
      location:{
        x:X_OFFSETS[xIndex],
        y:BASE_Y,
        z:Z_OFFSETS[zIndex]
      }
    });
  }
}

let generating=false;
let index=0;
let activeDimension;

const players=()=>{try{return world.getAllPlayers()}catch{return[]}};

const sendAll=message=>{
  for(const player of players()){
    try{player.sendMessage(message)}catch{}
  }
};

const reset=()=>{
  generating=false;
  index=0;
  activeDimension=undefined;
};

const fail=(message,detail)=>{
  reset();
  if(detail)console.error(`[Endertown] ${detail}`);
  sendAll(message);
};

const validateStructures=()=>{
  try{
    const ids=new Set(world.structureManager.getPackStructureIds());
    const missing=STRUCTURE_GRID.filter(piece=>!ids.has(piece.id));

    for(const piece of missing){
      console.error(`[Endertown] Missing required structure: ${piece.id}`);
    }

    return missing;
  }catch(error){
    console.error(`[Endertown] Could not validate structures: ${error}`);
    return null;
  }
};

const showTeleportPrompt=(player,dimension)=>{
  const form=new MessageFormData()
    .title("§5Endertown")
    .body("§fEndertown has been generated.\n\n§7Would you like to teleport to the entrance?")
    .button1("Stay here")
    .button2("§aTeleport");

  try{
    form.show(player).then(result=>{
      if(result.canceled||result.selection!==1)return;

      try{
        if(!player.isValid)return;

        player.teleport(ENTRANCE,{
          dimension,
          keepVelocity:false,
          checkForBlocks:false
        });
      }catch(error){
        console.error(`[Endertown] Teleport failed for ${player.name}: ${error}`);
      }
    }).catch(error=>{
      console.warn(`[Endertown] Teleport prompt failed for ${player.name}: ${error}`);
    });
  }catch(error){
    console.warn(`[Endertown] Could not open teleport prompt for ${player.name}: ${error}`);
  }
};

const complete=()=>{
  if(!generating)return;

  const dimension=activeDimension;

  try{
    world.setDynamicProperty(GENERATED_PROP,true);
  }catch(error){
    fail(
      "§5[Endertown] §cGeneration failed. Check the server log.",
      `Could not save generated state: ${error}`
    );
    return;
  }

  reset();

  console.info("[Endertown] Generation completed successfully: 36/36 structures.");
  sendAll("§5[Endertown] §aEndertown generated successfully! §7(36/36 sections placed)");

  system.run(()=>{
    for(const player of players())showTeleportPrompt(player,dimension);
  });
};

const placeNext=()=>{
  if(!generating)return;

  const piece=STRUCTURE_GRID[index];

  if(!piece||!activeDimension){
    fail(
      "§5[Endertown] §cGeneration failed. Check the server log.",
      "Generation state became invalid."
    );
    return;
  }

  try{
    world.structureManager.place(piece.id,activeDimension,piece.location,{
      rotation:StructureRotation.Rotate270,
      includeEntities:true,
      waterlogged:false,
      animationMode:StructureAnimationMode.Blocks,
      animationSeconds:ANIMATION_SECONDS
    });
  }catch(error){
    fail(
      "§5[Endertown] §cGeneration failed. Check the server log.",
      `Failed ${piece.id} at (${piece.location.x}, ${piece.location.y}, ${piece.location.z}): ${error}`
    );
    return;
  }

  index++;

  if(index<STRUCTURE_GRID.length){
    system.runTimeout(placeNext,LAUNCH_INTERVAL_TICKS);
    return;
  }

  system.runTimeout(complete,ANIMATION_TICKS);
};

export function tryGenerateEndertown(dimension){
  if(generating)return;

  try{
    if(world.getDynamicProperty(GENERATED_PROP)===true)return;
  }catch(error){
    fail(
      "§5[Endertown] §cGeneration failed. Check the server log.",
      `Could not read generated state: ${error}`
    );
    return;
  }

  if(!dimension||dimension.id!=="minecraft:overworld"){
    fail(
      "§5[Endertown] §cGeneration failed: Overworld unavailable.",
      "No valid Overworld dimension was supplied."
    );
    return;
  }

  const missing=validateStructures();

  if(missing===null){
    fail("§5[Endertown] §cCould not inspect pack structures.");
    return;
  }

  if(missing.length){
    sendAll(`§5[Endertown] §cGeneration failed: ${missing.length}/36 structures are missing.`);
    return;
  }

  generating=true;
  index=0;
  activeDimension=dimension;

  console.info("[Endertown] Starting 30-second animated generation.");
  system.run(placeNext);
}