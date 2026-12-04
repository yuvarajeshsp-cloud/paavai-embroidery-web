// Ported from Paavai Blouse Studio (dist/garment-builder.js). Added: a neckline
// can follow an embroidery design's own neck edge (shape.frontProfile /
// shape.backProfile: { top, w, xs, ds } in model units, see engine.neckShape).
/**
 * Signed distance to a design's neck opening (> 0 keeps fabric). The opening
 * is bounded by the design line (centre bottom → shoulder end, in |x| and
 * depth below P.top) and continues straight up above the shoulder.
 */
function profileSD(P,ax,y){const dv=P.top-y,n=P.xs.length;let best=Infinity,inside=false;
 const poly=P._poly??=(()=>{const q=[];for(let i=0;i<n;i++)q.push([P.xs[i],P.ds[i]]);q.push([P.xs[n-1],-10],[0,-10]);return q;})();
 for(let i=0,j=poly.length-1;i<poly.length;j=i++){const [xi,yi]=poly[i],[xj,yj]=poly[j];if((yi>dv)!==(yj>dv)&&ax<((xj-xi)*(dv-yi))/(yj-yi)+xi)inside=!inside;}
 // Distance to the design line and the straight rise above the shoulder (not to the centre line or the top).
 for(let i=0;i<n;i++){const [ax0,ay0]=poly[i],[bx,by]=poly[i+1];const vx=bx-ax0,vy=by-ay0,t=Math.max(0,Math.min(1,((ax-ax0)*vx+(dv-ay0)*vy)/(vx*vx+vy*vy||1)));best=Math.min(best,Math.hypot(ax-ax0-vx*t,dv-ay0-vy*t));}
 return inside?-best:best;}
/* Re-cut the garment from an uncut connected shell so neck openings truly change. */
/**
 * The mannequin's geometry (scripts/studio/build-model.py): sleeves hang
 * ARM_TILT° from vertical from ARM_ROOT (top of the sleeve cap) to CUFF_T
 * along that axis; cloth beyond |x| = SLEEVE_X is sleeve. The blouse ends at
 * HEM_Y at length 100 % (each 1 % moves the hem LENGTH_STEP units); the form
 * itself goes down to FORM_BOTTOM.
 */
export const ARM_TILT=14,ARM_X=Math.sin(ARM_TILT*Math.PI/180),ARM_Y=Math.cos(ARM_TILT*Math.PI/180);
export const ARM_ROOT=[.887,.40],CUFF_T=1.00,SLEEVE_X=.75,HEM_Y=-.726,LENGTH_STEP=.012,FORM_BOTTOM=-2.245;
/** Hem height for a blouse length in %. */
export const hemY=(length=100)=>HEM_Y-(length-100)*LENGTH_STEP;
/**
 * Default necklines, from the reference blouse: a sweetheart scoop at the
 * front and a wide U at the back, as [|x|, y] from the centre to the
 * shoulder (rest units, 100 % width and depth).
 */
export const DEFAULT_NECK={
 front:[[0,.173],[.10,.20],[.20,.235],[.28,.28],[.35,.35],[.40,.45],[.45,.56],[.48,.64],[.515,.72],[.54,.785],[.558,.81]],
 back:[[0,.12],[.15,.125],[.28,.14],[.37,.18],[.44,.26],[.49,.37],[.52,.50],[.54,.64],[.55,.75],[.555,.81]],
};
export const PaavaiShape={
build(THREE,shell,shape){
 const p=shell.attributes.position.array,n=shell.attributes.normal.array,uv=shell.attributes.uv.array,indices=shell.index.array;
 const result={p:[],n:[],uv:[],groups:[]},segments=[];
 function cut(v,kind){const x=v[0],y=v[1],z=v[2];if(kind===0)return Math.max(y-hemY(shape.length),Math.min(Math.abs(x)-SLEEVE_X,y+.95));if(kind===1){let blend=Math.max(0,Math.min(1,(-z+.015)/.10));blend=blend*blend*(3-2*blend);const ax=Math.abs(x);const front=shape.frontProfile?profileSD(shape.frontProfile,ax,y):.62+(shape.frontHeight-100)*.006+.44*(ax/(.44*shape.frontWidth/100))**2-y;const back=shape.backProfile?profileSD(shape.backProfile,ax,y):.025+(shape.backHeight-100)*.006+1.05*(ax/(.44*shape.backWidth/100))**4-y;return front*(1-blend)+back*blend;}const sign=x<0?-1:1,t=(x-sign*ARM_ROOT[0])*sign*ARM_X+(y-ARM_ROOT[1])*-ARM_Y;return Math.max(CUFF_T-t,SLEEVE_X-Math.abs(x));}
 function vertex(i){return [p[i*3],p[i*3+1],p[i*3+2],n[i*3],n[i*3+1],n[i*3+2],uv[i*2],uv[i*2+1],0];}
 for(const group of shell.groups){const start=result.p.length/3;
 for(let i=group.start;i<group.start+group.count;i+=3){let poly=[vertex(indices[i]),vertex(indices[i+1]),vertex(indices[i+2])];
 for(let kind=0;kind<3&&poly.length;kind++){const next=[];
 for(let j=0;j<poly.length;j++){const a=poly[j],b=poly[(j+1)%poly.length],va=cut(a,kind),vb=cut(b,kind);if(Math.abs(va)<1e-10)a[8]|=1<<kind;if(va>=0)next.push(a);if((va>=0)!==(vb>=0)){const t=va/(va-vb),q=[];for(let k=0;k<8;k++)q.push(a[k]+(b[k]-a[k])*t);q.push((a[8]&b[8])|(1<<kind));next.push(q);}}poly=next;}
 if(poly.length<3)continue;
 for(let j=0;j<poly.length;j++){const a=poly[j],b=poly[(j+1)%poly.length];if(a[8]&b[8])segments.push([a.slice(0,3),b.slice(0,3)]);}
 for(let j=1;j+1<poly.length;j++)for(const v of [poly[0],poly[j],poly[j+1]]){result.p.push(v[0],v[1],v[2]);const mag=Math.hypot(v[3],v[4],v[5])||1;result.n.push(v[3]/mag,v[4]/mag,v[5]/mag);result.uv.push(v[6],v[7]);}
 }result.groups.push([start,result.p.length/3-start,group.materialIndex]);}
 // Reassemble the exact intersection segments into the four closed garment edges.
 const nodes=new Map(),key=v=>v.map(x=>Math.round(x*1e5)).join(',');
 for(const [a,b] of segments){const ka=key(a),kb=key(b);if(ka===kb)continue;for(const [k,v] of [[ka,a],[kb,b]])if(!nodes.has(k))nodes.set(k,{p:v,next:new Set()});nodes.get(ka).next.add(kb);nodes.get(kb).next.add(ka);}
 const seen=new Set(),paths=[];
 for(const [start,node] of nodes){if(seen.has(start))continue;const path=[];let prev=null,current=start;
 do{if(seen.has(current))throw Error('Could not form a clean neckline. Try a nearby setting.');seen.add(current);const node=nodes.get(current);if(node.next.size!==2)throw Error('Could not close the blouse edge. Try a nearby setting.');path.push(node.p);const next=[...node.next].find(k=>k!==prev);prev=current;current=next;}while(current!==start);
 if(path.length<12)continue;
 // Arc-length sampling gives evenly spaced border motifs on every neckline size.
 const pts=path.map(v=>new THREE.Vector3(...v)),cum=[0];for(let i=1;i<=pts.length;i++)cum.push(cum[i-1]+pts[i%pts.length].distanceTo(pts[i-1]));const len=cum[cum.length-1],count=Math.max(96,Math.ceil(len/.014)),even=[];let index=0;
 for(let i=0;i<count;i++){const at=i/count*len;while(cum[index+1]<at)index++;even.push(pts[index].clone().lerp(pts[(index+1)%pts.length],(at-cum[index])/(cum[index+1]-cum[index])));}
 for(let round=0;round<2;round++){const smooth=even.map((v,i)=>v.clone().multiplyScalar(.5).addScaledVector(even[(i+count-1)%count],.25).addScaledVector(even[(i+1)%count],.25));even.splice(0,even.length,...smooth);}
 paths.push(even.map(v=>v.toArray()));}
 if(paths.length!==4)throw Error('This neckline setting cannot form a connected blouse.');
 const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(result.p,3));geometry.setAttribute('normal',new THREE.Float32BufferAttribute(result.n,3));geometry.setAttribute('uv',new THREE.Float32BufferAttribute(result.uv,2));for(const group of result.groups)geometry.addGroup(...group);geometry.computeBoundingSphere();return {geometry,paths};
}
};
