export const isGrassTerrain=(id:string):boolean=>id==="minecraft:grass_block"||id==="minecraft:grass";
export type ClusterStage={devour:boolean;phase:number;growth:number};
export const clusterVariantRange=(stage:ClusterStage,flat=false):readonly [number,number]=>{
  if(!stage.devour)return[1,[1,1,2,2,3,3,4,4,5,5,6,7][Math.max(0,Math.min(11,Math.floor(stage.phase)-1))]];
  const phase=Math.max(1,Math.min(7,Math.floor(stage.phase))),last=flat?14:11;
  return[[4,5,6,7,8,8,8][phase-1],Math.min(last,8+phase-1)];
};
export const selectPhaseClusterVariant=(stage:ClusterStage,flat:boolean,seed:number):number=>{
  const [min,max]=clusterVariantRange(stage,flat),growth=Math.max(0,Number.isFinite(stage.growth)?stage.growth:0);
  const bias=stage.devour?1+(Math.max(1,stage.phase)-1)/6+3*growth/(growth+10):1;
  const roll=(seed>>>0)/4294967296;
  return Math.min(max,min+Math.floor(Math.pow(roll,1/bias)*(max-min+1)))-1;
};
