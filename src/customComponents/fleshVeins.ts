import type {BlockCustomComponent} from "@minecraft/server";
import {FLESH_VEINS,WITHERED_VINE,ROTTED_VINE,VEIN_FACES,veinMask,veinOffset,veinStates,veinSupport} from "../decadence/fleshVeins.js";
import {reportCaughtError} from "../core/diagnostics.js";
const surfaceLayerComponent=(type:string):BlockCustomComponent=>({beforeOnPlayerPlace:event=>{
 try{
 const face=VEIN_FACES.indexOf(event.face.toLowerCase() as typeof VEIN_FACES[number]);if(face<0){event.cancel=true;return}
 const supportFace=face^1,support=event.block.dimension.getBlock(veinOffset(event.block.location,supportFace));
 if(!support||!veinSupport(support)){event.cancel=true;return}
 const mask=1<<supportFace,existing=event.block.typeId===type?veinMask(event.block.permutation.getAllStates()):0;
 if(existing&mask){event.cancel=true;return}
 let permutation=event.permutationToPlace;
 for(const [name,value]of Object.entries(veinStates(existing|mask)))permutation=permutation.withState(name as Parameters<typeof permutation.withState>[0],value);
 event.permutationToPlace=permutation;
 }catch(error){event.cancel=true;reportCaughtError("decadence/veins","resolve manual attachment",error)}
}});
export const fleshVeinsComponent=surfaceLayerComponent(FLESH_VEINS);
export const witheredVineComponent=surfaceLayerComponent(WITHERED_VINE);
export const rottedVineComponent=surfaceLayerComponent(ROTTED_VINE);
