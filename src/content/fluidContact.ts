export type ContactFluid={id:string;amount?:number;falling:boolean;covered:boolean};
const fluids:Readonly<Record<string,string>>={"decayed:stormed_blood":"stormed_blood","decayed:liquified_decadence":"liquified_decadence","decayed:concentrated_decay":"liquified_decadence","decayed:stormed_stomach_acid":"stormed_stomach_acid"};
export const fluidKind=(id:string):string|undefined=>fluids[id];
export const fluidHeight=(fluid:ContactFluid):number=>{
  if(fluid.falling||fluid.covered)return 1;
  const amount=typeof fluid.amount==="number"&&Number.isFinite(fluid.amount)?fluid.amount:8;
  return Math.max(0,Math.min(8,amount))/9;
};
export const fluidDamage=(id:string):number=>fluidKind(id)==="stormed_stomach_acid"?4:2;
export const fluidImpulse=(velocity:{x:number;y:number;z:number},depth:number,jumping:boolean,sneaking:boolean)=>({x:-velocity.x*.12,y:Math.max(-.3,Math.min(.3,(sneaking?-.12:jumping?.22:Math.max(-.08,Math.min(.12,depth*.25)))-velocity.y)),z:-velocity.z*.12});
