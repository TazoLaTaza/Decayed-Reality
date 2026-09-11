const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict"),ts=require("typescript"),nbt=require("prismarine-nbt"),cp=require("node:child_process");
const subscribers=new Map<string,Array<(event:any)=>void>>(),intervals=new Map<string,()=>void>(),components=new Map<string,any>(),moduleCache=new Map<string,any>();
const signal=(name:string)=>({subscribe:(callback:(event:any)=>void)=>{const list=subscribers.get(name)??[];list.push(callback);subscribers.set(name,list)}});
const emit=(name:string,event:any)=>{for(const callback of subscribers.get(name)??[])callback(event)};
const events=new Proxy({}, {get:(_,key)=>signal(String(key))});
let nextId=0;
class Stack {
  typeId:string;amount:number;maxAmount:number;metadata:string;
  constructor(type:string,amount=1,metadata=""){this.typeId=type;this.amount=amount;this.maxAmount=/axe|chestplate|boots|helmet/.test(type)?1:64;this.metadata=metadata}
  clone(){const s=new Stack(this.typeId,this.amount,this.metadata);s.maxAmount=this.maxAmount;return s}
  isStackableWith(other:Stack){return this.typeId===other.typeId&&this.metadata===other.metadata}
  getComponent(){return undefined}
}
class Inventory {
  size:number;slots:Array<Stack|undefined>;
  constructor(size=25){this.size=size;this.slots=Array(size)}
  getItem(slot:number){return this.slots[slot]?.clone()}
  setItem(slot:number,item?:Stack){this.slots[slot]=item?.clone()}
  addItem(item:Stack){
    const left=item.clone();
    for(let i=0;i<this.size&&left.amount;i++){const slot=this.slots[i];if(!slot||!slot.isStackableWith(left))continue;const count=Math.min(slot.maxAmount-slot.amount,left.amount);slot.amount+=count;left.amount-=count}
    for(let i=0;i<this.size&&left.amount;i++){if(this.slots[i])continue;const placed=left.clone();placed.amount=Math.min(left.amount,left.maxAmount);this.slots[i]=placed;left.amount-=placed.amount}
    return left.amount?left:undefined;
  }
}
class MockEntity {
  id=String(nextId++);isValid=true;typeId:string;location={x:0.5,y:0,z:0.5};dimension:any;inventory=new Inventory();properties=new Map<string,any>();mark=0;variant=1;item?:Stack;removed=false;
  constructor(type:string,dimension:any){this.typeId=type;this.dimension=dimension}
  getComponent(id:string){if(id==="minecraft:inventory")return{container:this.inventory};if(id==="minecraft:item")return{itemStack:this.item};if(id==="minecraft:mark_variant")return{value:this.mark};if(id==="minecraft:variant")return{value:this.variant};return undefined}
  getDynamicProperty(key:string){return this.properties.get(key)}
  setDynamicProperty(key:string,value:any){this.properties.set(key,value)}
  getProperty(key:string){return this.properties.get(key)}
  setProperty(key:string,value:any){this.properties.set(key,value)}
  getRotation(){return{x:0,y:0}}
  hasTag(){return false}
  triggerEvent(){}
  applyImpulse(){}
  remove(){this.isValid=false;this.removed=true}
}
class MockPlayer extends MockEntity {
  selectedSlotIndex=0;isSneaking=false;fovs:any[]=[];actions:string[]=[];
  camera={setFov:(value?:any)=>this.fovs.push(value)};
  onScreenDisplay={setTitle:()=>{},setActionBar:(text:string)=>this.actions.push(text)};
  getGameMode(){return"Survival"}
  playSound(){}
  getHeadLocation(){return{x:0,y:0,z:0}}
  getViewDirection(){return{x:0,y:0,z:1}}
}
const cache={players:[] as MockPlayer[],dimensions:[] as any[],mainStormDragons:[],commandedWithers:[],stormDragonData:[],dragons:[]};
const world={afterEvents:events,gameRules:{mobGriefing:false}};
const minecraft={ItemStack:Stack,Player:MockPlayer,GameMode:{Creative:"Creative",Survival:"Survival"},Direction:{Up:"Up",Down:"Down",East:"East",West:"West",North:"North",South:"South"},EasingType:{InOutCubic:"InOutCubic"},world,system:{beforeEvents:{startup:{subscribe:(f:(e:any)=>void)=>f({blockComponentRegistry:{registerCustomComponent:(id:string,c:any)=>components.set(id,c)}})}}}};
const load=(file:string):any=>{
  file=path.resolve(file);if(moduleCache.has(file))return moduleCache.get(file);
  const module={exports:{}};moduleCache.set(file,module.exports);
  const localRequire=(id:string)=>{
    if(id==="@minecraft/server")return minecraft;
    if(id.endsWith("/clusters/cache.js"))return{cache};
    if(id.endsWith("/core/Scheduler.js"))return{scheduleInterval:(id:string,_lane:string,f:()=>void)=>intervals.set(id,f),scheduleNextTick:(_id:string,_lane:string,f:()=>void)=>f()};
    if(id.endsWith("/core/diagnostics.js"))return{reportCaughtError:(_scope:string,_action:string,error:unknown)=>{throw error}};
    if(id.endsWith("/core/world.js"))return{sbGet:()=>123};
    if(id.startsWith("."))return load(path.resolve(path.dirname(file),id.replace(/\.js$/,".ts")));
    return require(id);
  };
  const js=ts.transpile(fs.readFileSync(file,"utf8"),{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020});
  new Function("require","module","exports",js)(localRequire,module,module.exports);return module.exports;
};
const dimension=()=>{
 const d:any={id:"minecraft:overworld",entities:[],drops:[],loaded:true,base:true,playSound:()=>{},spawnParticle:()=>{}};
 d.getPlayers=()=>[{}];d.getEntities=({type}:any={})=>d.entities.filter((e:MockEntity)=>e.isValid&&(!type||e.typeId===type));
 d.spawnEntity=(type:string,location:any)=>{const e=new MockEntity(type,d);e.location=location;d.entities.push(e);return e};
 d.spawnItem=(item:Stack)=>{d.drops.push(item.clone());return{}};
 d.getBlock=()=>d.loaded?d.block:undefined;
 const values=new Map<string,any>();const permutation:any={getState:(key:string)=>values.get(key),withState:(key:string,value:any)=>{values.set(key,value);return permutation}};
 d.block={typeId:"decayed:withered_phlegm_block",location:{x:0,y:0,z:0},dimension:d,permutation,setPermutation:()=>{},offset:()=>({typeId:d.base?"minecraft:gold_block":"minecraft:air"})};
 return d;
};
let assertions=0;
const check=(name:string,f:()=>void)=>{f();assertions++;console.log("PASS "+name)};
const {fits}=load("src/content/inventory.ts");
check("stack capacity respects metadata",()=>{
 const inv=new Inventory(1);inv.setItem(0,new Stack("minecraft:diamond",60,"named"));assert.equal(fits(inv,new Stack("minecraft:diamond",4,"named")),true);assert.equal(fits(inv,new Stack("minecraft:diamond",5,"named")),false);assert.equal(fits(inv,new Stack("minecraft:diamond",1,"different")),false);
});
load("src/content/phlegm.ts");const phlegm=components.get("decayed:withered_phlegm_block");
const d=dimension();cache.dimensions=[d];
emit("playerPlaceBlock",{block:d.block});
const container=d.entities[0];
check("player-placed phlegm starts empty and never rolls natural loot",()=>{assert.equal(container.inventory.slots.filter(Boolean).length,0);phlegm.onTick({block:d.block});assert.equal(container.inventory.slots.filter(Boolean).length,0)});
check("pickup preserves stack amount and custom metadata",()=>{
 container.inventory.setItem(0,new Stack("minecraft:diamond",60,"named"));
 const item=d.spawnEntity("minecraft:item",{x:0.5,y:0.5,z:0.5});item.item=new Stack("minecraft:diamond",10,"named");
 phlegm.onTick({block:d.block});assert.equal(item.removed,true);assert.equal(container.inventory.getItem(0).amount,64);assert.equal(container.inventory.getItem(1).amount,6);assert.equal(container.inventory.getItem(1).metadata,"named");
});
check("full containers leave drops intact",()=>{
 for(let i=0;i<25;i++)container.inventory.setItem(i,new Stack("minecraft:stone",64));
 const item=d.spawnEntity("minecraft:item",{x:0.5,y:0.5,z:0.5});item.item=new Stack("minecraft:diamond",10,"named");phlegm.onTick({block:d.block});assert.equal(item.removed,false);
});
check("unloaded blocks preserve container inventory",()=>{d.loaded=false;intervals.get("content/phlegm")!();assert.equal(container.removed,false);assert.equal(d.drops.length,0);d.loaded=true});
check("breaking phlegm drops each stack once and removes its helper",()=>{emit("playerBreakBlock",{block:d.block,brokenBlockPermutation:{type:{id:d.block.typeId}}});assert.equal(container.removed,true);assert.equal(d.drops.length,25);intervals.get("content/phlegm")!();assert.equal(d.drops.length,25)});
load("src/content/superBeacon.ts");const beacon=components.get("decayed:super_beacon");
const b=dimension();b.block.typeId="decayed:super_beacon";cache.dimensions=[b];const player=new MockPlayer("minecraft:player",b);player.inventory.setItem(0,new Stack("minecraft:sand",6));
check("beacon consumes exactly six ingredients for one result",()=>{for(let i=0;i<6;i++)beacon.onPlayerInteract({block:b.block,player});assert.equal(player.inventory.getItem(0),undefined);beacon.onTick({block:b.block});assert.equal(b.drops.length,1);assert.equal(b.drops[0].typeId,"decayed:withered_sand");beacon.onTick({block:b.block});assert.equal(b.drops.length,1)});
check("inactive beacon retains ingredients and supports retrieval",()=>{b.base=false;player.inventory.setItem(0,new Stack("minecraft:dirt",6));for(let i=0;i<6;i++)beacon.onPlayerInteract({block:b.block,player});beacon.onTick({block:b.block});assert.equal(b.drops.length,1);player.isSneaking=true;beacon.onPlayerInteract({block:b.block,player});assert.equal(b.drops[1].amount,6);assert.equal(b.drops[1].typeId,"minecraft:dirt")});
const state=load("src/content/stormState.ts").stormState;
check("phase reporting uses commanded covered stages and dragon variants",()=>{const e=new MockEntity("decayed:commanded_wither",b);e.mark=103;assert.match(state(e),/Stage 1.0/);e.typeId="minecraft:ender_dragon";e.properties.set("decayed:storm_cycles","destroyer");e.variant=11;assert.match(state(e),/Phase 5.4/);e.properties.set("decayed:storm_cycles","devour");e.variant=22;assert.match(state(e),/Devour.*Stage 7/);e.properties.set("decayed:storm_cycles","play_dead");assert.match(state(e),/Play Dead/);e.properties.set("decayed:storm_cycles","severed");assert.match(state(e),/Severed/)});
load("src/content/phaseometer.ts");player.isSneaking=false;player.inventory.setItem(0,new Stack("decayed:phaseometer"));cache.players=[player];
check("scope starts once and restores camera on stop",()=>{emit("itemStartUse",{source:player,itemStack:player.inventory.getItem(0)});emit("itemStartUse",{source:player,itemStack:player.inventory.getItem(0)});assert.equal(player.fovs.length,1);emit("itemStopUse",{source:player,itemStack:player.inventory.getItem(0)});assert.equal(player.fovs.length,2);assert.equal(player.fovs[1],undefined);assert.equal(player.getDynamicProperty("decayed:phaseometer_active"),false)});
check("slot changes close the scope",()=>{emit("itemStartUse",{source:player,itemStack:player.inventory.getItem(0)});player.selectedSlotIndex=1;intervals.get("content/phaseometer")!();assert.equal(player.getDynamicProperty("decayed:phaseometer_active"),false);assert.equal(player.fovs.at(-1),undefined)});
check("orphaned scope state is cleared after script reload",()=>{player.setDynamicProperty("decayed:phaseometer_active",true);intervals.get("content/phaseometer")!();assert.equal(player.getDynamicProperty("decayed:phaseometer_active"),false)});
load("src/content/tainted.ts");
check("corruption does nothing with mobGriefing disabled",()=>{cache.mainStormDragons=[{get isValid(){throw new Error("Should not inspect storms")}}] as any;intervals.get("content/tainted/corruption")!()});
Promise.all([nbt.parse(fs.readFileSync("Decayed_Reality_BP/structures/powered_beacon.mcstructure")),nbt.parse(cp.execFileSync("git",["show","HEAD:Decayed_Reality_BP/structures/powered_beacon.mcstructure"]))]).then(([current,previous]:any[])=>{
 check("powered beacon structure retains its layout and changes only the beacon palette entry",()=>{const a=nbt.simplify(current.parsed),b=nbt.simplify(previous.parsed);assert.deepEqual(a.size,b.size);assert.deepEqual(a.structure.block_indices,b.structure.block_indices);const palette=a.structure.palette.default.block_palette,old=b.structure.palette.default.block_palette;assert.equal(palette.filter((p:any)=>p.name==="decayed:super_beacon").length,1);for(let i=0;i<palette.length;i++){if(old[i].name==="minecraft:beacon"){assert.equal(palette[i].name,"decayed:super_beacon");assert.equal(palette[i].states["decayed:active"],0)}else assert.deepEqual(palette[i],old[i])}});
 console.log(assertions+" content regression checks passed.");
}).catch((error:unknown)=>{console.error(error);process.exitCode=1});
