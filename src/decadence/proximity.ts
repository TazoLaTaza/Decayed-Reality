export const sourceSpreadRate=(distance:number):number=>{const t=Math.max(0,Math.min(1,(distance-16)/48));return .2+.8*t*t*(3-2*t)};
export const sourceSpreadReady=(tick:number,owner:number,distance:number):boolean=>(tick+owner*7)%20<Math.ceil(sourceSpreadRate(distance)*20);
