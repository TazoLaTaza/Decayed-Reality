import { system } from "@minecraft/server";
import type { Entity } from "@minecraft/server";
import { Config } from "../customComponents/config";
import { cache } from "./cache_bridge";
import { hasComponent, hasFamily, STORM_HEAD_BEAM_PROPERTY, valid } from "./beam_filters";
import { isSkin10Dragon } from "./beam_loc";

export const STORM_HEAD_BEAM_DEFAULTS={
  tickInterval:5,
  randomOutages:true,
  firstOutageMinTicks:100,
  firstOutageMaxTicks:640,
  outageIntervalMinTicks:2800,
  outageIntervalMaxTicks:4200,
  outageDurationMinTicks:200,
  outageDurationMaxTicks:340
} as const;

type HeadState={entity:Entity;nextOutage:number;disabledUntil:number;lastValue?:boolean};
type RuntimeConfig={tickInterval:number;randomOutages:boolean;firstMin:number;firstMax:number;intervalMin:number;intervalMax:number;durationMin:number;durationMax:number};

const states=new Map<string,HeadState>();
let started=false,nextTick=0,nextConfigRefresh=0,cachedConfig:RuntimeConfig={
  tickInterval:STORM_HEAD_BEAM_DEFAULTS.tickInterval,
  randomOutages:STORM_HEAD_BEAM_DEFAULTS.randomOutages,
  firstMin:STORM_HEAD_BEAM_DEFAULTS.firstOutageMinTicks,
  firstMax:STORM_HEAD_BEAM_DEFAULTS.firstOutageMaxTicks,
  intervalMin:STORM_HEAD_BEAM_DEFAULTS.outageIntervalMinTicks,
  intervalMax:STORM_HEAD_BEAM_DEFAULTS.outageIntervalMaxTicks,
  durationMin:STORM_HEAD_BEAM_DEFAULTS.outageDurationMinTicks,
  durationMax:STORM_HEAD_BEAM_DEFAULTS.outageDurationMaxTicks
};

const numberValue=(key:string,fallback:number,min:number,max:number):number=>{
  const raw=Number(Config.get(`beam.headState.${key}`,fallback));
  return Number.isFinite(raw)?Math.min(max,Math.max(min,raw)):fallback;
};
const boolValue=(key:string,fallback:boolean):boolean=>Config.get(`beam.headState.${key}`,fallback)!==false;
const randomInt=(min:number,max:number):number=>Math.floor(min+Math.random()*(Math.max(min,max)-min+1));

const getConfig=():RuntimeConfig=>{
  if(system.currentTick<nextConfigRefresh)return cachedConfig;
  nextConfigRefresh=system.currentTick+20;
  const firstMin=Math.floor(numberValue("first_outage_min_ticks",STORM_HEAD_BEAM_DEFAULTS.firstOutageMinTicks,20,72000));
  const firstMax=Math.floor(numberValue("first_outage_max_ticks",STORM_HEAD_BEAM_DEFAULTS.firstOutageMaxTicks,firstMin,72000));
  const intervalMin=Math.floor(numberValue("outage_interval_min_ticks",STORM_HEAD_BEAM_DEFAULTS.outageIntervalMinTicks,20,72000));
  const intervalMax=Math.floor(numberValue("outage_interval_max_ticks",STORM_HEAD_BEAM_DEFAULTS.outageIntervalMaxTicks,intervalMin,72000));
  const durationMin=Math.floor(numberValue("outage_duration_min_ticks",STORM_HEAD_BEAM_DEFAULTS.outageDurationMinTicks,1,1200));
  const durationMax=Math.floor(numberValue("outage_duration_max_ticks",STORM_HEAD_BEAM_DEFAULTS.outageDurationMaxTicks,durationMin,1200));
  cachedConfig={
    tickInterval:Math.floor(numberValue("tick_interval",STORM_HEAD_BEAM_DEFAULTS.tickInterval,1,40)),
    randomOutages:boolValue("random_outages",STORM_HEAD_BEAM_DEFAULTS.randomOutages),
    firstMin,firstMax,intervalMin,intervalMax,durationMin,durationMax
  };
  return cachedConfig;
};

const eligible=(entity:Entity):boolean=>{
  if(!valid(entity)||!isSkin10Dragon(entity)||!hasFamily(entity,"wither_storm_head"))return false;
  if(hasComponent(entity,"minecraft:is_sheared")||hasComponent(entity,"minecraft:is_chested"))return false;
  try{if(entity.hasTag("disabled_beam"))return false}catch{}
  return true;
};

const setBeamProperty=(state:HeadState,value:boolean):void=>{
  if(state.lastValue===value)return;
  try{state.entity.setProperty(STORM_HEAD_BEAM_PROPERTY,value);state.lastValue=value}catch{}
};

const createState=(entity:Entity,config:RuntimeConfig):HeadState=>({
  entity,
  nextOutage:system.currentTick+randomInt(config.firstMin,config.firstMax),
  disabledUntil:0
});

const update=():void=>{
  const config=getConfig(),tick=system.currentTick;
  if(tick<nextTick)return;
  nextTick=tick+config.tickInterval;

  const alive=new Set<string>();
  for(const entity of cache.dragons??[]){
    if(!valid(entity)||!isSkin10Dragon(entity)||!hasFamily(entity,"wither_storm_head"))continue;
    alive.add(entity.id);
    let state=states.get(entity.id);
    if(!state){state=createState(entity,config);states.set(entity.id,state)}else state.entity=entity;

    if(!eligible(entity)){
      state.disabledUntil=0;
      state.nextOutage=tick+randomInt(config.intervalMin,config.intervalMax);
      setBeamProperty(state,false);
      continue;
    }

    if(config.randomOutages&&tick>=state.nextOutage&&tick>=state.disabledUntil){
      state.disabledUntil=tick+randomInt(config.durationMin,config.durationMax);
      state.nextOutage=state.disabledUntil+randomInt(config.intervalMin,config.intervalMax);
    }

    setBeamProperty(state,!config.randomOutages||tick>=state.disabledUntil);
  }

  for(const [id,state] of states){
    if(alive.has(id))continue;
    setBeamProperty(state,false);
    states.delete(id);
  }
};

/** Keeps the client-synced beam property aligned with the live head state. */
export const startStormHeadBeamStateSystem=():void=>{
  if(started)return;started=true;
  system.runInterval(update,1);
};
