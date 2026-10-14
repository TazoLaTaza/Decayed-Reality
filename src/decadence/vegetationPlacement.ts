import {DECADENCE_VEGETATION,DECADENCE_VEGETATION_SUPPORT} from "./vegetation.js";
export const decadenceVegetationFor=(support:string,face:string,waterlogged:boolean)=>{
 if(waterlogged||!DECADENCE_VEGETATION_SUPPORT.has(support))return;
 const soil=/:(decayed|withered)_(dirt|grass|mud|moss_block)$/.test(support);
 return DECADENCE_VEGETATION.find(entry=>(entry.faces as readonly string[]).includes(face)&&entry.support===(face==="up"&&soil?"soil":"cube"));
};
