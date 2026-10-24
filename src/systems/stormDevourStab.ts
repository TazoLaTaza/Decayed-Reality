import {MolangVariableMap} from "@minecraft/server";
import type {Dimension} from "@minecraft/server";
import {reportCaughtError} from "../core/diagnostics.js";
import {shakeStormStabImpact} from "./stormTerrainExplosions.js";
import type {StormAttack} from "./stormTentacleCombat.js";
export const devourStabStrength=(speed:number,radius:number)=>Math.max(.35,Math.min(1,.25+speed*.16+radius*.2));
export const emitDevourStabImpact=(dimension:Dimension,attack:StormAttack,retract=false)=>{
 const cue=attack.devourStab;if(!cue)return;
 const point={x:attack.point.x+attack.normal.x*.2,y:attack.point.y+attack.normal.y*.2,z:attack.point.z+attack.normal.z*.2};
 if(point.y<dimension.heightRange.min||point.y>=dimension.heightRange.max||!dimension.isChunkLoaded(point))return;
 const soil=/dirt|grass|mud|root|gravel/.test(attack.blockType??""),sand=/sand/.test(attack.blockType??""),wood=/wood|log|plank|stem/.test(attack.blockType??""),nether=/netherrack|nether_brick/.test(attack.blockType??"");
 const color=sand?{red:.76,green:.68,blue:.46}:soil||wood?{red:.39,green:.27,blue:.16}:nether?{red:.43,green:.17,blue:.15}:{red:.48,green:.47,blue:.45},variables=new MolangVariableMap();
 variables.setColorRGB("variable.material",color);variables.setFloat("variable.strength",cue.strength*(retract?.35:1));variables.setVector3("variable.normal",attack.normal);
 for(const id of retract?["decayed:devour_stab_dust"]:["decayed:devour_stab_debris","decayed:devour_stab_dust"])try{dimension.spawnParticle(id,point,variables);}catch(error){reportCaughtError("stormDevourStab","impact particles",error,{cooldownTicks:100});}
 if(retract)return;
 try{dimension.playSound("random.explode",point,{volume:.8+cue.strength,pitch:.58+cue.strength*.12});dimension.playSound(sand?"dig.sand":wood?"dig.wood":soil?"dig.gravel":"dig.stone",point,{volume:1.2,pitch:.65});}catch(error){reportCaughtError("stormDevourStab","impact audio",error,{cooldownTicks:100});}
 shakeStormStabImpact(dimension,attack);
};
