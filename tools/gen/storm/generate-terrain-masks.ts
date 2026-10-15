import {readFileSync,writeFileSync} from "node:fs";
type Bone={rotation?:number[];cubes?:{origin:number[];size:number[]}[];poly_mesh?:{positions:number[][];polys:number[][][]}};
type Geometry={bones:Bone[]};
const normal=JSON.parse(readFileSync("Decayed_Reality_RP/models/entity/clusters/clusters.json","utf8"));
const flat=JSON.parse(readFileSync("Decayed_Reality_RP/models/entity/clusters/clusters.flat.json","utf8"));
const masks:Record<number,number[][]>={};
const models:Record<number,Geometry>=Object.fromEntries(Array.from({length:11},(_,i)=>[i,normal[`geometry.cluster${i+1}`]]));
models[14]=flat["geometry.cluster3.flat"];
for(let i=0;i<14;i++)models[100+i]=flat[`geometry.cluster${i+1}.flat`];
for(const [id,geometry]of Object.entries(models)){
  const layers=new Map<number,number[][]>();
  for(const bone of geometry.bones){
    if(bone.rotation?.some(v=>v!==0))throw Error("Bake bone rotation before generating terrain footprints");
    const mesh=bone.poly_mesh;
    if(!mesh)continue;
    const min=Math.floor(Math.min(...mesh.positions.map(v=>v[1]))/16),max=Math.ceil(Math.max(...mesh.positions.map(v=>v[1]))/16);
    for(let y=min;y<max;y++){
      const height=(y+0.5)*16,points:number[][]=[];
      for(const polygon of mesh.polys)for(let i=0;i<polygon.length;i++){
        const a=mesh.positions[polygon[i][0]],b=mesh.positions[polygon[(i+1)%polygon.length][0]];
        if((a[1]<=height&&b[1]>height)||(b[1]<=height&&a[1]>height)){
          const t=(height-a[1])/(b[1]-a[1]);points.push([(a[0]+t*(b[0]-a[0]))/16,(a[2]+t*(b[2]-a[2]))/16]);
        }
      }
      if(points.length)layers.set(y+1,[...(layers.get(y+1)??[]),...points]);
    }
  }
  // Layer rectangles approximate the authored silhouette; no mesh work runs in Minecraft.
  const offsets:number[][]=[];
  for(const [y,points]of layers){
    const minX=Math.min(...points.map(v=>v[0])),maxX=Math.max(...points.map(v=>v[0])),minZ=Math.min(...points.map(v=>v[1])),maxZ=Math.max(...points.map(v=>v[1]));
    for(let x=Math.ceil(minX);x<=Math.floor(maxX);x++)for(let z=Math.ceil(minZ);z<=Math.floor(maxZ);z++)offsets.push([x,y,z]);
  }
  if(!offsets.length)throw Error("Empty footprint "+id);
  masks[Number(id)]=offsets.sort((a,b)=>b[1]-a[1]||a[0]**2+a[2]**2-b[0]**2-b[2]**2);
}
writeFileSync("src/clusters/terrainModelMasks.ts","export const TERRAIN_MODEL_MASKS:Readonly<Record<number,readonly (readonly number[])[]>>="+JSON.stringify(masks)+";\n");
console.log(Object.fromEntries(Object.entries(masks).map(([id,mask])=>[id,mask.length])));
