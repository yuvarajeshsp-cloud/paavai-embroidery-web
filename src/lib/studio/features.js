// Ported from Paavai Blouse Studio (dist/studio-features.js); logic unchanged, only turned into a module.
/* Geometry helpers for surface-following borders and visual size adjustments. */
import { ARM_ROOT, ARM_X, ARM_Y, SLEEVE_X } from './garment.js';
export const PaavaiFeatures={
makeBorderTexture(THREE){
 const c=document.createElement('canvas');c.width=256;c.height=128;const ctx=c.getContext('2d');
 ctx.strokeStyle='#edc773';ctx.fillStyle='#f0d28f';ctx.lineWidth=2.4;ctx.lineCap='round';
 // Twin zari lines with a repeating floral vine between them.
 for(const y of [12,116]){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(256,y);ctx.stroke();}
 ctx.beginPath();ctx.moveTo(0,64);ctx.bezierCurveTo(60,20,68,108,128,64);ctx.bezierCurveTo(188,20,196,108,256,64);ctx.stroke();
 for(const x of [64,192]){for(let k=0;k<6;k++){ctx.save();ctx.translate(x,64);ctx.rotate(k*Math.PI/3);ctx.beginPath();ctx.ellipse(0,13,5.5,12,0,0,Math.PI*2);ctx.stroke();ctx.restore();}ctx.beginPath();ctx.arc(x,64,4,0,Math.PI*2);ctx.fill();}
 for(const x of [8,120,136,248]){ctx.save();ctx.translate(x,64);ctx.rotate(x%16===8?.6:-.6);ctx.beginPath();ctx.ellipse(0,0,4,10,0,0,Math.PI*2);ctx.fill();ctx.restore();}
 const texture=new THREE.CanvasTexture(c);texture.colorSpace=THREE.SRGBColorSpace;texture.wrapS=THREE.RepeatWrapping;texture.anisotropy=4;return texture;
},
/**
 * Bands that follow the blouse edges: front neck (wearer's right half only),
 * back neck and both sleeve cuffs; one mesh per panel (0 front, 1 right
 * sleeve, 2 left sleeve, 3 back). u runs along the edge and v away from it
 * (v = 0 on the edge). Per-panel `options`: width (% of the edge the design
 * covers), shift (% along), inset (gap from the edge) and either bandWidth
 * or aspect + height (band depth = covered length × aspect × height%).
 * u always runs left to right as the panel is seen from outside, and a
 * cuff starts and ends under the arm, so designs are never mirrored.
 */
makeBorders(THREE,geometry,paths,material,options=null){
 const pos=geometry.attributes.position.array,norm=geometry.attributes.normal.array,cell=.065,grid=new Map();
 const key=(x,y,z)=>`${x},${y},${z}`;
 for(let i=0;i<pos.length;i+=3){const k=key(Math.floor(pos[i]/cell),Math.floor(pos[i+1]/cell),Math.floor(pos[i+2]/cell));if(!grid.has(k))grid.set(k,[]);grid.get(k).push(i);}
 function nearest(p){let best=-1,min=Infinity;const x=Math.floor(p.x/cell),y=Math.floor(p.y/cell),z=Math.floor(p.z/cell);
 // Search the neighbouring cells, widening when a wide band reaches past a sharp corner of the neckline.
 for(let r=1;r<=2&&best<0;r++)for(let a=-r;a<=r;a++)for(let b=-r;b<=r;b++)for(let c=-r;c<=r;c++){if(r>1&&Math.max(Math.abs(a),Math.abs(b),Math.abs(c))<r)continue;const list=grid.get(key(x+a,y+b,z+c));if(!list)continue;for(const i of list){const d=(pos[i]-p.x)**2+(pos[i+1]-p.y)**2+(pos[i+2]-p.z)**2;if(d<min){min=d;best=i;}}}if(best<0)throw Error('Border could not be placed on blouse surface.');return {point:new THREE.Vector3(pos[best],pos[best+1],pos[best+2]),normal:new THREE.Vector3(norm[best],norm[best+1],norm[best+2]).normalize()};}
 // Classify every edge: cuffs, the neck (front right / back) and the waist (never decorated).
 const edges=[];
 for(const raw of paths){
  let path=raw.map(p=>new THREE.Vector3(...p));const center=path.reduce((a,p)=>a.add(p),new THREE.Vector3()).multiplyScalar(1/path.length);
  const cuff=Math.abs(center.x)>.5;if(!cuff&&center.y<-.4)continue;
  // A cuff starts under the arm (the point nearest the body), where the design's two ends meet.
  if(cuff){let k=0;path.forEach((p,i)=>{if(Math.abs(p.x)<Math.abs(path[k].x))k=i;});path=[...path.slice(k),...path.slice(0,k)];}
  edges.push({path,center,cuff});
 }
 const panelOf=(e,mid)=>e.cuff?(e.center.x<0?1:2):(mid.z>=0?0:3);
 const skip=(e,mid)=>!e.cuff&&mid.z>0&&mid.x>0; // wearer's front-left stays plain
 // Length of edge each panel's design is laid along.
 const length=[0,0,0,0];
 for(const e of edges)for(let i=0;i<e.path.length;i++){const a=e.path[i],b=e.path[(i+1)%e.path.length],mid=a.clone().add(b).multiplyScalar(.5);if(!skip(e,mid))length[panelOf(e,mid)]+=a.distanceTo(b);}
 // A true-length design covers only its own share of the edge (o.trueLength, in the same units).
 const cover=(panel)=>{const o=options?.[panel];const share=o?.trueLength?Math.max(.05,Math.min(1,o.trueLength/(length[panel]||1))):1;return share*((o?.width??100)/100);};
 const band=(panel,cuff)=>{const o=options?.[panel];if(o?.aspect)return Math.max(.008,Math.min(.5,length[panel]*cover(panel)*o.aspect*((o.height??100)/100)));return o?.bandWidth??(cuff?.074:.067);};
 const buckets=Array.from({length:4},()=>({p:[],n:[],uv:[],idx:[]}));
 for(const {path,center,cuff} of edges){
  const desired=cuff?new THREE.Vector3(-Math.sign(center.x)*ARM_X,ARM_Y,0):new THREE.Vector3(0,-1,0);
  const inners=[];let score=0;
  for(let i=0;i<path.length;i++){const tangent=path[(i+1)%path.length].clone().sub(path[(i-1+path.length)%path.length]).normalize();const n=nearest(path[i]).normal;const inner=new THREE.Vector3().crossVectors(n,tangent).normalize();score+=inner.dot(desired);inners.push(inner);}
  if(score<0)inners.forEach(v=>v.negate());
  // Average the growth direction over neighbours so a band turns smoothly round sharp neckline corners.
  if(options){const avg=inners.map((_,i)=>{const v=new THREE.Vector3();for(let k=-4;k<=4;k++)v.add(inners[(i+k+inners.length)%inners.length]);return v.normalize();});inners.splice(0,inners.length,...avg);}
  let arc=0;const rows=[];
  for(let i=0;i<=path.length;i++){const j=i%path.length;if(i)arc+=path[j].distanceTo(path[(j-1+path.length)%path.length]);const row=[];
   for(let w=0;w<=4;w++){const panel=cuff?(center.x<0?1:2):(path[j].z>=0?0:3),inset=options?.[panel]?.inset??.010;const target=path[j].clone().addScaledVector(inners[j],inset+band(panel,cuff)*w/4);const near=nearest(target);
    // A point that would leave the fabric (past a corner) stays next to the previous one instead.
    if(w&&near.point.distanceTo(target)>.06){const prev=row[w-1];row.push({p:prev.p.clone(),n:prev.n,u:arc/.22,v:w/4});continue;}
    const point=target.addScaledVector(near.normal,-target.clone().sub(near.point).dot(near.normal)+.0035);row.push({p:point,n:near.normal,u:arc/.22,v:w/4});}rows.push(row);}
  const e={cuff,center};
  for(let i=0;i<path.length;i++){const mid=path[i].clone().add(path[(i+1)%path.length]).multiplyScalar(.5);
   if(skip(e,mid))continue;
   const panel=panelOf(e,mid),b=buckets[panel];b.period=arc/.22;
   // Sleeve designs stop short of the underarm seam (o.seamGap: plain width centred on the seam).
   const gap=cuff?options?.[panel]?.seamGap??0:0;if(gap){const at=(rows[i][0].u*.22+rows[i+1][0].u*.22)/2;if(at<gap/2||at>arc-gap/2)continue;}
   for(let w=0;w<4;w++){const points=[rows[i][w],rows[i+1][w],rows[i][w+1],rows[i+1][w+1]],start=b.p.length/3;for(const v of points){b.p.push(v.p.x,v.p.y,v.p.z);b.n.push(v.n.x,v.n.y,v.n.z);b.uv.push(v.u,v.v);}b.idx.push(start,start+1,start+2,start+1,start+3,start+2);}}
 }
 return buckets.map((b,panel)=>{
 if(options?.[panel]&&b.uv.length){
  const o=options[panel],values=[...new Set(b.uv.filter((_,i)=>i%2===0))].sort((a,b)=>a-b);let start=0,span=b.period;
  if(panel===0||panel===3){let gap=-1;for(let i=0;i<values.length;i++){const next=i+1<values.length?values[i+1]:values[0]+b.period,d=next-values[i];if(d>gap){gap=d;start=next%b.period;}}span=Math.max(.001,b.period-gap);}
  const u0=[];for(let i=0;i<b.uv.length;i+=2){let u=panel===1||panel===2?b.uv[i]/span:((b.uv[i]-start+b.period)%b.period)/span;if(u>1&&u<1.001)u=1;u0.push(u);}
  // Left to right as seen from outside: front +x, back −x; on a sleeve's outer side, towards the front (right) or back (left).
  const axis=panel===0||panel===3?0:2,want=panel===0||panel===1?1:-1;let mu=0,mc=0,n=0,cov=0;
  u0.forEach((u,k)=>{if((panel===1||panel===2)&&(u<.3||u>.7))return;mu+=u;mc+=b.p[k*3+axis];n++;});mu/=n||1;mc/=n||1;
  u0.forEach((u,k)=>{if((panel===1||panel===2)&&(u<.3||u>.7))return;cov+=(u-mu)*(b.p[k*3+axis]-mc);});
  const flip=cov*want<0;
  const share=cover(panel);
  u0.forEach((u,k)=>{b.uv[k*2]=((flip?1-u:u)-.5)/share+.5-(o.shift||0)/100;});
 }
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(b.p,3));g.setAttribute('normal',new THREE.Float32BufferAttribute(b.n,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(b.uv,2));g.setIndex(b.idx);const m=new THREE.Mesh(g,Array.isArray(material)?material[panel]:material);m.userData.panel=panel;m.renderOrder=2;return m;});
},
resizeMeshes(THREE,meshes,size){
 const smooth=(a,b,x)=>{let t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t);};
 // Blouse length is a cut (garment.js hemY), so nothing is stretched for it here.
 const width=size.width/100,sleeve=size.sleeve/100,sleeveWidth=(size.sleeveWidth||100)/100,[rx,ry]=ARM_ROOT;
 // Arms swing a little away from the body (radians), opening the space under the arm.
 const abduct=(size.armAngle??0)*Math.PI/180;
 for(const m of meshes){const g=m.geometry;if(!g.userData.restPosition){g.userData.restPosition=g.attributes.position.array.slice();g.userData.restNormal=g.attributes.normal.array.slice();
 // Rest shape for materials that draw on it (realism.tailoredSilk).
 g.setAttribute('rest',new THREE.BufferAttribute(g.userData.restPosition,3));}
 const rest=g.userData.restPosition,rn=g.userData.restNormal,p=g.attributes.position.array,n=g.attributes.normal.array;
 for(let i=0;i<p.length;i+=3){const x=rest[i],y=rest[i+1],z=rest[i+2],arm=smooth(SLEEVE_X-.06,SLEEVE_X+.04,Math.abs(x))*smooth(-.95,-.80,y),sign=x<0?-1:1,ax=sign*ARM_X,ay=-ARM_Y,t=Math.max(0,(x-sign*rx)*ax+(y-ry)*ay),extension=t*(sleeve-1)*arm;
 const rawT=(x-sign*rx)*ax+(y-ry)*ay,radialX=x-sign*rx-ax*rawT,radialY=y-ry-ay*rawT,radialScale=1+arm*(sleeveWidth-1);p[i]=(x+ax*extension+radialX*(radialScale-1))*width;p[i+1]=y+ay*extension+radialY*(radialScale-1);p[i+2]=z*radialScale*width;
 // Preserve smooth normals across duplicate UV vertices while adapting to scale.
 let nx=rn[i],ny=rn[i+1],nz=rn[i+2],dot=nx*ax+ny*ay,stretch=1+arm*(sleeve-1);nx=(nx-ax*dot)/radialScale+ax*dot/stretch;ny=(ny-ay*dot)/radialScale+ay*dot/stretch;nz/=radialScale;nx/=width;nz/=width;const mag=Math.hypot(nx,ny,nz)||1;n[i]=nx/mag;n[i+1]=ny/mag;n[i+2]=nz/mag;
 // Rotate the arm (weighted from the armpit outwards) about the shoulder joint.
 const wArm=smooth(-.05,.3,rawT)*arm;if(wArm>0&&abduct){const a=sign*abduct*wArm,c=Math.cos(a),s=Math.sin(a),px=sign*SLEEVE_X*width,py=ry,dx=p[i]-px,dy=p[i+1]-py;p[i]=px+dx*c-dy*s;p[i+1]=py+dx*s+dy*c;const qx=n[i],qy=n[i+1];n[i]=qx*c-qy*s;n[i+1]=qx*s+qy*c;}
 }g.attributes.position.needsUpdate=true;g.attributes.normal.needsUpdate=true;g.computeBoundingSphere();}
}
};
