
import { system, world, BlockTypes, EquipmentSlot, ItemStack } from "@minecraft/server";
import { cache } from "../clusters/cache";
import { Config } from "../customComponents/config";
import { overworld as ow } from "../core/world.js";

// -------------------- config helpers --------------------
const P="worldtweaks.";
const on=(k,def=true)=>Config.get(P+k,def)!==false;
const b=(k,def=false)=>Config.get(P+k,def)===true;
const int=(k,def)=>{const v=Number(Config.get(P+k,def));return Number.isFinite(v)?Math.floor(v):def;};
const clampInt=(k,def,min,max)=>Math.min(max,Math.max(min,int(k,def)));

// -------------------- small utils --------------------
const ok=(e)=>!!e && e.isValid;
const floorPos=(p)=>({x:Math.floor(p.x),y:Math.floor(p.y),z:Math.floor(p.z)});
const blockAt=(dim,pos)=>{try{return dim.getBlock(pos);}catch{return null;}};

function getScore(entity, objective){
  try{
    const obj=world.scoreboard.getObjective(objective);
    if(!obj||!entity?.nameTag) return null;
    const p=obj.getParticipants().find(pp=>pp.displayName===entity.nameTag);
    if(!p) return null;
    const s=obj.getScore(p);
    return typeof s==="number"?s:null;
  }catch{return null;}
}

function hasItemAnywhere(entity, itemSet){
  try{
    const stored=entity.getDynamicProperty?.("decayed:cluster_block");
    if(typeof stored==="string"&&itemSet.has(stored)) return true;
    const equipped=entity.getComponent?.("minecraft:equippable")?.getEquipment?.(EquipmentSlot.Mainhand);
    if(equipped&&itemSet.has(equipped.typeId)) return true;
  }catch{}
  try{
    const inv=entity.getComponent?.("minecraft:inventory");
    const c=inv?.container; if(!c) return false;
    for(let i=0;i<c.size;i++){const it=c.getItem(i); if(it && itemSet.has(it.typeId)) return true;}
  }catch{}
  return false;
}

const BUILD_ITEMS = new Set([

  "minecraft:oak_planks",
  "minecraft:spruce_planks",
  "minecraft:birch_planks",
  "minecraft:jungle_planks",
  "minecraft:acacia_planks",
  "minecraft:dark_oak_planks",
  "minecraft:mangrove_planks",
  "minecraft:cherry_planks",
  "minecraft:bamboo_planks",
  "minecraft:crimson_planks",
  "minecraft:warped_planks",

  "minecraft:oak_log",
  "minecraft:spruce_log",
  "minecraft:birch_log",
  "minecraft:jungle_log",
  "minecraft:acacia_log",
  "minecraft:dark_oak_log",
  "minecraft:mangrove_log",
  "minecraft:cherry_log",
  "minecraft:bamboo_block",
  "minecraft:crimson_stem",
  "minecraft:warped_stem",

  "minecraft:cobblestone",
  "minecraft:stone",
  "minecraft:stone_bricks",
  "minecraft:deepslate",
  "minecraft:cobbled_deepslate",
  "minecraft:polished_deepslate",
  "minecraft:deepslate_bricks",
  "minecraft:bricks",
  "minecraft:nether_bricks",
  "minecraft:end_stone",
  "minecraft:end_stone_bricks",
  "minecraft:sandstone",
  "minecraft:red_sandstone",
  "minecraft:quartz_block",


  "minecraft:white_concrete",
  "minecraft:gray_concrete",
  "minecraft:black_concrete",
  "minecraft:red_concrete",
  "minecraft:blue_concrete",
  "minecraft:green_concrete",
  "minecraft:yellow_concrete",
  "minecraft:orange_concrete",
  "minecraft:purple_concrete",

  "minecraft:glass",
  "minecraft:glass_pane",
  "minecraft:iron_bars",

  "minecraft:chest",
  "minecraft:barrel",
  "minecraft:crafting_table",
  "minecraft:furnace",
  "minecraft:blast_furnace",
  "minecraft:smoker",
  "minecraft:cartography_table",
  "minecraft:fletching_table",
  "minecraft:loom",
  "minecraft:grindstone",
  "minecraft:smithing_table",
  "minecraft:stonecutter",
  "minecraft:anvil",
]);

const BUILD_PATTERNS = new Map([
  [1, { dx: 0, dy: 1, dz: 0, tag: "decayed:beam" }],
  [2, { dx: 1, dy: 1, dz: 0, tag: "decayed:beam" }],
  [3, { dx: 0, dy: 2, dz: 0, tag: "decayed:beam" }],
  [4, { dx: -1, dy: 1, dz: 1, tag: "decayed:beam" }],
  [5, { dx: 1, dy: 1, dz: -1, tag: "decayed:beam" }],
  [6, { dx: 2, dy: 2, dz: 1, tag: "decayed:beam" }],
  [7, { dx: -2, dy: 2, dz: 2, tag: "decayed:beam" }],
  [8, { dx: -2, dy: 1, dz: -1, tag: "decayed:beam" }],
  [9, { dx: 0, dy: 0, dz: 0, tag: "decayed:beam_spread" }],
  [10, { dx: 0, dy: 0, dz: 0, tag: "decayed:beam_spread" }],
]);

// -------------------- local caches (only what this file needs) --------------------
const C={ clusters:[], stormHeads:[], targets:[], cmdVisuals:[], items:[] };

function refreshCaches(){
  // Keep it cheap: only query what any enabled feature needs.
  const master=on("enabled",true);
  if(!master){ C.clusters=C.stormHeads=C.targets=C.cmdVisuals=C.items=[]; return; }

  const needBuild  = on("build_target.enabled",true);
  const needTargets= needBuild;
  const needCmdVis = on("command_block_visuals.enabled",true);
  const needItems  = on("powered_beacon.enabled",true);

  C.clusters  = needBuild ? (cache.shakingClusters || []) : [];
  C.stormHeads= needBuild ? (cache.stormHeads || []) : [];

  try{ C.targets   = needTargets ? ow().getEntities({type:"misc:target"}) : []; }catch{ C.targets=[]; }
  try{ C.cmdVisuals= needCmdVis ? ow().getEntities({type:"decayed:command_block_visuals"}) : []; }catch{ C.cmdVisuals=[]; }
  try{ C.items     = needItems ? ow().getEntities({type:"minecraft:item"}) : []; }catch{ C.items=[]; }
}

system.runInterval(refreshCaches, clampInt("cache_refresh",20,5,200));

// ============================================================
// 1) Command Block Visuals cleanup
//    If visuals exist but the real block isn't there -> despawn
// ============================================================
system.runInterval(() => {
  if(!on("enabled",true) || !on("command_block_visuals.enabled",true)) return;
  const visuals=C.cmdVisuals; if(!visuals.length) return;

  for(const v of visuals){
    if(!ok(v)) continue;
    const pos=floorPos(v.location);
    const block=blockAt(ow(),pos);
    const isCmd=block && block.typeId==="decayed:command_block";
    if(isCmd) continue;

    try{ v.triggerEvent("instant_despawn"); }catch{}
    try{ v.runCommand("event entity @s instant_despawn"); }catch{}
  }
}, clampInt("command_block_visuals.interval",10,1,200));

// ============================================================
// 2) "Build Target" + storm head distraction + spawn clusters
//    (keeps your old behavior, but configurable)
// ============================================================
let lastBuildSpawnTick=0;
system.runInterval(() => {
  if(!on("enabled",true) || !on("build_target.enabled",true)) return;

  const clusters=C.clusters, targets=C.targets;

  // Need a target if ANY cluster has build items.
  let needsTarget=false;
  for(const c of clusters){ if(ok(c) && hasItemAnywhere(c,BUILD_ITEMS)){ needsTarget=true; break; } }

  // Ensure at least one target exists if needed.
  if(needsTarget && targets.length===0){
    for(const c of clusters){
      if(!ok(c) || !hasItemAnywhere(c,BUILD_ITEMS)) continue;
      try{ ow().spawnEntity("misc:target", c.location); }catch{}
      break;
    }
  }

  // If no targets, make heads not distracted and stop.
  if(!needsTarget || C.targets.length===0){
    for(const head of C.stormHeads){
      if(!ok(head) || !head.hasTag?.("distracted")) continue;
      try{ head.triggerEvent("not_distracted"); }catch{}
      try{ head.runCommand("event entity @s not_distracted"); }catch{}
    }
    return;
  }

  const now=system.currentTick;
  const spawnEvery=clampInt("build_target.spawn_interval",10,1,200); // hard cap
  if(now-lastBuildSpawnTick<spawnEvery) return;
  lastBuildSpawnTick=now;

  for(const t of C.targets){
    if(!ok(t)) continue;
    const build=getScore(t,"build");
    if(!build) continue;
    const def=BUILD_PATTERNS.get(build);
    if(!def) continue;

    try{
      const pos={ x:t.location.x+def.dx, y:t.location.y+def.dy, z:t.location.z+def.dz };
      const spawned=ow().spawnEntity("decayed:cluster", pos);
      if(ok(spawned)) try{ spawned.addTag(def.tag); }catch{}
    }catch{}
  }
}, clampInt("build_target.interval",10,1,200));


// ============================================================
// 3) Wither Star on Beacon Pyramid => spawn powered beacon entity
// ============================================================
const WITHER_STAR_NAME='§i§f§y§o§u§s§e§e§t§h§i§s§y§o§u§a§r§e§c§o§o§k§e§d§rWither Star';

function checkBeaconPyramid(dim, beaconPos){
  // 3x3 at y-1, 5x5 at y-2, 7x7 at y-3, centered under beacon
  const sizes=[3,5,7];
  let failReason="";
  
  for(let layer=0;layer<sizes.length;layer++){
    const size=sizes[layer], half=Math.floor(size/2), y=beaconPos.y-1-layer;
    let layerOk=true;
    
    for(let dx=-half;dx<=half;dx++) {
      for(let dz=-half;dz<=half;dz++){
        const checkPos={x:beaconPos.x+dx,y,z:beaconPos.z+dz};
        const b=blockAt(dim, checkPos);
        if(!b){
          failReason=`Layer ${layer} (${size}x${size}) at y=${y}: missing block at offset (${dx},${dz})`;
          layerOk=false;
          break;
        }
        if(b.typeId!=="minecraft:iron_block"){
          failReason=`Layer ${layer} (${size}x${size}) at y=${y}: found ${b.typeId} at offset (${dx},${dz}) instead of iron_block`;
          layerOk=false;
          break;
        }
      }
      if(!layerOk) break;
    }
    
    if(!layerOk){
      console.warn(`[BeaconPyramid] Validation failed: ${failReason}`);
      return false;
    }
  }
  
  return true;
}

system.runInterval(() => {
  if(!on("enabled",true) || !on("powered_beacon.enabled",true)) return;
  const items=C.items; if(!items.length) return;

  for(const itEnt of items){
    if(!ok(itEnt)) continue;
    
    // Check if this is a wither star item
    const itemComp = itEnt.getComponent("minecraft:item");
    if(!itemComp || itemComp.itemStack?.typeId !== "minecraft:wither_star") continue;

    const pos=floorPos(itEnt.location);
    const beaconPos={x:pos.x,y:pos.y-1,z:pos.z};
    const beacon=blockAt(ow(), beaconPos);
    
    // Debug: check if beacon exists
    if(!beacon){
      console.warn(`[PoweredBeacon] No beacon below wither star at ${JSON.stringify(beaconPos)}`);
      continue;
    }
    if(beacon.typeId!=="minecraft:beacon"){
      console.warn(`[PoweredBeacon] Block below wither star is ${beacon.typeId}, not beacon`);
      continue;
    }
    
    // Debug: check pyramid
    if(!checkBeaconPyramid(ow(), beaconPos)){
      console.warn(`[PoweredBeacon] Beacon at ${JSON.stringify(beaconPos)} missing proper pyramid`);
      continue;
    }

    const spawnPos={x:beaconPos.x+0.5,y:beaconPos.y+1,z:beaconPos.z+0.5};
    let already=false;
    try{ already = ow().getEntities({type:"decayed:powered_beacon",location:spawnPos,maxDistance:2}).length>0; }catch{}
    if(!already) {
      try{ 
        ow().spawnEntity("decayed:powered_beacon", spawnPos);
        console.log(`[PoweredBeacon] Spawned at ${JSON.stringify(spawnPos)}`);
      }catch(e){ console.error(`[PoweredBeacon] Spawn error: ${e}`); }
    }
  }
}, clampInt("powered_beacon.interval",20,5,200));


// ============================================================
// 4) Flesh deposit initial impulse
// ============================================================
world.afterEvents.entitySpawn.subscribe(ev => {
  const e = ev.entity;
  if (!on("enabled", true) || !on("flesh_deposit_impulse.enabled", true)) return;
  if (!ok(e) || e.typeId !== "decayed:flesh_deposit") return;

  system.run(() => {
    const ang = Math.random() * Math.PI * 2;

    const latBase = Number(Config.get(P + "flesh_deposit_impulse.lateral", 1.7));
    const upBase  = Number(Config.get(P + "flesh_deposit_impulse.upward", 0.6));


    const lateral = latBase * (0.7 + Math.random() * 0.6);
    const upward  = upBase  * (0.8 + Math.random() * 0.4);

    e.applyImpulse({
      x: Math.cos(ang) * lateral,
      y: upward,
      z: Math.sin(ang) * lateral
    });
  });
});





























// ============================================================
// 5) Piston + Stone Breaker (round-robin per player)
// ============================================================
let pistonScanIndex=0;
// Maintain a lightweight index of placed pistons to avoid large volume scans.
const PISTON_TYPES = new Set(["minecraft:piston","minecraft:sticky_piston"]);
const PISTON_INDEX = new Map(); // dimId -> Set<"x|y|z"> 

function pKey(pos){ return `${Math.floor(pos.x)}|${Math.floor(pos.y)}|${Math.floor(pos.z)}`; }
function addPistonToIndex(dim, pos){ try{ const id = dim?.id || ow()?.id; let s = PISTON_INDEX.get(id); if(!s){ s = new Set(); PISTON_INDEX.set(id,s); } s.add(pKey(pos)); }catch{} }
function removePistonFromIndex(dim, pos){ try{ const id = dim?.id || ow()?.id; const s = PISTON_INDEX.get(id); if(!s) return; s.delete(pKey(pos)); if(!s.size) PISTON_INDEX.delete(id); }catch{} }

// Track piston placements/removals so the index stays up-to-date.
try{
  world.afterEvents.playerPlaceBlock.subscribe(ev => {
    try{
      const { block, dimension } = ev;
      if(!block) return;
      if(PISTON_TYPES.has(block.typeId)) addPistonToIndex(dimension, block.location ?? block);
    }catch{}
  });
}catch{}
try{
  world.afterEvents.playerBreakBlock.subscribe(ev => {
    try{
      const { block, dimension } = ev;
      if(!block) return;
      if(PISTON_TYPES.has(block.typeId)) removePistonFromIndex(dimension, block.location ?? block);
    }catch{}
  });
}catch{}
try{
  world.afterEvents.explosion.subscribe(ev => {
    try{
      const impacted = ev.getImpactedBlocks();
      if(!impacted || !impacted.length) return;
      for(const b of impacted){ try{ if(b && PISTON_TYPES.has(b.typeId) && ev.dimension) removePistonFromIndex(ev.dimension, b.location ?? b); }catch{} }
    }catch{}
  });
}catch{}
system.runInterval(() => {
  if(!on("enabled",true) || !on("piston_stone_breaker.enabled",true)) return;

  const players=cache.players??[];
  if(!players.length) return;
  if(pistonScanIndex>=players.length) pistonScanIndex=0;
  const p=players[pistonScanIndex++]; if(!ok(p)) return;

  const r=clampInt("piston_stone_breaker.radius",4,1,16);
  const yr=clampInt("piston_stone_breaker.y_range",2,0,16);
  const view=p.location;

  // Prefer indexed pistons near the player. Falls back to a small piston-only scan if index is empty.
  const dimId = ow()?.id;
  const pistonSet = PISTON_INDEX.get(dimId);

  const nearbyPistons = [];
  if(pistonSet && pistonSet.size){
    for(const k of pistonSet){
      try{
        const [sx,sy,sz] = k.split("|").map(Number);
        const dx = Math.abs(view.x - sx);
        const dy = Math.abs(view.y - sy);
        const dz = Math.abs(view.z - sz);
        if(dx <= r && dy <= yr && dz <= r) nearbyPistons.push({x:sx,y:sy,z:sz});
      }catch{}
    }
  } else {
    // Fallback: discover pistons in the player's area (only piston detection, cheaper than full stone scan)
    for(let x=-r;x<=r;x++) for(let y=-yr;y<=yr;y++) for(let z=-r;z<=r;z++){
      const loc={x:Math.floor(view.x+x),y:Math.floor(view.y+y),z:Math.floor(view.z+z)};
      const b = blockAt(ow(), loc);
      if(!b) continue;
      if(PISTON_TYPES.has(b.typeId)){
        nearbyPistons.push(loc);
        addPistonToIndex(ow(), loc);
      }
    }
  }

  if(!nearbyPistons.length) return;

  const neighbors=[
    {x:1,y:0,z:0},{x:-1,y:0,z:0},{x:0,y:1,z:0},
    {x:0,y:-1,z:0},{x:0,y:0,z:1},{x:0,y:0,z:-1}
  ];

  for(const pist of nearbyPistons){
    for(const o of neighbors){
      const stonePos = { x: pist.x + o.x, y: pist.y + o.y, z: pist.z + o.z };
      const block = blockAt(ow(), stonePos);
      if(!block || block.typeId !== "minecraft:stone") continue;
      try{ block.setType(BlockTypes.get("minecraft:air")); }catch{}
    }
  }
}, clampInt("piston_stone_breaker.interval",10,1,200));


// ============================================================
// 6) Jukebox item replacement (inventory patch)
// ============================================================
system.run(()=>{
  if(!on("enabled",true) || !on("jukebox_replace.enabled",true)) return;
  try{ if(world.getDynamicProperty("jukeboxes")===undefined) world.setDynamicProperty("jukeboxes", JSON.stringify({})); }catch{}
});

system.runInterval(() => {
  if(!on("enabled",true) || !on("jukebox_replace.enabled",true)) return;

  const players=cache.players; if(!players?.length) return;
  for(const p of players){
    if(!ok(p)) continue;
    const inv=p.getComponent("minecraft:inventory");
    const c=inv?.container; if(!c) continue;

    for(let i=0;i<c.size;i++){ 
      const item=c.getItem(i);
      if(item && item.typeId==="minecraft:jukebox"){
        const newItem=new ItemStack("moremusicdiscs:jukebox", item.amount);
        newItem.nameTag="§r§fJukebox";
        c.setItem(i, newItem);
      }
    }
  }
}, clampInt("jukebox_replace.interval",20,5,200));
