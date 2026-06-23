import { system, world } from "@minecraft/server";
import { cache } from "../systems/cache.js";
import { StormAI } from "../systems/stormAI.js";
import { add,scale,caretAxesFromForward } from "./WitherStormTick_utils.js";
import { consumeClustersForMainStorm,passiveEvolutionTick,tickDevourDamageVortex } from "./WitherStormTick_evolution.js";

const TICK_INTERVAL=3;
const EXPECTED=TICK_INTERVAL*50,LAG=EXPECTED+25,TEN_MIN=10*60*1000;
let last=Date.now(),cachedMain=null;

const hasFam=(e,f)=>{try{const c=e.getComponent("minecraft:type_family");return !!c?.hasTypeFamily?.(f)}catch{return false}};

system.runInterval(()=>{
  const now=Date.now(),dt=now-last;last=now;
  // removed runLag handling (was causing ReferenceError)

  if(!cachedMain||!cachedMain.isValid) cachedMain=(cache.dragons||[]).find(d=>hasFam(d,"main_wither_storm"))||null;
  const main=cachedMain;
  if(main?.isValid) try{StormAI.update(main)}catch{}

  const storms=(()=>{try{return (cache.dragons||[]).filter(d=>d?.isValid&&hasFam(d,"main_wither_storm"))}catch{return []}})();
  consumeClustersForMainStorm(storms);

  if(main?.isValid){tickDevourDamageVortex(main);passiveEvolutionTick(main)}

},TICK_INTERVAL);

export { feedStorm } from "./WitherStormTick_evolution.js";
