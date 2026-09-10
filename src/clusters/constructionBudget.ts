export const CONSTRUCTION_SLICE_MS=10,CONSTRUCTION_SLICE_OPERATIONS=32;
export const runConstructionSlice=(step:()=>boolean,pressure=0,now:()=>number=()=>Date.now()):number=>{
  if(pressure>=2)return 0;
  const deadline=now()+CONSTRUCTION_SLICE_MS;let operations=0;
  while(operations<CONSTRUCTION_SLICE_OPERATIONS&&now()<deadline){if(!step())break;operations++}
  return operations;
};
