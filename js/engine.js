/* VARNHOLT — simulation engine (qualitative solver). See PROJECT_BRIEF §5.2. Geometry is NOT handled here. */
/* ===== Model build ===== */
const E={},UN={};SH.forEach(s=>UN[s[0]]=s);
const PFX={sto:6,cdu:1,vdu:1,ht:2,am:3,ut:5},CNT={};
EQ.forEach(([u,tag,type,name,o])=>{
 const [x,y]=(LAY[u]||{})[tag]||[0,0],geo=SZO[tag]||ISA.SZ[type];   /* NB: o.h is the trend history in the solver, so geometry lives in o.geo */
 const e=E[tag]={u,tag,type,name,x,y,geo,...o,on:true,ins:[],outs:[],cur:{}};
 /* ISA-5.1 instrument tags: unique loop number per variable letter and unit group (TI-1001, TI-1002 …) */
 e.it={};const mk=L=>{const k=L+PFX[u];CNT[k]=(CNT[k]||0)+1;return{fn:L+'I',num:String(PFX[u]*1000+CNT[k])}};
 if(o.t)e.it.t=mk('T');if(o.p)e.it.p=mk('P');if(o.l!==undefined)e.it.l=mk('L');
 e.nr=Object.keys(e.it).length;
});
const PL=PP.map(([a,b,m,lb,f],i)=>{const [at,ap]=a.split(':'),[bt,bp]=b.split(':');const p={i,a:E[at]||null,an:at,ap:ap||'R',b:E[bt]||null,bn:bt,bp:bp||'L',m,lb,f};if(p.a)p.a.outs.push(p);if(p.b)p.b.ins.push(p);return p;});
const INIT={};Object.values(E).forEach(o=>INIT[o.tag]={on:true,l:o.l});
let alarms={},hist=[];
const fl=p=>!!(p.a&&p.a.pass);
const vis=p=>p.a?(p.a.pass&&(!p.b||p.b.pass)):!!(p.b&&p.b.pass);
function solve(){
 const all=Object.values(E);all.forEach(o=>o.pass=false);
 for(let n=0;n<40;n++){let ch=false;
  for(const o of all){ if(o.pass||!o.on)continue;
   if(o.l!==undefined&&o.lv<=2)continue;
   let ok;
   if(o.psv)ok=E[o.psv].pass&&E[o.psv].hiP;
   else{const m=o.ins.filter(p=>!AUX[p.m]),x=o.ins.filter(p=>AUX[p.m]);
    ok=o.s||((m.length==0||m.some(fl))&&(x.length==0||x.some(fl)));}
   if(ok){o.pass=true;ch=true}
  } if(!ch)break;}
}
function step(dt){
 const all=Object.values(E);
 all.forEach(o=>{ if(o.lv===undefined&&o.l!==undefined)o.lv=o.l;
  const rl=o.outs.filter(p=>!(p.b&&p.b.psv));
  const inF=o.ins.some(p=>!AUX[p.m]&&vis(p)),outF=rl.some(vis);
  if(o.l!==undefined)o.lv=Math.max(0,Math.min(100,o.lv+((inF?(o.qin??1):0)-(outF?(o.qout??1):0))*.6*dt));
  o.blocked=o.ins.some(vis)&&rl.some(p=>!vis(p));
  if(o.t)o.cur.t=(o.cur.t??30)+((o.pass?o.t[0]+(o.dT||0):30)-(o.cur.t??30))*Math.min(1,.15*dt)+(o.pass?(Math.random()-.5)*.003*o.t[0]:0);
  if(o.p){const tg=!o.pass&&!o.ins.some(vis)?1:o.blocked?o.p[0]*1.6:(o.pw?o.p[0]*1.15:o.p[0]+(o.dP||0));o.cur.p=(o.cur.p??1)+(tg-(o.cur.p??1))*Math.min(1,.25*dt)+(o.pass?(Math.random()-.5)*.004*o.p[0]:0);o.hiP=o.cur.p>o.p[1];}
 });
  if(dt>=.2)all.forEach(o=>{const v={t:o.cur.t,p:o.cur.p,l:o.lv};o.h=o.h||{};for(const k in v)if(v[k]!==undefined&&(o[k]!==undefined||(k=='l'&&o.l!==undefined))){(o.h[k]=o.h[k]||[]).push(v[k]);if(o.h[k].length>120)o.h[k].shift()}});
 solve();
 all.forEach(o=>{o.pw=all.some(q=>q.psv===o.tag&&q.pass)});
 // alarms
 const now={};const A=(k,tag,msg)=>now[k]={tag,msg};
 all.forEach(o=>{
  if(o.l!==undefined){if(o.lv>90)A(o.tag+'LH',o.tag,'Level HIGH-HIGH '+o.lv.toFixed(0)+'%');if(o.lv<10)A(o.tag+'LL',o.tag,'Level LOW-LOW '+o.lv.toFixed(0)+'%')}
  if(o.p&&o.cur.p>o.p[1])A(o.tag+'PH',o.tag,'Pressure HIGH '+o.cur.p.toFixed(1)+' bar');
  if(o.t&&o.pass&&o.cur.t>o.t[1])A(o.tag+'TH',o.tag,'Temperature HIGH '+o.cur.t.toFixed(0)+' °C');
  if(o.type=='furn'&&o.on&&!o.pass)A(o.tag+'TR',o.tag,'Burner TRIP – low feed / no fuel gas');
  if(o.psv&&o.pass)A(o.tag+'LF',o.tag,'PSV lifting to flare');
 });
 if(typeof SIS!=='undefined')SIS.alarms(A);   /* Stage 7: latched SIS trips are alarms */ if(typeof THERMO!=='undefined')THERMO.alarms(A);   /* Stage 4: pump cavitation */
 for(const k in now){if(!alarms[k]){alarms[k]={...now[k],t:new Date().toLocaleTimeString('en-GB'),ack:false,act:true}}else{alarms[k].msg=now[k].msg;alarms[k].act=true}}
 for(const k in alarms){if(!now[k]){if(alarms[k].act){alarms[k].act=false}if(alarms[k].ack||true){if(!alarms[k].act&&alarms[k].ack)delete alarms[k]}}}
}
