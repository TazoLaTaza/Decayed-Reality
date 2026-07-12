import { system } from "@minecraft/server";
import type { Entity, Vector3 } from "@minecraft/server";
import { cache } from "./cache";
import { getClusterMembers, getClusterPullOwner, resolveClusterLeader } from "./clusterData";
import { CLUSTER_TAGS } from "./clusterConfig";
import { validEntity } from "./clusterUtils";
import { getBeamLoc } from "../beam_functions/beam_loc";

const PROPERTY="decayed:stormdist";
const MAX_FRAME=39;
const DARKEN_DISTANCE=10;
const UPDATE_INTERVAL=2;
const EPSILON=0.05;

// The visual storm mesh/head is not always at the entity origin. Body sources get
// a small radius compensation so the last 13 blocks before the visible storm darken.
const BODY_COMPENSATION=10;
const COMMANDED_COMPENSATION=5;
const HEAD_COMPENSATION=8;
const BEAM_COMPENSATION=0;

// Vortex sources are visually huge. Reducing Y influence prevents a cluster that is
// close to the underside/head from reading as "far" just because the body origin is above it.
const BODY_Y_WEIGHT=0.45;
const HEAD_Y_WEIGHT=0.75;
const BEAM_Y_WEIGHT=1;

const values=new Map<string,number>();
let started=false,cleanupTick=0;

const hasTag=(entity:Entity,tag:string):boolean=>{try{return entity.hasTag(tag)}catch{return false}};

type Source={entity:Entity;location:Vector3;compensation:number;yWeight:number;kind:"body"|"head"|"beam"};

const sourceKey=(source:Source):string=>`${source.kind}:${source.entity.id}`;
const addSource=(map:Map<string,Source>,source:Source):void=>{
  if(!validEntity(source.entity))return;
  map.set(sourceKey(source),source);
};

const beamLoc=(entity:Entity):Vector3=>{
  try{return getBeamLoc(entity)}catch{return entity.location}
};

const collectSources=():{bodies:Source[];heads:Source[];beams:Source[];all:Source[];byId:Map<string,Source>}=>{
  const byId=new Map<string,Source>(),bodyMap=new Map<string,Source>(),headMap=new Map<string,Source>(),beamMap=new Map<string,Source>();

  for(const entity of cache.vortexSources??[]){
    if(!validEntity(entity))continue;
    const compensation=entity.typeId==="decayed:commanded_wither"?COMMANDED_COMPENSATION:BODY_COMPENSATION;
    addSource(bodyMap,{entity,location:entity.location,compensation,yWeight:BODY_Y_WEIGHT,kind:"body"});
  }

  const addHeadSource=(entity:Entity):void=>{
    if(!validEntity(entity))return;
    addSource(headMap,{
      entity,
      location:entity.location,
      compensation:HEAD_COMPENSATION,
      yWeight:HEAD_Y_WEIGHT,
      kind:"head"
    });
  };

  for(const entity of cache.stormHeads??[])addHeadSource(entity);
  for(const entity of cache.stormHeadDragons??[])addHeadSource(entity);

  for(const entity of cache.beamSources??[]){
    if(!validEntity(entity))continue;
    addSource(beamMap,{entity,location:beamLoc(entity),compensation:BEAM_COMPENSATION,yWeight:BEAM_Y_WEIGHT,kind:"beam"});
  }

  const bodies=[...bodyMap.values()],heads=[...headMap.values()],beams=[...beamMap.values()];
  const all=[...bodies,...heads,...beams];
  for(const source of all)byId.set(source.entity.id,source);
  return{bodies,heads,beams,all,byId};
};

const nearest=(entity:Entity,sources:Source[]):Source|undefined=>{
  const p=entity.location,dimensionId=entity.dimension.id;
  let best:Source|undefined,bestScore=Infinity;
  for(const source of sources){
    if(source.entity.dimension.id!==dimensionId)continue;
    const dx=source.location.x-p.x,dy=(source.location.y-p.y)*source.yWeight,dz=source.location.z-p.z;
    const distance=Math.sqrt(dx*dx+dy*dy+dz*dz);
    const score=Math.max(0,distance-source.compensation);
    if(score<bestScore){bestScore=score;best=source}
  }
  return best;
};

/** Maps the final DARKEN_DISTANCE blocks before the visual source to a UV frame value. */
const darknessAt=(position:Vector3,source:Source|undefined):number=>{
  if(!source)return 0;
  const s=source.location,dx=s.x-position.x,dy=(s.y-position.y)*source.yWeight,dz=s.z-position.z;
  const distance=Math.sqrt(dx*dx+dy*dy+dz*dz);
  const effective=Math.max(0,distance-source.compensation);
  return Math.min(MAX_FRAME,Math.max(0,(1-Math.min(effective,DARKEN_DISTANCE)/DARKEN_DISTANCE)*MAX_FRAME));
};

/** Uses the darkest member of a glued group so one close child can darken the whole chunk. */
const groupDarknessFor=(leader:Entity,source:Source|undefined):number=>{
  if(!source)return 0;
  const base=leader.location;
  let value=0;
  for(const member of getClusterMembers(leader)){
    const position={x:base.x+member.offset.x,y:base.y+member.offset.y,z:base.z+member.offset.z};
    value=Math.max(value,darknessAt(position,source));
  }
  return value;
};

/** Syncs one proximity frame per rigid group. */
const tickDarkness=():void=>{
  const {bodies,heads,beams,byId}=collectSources();
  const vortexVisualSources=[...heads,...bodies];
  const seen=new Set<string>();

  for(const candidate of cache.clusterEntities??[]){
    if(!validEntity(candidate)||!hasTag(candidate,CLUSTER_TAGS.pullable))continue;
    const leader=resolveClusterLeader(candidate);
    if(!leader||seen.has(leader.id)||!hasTag(leader,CLUSTER_TAGS.pullable))continue;
    seen.add(leader.id);

    const owner=getClusterPullOwner(leader);
    const linked=owner.sourceId?byId.get(owner.sourceId):undefined;
    const pool=owner.mode==="beam"?beams:vortexVisualSources;

    // Beam clusters stay tied to their owning beam when possible. Vortex clusters
    // use the nearest visual storm source, not only the giant body origin.
    const source=linked?.entity.dimension.id===leader.dimension.id
      ? linked
      : nearest(leader,pool);

    const value=groupDarknessFor(leader,source);

    for(const {entity} of getClusterMembers(leader)){
      if(!validEntity(entity)||!hasTag(entity,CLUSTER_TAGS.pullable))continue;
      const previous=values.get(entity.id);
      if(previous!==undefined&&Math.abs(previous-value)<EPSILON)continue;
      try{entity.setProperty(PROPERTY,value);values.set(entity.id,value)}catch{}
    }
  }

  if(system.currentTick-cleanupTick>=400){
    cleanupTick=system.currentTick;
    if(values.size>4096)values.clear();
  }
};

/** Starts the cached cluster-darkness updater once. */
export const startClusterDarknessSystem=():void=>{
  if(started)return;started=true;
  system.runInterval(tickDarkness,UPDATE_INTERVAL);
};