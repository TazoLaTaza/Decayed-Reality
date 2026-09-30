const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict"),ts=require("typescript");
let passed=0;
const test=(name:string,run:()=>void):void=>{try{run();passed++;console.log("PASS "+name)}catch(error){console.error("FAIL "+name);throw error}};
const harness=()=>{
  const intervals=new Map<string,()=>void>(),listeners=new Map<string,Array<(e:any)=>void>>(),modules=new Map<string,any>(),errors:unknown[]=[];
  const event=(key:string)=>({subscribe:(fn:(e:any)=>void)=>listeners.set(key,[...(listeners.get(key)??[]),fn])});
  const emit=(key:string,e:any)=>{for(const fn of listeners.get(key)??[])fn(e)};
  const state={pressure:0,tick:0,absolute:0,rays:0,spawnFailure:false,equipFailure:false,particleFailure:false};
  const entities=new Map<string,any>(),blocks=new Map<string,any>(),items:any[]=[];
  const cache:any={players:[],mainStormDragons:[]};
  const key=(l:any)=>[l.x,l.y,l.z].join(",");
  const air=(l:any)=>({typeId:"minecraft:air",isAir:true,isLiquid:false,location:l,below:()=>({isAir:true,isLiquid:false})});
  const dimension:any={id:"minecraft:overworld",getBlock:(l:any)=>blocks.get(key(l))??air(l),getBlockFromRay:()=>{state.rays++;return undefined},spawnParticle:()=>{if(state.particleFailure)throw Error("particle")},spawnItem:(item:any)=>{items.push(item);return{}},getEntities:()=>[]};
  let nextId=0;
  class Entity {
    id=String(++nextId);typeId:string;dimension=dimension;location={x:0,y:0,z:0};isValid=true;properties=new Map<string,any>();tags=new Set<string>();nameTag="";mode="Survival";actions:string[]=[];effects=new Map<string,any>();health={currentValue:20,effectiveMax:20,setCurrentValue:(v:number)=>{this.health.currentValue=v}};extra=new Map<string,any>();removed=false;triggers:string[]=[];
    onScreenDisplay={setActionBar:(s:string)=>this.actions.push(s)};
    constructor(type="minecraft:player"){this.typeId=type;entities.set(this.id,this)}
    getDynamicProperty(k:string){return this.properties.get(k)}
    setDynamicProperty(k:string,v?:any){if(v===undefined)this.properties.delete(k);else this.properties.set(k,v)}
    getProperty(k:string){return this.properties.get(k)}
    getComponent(k:string){if(this.extra.has(k))return this.extra.get(k);if(k==="minecraft:health")return this.health;if(k==="minecraft:equippable")return{setEquipment:()=>!state.equipFailure,getEquipment:()=>undefined};return undefined}
    getGameMode(){return this.mode}
    getEffect(k:string){return this.effects.get(k)}
    addEffect(k:string,ticks:number){this.effects.set(k,ticks)}
    sendMessage(){}playSound(){}getRotation(){return{x:0,y:0}}setRotation(){}clearVelocity(){}applyImpulse(){}getHeadLocation(){return {...this.location,y:this.location.y+1.6}}
    applyDamage(v:number){this.health.currentValue-=v}
    addTag(k:string){this.tags.add(k)}hasTag(k:string){return this.tags.has(k)}
    remove(){this.removed=true;this.isValid=false}
    runCommand(){return{successCount:state.equipFailure?0:1}}
    triggerEvent(k:string){this.triggers.push(k);if(k==="decayed:expire")this.remove()}
  }
  dimension.spawnEntity=(type:string,l:any)=>{if(state.spawnFailure)throw Error("spawn");const e=new Entity(type);e.location={...l};emit("entitySpawn",{entity:e});return e};
  class Item {typeId:string;constructor(type:string){this.typeId=type}}
  const world:any={afterEvents:new Proxy({}, {get:(_,k)=>event(String(k))}),gameRules:{mobGriefing:true,doMobSpawning:true},getDifficulty:()=>"Normal",getAbsoluteTime:()=>state.absolute,getEntity:(id:string)=>entities.get(id)};
  const server={world,system:{get currentTick(){return state.tick}},EquipmentSlot:{Mainhand:"Mainhand",Offhand:"Offhand",Head:"Head",Chest:"Chest",Legs:"Legs",Feet:"Feet"},ItemStack:Item,BlockPermutation:{resolve:(type:string,states:any)=>({type:{id:type},getAllStates:()=>states})},EntityDamageCause:{wither:"wither"}};
  const load=(file:string):any=>{
    file=path.resolve(file);if(modules.has(file))return modules.get(file);const module={exports:{}};modules.set(file,module.exports);
    const req=(id:string):any=>{
      if(id==="@minecraft/server")return server;
      if(id.endsWith("/clusters/cache.js"))return{cache};
      if(id.endsWith("/core/Scheduler.js"))return{scheduleInterval:(id:string,_lane:string,fn:()=>void)=>intervals.set(id,fn),getSchedulerHealth:()=>({pressure:state.pressure})};
      if(id.endsWith("/core/diagnostics.js"))return{reportCaughtError:(_s:string,_a:string,e:unknown)=>errors.push(e)};
      if(id.startsWith("."))return load(path.resolve(path.dirname(file),id.replace(/\.js$/,".ts")));
      return require(id);
    };
    new Function("require","module","exports",ts.transpile(fs.readFileSync(file,"utf8"),{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}))(req,module,module.exports);return module.exports;
  };
  const block=(l:any,type="minecraft:stone",states:any={stone_type:"stone"})=>{
    const b:any={typeId:type,isAir:false,isLiquid:false,dimension,location:l,...l,permutation:{getAllStates:()=>states},below:()=>dimension.getBlock({...l,y:l.y-1}),setType:(id:string)=>{b.typeId=id;b.isAir=id==="minecraft:air"},setPermutation:(p:any)=>{b.typeId=p.type.id;b.permutation=p;b.isAir=false}};
    blocks.set(key(l),b);return b;
  };
  const player=new Entity();cache.players.push(player);
  const storm=new Entity("minecraft:ender_dragon");storm.setDynamicProperty("decayed:storm_cycles","devour");cache.mainStormDragons.push(storm);
  return{load,state,intervals,emit,Entity,player,storm,cache,dimension,entities,block,blocks,items,world,errors};
};
test("sickness thresholds and health progression",()=>{
  const h=harness(),r=h.load("src/biology/rules.ts");
  assert.equal(r.sicknessCap(0),19);assert.equal(r.sicknessCap(11999),19);assert.equal(r.sicknessCap(12000),18);assert.equal(r.sicknessCap(999999),1);assert.equal(r.sicknessCap(-1),19);
});
test("exposure infects survival players and respects cure immunity",()=>{
  const h=harness(),s=h.load("src/biology/sickness.ts");
  h.player.mode="Creative";s.exposeSickness(h.player,400);assert.equal(h.player.getDynamicProperty("decayed:sickness_age"),undefined);
  h.player.mode="Survival";for(let i=0;i<4;i++)s.exposeSickness(h.player,100);assert.equal(h.player.getDynamicProperty("decayed:sickness_age"),0);
  s.cureSickness(h.player);s.exposeSickness(h.player,400);assert.equal(h.player.getDynamicProperty("decayed:sickness_age"),undefined);
  h.state.absolute=1201;s.exposeSickness(h.player,400);assert.equal(h.player.getDynamicProperty("decayed:sickness_age"),0);
});
test("sickness persists reconnect, clears on respawn and yields to phaseometer",()=>{
  const h=harness();h.load("src/biology/sickness.ts");h.player.setDynamicProperty("decayed:sickness_age",24000);h.emit("playerSpawn",{player:h.player,initialSpawn:true});
  h.state.tick=20;h.intervals.get("biology/sickness")!();assert.equal(h.player.health.currentValue,17);assert.equal(h.player.actions.at(-1),"!ds.17");
  const count=h.player.actions.length;h.player.setDynamicProperty("decayed:phaseometer_active",true);h.intervals.get("biology/sickness")!();assert.equal(h.player.actions.length,count);
  h.emit("playerSpawn",{player:h.player,initialSpawn:false});assert.equal(h.player.getDynamicProperty("decayed:sickness_age"),undefined);
});
test("golden stew cures and applies source recovery effects",()=>{
  const h=harness();h.load("src/biology/sickness.ts");h.player.setDynamicProperty("decayed:sickness_age",1);h.emit("itemCompleteUse",{source:h.player,itemStack:{typeId:"decayed:golden_apple_stew"}});
  assert.equal(h.player.getDynamicProperty("decayed:sickness_age"),undefined);assert.equal(h.player.effects.get("regeneration"),1200);assert.equal(h.player.effects.get("absorption"),300);
});
test("storm context excludes other dimensions and dormant phases",()=>{
  const h=harness(),c=h.load("src/biology/context.ts");assert.equal(c.nearbyStorm(h.player,120),h.storm);
  h.storm.dimension={...h.dimension,id:"minecraft:nether"};assert.equal(c.nearbyStorm(h.player,120),undefined);
  h.storm.dimension=h.dimension;h.storm.setDynamicProperty("decayed:storm_cycles","play_dead");assert.equal(c.nearbyStorm(h.player,120),undefined);
});
test("failed falling spawn or equipment preserves ceiling",()=>{
  for(const failure of ["spawnFailure","equipFailure"] as const){const h=harness(),c=h.load("src/biology/crumbling.ts"),b=h.block({x:0,y:5,z:0});h.state[failure]=true;assert.equal(c.spawnCrumblingBlock(b),false);assert.equal(b.typeId,"minecraft:stone");assert.equal([...h.entities.values()].filter(e=>e.typeId==="decayed:falling_block"&&e.isValid).length,0)}
});
test("falling blocks preserve permutation and land only once",()=>{
  const h=harness(),c=h.load("src/biology/crumbling.ts"),b=h.block({x:0,y:5,z:0},"minecraft:stone",{stone_type:"granite"});assert.equal(c.spawnCrumblingBlock(b),true);assert.equal(b.typeId,"minecraft:air");
  const e=[...h.entities.values()].find(e=>e.typeId==="decayed:falling_block")!;e.location={x:0,y:1,z:0};h.block({x:0,y:0,z:0});const target=h.block({x:0,y:1,z:0});target.setType("minecraft:air");
  c.landCrumblingBlock(e);c.landCrumblingBlock(e);assert.equal(target.typeId,"minecraft:stone");assert.deepEqual(target.permutation.getAllStates(),{stone_type:"granite"});assert.equal(h.items.length,0);assert.equal(e.removed,true);
});
test("obstructed landing drops one item and does not overwrite blocks",()=>{
  const h=harness(),c=h.load("src/biology/crumbling.ts"),b=h.block({x:0,y:5,z:0});c.spawnCrumblingBlock(b);const e=[...h.entities.values()].find(e=>e.typeId==="decayed:falling_block")!;
  for(const y of [4,5,6])h.block({x:0,y,z:0},"minecraft:chest");
  c.landCrumblingBlock(e);c.landCrumblingBlock(e);assert.equal(h.items.length,1);assert.equal(h.dimension.getBlock({x:0,y:5,z:0}).typeId,"minecraft:chest");
});
test("cave eligibility protects non-natural blocks and respects gamerule",()=>{
  const h=harness(),c=h.load("src/biology/crumbling.ts");assert.equal(c.spawnCrumblingBlock(h.block({x:0,y:5,z:0},"minecraft:chest")),false);
  h.world.gameRules.mobGriefing=false;assert.equal(c.spawnCrumblingBlock(h.block({x:1,y:5,z:0})),false);
});
test("rumblings pause under pressure and recheck queued blocks",()=>{
  const h=harness();h.load("src/shake.ts");h.state.pressure=2;h.intervals.get("shake")!();assert.equal(h.state.rays,0);
  h.state.pressure=0;const b=h.block({x:0,y:5,z:0});h.dimension.getBlockFromRay=()=>{h.state.rays++;return{block:b}};h.intervals.get("shake")!();assert.equal(h.state.rays,5);
  b.setType("minecraft:chest");h.state.tick=40;h.intervals.get("biology/crumbling")!();assert.equal(b.typeId,"minecraft:chest");assert.equal([...h.entities.values()].filter(e=>e.typeId==="decayed:falling_block").length,0);
});
test("natural infection preserves named mobs and commits before particle effects",()=>{
  const h=harness();h.load("src/biology/mobs.ts");const cow=new h.Entity("minecraft:cow");cow.location={x:1,y:1,z:0};cow.nameTag="Owned";h.block({x:1,y:0,z:0},"decayed:withered_stone");h.dimension.getEntities=()=>[cow];
  h.intervals.get("biology/mobs")!();assert.equal(cow.removed,false);
  cow.nameTag="";h.state.particleFailure=true;h.intervals.get("biology/mobs")!();assert.equal(cow.removed,true);assert.equal([...h.entities.values()].filter(e=>e.typeId==="decayed:withered_cow"&&e.isValid).length,1);
});
test("standalone procedural mode disables Storm spawning and owner-driven expiration",()=>{
  const h=harness();h.load("src/biology/tentacle.ts");const t=new h.Entity("decayed:tentacle");t.setDynamicProperty("decayed:tentacle_owner",h.storm.id);h.emit("entitySpawn",{entity:t});h.storm.setDynamicProperty("decayed:storm_cycles","play_dead");h.intervals.get("biology/tentacle")!();assert.equal(t.removed,false);assert.equal(h.state.rays,0);
});
test("tentacles expire when their owner becomes dormant and cap manual spawns",()=>{
  const h=harness();h.load("src/systems/proceduralTentacleMath.ts").PROCEDURAL_TENTACLE_TEST.enabled=false;h.load("src/biology/tentacle.ts");const t=new h.Entity("decayed:tentacle");t.setDynamicProperty("decayed:tentacle_owner",h.storm.id);h.emit("entitySpawn",{entity:t});
  h.storm.setDynamicProperty("decayed:storm_cycles","play_dead");h.intervals.get("biology/tentacle")!();assert.equal(t.removed,true);
  const spawned=[];for(let i=0;i<10;i++){const e=new h.Entity("decayed:tentacle");spawned.push(e);h.emit("entitySpawn",{entity:e})}assert.ok(spawned.filter(e=>e.isValid).length<=8);
});
console.log(passed+" biological regression tests passed");
