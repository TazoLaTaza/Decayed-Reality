export const infectionProgress=(age:number,duration:number):number=>Math.max(0,Math.min(1,(Number.isFinite(age)?age:0)/(Number.isFinite(duration)&&duration>0?duration:6600)));
export const sickenedMobType=(type:string):string|undefined=>type.startsWith("decayed:sickened_")?"minecraft:"+type.slice("decayed:sickened_".length):undefined;
