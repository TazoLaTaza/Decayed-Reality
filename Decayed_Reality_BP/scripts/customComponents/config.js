// config.js — Decayed Reality (World Dynamic Properties, v1.19.0-safe)
import { system, world } from "@minecraft/server";

const ROOT="decayed:cfg";
const KEY_COUNT=`${ROOT}:n`;
const KEY_PART=(i)=>`${ROOT}:${i}`;
const MAX=32000; // keep margin under 32767 bytes
let mem=null,dirty=false,saveAt=0;

function load(){
  if(mem) return mem;
  let n=0; try{n=world.getDynamicProperty(KEY_COUNT)??0;}catch{n=0;}
  if(typeof n!=="number"||n<1||n>64) n=0;

  let raw="";
  if(n>0){
    for(let i=0;i<n;i++){
      const part=world.getDynamicProperty(KEY_PART(i));
      if(typeof part==="string") raw+=part;
    }
  } else {
    const single=world.getDynamicProperty(`${ROOT}:json`);
    if(typeof single==="string") raw=single;
    else {
      const p0=world.getDynamicProperty(KEY_PART(0));
      if(typeof p0==="string") raw=p0;
    }
  }

  try{mem=raw?JSON.parse(raw):{};}catch{mem={};}
  if(!mem||typeof mem!=="object") mem={};
  return mem;
}

function scheduleSave(){
  dirty=true;
  const t=system.currentTick;
  if(saveAt===0||t+5<saveAt) saveAt=t+5; // debounce
}

function flush(){
  if(!dirty||saveAt===0||system.currentTick<saveAt) return;
  dirty=false; saveAt=0;
  const obj=load();
  let raw="{}"; try{raw=JSON.stringify(obj);}catch{raw="{}";}

  // clear old parts
  let oldN=0; try{oldN=world.getDynamicProperty(KEY_COUNT)??0;}catch{oldN=0;}
  if(typeof oldN!=="number"||oldN<0||oldN>64) oldN=0;

  if(raw.length<=MAX){
    try{world.setDynamicProperty(`${ROOT}:json`,raw);}catch{}
    try{world.setDynamicProperty(KEY_COUNT,0);}catch{}
    for(let i=0;i<oldN;i++) try{world.setDynamicProperty(KEY_PART(i),undefined);}catch{}
    return;
  }

  // chunk
  const n=Math.min(64,Math.ceil(raw.length/MAX));
  try{world.setDynamicProperty(`${ROOT}:json`,undefined);}catch{}
  try{world.setDynamicProperty(KEY_COUNT,n);}catch{}
  for(let i=0;i<n;i++){
    const part=raw.slice(i*MAX,(i+1)*MAX);
    try{world.setDynamicProperty(KEY_PART(i),part);}catch{}
  }
  for(let i=n;i<oldN;i++) try{world.setDynamicProperty(KEY_PART(i),undefined);}catch{}
}

system.runInterval(flush,10);

export const Config={
  get(k,f){const o=load(); return Object.prototype.hasOwnProperty.call(o,k)?o[k]:f;},
  set(k,v){const o=load(); o[k]=v; mem=o; scheduleSave();},
  has(k){const o=load(); return Object.prototype.hasOwnProperty.call(o,k);},
  resetPrefix(prefix){
    const o=load(); let ch=false;
    for(const k of Object.keys(o)) if(k.startsWith(prefix)){delete o[k]; ch=true;}
    if(ch){mem=o; scheduleSave();}
  }
};