export const SICKNESS_EXPOSURE=400,SICKNESS_STEP=12000,SICKNESS_MAX=19;
export const sicknessStage=(age:number):number=>Math.min(SICKNESS_MAX,1+Math.floor(Math.max(0,age)/SICKNESS_STEP));
export const sicknessCap=(age:number):number=>20-sicknessStage(age);
export const corruptedGround=(id:string):boolean=>id.startsWith("decayed:tainted_")||id.startsWith("decayed:withered_");
export const crumblingBlocks=new Set(["stone","deepslate","tuff","andesite","diorite","granite","dirt","gravel","sand","red_sand"].map(id=>"minecraft:"+id));
export const activeCycle=(cycle:string):boolean=>cycle==="destroyer"||cycle==="charged"||cycle==="devour";
export const distanceSquared=(a:{x:number;y:number;z:number},b:{x:number;y:number;z:number}):number=>(a.x-b.x)**2+(a.y-b.y)**2+(a.z-b.z)**2;
