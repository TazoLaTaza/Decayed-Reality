export const giantSmackTiming=(seconds:number,windup=30,follow=12)=>{
 const duration=Math.max(windup+follow+1,Math.ceil(seconds*20));
 return{duration,windup,strikeEnd:duration-follow,follow};
};
export const giantSmackPlayback=(age:number,seconds:number,blend=12)=>({
 smackTime:Math.max(0,Math.min(seconds,age/20)),
 smackWeight:age<0?0:Math.max(0,Math.min(1,age/blend,(Math.ceil(seconds*20)-age)/blend))
});
