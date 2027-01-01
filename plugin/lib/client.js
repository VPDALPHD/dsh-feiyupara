window.__ModuleLoader__.load({id:"dsh-feiyupara",factory:(require)=>{const module={exports:{}};const exports=module.exports;
// One clock for the visible panel. Batch nearby deadlines and never overlap background reads.
const fishFeeds = new Set()
let fishTick, fishPolling = false
function scheduleFishPoll() {
  clearTimeout(fishTick)
  if (fishPolling || document.hidden || !fishFeeds.size) return
  const active = Array.from(fishFeeds).filter(f => !f.loading)
  const chats = active.filter(f=>f.op==='messages' || f.due<=Date.now())
  const next = Math.min(...(chats.length ? chats : active).map(f=>f.due))
  if (Number.isFinite(next)) fishTick = setTimeout(runFishPoll, Math.max(0, next - Date.now()))
}
function resumeFishPoll() {
  if (!document.hidden) for (const f of fishFeeds) if (!f.loading) f.due = 0
  scheduleFishPoll()
}
async function runFishPoll() {
  if (document.hidden || fishPolling) return
  const now = Date.now()
  const group = new Map()
  for (const f of fishFeeds) {
    if (f.loading || f.due > now + (f.op === 'messages' ? 5 : 800)) continue
    if (group.has(f.op)) continue
    group.set(f.op, [f, f.seq])
    f.due = now + f.interval
  }
  if (!group.size) return scheduleFishPoll()
  fishPolling = true
  try {
    const args = {}
    for (const [op,[f]] of group) args[op] = {...f.params(), rev:f.rev}
    const result = await X('panelSync', args)
    if (result.status?.full || result.status?.set?.stats) fishToolReads.delete('library')
    if (result.conversations?.full) fishToolReads.delete('voice')
    for (const [op,[f,seq]] of group) {
      if (seq !== f.seq || !fishFeeds.has(f) || !result[op]) continue
      try { f.apply(result[op]) } catch (err) { f.rev = null; f.fail(err) }
    }
  } catch (err) {
    for (const [f,seq] of group.values()) if (seq === f.seq && fishFeeds.has(f)) f.fail(err)
  } finally {
    fishPolling = false
    scheduleFishPoll()
  }
}
function watchFishPanel(api, op, interval, params, render, fail, initial = {}) {
  const f = {op, interval, params, fail, seq:0, due:Infinity}
  let data
  f.apply = update => {
    if (update.error) throw Error(update.error)
    let next = update.full
    if (!next && !update.rev) next = update
    if (!next) {
      next = {...data,...update.set}
      for (const key of update.unset) delete next[key]
      if (update.order) {
        const id = op === 'messages' ? 'id' : 'target'
        const rows = new Map([...data.items,...update.changed].map(row => [row[id],row]))
        next.items = update.order.map(key => rows.get(key))
        if (next.items.some(row => !row)) throw Error('会话已变化，正在重新同步')
      }
    }
    if (render(next, data) === false) { f.rev = null; return }
    data = next
    f.rev = update.rev
  }
  f.refresh = async (extra = {}) => {
    const seq = ++f.seq
    f.loading = true
    f.due = Infinity
    try {
      const result = await api(op,{...params(),...extra,panel:true})
      if (seq === f.seq) f.apply(result)
    } catch (err) {
      if (seq === f.seq) fail(err)
    } finally {
      if (seq === f.seq) {
        f.loading = false
        f.due = Date.now() + interval
        scheduleFishPoll()
      }
    }
  }
  f.close = () => {
    ++f.seq
    fishFeeds.delete(f)
    if (!fishFeeds.size) document.removeEventListener('visibilitychange', resumeFishPoll)
    scheduleFishPoll()
  }
  if (!fishFeeds.size) document.addEventListener('visibilitychange', resumeFishPoll)
  fishFeeds.add(f)
  f.refresh(initial)
  return f
}

var er=Object.create;var Ua=Object.defineProperty;var ar=Object.getOwnPropertyDescriptor;var tr=Object.getOwnPropertyNames;var or=Object.getPrototypeOf,rr=Object.prototype.hasOwnProperty;var lr=(a,t)=>{for(var r in t)Ua(a,r,{get:t[r],enumerable:!0})},lt=(a,t,r,l)=>{if(t&&typeof t=="object"||typeof t=="function")for(let u of tr(t))!rr.call(a,u)&&u!==r&&Ua(a,u,{get:()=>t[u],enumerable:!(l=ar(t,u))||l.enumerable});return a};var Oa=(a,t,r)=>(r=a!=null?er(or(a)):{},lt(t||!a||!a.__esModule?Ua(r,"default",{value:a,enumerable:!0}):r,a)),dr=a=>lt(Ua({},"__esModule",{value:!0}),a);var zr={};lr(zr,{apply:()=>Hr,inject:()=>Tr});module.exports=dr(zr);var e=Oa(require("react"));var Na=require("react");var dt=a=>(a.match(/\d+[xX]\d+|[A-Z]?[a-z]+|[A-Z]|\d+/g)??[]).join("-").toLowerCase();function st(a,t,r=[]){if(t==null)throw new Error("[lucide]: iconNode is required when icon name is used");return{name:dt(a),size:24,node:t,...r.length>0?{aliases:r}:{}}}var ft=a=>{let t="",r=!1;for(let l of a){if(l==="-"||l==="_"||l<=" "){r=t.length>0;continue}t.length===0?t+=l.toLowerCase():t+=r?l.toUpperCase():l,r=!1}return t};var ut=a=>{let t=ft(a);return t.charAt(0).toUpperCase()+t.slice(1)};var fa=require("react");var sa=(...a)=>{let t=new Set;for(let r of a)if(typeof r=="string")for(let l of r.split(/\s+/))l&&t.add(l);return[...t].join(" ")};var He={xmlns:"http://www.w3.org/2000/svg",width:24,height:24,viewBox:"0 0 24 24",fill:"none",stroke:"currentColor","stroke-width":2,"stroke-linecap":"round","stroke-linejoin":"round"};function Ka(a){return a!=null}function it(a,t={}){let r=t.attributeNames??{},l=f=>r[f]??f,u=a.size??a.width??He.width,c=a.size??a.height??He.height,w=a.aliases?.filter(f=>typeof f=="string"&&f.trim()!=="").map(f=>`lucide-${f}`)??[],s=[...a.name?[`lucide-${a.name}`]:[],...w],I=t.className?.split(" ").filter(Boolean)??[],g=t.includeDefaultClasses===!1?sa(...I):sa("lucide",...s,...I),p=t.strokeWidth??He["stroke-width"];if(t.absoluteStrokeWidth){let f=Number(p)*Number(a.size??a.width??He.width)/Number(t.size??t.width??He.width);Number.isFinite(f)&&(p=f)}return["svg",{...Object.entries(He).reduce((f,[k,S])=>(f[l(k)]=S,f),{}),..."color"in t&&t.color&&{[l("stroke")]:t.color},..."size"in t&&Ka(t.size)&&{[l("width")]:t.size,[l("height")]:t.size},..."width"in t&&Ka(t.width)&&{[l("width")]:t.width},..."height"in t&&Ka(t.height)&&{[l("height")]:t.height},[l("stroke-width")]:p,...g&&{[l("class")]:g},[l("viewBox")]:`0 0 ${u} ${c}`,...t.hasA11yProp===!1?{[l("aria-hidden")]:"true"}:{},..."attributes"in t&&t.attributes},a.node.map(f=>{let[k,S,x]=f,F=t.nonScalingStroke?{[l("vector-effect")]:"non-scaling-stroke",...S}:S;return x?[k,F,x]:[k,F]})]}function nt(a,t={}){return it(a,{...t,attributeNames:{...t.attributeNames,class:"className","stroke-width":"strokeWidth","stroke-linecap":"strokeLinecap","stroke-linejoin":"strokeLinejoin","vector-effect":"vectorEffect"}})}var ct=a=>{if(a==null||typeof a!="object")return!1;for(let t in a)if(Object.prototype.hasOwnProperty.call(a,t)&&(t.startsWith("aria-")||t==="role"||t==="title")&&a[t]!=null)return!0;return!1};var Qe=require("react"),sr=(0,Qe.createContext)({});var pt=()=>(0,Qe.useContext)(sr);var mt=(0,fa.forwardRef)(({color:a,size:t,width:r,height:l,strokeWidth:u,absoluteStrokeWidth:c,nonScalingStroke:w,className:s="",children:I,iconNode:g=[],icon:p={node:g,aliases:[],size:24},...m},f)=>{let{size:k=24,strokeWidth:S=2,absoluteStrokeWidth:x=!1,nonScalingStroke:F=!1,color:z="currentColor",className:C=""}=pt()??{},T=ct(m),[q,H,O=[]]=nt(p,{color:a??z,width:r??t??k,height:l??t??k,strokeWidth:u??S,absoluteStrokeWidth:c??x,nonScalingStroke:w??F,className:sa(C,s),hasA11yProp:T,attributes:m});return(0,fa.createElement)(q,{ref:f,...H},[...O.map(([V,W])=>(0,fa.createElement)(V,W)),...Array.isArray(I)?I:[I]])});function i(a,t=[],r=[]){let l=typeof a=="string"?st(a,t,r):a,u=(0,Na.forwardRef)(({className:c,...w},s)=>(0,Na.createElement)(mt,{ref:s,icon:l,className:c,...w}));return l.name&&(u.displayName=ut(l.name)),u}var xt={name:"activity",size:24,node:[["path",{d:"M22 12h-2.48a2 2 0 0 0-1.93 1.46l-2.35 8.36a.25.25 0 0 1-.48 0L9.24 2.18a.25.25 0 0 0-.48 0l-2.35 8.36A2 2 0 0 1 4.49 12H2",key:"169zse"}]]};xt.node;var je=i(xt);var ht={name:"anchor",size:24,node:[["path",{d:"M12 6v16",key:"nqf5sj"}],["path",{d:"m19 13 2-1a9 9 0 0 1-18 0l2 1",key:"y7qv08"}],["path",{d:"M9 11h6",key:"1fldmi"}],["circle",{cx:"12",cy:"4",r:"2",key:"muu5ef"}]]};ht.node;var ze=i(ht);var Lt={name:"archive-arrow-up",size:24,node:[["path",{d:"M12 13v8",key:"1l5pq0"}],["path",{d:"M20 8v11a2 2 0 0 1-2 2h-2",key:"1gkqxj"}],["path",{d:"M4 8v11a2 2 0 0 0 2 2h2",key:"tvwodi"}],["path",{d:"m9 16 3-3 3 3",key:"1idcnm"}],["rect",{x:"2",y:"3",width:"20",height:"5",rx:"1",key:"nmr8ti"}]],aliases:["archive-restore"]};Lt.node;var we=i(Lt);var gt={name:"archive",size:24,node:[["rect",{width:"20",height:"5",x:"2",y:"3",rx:"1",key:"1wp1u1"}],["path",{d:"M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8",key:"1s80jp"}],["path",{d:"M10 12h4",key:"a56b0p"}]]};gt.node;var ua=i(gt);var It={name:"arrow-down",size:24,node:[["path",{d:"M12 5v14",key:"s699le"}],["path",{d:"m19 12-7 7-7-7",key:"1idqje"}]]};It.node;var ia=i(It);var Ct={name:"arrow-right",size:24,node:[["path",{d:"M5 12h14",key:"1ays0h"}],["path",{d:"m12 5 7 7-7 7",key:"xquz4c"}]]};Ct.node;var na=i(Ct);var bt={name:"at-sign",size:24,node:[["circle",{cx:"12",cy:"12",r:"4",key:"4exip2"}],["path",{d:"M16 8v5a3 3 0 0 0 6 0v-1a10 10 0 1 0-4 8",key:"7n84p3"}]]};bt.node;var ca=i(bt);var kt={name:"bell-off",size:24,node:[["path",{d:"M10.268 21a2 2 0 0 0 3.464 0",key:"vwvbt9"}],["path",{d:"M17 17H4a1 1 0 0 1-.74-1.673C4.59 13.956 6 12.499 6 8a6 6 0 0 1 .258-1.742",key:"178tsu"}],["path",{d:"m2 2 20 20",key:"1ooewy"}],["path",{d:"M8.668 3.01A6 6 0 0 1 18 8c0 2.687.77 4.653 1.707 6.05",key:"1hqiys"}]]};kt.node;var Se=i(kt);var wt={name:"book-open-text",size:24,node:[["path",{d:"M12 5v16",key:"1f6ucr"}],["path",{d:"M16 13h2",key:"weia3s"}],["path",{d:"M16 9h2",key:"1n7gjm"}],["path",{d:"M20.001 19A2 2 0 0 0 22 17V5a2 2 0 0 0-1.999-2L16 3.002A5 5 0 0 0 12 5a5 5 0 0 0-4-2H4a2 2 0 0 0-2 2v12a2 2 0 0 0 1.999 2H8a5 5 0 0 1 4 2 5 5 0 0 1 4-2z",key:"1hjely"}],["path",{d:"M6 13h2",key:"1cckiz"}],["path",{d:"M6 9h2",key:"1k7j9f"}]]};wt.node;var pa=i(wt);var St={name:"book-open",size:24,node:[["path",{d:"M12 5v16",key:"1f6ucr"}],["path",{d:"M20.001 19A2 2 0 0 0 22 17V5a2 2 0 0 0-1.999-2L16 3.002A5 5 0 0 0 12 5a5 5 0 0 0-4-2H4a2 2 0 0 0-2 2v12a2 2 0 0 0 1.999 2H8a5 5 0 0 1 4 2 5 5 0 0 1 4-2z",key:"1hjely"}]]};St.node;var ve=i(St);var vt={name:"book-text",size:24,node:[["path",{d:"M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H19a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H6.5a1 1 0 0 1 0-5H20",key:"k3hazp"}],["path",{d:"M8 11h8",key:"vwpz6n"}],["path",{d:"M8 7h6",key:"1f0q6e"}]]};vt.node;var Ke=i(vt);var yt={name:"bookmark",size:24,node:[["path",{d:"M17 3a2 2 0 0 1 2 2v15a1 1 0 0 1-1.496.868l-4.512-2.578a2 2 0 0 0-1.984 0l-4.512 2.578A1 1 0 0 1 5 20V5a2 2 0 0 1 2-2z",key:"oz39mx"}]]};yt.node;var ma=i(yt);var qt={name:"brain",size:24,node:[["path",{d:"M12 18V5",key:"adv99a"}],["path",{d:"M15 13a4.17 4.17 0 0 1-3-4 4.17 4.17 0 0 1-3 4",key:"1e3is1"}],["path",{d:"M17.707 6.294A3 3 0 1 0 12 5a3 3 0 1 0-5.707 1.294",key:"8yzyd4"}],["path",{d:"M17.996 5.125a4 4 0 0 1 2.526 5.77",key:"s06k2q"}],["path",{d:"M18 18a4 4 0 0 0 2-7.465",key:"152b8r"}],["path",{d:"M19.967 17.482a4 4 0 1 1-7.967.517 4 4 0 1 1-7.967-.517",key:"1nnhda"}],["path",{d:"M6 18a4 4 0 0 1-2-7.465",key:"1rafy3"}],["path",{d:"M6.004 5.125a4 4 0 0 0-2.526 5.77",key:"1ts0zl"}]]};qt.node;var Ce=i(qt);var Pt={name:"check",size:24,node:[["path",{d:"M20 6 9 17l-5-5",key:"1gmf2c"}]]};Pt.node;var ye=i(Pt);var At={name:"chevron-left",size:24,node:[["path",{d:"m15 18-6-6 6-6",key:"1wnfg3"}]]};At.node;var ie=i(At);const FishArtBack=i({name:"undo-2",size:24,node:[["path",{d:"M9 14 4 9l5-5",key:"tip"}],["path",{d:"M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5 5.5 5.5 0 0 1-5.5 5.5H11",key:"curve"}]]});var Mt={name:"chevron-right",size:24,node:[["path",{d:"m9 18 6-6-6-6",key:"mthhwq"}]]};Mt.node;var re=i(Mt);var Bt={name:"circle-check",size:24,node:[["circle",{cx:"12",cy:"12",r:"10",key:"1mglay"}],["path",{d:"m16 9-5.5 5.5L8 12",key:"xofnsj"}]],aliases:["check-circle-2"]};Bt.node;var qe=i(Bt);var Dt={name:"circle-question-mark",size:24,node:[["circle",{cx:"12",cy:"12",r:"10",key:"1mglay"}],["path",{d:"M9 9.5a3 2.5 0 0 1 6 0c0 2-2 2-3 3.5",key:"1k8m61"}],["path",{d:"M12 17h.01",key:"p32p05"}]],aliases:["help-circle","circle-help"]};Dt.node;var ne=i(Dt);var Ft={name:"clipboard",size:24,node:[["rect",{width:"8",height:"4",x:"8",y:"2",rx:"1",ry:"1",key:"tgr4d6"}],["path",{d:"M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2",key:"116196"}]]};Ft.node;var ke=i(Ft);var Tt={name:"clock-3",size:24,node:[["circle",{cx:"12",cy:"12",r:"10",key:"1mglay"}],["path",{d:"M12 6v6h4",key:"135r8i"}]]};Tt.node;var Ze=i(Tt);var Ht={name:"cloud-moon",size:24,node:[["path",{d:"M13 16a3 3 0 0 1 0 6H7a5 5 0 1 1 4.9-6z",key:"ie2ih4"}],["path",{d:"M18.376 14.512a6 6 0 0 0 3.461-4.127c.148-.625-.659-.97-1.248-.714a4 4 0 0 1-5.259-5.26c.255-.589-.09-1.395-.716-1.248a6 6 0 0 0-4.594 5.36",key:"zwnc1e"}]]};Ht.node;var xa=i(Ht);var zt={name:"compass",size:24,node:[["circle",{cx:"12",cy:"12",r:"10",key:"1mglay"}],["path",{d:"m16.24 7.76-1.804 5.411a2 2 0 0 1-1.265 1.265L7.76 16.24l1.804-5.411a2 2 0 0 1 1.265-1.265z",key:"9ktpf1"}]]};zt.node;var Ue=i(zt);var Ut={name:"crown",size:24,node:[["path",{d:"M11.562 3.266a.5.5 0 0 1 .876 0L15.39 8.87a1 1 0 0 0 1.516.294L21.183 5.5a.5.5 0 0 1 .798.519l-2.834 10.246a1 1 0 0 1-.956.734H5.81a1 1 0 0 1-.957-.734L2.02 6.02a.5.5 0 0 1 .798-.519l4.276 3.664a1 1 0 0 0 1.516-.294z",key:"1vdc57"}],["path",{d:"M5 21h14",key:"11awu3"}]]};Ut.node;var ha=i(Ut);var Ot={name:"ellipsis",size:24,node:[["circle",{cx:"12",cy:"12",r:"1",key:"41hilf"}],["circle",{cx:"19",cy:"12",r:"1",key:"1wjl8i"}],["circle",{cx:"5",cy:"12",r:"1",key:"1pcz8c"}]],aliases:["more-horizontal"]};Ot.node;var Pe=i(Ot);var Nt={name:"eye-off",size:24,node:[["path",{d:"M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.8 10.8 0 0 1-1.444 2.49",key:"sschsj"}],["path",{d:"M14.084 14.158a3 3 0 0 1-4.242-4.242",key:"151rxh"}],["path",{d:"M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143",key:"13bj9a"}],["path",{d:"m2 2 20 20",key:"1ooewy"}]]};Nt.node;var La=i(Nt);var Et={name:"eye",size:24,node:[["path",{d:"M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0",key:"1nclc0"}],["circle",{cx:"12",cy:"12",r:"3",key:"1v7zrd"}]]};Et.node;var Je=i(Et);var Gt={name:"face-slightly-smiling",size:24,node:[["path",{d:"M15 10V9",key:"4dkmfx"}],["path",{d:"M16.472 15a6 6 0 0 1-8.943 0",key:"rfp2pa"}],["path",{d:"M9 10V9",key:"1lazqi"}],["circle",{cx:"12",cy:"12",r:"10",key:"1mglay"}]],aliases:["smile"]};Gt.node;var me=i(Gt);var Vt={name:"film",size:24,node:[["rect",{width:"18",height:"18",x:"3",y:"3",rx:"2",key:"afitv7"}],["path",{d:"M7 3v18",key:"bbkbws"}],["path",{d:"M3 7.5h4",key:"zfgn84"}],["path",{d:"M3 12h18",key:"1i2n21"}],["path",{d:"M3 16.5h4",key:"1230mu"}],["path",{d:"M17 3v18",key:"in4fa5"}],["path",{d:"M17 7.5h4",key:"myr1c1"}],["path",{d:"M17 16.5h4",key:"go4c1d"}]]};Vt.node;var Ye=i(Vt);var Wt={name:"fish",size:24,node:[["path",{d:"M6.5 12c.94-3.46 4.94-6 8.5-6s6.06 2.54 7 6c-.94 3.47-3.44 6-7 6s-7.56-2.53-8.5-6",key:"nrfgdt"}],["path",{d:"M18 12v.5",key:"18hhni"}],["path",{d:"M16 17.93a9.77 9.77 0 0 1 0-11.86",key:"16dt7o"}],["path",{d:"M7 10.67C7 8 5.58 5.97 2.73 5.5c-1 1.5-1 5 .23 6.5-1.24 1.5-1.24 5-.23 6.5C5.58 18.03 7 16 7 13.33",key:"l9di03"}],["path",{d:"M10.46 7.26C10.2 5.88 9.17 4.24 8 3h5.8a2 2 0 0 1 1.98 1.67l.23 1.4",key:"1kjonw"}],["path",{d:"m16.01 17.93-.23 1.4A2 2 0 0 1 13.8 21H9.5a5.96 5.96 0 0 0 1.49-3.98",key:"1zlm23"}]]};Wt.node;var ga=i(Wt);var Xt={name:"heart-pulse",size:24,node:[["path",{d:"M2 9.5a5.5 5.5 0 0 1 9.591-3.676.56.56 0 0 0 .818 0A5.49 5.49 0 0 1 22 9.5c0 2.29-1.5 4-3 5.5l-5.492 5.313a2 2 0 0 1-3 .019L5 15c-1.5-1.5-3-3.2-3-5.5",key:"mvr1a0"}],["path",{d:"M3.22 13H9.5l.5-1 2 4.5 2-7 1.5 3.5h5.27",key:"auskq0"}]]};Xt.node;var Ia=i(Xt);var _t={name:"heart",size:24,node:[["path",{d:"M2 9.5a5.5 5.5 0 0 1 9.591-3.676.56.56 0 0 0 .818 0A5.49 5.49 0 0 1 22 9.5c0 2.29-1.5 4-3 5.5l-5.492 5.313a2 2 0 0 1-3 .019L5 15c-1.5-1.5-3-3.2-3-5.5",key:"mvr1a0"}]]};_t.node;var $e=i(_t);var Qt={name:"library-big",size:24,node:[["rect",{width:"8",height:"18",x:"3",y:"3",rx:"1",key:"oynpb5"}],["path",{d:"M7 3v18",key:"bbkbws"}],["path",{d:"M20.4 18.9c.2.5-.1 1.1-.6 1.3l-1.9.7c-.5.2-1.1-.1-1.3-.6L11.1 5.1c-.2-.5.1-1.1.6-1.3l1.9-.7c.5-.2 1.1.1 1.3.6Z",key:"1qboyk"}]]};Qt.node;var Ca=i(Qt);var jt={name:"loader-circle",size:24,node:[["path",{d:"M21 12a9 9 0 1 1-6.219-8.56",key:"13zald"}]],aliases:["loader-2"]};jt.node;var xe=i(jt);var Kt={name:"lock-keyhole",size:24,node:[["circle",{cx:"12",cy:"16",r:"1",key:"1au0dj"}],["rect",{x:"3",y:"10",width:"18",height:"12",rx:"2",key:"6s8ecr"}],["path",{d:"M7 10V7a5 5 0 0 1 10 0v3",key:"1pqi11"}]]};Kt.node;var Oe=i(Kt);var Zt={name:"mail-open",size:24,node:[["path",{d:"M21.2 8.4c.5.38.8.97.8 1.6v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V10a2 2 0 0 1 .8-1.6l8-6a2 2 0 0 1 2.4 0z",key:"1otn1a"}],["path",{d:"m22 10-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 10",key:"1qfld7"}]]};Zt.node;var ba=i(Zt);var Jt={name:"maximize-2",size:24,node:[["path",{d:"M15 3h6v6",key:"1q9fwt"}],["path",{d:"m21 3-7 7",key:"1l2asr"}],["path",{d:"m3 21 7-7",key:"tjx5ai"}],["path",{d:"M9 21H3v-6",key:"wtvkvv"}]]};Jt.node;var ka=i(Jt);var Yt={name:"menu",size:24,node:[["path",{d:"M4 5h16",key:"1tepv9"}],["path",{d:"M4 12h16",key:"1lakjw"}],["path",{d:"M4 19h16",key:"1djgab"}]]};Yt.node;var wa=i(Yt);var $t={name:"message-circle-more",size:24,node:[["path",{d:"M2.992 16.342a2 2 0 0 1 .094 1.167l-1.065 3.29a1 1 0 0 0 1.236 1.168l3.413-.998a2 2 0 0 1 1.099.092 10 10 0 1 0-4.777-4.719",key:"1sd12s"}],["path",{d:"M8 12h.01",key:"czm47f"}],["path",{d:"M12 12h.01",key:"1mp3jc"}],["path",{d:"M16 12h.01",key:"1l6xoz"}]]};$t.node;var Sa=i($t);var Rt={name:"message-circle",size:24,node:[["path",{d:"M2.992 16.342a2 2 0 0 1 .094 1.167l-1.065 3.29a1 1 0 0 0 1.236 1.168l3.413-.998a2 2 0 0 1 1.099.092 10 10 0 1 0-4.777-4.719",key:"1sd12s"}]]};Rt.node;var va=i(Rt);var eo={name:"message-square-text",size:24,node:[["path",{d:"M22 17a2 2 0 0 1-2 2H6.828a2 2 0 0 0-1.414.586l-2.202 2.202A.71.71 0 0 1 2 21.286V5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2z",key:"18887p"}],["path",{d:"M7 11h10",key:"1twpyw"}],["path",{d:"M7 15h6",key:"d9of3u"}],["path",{d:"M7 7h8",key:"af5zfr"}]]};eo.node;var ya=i(eo);var ao={name:"message-square",size:24,node:[["path",{d:"M22 17a2 2 0 0 1-2 2H6.828a2 2 0 0 0-1.414.586l-2.202 2.202A.71.71 0 0 1 2 21.286V5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2z",key:"18887p"}]]};ao.node;var Re=i(ao);var to={name:"messages-square",size:24,node:[["path",{d:"M16 10a2 2 0 0 1-2 2H6.828a2 2 0 0 0-1.414.586l-2.202 2.202A.71.71 0 0 1 2 14.286V4a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z",key:"1n2ejm"}],["path",{d:"M20 9a2 2 0 0 1 2 2v10.286a.71.71 0 0 1-1.212.502l-2.202-2.202A2 2 0 0 0 17.172 19H10a2 2 0 0 1-2-2v-1",key:"1qfcsi"}]]};to.node;var Ne=i(to);var oo={name:"minimize-2",size:24,node:[["path",{d:"m14 10 7-7",key:"oa77jy"}],["path",{d:"M20 10h-6V4",key:"mjg0md"}],["path",{d:"m3 21 7-7",key:"tjx5ai"}],["path",{d:"M4 14h6v6",key:"rmj7iw"}]]};oo.node;var qa=i(oo);var ro={name:"notebook-pen",size:24,node:[["path",{d:"M13.4 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7.4",key:"re6nr2"}],["path",{d:"M2 6h4",key:"aawbzj"}],["path",{d:"M2 10h4",key:"l0bgd4"}],["path",{d:"M2 14h4",key:"1gsvsf"}],["path",{d:"M2 18h4",key:"1bu2t1"}],["path",{d:"M21.378 5.626a1 1 0 1 0-3.004-3.004l-5.01 5.012a2 2 0 0 0-.506.854l-.837 2.87a.5.5 0 0 0 .62.62l2.87-.837a2 2 0 0 0 .854-.506z",key:"pqwjuv"}]]};ro.node;var Pa=i(ro);var lo={name:"pencil-line",size:24,node:[["path",{d:"M13 21h8",key:"1jsn5i"}],["path",{d:"m15 5 4 4",key:"1mk7zo"}],["path",{d:"M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z",key:"1a8usu"}]]};lo.node;var Aa=i(lo);var so={name:"pin",size:24,node:[["path",{d:"M12 17v5",key:"bb1du9"}],["path",{d:"M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z",key:"1nkz8b"}]]};so.node;var Ae=i(so);var fo={name:"play",size:24,node:[["path",{d:"M5 5a2 2 0 0 1 3.008-1.728l11.997 6.998a2 2 0 0 1 .003 3.458l-12 7A2 2 0 0 1 5 19z",key:"10ikf1"}]]};fo.node;var Ee=i(fo);var uo={name:"plus",size:24,node:[["path",{d:"M5 12h14",key:"1ays0h"}],["path",{d:"M12 5v14",key:"s699le"}]]};uo.node;var he=i(uo);var io={name:"radio",size:24,node:[["path",{d:"M16.247 7.761a6 6 0 0 1 0 8.478",key:"1fwjs5"}],["path",{d:"M19.075 4.933a10 10 0 0 1 0 14.134",key:"ehdyv1"}],["path",{d:"M4.925 19.067a10 10 0 0 1 0-14.134",key:"1q22gi"}],["path",{d:"M7.753 16.239a6 6 0 0 1 0-8.478",key:"r2q7qm"}],["circle",{cx:"12",cy:"12",r:"2",key:"1c9p78"}]]};io.node;var ea=i(io);var no={name:"refresh-cw",size:24,node:[["path",{d:"M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8",key:"v9h5vc"}],["path",{d:"M21 3v5h-5",key:"1q7to0"}],["path",{d:"M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16",key:"3uifl3"}],["path",{d:"M8 16H3v5",key:"1cv678"}]]};no.node;var Le=i(no);var co={name:"rotate-ccw-clock",size:24,node:[["path",{d:"M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8",key:"1357e3"}],["path",{d:"M3 3v5h5",key:"1xhq8a"}],["path",{d:"M12 7v5l4 2",key:"1fdv2h"}]],aliases:["history"]};co.node;var be=i(co);var po={name:"save",size:24,node:[["path",{d:"M15.2 3a2 2 0 0 1 1.4.6l3.8 3.8a2 2 0 0 1 .6 1.4V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z",key:"1c8476"}],["path",{d:"M17 21v-7a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v7",key:"1ydtos"}],["path",{d:"M7 3v4a1 1 0 0 0 1 1h7",key:"t51u73"}]]};po.node;var Me=i(po);var mo={name:"scan-line",size:24,node:[["path",{d:"M3 7V5a2 2 0 0 1 2-2h2",key:"aa7l1z"}],["path",{d:"M17 3h2a2 2 0 0 1 2 2v2",key:"4qcy5o"}],["path",{d:"M21 17v2a2 2 0 0 1-2 2h-2",key:"6vwrx8"}],["path",{d:"M7 21H5a2 2 0 0 1-2-2v-2",key:"ioqczr"}],["path",{d:"M7 12h10",key:"b7w52i"}]]};mo.node;var Ge=i(mo);var xo={name:"scan-text",size:24,node:[["path",{d:"M3 7V5a2 2 0 0 1 2-2h2",key:"aa7l1z"}],["path",{d:"M17 3h2a2 2 0 0 1 2 2v2",key:"4qcy5o"}],["path",{d:"M21 17v2a2 2 0 0 1-2 2h-2",key:"6vwrx8"}],["path",{d:"M7 21H5a2 2 0 0 1-2-2v-2",key:"ioqczr"}],["path",{d:"M7 8h8",key:"1jbsf9"}],["path",{d:"M7 12h10",key:"b7w52i"}],["path",{d:"M7 16h6",key:"1vyc9m"}]]};xo.node;var Ma=i(xo);var ho={name:"search",size:24,node:[["path",{d:"m21 21-4.34-4.34",key:"14j7rj"}],["circle",{cx:"11",cy:"11",r:"8",key:"4ej97u"}]]};ho.node;var ce=i(ho);var Lo={name:"send",size:24,node:[["path",{d:"M10.03 15.76a3 3 0 0 0-1.8-1.8l-5.71-2.08a1 1 0 0 1 .1-1.8l17-7a1 1 0 0 1 1.3 1.3l-7 17a1 1 0 0 1-1.86-.04z",key:"16rpl6"}],["path",{d:"M20.7 3.3 9.34 14.66",key:"zlf921"}]]};Lo.node;var aa=i(Lo);var go={name:"settings-2",size:24,node:[["path",{d:"M14 17H5",key:"gfn3mx"}],["path",{d:"M19 7h-9",key:"6i9tg"}],["circle",{cx:"17",cy:"17",r:"3",key:"18b49y"}],["circle",{cx:"7",cy:"7",r:"3",key:"dfmy0x"}]]};go.node;var Ve=i(go);var Io={name:"shell",size:24,node:[["path",{d:"M14 11a2 2 0 1 1-4 0 4 4 0 0 1 8 0 6 6 0 0 1-12 0 8 8 0 0 1 16 0 10 10 0 1 1-20 0 11.93 11.93 0 0 1 2.42-7.22 2 2 0 1 1 3.16 2.44",key:"1cn552"}]]};Io.node;var Be=i(Io);var Co={name:"sliders-horizontal",size:24,node:[["path",{d:"M10 5H3",key:"1qgfaw"}],["path",{d:"M12 19H3",key:"yhmn1j"}],["path",{d:"M14 3v4",key:"1sua03"}],["path",{d:"M16 17v4",key:"1q0r14"}],["path",{d:"M21 12h-9",key:"1o4lsq"}],["path",{d:"M21 19h-5",key:"1rlt1p"}],["path",{d:"M21 5h-7",key:"1oszz2"}],["path",{d:"M8 10v4",key:"tgpxqk"}],["path",{d:"M8 12H3",key:"a7s4jb"}]]};Co.node;var Ba=i(Co);var bo={name:"bubbles",size:24,node:[["circle",{cx:"9.5",cy:"14.5",r:"5.5",key:"b1"}],["path",{d:"M7.2 13.5a2.6 2.6 0 0 1 2.3-1.8",key:"b1h"}],["circle",{cx:"17.5",cy:"7.5",r:"3.2",key:"b2"}],["circle",{cx:"10.2",cy:"5.2",r:"1.8",key:"b3"}]],aliases:["sparkles","stars"]};bo.node;var pe=i(bo);var ko={name:"square",size:24,node:[["rect",{width:"18",height:"18",x:"3",y:"3",rx:"2",key:"afitv7"}]]};ko.node;var Da=i(ko);var wo={name:"terminal",size:24,node:[["path",{d:"M12 19h8",key:"baeox8"}],["path",{d:"m4 17 6-6-6-6",key:"1yngyt"}]]};wo.node;var We=i(wo);var So={name:"trash",size:24,node:[["path",{d:"M10 11v6",key:"nco0om"}],["path",{d:"M14 11v6",key:"outv1u"}],["path",{d:"M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6",key:"miytrc"}],["path",{d:"M3 6h18",key:"d0wm0j"}],["path",{d:"M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2",key:"e791ji"}]],aliases:["trash-2"]};So.node;var De=i(So);var vo={name:"triangle-exclamation-point",size:24,node:[["path",{d:"m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3",key:"wmoenq"}],["path",{d:"M12 9v4",key:"juzpu7"}],["path",{d:"M12 17h.01",key:"p32p05"}]],aliases:["alert-triangle","triangle-alert"]};vo.node;var ge=i(vo);var yo={name:"upload",size:24,node:[["path",{d:"M12 3v12",key:"1x0j5s"}],["path",{d:"m17 8-5-5-5 5",key:"7q97r8"}],["path",{d:"M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4",key:"ih7n3h"}]]};yo.node;var ta=i(yo);var qo={name:"users",size:24,node:[["path",{d:"M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2",key:"1yyitq"}],["path",{d:"M16 3.128a4 4 0 0 1 0 7.744",key:"16gr8j"}],["path",{d:"M22 21v-2a4 4 0 0 0-3-3.87",key:"kshegd"}],["circle",{cx:"9",cy:"7",r:"4",key:"nufk8"}]]};qo.node;var Xe=i(qo);var _pw=i({name:"power",size:24,node:[["path",{d:"M12 2v10",key:"mnfbl"}],["path",{d:"M18.4 6.6a9 9 0 1 1-12.77.04",key:"obofu9"}]]});var _ac=i({name:"alarm-clock",size:24,node:[["circle",{cx:"12",cy:"13",r:"8",key:"3y4lt7"}],["path",{d:"M12 9v4l2 2",key:"1c63tq"}],["path",{d:"M5 3 2 6",key:"18tl5t"}],["path",{d:"m22 6-3-3",key:"1opdir"}],["path",{d:"M6.38 18.7 4 21",key:"17xu30"}],["path",{d:"M17.64 18.67 20 21",key:"kv2oe2"}]]});var Po={name:"waves-horizontal",size:24,node:[["path",{d:"M2 12q2.5 2 5 0t5 0 5 0 5 0",key:"8ddzzs"}],["path",{d:"M2 19q2.5 2 5 0t5 0 5 0 5 0",key:"1wj4st"}],["path",{d:"M2 5q2.5 2 5 0t5 0 5 0 5 0",key:"69x50u"}]],aliases:["waves"]};Po.node;var Ie=i(Po);var Ao={name:"x",size:24,node:[["path",{d:"M18 6 6 18",key:"1bl5f8"}],["path",{d:"m6 6 12 12",key:"d8bk6v"}]]};Ao.node;var se=i(Ao);var _cd=i({name:"chevron-down",size:24,node:[["path",{d:"m6 9 6 6 6-6",key:"qrunsl"}]]});function _selTx(a){if(a==null||typeof a=="boolean")return"";if(typeof a=="string"||typeof a=="number")return String(a);if(Array.isArray(a))return a.map(_selTx).join("");if(e.default.isValidElement(a))return _selTx(a.props?.children);return""}function FishStickerMatch({config, change}) {
  const mode = config.searchMode || (config.useSearch ? "vector" : "keyword")
  if (mode === "keyword") return null
  const presets = [
    [0.32, "瞎用", "沾点边的表情也可以选。"],
    [0.48, "正常", "优先挑符合当前语境的表情。"],
    [0.64, "准确", "只挑很贴切的表情，可能选得更少。"]
  ]
  // 旧配置按最近的档位显示，用户切换时才写入新值。
  const score = config.threshold ?? 0.48
  const current = presets.reduce((a, b) => Math.abs(b[0] - score) < Math.abs(a[0] - score) ? b : a, presets[1])
  return e.default.createElement(fe, {label:"选图严格程度", tip:current[2]},
    e.default.createElement(_Sel, {"aria-label":"选图严格程度", value:current[0],
      onChange:event => change("threshold", Number(event.target.value))},
      presets.map(([value, label]) => e.default.createElement("option", {key:value, value}, label))))
}
function _selOps(a){let t=[],r=l=>{e.default.Children.forEach(l,u=>{if(!u||typeof u!="object")return;if(u.type===e.default.Fragment||u.type==="optgroup")r(u.props?.children);else if(u.type==="option"){let c=_selTx(u.props?.children),w=u.props?.value!==void 0?String(u.props.value):c;t.push({value:w,label:c,disabled:!!u.props?.disabled})}})};return r(a),t}function FishFloatingPanel({layerRef,side,closing,children,...props}){
 return e.default.createElement("div",{...props,ref:layerRef,className:"pf-sel-menu","data-open":closing?"false":"true","data-closing":closing?"true":"false","data-side":side},children)
}
function FishVectorStatus({info,children}){
 const el=h.default.createElement, anchor=h.useRef(null), layer=h.useRef(null), id=h.useId()
 const [phase,set]=h.useState('hidden'), shown=phase!=='hidden'
 const open=()=>set('open'), close=()=>set(p=>p==='open'?'closing':p)
 h.useEffect(()=>{
   if(phase!=='closing')return
   const timer=setTimeout(()=>set('hidden'),155)
   return ()=>clearTimeout(timer)
 },[phase])
 h.useLayoutEffect(()=>{
   if(!shown)return
   const box=layer.current, target=anchor.current
   if(box.showPopover){box.setAttribute('popover','manual');if(!box.matches(':popover-open'))box.showPopover()}
   const place=()=>{
     const b=target.getBoundingClientRect(), height=box.offsetHeight
     const above=b.bottom+height+28>innerHeight && b.top>height+8
     box.dataset.side=above?'top':'bottom'
     box.style.left=Math.max(6,Math.min(innerWidth-6,b.right)-box.offsetWidth)+'px'
     box.style.top=Math.max(4,Math.min(innerHeight-height-4,above?b.top-height-6:b.bottom+26))+'px'
   }
   const key=ev=>{if(ev.key==='Escape')close()}
   place()
   window.addEventListener('resize',place)
   window.addEventListener('scroll',close,true)
   document.addEventListener('keydown',key)
   return ()=>{window.removeEventListener('resize',place);window.removeEventListener('scroll',close,true);document.removeEventListener('keydown',key)}
 },[shown])
 const {notes,bili,douyin}=info.bySource
 const rows=[['记忆簿',notes],['B 站漫游',bili],['抖音漫游',douyin],...(info.bySource.dream?[['梦境与往事',info.bySource.dream]]:[]),['待补建',info.missing],['已过滤',info.filtered],['往事档案',info.archived||0]]
 return el(h.default.Fragment,null,
  el('span',{className:'fm-status',ref:anchor,tabIndex:0,'aria-describedby':shown?id:undefined,onMouseEnter:open,onMouseLeave:close,onFocus:open,onBlur:close},children),
  shown&&el(FishFloatingPanel,{layerRef:layer,side:'bottom',closing:phase==='closing',role:'tooltip',id,style:{pointerEvents:'none',width:'min(188px, 85vw)',padding:'12px 15px',fontVariantNumeric:'tabular-nums'}},
   el('div',{className:'pf-act-row'},el('strong',null,'已索引'),el('strong',null,info.indexed+' 条')),
   rows.map(([label,n],i)=>el('div',{key:label,className:'pf-act-row',style:{marginTop:6,...(i===0||i===3?{borderTop:'1px solid #dbe9fa',paddingTop:6}:{})}},el('span',null,label),el('strong',null,n+' 条')))))
}
function _Sel({value:a,onChange:t,disabled:r,children:l,className:u,title:c,...w}){let s=_selOps(l),I=a==null?"":String(a),g=s.findIndex(y=>y.value===I),p=g>=0?s[g].label:I===""&&s[0]?s[0].label:"",[m,f]=(0,e.useState)(!1),[k,S]=(0,e.useState)(!1),[x,F]=(0,e.useState)(g>=0?g:0),[z,C]=(0,e.useState)("bottom"),T=(0,e.useRef)(null),q=(0,e.useRef)(null),H=(0,e.useRef)(null),O=(0,e.useRef)(0),V=(0,e.useRef)({});function W(){clearTimeout(O.current),O.current=0;let y=q.current;if(y)try{y.matches?.(":popover-open")&&y.hidePopover?.()}catch{}S(!1),f(!1)}function Q(y=!1){if(!m)return;if(y||document.querySelector(".pf-still")||matchMedia("(prefers-reduced-motion: reduce)").matches)return W();O.current||(S(!0),O.current=setTimeout(W,155))}function j(){if(r)return;clearTimeout(O.current),O.current=0,S(!1);let y=g>=0?g:s.findIndex(P=>!P.disabled);F(y>=0?y:0),f(!0)}function K(){r||(m&&!k?Q():j())}function E(y){!y||y.disabled||(y.value!==I&&t?.({target:{value:y.value},currentTarget:{value:y.value}}),Q(),requestAnimationFrame(()=>T.current?.focus({preventScroll:!0})))}function J(y){if(!s.length)return;F(P=>{let U=s.length,N=P;for(let $=0;$<U;$++)if(N=(N+y+U)%U,!s[N].disabled)return N;return P})}V.current={opts:s,hi:x,cur:I,open:m,closing:k,pick:E,move:J,close:Q,finish:W},(0,e.useEffect)(()=>()=>{clearTimeout(O.current);let y=q.current;if(y)try{y.matches?.(":popover-open")&&y.hidePopover?.()}catch{}},[]),(0,e.useEffect)(()=>{r&&m&&W()},[r,m]),(0,e.useLayoutEffect)(()=>{if(!m)return;let y=T.current,P=q.current;if(!y||!P)return;if(typeof P.showPopover=="function"){P.hasAttribute("popover")||P.setAttribute("popover","manual");try{P.matches(":popover-open")||P.showPopover()}catch{}}let U=()=>{let b=y.getBoundingClientRect(),G=window.innerWidth,de=window.innerHeight;if(b.width===0&&b.height===0||b.bottom<0||b.top>de)return V.current.finish();let Te=6,Qa=12,Ro=de-b.bottom-Te-Qa,ja=b.top-Te-Qa,ko=Math.min(V.current.opts.length*38+18,296),so=Ro>=ko||Ro>=ja?"bottom":"top",lo=Math.max(116,Math.min(288,(so==="bottom"?Ro:ja)-14));C(so),P.style.minWidth=Math.max(b.width,136)+"px",P.style.maxWidth=Math.max(b.width,Math.min(440,G-Qa*2))+"px",P.style.setProperty("--sel-mh",Math.round(lo)+"px");let mo=P.offsetWidth||b.width,xo=b.left;xo+mo>G-Qa&&(xo=Math.max(Qa,G-Qa-mo)),xo<Qa&&(xo=Qa),P.style.left=Math.round(xo)+"px",so==="bottom"?(P.style.top=Math.round(b.bottom+Te)+"px",P.style.bottom="auto"):(P.style.top="auto",P.style.bottom=Math.round(de-b.top+Te)+"px")};U(),requestAnimationFrame(()=>{H.current?.querySelector('[aria-selected="true"]')?.scrollIntoView?.({block:"nearest"})});let N=b=>{let G=b.target,de=y.closest("label");y.contains(G)||P.contains(G)||de&&de.contains(G)||V.current.close()},$=b=>{P.contains(b.target)||U()},Y=()=>U(),B=b=>{let L=V.current;if(L.closing||b.isComposing||!y.contains(b.target)&&!P.contains(b.target))return;if(b.key==="Escape")b.preventDefault(),b.stopPropagation(),L.close(),y.focus({preventScroll:!0});else if(b.key==="ArrowDown")b.preventDefault(),L.move(1);else if(b.key==="ArrowUp")b.preventDefault(),L.move(-1);else if(b.key==="Home"){b.preventDefault();let Z=L.opts.findIndex(M=>!M.disabled);Z>=0&&F(Z)}else if(b.key==="End"){b.preventDefault();for(let Z=L.opts.length-1;Z>=0;Z--)if(!L.opts[Z].disabled){F(Z);break}}else if(b.key==="Enter"||b.key===" "){b.preventDefault(),b.stopPropagation();let Z=L.opts[L.hi];Z&&!Z.disabled&&L.pick(Z)}else b.key==="Tab"&&L.close(!0)};return document.addEventListener("pointerdown",N,!0),window.addEventListener("scroll",$,!0),window.addEventListener("resize",Y),window.addEventListener("keydown",B,!0),()=>{document.removeEventListener("pointerdown",N,!0),window.removeEventListener("scroll",$,!0),window.removeEventListener("resize",Y),window.removeEventListener("keydown",B,!0)}},[m]),(0,e.useEffect)(()=>{m&&H.current?.children?.[x]?.scrollIntoView?.({block:"nearest"})},[x,m]);let n=y=>{r||m||(y.key==="ArrowDown"||y.key==="ArrowUp"||y.key==="Enter"||y.key===" ")&&(y.preventDefault(),j())};return e.default.createElement("div",{className:"pf-sel"+(u?" "+u:""),"data-open":m&&!k?"true":"false"},e.default.createElement("button",{ref:T,type:"button",role:"combobox","aria-haspopup":"listbox","aria-expanded":m&&!k,disabled:r,title:c||p,className:"pf-sel-btn",onClick:K,onKeyDown:n,...w},e.default.createElement("span",{className:"pf-sel-val"},p||"\u00A0"),e.default.createElement(_cd,{size:15,className:"pf-sel-chev","aria-hidden":!0})),m&&e.default.createElement(FishFloatingPanel,{layerRef:q,closing:k,side:z,onMouseDown:y=>y.stopPropagation(),onClick:y=>{y.preventDefault(),y.stopPropagation()}},e.default.createElement("div",{ref:H,role:"listbox",className:"pf-sel-list"},s.length?s.map((y,P)=>{let U=y.value===I;return e.default.createElement("div",{key:y.value+"\0"+P,role:"option","aria-selected":U,"aria-disabled":y.disabled||void 0,"data-hi":x===P?"true":"false",className:"pf-sel-opt",style:{"--i":Math.min(P,8)},onMouseEnter:()=>!y.disabled&&F(P),onMouseDown:N=>{N.preventDefault(),N.stopPropagation()},onClick:N=>{N.preventDefault(),N.stopPropagation(),E(y)}},e.default.createElement("span",{className:"pf-sel-lbl"},y.label),U&&e.default.createElement(ye,{size:14,className:"pf-sel-chk","aria-hidden":!0}))}):e.default.createElement("div",{className:"pf-sel-empty"},"暂无可选项"))))}var Mo=`.pf-modal {
  position: fixed;
  inset: 0;
  margin: auto;
  border: none !important;
  outline: none;
  width: min(1160px, 96vw);
  height: min(890px, 94vh);
  max-width: none;
  max-height: none;
  padding: 0;
  background: #f3f8ff;
  border-radius: 26px;
  box-shadow:
    0 0 0 1px #ffffffb3,
    0 32px 90px -16px #0a2a5570,
    0 14px 34px -12px #0a2a5538;
  overflow: hidden;
}
.pf-modal[open] {
  animation: pf-modal-in 0.5s cubic-bezier(0.22, 1, 0.36, 1);
}
.pf-modal::backdrop {
  background: radial-gradient(circle at 50% 38%, #0d2f5838, #061a347a);
}
.pf-modal[open]::backdrop {
  animation: pf-fade-in 0.38s ease-out;
}
.pf-modal.pf-closing {
  animation: pf-modal-out 0.24s cubic-bezier(0.4, 0, 1, 1) forwards;
}
.pf-modal.pf-closing::backdrop {
  animation: pf-fade-out 0.24s ease-in forwards;
}
.pf {
  --ink: #0f2f57;
  --muted: #5d7795;
  --blue: #1a6ff0;
  --sky: #5fcfff;
  --rule: #e0eaf6;
  --ice: #eef6ff;
  --navy: #0f3566;
  --shadow: 0 1px 2px #12447d0a, 0 4px 14px -6px #1a5cad1f;
  --shadow-hi: 0 2px 4px #12447d0d, 0 16px 32px -14px #1a5cad45;
  --ease: cubic-bezier(0.22, 1, 0.36, 1);
  --spring: cubic-bezier(0.34, 1.56, 0.64, 1);
  --spring-soft: cubic-bezier(0.3, 1.25, 0.5, 1);
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 14px;
  color: var(--ink);
  font:
    14px/1.55 'Segoe UI Variable Text',
    'Segoe UI',
    'Microsoft YaHei UI',
    'Microsoft YaHei',
    sans-serif;
  letter-spacing: 0;
  text-align: left;
  background:
    radial-gradient(120% 60% at 100% 0%, #e2f1ff 0%, transparent 55%),
    radial-gradient(90% 50% at 0% 100%, #ebf6ff 0%, transparent 60%), #f6faff;
  border: 1px solid #e3edf9;
  padding: 16px;
  box-sizing: border-box;
  min-width: 0;
  border-radius: 22px;
  isolation: isolate;
  overflow-wrap: anywhere;
  color-scheme: light;
  container-type: inline-size;
}
.pf :is(*, *::after, *::before) {
  box-sizing: border-box;
  min-width: 0;
}
.pf :is(button, input, select, textarea) {
  font: inherit;
  letter-spacing: inherit;
  color: inherit;
  margin: 0;
  line-height: 1.5;
}
.pf :is(button, select) {
  cursor: pointer;
}
.pf button {
  position: relative;
  border: 0;
  background: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  transition:
    background-color 0.2s,
    color 0.2s,
    border-color 0.2s,
    opacity 0.2s,
    box-shadow 0.3s var(--ease),
    translate 0.3s var(--ease),
    scale 0.18s var(--ease);
  padding: 0;
  text-align: inherit;
  white-space: normal;
  -webkit-tap-highlight-color: transparent;
}
.pf button:not(.pf-toggle):where(:not(.fq button)) {
  overflow: hidden;
}
.pf button:where(:not(.fq button))::after {
  content: '';
  position: absolute;
  left: var(--rx, 50%);
  top: var(--ry, 50%);
  width: 16px;
  height: 16px;
  margin: -8px 0 0 -8px;
  border-radius: 50%;
  background: currentColor;
  opacity: 0;
  pointer-events: none;
  transform: scale(0);
}
.pf button.pf-ripple:where(:not(.fq button))::after {
  animation: pf-ripple 0.65s var(--ease);
}
.pf button.pf-toggle::after {
  display: none;
}
.pf :is(button, select, input, textarea):focus-visible {
  outline: 2px solid #4b9dff;
  outline-offset: 2px;
}
.pf button:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
.pf button:active:not(:disabled) {
  scale: 0.97;
}
.pf button.pf-toggle:active {
  scale: 1;
}
.pf :is(h2, h3, p) {
  padding: 0;
  margin: 0;
  color: inherit;
}
.pf :is(b, strong) {
  color: var(--ink);
  font-weight: 650;
}
.pf :is(svg:not(.pf-water), progress) {
  flex-shrink: 0;
}
.pf svg.lucide {
  transition:
    translate 0.3s var(--spring),
    rotate 0.45s var(--spring),
    scale 0.3s var(--spring);
}
.pf :is(small, time) {
  display: block;
  color: var(--muted);
  font-size: 12px;
  line-height: 1.6;
}
.pf .pf-top,
.pf .pf-between,
.pf .pf-actions,
.pf .pf-brand,
.pf .pf-row,
.pf .pf-inline,
.pf header,
.pf .pf-status,
.pf .pf-copy,
.pf .pf-mode,
.pf .pf-note,
.pf .pf-check,
.pf .pf-save {
  display: flex;
  align-items: center;
  gap: 9px;
}
.pf :is(.pf-top, .pf-between, .pf-mode, .pf-note, .pf-copy) {
  justify-content: space-between;
}
.pf .pf-row {
  flex-wrap: wrap;
}

/* ---------- brand & status ---------- */
.pf .pf-brand {
  font-size: 18px;
  font-weight: 780;
  letter-spacing: 0.5px;
  color: transparent;
  background: linear-gradient(95deg, #0d3a72 20%, #1a6ff0 70%, #2fa6ff);
  -webkit-background-clip: text;
  background-clip: text;
  cursor: default;
}
.pf .pf-brand > span {
  display: grid;
  place-items: center;
  width: 34px;
  height: 34px;
  border-radius: 50%;
  background: white;
  overflow: hidden;
  box-shadow:
    0 0 0 2px #fff,
    0 0 0 3.5px #bfdfff,
    0 6px 14px -4px #1468e066;
  transition: transform 0.55s var(--spring);
}
.pf .pf-brand:hover > span {
  transform: rotate(-12deg) scale(1.08);
}
.pf .pf-actions > .pf-spin {
  color: var(--blue);
  animation:
    pf-spin 0.9s linear infinite,
    pf-fade-in 0.3s ease-out;
}
.pf button.pf-status {
  font-size: 12px;
  font-weight: 580;
  color: #3f6187;
  padding: 5px 12px 5px 10px;
  border-radius: 99px;
  background: #ffffffbf;
  box-shadow: inset 0 0 0 1px #d8e6f7;
  gap: 7px;
}
.pf button.pf-status:hover {
  background: white;
  color: var(--blue);
  translate: 0 -1px;
  box-shadow:
    inset 0 0 0 1px #b6d6fb,
    0 6px 14px -8px #1a6ff080;
}
.pf .pf-dot {
  position: relative;
  display: inline-block;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #97adc6;
  flex-shrink: 0;
}
.pf .pf-dot.ok {
  background: #10c29b;
  box-shadow: 0 0 0 3px #10c29b24;
}
.pf .pf-dot.ok::after {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: 50%;
  background: #10c29b;
  animation: pf-ping 2.2s cubic-bezier(0, 0, 0.2, 1) infinite;
}

/* ---------- navigation ---------- */
.pf nav {
  --i: 0;
  position: relative;
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 4px;
  padding: 4px;
  border-radius: 15px;
  background: #e5eefa;
  box-shadow: inset 0 1px 2px #0f3a700f;
}
.pf nav button {
  z-index: 1;
  border-radius: 11px;
  color: #4a6888;
  font-size: 13px;
  padding: 9px 0;
  gap: 6px;
  font-weight: 560;
}
.pf nav button:hover {
  color: var(--blue);
}
.pf nav button:not([aria-pressed='true']):hover {
  background: #ffffff80;
}
.pf nav button:hover svg {
  translate: 0 -2px;
}
.pf nav button[aria-pressed='true'] {
  color: var(--blue);
  background: white;
  box-shadow: 0 2px 8px #1b60a818;
  font-weight: 680;
}
.pf nav button[aria-pressed='true'] svg {
  animation: pf-pop 0.55s var(--spring);
}
@supports selector(:has(a)) {
  .pf nav button[aria-pressed='true'] {
    background: transparent;
    box-shadow: none;
  }
  .pf nav::before {
    content: '';
    position: absolute;
    top: 4px;
    bottom: 4px;
    left: 4px;
    width: calc((100% - 32px) / 7);
    border-radius: 11px;
    background: white;
    box-shadow:
      0 1px 2px #0f3a7014,
      0 6px 14px -6px #1a6ff04d;
    transform: translateX(calc(var(--i) * (100% + 4px)));
    transition: transform 0.5s var(--spring-soft);
    pointer-events: none;
  }
  .pf nav:has(> button:nth-child(2)[aria-pressed='true']) {
    --i: 1;
  }
  .pf nav:has(> button:nth-child(3)[aria-pressed='true']) {
    --i: 2;
  }
  .pf nav:has(> button:nth-child(4)[aria-pressed='true']) {
    --i: 3;
  }
  .pf nav:has(> button:nth-child(5)[aria-pressed='true']) {
    --i: 4;
  }
  .pf nav:has(> button:nth-child(6)[aria-pressed='true']) {
    --i: 5;
  }
  .pf nav:has(> button:nth-child(7)[aria-pressed='true']) {
    --i: 6;
  }
  .pf nav:has(> button:nth-child(8)[aria-pressed='true']) {
    --i: 7;
  }
}
.pf .pf-main {
  min-height: 0;
}

/* ---------- page & staggered entrance ---------- */
.pf .pf-page,
.pf .pf-columns > div,
.pf .pf-sub {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 14px;
  align-content: start;
}
.pf .pf-page > :not(.pf-columns),
.pf .pf-columns > div > * {
  animation: pf-rise-in 0.38s var(--ease) backwards;
}
.pf .pf-page > :nth-child(2) {
  animation-delay: 0.05s;
}
.pf .pf-page > :nth-child(3) {
  animation-delay: 0.1s;
}
.pf .pf-page > :nth-child(4) {
  animation-delay: 0.15s;
}
.pf .pf-page > :nth-child(n + 5) {
  animation-delay: 0.2s;
}
.pf .pf-columns > div > :nth-child(1) {
  animation-delay: 0.12s;
}
.pf .pf-columns > div > :nth-child(2) {
  animation-delay: 0.2s;
}
.pf .pf-columns > div > :nth-child(n + 3) {
  animation-delay: 0.28s;
}
.pf .pf-columns > div:nth-child(2) > :nth-child(1) {
  animation-delay: 0.16s;
}
.pf .pf-columns > div:nth-child(2) > :nth-child(2) {
  animation-delay: 0.24s;
}
.pf .pf-columns {
  display: grid;
  gap: 14px;
}
.pf :is(.pf-artGrid, .pf-log, .pf-pick) > :nth-child(2) {
  --d: 1;
}
.pf :is(.pf-artGrid, .pf-log, .pf-pick) > :nth-child(3) {
  --d: 2;
}
.pf :is(.pf-artGrid, .pf-log, .pf-pick) > :nth-child(4) {
  --d: 3;
}
.pf :is(.pf-artGrid, .pf-log, .pf-pick) > :nth-child(5) {
  --d: 4;
}
.pf :is(.pf-artGrid, .pf-log, .pf-pick) > :nth-child(6) {
  --d: 5;
}
.pf :is(.pf-artGrid, .pf-log, .pf-pick) > :nth-child(7) {
  --d: 6;
}
.pf :is(.pf-artGrid, .pf-log, .pf-pick) > :nth-child(8) {
  --d: 7;
}
.pf :is(.pf-artGrid, .pf-log, .pf-pick) > :nth-child(9) {
  --d: 8;
}
.pf :is(.pf-artGrid, .pf-log, .pf-pick) > :nth-child(10) {
  --d: 9;
}
.pf :is(.pf-artGrid, .pf-log, .pf-pick) > :nth-child(11) {
  --d: 10;
}
.pf :is(.pf-artGrid, .pf-log, .pf-pick) > :nth-child(12) {
  --d: 11;
}
.pf :is(.pf-artGrid, .pf-log, .pf-pick) > :nth-child(13) {
  --d: 12;
}
.pf :is(.pf-artGrid, .pf-log, .pf-pick) > :nth-child(14) {
  --d: 13;
}
.pf :is(.pf-artGrid, .pf-log, .pf-pick) > :nth-child(15) {
  --d: 14;
}
.pf :is(.pf-artGrid, .pf-log, .pf-pick) > :nth-child(16) {
  --d: 15;
}
.pf :is(.pf-artGrid, .pf-log, .pf-pick) > :nth-child(17) {
  --d: 16;
}
.pf :is(.pf-artGrid, .pf-log, .pf-pick) > :nth-child(n + 18) {
  --d: 17;
}

.pf .pf-hero .pf-pond-title {
  display: flex;
  align-items: baseline;
  white-space: nowrap;
}
.pf .pf-pond-title bdi {
  overflow: hidden;
  text-overflow: ellipsis;
  min-width: 0;
  white-space: pre;
}
.pf .pf-swim.pf-pond-avatar {
  display: grid;
  grid-template: 100% / 100%;
  place-items: center;
  aspect-ratio: 1;
  padding: 0;
  overflow: hidden;
  background: #dfedff;
}
.pf .pf-swim.pf-pond-avatar:is(.idle, .pending) {
  animation: pf-halo 3.4s ease-in-out infinite;
  scale: 1;
  color: #626b76;
  background: linear-gradient(150deg, #f6f7f9, #e3e7ec);
}
.pf .pf-swim.pf-pond-avatar.idle { cursor: pointer; }
.pf .pf-pond-avatar.pending img { display: none; }
.pf .pf-pond-avatar svg {
  width: 43%;
  height: 43%;
  transition: scale .24s var(--spring), color .2s;
}
.pf .pf-pond-avatar.idle:is(:hover,:focus-visible) svg { scale: 1.08; color: #465365; }
.pf .pf-pond-avatar.idle:focus-visible { outline: 3px solid #2684ff; outline-offset: 3px; }
.pf .pf-pond-avatar.idle:active svg { scale: .93; }
.pf .pf-pond-avatar img { animation: pf-photo-in .32s ease-out; }
@keyframes pf-photo-in { from {opacity: 0; scale: .94;} }


.pf .fu-list.pond-errors {
  display: grid;
  gap: 7px;
  background: transparent;
  border: 0;
  border-radius: 0;
  padding: 2px 3px 7px;
}
.pf .pond-errors article {
  min-width: 0;
  padding: 8px 14px;
  border: 1px solid var(--rule);
  border-radius: 14px;
  background: white;
  box-shadow: var(--shadow);
}
.pf .pond-errors header {
  display: flex;
  gap: 7px;
  align-items: center;
  flex-wrap: wrap;
  color: var(--blue);
}
.pf .pond-errors time { margin-left: auto; font-size: 12px; }
.pf .pond-errors p {
  margin: 3px 0 0;
  line-height: 1.65;
  overflow-wrap: anywhere;
  white-space: pre-wrap;
  user-select: text;
}
.pf .pond-errors .pond-copy { padding: 4px 7px; gap: 4px; font-size: 12px; min-height: 26px; }
.pf .pond-errors header textarea { flex: 1 0 100%; height: 120px; }
.pf .pond-errors article details summary { display: block; padding: 2px 0 0; color: var(--blue); cursor: pointer; font-size: 12px; }
.pf .pond-errors article details p { font: 12px/1.6 Consolas, monospace; }
.pf .pond-errors strong { overflow-wrap: anywhere; }
.pf .fu-body > small { color: #526e91; }
.pf .fu-dialog[aria-label="错误日志"] .pf-act-head { overflow: clip; }
.pf .fu-dialog[aria-label="错误日志"] .fu-body { gap: 9px; }

/* The second line fits the existing chat header, including compact mode. */
.pf .fq-head .fq-heading { flex: 1; min-width: 0; display: grid; gap: 2px; grid-template-columns: minmax(0, 1fr); }
.pf .fq-heading .fq-title { min-height: 23px; }
.pf .fq-head .fq-context-open {
  display: inline-flex; align-items: center; justify-self: start; justify-content: flex-start;
  gap: 5px; max-width: 100%; min-width: 0; padding: 0 6px; margin-left: -6px;
  height: 22px; font-size: 12px; font-weight: 500; line-height: 1.35; white-space: nowrap;
  color: #416d9f; border-radius: 7px; font-variant-numeric: tabular-nums;
  transition: color .18s, background .18s;
}
.pf .fq-context-open small {
  font-size: inherit; color: #607f9e; padding-left: 8px; margin-left: 3px;
  line-height: 1; border-left: 1px solid #ceddee;
}
.pf .fq-context-open:after {
  content: ''; border-top: 1.5px solid; border-right: 1.5px solid;
  width: 5px; height: 5px; transform: rotate(45deg); margin: 0 3px 0 2px; opacity: .75;
}
.pf .fq-head .fq-context-open:is(:hover, [aria-expanded=true]) { color: #1465d3; background: #e9f3ff; }
.pf .fq-context-open:focus-visible, .pf .fq-context-summary:focus-visible { outline: 2px solid #78aaf2; }
.pf .fq-popup.fq-context {
  width: 490px; max-width: 100%; min-width: 0; gap: 14px; padding: 18px 21px;
  overflow-y: auto; overscroll-behavior: contain; scrollbar-width: thin;
  transform-origin: center; font-variant-numeric: tabular-nums;
}
.pf .fq-context .fq-popup-title b, .pf .fq-context .fq-popup-title button { flex: none; }
.pf .fq-context .fq-popup-title small {
  font-size: 12px; color: var(--muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.pf .fq-context-stats { display: grid; grid-template-columns: 2fr 3fr; gap: 24px; }
.pf .fq-context-meter { display: grid; align-content: start; gap: 5px; min-width: 0; color: #607c9c; font-size: 13px; }
.pf .fq-context-meter small { color: #577492; font-size: 12px; }
.pf .fq-context-meter strong { color: #193e68; font-size: 20px; font-weight: 650; }
.pf .fq-context-value { display: flex; align-items: baseline; gap: 3px; white-space: nowrap; }
.pf .fq-context-value .fq-context-current { flex: none; }
.pf .fq-context-meter .fq-context-icon {
  width: 22px; height: 22px; flex: none; align-self: center; border-radius: 6px; color: #929fae;
}
.pf .fq-context-meter .fq-context-check { color: #216cdd; }
.pf .fq-context-meter button:is(:hover, :focus-visible):enabled { color: #1465d3; background: #eaf3ff; }
.pf .fq-context-meter[data-editing=true] small {
  display: flex; align-items: center; justify-content: space-between; gap: 3px;
}
.pf .fq-context-meter .fq-context-reset { font-size: 11px; color: #577492; border-radius: 4px; }
.pf .fq-context-meter .fq-context-value input {
  width: 10.5ch; min-height: 0; height: 24px; padding: 1px 4px; text-align: center; border-radius: 6px; border: 1px solid #ccdef5;
  background: #f5f9fe; line-height: 20px; color: #193e68; font-variant-numeric: tabular-nums;
}
.pf .fq-context-meter:first-child .fq-context-value input { width: 5.5ch; }
.pf .fq-context-meter .fq-context-value input:focus { outline: 0; box-shadow: 0 0 0 2px #e1eeff; border-color: #6da5f5; }
.pf .fq-context-meter .fq-context-value input[aria-invalid=true] { border-color: #d47e83; }
.pf .fq-context-meter .fq-context-feedback { font-size: 11px; overflow-wrap: anywhere; }
.pf .fq-context-meter progress {
  appearance: none; display: block; width: 100%; height: 6px; color: #4489f6;
  background: #e8f0fc; border: 0; border-radius: 6px; overflow: hidden; margin-top: 3px;
}
.pf .fq-context-meter progress::-webkit-progress-bar { background: transparent; }
.pf .fq-context-meter progress::-webkit-progress-value { background: #4087f3; border-radius: 6px; }
.pf .fq-context-meter progress::-moz-progress-bar { background: #4087f3; border-radius: 6px; }
.pf .fq-context-actions { display: flex; align-items: center; gap: 8px; margin: 3px 0 -5px; }
.pf .fq-context-actions b { font-size: 14px; }
.pf .fq-context-actions .fq-save { display: inline-flex; align-items: center; gap: 6px; padding: 7px 12px; }
.pf .fq-context-actions .fq-save:disabled { opacity: 1; background: #eff4fb; color: #7289a5; cursor: default; }
.pf .fq-context .fq-context-summary {
  flex: 0 1 auto; min-height: 86px; max-height: min(36vh, 340px); padding: 12px 14px;
  background: #f5f9fe; border: 1px solid #e2ecf9; border-radius: 12px;
  white-space: pre-wrap; overflow-wrap: anywhere; overflow-y: auto; overscroll-behavior: contain;
  line-height: 1.8; color: #294966; font-size: 13px; user-select: text; scrollbar-width: thin;
}
.pf .fq-context-summary[data-empty=true] { display: flex; align-items: center; justify-content: center; color: #637d99; }
.pf .fq-context p, .pf .fq-context-feedback { font-size: 12px; line-height: 1.7; color: #607c9c; margin: 0; }
.pf .fq-context-feedback[data-kind=ok] { color: #087856; }
.pf .fq-context-feedback[data-kind=busy] { color: #175fd7; }
.pf .fq-context-feedback[data-kind=error] { color: #b53e49; }
@container (max-width: 490px) {
  .pf .fq-context-open small { display: none; }
  .pf .fq-popup.fq-context { gap: 10px; padding: 12px 14px; }
  .pf .fq-context-stats { display: flex; flex-wrap: wrap; gap: 12px; }
  .pf .fq-context-meter { flex: 2 0 108px; font-size: 12px; }
  .pf .fq-context-meter:last-child { flex: 3 0 165px; }
  .pf .fq-context-value { min-height: 26px; }
  .pf .fq-context-meter strong { font-size: 17px; }
  .pf .fq-context-meter[data-editing=true] .fq-context-current { display: none; }
  .pf .fq-context-meter .fq-context-icon { width: 20px; }
  .pf .fq-context-meter[data-editing=true] small { font-size: 11px; }
}
@container (max-width: 385px) {
  .pf .fq-heading .fq-title { gap: 5px; }
  .pf .fq-heading .fq-title > span { display: none; }
  .pf .fq-heading .fq-title button.fq-memmode { min-width: auto; padding: 0 7px; }
}

.pf .pf-hero {
  position: relative;
  isolation: isolate;
  overflow: hidden;
  background:
    radial-gradient(60% 95% at 10% 0%, #ffffffd9 0%, transparent 62%),
    linear-gradient(165deg, #eef9ff 0%, #cdeeff 40%, #a3ddff 76%, #7fcbff 100%);
  border-radius: 22px;
  min-height: 200px;
  display: flex;
  align-items: center;
  padding: 22px 24px 34px;
  box-shadow:
    inset 0 0 0 1px #ffffffa6,
    0 12px 32px -16px #1a6ff066;
}
.pf .pf-hero::before {
  content: '';
  position: absolute;
  inset: -30% -15%;
  background: repeating-linear-gradient(
    112deg,
    transparent 0 46px,
    #ffffff30 46px 66px,
    transparent 66px 124px
  );
  -webkit-mask-image: radial-gradient(65% 75% at 28% 0%, #000 0%, transparent 78%);
  mask-image: radial-gradient(65% 75% at 28% 0%, #000 0%, transparent 78%);
  z-index: -2;
  animation: pf-rays 16s ease-in-out infinite alternate;
}
.pf .pf-hero::after {
  content: '';
  position: absolute;
  width: 240px;
  height: 240px;
  left: -70px;
  top: -110px;
  border-radius: 50%;
  background: radial-gradient(circle, #ffffffd0 0%, #ffffff00 70%);
  z-index: -2;
  animation: pf-glow 7s ease-in-out infinite alternate;
}
.pf .pf-surface {
  position: relative;
  max-width: 62%;
}
.pf .pf-eyebrow {
  display: inline-flex;
  width: fit-content;
  align-items: center;
  gap: 7px;
  font-size: 12px;
  font-weight: 620;
  color: #2a6299;
  padding: 3px 12px 3px 9px;
  border-radius: 99px;
  background: #ffffff9e;
  box-shadow:
    inset 0 0 0 1px #ffffffd6,
    0 3px 10px -5px #1a6ff04d;
}
.pf .pf-hero h2 {
  font-size: 27px;
  letter-spacing: 1px;
  font-weight: 800;
  margin: 9px 0 2px;
  line-height: 1.25;
  color: transparent;
  background: linear-gradient(100deg, #0b3468 10%, #1662d6 62%, #1f8ff5);
  -webkit-background-clip: text;
  background-clip: text;
}
.pf .pf-hero p {
  font-size: 13px;
  color: #2f6290;
  margin: 5px 0 16px;
}
.pf .pf-hero p:last-child {
  margin-bottom: 0;
}
.pf .pf-hero button.primary {
  box-shadow:
    inset 0 1px 0 #ffffff45,
    0 8px 20px -6px #1a6ff0b0;
}
.pf .pf-sea,
.pf .pf-water {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  z-index: -1;
  pointer-events: none;
}
.pf .pf-water > path {
  animation: pf-wave 8s ease-in-out infinite alternate;
}
.pf .pf-water > path:nth-of-type(2) {
  animation-duration: 6.4s;
  animation-delay: -2s;
}
.pf .pf-water > path:nth-of-type(3) {
  animation-duration: 9.6s;
  animation-delay: -4s;
  animation-direction: alternate-reverse;
}
.pf .pf-water > path:nth-of-type(4) {
  animation-duration: 5.4s;
}
.pf .pf-water g path {
  transform-box: fill-box;
  transform-origin: 50% 100%;
  animation: pf-sway 4.6s ease-in-out infinite alternate;
}
.pf .pf-water g path:nth-child(2) {
  animation-duration: 3.8s;
  animation-delay: -1.2s;
}
.pf .pf-water g path:nth-child(3) {
  animation-duration: 5.4s;
  animation-delay: -2.5s;
}
.pf .pf-fish {
  display: block;
  width: 88px;
  flex-shrink: 0;
}
.pf .pf-fish img,
.pf .pf-brand > span img,
.pf .pf-chat .pf-fish img {
  display: block;
  width: 100%;
  height: auto;
  aspect-ratio: 1;
  object-fit: cover;
  border-radius: 50%;
}
.pf .pf-swim {
  position: absolute;
  right: 10%;
  width: 32%;
  top: 48%;
  max-width: 142px;
  border: 4px solid white;
  border-radius: 50%;
  box-shadow: 0 10px 24px #1365bc36;
  animation:
    pf-swim 6.8s ease-in-out infinite,
    pf-halo 3.4s ease-in-out infinite;
  transform: translateY(-50%);
  transition: scale 0.5s var(--spring);
}
.pf .pf-hero:hover .pf-swim {
  scale: 1.06;
}
.pf .pf-schools {
  position: absolute;
  right: 4%;
  top: 13%;
  width: 72px;
  color: #ffffffc4;
  animation: pf-school 8s ease-in-out infinite;
}
.pf .pf-schools svg {
  width: 25px;
  position: absolute;
  animation: pf-tail 1.6s ease-in-out infinite alternate;
}
.pf .pf-schools svg:nth-child(2) {
  left: 32px;
  top: -9px;
  width: 17px;
  animation-delay: -0.5s;
}
.pf .pf-schools svg:nth-child(3) {
  left: 27px;
  top: 10px;
  width: 19px;
  animation-delay: -1s;
}
.pf .pf-bubbles i {
  position: absolute;
  border: 1.5px solid #fff9;
  background: #ffffff24;
  width: 14px;
  height: 14px;
  border-radius: 50%;
  left: 57%;
  top: 53%;
  animation: pf-rise 5s ease-out infinite;
}
.pf .pf-bubbles i:after {
  content: '';
  position: absolute;
  width: 28%;
  height: 28%;
  top: 13%;
  left: 13%;
  border-radius: 50%;
  background: white;
}
.pf .pf-bubbles i:nth-child(2) {
  animation-delay: -2s;
  left: 54%;
  width: 9px;
  height: 9px;
}
.pf .pf-bubbles i:nth-child(3) {
  animation-delay: -1s;
  left: 59%;
  width: 6px;
  height: 6px;
}
.pf .pf-bubbles i:nth-child(4) {
  animation-delay: -3s;
  left: 88%;
  top: 87%;
}
.pf .pf-bubbles i:nth-child(5) {
  animation-delay: -2.2s;
  left: 93%;
  top: 82%;
  width: 9px;
  height: 9px;
}
.pf .pf-bubbles i:nth-child(6) {
  animation-delay: -4s;
  left: 68%;
  top: 78%;
  width: 18px;
  height: 18px;
}

/* ---------- buttons ---------- */
.pf button.pf-btn {
  display: inline-flex;
  width: fit-content;
  max-width: 100%;
  font-size: 13px;
  line-height: 1.4;
  color: #1d68d0;
  background: #eaf3ff;
  border: 1px solid #dbe9fb;
  padding: 7px 13px;
  min-height: 34px;
  border-radius: 11px;
  font-weight: 600;
}
.pf button.pf-btn:hover:not(:disabled) {
  background: #ddecff;
  border-color: #c2dbfb;
  translate: 0 -1px;
  box-shadow: 0 6px 14px -8px #1a6ff070;
}
.pf button.primary {
  color: white;
  background: linear-gradient(135deg, #3d97ff 0%, #1a6ff0 55%, #1558d6 100%);
  border-color: transparent;
  box-shadow:
    inset 0 1px 0 #ffffff40,
    0 6px 16px -6px #1a6ff0a6;
}
.pf button.primary::before {
  content: '';
  position: absolute;
  top: 0;
  bottom: 0;
  left: -60%;
  width: 45%;
  background: linear-gradient(100deg, transparent, #ffffff5c, transparent);
  transform: skewX(-18deg);
  transition: transform 0.75s var(--ease);
  pointer-events: none;
}
.pf button.primary:hover:not(:disabled)::before {
  transform: skewX(-18deg) translateX(430%);
}
.pf button.primary:hover:not(:disabled) {
  background: linear-gradient(135deg, #348fff 0%, #1565e6 55%, #114fc6 100%);
  border-color: transparent;
  translate: 0 -2px;
  box-shadow:
    inset 0 1px 0 #ffffff40,
    0 12px 24px -8px #1a6ff0b8;
}
.pf button.link,
.pf button.clear {
  background: transparent;
  border-color: transparent;
  color: var(--blue);
  padding: 4px 6px;
  min-height: 28px;
  box-shadow: none;
}
.pf button.link {
  background: linear-gradient(currentColor, currentColor) 6px calc(100% - 3px) / 0 1.5px no-repeat transparent;
  transition:
    background-size 0.35s var(--ease),
    color 0.2s,
    opacity 0.2s,
    scale 0.18s var(--ease);
}
.pf button.link:hover:not(:disabled) {
  background-color: transparent;
  background-size: calc(100% - 12px) 1.5px;
  border-color: transparent;
  box-shadow: none;
  translate: none;
  color: #0f5bd0;
}
.pf button.clear {
  color: #55728f;
  padding: 6px;
  border-radius: 10px;
}
.pf button.clear:hover:not(:disabled) {
  background: #e4effc;
  color: var(--blue);
  border-color: transparent;
  box-shadow: none;
  translate: none;
}
.pf button.danger {
  background: #fff0f3;
  color: #c23d62;
  border-color: #ffd9e2;
  animation: pf-shake 0.45s var(--ease);
}
.pf button.danger:hover:not(:disabled) {
  background: #ffe2e9;
  border-color: #ffc2d0;
  box-shadow: 0 6px 14px -8px #d6345f70;
}
.pf button:hover:not(:disabled) :is(.lucide-arrow-right, .lucide-chevron-right) {
  translate: 3px 0;
}
.pf button:hover:not(:disabled) .lucide-chevron-left {
  translate: -3px 0;
}
.pf button:hover:not(:disabled,.pf-batch-rebuild) .lucide-refresh-cw {
  rotate: 180deg;
}
.pf button:disabled:not(.pf-batch-rebuild) .lucide-refresh-cw,
.pf button.pf-batch-rebuild:enabled .lucide-refresh-cw {
  animation: pf-spin 1s linear infinite;
}
.pf button:hover:not(:disabled) .lucide-send {
  translate: 2px -2px;
}
.pf button:active:not(:disabled) .lucide-send {
  translate: 6px -6px;
}
.pf button:hover:not(:disabled) :is(.lucide-plus, .lucide-x) {
  rotate: 90deg;
}
.pf button:hover:not(:disabled) .lucide-upload {
  translate: 0 -2px;
}
.pf button:hover:not(:disabled) .lucide-pencil {
  rotate: -14deg;
}
.pf button:hover:not(:disabled) .lucide-sparkles {
  rotate: 18deg;
  scale: 1.15;
}
.pf button:hover:not(:disabled) .lucide-trash {
  animation: pf-wiggle 0.5s ease;
}
.pf
  button:hover:not(:disabled)
  :is(
    .lucide-save,
    .lucide-search,
    .lucide-play,
    .lucide-clipboard,
    .lucide-users,
    .lucide-lock-keyhole,
    .lucide-scan-line,
    .lucide-film,
    .lucide-square,
    .lucide-maximize-2,
    .lucide-minimize-2,
    .lucide-activity
  ) {
  scale: 1.16;
}

/* ---------- metrics ---------- */
.pf .pf-metrics {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 10px;
}
.pf .pf-metrics > button,
.pf .pf-card {
  border: 1px solid var(--rule);
  border-radius: 18px;
  background: white;
  box-shadow: var(--shadow);
}
.pf .pf-metrics > button {
  --c: #2785ea;
  --t: #e7f1ff;
  flex-direction: column;
  align-items: flex-start;
  gap: 6px;
  padding: 14px 13px;
}
.pf .pf-metrics > button:nth-child(2) {
  --c: #10a9a6;
  --t: #e0f6f4;
}
.pf .pf-metrics > button:nth-child(4) {
  --c: #1677ff;
  --t: #e5f1ff;
}
.pf .pf-metrics > button:nth-child(3) {
  --c: #ef9234;
  --t: #fff1e2;
}
.pf .pf-metrics > button::before {
  content: '';
  position: absolute;
  right: -22px;
  top: -22px;
  width: 74px;
  height: 74px;
  border-radius: 50%;
  background: var(--t);
  opacity: 0.75;
  transition: transform 0.55s var(--spring);
  pointer-events: none;
}
.pf .pf-metrics > button:hover {
  translate: 0 -3px;
  border-color: #c3defc;
  box-shadow: var(--shadow-hi);
}
.pf .pf-metrics > button:hover::before {
  transform: scale(1.45);
}
.pf .pf-metrics > button span,
.pf .pf-metrics > button b {
  position: relative;
}
.pf .pf-metrics > button span {
  display: flex;
  align-items: center;
  gap: 7px;
  color: var(--muted);
  font-size: 12px;
}
.pf .pf-metrics > button svg {
  width: 26px;
  height: 26px;
  padding: 5px;
  border-radius: 8px;
  color: var(--c);
  background: var(--t);
}
.pf .pf-metrics > button:hover svg {
  rotate: -10deg;
  scale: 1.1;
}
.pf .pf-metrics > button b {
  font-size: 26px;
  line-height: 1.2;
  font-weight: 720;
  font-variant-numeric: tabular-nums;
  animation: pf-pop 0.6s var(--spring) 0.25s backwards;
}

/* ---------- cards ---------- */
.pf .pf-card {
  position: relative;
  padding: 18px;
  display: flex;
  flex-direction: column;
  gap: 14px;
  align-items: stretch;
  transition:
    box-shadow 0.35s var(--ease),
    border-color 0.3s;
}
.pf .pf-card::before {
  content: '';
  position: absolute;
  left: 26px;
  right: 26px;
  top: -1px;
  height: 2px;
  border-radius: 2px;
  background: linear-gradient(90deg, transparent, #5fcfff, #1a6ff0, transparent);
  opacity: 0;
  transform: scaleX(0.3);
  transition:
    opacity 0.35s,
    transform 0.55s var(--ease);
  pointer-events: none;
}
.pf .pf-card:hover {
  box-shadow: var(--shadow-hi);
  border-color: #d2e3f7;
}
.pf .pf-card:hover::before {
  opacity: 1;
  transform: none;
}
.pf header {
  font-size: 15px;
  min-height: 28px;
}
.pf header > b {
  margin-right: auto;
}
.pf header > svg {
  width: 30px;
  height: 30px;
  padding: 6.5px;
  border-radius: 10px;
  color: #1f78e6;
  background: linear-gradient(140deg, #edf6ff, #d9ebff);
  box-shadow: inset 0 0 0 1px #ffffffb3;
}
.pf .pf-card:hover > header > svg {
  rotate: -8deg;
  scale: 1.06;
}
.pf .pf-card p {
  color: #48678a;
  font-size: 13px;
  line-height: 1.75;
  white-space: pre-wrap;
}
.pf .pf-step {
  justify-content: flex-start;
  font-size: 13px;
  margin: -3px 0;
  padding: 8px;
  border-radius: 11px;
  gap: 10px;
}
.pf .pf-step:hover {
  color: var(--blue);
  background: var(--ice);
  translate: 3px 0;
}
.pf .pf-step > span {
  background: linear-gradient(#f0f7ff, #dcecff);
  box-shadow: inset 0 0 0 1px #cde2fb;
  border-radius: 100%;
  width: 22px;
  height: 22px;
  text-align: center;
  line-height: 22px;
  color: var(--blue);
  font-weight: 640;
  font-size: 12px;
}
.pf .pf-step > .lucide-circle-check {
  animation: pf-pop 0.55s var(--spring) 0.3s backwards;
}
.pf .pf-step > svg:last-child {
  margin-left: auto;
  color: #88a2c0;
}
.pf .pf-model {
  justify-content: flex-start;
  font-size: 13px;
  padding: 11px 13px;
  border-radius: 12px;
  background: linear-gradient(90deg, #f0f7ff, #f8fbff);
  border: 1px solid #e3eefb;
}
.pf .pf-model:hover {
  border-color: #c4ddfa;
  background: #edf5ff;
}
.pf .pf-model span {
  margin-right: auto;
  flex-shrink: 0;
}
.pf .pf-model strong {
  font-size: 12px;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  color: var(--blue);
}
.pf .pf-run,
.pf .pf-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}
.pf .pf-run {
  gap: 8px;
}
.pf .pf-run .fu-open,
.pf .pf-run p {
  display: flex;
  justify-content: space-between;
  gap: 5px;
  flex-wrap: wrap;
  padding: 8px 11px;
  border-radius: 11px;
  background: #f6faff;
  border: 1px solid #edf3fb;
  transition:
    background-color 0.2s,
    border-color 0.2s;
}
.pf .pf-run .fu-open:hover,
.pf .pf-run p:hover {
  background: #eef6ff;
  border-color: #d9e9fb;
}
.pf .pf-run .fu-open {
  cursor: pointer;
  align-items: center;
  color: inherit;
  font: inherit;
  text-align: left;
}
.pf .fu-open b {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  color: var(--blue);
}
.pf .fu-open svg,
.pf .fu-list svg {
  transition: transform 0.2s var(--ease);
  color: var(--blue);
  flex: none;
}
.pf .fu-open:hover svg {
  transform: translateX(2px);
}
.pf dialog.pf-act-dialog.fu-dialog {
  width: min(640px, 95vw);
  margin: auto;
  padding: 0;
  max-height: 92vh;
  max-width: 96vw;
  font-size: 14px;
  outline: none;
  font-variant-numeric: tabular-nums;
}
.pf .fu-dialog::backdrop {
  background: #173a6359;
  animation: pf-act-fade-in 0.22s var(--ease);
}
.pf .fu-dialog.closing {
  animation: pf-act-pop-out 0.17s ease forwards;
}
.pf .fu-dialog.closing::backdrop {
  animation: pf-act-fade-out 0.17s ease forwards;
}
.pf .fu-dialog > div {
  display: flex;
  flex-direction: column;
  max-height: min(740px, 90vh);
}
.pf .fu-dialog .pf-act-head {
  flex: none;
  gap: 9px;
  flex-wrap: wrap;
}
.pf .fu-total {
  margin-right: auto;
  color: var(--blue);
  font-weight: 600;
}
.pf .fu-dialog .fu-body {
  overflow: auto;
  overscroll-behavior: contain;
  scrollbar-gutter: stable;
  gap: 14px;
}
.pf .fu-body > div {
  flex: none;
}
.pf .fu-figs {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 107px), 1fr));
  gap: 8px;
}
.pf .fu-figs > div {
  border: 1px solid var(--rule);
  border-radius: 12px;
  background: white;
  padding: 9px 12px;
  min-width: 0;
}
.pf .fu-figs span,
.pf .fu-sections span,
.pf .fu-list time,
.pf .fu-list summary > span,
.pf .fu-legend span {
  color: var(--muted);
  font-size: 12px;
}
.pf .fu-figs b {
  display: block;
  font-size: 17px;
  overflow-wrap: anywhere;
}
.pf .fu-sections {
  display: grid;
  gap: 10px;
}
.pf .fu-kind {
  display: grid;
  align-items: center;
  grid-template-columns: minmax(58px, 1.4fr) 48px 3fr minmax(55px, 1fr) 48px;
  gap: 7px;
}
.pf .fu-kind b:nth-last-child(2),
.pf .fu-kind span:last-child {
  text-align: right;
}
.pf .fu-track {
  height: 7px;
  border-radius: 5px;
  background: var(--ice);
  overflow: hidden;
}
.pf .fu-track i {
  height: 100%;
  border-radius: 5px;
  display: block;
  transform-origin: left;
  animation: fu-grow 0.46s var(--ease);
}
@keyframes fu-grow {
  from {
    transform: scaleX(0);
  }
}
.pf .fu-list {
  border: 1px solid var(--rule);
  border-radius: 14px;
  background: #fff;
  overflow: hidden;
}
.pf .fu-legend {
  display: flex;
  gap: 12px;
  align-items: baseline;
  margin-bottom: -5px;
}
.pf .fu-list details + details {
  border-top: 1px solid var(--rule);
}
.pf .fu-list summary {
  display: flex;
  align-items: center;
  cursor: pointer;
  gap: 10px;
  padding: 10px;
  transition: background-color 0.16s;
}
.pf .fu-list summary::-webkit-details-marker {
  display: none;
}
.pf .fu-list summary > span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  flex: 1;
}
.pf .fu-list summary > b:last-child {
  color: var(--blue);
}
.pf .fu-list details[open] summary,
.pf .fu-list summary:hover {
  background: var(--ice);
}
.pf .fu-list details[open] svg {
  transform: rotate(90deg);
}
.pf .fu-more {
  display: grid;
  gap: 5px;
  padding: 11px 16px 14px;
  color: #42658d;
  font-size: 12px;
  overflow-wrap: anywhere;
  animation: pf-act-fade-in 0.22s var(--ease);
}
.pf .fu-chips {
  display: flex;
  gap: 5px;
  flex-wrap: wrap;
}
.pf .fu-chips span {
  background: #f1f7ff;
  color: #335b8e;
  padding: 3px 7px;
  border-radius: 6px;
}
@media (max-width: 510px) {
  .pf .fu-dialog .pf-act-head {
    gap: 5px;
    padding: 10px;
  }
  .pf .fu-dialog .pf-act-icon {
    display: none;
  }
  .pf .fu-dialog .fu-body {
    padding: 12px;
  }
  .pf .fu-legend span {
    display: none;
  }
  .pf .fu-list summary {
    gap: 5px;
  }
  .pf .fu-kind {
    grid-template-columns: 1.6fr 36px 1fr 58px 44px;
    gap: 3px;
  }
  .pf .fu-figs {
    grid-template-columns: 1fr 1fr;
  }
}
@media (prefers-reduced-motion: reduce) {
  .pf .fu-dialog,
  .pf .fu-dialog *,
  .pf .fu-dialog::backdrop {
    animation: none !important;
    transition: none !important;
  }
}

.pf .fu-vec {
  margin: 0 0 12px;
  font-size: 12px;
  line-height: 1.8;
  overflow-wrap: anywhere;
  color: #506a88;
}
.pf .fu-vec summary {
  cursor: pointer;
  color: var(--primary, #2476d9);
  font-weight: 600;
}
.pf .fu-vec[open] div {
  padding: 3px 0 0 14px;
}
.pf .fu-dialog > div:has(.fu-pager[data-multi]) {
  height: min(740px, 90vh);
}
.pf .fu-dialog .fu-body {
  flex: 1 1 auto;
  gap: 10px;
  min-height: 0;
}
.pf .fu-body > details {
  flex: none;
}
.pf .fu-dialog .fu-vec {
  margin: 0;
}
.pf .fu-figs > div {
  padding: 7px 12px;
}
.pf .fu-breakdown {
  border: 1px solid var(--rule);
  padding: 0 10px;
  background: #f4f9ff;
  border-radius: 10px;
}
.pf .fu-breakdown summary {
  display: flex;
  align-items: center;
  gap: 8px;
  cursor: pointer;
  padding: 8px 0;
  color: #355a86;
  font-size: 12px;
}
.pf .fu-breakdown summary::-webkit-details-marker {
  display: none;
}
.pf .fu-breakdown summary svg {
  color: var(--blue);
  transition: transform 0.2s var(--ease);
}
.pf .fu-breakdown[open] summary svg {
  transform: rotate(90deg);
}
.pf .fu-breakdown .fu-sections {
  margin: 8px 0 14px;
  animation: pf-act-fade-in 0.2s var(--ease);
}
.pf .fu-breakdown .pf-act-note {
  margin-bottom: 10px;
}
.pf .fu-strip {
  display: flex;
  flex: 1;
  margin: 0 6px;
  height: 6px;
  border-radius: 10px;
  overflow: hidden;
  background: var(--ice);
}
.pf .fu-list {
  transition: opacity 0.14s ease;
}
.pf .fu-list[data-loading] {
  opacity: 0.56;
}
.pf .fu-list > :is(details,article) {
  will-change: transform, opacity;
}
.pf .fu-list[data-dir='next'] > :is(details,article) {
  animation: fu-row-next 0.28s var(--ease) calc(var(--i, 0) * 26ms) both;
}
.pf .fu-list[data-dir='prev'] > :is(details,article) {
  animation: fu-row-prev 0.28s var(--ease) calc(var(--i, 0) * 26ms) both;
}
.pf .fu-list[data-dir='fade'] > :is(details,article) {
  animation: fu-row-fade 0.24s var(--ease) calc(var(--i, 0) * 22ms) both;
}
@keyframes fu-row-next {
  from {
    opacity: 0;
    transform: translate3d(16px, 0, 0);
  }
  to {
    opacity: 1;
    transform: translate3d(0, 0, 0);
  }
}
@keyframes fu-row-prev {
  from {
    opacity: 0;
    transform: translate3d(-16px, 0, 0);
  }
  to {
    opacity: 1;
    transform: translate3d(0, 0, 0);
  }
}
@keyframes fu-row-fade {
  from {
    opacity: 0;
    transform: translate3d(0, 8px, 0);
  }
  to {
    opacity: 1;
    transform: translate3d(0, 0, 0);
  }
}
.pf .fu-list summary {
  padding: 8px 10px;
}
.pf .fu-pager,
.pf .fu-error {
  display: flex;
  flex: none;
  gap: 8px;
  justify-content: space-between;
  align-items: center;
  padding: 12px 18px;
  border-top: 1px solid var(--rule);
  background: linear-gradient(#fff, #f6faff);
  font-size: 12px;
  color: var(--muted);
  flex-wrap: wrap;
}
.pf .fu-error {
  color: #ad4a38;
  overflow-wrap: anywhere;
}
.pf .fu-range b {
  color: var(--navy);
  font-weight: 600;
}
.pf .fu-pages {
  display: flex;
  gap: 4px;
  align-items: center;
}
.pf .fu-pages button {
  display: grid;
  place-items: center;
  font: inherit;
  font-weight: 600;
  min-width: 30px;
  height: 30px;
  padding: 0 5px;
  border: 1px solid transparent;
  border-radius: 9px;
  background: transparent;
  color: #486789;
  cursor: pointer;
  transition:
    background-color 0.16s,
    color 0.16s,
    transform 0.16s var(--ease);
}
.pf .fu-pages button:first-child svg {
  transform: rotate(180deg);
}
.pf .fu-pages button:is(:first-child, :last-child) {
  border-color: var(--rule);
  color: var(--blue);
  background: #fff;
}
.pf .fu-pages button:hover:enabled:not([aria-current]) {
  color: var(--blue);
  background: var(--ice);
}
.pf .fu-pages button:active:enabled {
  transform: scale(0.93);
}
.pf .fu-pages button[aria-current='page'] {
  color: white;
  background: linear-gradient(135deg, #429aff, #206dee);
  box-shadow: 0 3px 8px #2279f436;
  cursor: default;
}
.pf .fu-pages button:disabled:not([aria-current]) {
  opacity: 0.42;
  cursor: default;
}
.pf .fu-pages button:focus-visible {
  outline: 2px solid var(--blue);
  outline-offset: 1px;
}
.pf .fu-page-index {
  display: none;
}
@media (max-width: 540px) {
  .pf .fu-pager {
    padding: 10px 12px;
  }
  .pf .fu-pages button:not(:first-child, :last-child) {
    display: none;
  }
  .pf .fu-page-index {
    display: block;
    min-width: 52px;
    text-align: center;
    color: var(--navy);
  }
}

@media (max-height: 795px) and (min-width: 541px) {
  .pf .fu-dialog .fu-body {
    gap: 8px;
    padding-block: 10px;
  }
  .pf .fu-list summary {
    padding-block: 6px;
  }
  .pf .fu-dialog .pf-act-head {
    padding-block: 10px;
  }
  .pf .fu-pager {
    padding-block: 9px;
  }
}

.pf .pf-run b {
  font-variant-numeric: tabular-nums;
}
.pf .pf-log,
.pf .pf-pick {
  max-height: 250px;
  overflow: auto;
}
.pf .pf-log > :is(div:not(.pf-empty),button.pf-log-verify) {
  display: grid;
  grid-template-columns: 61px auto 1fr;
  gap: 8px;
  align-items: baseline;
  font-size: 12px;
  padding: 8px 6px;
  border-radius: 9px;
  border-bottom: 1px dashed #e4edf8;
  transition: background-color 0.2s;
  animation: pf-slide-in 0.45s var(--ease) backwards;
  animation-delay: calc(var(--d, 0) * 35ms);
}
.pf .pf-log > :is(div:not(.pf-empty),button.pf-log-verify):hover {
  background: #f1f7ff;
}
.pf .pf-log > button.pf-log-verify {
  width:100%; border:0; background:#fff8e9; text-align:left; cursor:pointer;
  color:inherit; grid-template-columns:61px auto minmax(0,1fr) auto; align-items:center;
}
.pf .pf-log-verify strong {display:inline-flex;align-items:center;white-space:nowrap;color:var(--blue);font-weight:600}
.pf .pf-log-verify:disabled {cursor:wait;opacity:.65}
.pf .pf-log b {
  color: var(--blue);
  font-weight: 620;
}
.pf .pf-empty,
.pf .pf-hello {
  display: flex;
  gap: 9px;
  color: var(--muted);
  flex-direction: column;
  align-items: center;
  justify-content: center;
  font-size: 13px;
  min-height: 93px;
}
.pf .pf-empty svg {
  width: 46px;
  height: 46px;
  padding: 11px;
  border-radius: 50%;
  color: #6eb2f6;
  background: radial-gradient(circle, #e8f3ff 0 62%, transparent 63%);
  animation: pf-bob 3.2s ease-in-out infinite;
}
.pf .pf-chart {
  height: 120px;
  display: flex;
  align-items: end;
  gap: 4px;
  padding-top: 4px;
  background: repeating-linear-gradient(to top, #edf3fb 0 1px, transparent 1px 30px);
  border-bottom: 1px solid #dde8f5;
}
.pf .pf-chart i {
  flex: 1;
  background: linear-gradient(to top, #2a78ee, #4cc0ff);
  border-radius: 5px 5px 2px 2px;
  transform-origin: bottom;
  opacity: 0.9;
  animation: pf-grow 0.8s var(--ease) backwards;
  transition:
    height 0.6s var(--ease),
    opacity 0.2s,
    filter 0.2s,
    scale 0.3s var(--spring);
}
.pf .pf-chart:hover i {
  opacity: 0.5;
}
.pf .pf-chart i:hover {
  opacity: 1;
  filter: brightness(1.1) saturate(1.15);
  scale: 1.15 1;
}

/* ---------- form controls ---------- */
.pf .pf-field {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 6px;
  font-size: 13px;
  margin: 0;
}
.pf .pf-field > span {
  transition: color 0.2s;
}
.pf .pf-field:focus-within > span {
  color: var(--blue);
}
.pf :is(input:not([type='checkbox']), textarea, select) {
  border-radius: 11px;
  border: 1px solid #d8e4f2;
  background-color: #f8fbff;
  padding: 9px 12px;
  font-size: 13px;
  min-height: 38px;
  width: 100%;
  box-shadow: inset 0 1px 2px #0f3a7008;
  transition:
    border-color 0.2s,
    background-color 0.2s,
    box-shadow 0.3s var(--ease);
}
.pf :is(input:not([type='checkbox']), textarea, select):hover:not(:disabled) {
  border-color: #b8d3f3;
  background-color: #fbfdff;
}
.pf :is(input:not([type='checkbox']), textarea, select):focus {
  outline: none;
  border-color: #4b9bff;
  background-color: white;
  box-shadow:
    0 0 0 4px #2b7cf01f,
    inset 0 1px 2px #0f3a7008;
}
.pf :is(input, textarea, select):disabled {
  opacity: 0.6;
  cursor: not-allowed;
}
.pf select {
  appearance: none;
  -webkit-appearance: none;
  padding-right: 34px;
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%235b7fa6' stroke-width='2.2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E");
  background-repeat: no-repeat;
  background-position: right 11px center;
  background-size: 15px;
}
.pf select:focus {
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%231a6ff0' stroke-width='2.4' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E");
}
.pf .pf-pack-panel { display:grid; gap:7px; min-width:0; container-type:inline-size; }
.pf .pf-pack-row { display:flex; align-items:center; gap:8px; flex-wrap:wrap; }

.pf .pf-gallery-head, .pf .pf-batch-bar .pf-between { flex-wrap:wrap; }
.pf .pf-gallery-head .pf-batch-start { min-height:30px; padding:5px 11px; font-size:12px; border-radius:9px; }
.pf .pf-batch-bar {
  position:sticky; top:0; z-index:4; container-type:inline-size;
  padding:9px 10px 10px; display:grid; gap:9px;
  background:#f5faff; border:1px solid #cee3ff; border-radius:14px;
  box-shadow:0 5px 14px -10px #175fbe55;
}
.pf .pf-batch-bar button.pf-btn {
  white-space:nowrap; min-height:31px; font-size:12px; border-radius:9px; padding:5px 10px;
}
.pf .pf-batch-bar .pf-row { gap:8px; font-size:12px; }
.pf .pf-batch-total { font-size:13px; color:var(--muted); font-variant-numeric:tabular-nums; white-space:nowrap; }
.pf .pf-batch-total b { color:var(--blue); font-size:15px; }
.pf .pf-batch-actions { display:grid; gap:7px; grid-template-columns:1.4fr 1.28fr 1fr 1fr 1.1fr; }
.pf .pf-batch-actions button.pf-btn {
  width:100%; padding-inline:4px; background:white; color:#245790; border-color:#d3e4f9; gap:5px;
}
.pf .pf-batch-actions button.pf-batch-rebuild { background:#e6f1ff; color:var(--blue); border-color:#cde3ff; }
.pf .pf-batch-actions button.pf-batch-delete { background:#fff6f6; color:#bf404d; border-color:#ffd9dc; }
.pf .pf-batch-actions button.pf-btn:hover:not(:disabled) { background:#e3efff; border-color:#a9ceff; }
.pf .pf-batch-actions button.pf-batch-delete:hover:not(:disabled) { background:#ffe8eb; border-color:#ffb8bf; }
.pf .pf-batch-bar button.pf-batch-danger { color:white; border-color:#d34451; background:#d34451; }
.pf .pf-batch-bar button.pf-batch-danger:hover:not(:disabled) { background:#bd3340; }
.pf .pf-batch-confirm { display:grid; gap:6px; padding-top:8px; border-top:1px solid #dbeafa; }
.pf .pf-batch-fields { display:flex; flex-wrap:wrap; gap:8px; align-items:center; }
.pf .pf-batch-fields b { font-size:13px; margin-right:auto; }
.pf .pf-batch-fields .pf-sel { flex:1 1 156px; }
.pf .pf-batch-fields .pf-sel-btn { min-height:31px; font-size:12px; padding-block:5px; }
.pf .pf-artGrid[data-selecting] button { position:relative; scroll-margin-top:126px; }
.pf .pf-artGrid[data-selecting] button[aria-pressed="true"] { border-color:#398cff; box-shadow:inset 0 0 0 1px #398cff; background:#ecf5ff; }
.pf .pf-artGrid[data-selecting] button:hover img { transform:none; }
.pf .pf-batch-check {
  position:absolute; top:6px; right:6px; display:grid; place-items:center;
  border-radius:50%; height:19px; width:19px; color:white; background:#fffffff2;
  border:1.5px solid #a8bfdd; box-shadow:0 1px 4px #17396530; pointer-events:none;
  transition:background .15s var(--ease),border-color .15s var(--ease);
}
.pf button[aria-pressed="true"] .pf-batch-check { background:var(--blue); border-color:var(--blue); }
@container (max-width: 554px) {
  .pf .pf-batch-actions { grid-template-columns:repeat(6,minmax(0,1fr)); }
  .pf .pf-batch-actions button { grid-column:span 2; }
  .pf .pf-batch-actions button:nth-child(-n+2) { grid-column:span 3; }
  .pf .pf-batch-fields b { flex-basis:100%; }
}
@container (max-width: 366px) {
  .pf .pf-batch-actions svg { display:none; }
  .pf .pf-batch-fields .pf-sel { flex-basis:100%; }
  .pf .pf-batch-bar .pf-row { gap:4px; }
  .pf .pf-batch-bar button.pf-btn { padding-inline:5px; }
}
@media (max-height:580px) {
  .pf .pf-batch-bar { position:relative; }
}

.pf .pf-library-tools { container-type:inline-size; }
.pf .pf-library-filters {
  display:grid; grid-template-columns:minmax(0,1.3fr) minmax(0,1.15fr) minmax(0,1fr) 102px;
  align-items:stretch; gap:9px;
}
.pf .pf-library-filters button.pf-sel-btn,
.pf .pf-library-filters button.pf-btn { width:100%; height:100%; min-height:35px; border-radius:9px; padding-block:6px; }
.pf .pf-library-filters button.pf-btn[aria-expanded="true"] { background:#e1efff; border-color:#92c0ff; }
.pf .pf-library-manager { margin-top:10px; border:1px solid var(--rule); border-radius:12px; background:#f8fbff; }
.pf .pf-library-manager .pf-pack-panel { padding:10px 12px; }
.pf .pf-library-manager .pf-pack-panel + .pf-pack-panel { border-top:1px solid var(--rule); }
.pf .pf-library-target { display:flex; gap:10px; align-items:center; flex:1 1 144px; font-size:13px; }
.pf .pf-library-target b { white-space:nowrap; flex:none; }
.pf .pf-library-target span { color:var(--muted); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
@container (max-width: 494px) {
  .pf .pf-library-filters { grid-template-columns:repeat(2,minmax(0,1fr)); }
}
.pf .pf-pack-row button.pf-btn { padding:5px 10px; min-height:32px; font-size:12px; border-radius:9px; white-space:nowrap; }
.pf .pf-pack-row button.pf-pack-clear { background:#fff7ed; color:#af510b; border-color:#ffe0ba; }
.pf .pf-pack-row button.pf-pack-clear:hover:not(:disabled) { background:#ffedd5; border-color:#fbc889; }
.pf .pf-pack-row button.pf-pack-delete { background:transparent; border-color:transparent; color:#ac4551; }
.pf .pf-pack-row button.pf-pack-delete:hover:not(:disabled) { background:#fff1f2; border-color:#ffd6dc; }
.pf .pf-ag-intro.pf-pack-confirm { display:grid; gap:8px; overflow-wrap:anywhere; }

.pf .pf-pack-editor { display:grid; grid-template-rows:1fr; }
.pf .pf-pack-clip { min-height:0; overflow:clip; overflow-clip-margin:3px; }
@media (prefers-reduced-motion:no-preference) {
  .pf .pf-pack-panel > .pf-pack-row > button.pf-pack-delete:hover:not(:disabled) {
    animation:pf-shake .38s ease-in-out;
  }
  .pf .pf-pack-panel > .pf-pack-row > button.pf-pack-delete:active:not(:disabled) { scale:.94; }
  .pf .pf-pack-editor {
    animation:pf-unfold .24s var(--ease) backwards;
    transition:grid-template-rows .24s var(--ease);
  }
  @starting-style { .pf .pf-pack-editor { grid-template-rows:0fr; } }
}
@container (max-width: 570px) {
  .pf .pf-pack-row .pf-library-target { flex-basis:100%; }
  .pf .pf-pack-row button.pf-btn { flex:auto; padding-inline:6px; }
}
.pf .pf-sel {
  position: relative;
  width: 100%;
  min-width: 0;
}
.pf button.pf-sel-btn {
  position: relative;
  width: 100%;
  min-height: 38px;
  padding: 8px 34px 8px 12px;
  border-radius: 11px;
  border: 1px solid #d8e4f2;
  background: linear-gradient(180deg, #fafdff 0%, #f5f9ff 100%);
  color: var(--ink);
  font-size: 13px;
  font-weight: 450;
  line-height: 1.5;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  text-align: left;
  box-shadow: inset 0 1px 2px #0f3a7008;
  transition:
    border-color 0.2s var(--ease),
    background-color 0.2s var(--ease),
    box-shadow 0.28s var(--ease),
    scale 0.16s var(--ease);
}
.pf button.pf-sel-btn::after {
  display: none;
}
.pf button.pf-sel-btn:hover:not(:disabled) {
  border-color: #b5d1f3;
  background: linear-gradient(180deg, #ffffff 0%, #f8fbff 100%);
  box-shadow:
    0 2px 10px -5px #1a5cad28,
    inset 0 1px 2px #0f3a7006;
}
.pf button.pf-sel-btn:active:not(:disabled) {
  scale: 0.992;
}
.pf button.pf-sel-btn:focus-visible,
.pf .pf-sel[data-open='true'] > button.pf-sel-btn {
  outline: none;
  border-color: #4b9bff;
  background: #ffffff;
  box-shadow:
    0 0 0 4px #2b7cf01f,
    0 4px 14px -6px #1a6ff026;
}
.pf button.pf-sel-btn:disabled {
  opacity: 0.58;
  cursor: not-allowed;
  background: #f3f7fc;
}
.pf .pf-sel-val {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.pf .pf-sel-chev {
  position: absolute;
  right: 11px;
  top: 50%;
  margin-top: -7.5px;
  color: #5b7fa6;
  pointer-events: none;
  transition:
    transform 0.3s var(--spring),
    color 0.2s ease;
}
.pf button.pf-sel-btn:hover:not(:disabled) .pf-sel-chev {
  color: #2f7ae5;
}
.pf .pf-sel[data-open='true'] .pf-sel-chev {
  transform: rotate(180deg);
  color: var(--blue);
}
.pf .pf-sel-menu {
  position: fixed;
  inset: auto;
  margin: 0;
  padding: 6px;
  width: auto;
  height: auto;
  overflow: visible;
  z-index: 9999;
  border-radius: 15px;
  border: 1px solid #d2e4fa;
  background: linear-gradient(180deg, rgba(255, 255, 255, 0.97) 0%, rgba(245, 250, 255, 0.96) 100%);
  backdrop-filter: blur(22px) saturate(170%);
  -webkit-backdrop-filter: blur(22px) saturate(170%);
  box-shadow:
    0 0 0 1px rgba(255, 255, 255, 0.92) inset,
    0 22px 46px -12px rgba(13, 52, 108, 0.22),
    0 8px 20px -6px rgba(26, 111, 240, 0.14);
  color: var(--ink);
  font: inherit;
  text-align: left;
  outline: none;
}
.pf .pf-sel-menu[data-side='bottom'] {
  transform-origin: top center;
  animation: pf-sel-in-down 0.22s var(--ease) both;
}
.pf .pf-sel-menu[data-side='top'] {
  transform-origin: bottom center;
  animation: pf-sel-in-up 0.22s var(--ease) both;
}
.pf .pf-sel-menu[data-closing='true'][data-side='bottom'] {
  pointer-events: none;
  animation: pf-sel-out-down 0.15s cubic-bezier(0.4, 0, 1, 1) forwards;
}
.pf .pf-sel-menu[data-closing='true'][data-side='top'] {
  pointer-events: none;
  animation: pf-sel-out-up 0.15s cubic-bezier(0.4, 0, 1, 1) forwards;
}
.pf .pf-sel-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
  max-height: var(--sel-mh, 280px);
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 1px;
  scrollbar-width: thin;
  scrollbar-color: #c4dcf7 transparent;
}
.pf .pf-sel-list::-webkit-scrollbar {
  width: 5px;
}
.pf .pf-sel-list::-webkit-scrollbar-track {
  background: transparent;
}
.pf .pf-sel-list::-webkit-scrollbar-thumb {
  background: #c4dcf7;
  border-radius: 99px;
}
.pf .pf-sel-list::-webkit-scrollbar-thumb:hover {
  background: #98c0ee;
}
.pf .pf-sel-opt {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  min-height: 35px;
  padding: 7px 10px 7px 12px;
  border-radius: 10px;
  font-size: 13px;
  line-height: 1.45;
  color: #183a64;
  cursor: pointer;
  user-select: none;
  transition:
    background-color 0.15s ease,
    color 0.15s ease,
    transform 0.18s var(--ease),
    box-shadow 0.18s ease;
  animation: pf-sel-opt-in 0.2s var(--ease) calc(var(--i, 0) * 14ms) both;
}
.pf .pf-sel-menu[data-closing='true'] .pf-sel-opt {
  animation: none;
}
.pf .pf-sel-opt::before {
  content: '';
  position: absolute;
  left: 3px;
  top: 50%;
  width: 3px;
  height: 14px;
  border-radius: 99px;
  background: linear-gradient(180deg, #56abff, #1a6ff0);
  transform: translateY(-50%) scaleY(0);
  opacity: 0;
  transition:
    transform 0.24s var(--spring),
    opacity 0.18s ease;
}
.pf .pf-sel-opt[data-hi='true']:not([aria-disabled='true']) {
  background: #edf5ff;
  color: #0c3163;
}
.pf .pf-sel-opt[aria-selected='true'] {
  background: linear-gradient(95deg, #e4f1ff 0%, #eff6ff 100%);
  color: #1462dc;
  font-weight: 600;
  box-shadow: inset 0 0 0 1px #cfe3fb;
}
.pf .pf-sel-opt[aria-selected='true']::before {
  transform: translateY(-50%) scaleY(1);
  opacity: 1;
}
.pf .pf-sel-opt[aria-selected='true'][data-hi='true'] {
  background: linear-gradient(95deg, #dcecff 0%, #e9f4ff 100%);
}
.pf .pf-sel-opt:active:not([aria-disabled='true']) {
  transform: scale(0.985);
}
.pf .pf-sel-opt[aria-disabled='true'] {
  opacity: 0.45;
  cursor: not-allowed;
}
.pf .pf-sel-lbl {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  transition: transform 0.18s var(--ease);
}
.pf .pf-sel-opt[data-hi='true']:not([aria-disabled='true']) .pf-sel-lbl {
  transform: translateX(2px);
}
.pf .pf-sel-chk {
  color: var(--blue);
  flex-shrink: 0;
  animation: pf-sel-chk 0.26s var(--spring) both;
}
.pf .pf-sel-empty {
  padding: 12px 10px;
  text-align: center;
  font-size: 12px;
  color: var(--muted);
}
@keyframes pf-sel-in-down {
  from {
    opacity: 0;
    transform: translateY(-8px) scale(0.965);
  }
  to {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
}
@keyframes pf-sel-out-down {
  from {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
  to {
    opacity: 0;
    transform: translateY(-6px) scale(0.97);
  }
}
@keyframes pf-sel-in-up {
  from {
    opacity: 0;
    transform: translateY(8px) scale(0.965);
  }
  to {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
}
@keyframes pf-sel-out-up {
  from {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
  to {
    opacity: 0;
    transform: translateY(6px) scale(0.97);
  }
}
@keyframes pf-sel-opt-in {
  from {
    opacity: 0;
    translate: 0 -3px;
  }
  to {
    opacity: 1;
    translate: 0 0;
  }
}
@keyframes pf-sel-chk {
  from {
    opacity: 0;
    transform: scale(0.5);
  }
  to {
    opacity: 1;
    transform: scale(1);
  }
}
.pf input::placeholder,
.pf textarea::placeholder {
  color: #8497ae;
  transition: opacity 0.2s;
}
.pf :is(input, textarea):focus::placeholder {
  opacity: 0.6;
}
.pf input[type='checkbox'] {
  appearance: none;
  -webkit-appearance: none;
  position: relative;
  display: inline-grid;
  place-items: center;
  width: 18px;
  height: 18px;
  margin: 0;
  flex-shrink: 0;
  border-radius: 6px;
  border: 1.5px solid #b5cbe4;
  background: white;
  cursor: pointer;
  transition:
    background-color 0.2s,
    border-color 0.2s,
    box-shadow 0.25s var(--ease),
    scale 0.2s var(--spring);
}
.pf input[type='checkbox']::after {
  content: '';
  width: 5px;
  height: 9px;
  margin-top: -2px;
  border: solid white;
  border-width: 0 2px 2px 0;
  transform: rotate(45deg) scale(0);
  transition: transform 0.32s var(--spring);
}
.pf input[type='checkbox']:hover:not(:disabled) {
  border-color: #6aa8f5;
  box-shadow: 0 0 0 4px #2b7cf014;
}
.pf input[type='checkbox']:active:not(:disabled) {
  scale: 0.86;
}
.pf input[type='checkbox']:checked {
  background: linear-gradient(135deg, #3d97ff, #1a6ff0);
  border-color: #1a6ff0;
  box-shadow: 0 3px 8px -3px #1a6ff0b0;
}
.pf input[type='checkbox']:checked::after {
  transform: rotate(45deg) scale(1);
}
.pf textarea {
  resize: vertical;
  line-height: 1.75;
}
.pf [hidden] {
  display: none !important;
}
.pf .pf-inline :is(button, svg),
.pf .pf-between button,
.pf .pf-copy button,
.pf .pf-note .pf-row {
  flex-shrink: 0;
}
.pf .pf-inline input {
  flex: 1;
}
.pf .pf-check {
  cursor: pointer;
}

/* ---------- segmented choice ---------- */
.pf .pf-choice {
  --n: 2;
  --i: 0;
  position: relative;
  display: flex;
  padding: 4px;
  border-radius: 13px;
  background: #e8f1fc;
  box-shadow: inset 0 1px 2px #0f3a700f;
}
.pf .pf-choice button {
  z-index: 1;
  flex: 1;
  padding: 7px 3px;
  font-size: 13px;
  border-radius: 10px;
  color: #4d6b8c;
}
.pf .pf-choice button:hover {
  color: var(--blue);
}
.pf .pf-choice button[aria-pressed='true'] {
  color: var(--blue);
  background: white;
  box-shadow: var(--shadow);
  font-weight: 660;
}
@supports selector(:has(a)) {
  .pf .pf-choice:has(> :nth-child(3)) {
    --n: 3;
  }
  .pf .pf-choice:has(> :nth-child(4)) {
    --n: 4;
  }
  .pf .pf-choice:has(> :nth-child(2)[aria-pressed='true']) {
    --i: 1;
  }
  .pf .pf-choice:has(> :nth-child(3)[aria-pressed='true']) {
    --i: 2;
  }
  .pf .pf-choice:has(> :nth-child(4)[aria-pressed='true']) {
    --i: 3;
  }
  .pf .pf-choice::before {
    content: '';
    position: absolute;
    top: 4px;
    bottom: 4px;
    left: 4px;
    width: calc((100% - 8px) / var(--n));
    border-radius: 10px;
    background: white;
    box-shadow:
      0 1px 2px #0f3a7014,
      0 5px 12px -5px #1a6ff045;
    transform: translateX(calc(var(--i) * 100%));
    transition: transform 0.48s var(--spring-soft);
    pointer-events: none;
  }
  .pf .pf-choice button[aria-pressed='true'] {
    background: transparent;
    box-shadow: none;
  }
}

/* ---------- toggle switch ---------- */
.pf .pf-toggle {
  width: 100%;
  justify-content: space-between;
  gap: 15px;
  text-align: left;
  font-size: 13px;
  padding: 3px 0;
}
.pf .pf-toggle small {
  margin-top: 4px;
}
.pf .pf-toggle i {
  position: relative;
  display: block;
  background-color: #d2deec;
  width: 40px;
  height: 23px;
  border-radius: 22px;
  flex-shrink: 0;
  padding: 3px;
  box-shadow: inset 0 1px 3px #0f3a7024;
  transition:
    background-color 0.3s,
    box-shadow 0.35s var(--ease);
}
.pf .pf-toggle i::after {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: inherit;
  background: linear-gradient(135deg, #4aa5ff, #1660e0);
  opacity: 0;
  transition: opacity 0.3s;
}
.pf .pf-toggle i:before {
  content: '';
  position: relative;
  z-index: 1;
  display: block;
  width: 17px;
  height: 17px;
  border-radius: 17px;
  background: white;
  box-shadow:
    0 1px 3px #0f2f5745,
    0 0 0 0.5px #0f2f5714;
  transition:
    transform 0.45s var(--spring),
    width 0.25s var(--ease);
}
.pf .pf-toggle:hover:not(:disabled) i {
  background-color: #c1d2e6;
}
.pf .pf-toggle:active:not(:disabled) i:before {
  width: 22px;
}
.pf .pf-toggle[aria-checked='true'] i {
  background-color: #1a6ff0;
  box-shadow:
    inset 0 1px 2px #0b3a8040,
    0 0 0 4px #2b7cf01c;
}
.pf .pf-toggle[aria-checked='true'] i::after {
  opacity: 1;
}
.pf .pf-toggle[aria-checked='true'] i:before {
  transform: translateX(17px);
}
.pf .pf-toggle[aria-checked='true']:active:not(:disabled) i:before {
  transform: translateX(12px);
}
.pf .pf-toggle[aria-checked='true']:hover:not(:disabled) i {
  box-shadow:
    inset 0 1px 2px #0b3a8040,
    0 0 0 5px #2b7cf026;
}

/* ---------- save bar & toast ---------- */
.pf .pf-save {
  position: sticky;
  bottom: 6px;
  background: linear-gradient(120deg, #0f3566f2, #1a56a8f2);
  color: white;
  border-radius: 16px;
  padding: 9px 10px 9px 16px;
  box-shadow:
    inset 0 0 0 1px #ffffff1c,
    0 16px 36px -12px #0a2f5f8c;
  font-size: 13px;
  z-index: 4;
  animation: pf-bar-in 0.55s var(--spring) backwards;
}
.pf .pf-save > span {
  margin-right: auto;
  display: flex;
  align-items: center;
  gap: 9px;
}
.pf .pf-save > span::before {
  content: '';
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #ffc95c;
  flex-shrink: 0;
  animation: pf-beacon 1.8s ease-out infinite;
}
.pf .pf-save button.clear {
  color: #d6e6ff;
}
.pf .pf-save button.clear:hover:not(:disabled) {
  color: white;
  background: #ffffff1f;
}
.pf .pf-save button.primary {
  color: var(--blue);
  background: white;
  box-shadow: 0 4px 12px -4px #0008;
}
.pf .pf-save button.primary:hover:not(:disabled) {
  background: #eef6ff;
  box-shadow: 0 8px 18px -6px #000a;
}
.pf .pf-save button.primary::before {
  background: linear-gradient(100deg, transparent, #1a6ff024, transparent);
}
.pf .pf-toast {
  position: sticky;
  bottom: 62px;
  text-align: center;
  align-self: center;
  padding: 10px 18px 12px;
  color: white;
  max-width: 95%;
  background: #10325ef2;
  border-radius: 14px;
  font-size: 13px;
  z-index: 6;
  overflow: hidden;
  cursor: pointer;
  box-shadow:
    inset 0 0 0 1px #ffffff1c,
    0 14px 30px -10px #0a2f5f85;
  animation:
    pf-toast-in 0.5s var(--spring) backwards,
    pf-toast-out 0.3s ease-in 4.7s forwards;
}
.pf .pf-toast::after {
  content: '';
  position: absolute;
  left: 0;
  bottom: 0;
  width: 100%;
  height: 2.5px;
  background: linear-gradient(90deg, #5fcfff, #3a93ff);
  transform-origin: left;
  animation: pf-countdown 5s linear forwards;
}

/* ---------- panels ---------- */
.pf .pf-edit,
.pf .pf-app,
.pf .pf-copy,
.pf .pf-callout {
  border-radius: 14px;
  background: var(--ice);
  padding: 13px;
  font-size: 13px;
}
.pf .pf-edit {
  border: 1px solid #deebfa;
  animation: pf-unfold 0.4s var(--ease) backwards;
}
.pf .pf-copy {
  background: #f2f8fe;
  padding: 7px 7px 7px 13px;
  border: 1px dashed #cde0f6;
  transition:
    border-color 0.2s,
    background-color 0.2s;
}
.pf .pf-copy:hover {
  border-color: #9fc8f8;
  background: #edf5ff;
}
.pf .pf-copy code {
  font-family: 'Cascadia Code', Consolas, monospace;
  font-size: 12.5px;
  color: #1b5fb8;
}
.pf .pf-edit,
.pf .pf-app {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 12px;
}
.pf .pf-callout,
.pf .pf-warn {
  color: #9d5f1d;
  background: #fff6e6;
}
.pf .pf-callout {
  border: 1px solid #fde3b6;
  box-shadow: inset 3px 0 0 #f5b553;
  animation: pf-unfold 0.4s var(--ease) backwards;
}
.pf small.pf-warn {
  padding: 6px 10px;
  border-radius: 9px;
}
.pf .pf-app {
  background: linear-gradient(160deg, #ffffff, #f0f7ff);
  border: 1px solid #e0ebf8;
  transition:
    translate 0.35s var(--ease),
    box-shadow 0.35s var(--ease),
    border-color 0.3s;
}
.pf .pf-app:hover {
  translate: 0 -2px;
  box-shadow: var(--shadow-hi);
  border-color: #cde1f8;
}
.pf .pf-app.bili {
  border-top: 3px solid #ff8db6;
}
.pf .pf-app.douyin {
  border-top: 3px solid #2c4f86;
}
.pf .pf-app button.pf-btn:not(.link) {
  background: white;
}
.pf .pf-app button.pf-btn:not(.link):hover:not(:disabled) {
  background: #f1f8ff;
}
.pf .bili header svg {
  color: #f05b92;
  background: linear-gradient(140deg, #fff2f7, #ffe1ec);
}
.pf .douyin header svg {
  color: #173865;
  background: linear-gradient(140deg, #f0f4fa, #dfe7f3);
}
.pf .pf-app:hover header svg {
  rotate: -8deg;
  scale: 1.06;
}
.pf .pf-mode {
  padding: 4px 6px;
  margin: 0 -6px;
  border-radius: 10px;
  transition: background-color 0.2s;
}
.pf .pf-mode:hover {
  background: #f2f8ff;
}
.pf .pf-mode select,
.pf .pf-mode .pf-sel {
  width: 58%;
}
.pf .pf-pick {
  border: 1px solid #e4edf9;
  border-radius: 12px;
  padding: 4px;
  background: #fbfdff;
}
.pf .pf-pick label {
  display: flex;
  align-items: center;
  gap: 9px;
  font-size: 13px;
  padding: 7px 9px;
  border-radius: 9px;
  cursor: pointer;
  transition:
    background-color 0.2s,
    translate 0.25s var(--ease);
  animation: pf-slide-in 0.4s var(--ease) backwards;
  animation-delay: calc(var(--d, 0) * 25ms);
}
.pf .pf-pick label:hover {
  background: var(--ice);
  translate: 2px 0;
}
.pf .pf-pick label:has(input:checked) {
  background: #e6f1ff;
  color: var(--navy);
}
.pf .pf-pick small {
  margin-left: auto;
}
.pf .pf-note,
.pf .pf-watch,
.pf .pf-sub {
  border-top: 1px solid #e8f0f8;
  padding-top: 12px;
}
.pf .pf-note,
.pf .pf-watch {
  animation: pf-slide-in 0.45s var(--ease) backwards;
}
.pf .pf-note > .pf-row {
  opacity: 0.6;
  transition: opacity 0.2s;
}
.pf .pf-note:hover > .pf-row,
.pf .pf-note:focus-within > .pf-row {
  opacity: 1;
}
.pf .pf-note p,
.pf .pf-watch p {
  margin-top: 4px;
}
.pf progress {
  appearance: none;
  -webkit-appearance: none;
  border: none;
  height: 7px;
  border-radius: 99px;
  overflow: hidden;
  background: #e1ecf9;
  accent-color: var(--blue);
}
.pf progress::-webkit-progress-bar {
  background: #e1ecf9;
  border-radius: 99px;
}
.pf progress::-webkit-progress-value {
  background: linear-gradient(90deg, #4cc0ff, #1a6ff0);
  border-radius: 99px;
  transition: width 0.5s var(--ease);
}
.pf .pf-note progress {
  display: block;
  width: 88px;
  height: 7px;
}

/* ---------- sticker library ---------- */
.pf .pf-artGrid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(92px, 1fr));
  gap: 10px;
}
.pf .pf-artGrid button {
  flex-direction: column;
  justify-content: flex-start;
  gap: 5px;
  padding: 8px;
  font-size: 12px;
  border-radius: 14px;
  background: white;
  border: 1px solid #deeaf8;
  overflow: hidden;
  transition:
    translate 0.3s var(--ease),
    box-shadow 0.3s var(--ease),
    border-color 0.2s,
    background-color 0.2s,
    scale 0.18s var(--ease);
  animation: pf-pop-in 0.45s var(--ease) backwards;
  animation-delay: calc(var(--d, 0) * 26ms);
}
.pf .pf-artGrid button:hover {
  translate: 0 -3px;
  border-color: #9ccaff;
  background: #fbfdff;
  box-shadow: var(--shadow-hi);
}
.pf .pf-artGrid button[aria-pressed='true'] {
  border-color: #3d8ffb;
  background: #eaf4ff;
  box-shadow:
    0 0 0 3px #2b7cf029,
    var(--shadow);
}
.pf .pf-artGrid img {
  width: 100%;
  object-fit: contain;
  aspect-ratio: 1;
  border-radius: 9px;
  min-height: 0;
  background: #f5f9ff;
  transition: transform 0.4s var(--spring);
  animation: pf-fade-in 0.35s ease-out;
}
.pf .pf-artGrid button:hover img {
  transform: rotate(-4deg) scale(1.07);
}
.pf .pf-artGrid button span {
  white-space: nowrap;
  max-width: 100%;
  text-overflow: ellipsis;
  overflow: hidden;
  display: block;
}
.pf .pf-artGrid button small {
  font-size: 11px;
}
.pf .pf-artGrid button > svg {
  height: auto;
  width: 100%;
  aspect-ratio: 1;
  padding: 35%;
  color: #7ea6cd;
  animation: pf-breathe 1.6s ease-in-out infinite;
}
.pf .pf-artEdit {
  display: grid;
  grid-template-columns: minmax(100px, 32%) 1fr;
  gap: 15px;
  align-items: center;
}
.pf .pf-artEdit img {
  width: 100%;
  max-height: 128px;
  object-fit: contain;
}
.pf .pf-artNav {
  flex-shrink: 0;
}
.pf .pf-artNav button {
  min-height: 32px;
  padding: 6px 2px;
}
.pf .pf-vectorOptions,
.pf .pf-artFilters {
  display: grid;
  gap: 10px;
  grid-template-columns: 1.65fr 1fr 1fr;
}
.pf .pf-vectorOptions.two {
  grid-template-columns: 1.65fr 1fr;
}
.pf .pf-artFilters {
  grid-template-columns: 1.15fr 1fr 1fr;
}
.pf .pf-catalogStatus {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  border-radius: 15px;
  background: linear-gradient(120deg, #edf6ff, #f6faff);
  border: 1px solid #e0ecfa;
  padding: 10px 0;
}
.pf .pf-catalogStatus button {
  gap: 8px;
  color: #527299;
  font-size: 12px;
  padding: 4px 2px;
  border-radius: 0;
  border-right: 1px solid #d6e7fb;
}
.pf .pf-catalogStatus button:last-child {
  border: none;
}
.pf .pf-catalogStatus button:hover {
  color: var(--blue);
}
.pf .pf-catalogStatus strong {
  font-size: 21px;
  color: #146bd2;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  transition: scale 0.35s var(--spring);
}
.pf .pf-catalogStatus button:hover strong {
  scale: 1.14;
}
.pf .pf-catalogStatus button:nth-child(2) strong {
  color: #bc6e0f;
}
.pf .pf-catalogStatus button:last-child strong {
  color: #12998e;
}
.pf .pf-catalogStatus button[data-zero='true'] strong {
  color: #7c97b5;
}
.pf .pf-catalogStatus .pf-act-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  flex: none;
  margin-left: -2px;
  animation: pf-act-dot 2.2s ease-in-out infinite;
}
.pf .pf-catalogStatus button:nth-child(2) .pf-act-dot {
  background: #d98218;
}
.pf .pf-catalogStatus button:last-child .pf-act-dot {
  background: #12998e;
}
@keyframes pf-act-dot {
  0%, 100% {
    opacity: 0.35;
    transform: scale(0.9);
  }
  50% {
    opacity: 0.95;
    transform: scale(1.2);
  }
}
.pf .pf-act-shade {
  position: fixed;
  inset: 0;
  z-index: 40;
  display: grid;
  place-items: center;
  padding: 20px;
  background: rgba(15, 47, 87, 0.22);
  backdrop-filter: blur(7px) saturate(135%);
  -webkit-backdrop-filter: blur(7px) saturate(135%);
  animation: pf-act-fade-in 0.22s var(--ease) both;
}
.pf .pf-act-shade.closing {
  animation: pf-act-fade-out 0.17s ease forwards;
}
.pf .pf-act-dialog {
  width: min(416px, 100%);
  border-radius: 20px;
  overflow: hidden;
  border: 1px solid #d4e5fb;
  background: linear-gradient(180deg, #ffffff 0%, #f6fbff 100%);
  box-shadow:
    0 0 0 1px rgba(255, 255, 255, 0.92) inset,
    0 24px 56px -14px rgba(12, 47, 96, 0.28),
    0 8px 20px -8px rgba(26, 111, 240, 0.16);
  color: var(--ink);
  animation: pf-act-pop-in 0.3s var(--spring-soft) both;
}
.pf .pf-act-shade.closing .pf-act-dialog {
  animation: pf-act-pop-out 0.17s cubic-bezier(0.4, 0, 1, 1) forwards;
}
.pf .pf-act-head {
  position: relative;
  overflow: hidden;
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 16px 16px 14px 18px;
  background: linear-gradient(125deg, #e9f4ff 0%, #f4faff 56%, #ecf6ff 100%);
  border-bottom: 1px solid #deecfb;
}
.pf .pf-act-head::after {
  content: '';
  position: absolute;
  width: 124px;
  height: 124px;
  right: -24px;
  top: -54px;
  border-radius: 50%;
  background: radial-gradient(circle, rgba(95, 207, 255, 0.28) 0%, transparent 72%);
  pointer-events: none;
}
.pf .pf-act-icon {
  width: 38px;
  height: 38px;
  flex: none;
  border-radius: 12px;
  display: grid;
  place-items: center;
  color: #fff;
  background: linear-gradient(135deg, #2179f4 0%, #52b0ff 100%);
  box-shadow: 0 6px 14px -5px rgba(26, 111, 240, 0.48);
}
.pf .pf-act-icon.vec {
  background: linear-gradient(135deg, #0f9d92 0%, #37c7bc 100%);
  box-shadow: 0 6px 14px -5px rgba(18, 153, 142, 0.46);
}
.pf .pf-act-title {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.pf .pf-act-title b {
  font-size: 15px;
  font-weight: 700;
  color: var(--navy);
  line-height: 1.3;
}
.pf .pf-act-title small {
  font-size: 12px;
  color: var(--muted);
  line-height: 1.35;
}
.pf .pf-act-close {
  width: 30px;
  height: 30px;
  flex: none;
  border-radius: 10px;
  color: #5c7795;
  position: relative;
  z-index: 1;
}
.pf .pf-act-close:hover {
  background: rgba(255, 255, 255, 0.85);
  color: var(--blue);
  scale: 1.06;
}
.pf .pf-act-body {
  padding: 15px 18px 14px;
  display: flex;
  flex-direction: column;
  gap: 11px;
  font-size: 13px;
  line-height: 1.55;
}
.pf .pf-act-meta {
  display: flex;
  flex-direction: column;
  gap: 7px;
  padding: 11px 13px;
  border-radius: 13px;
  background: #f2f8ff;
  border: 1px solid #deecfb;
}
.pf .pf-act-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  font-size: 12.5px;
}
.pf .pf-act-row span {
  color: var(--muted);
  flex: none;
}
.pf .pf-act-row strong {
  color: var(--navy);
  font-weight: 600;
  text-align: right;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.pf .pf-act-pill {
  display: inline-flex;
  align-items: center;
  padding: 1px 8px;
  border-radius: 99px;
  font-size: 12px;
  font-weight: 600;
  background: #e3f0ff;
  color: #146bd2;
}
.pf .pf-act-pill.amber {
  background: #fff3df;
  color: #a85f09;
}
.pf .pf-act-pill.teal {
  background: #dff7f4;
  color: #0b7d74;
}
.pf .pf-act-note button.pf-act-agent {
  display: inline;
  color: var(--blue);
  font: inherit;
  font-weight: 700;
  white-space: nowrap;
}
.pf .pf-act-agent:is(:hover, :focus-visible) {
  text-decoration: underline;
  text-underline-offset: 3px;
}
.pf .pf-act-note {
  margin: 0;
  font-size: 12.5px;
  color: #4f6b8b;
}
.pf .pf-act-warn {
  padding: 9px 11px;
  border-radius: 11px;
  background: #fff6e6;
  border: 1px solid #f7dfba;
  color: #935308;
  font-size: 12.5px;
  line-height: 1.5;
}
.pf .pf-act-foot {
  padding: 11px 18px 15px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  border-top: 1px solid #e7f0fb;
  background: rgba(255, 255, 255, 0.72);
}
.pf .pf-act-link {
  font-size: 12.5px;
  color: #57789d;
  padding: 5px 8px;
  border-radius: 9px;
}
.pf .pf-act-link:hover {
  color: var(--blue);
  background: var(--ice);
}
.pf .pf-act-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-left: auto;
}
@keyframes pf-act-fade-in {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}
@keyframes pf-act-fade-out {
  from {
    opacity: 1;
  }
  to {
    opacity: 0;
  }
}
@keyframes pf-act-pop-in {
  from {
    opacity: 0;
    transform: translateY(10px) scale(0.94);
  }
  to {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
}
@keyframes pf-act-pop-out {
  from {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
  to {
    opacity: 0;
    transform: translateY(6px) scale(0.96);
  }
}
.pf .pf-ag-wrap {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.pf .pf-ag-intro {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 11px 14px;
  border-radius: 14px;
  background: linear-gradient(120deg, #ebf5ff 0%, #f5faff 100%);
  border: 1px solid #d7e7fb;
  color: #365980;
  font-size: 12.5px;
  line-height: 1.55;
}
.pf .pf-ag-intro svg {
  color: var(--blue);
  flex: none;
  margin-top: 2px;
}
.pf .pf-ag-step {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 11px;
  padding: 14px 16px;
  border-radius: 16px;
  background: #ffffff;
  border: 1px solid #dfecfa;
  box-shadow: 0 2px 10px -6px rgba(18, 68, 125, 0.12);
  transition:
    border-color 0.24s var(--ease),
    box-shadow 0.24s var(--ease),
    opacity 0.24s var(--ease),
    transform 0.24s var(--ease);
}
.pf .pf-ag-step.active {
  border-color: #8bc0fa;
  box-shadow:
    0 10px 26px -14px rgba(26, 111, 240, 0.28),
    0 0 0 3px rgba(26, 111, 240, 0.07);
}
.pf .pf-ag-step.dim {
  opacity: 0.58;
  background: #f9fcff;
  border-style: dashed;
  box-shadow: none;
}
.pf .pf-ag-hd {
  display: flex;
  align-items: center;
  gap: 11px;
}
.pf .pf-ag-num {
  width: 26px;
  height: 26px;
  border-radius: 50%;
  flex: none;
  display: grid;
  place-items: center;
  font-size: 13px;
  font-weight: 700;
  background: #e7f1fd;
  color: #3b6aa1;
  transition:
    background 0.25s var(--ease),
    color 0.25s var(--ease),
    transform 0.3s var(--spring);
}
.pf .pf-ag-step.active .pf-ag-num {
  background: linear-gradient(135deg, #1d75f2 0%, #52b0ff 100%);
  color: #fff;
  box-shadow: 0 4px 10px -3px rgba(26, 111, 240, 0.52);
  transform: scale(1.06);
}
.pf .pf-ag-num.done {
  background: linear-gradient(135deg, #0f9d92 0%, #34c7bb 100%) !important;
  color: #fff !important;
  box-shadow: 0 4px 10px -3px rgba(18, 153, 142, 0.45) !important;
}
.pf .pf-ag-hd-txt {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.pf .pf-ag-hd-txt b {
  font-size: 14px;
  font-weight: 700;
  color: var(--navy);
  line-height: 1.3;
}
.pf .pf-ag-hd-txt small {
  font-size: 12px;
  color: var(--muted);
  line-height: 1.35;
}
.pf .pf-ag-batch {
  min-width: 170px;
  max-width: 230px;
}
.pf .pf-ag-hint {
  margin: 0;
  padding: 8px 11px;
  border-radius: 11px;
  background: #f3f8ff;
  border: 1px solid #e1eefc;
  color: #49678a;
  font-size: 12px;
  line-height: 1.55;
}
.pf .pf-ag-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
}
.pf .pf-ag-copied {
  background: linear-gradient(135deg, #0f9d92 0%, #2fc0b4 100%) !important;
  border-color: transparent !important;
  color: #fff !important;
}
.pf .pf-ag-link {
  font-size: 12px;
  color: #54769b;
  padding: 5px 9px;
  border-radius: 9px;
}
.pf .pf-ag-link:hover {
  color: var(--blue);
  background: var(--ice);
}
.pf .pf-ag-paths {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px 12px;
  border-radius: 12px;
  background: #f6faff;
  border: 1px solid #e1eefc;
  animation: pf-act-fade-in 0.2s var(--ease);
}
.pf .pf-ag-path-row {
  display: flex;
  align-items: center;
  gap: 8px;
}
.pf .pf-ag-path-row > span {
  font-size: 12px;
  color: var(--muted);
  width: 58px;
  flex: none;
}
.pf .pf-ag-path-row > input {
  flex: 1;
  min-width: 0;
  font-size: 11.5px;
}
.pf .pf-ag-stats {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 7px;
  padding: 10px 12px;
  border-radius: 12px;
  background: #f4f9ff;
  border: 1px solid #deecfb;
}
.pf .pf-ag-empty {
  font-size: 12.5px;
  color: #6c88a8;
  padding: 2px 0;
}
.pf .pf-rb-wrap {
  position: fixed;
  left: 50%;
  bottom: 16px;
  transform: translateX(-50%);
  z-index: 38;
  width: min(448px, calc(100% - 28px));
  pointer-events: none;
  display: flex;
  justify-content: center;
}
.pf .pf-rb-dock {
  pointer-events: auto;
  width: 100%;
  border-radius: 18px;
  border: 1px solid #cce0fa;
  background: linear-gradient(180deg, rgba(255, 255, 255, 0.94) 0%, rgba(243, 249, 255, 0.94) 100%);
  backdrop-filter: blur(18px) saturate(165%);
  -webkit-backdrop-filter: blur(18px) saturate(165%);
  box-shadow:
    0 0 0 1px rgba(255, 255, 255, 0.92) inset,
    0 20px 44px -14px rgba(13, 50, 102, 0.25),
    0 6px 18px -6px rgba(26, 111, 240, 0.16);
  color: var(--ink);
  overflow: hidden;
  animation: pf-rb-dock-in 0.32s var(--spring-soft) both;
}
.pf .pf-rb-head {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 9px 12px 9px 14px;
  background: linear-gradient(120deg, rgba(232, 244, 255, 0.72) 0%, rgba(245, 250, 255, 0.72) 100%);
  border-bottom: 1px solid #e2eefc;
}
.pf .pf-rb-dock.mini .pf-rb-head {
  border-bottom: 0;
}
.pf .pf-rb-pulse {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  flex: none;
  background: var(--blue);
  box-shadow: 0 0 0 3px rgba(26, 111, 240, 0.18);
  animation: pf-act-dot 1.6s ease-in-out infinite;
}
.pf .pf-rb-pulse.done {
  background: #10a583;
  box-shadow: 0 0 0 3px rgba(16, 165, 131, 0.18);
  animation: none;
}
.pf .pf-rb-head b {
  font-size: 12.5px;
  font-weight: 700;
  color: var(--navy);
}
.pf .pf-rb-count {
  font-size: 11.5px;
  font-weight: 600;
  padding: 1px 8px;
  border-radius: 99px;
  background: #e3f0ff;
  color: #146bd2;
  font-variant-numeric: tabular-nums;
}
.pf .pf-rb-count.done {
  background: #ddf6ef;
  color: #0b7d65;
}
.pf .pf-rb-toggle {
  margin-left: auto;
  font-size: 11.5px;
  color: #55779c;
  padding: 3px 8px;
  border-radius: 8px;
}
.pf .pf-rb-toggle:hover {
  color: var(--blue);
  background: rgba(255, 255, 255, 0.85);
}
.pf .pf-rb-miniTrack {
  height: 3px;
  background: #e2eefc;
  overflow: hidden;
}
.pf .pf-rb-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px 13px 12px;
  max-height: 270px;
  overflow-y: auto;
}
.pf .pf-rb-row {
  display: flex;
  align-items: center;
  gap: 10px;
  animation: pf-rb-row-in 0.25s var(--ease) both;
}
.pf .pf-rb-row.leaving {
  animation: pf-rb-row-out 0.21s ease forwards;
}
.pf .pf-rb-thumb {
  width: 28px;
  height: 28px;
  border-radius: 8px;
  overflow: hidden;
  flex: none;
  background: #ebf4ff;
  border: 1px solid #d7e7fb;
  display: grid;
  place-items: center;
}
.pf .pf-rb-thumb img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.pf .pf-rb-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.pf .pf-rb-meta {
  display: flex;
  align-items: center;
  gap: 7px;
  font-size: 12px;
  line-height: 1.25;
}
.pf .pf-rb-name {
  font-weight: 600;
  color: var(--navy);
  max-width: 118px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  flex: none;
}
.pf .pf-rb-stage {
  flex: 1;
  min-width: 0;
  color: var(--muted);
  font-size: 11.5px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.pf .pf-rb-row.error .pf-rb-stage {
  color: #b9384e;
}
.pf .pf-rb-row.done .pf-rb-stage {
  color: #0b7d65;
}
.pf .pf-rb-pct {
  font-size: 11.5px;
  font-weight: 650;
  color: #146bd2;
  font-variant-numeric: tabular-nums;
  flex: none;
}
.pf .pf-rb-row.vector .pf-rb-pct {
  color: #0f8f85;
}
.pf .pf-rb-row.done .pf-rb-pct {
  color: #0b7d65;
}
.pf .pf-rb-row.error .pf-rb-pct {
  color: #c93b52;
}
.pf .pf-rb-track {
  position: relative;
  height: 5px;
  border-radius: 99px;
  background: #e3effc;
  overflow: hidden;
}
.pf .pf-rb-fill {
  position: relative;
  height: 100%;
  border-radius: 99px;
  background: linear-gradient(90deg, #1a6ff0 0%, #52b4ff 100%);
  transition: width 0.32s var(--ease), background 0.3s ease;
  overflow: hidden;
}
.pf .pf-rb-fill.vector {
  background: linear-gradient(90deg, #0f9d92 0%, #3dd1c4 100%);
}
.pf .pf-rb-fill.done {
  background: linear-gradient(90deg, #10a583 0%, #2fd4aa 100%);
}
.pf .pf-rb-fill.error {
  background: linear-gradient(90deg, #dc4e65 0%, #f07b8c 100%);
}
.pf .pf-rb-fill.busy::after {
  content: '';
  position: absolute;
  inset: 0;
  background: linear-gradient(
    105deg,
    transparent 20%,
    rgba(255, 255, 255, 0.55) 50%,
    transparent 80%
  );
  animation: pf-rb-shimmer 1.25s linear infinite;
}
.pf .pf-rb-x {
  width: 22px;
  height: 22px;
  border-radius: 7px;
  color: #7c96b4;
  flex: none;
}
.pf .pf-rb-x:hover {
  color: var(--ink);
  background: #e8f2fd;
}
@keyframes pf-rb-dock-in {
  from {
    opacity: 0;
    transform: translateY(18px) scale(0.95);
  }
  to {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
}
@keyframes pf-rb-row-in {
  from {
    opacity: 0;
    transform: translateY(6px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}
@keyframes pf-rb-row-out {
  from {
    opacity: 1;
    transform: translateX(0);
  }
  to {
    opacity: 0;
    transform: translateX(12px);
  }
}
@keyframes pf-rb-shimmer {
  from {
    transform: translateX(-100%);
  }
  to {
    transform: translateX(100%);
  }
}
.pf .pf-result {
  display: grid;
  gap: 7px;
  font-size: 13px;
  background: linear-gradient(120deg, #e7f2ff, #f1f8ff);
  border: 1px solid #d5e7fc;
  padding: 12px 16px;
  color: #1c5d9c;
  border-radius: 14px;
}
.pf .pf-result progress {
  width: 100%;
  height: 7px;
}
.pf .pf-result progress::-webkit-progress-value {
  background:
    repeating-linear-gradient(-45deg, #ffffff38 0 8px, transparent 8px 16px) 0 0 / 22.6px 100%,
    linear-gradient(90deg, #4cc0ff, #1a6ff0);
  animation: pf-stripes 0.9s linear infinite;
}
.pf .pf-artEditor .pf-artTags {
 display:flex;align-items:center;flex-wrap:wrap;gap:4px 5px;min-height:32px;
 padding:0;border:0;background:transparent;box-shadow:none;
}
.pf .pf-artEditor .pf-artTags input:not([type=checkbox]):focus {border-color:#559aff;box-shadow:0 0 0 3px #207bff18}
.pf .pf-artEditor .pf-artTags>span {
 display:inline-flex;align-items:center;background:#e6f1ff;border:1px solid #cee4ff;
 border-radius:99px;color:#145ebc;animation:pf-fade-in .16s ease-out;
}
.pf .pf-artEditor .pf-artTags>span button {
 display:inline-flex;align-items:center;justify-content:center;min-height:0;height:22px;
 padding:0 3px 0 9px;border:none;border-radius:99px;background:transparent;
 color:inherit;font:inherit;font-weight:500;cursor:pointer;
}
.pf .pf-artEditor .pf-artTags>span button:last-child {padding:0;width:18px;height:18px;margin-right:3px;color:#5888bf}
.pf .pf-artEditor .pf-artTags>span button:hover {background:#d6e9ff;color:#0864de}
.pf .pf-artEditor .pf-artTags>span button:last-child:hover {color:#bf3946;background:#ffeaeb}
.pf .pf-artEditor .pf-artTags input:not([type=checkbox]) {
 flex:0 1 auto;min-height:0;height:28px;padding:0 9px;
 border:1px solid #d8e4f2;border-radius:9px;outline:0;background:#fff;box-shadow:none;font-size:12px;box-sizing:border-box;field-sizing:content;width:auto;min-width:96px;max-width:min(100%,220px)
}
.pf .pf-artEditor + .pf-between {
  border-top: 1px solid #bad5f7;
  padding-top: 12px;
}
.pf .pf-edit.pf-artEditor {
  scroll-margin: 12px;
  padding: 12px 14px;
  gap: 9px;
  animation: none;
  min-width: 0;
}
.pf .pf-artEditor .pf-artEdit {gap:12px}
.pf .pf-artEditor .pf-artPair {display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:10px}
.pf .pf-artEditor .pf-field {min-width:0;gap:3px;font-size:12px}
.pf .pf-artEditor input:not([type=checkbox]), .pf .pf-artEditor button.pf-sel-btn,
.pf .pf-artEditor textarea {min-height:32px;padding:5px 9px;font-size:13px;line-height:20px}
.pf .pf-artEditor button.pf-sel-btn {padding-right:32px}
.pf .pf-artEditor textarea {height:52px;resize:vertical}
.pf .pf-artEditor .pf-artMeta {overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0;color:#58779c}
.pf .pf-artEditor .pf-btn {min-height:30px;padding:5px 10px}
.pf .pf-artEditor button.pf-btn.pf-art-back {
  width:30px; height:30px; padding:0; border-radius:8px;
  color:#1466da; background:#e0eeff; border:1px solid #accfff;
}
.pf .pf-artEditor button.pf-art-back:hover:not(:disabled) {
  background:#d1e6ff; border-color:#80b6ff;
}
.pf .pf-art-tools,.pf .pf-art-actions { display:flex; align-items:center; flex-wrap:wrap; gap:8px; }
.pf .pf-art-tools { justify-content:space-between; }
.pf .pf-art-actions { margin-inline:auto; justify-content:center; }
.pf .pf-art-actions small { color:#a65b10; font-size:12px; }
.pf .pf-art-actions small.ready { color:#17836f; }
.pf .pf-art-actions .pf-btn { white-space:nowrap; }
.pf .pf-artEditor { container-type:inline-size; }
@container (max-width: 455px) {
  .pf .pf-art-actions { order:-1; flex-basis:100%; }
  .pf .pf-art-actions small { flex-basis:100%; text-align:center; }
}
.pf .pf-artEditor .pf-fullImage:not(.large) {height:200px}
.pf .pf-artEditor .pf-artEdit .pf-fullImage:not(.large) img {height:100%;max-height:100%}
@media(max-width:580px) {
 .pf .pf-artEditor .pf-artPair {grid-template-columns:1fr;gap:6px}
 .pf .pf-artEditor .pf-fullImage:not(.large) {height:150px}
}
.pf .pf-artEdit > div,
.pf .pf-subtitle {
  display: grid;
  gap: 8px;
  align-content: center;
}
.pf .pf-artEdit .pf-fullImage {
  background: white;
  padding: 8px;
  border-radius: 12px;
  border: 1px solid #e3edf9;
  cursor: zoom-in;
}
.pf .pf-artEdit .pf-fullImage:hover {
  box-shadow: var(--shadow-hi);
}
.pf .pf-artEdit .pf-fullImage img {
  max-height: 210px;
  transition: max-height 0.45s var(--ease);
  animation: pf-fade-in 0.35s ease-out;
}
.pf .pf-artEdit .pf-fullImage.large {
  grid-column: 1/-1;
  cursor: zoom-out;
}
.pf .pf-artEdit .pf-fullImage.large img {
  max-height: 520px;
}
.pf .pf-fullImage.large + div {
  grid-column: 1/-1;
}
.pf .pf-artEditor .pf-between {
  flex-wrap: wrap;
}
.pf .pf-artEditor label {
  text-align: left;
}

/* ---------- chat ---------- */
.pf .pf-chat {
  display: grid;
  gap: 12px;
  background:
    radial-gradient(80% 60% at 100% 0%, #e0f0ff 0%, transparent 60%),
    linear-gradient(180deg, #f3f9ff, #ecf5ff);
  border: 1px solid #e0ecfa;
  border-radius: 18px;
  padding: 16px;
  min-height: 220px;
  align-content: center;
  box-shadow: inset 0 1px 3px #0f3a700a;
}
.pf .pf-chat > div:not(.pf-hello) {
  display: flex;
  gap: 8px;
  align-items: start;
  animation: pf-msg-in 0.45s var(--spring) backwards;
}
.pf .pf-chat .fromMe {
  justify-content: flex-end;
  transform-origin: 100% 0;
}
.pf .pf-chat .fromFish {
  transform-origin: 0 0;
}
.pf .pf-chat > .fromFish:last-child {
  animation-delay: 0.16s;
}
.pf .pf-chat .pf-fish {
  width: 42px;
}
.pf .pf-chat .fromFish .pf-fish img {
  box-shadow:
    0 0 0 2px white,
    0 4px 10px -3px #1a6ff066;
}
.pf .pf-chat .pf-hello .pf-fish {
  width: 125px;
  animation: pf-bob 3.6s ease-in-out infinite;
}
.pf .pf-chat .pf-hello .pf-fish img {
  box-shadow:
    0 0 0 4px white,
    0 14px 28px -10px #1a6ff080;
}
.pf .pf-hello b {
  color: #1d5ea8;
  animation: pf-rise-in 0.38s var(--ease) 0.15s backwards;
}
.pf .pf-chat p {
  border-radius: 16px;
  padding: 9px 14px;
  background: white;
  box-shadow:
    0 1px 2px #0f3a700f,
    0 4px 12px -6px #1a5cad2e;
}
.pf .pf-chat .fromFish p {
  border-top-left-radius: 5px;
}
.pf .fromMe p {
  background: linear-gradient(135deg, #3d97ff, #1a6ff0);
  color: white;
  border-top-right-radius: 5px;
  box-shadow: 0 6px 14px -6px #1a6ff08c;
}
.pf .pf-chat img {
  display: block;
  width: 112px;
}
.pf .pf-chat small {
  margin-top: 5px;
}
@supports selector(:has(a)) {
  .pf:has(.pf-actions > .pf-spin) .pf-chat::after {
    content: '';
    justify-self: start;
    margin-left: 50px;
    width: 58px;
    height: 34px;
    border-radius: 5px 16px 16px 16px;
    background-color: white;
    background-image:
      radial-gradient(circle, #5aa8ff 2.6px, transparent 3.2px),
      radial-gradient(circle, #5aa8ff 2.6px, transparent 3.2px),
      radial-gradient(circle, #5aa8ff 2.6px, transparent 3.2px);
    background-size: 8px 8px;
    background-repeat: no-repeat;
    background-position:
      15px 13px,
      25px 13px,
      35px 13px;
    box-shadow:
      0 1px 2px #0f3a700f,
      0 4px 12px -6px #1a5cad2e;
    animation:
      pf-msg-in 0.4s var(--spring) backwards,
      pf-typing 1.2s ease-in-out infinite;
  }
}
.pf .pf-spin {
  animation: pf-spin 1.2s linear infinite;
}
.pf img.pf-sheet,
.pf .pf-chat img.pf-sheet {
  display: block;
  width: 100%;
  max-width: 820px;
  height: auto;
  border-radius: 10px;
  margin-top: 8px;
  animation: pf-fade-in 0.4s ease-out;
}

/* ---------- scrollbars ---------- */
.pf :is(.pf-main, .pf-log, .pf-pick, textarea) {
  scrollbar-width: thin;
  scrollbar-color: #bcd4ef transparent;
}
.pf :is(.pf-main, .pf-log, .pf-pick, textarea)::-webkit-scrollbar {
  width: 8px;
  height: 8px;
}
.pf :is(.pf-main, .pf-log, .pf-pick, textarea)::-webkit-scrollbar-thumb {
  background: #c3d8f0;
  border-radius: 8px;
  border: 2px solid transparent;
  background-clip: padding-box;
}
.pf :is(.pf-main, .pf-log, .pf-pick, textarea)::-webkit-scrollbar-thumb:hover {
  background-color: #8fb8e8;
}

/* ---------- expanded (modal) layout ---------- */
.pf.pf-big {
  height: 100%;
  border: 0;
  padding: 0;
  display: grid;
  grid-template-columns: 175px minmax(0, 1fr);
  grid-template-rows: 70px minmax(0, 1fr);
  gap: 0;
  background:
    radial-gradient(900px 520px at 100% 0%, #e2f0ff 0%, transparent 60%),
    radial-gradient(700px 420px at 15% 100%, #eaf6ff 0%, transparent 60%), #f4f8fe;
  border-radius: 0;
}
.pf-big .pf-top {
  position: relative;
  z-index: 2;
  grid-column: 1/-1;
  padding: 0 26px;
  border-bottom: 1px solid var(--rule);
  background: #fafdff;
}
.pf-big nav {
  display: flex;
  flex-direction: column;
  padding: 20px 14px;
  border-radius: 0;
  background: #fff;
  border-right: 1px solid var(--rule);
  gap: 6px;
  box-shadow: none;
}
.pf-big nav button {
  flex-shrink: 0;
  justify-content: flex-start;
  gap: 13px;
  height: 48px;
  padding: 0 20px;
  font-size: 15px;
}
.pf-big nav button[aria-pressed='true'] {
  background: #e9f4ff;
  box-shadow: none;
}
@supports selector(:has(a)) {
  .pf-big nav button[aria-pressed='true'] {
    background: transparent;
  }
  .pf-big nav::before {
    top: 20px;
    left: 14px;
    right: 14px;
    bottom: auto;
    width: auto;
    height: 48px;
    border-radius: 12px;
    background: linear-gradient(90deg, #e2efff, #eef6ff);
    box-shadow: inset 0 0 0 1px #d6e8fd;
    transform: translateY(calc(var(--i) * 54px));
  }
  .pf-big nav::after {
    content: '';
    position: absolute;
    left: 14px;
    top: 33px;
    width: 3px;
    height: 22px;
    border-radius: 3px;
    background: linear-gradient(var(--sky), var(--blue));
    transform: translateY(calc(var(--i) * 54px));
    transition: transform 0.6s var(--spring-soft) 0.04s;
    pointer-events: none;
  }
}
.pf-big .pf-main {
  overflow-y: auto;
  scrollbar-gutter: stable;
  padding: 24px 16px 80px 29px;
}
.pf-big .pf-page {
  margin: auto;
  max-width: 1020px;
  gap: 18px;
}
.pf-big .pf-card {
  padding: 21px;
}
.pf-big .pf-hero {
  min-height: 230px;
  padding-left: 42px;
}
.pf-big .pf-hero h2 {
  font-size: 32px;
}
.pf-big .pf-swim {
  right: 14%;
  max-width: 156px;
}
.pf-big .pf-metrics {
  gap: 16px;
}
.pf-big .pf-metrics > button {
  padding: 18px;
}
.pf-big .pf-save,
.pf-big .pf-toast {
  position: absolute;
  bottom: 14px;
  left: calc(50% + 80px);
  transform: translateX(-50%);
  min-width: 300px;
}
.pf-big .pf-toast {
  bottom: 85px;
}
@container (min-width:850px) {
  .pf .pf-columns {
    grid-template-columns: 1fr 1fr;
    gap: 18px;
  }
  .pf .pf-columns > div {
    gap: 18px;
  }
  .pf .pf-artGrid {
    grid-template-columns: repeat(6, 1fr);
  }
}
@container (max-width:475px) {
  .pf nav button {
    flex-direction: column;
    font-size: 12px;
    padding: 6px 0;
    gap: 3px;
  }
  .pf .pf-metrics {
    grid-template-columns: 1fr 1fr;
  }
  .pf .pf-metrics > button {
    flex-direction: row;
    justify-content: space-between;
    align-items: center;
  }
  .pf .pf-hero {
    padding: 20px 15px 32px;
    min-height: 175px;
  }
  .pf .pf-hero h2 {
    font-size: 21px;
  }
  .pf .pf-grid,
  .pf .pf-run {
    grid-template-columns: 1fr;
  }
  .pf .pf-card {
    padding: 13px;
  }
  .pf .pf-note {
    flex-wrap: wrap;
  }
  .pf .pf-brand {
    font-size: 16px;
  }
  .pf .pf-between {
    flex-wrap: wrap;
  }
}
@media (max-width: 740px) {
  .pf.pf-big {
    grid-template-columns: 1fr;
    grid-template-rows: 56px auto minmax(0, 1fr);
  }
  .pf-big nav {
    display: grid;
    grid-template-columns: repeat(7, 1fr);
    gap: 1px;
    padding: 4px;
  }
  .pf-big nav button {
    height: auto;
    padding: 8px 2px;
    font-size: 12px;
    gap: 3px;
    justify-content: center;
  }
  .pf-big nav::before {
    top: 4px;
    bottom: 4px;
    left: 4px;
    right: auto;
    height: auto;
    width: calc((100% - 14px) / 7);
    background: #e6f2ff;
    transform: translateX(calc(var(--i) * (100% + 1px)));
  }
  .pf-big nav::after {
    display: none;
  }
  .pf-big .pf-main {
    padding: 12px 8px 76px 12px;
  }
  .pf-big .pf-save,
  .pf-big .pf-toast {
    left: 50%;
  }
  .pf-big .pf-swim {
    right: 6%;
  }
}
@container (max-width:650px) {
  .pf .pf-catalogStatus button {
    flex-direction: column;
    gap: 1px;
  }
  .pf .pf-vectorOptions {
    grid-template-columns: 1fr 1fr;
  }
  .pf .pf-vectorOptions > :first-child {
    grid-column: 1/-1;
  }
  .pf .pf-card > header {
    flex-wrap: wrap;
  }
}
@container (max-width:455px) {
  .pf .pf-artNav {
    display: grid;
    grid-template-columns: 1fr 1fr;
  }
  .pf .pf-artNav::before {
    display: none;
  }
  .pf .pf-artNav button[aria-pressed='true'] {
    background: white;
    box-shadow: var(--shadow);
  }
  .pf .pf-artFilters {
    grid-template-columns: 1fr 1fr;
  }
  .pf .pf-artFilters > :first-child {
    grid-column: 1/-1;
  }
  .pf .pf-catalogStatus {
    grid-template-columns: 1fr 1fr;
    gap: 8px;
  }
  .pf .pf-catalogStatus button:nth-child(2) {
    border: none;
  }
  .pf .pf-artEdit {
    grid-template-columns: 1fr;
  }
  .pf .pf-artEdit .pf-fullImage img {
    max-height: 145px;
  }
}

/* ---------- keyframes ---------- */
@keyframes pf-in {
  from {
    opacity: 0;
    transform: translateY(6px);
  }
  to {
    opacity: 1;
    transform: none;
  }
}
@keyframes pf-rise-in {
  from {
    opacity: 0;
    translate: 0 12px;
  }
  to {
    opacity: 1;
    translate: 0 0;
  }
}
@keyframes pf-slide-in {
  from {
    opacity: 0;
    translate: -8px 0;
  }
  to {
    opacity: 1;
    translate: 0 0;
  }
}
@keyframes pf-pop-in {
  from {
    opacity: 0;
    scale: 0.88;
  }
  to {
    opacity: 1;
    scale: 1;
  }
}
@keyframes pf-pop {
  0% {
    scale: 0.6;
  }
  60% {
    scale: 1.15;
  }
  100% {
    scale: 1;
  }
}
@keyframes pf-unfold {
  from {
    opacity: 0;
    translate: 0 -6px;
    scale: 0.985;
  }
  to {
    opacity: 1;
    translate: 0 0;
    scale: 1;
  }
}
@keyframes pf-modal-in {
  from {
    opacity: 0;
    transform: translateY(22px) scale(0.96);
  }
  to {
    opacity: 1;
    transform: none;
  }
}
@keyframes pf-modal-out {
  to {
    opacity: 0;
    transform: translateY(12px) scale(0.97);
  }
}
@keyframes pf-fade-in {
  from {
    opacity: 0;
  }
}
@keyframes pf-fade-out {
  to {
    opacity: 0;
  }
}
@keyframes pf-ripple {
  from {
    opacity: 0.24;
    transform: scale(0);
  }
  to {
    opacity: 0;
    transform: scale(var(--rs, 14));
  }
}
@keyframes pf-ping {
  0% {
    transform: scale(1);
    opacity: 0.55;
  }
  75%,
  100% {
    transform: scale(2.8);
    opacity: 0;
  }
}
@keyframes pf-beacon {
  0% {
    box-shadow: 0 0 0 0 #ffc95c99;
  }
  100% {
    box-shadow: 0 0 0 9px #ffc95c00;
  }
}
@keyframes pf-bar-in {
  from {
    opacity: 0;
    translate: 0 26px;
    scale: 0.96;
  }
  to {
    opacity: 1;
    translate: 0 0;
    scale: 1;
  }
}
@keyframes pf-toast-in {
  from {
    opacity: 0;
    translate: 0 16px;
    scale: 0.92;
  }
  to {
    opacity: 1;
    translate: 0 0;
    scale: 1;
  }
}
@keyframes pf-toast-out {
  to {
    opacity: 0;
    translate: 0 8px;
    scale: 0.96;
  }
}
@keyframes pf-countdown {
  from {
    transform: scaleX(1);
  }
  to {
    transform: scaleX(0);
  }
}
@keyframes pf-grow {
  from {
    transform: scaleY(0);
  }
  to {
    transform: scaleY(1);
  }
}
@keyframes pf-shake {
  0%,
  100% {
    translate: 0 0;
  }
  20% {
    translate: -4px 0;
  }
  40% {
    translate: 4px 0;
  }
  60% {
    translate: -2px 0;
  }
  80% {
    translate: 2px 0;
  }
}
@keyframes pf-wiggle {
  0%,
  100% {
    rotate: 0deg;
  }
  25% {
    rotate: -12deg;
  }
  50% {
    rotate: 10deg;
  }
  75% {
    rotate: -6deg;
  }
}
@keyframes pf-bob {
  0%,
  100% {
    translate: 0 0;
  }
  50% {
    translate: 0 -5px;
  }
}
@keyframes pf-breathe {
  0%,
  100% {
    opacity: 0.45;
  }
  50% {
    opacity: 1;
  }
}
@keyframes pf-msg-in {
  from {
    opacity: 0;
    scale: 0.85;
    translate: 0 8px;
  }
  to {
    opacity: 1;
    scale: 1;
    translate: 0 0;
  }
}
@keyframes pf-typing {
  0%,
  100% {
    background-position:
      15px 13px,
      25px 13px,
      35px 13px;
  }
  25% {
    background-position:
      15px 8px,
      25px 13px,
      35px 13px;
  }
  50% {
    background-position:
      15px 13px,
      25px 8px,
      35px 13px;
  }
  75% {
    background-position:
      15px 13px,
      25px 13px,
      35px 8px;
  }
}
@keyframes pf-wave {
  from {
    transform: translate(0, 0) scaleX(1.05);
  }
  to {
    transform: translate(-22px, 4px) scaleX(1.05);
  }
}
@keyframes pf-sway {
  from {
    transform: rotate(-4deg);
  }
  to {
    transform: rotate(4deg);
  }
}
@keyframes pf-rays {
  from {
    transform: translateX(-28px);
  }
  to {
    transform: translateX(28px);
  }
}
@keyframes pf-glow {
  from {
    opacity: 0.7;
    transform: scale(0.94);
  }
  to {
    opacity: 1;
    transform: scale(1.08);
  }
}
@keyframes pf-halo {
  0%,
  100% {
    box-shadow:
      0 10px 24px #1365bc36,
      0 0 0 0 #ffffff99;
  }
  50% {
    box-shadow:
      0 14px 30px #1365bc42,
      0 0 0 12px #ffffff00;
  }
}
@keyframes pf-tail {
  from {
    scale: 1 1;
  }
  to {
    scale: 0.92 1.06;
  }
}
@keyframes pf-stripes {
  to {
    background-position:
      22.6px 0,
      0 0;
  }
}
@keyframes pf-rise {
  0% {
    opacity: 0;
    transform: translate(0, 6px) scale(0.5);
  }
  20%,
  72% {
    opacity: 0.95;
  }
  100% {
    opacity: 0;
    transform: translate(-14px, -82px) scale(1.16);
  }
}
@keyframes pf-swim {
  0%,
  100% {
    transform: translate(3%, -50%) rotate(2deg);
  }
  50% {
    transform: translate(-3%, -55%) rotate(-3deg);
  }
}
@keyframes pf-school {
  50% {
    transform: translate(-20px, 5px);
  }
}
@keyframes pf-spin {
  to {
    transform: rotate(360deg);
  }
}

/* ---------- motion preferences ---------- */
.pf-still *,
.pf-still *::before,
.pf-still *::after {
  animation: none !important;
  transition: none !important;
}
.pf-still .pf-toast::after {
  display: none;
}
.pf-modal:has(> .pf-still),
.pf-modal:has(> .pf-still)::backdrop {
  animation: none !important;
}
@media (prefers-reduced-motion: reduce) {
  .pf *,
  .pf *::before,
  .pf *::after,
  .pf-modal,
  .pf-modal::backdrop {
    animation: none !important;
    transition: none !important;
  }
  .pf .pf-toast::after {
    display: none;
  }
}
`;var o=Oa(require("react"));var d=Oa(require("react"));var Ea=a=>/^[1-9]\d{3,14}$/.test(String(a)),Fa=(a,t)=>JSON.stringify(a)===JSON.stringify(t),To=a=>[...new Set(a.split(/[\s,，、#]+/).filter(Boolean))],Bo=(a,t)=>a.includes(t)?a.filter(r=>r!==t):[...a,t],oa=a=>[...new Set(a)].sort();function Za(a,t,r,l,u){(0,d.useLayoutEffect)(()=>{let c={name:t,dirty:r,busy:l,save:u};return a.current=c,()=>{a.current===c&&(a.current=null)}})}function Ho(a){let[t,r]=(0,d.useState)(null),[_cl,_sc]=(0,d.useState)(!1),[l,u]=(0,d.useState)(null),c=(0,d.useRef)(null),w=(0,d.useRef)(null),_tm=(0,d.useRef)(0),s=f=>{let k=c.current;if(!k?.busy){if(k?.dirty){u({fn:f,name:k.name});return}f()}};function _fi(){clearTimeout(_tm.current),_tm.current=0,_sc(!1),r(null),u(null),requestAnimationFrame(()=>w.current?.isConnected&&w.current.focus({preventScroll:!0}))}function I(f){if(u(null),f===!0||!t||document.querySelector(".pf-still")||matchMedia("(prefers-reduced-motion: reduce)").matches)return _fi();_tm.current||(_sc(!0),_tm.current=setTimeout(_fi,195))}(0,d.useEffect)(()=>()=>clearTimeout(_tm.current),[]);let g=()=>s(()=>I()),p=f=>s(()=>{clearTimeout(_tm.current),_tm.current=0,_sc(!1),t||(w.current=document.activeElement),r(f)});(0,d.useLayoutEffect)(()=>{if(!t)return;let f=x=>s(()=>{_fi(),x()});a.current=f;function k(x){if(document.querySelector("dialog.fd-viewer[open]"))return;if(x.key==="Escape"&&x.target?.matches?.(".fq-qq-search input[aria-expanded=true],.fr-keywords input[data-editing=true],.fq-context-meter[data-editing=true] :is(input,button)"))return;let qr=document.querySelector("dialog.fr-bili[open]");if(qr&&x.key==="Escape"&&!x.isComposing){x.preventDefault();x.stopImmediatePropagation();qr.querySelector(".fq-stk-close").click();return}x.key!=="Escape"||x.isComposing||document.querySelector('.pf-sel-menu[data-open="true"]')||(x.preventDefault(),x.stopImmediatePropagation(),l?u(null):g())}function S(x){c.current?.dirty&&(x.preventDefault(),x.returnValue="")}return window.addEventListener("keydown",k,!0),window.addEventListener("beforeunload",S),()=>{a.current===f&&(a.current=null),window.removeEventListener("keydown",k,!0),window.removeEventListener("beforeunload",S)}},[t,l]);let m=l&&d.default.createElement("div",{className:"fq-shade fq-confirm",onClick:()=>u(null)},d.default.createElement("div",{role:"alertdialog","aria-label":"有未保存的修改",className:"fq-popup",onClick:f=>f.stopPropagation()},d.default.createElement("div",{className:"fq-popup-title"},d.default.createElement(ge,{size:18}),d.default.createElement("b",null,"有未保存的修改")),d.default.createElement("span",null,"「",l.name,"」还有改动。离开前要保存吗？"),d.default.createElement("div",{className:"fq-confirm-options"},d.default.createElement("button",{className:"fq-link fq-abandon",onClick:()=>{u(null),l.fn()}},"放弃修改"),d.default.createElement("button",{autoFocus:!0,className:"fq-link",onClick:()=>u(null)},"继续编辑"),d.default.createElement("button",{className:"fq-save",onClick:async()=>{let f=l.fn;u(null),await c.current?.save()&&f()}},"保存并离开"))));return{panel:t,closing:_cl,reveal:p,close:g,dismiss:I,guard:c,warning:m}}function Ja({icon:a,title:t,close:r,desc:l}){return d.default.createElement("div",{className:"fq-popup-title"},d.default.createElement(a,{size:18}),d.default.createElement("b",null,t),l,d.default.createElement("button",{"aria-label":"关闭"+(t==="发言频率"?"频率设置":t),onClick:r},d.default.createElement(se,{size:18})))}function Ya({action:a,dirty:t,busy:r,children:l,save:u,disabled:c,done:w}){return d.default.createElement("footer",null,d.default.createElement("div",{className:"fq-action-note"},l),d.default.createElement("button",{className:"fq-save",disabled:r||c||!t,onClick:async()=>{await u()&&w()}},r?d.default.createElement(xe,{className:"pf-spin",size:16}):d.default.createElement(ye,{size:16}),a))}function $a({entries:a,value:t,change:r}){return d.default.createElement("div",{className:"fq-scopes"},Object.entries(a).map(([l,u])=>d.default.createElement("button",{key:l,"aria-pressed":t===l,onClick:()=>r(l)},u)))}function FishListening({config,change,local,update}){const React=d.default,RateField=cr;const[blank,clear]=React.useState(false);const group=!!update;const wakeEnabled=config.wakeEnabled!==false;const defaults=group?config:{chance:config.listenChance??100,words:config.interestWords??[]};const hint=wakeEnabled?"监听概率为 1%～99% 时，文字命中可补充监听。文字或已监听的图片命中兴趣，且预判适合接话时，优先唤醒，不占被动回复额度。":"预判模型已关闭，兴趣词暂不生效。群聊仅响应 @肥鱼、引用肥鱼和戳一戳。";const apply=(key,value)=>group?update({...local,[key]:value}):change({[key==="chance"?"listenChance":"interestWords"]:value});const[text,setText]=React.useState("");const[stash,keep]=React.useState({});const fold=w=>w.normalize("NFKC").toLowerCase();const words=(group?local.words:defaults.words)??[];const has=w=>words.some(v=>fold(w)===fold(v));const add=w=>{w=w.trim();if(!w)return;if(!has(w))apply("words",[...words,w]);setText("")};const chance=(group?local.chance:null)??defaults.chance;const field=d.default.createElement("div",{onBlur:()=>clear(false)},d.default.createElement(RateField,{title:group?"\u76D1\u542C\u6982\u7387\uFF08\u8C03\u7528\u9884\u5224\u6A21\u578B\u7684\u6982\u7387\uFF09":"\u5168\u5C40\u76D1\u542C\u6982\u7387\uFF08\u8C03\u7528\u9884\u5224\u6A21\u578B\u7684\u6982\u7387\uFF09",max:100,value:blank?"":chance,unit:"%",onChange:n=>{clear(n==="");if(n!=="")apply("chance",n)}}));function panel(key,title,children){const inherit=group&&local[key]==null;return d.default.createElement("div",{className:"fl-block"},d.default.createElement("div",{className:"fl-title"},d.default.createElement("b",null,key==="chance"&&!inherit?"\u672C\u7FA4\u5355\u72EC\u8BBE\u7F6E":title),group&&d.default.createElement("button",{type:"button",role:"switch","aria-checked":inherit,"aria-label":title+"\u8DDF\u968F\u5168\u5C40",onClick:()=>{if(!inherit)keep({...stash,[key]:local[key]});apply(key,inherit?stash[key]??(key==="words"?[]:defaults.chance):null)}},"\u8DDF\u968F\u5168\u5C40",d.default.createElement("i",null))),inherit?d.default.createElement("small",null,key==="chance"?"\u5F53\u524D "+defaults.chance+"%":defaults.words.length?"\u5168\u5C40\u5174\u8DA3\u8BCD \xB7 "+defaults.words.length+" \u4E2A":"\u5168\u5C40\u6682\u672A\u6DFB\u52A0\u5174\u8DA3\u8BCD"):d.default.createElement("div",{className:"fl-expand"},children))}const options=defaults.words.filter(w=>!has(w));return d.default.createElement("div",{className:"fish-listen"},wakeEnabled&&(group?panel("chance","\u672C\u7FA4\u76D1\u542C\u6982\u7387",field):d.default.createElement(d.default.Fragment,null,field,d.default.createElement("small",null,"\u5404\u7FA4\u76D1\u542C\u9891\u7387\u53EF\u5728\u300C\u4F1A\u8BDD\u300D\u4E2D\u5355\u72EC\u8C03\u6574"))),panel("words","兴趣词",d.default.createElement(d.default.Fragment,null,d.default.createElement("div",{className:"fl-chips"},words.map(w=>d.default.createElement("button",{type:"button",key:w,"aria-label":"\u5220\u9664\u5174\u8DA3\u8BCD "+w,onClick:()=>apply("words",words.filter(x=>x!==w))},w," \xD7")),d.default.createElement("input",{"aria-label":"\u6DFB\u52A0\u5174\u8DA3\u8BCD",placeholder:"\u8F93\u5165\u5174\u8DA3\u8BCD\uFF0C\u56DE\u8F66\u6DFB\u52A0",maxLength:60,value:text,onChange:e=>setText(e.target.value),onKeyDown:e=>{if(e.key==="Enter"&&!e.nativeEvent.isComposing&&e.keyCode!==229){e.preventDefault();e.stopPropagation();add(text)}}})),group&&options.length>0&&d.default.createElement("div",{className:"fl-quick"},d.default.createElement("small",null,"\u4ECE\u5168\u5C40\u6DFB\u52A0"),options.map(w=>d.default.createElement("button",{type:"button",key:w,onClick:()=>add(w)},"\uFF0B ",w))))),d.default.createElement("small",null,hint))}function TimeSettings({hours,setDraft}){const React=d.default;function slot(key,title,hint,initial){const list=hours[key]||[];const update=v=>setDraft({...hours,[key]:v});const add=()=>update([...list,list.length?["",""]:initial]);return d.default.createElement("div",{className:"fq-hours "+key},d.default.createElement("div",{className:"fq-addrow"},d.default.createElement("button",{type:"button",role:"switch","aria-label":title,"aria-checked":!!list.length,onClick:()=>list.length?update([]):add()},d.default.createElement("strong",null,title),d.default.createElement("span",null,hint),d.default.createElement("i",null)),d.default.createElement("button",{className:"fq-mini","aria-label":"\u6DFB\u52A0"+title,disabled:list.length>=3,onClick:add},"\uFF0B")),list.map((range,n)=>d.default.createElement("div",{className:"fq-times",key:n},[0,1].map(i=>d.default.createElement(React.Fragment,{key:i},i===1&&d.default.createElement("span",null,"\u81F3"),d.default.createElement("input",{type:"time","aria-label":title+(i?"\u7ED3\u675F":"\u5F00\u59CB")+(n+1),value:range[i],onChange:e=>update(list.map((row,r)=>r!==n?row:range.map((v,j)=>j===i?e.target.value:v)))}))),d.default.createElement("span",{className:"fl-day"},!range[0]||!range[1]||range[0]===range[1]?"\u5F85\u586B":range[0]>range[1]?"\u6B21\u65E5":"\u5F53\u5929"),d.default.createElement("button",{className:"fq-mini","aria-label":"\u5220\u9664"+title+(n+1),onClick:()=>update(list.filter((_,r)=>r!==n))},"\xD7"))))}return d.default.createElement("div",{className:"fq-fields"},d.default.createElement("div",{className:"fq-periods"},slot("active","\u6D3B\u8DC3\u65F6\u6BB5","\u53D1\u8A00\u6982\u7387 \xD71.5",["18:00","22:00"]),slot("silent","\u9759\u9ED8\u65F6\u6BB5","\u4E0D\u76D1\u542C\u3001\u4E0D\u53D1\u8A00",["23:00","07:00"])))}function rateMatches(roster,digits){if(!digits)return[];const matches=[];for(const row of roster){const uid=row.uid;const start=uid.indexOf(digits);let rank=uid===digits?0:start===0?1:start>0?2:3;const hits=[];if(rank===3){if(digits.length<3)continue;let pos=-1;for(const digit of digits){pos=uid.indexOf(digit,pos+1);if(pos<0)break;hits.push(pos)}if(hits.length<digits.length)continue}const gap=hits.length?hits.at(-1)-hits[0]+1-hits.length:0;matches.push({...row,start,hits,rank,gap})}return matches.sort((a,b)=>a.rank-b.rank||a.gap-b.gap||a.start-b.start).slice(0,3)}function RateQQ({value,update,roster,api,bot,thread}){const{useState,useRef,useMemo}=d,AtSign=ca,X=se;const[open,toggle]=useState(false),[cursor,move]=useState(-1);const input=useRef(null);const rows=useMemo(()=>rateMatches(roster,value),[value,roster]);const visible=!!(open&&rows.length&&!(rows.length===1&&rows[0].uid===value));const name=rows[0]?.uid===value?rows[0].nick:"";const listId="fq-rate-qq-options";function choose(uid){update(uid);toggle(false);move(-1);input.current?.focus({preventScroll:true})}function keyDown(event){if(event.nativeEvent.isComposing)return;const key=event.key;if(key==="Escape"&&visible){event.preventDefault();event.stopPropagation();toggle(false);move(-1)}else if(rows.length&&(key==="ArrowDown"||key==="ArrowUp")){event.preventDefault();toggle(true);move(key==="ArrowDown"?(cursor+1)%rows.length:cursor<1?rows.length-1:cursor-1)}else if(key==="Enter"&&visible){event.preventDefault();choose(rows[cursor]?.uid||(Ea(value)?value:rows[0].uid))}}return d.default.createElement("div",{className:"fq-qq-search"},d.default.createElement("div",{className:"fq-number"},d.default.createElement(AtSign,{size:15}),d.default.createElement("input",{ref:input,role:"combobox","aria-label":"\u6210\u5458 QQ \u53F7",placeholder:"\u8F93\u5165\u7FA4\u6210\u5458 QQ \u53F7",inputMode:"numeric",autoComplete:"off","aria-autocomplete":"list","aria-expanded":visible,"aria-controls":listId,"aria-activedescendant":visible&&rows[cursor]?listId+"-"+cursor:void 0,value,onKeyDown:keyDown,onChange:e=>{update(e.target.value.normalize("NFKC").replace(/\D/g,"").slice(0,15));toggle(true);move(-1)},onClick:()=>{toggle(true);move(-1)},onBlur:()=>{toggle(false);move(-1)}}),name&&!visible&&d.default.createElement("span",{className:"fq-qq-name",title:name},name),value&&d.default.createElement("button",{type:"button",title:"\u6E05\u7A7A\u6210\u5458 QQ \u53F7",onClick:()=>choose("")},d.default.createElement(X,{size:14}))),d.default.createElement("div",{id:listId,className:"fq-qq-list",role:"listbox","aria-label":"\u672C\u7FA4\u5339\u914D\u6210\u5458","aria-hidden":!visible,hidden:!visible},rows.map(({uid,nick,start,hits},index)=>d.default.createElement("button",{key:uid,type:"button",tabIndex:-1,role:"option",id:listId+"-"+index,"aria-selected":cursor===index,"aria-label":(nick||"\u7FA4\u6210\u5458")+" "+uid,onMouseDown:e=>e.preventDefault(),onClick:()=>choose(uid)},d.default.createElement(Ga,{api,bot,thread,uid,name:nick||uid}),d.default.createElement("span",{className:"fq-qq-name"},nick||"\u7FA4\u6210\u5458"),d.default.createElement("span",{className:"fq-qq-id"},Array.from(uid,(n,i)=>(start<0?hits.includes(i):i>=start&&i<start+value.length)?d.default.createElement("b",{key:i},n):n))))))}function RemoveConversation({api,bot,thread,notify,close,dismiss,guard,onRemoved}){
  const h=d.default.createElement
  const [confirm,setConfirm]=d.useState(false),[busy,setBusy]=d.useState(false)
  const [error,setError]=d.useState("")
  Za(guard,"删除会话",false,busy)
  async function submit(action,deleteMemory){
    if(busy)return
    setBusy(true)
    setError("")
    try{
      const config=await api("removeConversation",{bot,target:thread.target,action,deleteMemory})
      onRemoved(config)
      dismiss()
      notify(action==="pause"?"会话已停用":deleteMemory?"会话及相关记忆已删除":"会话已删除，已保留记忆")
    }catch(err){setError(err.message);setBusy(false)}
  }
  const title=confirm?"是否删除相关记忆？":"删除会话"
  return h("div",{key:title,className:"fq-popup fq-remove",role:"dialog","aria-label":title},
    h(Ja,{icon:Sa,title,close}),
    h("strong",null,thread.name,thread.name.endsWith(thread.id)?"":" · "+thread.id),
    h("span",null,confirm?"聊天记录、模型上下文和会话设置将永久删除。可选择是否同时删除本会话的笔记、关系记录和群聊用语。共享画像和课堂说话卡会保留。":"停用后不再接收和回复此会话的消息，保留聊天记录和记忆。可在「生效会话」中重新勾选。"),
    error&&h("span",{role:"alert"},error),
    h("div",{className:"fq-confirm-options"},
      h("button",{className:"fq-link",autoFocus:true,disabled:busy,onClick:close},"取消"),
      h("button",{className:"fq-save",disabled:busy,onClick:()=>confirm?submit("delete",false):submit("pause")},confirm?"删除并保留记忆":"停用会话"),
      h("button",{className:"fq-save fq-danger",disabled:busy,onClick:()=>confirm?submit("delete",true):(setError(""),setConfirm(true))},confirm?"连同记忆删除":"删除会话与数据")))
}
function zo({api,bot,thread,person,notify,close,dismiss,guard,RateField,onRemove}){const React=d.default,{useState,useEffect}=d,valid=Ea,useDraft=Za,Title=Ja,SlidersHorizontal=Ba,Tabs=$a,Bar=Ya;const[data,set]=useState(null),[scope,select]=useState(person?"member":"room"),[qq,number]=useState(person||"");const[changes,write]=useState({}),[busy,wait]=useState(false);const target=thread.target,member=scope==="member",uid=member?qq:"";useEffect(()=>{let live=true;api("frequency",{target,bot}).then(d2=>{if(live)set(d2)}).catch(e=>{if(live){notify(e.message);dismiss()}});return()=>{live=false}},[bot,target]);const[roster,setRoster]=useState(null);useEffect(()=>{if(!member||roster!==null)return;let live=true;api("rateMembers",{bot,target}).then(rows=>{if(live)setRoster(rows)}).catch(()=>{if(live)setRoster([])});return()=>{live=false}},[member,bot,target,roster]);const members=new Map(data?.members?.map(x=>[x.uid,x])||[]);const owned=uid?members.get(uid):data?.own?data.current:void 0;const base=changes[""]||data?.current;const override=changes[uid];const selected=member?override?.remove?base:override||owned||base:base;const active=!member||valid(uid)&&uid!==bot;const entries=Object.entries(changes);const ready=entries.every(([,x])=>x.remove||Number.isInteger(x.daily)&&Number.isInteger(x.passive));const[draft,setDraft]=useState(null);const hours=draft??data?.hours??{};const same=["active","silent"].every(k=>String(hours[k])===String(data?.hours?.[k]));const listening=scope==="listen";const[custom,setCustom]=useState(null);const local=custom??data?.listen?.local??{};const rounds=local.rounds??2;const updatedListen=["chance","words","rounds"].some(k=>!_sameSetting(k,local[k]??null,data?.listen?.local?.[k]??null));const count=entries.length+(same?0:1)+(updatedListen?1:0);const dirty=count>0;const bad=Object.values(hours).flat().some(v=>!v[0]||!v[1]||v[0]===v[1]);const timing=scope==="hours";function change(patch){if(!active)return;const updated=patch?{daily:selected.daily,passive:selected.passive,...patch}:{remove:true};const next={...changes,[uid]:updated};const original=owned??(member?base:data.current);if((!patch&&!owned)||(patch&&original.daily===updated.daily&&original.passive===updated.passive))delete next[uid];write(next)}async function save(){if(bad){notify("\u5F00\u59CB\u548C\u7ED3\u675F\u65F6\u95F4\u9700\u5B8C\u6574\u4E14\u4E0D\u540C");return false}if(!ready||rounds===""||busy){notify("\u8BF7\u628A\u672A\u586B\u5B8C\u7684\u6570\u5B57\u8865\u9F50");return false}wait(true);try{await api("setFrequencies",{bot,target,hours:same?void 0:hours,listen:updatedListen?local:void 0,changes:entries.map(([uid2,x])=>({uid:uid2,...x}))});notify("\u5DF2\u4FDD\u5B58\u53D1\u8A00\u8BBE\u7F6E");return true}catch(e){notify(e.message);return false}finally{wait(false)}}useDraft(guard,"\u53D1\u8A00\u9891\u7387",dirty,busy,save);return d.default.createElement("div",{className:"fq-popup fq-rates",role:"dialog","aria-label":"\u53D1\u8A00\u9891\u7387\u8BBE\u7F6E",onClick:e=>e.stopPropagation()},d.default.createElement(Title,{title:"\u53D1\u8A00\u9891\u7387",close,icon:SlidersHorizontal,desc:[d.default.createElement("button",{key:"remove",className:"fq-remove-link",disabled:busy,onClick:onRemove},"删除会话"),dirty&&d.default.createElement("i",{key:"dirty",className:"fq-unsaved"},"\u672A\u4FDD\u5B58 \xB7 ",count)]}),thread.group&&d.default.createElement(Tabs,{value:scope,change:select,entries:{room:"\u672C\u7FA4",member:"\u6307\u5B9A\u6210\u5458",listen:"\u76D1\u542C\u8BBE\u7F6E",hours:"\u65F6\u6BB5\u8BBE\u7F6E"}}),member&&d.default.createElement(RateQQ,{value:qq,update:number,roster:roster||[],api,bot,thread}),timing&&data?d.default.createElement(TimeSettings,{hours,setDraft}):listening&&data?d.default.createElement(FishListening,{config:data.listen.defaults,local,update:setCustom}):data&&active?d.default.createElement("div",{className:"fq-fields",key:scope},d.default.createElement(RateField,{title:"主动机会",value:selected.daily,unit:"\u6B21 / \u5929",max:24,onChange:daily=>change({daily})}),d.default.createElement(RateField,{title:"\u88AB\u52A8\u56DE\u590D",value:selected.passive,unit:"%",max:100,onChange:passive=>change({passive})}),thread.group&&!member&&d.default.createElement(RateField,{title:"额外续聊",value:rounds,unit:"轮",max:10,onChange:n=>setCustom({...local,rounds:n})})):d.default.createElement("small",{className:"fq-empty-rate"},!data?"\u8BFB\u53D6\u4E2D\u2026":qq?"\u8BF7\u586B\u5199\u6709\u6548\u7684\u7FA4\u6210\u5458 QQ \u53F7":"\u8F93\u5165 QQ \u53F7\uFF0C\u4E3A\u672C\u7FA4\u6210\u5458\u5355\u72EC\u8BBE\u7F6E\u53D1\u8A00\u9891\u7387"),(!listening||bad)&&d.default.createElement("small",{className:"fq-info"},bad?"\u8BF7\u5728\u300C\u65F6\u6BB5\u8BBE\u7F6E\u300D\u4E2D\u586B\u5199\u4E0D\u540C\u7684\u5F00\u59CB\u4E0E\u7ED3\u675F\u65F6\u95F4\u3002":timing?"\u6309\u672C\u673A\u65F6\u95F4\uFF0C\u53EF\u8DE8\u5348\u591C\u3002\u65F6\u6BB5\u91CD\u53E0\u65F6\u9759\u9ED8\u4F18\u5148\u3002\u9759\u9ED8\u671F\u95F4\u4EC5\u4E3B\u4EBA\u53EF\u5524\u9192\uFF0C\u5176\u4ED6\u6D88\u606F\u4FDD\u7559\u4F5C\u4E0A\u4E0B\u6587\u3002":thread.group&&!member?"每条群消息按被动回复比例攒分，最多 1 分。首次回复后，同话题可免积分续聊 "+(rounds===""?"…":rounds)+" 轮，之后按积分接话。3 分钟没人接话即结束。@、引用肥鱼和戳一戳直接唤醒。":(member&&active&&(override?.remove||!override&&!owned)?"\u5F53\u524D\u8DDF\u968F\u672C\u7FA4\u3002":"")+"\u4E24\u9879\u5747\u4E3A\u9884\u4F30\u503C\u3002@肥鱼、引用肥鱼和戳一戳直接唤醒。"),d.default.createElement(Bar,{action:"\u4FDD\u5B58",...{save,dirty,busy},disabled:!ready||rounds===""||bad,done:dismiss},d.default.createElement("button",{type:"button",className:"fq-rate-cancel",disabled:busy,onClick:()=>dismiss()},"\u53D6\u6D88"),member&&active&&(override||owned)&&!override?.remove&&d.default.createElement("button",{type:"button",className:"fq-link",disabled:busy,onClick:()=>change(null)},"\u8DDF\u968F\u672C\u7FA4"),!ready&&d.default.createElement("span",null,"\u8FD8\u6709\u6570\u5B57\u6CA1\u586B\u5B8C")))}
var ur=a=>a?new Date(a).toLocaleString("zh-CN",{year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hour12:!1}):"",Do=a=>({revision:a.revision,roomNames:(a.roomNames||[]).join("、"),alias:a.alias,relation:a.relation,impression:a.impression,tags:a.tags.join(" ")}),Fo=a=>({id:a.id,revision:a.revision,kind:a.kind,pin:!!a.pin,text:a.text}),ir=a=>[a.source,ur(a.ts),a.actor==="episode"?"共同经历":a.actor==="fish"?"肥鱼说过":"",a.state==="past"?"过去的记忆":""].filter(Boolean).join(" · ");function FishAgentBadge({on,locked,busy,toggle,group}){const scope=group?"\u672C\u7FA4":"\u672C\u6B21\u79C1\u804A";const help=locked?"\u80A5\u9C7C\u7684 Agent \u6807\u8BB0\u59CB\u7EC8\u5F00\u542F":on?`\u5DF2\u5728${scope}\u6807\u8BB0\u4E3A AI\uFF0C\u70B9\u51FB\u53D6\u6D88`:`\u4EC5\u5728${scope}\u6807\u8BB0\u4E3A AI\uFF0C\u8FDE\u7EED 5 \u6761 Agent \u6D88\u606F\u540E\u6682\u505C\u63A5\u8BDD`;return d.default.createElement("button",{type:"button",className:"fq-agent","aria-label":"Agent","aria-pressed":on,disabled:locked,"aria-disabled":locked||busy,"aria-busy":busy||void 0,title:help,"aria-description":help,onClick:toggle},d.default.createElement("span",{key:String(on)},"Agent"))}function FishAgentHeader({api,bot,thread,data,own,Face,busy,toggle,marked}){return d.default.createElement("div",{className:"fq-person-head"},d.default.createElement(Face,{api,bot,thread,uid:data.uid,name:data.nick,own:data.self?own:void 0}),d.default.createElement("div",{className:"fq-identity"},d.default.createElement("div",null,d.default.createElement("strong",{title:data.nick},data.nick),d.default.createElement(FishAgentBadge,{locked:!!data.self,on:!!(data.self||(marked??data.agent)),busy,toggle,group:thread.target.startsWith("g:")}),data.owner&&d.default.createElement("i",{className:"fq-owner"},"\u4E3B\u4EBA")),d.default.createElement("small",null,"QQ ",data.uid)),!data.self&&d.default.createElement("div",{className:"fq-affinity"},d.default.createElement("b",null,data.affinity),d.default.createElement("small",null,"\u4EB2\u8FD1\u5EA6")))}function FishAgentSelf({close,header}){return d.default.createElement("div",{className:"fq-popup fq-person fq-agent-self",role:"dialog","aria-label":"\u8BB0\u5FC6\u753B\u50CF",onClick:e=>e.stopPropagation()},d.default.createElement(Ja,{icon:pa,title:"\u8BB0\u5FC6\u753B\u50CF",close}),header,d.default.createElement("small",{className:"fq-agent-explain"},"\u80A5\u9C7C\u59CB\u7EC8\u6807\u4E3A Agent\u3002\u8FDE\u7EED 5 \u6761\u6D88\u606F\u90FD\u6765\u81EA Agent \u65F6\uFF0C\u80A5\u9C7C\u4F1A\u7B49\u5176\u4ED6\u4EBA\u63A5\u8BDD\u3002"))}function useFishAgent(api,bot,thread,data,notify,saving,Face,own){const[marked,select]=d.useState(null);const[pending,setPending]=d.useState(false);async function toggle(){if(data.self||pending||saving)return;const agent=!(marked??data.agent);setPending(true);try{const saved=await api("setAgent",{target:thread.target,bot,uid:data.uid,agent});select(saved.agent);notify(saved.agent?"\u5DF2\u6807\u8BB0\u5BF9\u65B9\u4E3AAI\uFF0C\u4E0D\u4F1A\u540C\u5BF9\u65B9\u8FDE\u7EED\u5237\u5C4F":"\u5DF2\u53D6\u6D88 Agent \u6807\u8BB0")}catch(err){notify(err.message||"\u6807\u8BB0\u4FDD\u5B58\u5931\u8D25\uFF0C\u8BF7\u91CD\u8BD5")}finally{setPending(false)}}const header=data&&d.default.createElement(FishAgentHeader,{...{api,bot,thread,data,own,Face,toggle,marked},busy:pending||saving});return{header,pending}}
function Uo({api:a,bot:t,thread:r,uid:l,notify:u,close:c,dismiss:w,guard:s,Face:I,own:fishOwn}){let[g,p]=(0,d.useState)(null),[m,f]=(0,d.useState)(null),[k,S]=(0,d.useState)("profile"),[x,F]=(0,d.useState)(!1),[z,C]=(0,d.useState)(0),[T,q]=(0,d.useState)(""),[H,O]=(0,d.useState)(""),[V,W]=(0,d.useState)({}),Q=r.target;(0,d.useEffect)(()=>{let P=!0,U=setTimeout(()=>a("profile",{target:Q,bot:t,uid:l,q:T,page:z}).then(N=>{if(P){let{history:$,aliases:Y,...B}=N;p(B),!B.self&&f(L=>L||Do(B))}}).catch(N=>{P&&(u(N.message),w())}),T?170:0);return()=>{P=!1,clearTimeout(U)}},[Q,t,l,T,z]);let j=g&&m&&!Fa(m,Do(g)),K=Object.values(V),E=j||K.length>0,J=K.every(P=>P.text.trim()&&P.text.length<=300);async function n(){if(x||!J)return u("请先补齐记忆内容"),!1;F(!0);try{let P=j?{...m,tags:To(m.tags)}:void 0;return await a("updatePortrait",{target:Q,bot:t,uid:l,profile:P,notes:K}),u("已更新画像和关联记忆"),!0}catch(P){return u(P.message),!1}finally{F(!1)}}const fishFlag=useFishAgent(a,t,r,g,u,x,I,fishOwn);Za(s,"记忆画像",E,x||fishFlag.pending,n);if(g?.self)return d.default.createElement(FishAgentSelf,{header:fishFlag.header,close:c});let v=(P,U)=>f(N=>({...N,[P]:U})),D=(P,U)=>{let N=P.id||"new",$={...V[N]||Fo(P),...U};W(Y=>{let B={...Y,[N]:$};return(!U||Fa($,Fo(P)))&&delete B[N],B})};function y(P){let U=P.id||"new",N=V[U]||P,$=H===U,B=U==="new"?$||!!V[U]:!0,L=U==="new"?$||!V[U]:$,Y=d.default.createElement("article",{key:U==="new"?void 0:U,className:"fq-memory"+(V[U]?" modified":"")},d.default.createElement("div",{className:"fq-memory-top"},d.default.createElement("b",null,N.pin?d.default.createElement(Ae,{size:12}):d.default.createElement(ma,{size:13})," ",N.kind),V[U]&&d.default.createElement("i",{className:"fq-unsaved"},"未保存"),d.default.createElement("button",{className:"fq-link",onClick:()=>O($?"":U)},d.default.createElement(Aa,{size:13}),$?"收起":"编辑")),L?d.default.createElement("div",{className:"fq-modify"},d.default.createElement("div",null,d.default.createElement("input",{"aria-label":"记忆类型",maxLength:14,value:N.kind,onChange:Z=>D(P,{kind:Z.target.value})}),d.default.createElement("button",{"aria-pressed":!!N.pin,onClick:()=>D(P,{pin:!N.pin})},d.default.createElement(Ae,{size:14}),"置顶")),d.default.createElement("textarea",{"aria-label":"记忆内容",rows:3,maxLength:300,placeholder:"想替肥鱼记住什么？",value:N.text,onChange:Z=>D(P,{text:Z.target.value})}),d.default.createElement("button",{className:"fq-link",onClick:()=>{D(P,null),O("")}},"撤销这条修改")):d.default.createElement("p",null,N.text),d.default.createElement("small",null,U==="new"?"新记忆 · "+r.name:ir(P)));return U==="new"?d.default.createElement("div",{key:U,className:"fq-note-drawer"+(B?" open":""),"aria-hidden":!B},d.default.createElement("div",{className:"fq-note-drawer-inner"},Y)):Y}return d.default.createElement("div",{className:"fq-popup fq-person",role:"dialog","aria-label":"记忆画像",onClick:P=>P.stopPropagation()},d.default.createElement(Ja,{icon:pa,title:"记忆画像",close:c,desc:E&&d.default.createElement("i",{className:"fq-unsaved"},"未保存")}),g&&m?d.default.createElement(d.default.Fragment,null,fishFlag.header,d.default.createElement($a,{value:k,entries:{profile:"画像",notes:"关联记忆 "+g.total},change:S}),d.default.createElement("div",{className:"fq-profile-scroll",key:k},k==="profile"?d.default.createElement("div",{className:"fq-person-form"},[["alias","称呼",30],["relation","关系",48],["roomNames",Q.startsWith("g:")?"本群别称":"私聊别称",240],["impression","印象",540],["tags","标签",210]].map(([P,U,N])=>{let $=g.suggested[P],Y=Array.isArray($)?$.join(" "):$,B=P==="impression"?"textarea":"input";return d.default.createElement("label",{key:P,className:"fq-person-"+P},d.default.createElement("span",null,U,P==="roomNames"&&d.default.createElement("small",null,"用顿号分隔，仅用于关联记忆"),P==="tags"&&d.default.createElement("small",null,"用空格分隔")),d.default.createElement(B,{"aria-label":U,rows:P==="impression"?4:void 0,maxLength:N,value:m[P],onChange:L=>v(P,L.target.value),placeholder:Y||{roomNames:"例如 小白、白同学",alias:g.nick,relation:"还在认识",impression:"从有依据的往事中逐渐了解这个人",tags:"兴趣、口头禅、偏好"}[P]}))}),d.default.createElement("small",{className:"fq-info"},"留空时沿用肥鱼的观察")):d.default.createElement(d.default.Fragment,null,d.default.createElement("div",{className:"fq-note-find"},d.default.createElement("label",{className:"fq-number"},d.default.createElement(ce,{size:15}),d.default.createElement("input",{"aria-label":"搜索关联记忆",placeholder:"搜索往事",value:T,onChange:P=>{q(P.target.value),C(0)}})),d.default.createElement("button",{className:"fq-link","aria-expanded":H==="new",onClick:()=>O(H==="new"?"":"new")},d.default.createElement(he,{size:15}),"记一条")),y({text:"",kind:"日常",pin:!1}),g.notes.map(y),!g.notes.length&&H!=="new"&&d.default.createElement("small",{className:"fq-info"},T?"没有匹配的记忆":"还没有能明确归到这个 QQ 的记忆。"),(g.total>15||z>0)&&d.default.createElement("div",{className:"fq-note-pager"},d.default.createElement("button",{disabled:!z,onClick:()=>C(z-1)},d.default.createElement(ie,{size:17}),"上一页"),d.default.createElement("small",null,z+1," / ",Math.ceil(g.total/15)||1),d.default.createElement("button",{disabled:(z+1)*15>=g.total,onClick:()=>C(z+1)},"下一页",d.default.createElement(re,{size:17}))))),d.default.createElement(Ya,{action:"保存画像",save:n,busy:x||fishFlag.pending,dirty:E,disabled:!J,done:w},K.length?"已改 "+K.length+" 条记忆":Q.startsWith("g:")?"画像按 QQ 共享 · Agent 仅本群":"画像按 QQ 共享 · Agent 仅此私聊")):d.default.createElement("small",null,"正在读取画像…"))}function Oo({api:a,book:t,notify:r,close:l,dismiss:u,guard:c,Face:w,onScope:s}){let[I,g]=(0,d.useState)(null),[p,m]=(0,d.useState)({}),[f,k]=(0,d.useState)(""),[S,x]=(0,d.useState)([]),[F,z]=(0,d.useState)([]),[C,T]=(0,d.useState)("all"),[q,H]=(0,d.useState)(""),[O,V]=(0,d.useState)(!1),[W,Q]=(0,d.useState)(!1),[j,K]=(0,d.useState)([]),[E,J]=(0,d.useState)(80),n=q.trim().toLowerCase(),v=b=>oa([...b.groups.map(G=>"g:"+G),...[b.ownerPaused?"":b.owner,...b.friends].filter(Boolean).map(G=>"p:"+G)]);(0,d.useEffect)(()=>{let b=!0;return a("scope").then(G=>{if(b){if(g(G),x(v(G)),z(G.muted),k(G.blocked.join("，")),!t.online){Q(!0);return}for(let de of[!0,!1]){let Te=de?"g:":"p:";a("directory",{bot:G.bot,group:de}).then(Qa=>{b&&m(Ro=>({...Ro,...Object.fromEntries(Qa.map(ja=>[Te+ja.id,{...ja,group:de,target:Te+ja.id,directory:!0}]))}))}).catch(()=>{b&&Q(!0)})}}}).catch(G=>{b&&(r(G.message),u())}),()=>{b=!1}},[]),(0,d.useEffect)(()=>J(80),[n,C]);let D=I?.owner?"p:"+I.owner:"",y=S.filter(b=>b[0]==="g").length,P=S.length-y,U=oa(To(f).filter(b=>b!==I?.owner)),N=new Set(S),$=I&&(!Fa(oa(S),v(I))||!Fa(oa(F.filter(id=>N.has("g:"+id))),oa(I.muted))||!Fa(U,oa(I.blocked))),Y=new Map;for(let b of t.items)Y.set(b.target,b);for(let b of Object.values(p))Y.set(b.target,{...Y.get(b.target),...b,name:b.name||Y.get(b.target)?.name||b.id});for(let b of[...S,...j,...(D?[D]:[])]){let G=b[0]==="g",de=b.slice(2);Y.has(b)||Y.set(b,{target:b,group:G,id:de,name:b===D?"主人":(G?"群聊 ":"好友 ")+de})}let L=[...Y.values()].filter(b=>b.group?!0:I?.bot!==b.id).filter(b=>(C==="all"||C==="on"&&N.has(b.target)||C==="g"&&b.group||C==="p"&&!b.group)&&(b.name+" "+b.id+(D===b.target?" 主人":"")).toLowerCase().includes(n)).sort((b,G)=>+(G.target===D)-+(b.target===D)||Number(N.has(G.target))-Number(N.has(b.target)));function Z(b){(b[0]==="p"&&!N.has(b)&&U.includes(b.slice(2))&&k(U.filter(G=>G!==b.slice(2)).join("，")),x(G=>Bo(G,b)))}function M(b){let G=b+n;K(de=>[...new Set([...de,G])]),N.has(G)||Z(G),T("on")}async function _(){if(O||!I)return!1;V(!0);try{if(!U.every(Ea))throw Error("请检查忽略名单中的 QQ 号");let b=await a("saveScope",{bot:I.bot,revision:I.revision,groups:S.filter(G=>G[0]==="g").map(G=>G.slice(2)),friends:S.filter(G=>G[0]==="p"&&G!==D).map(G=>G.slice(2)),ownerPaused:!!D&&!N.has(D),muted:F.filter(id=>N.has("g:"+id)),blocked:U});return s(b),r(b.reply?"生效会话已更新":"会话已保存，开启插件总开关后生效"),!0}catch(b){return r(b.message),!1}finally{V(!1)}}return Za(c,"生效会话",$,O,_),d.default.createElement("div",{role:"dialog","aria-label":"勾选生效会话",className:"fq-popup fq-directory",onClick:b=>b.stopPropagation()},d.default.createElement(Ja,{icon:Sa,title:"生效会话",close:l,desc:$&&d.default.createElement("i",{className:"fq-unsaved"},"未保存")}),I?d.default.createElement(d.default.Fragment,null,d.default.createElement("div",{className:"fq-summary"},d.default.createElement("div",{className:"fq-summary-wave"},d.default.createElement("span",null),d.default.createElement("span",null),d.default.createElement("span",null)),d.default.createElement("div",null,d.default.createElement("b",null,P)," 位好友　",d.default.createElement("b",null,y)," 个群聊"),d.default.createElement("small",null,D?"主人会话启用后置顶":"请在「接入」填写主人 QQ",W?" · 可输入号码添加":"")),d.default.createElement("div",{className:"fq-find-select"},d.default.createElement("label",{className:"fq-number"},d.default.createElement(ce,{size:15}),d.default.createElement("input",{"aria-label":"查找好友或群聊",placeholder:"搜索昵称、群名或输入号码添加",value:q,onChange:b=>H(b.target.value)}),q&&d.default.createElement("button",{title:"清空搜索",onClick:()=>H("")},d.default.createElement(se,{size:15}))),d.default.createElement($a,{entries:{all:"全部",p:"好友",g:"群聊",on:"已选 "+S.length},value:C,change:T})),d.default.createElement("div",{className:"fq-options",key:C+n},Ea(n)&&d.default.createElement("div",{className:"fq-manual-add"},!Y.has("p:"+n)&&n!==I.bot&&C!=="g"&&d.default.createElement("button",{onClick:()=>M("p:")},d.default.createElement(he,{size:13}),"添加好友 ",n),!Y.has("g:"+n)&&C!=="p"&&d.default.createElement("button",{onClick:()=>M("g:")},d.default.createElement(he,{size:13}),"添加群 ",n)),L.slice(0,E).map(b=>{let G=D===b.target,de=N.has(b.target),Te=F.includes(b.id);return d.default.createElement("div",{key:b.target,className:"fq-option"+(de?" enabled":"")},d.default.createElement("button",{role:"checkbox","aria-label":b.name+" "+b.id,"aria-checked":de,onClick:()=>Z(b.target)},d.default.createElement(w,{api:a,bot:I.bot,thread:b}),d.default.createElement("div",null,d.default.createElement("b",null,b.name||b.id,G&&d.default.createElement("i",{className:"fq-owner"},"主人")),d.default.createElement("small",null,b.group?"群聊":G?"主人私聊":"好友"," · ",b.id,Te&&b.group?" · 只读":"")),d.default.createElement("i",{className:"fq-marker"},de?d.default.createElement(ye,{size:14}):null)),b.group&&de&&d.default.createElement("button",{className:"fq-mute",title:Te?"恢复回复":"只读，暂停发言","aria-label":Te?"恢复回复":"只读，暂停发言","aria-pressed":Te,onClick:()=>z(Qa=>Bo(Qa,b.id))},d.default.createElement(Se,{size:16})))}),L.length>E&&d.default.createElement("button",{className:"fq-earlier",onClick:()=>J(b=>b+80)},"再显示 80 个"),!L.length&&!Ea(n)&&d.default.createElement("small",{className:"fq-none"},n?"没找到，请输入完整 QQ 号或群号添加":"没有匹配的会话，可直接输入号码添加"),d.default.createElement("details",null,d.default.createElement("summary",null,"忽略的账号",U.length?" · "+U.length:""),d.default.createElement("textarea",{"aria-label":"忽略的 QQ",rows:2,value:f,placeholder:"多个 QQ 号用逗号分开",onChange:b=>k(b.target.value)}),d.default.createElement("small",null,"忽略这些账号在群里和私聊发来的消息，主人除外。已忽略的好友会从生效会话移除。"))),d.default.createElement(Ya,{save:_,dirty:$,busy:O,done:u,action:"保存会话"},d.default.createElement("span",null,"已选 ",S.length," 个会话"))):d.default.createElement("small",null,"正在读取会话…"))}var Ta=(a,t=!1)=>{let r=new Date(a),l=new Date,u=r.toDateString()===l.toDateString(),c=r.toLocaleTimeString("zh-CN",{hour:"2-digit",minute:"2-digit",...t?{second:"2-digit"}:{}});return u?c:r.getMonth()+1+"/"+r.getDate()+(t?" "+c:"")};function Ga(props){return o.default.createElement(Pond.Face,{...props,bridge:ue().s.bridge,Group:Xe})}function cr({title:a,max:t,value:r,unit:l,onChange:u}){return o.default.createElement("div",{className:"fq-rate"},o.default.createElement("div",null,o.default.createElement("strong",null,a),o.default.createElement("label",null,o.default.createElement("input",{"aria-label":a,type:"number",min:"0",max:t,step:1,value:r,onChange:c=>u(c.target.value===""?"":Math.min(t,Math.max(0,Math.round(+c.target.value))))}),l)),o.default.createElement("input",{type:"range","aria-label":a+"滑块",min:"0",max:t,step:1,value:r||0,onChange:c=>u(+c.target.value),style:{"--fraction":+r/t*100+"%"}}),o.default.createElement("div",{className:"fq-scale"},o.default.createElement("span",null,"0"),o.default.createElement("span",null,t/2),o.default.createElement("span",null,t)))}function FishAddLesson({bot,target,item,editId}){const title=editId?"编辑说话卡 #"+editId:"\u65B0\u5EFA\u8BF4\u8BDD\u5361";const[visible,set]=o.useState(false);const dlg=o.useRef(null),frame=o.useRef(null);o.useEffect(()=>{if(!visible)return;const dialog=dlg.current;const receive=event=>{if(event.origin===location.origin&&event.source===frame.current?.contentWindow&&event.data?.type==="lesson-close")dialog.close()};window.addEventListener("message",receive);dialog.showModal();return()=>window.removeEventListener("message",receive)},[visible]);return o.default.createElement(o.default.Fragment,null,o.default.createElement("button",{type:"button",className:editId?"fq-edit-hit":"fq-add-lesson",title,onClick:()=>set(true)},editId?"编辑":o.default.createElement("svg",{width:"16",height:"16",viewBox:"0 0 24 24",fill:"none",stroke:"currentColor",strokeWidth:"1.8",strokeLinejoin:"round","aria-hidden":"true"},o.default.createElement("path",{d:"M2 9l10-5 10 5-10 5zM6 11v6q6 5 12 0v-6M22 9v7"})),!editId&&"\u6DFB\u52A0\u5230\u8BFE\u5802"),visible&&o.default.createElement("dialog",{className:"fq-teach-dialog","aria-label":title,ref:dlg,onClose:()=>set(false),onClick:e=>e.stopPropagation()},o.default.createElement("iframe",{ref:frame,title,src:"/qq-fish/speech/panel?"+new URLSearchParams(editId?{module:"cards",lesson:"1",editId}:{module:"cards",lesson:"1",bot,target,id:item.id})})))}
function FishClassTrace({detail}){const entries=detail.classroomReturns;const legacy=(detail.attempts||[]).filter(x=>x.issue?.startsWith("\u547D\u4E2D\u8BF4\u8BDD\u5361\u53CD\u4F8B"));const count=entries?.length??legacy.length;if(!count)return entries?o.default.createElement("small",{className:"fq-class-none"},"\u8BFE\u5802\u6253\u56DE \xB7 0 \u6B21"):null;return o.default.createElement("details",{className:"fq-diagnostics fq-class-log",open:true},o.default.createElement("summary",null,"\u8BFE\u5802\u6253\u56DE ",o.default.createElement("strong",null,count," \u6B21")),o.default.createElement("div",{className:"fq-class-history"},entries?entries.map((entry,i)=>o.default.createElement("div",{key:i,className:"fq-trace"},o.default.createElement("b",null,"\u7B2C ",i+1," \u6B21\u6253\u56DE"),o.default.createElement("div",{className:"fq-draft"},entry.lines.join("\n")),entry.matches.map(card=>o.default.createElement("div",{className:"fq-class-hit",key:card.id},o.default.createElement("div",{className:"fq-hit-heading"},o.default.createElement("b",null,"\u547D\u4E2D\u53CD\u4F8B \xB7 \u8BF4\u8BDD\u5361 #",card.id),Number(card.id)>0&&o.default.createElement(FishAddLesson,{editId:card.id})),o.default.createElement("div",null,"\u300C",card.bad,"\u300D"),card.principle&&o.default.createElement("div",null,o.default.createElement("span",null,"\u8981\u70B9"),card.principle),card.good&&o.default.createElement("div",null,o.default.createElement("span",null,"\u6B63\u4F8B"),card.good))))):o.default.createElement(o.default.Fragment,null,legacy.map((x,i)=>o.default.createElement("div",{key:i,className:"fq-trace"},"\u7B2C ",i+1," \u6B21 \xB7 ",x.issue)),o.default.createElement("small",null,"\u65E7\u6D88\u606F\u4EC5\u8BB0\u5F55\u4E86\u5361\u7247\u7F16\u53F7\uFF0C\u672A\u4FDD\u5B58\u88AB\u6253\u56DE\u7684\u539F\u6587\u3002"))))}
function pr({api:a,bot:t,thread:r,item:l,close:u,notify:c,onMember:w}){let[s,I]=(0,o.useState)(null);(0,o.useEffect)(()=>{let S=Date.now(),x=!0,F,z=async()=>{try{let C=await a("decision",{bot:t,target:r.target,id:l.id});if(!x)return;I(C),(C.followUp?.active||["预判中","待回复","生成中","执行中"].includes(C.state)||Date.now()-S<2e4&&C.basis&&!C.judge&&!C.job&&!["观察","管理","工作"].includes(C.trigger))&&(F=setTimeout(z,1600))}catch(C){x&&(c(C.message),u())}};return z(),()=>{x=!1,clearTimeout(F)}},[t,r.target,l.id]);let g=!!l.mine,p=l.reason==="工作",m=p?We:g?Ce:ne,f=l.traceOnly?"课堂打回记录":p?"DSH 工作任务":g?"本次思考":"唤醒判断",k={self:"与我有关",join:"可以接话",pass:"适合旁听"};return o.default.createElement("div",{className:"fq-popup fq-detail",role:"dialog","aria-label":f,onClick:S=>S.stopPropagation()},o.default.createElement("div",{className:"fq-popup-title"},o.default.createElement(m,{size:18}),o.default.createElement("b",null,f),o.default.createElement("button",{"aria-label":"关闭消息详情",onClick:u},o.default.createElement(se,{size:18}))),o.default.createElement("div",{className:"fq-meta"},o.default.createElement("b",null,l.nick)," ",o.default.createElement("span",{className:"fq-source"},"QQ ",s?.uid||l.uid)," ",(s?.owner??l.owner)&&o.default.createElement("i",{className:"fq-owner"},"主人")," · ",Ta(l.ts,!0),g&&s?.model&&o.default.createElement("span",{className:"fq-model-tag",title:s.model},s.model)),!l.traceOnly&&o.default.createElement(FishQuote,{key:l.id,reference:s?s.reference:l.reference,api:a,bot:t,target:r.target}),(!l.forwardStatus||l.text!=="[转发消息]")&&o.default.createElement("div",{className:"fq-sample"},FishMentions(l),l.traceOnly?l.text:l.text.slice(0,180)),s&&l.traceOnly?o.default.createElement(FishClassTrace,{detail:s,key:l.id}):s?o.default.createElement(o.default.Fragment,null,o.default.createElement("div",{className:"fq-verdict"},o.default.createElement("b",null,p&&s.job?"T"+s.job:g?l.reason:s.state||l.reason),p&&s.state&&o.default.createElement("span",null,s.state),s.relation&&o.default.createElement("span",null,k[s.relation]||s.relation,Number.isFinite(s.confidence)?" · "+Math.round(s.confidence*100)+"%":""),s.judge&&o.default.createElement("span",null,s.judge),(()=>{let mc=fishMoodMeta(s.moodChange);return mc?o.default.createElement("span",{className:mc.cls,title:mc.summary},mc.badge):null})()),p?o.default.createElement(o.default.Fragment,null,o.default.createElement("p",null,s.note||s.basis||"独立工作会话"),s.session&&o.default.createElement("small",null,"工作会话 · ",s.session)):g?o.default.createElement(o.default.Fragment,null,s.note&&o.default.createElement("p",null,s.note),s.thought&&o.default.createElement(o.default.Fragment,null,o.default.createElement("h4",null,"模型返回的思考"),o.default.createElement("p",{className:"fq-thought"},s.thought)),l.reason!=="管理"&&(!l.art||l.combined)&&o.default.createElement(FishAddLesson,{key:l.id,bot:t,target:r.target,item:l}),!s.thought&&!s.note&&o.default.createElement("p",null,l.reason==="管理"?"本地管理指令，无模型思考。":l.reason==="分享"?"漫游见闻自动分享。":"该消息没有保存模型思考记录。"),s.daily>0&&o.default.createElement("small",null,"主动陪伴 · 每天最多 ",s.daily," 次")):o.default.createElement(o.default.Fragment,null,s.reason&&o.default.createElement(o.default.Fragment,null,o.default.createElement("h4",null,"预判依据"),o.default.createElement("p",null,s.reason)),s.sleepWake&&o.default.createElement("p",null,"睡眠中被叫醒 · ",s.sleepWake," · 当前会话唤醒 2 分钟"),s.state==="已取消"&&o.default.createElement(o.default.Fragment,null,o.default.createElement("h4",null,"取消原因"),o.default.createElement("p",null,s.cancelReason||"这条旧记录没有保存取消原因")), s.basis&&o.default.createElement(o.default.Fragment,null,o.default.createElement("h4",null,"本轮处理"),o.default.createElement("p",null,s.basis)),s.quote&&o.default.createElement("small",null,"引用 · ",s.quote),s.passive!=null&&o.default.createElement("small",null,s.scope," · 被动回复 ",s.passive,"%",(s.priorityWake||s.mandatory)?" · 优先唤醒":""),s.replyNote&&o.default.createElement("p",null,s.replyNote),s.error&&o.default.createElement("p",null,s.error),!s.basis&&!s.reason&&o.default.createElement("p",null,s.state?["待回复","预判中","生成中"].includes(s.state)?"正在处理这条消息。":s.state:"这条旧消息只记录了「"+l.reason+"」，没有保存独立预判。")),!p&&o.default.createElement(o.default.Fragment,null,s.followUp&&o.default.createElement("div",{className:"fq-review"},o.default.createElement("b",null,o.default.createElement(Je,{size:14})," 回复检查 · ",s.followUp.phase),o.default.createElement("p",null,s.followUp.reason),s.followUp.result&&o.default.createElement("span",null,s.followUp.result),o.default.createElement("small",null,s.followUp.active&&s.followUp.until?"观察至 "+Ta(s.followUp.until,!0)+" · ":"","已收到 ",s.followUp.seen||0," 条 · 判断 ",s.followUp.checked||0," 次"," ",s.followUp.model||"")),s.review&&o.default.createElement("div",{className:"fq-review"},o.default.createElement("b",null,o.default.createElement(be,{size:14})," 回看判断 · ",s.review.chosen?"交给主模型":"继续旁听"),o.default.createElement("p",null,s.review.reason),o.default.createElement("small",null,s.review.model," · ",Ta(s.review.at,!0))),s.collection&&o.default.createElement("small",{className:"fq-info"},"表情",s.collection.state," · ",s.collection.reason),s.attempts?.length>0&&o.default.createElement("details",{className:"fq-diagnostics",open:!!s.failure},o.default.createElement("summary",null,s.phase||"本轮处理",s.failure?" · "+s.failure:""," · ",s.attempts.length," 次生成"),s.attempts.map((S,x)=>o.default.createElement("small",{key:x},S.type," · ",S.finish||"处理中",S.ms!=null?" · "+S.ms+" ms":"",S.issue?" · "+S.issue:"",S.repair?" · "+S.repair:"",S.tool&&o.default.createElement("span",{style:{display:"block",opacity:0.9}},fishToolLabel(S.tool))))),!!s.memories?.length&&o.default.createElement(o.default.Fragment,null,o.default.createElement("h4",null,"想起的事",s.lookup?" · 已补查":""),s.memories.map((S,x)=>o.default.createElement("div",{key:x,className:"fq-trace"},o.default.createElement("span",null,S.kind," · ",S.text),o.default.createElement("small",null,[S.fromRoom,...S.basis||[]].filter(Boolean).join(" · "),S.strength!=null?" · 强度 "+S.strength+"%":"")))),s.saved&&o.default.createElement(o.default.Fragment,null,o.default.createElement("h4",null,"本次记下"),o.default.createElement("div",{className:"fq-trace"},s.saved.kind," · ",s.saved.text)),(()=>{let mc=fishMoodMeta(s.moodChange);return mc?o.default.createElement(o.default.Fragment,null,o.default.createElement("h4",null,mc.title),o.default.createElement("div",{className:"fq-trace"},o.default.createElement("span",null,mc.line),o.default.createElement("small",null,mc.sub),mc.affinityLine && o.default.createElement("span",null,mc.affinityLine))):null})(),!!s.words?.length&&o.default.createElement("small",null,"黑话 · ",s.words.map(S=>S.term+(S.state==="pending"?"（观察中）":"")).join("、")),s.earlier>0&&o.default.createElement("small",null,"还参考了前面 ",s.earlier," 条相关发言"),s.geometry&&o.default.createElement("small",null,"原图 · ",s.geometry),s.stickerBasis&&o.default.createElement("small",null,"表情 · ",s.stickerBasis),s.intentionLabel&&o.default.createElement("small",null,"惦记 · ",s.intentionLabel),s.modality&&s.modality!=="文字"&&o.default.createElement("small",null,"消息类型 · ",s.modality)),(s.model||s.ms!=null)&&o.default.createElement("div",{className:"fq-tech"},s.model,s.ms!=null?" · "+s.ms+" ms":"",s.tokens?" · "+s.tokens+" tokens":"",s.merged>1?" · 合并 "+s.merged+" 条":""),r.group&&!g&&o.default.createElement("button",{className:"fq-link",onClick:()=>w(s.uid)},"设置回复这位成员的频率",o.default.createElement(re,{size:14}))):o.default.createElement("small",null,"读取中…"))}function fishMoodMeta(mc) {
  if (!mc || typeof mc !== 'object' || mc.delta == null) return null
  const delta = Number(mc.delta) || 0
  const fmt = (n) => {
    const v = Math.round((Number(n) || 0) * 100) / 100
    return (v > 0 ? '+' : '') + String(v)
  }
  const signedDelta = delta > 0 ? '+' + delta : String(delta)
  const badge = delta === 0 ? '心情 无变化' : '心情 ' + signedDelta
  const cls = delta > 0 ? 'fq-mood-up' : delta < 0 ? 'fq-mood-down' : ''
  const who = mc.nick || (mc.uid ? 'QQ ' + mc.uid : '对方')
  const beforeLabel = mc.beforeLabel || '平静'
  const afterLabel = mc.afterLabel || beforeLabel
  const hasRange = mc.before != null && mc.after != null
  const stateText = hasRange
    ? delta === 0 && mc.applied !== false
      ? `${afterLabel}（${fmt(mc.after)}）`
      : `${beforeLabel}（${fmt(mc.before)}）→ ${afterLabel}（${fmt(mc.after)}）`
    : afterLabel
  const line = `对 ${who}：${stateText}`
  const sub =
    (delta === 0 ? '本轮无波动（0）' : `波动 ${signedDelta}`) +
    (mc.applied === false ? ' · 本会话未开启记忆，未写入' : ' · 全局对此人心情')
  const af = mc.affinity
  const title = af ? '心情与好感度' : '心情变化'
  const affinityLine = !af ? '' : mc.applied === false
    ? '好感度判断 ' + fmt(af.requested) + ' · 未写入'
    : '好感度 ' + af.before + ' → ' + af.after + '（' +
      (af.delta ? fmt(af.delta) : '无变化') +
      (af.requested !== af.delta ? '，模型判断 ' + fmt(af.requested) + '，已达边界' : '') + '）'
  const combined = af ? badge + ' · 好感度 ' + (mc.applied === false ? '未写入' : af.delta ? fmt(af.delta) : '无变化') : badge
  return { title, badge: combined, cls: af ? '' : cls, line, sub, affinityLine, summary: [badge, line, affinityLine].filter(Boolean).join(' · ') }
}
function fishToolLabel(tool) {
  const title = name => name === 'nextImages' ? '续读图片' : name === 'readForward' ? '转发补读' : name === 'webSearch' ? '联网查询' : name === 'historyTime' ? '按时间查历史' : name === 'historyKeyword' ? '按关键词查历史' : name === 'historyUser' ? '按用户查历史' : name === 'readNoReply' ? '已读不回' : '记忆补查'
  if (!tool) return ''
  const names = tool.available.map(title).join('、')
  if (tool.requested) {
    const action = title(tool.requested) + (tool.source ? ' #' + tool.source : '')
    return '主动申请 · ' + action + ' ' + (tool.status || '处理中') + (tool.ms != null ? ' · ' + tool.ms + ' ms' : '')
  }
  if (!names) return '未分配查询工具'
  return '可用 ' + names + (tool.used ? ' · ' + title(tool.used) + (tool.source ? ' #' + tool.source : '') + ' ' + (tool.status || '处理中') + (tool.ms!=null?' · '+tool.ms+' ms':'') : ' · 未调用')
}
function RoomGreeting({api,bot,thread,config,notify,update}){
 const [busy,setBusy]=o.useState(false)
 const enabled=!!thread.sleepGreeting
 const h=o.default.createElement
 const schedule=config.quietStart===config.quietEnd?'夜间睡眠已关闭，问候暂停':
   '睡醒后道早安 · 入睡前约 5 分钟道晚安'
 async function toggle(){
   if(busy)return
   setBusy(true)
   try{
     const value=await api('setRoomGreeting',{bot,target:thread.target,enabled:!enabled})
     update(value)
     notify(value?'已开启本会话问候 · '+schedule:'已关闭本会话问候')
   }catch(err){notify(err.message)}finally{setBusy(false)}
 }
 return h('button',{type:'button',className:'fq-greeting',role:'switch','aria-label':'早晚安问候',
   'aria-checked':enabled,disabled:busy,title:'本会话早晚安问候 · '+schedule,onClick:toggle},
   h('svg',{viewBox:'0 0 24 24',width:17,height:17,fill:'none',stroke:'currentColor',strokeWidth:1.8,strokeLinecap:'round','aria-hidden':true},
     h('path',{d:'M2 18h20M6 21h12M6 15a6 6 0 1 1 12 0M12 3v2M3.5 6.5 5 8M20.5 6.5 19 8M2 13h1M21 13h1'})),
   h('strong',null,'早晚安'),h('i',{'aria-hidden':true}))
}
function RoomMemory({api,bot,thread,notify,update}){
 const [busy,wait]=o.useState(false)
 const mode=thread.memoryMode||'on'
 const [label,tip,next]={
   on:['记忆已开启','可读取和学习','read'],
   read:['记忆只读','只使用已有内容，不学习新内容','off'],
   off:['记忆已关闭','不读取，也不学习','on']
 }[mode]
 async function cycle(){
   if(busy)return
   wait(true)
   try{const value=await api('setRoomMemory',{bot,target:thread.target,mode:next})
     update(value)
   }catch(err){notify(err.message)}finally{wait(false)}
 }
 return o.default.createElement('button',{type:'button',className:'fq-memmode',disabled:busy,'data-mode':mode,title:'本会话的记忆、课堂和笔记'+tip+'。点击切换为'+({on:'开启',read:'只读',off:'关闭'})[next],onClick:cycle},o.default.createElement('strong',{key:mode,'aria-live':'polite'},label))
}
function FishQuote({ reference: q, api, bot, target }) {
  const [open, setOpen] = o.useState(false);
  const el = o.default.createElement;
  if (!q) return null;
  if (q.unavailable) return el("span", { className:"fq-quote fq-quote-missing" }, q.text);
  const slots = q.photoSlots ? q.photoSlots.split(",").map(Number).sort((a,b)=>a-b) : [];
  const photos = slots.length ? slots : q.art ? ["art"] : [];
  const label = open ? "收起引用" : "展开引用";
  return el("button", {
    type:"button", className:"fq-quote", title:label, "aria-expanded":open,
    "aria-label":label + (q.nick ? " · " + q.nick : ""),
    onClick:() => setOpen(v => !v)
  },
    el("span", {className:"fq-quote-copy"},
      q.nick && el("strong", {title:"QQ " + q.uid}, q.nick + "："),
      FishMentions(q), q.text,
      open && q.uid && el("span", {className:"fq-quote-info"}, "QQ " + q.uid, q.ts ? " · " + Ta(q.ts,true) : ""),
      open && photos.length > 0 && el("span", {className:"fq-quote-images"},
        photos.map(slot => el(FishPhotoTile, {
          key:q.id + ":" + slot,
          load:() => slot === "art" ? api("image", {id:q.art,thumb:true}) :
            api("chatPicture", {bot,target,id:q.id,slot})
        }))
      )
    ),
    el("span", {className:"fq-quote-chevron", "aria-hidden":true})
  );
}
function FishMentions(item) {
  return item.atTargets?.map(({ id, name }, i) => o.default.createElement("b", {
    key: i, title: id && id !== "all" ? "QQ " + id : undefined
  }, "@", name, " "));
}
function FishPhotoMessage({ item, api, bot, target, inspect, name }) {
  const count = item.photoCount || 1;
  const slots = new Set((item.photoSlots || "").split(",").filter(Boolean).map(Number));
  const detail = item.reason === "工作" ? "查看工作任务" : item.mine ? "查看本次思考" : "查看唤醒判断";
  const text = item.photoText ?? (item.mine ? item.combined ? item.text : "" : item.original || item.text.replace(/\[(图片|动画表情)\]/g, "").trim());
  return /* @__PURE__ */ o.default.createElement(o.Fragment, null, /* @__PURE__ */ o.default.createElement(
    "button",
    {
      className: "fp-tiles" + (count > 1 ? " fp-grid" : ""),
      style: { "--cols": Math.min(count, 3) },
      type: "button",
      title: detail,
      "aria-label": detail,
      onClick: inspect
    },
    Array.from({ length: count }, (_, slot) => {
      const cached = slots.has(slot);
      const art = count === 1 ? item.art : null;
      return /* @__PURE__ */ o.default.createElement(
        FishPhotoTile,
        {
          key: slot + ":" + cached + ":" + art,
          load: cached ? () => api("chatPicture", { bot, target, id: item.id, slot }) : art ? () => api("image", { id: art, thumb: true }) : null
        }
      );
    })
  ), text || item.atTargets?.length ? /* @__PURE__ */ o.default.createElement("button", { type: "button", className: "fq-bubble", title: detail, onClick: inspect }, FishMentions(item), text) : null);
}
function FishPhotoTile({ load }) {
  const tile = o.useRef(null);
  const [url, set] = o.useState("");
  o.useEffect(() => {
    if (!load) return;
    let live = true;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        observer.disconnect();
        load().then((src) => {
          if (live) set(src);
        }).catch(() => {
        });
      },
      { root: tile.current.closest(".fq-stream"), rootMargin: "180px" }
    );
    observer.observe(tile.current);
    return () => {
      live = false;
      observer.disconnect();
    };
  }, []);
  return /* @__PURE__ */ o.default.createElement("span", { className: "fp-tile", ref: tile }, url ? /* @__PURE__ */ o.default.createElement("img", { src: url, alt: "聊天图片", onError: () => set("") }) : "[图片]");
}

var FishPaint=(function(React){var FishDrawing = (() => {
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

  // ui/Drawing.jsx
  var Drawing_exports = {};
  __export(Drawing_exports, {
    Compose: () => Compose,
    RoomSwitch: () => RoomSwitch,
    StickerSwitch: () => StickerSwitch,
    Studio: () => Studio,
    ParserMenu: () => ParserMenu,
    Voice: () => Voice,
    useToolOrigin: () => useToolOrigin
  });

  // plugin/lib/ark-plan.js
  var arkRoot = "https://ark.cn-beijing.volces.com/api/";
  var planModels = ["doubao-seedream-5.5", "doubao-seedream-5.0-pro", "doubao-seedream-5.0-flash"];
  function arkBase(value) {
    const base = value.trim().replace(/\/+$/, "");
    const root = base.replace(/(?:\/images\/generations)+$/, "");
    return root === arkRoot + "plan/v3" || root === arkRoot + "v3" ? root : base;
  }
  function isArkPlan(provider, base) {
    return provider === "ark" && arkBase(base) === arkRoot + "plan/v3";
  }
  function planModel(id) {
    return planModels.find((name) => name.replace(".", "-") === id.replace(/-\d{6}$/, "")) || id;
  }

  // ui/Drawing.jsx
  var { useState, useEffect, useRef } = React;
  var drafts = /* @__PURE__ */ new Map();
  var planDescriptions = /* @__PURE__ */ new Map([
    ["doubao-seedream-5.0-pro", "适合精细修改成品图。局部编辑更可控，修改后的细节与原画面衔接自然。"],
    ["doubao-seedream-5.0-flash", "适合快速试稿和批量出图，兼顾速度与成本。支持精准编辑、图层拆分和透明背景。"],
    ["doubao-seedream-5.5", "适合多轮精修、真实场景和多图融合，擅长小字与多语言排版。支持透明背景，可拆分画面元素和文字图层。"]
  ]);
  function useToolOrigin(tool) {
    const panel = useRef(null);
    React.useLayoutEffect(() => {
      const node = panel.current;
      const button = node.closest(".fq")?.querySelector('[data-fd-tool="' + tool + '"]');
      if (!button) return;
      const measure = () => {
        const parent = node.offsetParent;
        const icon = button.getBoundingClientRect();
        if (!parent || !icon.width) {
          node.style.removeProperty("transform-origin");
          return;
        }
        const bounds = parent.getBoundingClientRect();
        const x = (icon.left + icon.width / 2 - bounds.left) * parent.offsetWidth / bounds.width;
        const y = (icon.top + icon.height / 2 - bounds.top) * parent.offsetHeight / bounds.height;
        node.style.transformOrigin = x - node.offsetLeft - parent.clientLeft + "px " + (y - node.offsetTop - parent.clientTop) + "px";
      };
      measure();
      const observer = new ResizeObserver(measure);
      observer.observe(node);
      observer.observe(node.parentElement);
      observer.observe(button);
      return () => observer.disconnect();
    }, [tool]);
    return panel;
  }
  function Picture({ size = 19 }) {
    return /* @__PURE__ */ React.createElement(
      "svg",
      {
        width: size,
        height: size,
        viewBox: "0 0 24 24",
        fill: "none",
        stroke: "currentColor",
        strokeWidth: "1.8",
        strokeLinecap: "round",
        strokeLinejoin: "round",
        "aria-hidden": "true"
      },
      /* @__PURE__ */ React.createElement("rect", { x: "2.5", y: "3.5", width: "19", height: "17", rx: "4" }),
      /* @__PURE__ */ React.createElement("circle", { cx: "8", cy: "9", r: "1.65" }),
      /* @__PURE__ */ React.createElement("path", { d: "m3 17 4-4 3 3 5.1-5a2 2 0 0 1 2.8 0l3.4 3.5" })
    );
  }
  function RoomSwitch({ label, enabled, busy, toggle, globalOff = false }) {
    return /* @__PURE__ */ React.createElement(
      "button",
      {
        type: "button",
        role: "switch",
        className: "fd-toggle fd-room-switch",
        "aria-label": label,
        "aria-checked": enabled,
        disabled: busy,
        onClick: toggle,
        title: globalOff ? "表情总开关已关闭，当前选择将在全局开启后生效" : "仅控制当前会话"
      },
      /* @__PURE__ */ React.createElement("span", null, enabled ? "已开启" : "已关闭", /* @__PURE__ */ React.createElement("span", null, "（会话独立）")),
      /* @__PURE__ */ React.createElement("i", null)
    );
  }
  function StickerSwitch({ info, globalOff }) {
    const [enabled, setEnabled] = useState(!info.stickerOff);
    const [busy, wait] = useState(false);
    async function toggle() {
      wait(true);
      try {
        const next = await info.api("roomFeature", { bot: info.bot, target: info.target, feature: "stickers", enabled: !enabled });
        setEnabled(next);
        info.updateTools({ stickerOff: !next });
      } catch (error) {
        info.notify(error.message);
      } finally {
        wait(false);
      }
    }
    return /* @__PURE__ */ React.createElement(RoomSwitch, { label: "本会话表情开关", enabled, busy, toggle, globalOff });
  }
  function Compose({ parserOff, voiceOff, drawOff, stickerOff, globalOff, updateTools, api, bot, target, choose, notify, refresh, hint, count, Smile, blocked }) {
    const key = bot + ":" + target;
    const [text, setText] = useState(() => drafts.get(key)?.text || "");
    const [busy, setBusy] = useState(!!drafts.get(key)?.busy);
    const box = useRef();
    const update = (value) => {
      if (value) drafts.set(key, { text: value });
      else drafts.delete(key);
      setText(value);
    };
    async function send() {
      if (!text.trim() || drafts.get(key)?.busy || blocked) return;
      const state = { text, busy: true };
      drafts.set(key, state);
      setBusy(true);
      try {
        await api("sendQQ", { bot, target, text });
        if (drafts.get(key) === state) drafts.delete(key);
        if (box.current) refresh();
      } catch (e) {
        state.busy = false;
        notify(e.message);
      } finally {
        window.dispatchEvent(new CustomEvent("fish-qq-sent", { detail: key }));
      }
    }
    useEffect(() => {
      function end(ev) {
        if (ev.detail !== key) return;
        setText(drafts.get(key)?.text || "");
        setBusy(false);
        box.current?.focus({ preventScroll: true });
      }
      window.addEventListener("fish-qq-sent", end);
      return () => window.removeEventListener("fish-qq-sent", end);
    }, [key]);
    return /* @__PURE__ */ React.createElement("div", { className: "fd-compose" }, /* @__PURE__ */ React.createElement("div", { className: "fd-bar" }, /* @__PURE__ */ React.createElement(
      "button",
      {
        type: "button",
        "data-fd-tool": "stickers",
        "aria-label": "表情包",
        style: globalOff || stickerOff ? { color: "#a3aab4" } : void 0,
        title: globalOff ? "表情总开关已关闭" : stickerOff ? "本会话表情已关闭，点击设置" : hint || "表情包 · " + count + " 张可用",
        onClick: () => choose({ stickers: true, roomTools: { bot, target, api, notify, stickerOff, updateTools } })
      },
      /* @__PURE__ */ React.createElement(Smile, { size: 20 }),
      !globalOff && !stickerOff && hint && /* @__PURE__ */ React.createElement("i", null)
    ), /* @__PURE__ */ React.createElement(
      "button",
      {
        type: "button",
        "data-fd-tool": "drawing",
        "aria-label": "生图管理",
        title: drawOff ? "本会话生图已关闭，点击设置" : "生图管理",
        style: drawOff ? { color: "#a3aab4" } : void 0,
        onClick: () => choose({ drawing: true, roomTools: { bot, target, updateTools } })
      },
      /* @__PURE__ */ React.createElement(Picture, { size: 21 })
    ), /* @__PURE__ */ React.createElement(
      "button",
      {
        type: "button",
        "data-fd-tool": "voice",
        "aria-label": "语音配置",
        title: voiceOff ? "本会话语音已关闭，点击设置" : "语音配置",
        style: voiceOff ? { color: "#a3aab4" } : void 0,
        onClick: () => choose({ voice: { bot, target, text, blocked, refresh, updateVoice: (value) => updateTools({ voiceOff: !value }) } })
      },
      /* @__PURE__ */ React.createElement(Mic, null)
    ), /* @__PURE__ */ React.createElement(
      "button",
      {
        type: "button",
        "data-fd-tool": "parser",
        "aria-label": "万能解析",
        title: parserOff ? "本会话解析已关闭，点击设置" : "万能解析",
        style: parserOff ? { color: "#a3aab4" } : void 0,
        onClick: () => choose({ parser: { bot, target, parserOff, updateTools } })
      },
      /* @__PURE__ */ React.createElement(ParserFolder, null)
    )), /* @__PURE__ */ React.createElement(
      "textarea",
      {
        ref: box,
        "aria-label": "QQ 消息",
        value: text,
        readOnly: busy,
        disabled: blocked,
        maxLength: 1800,
        placeholder: blocked ? "当前会话已禁言" : "输入消息…",
        onChange: (e) => update(e.target.value),
        onKeyDown: (e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && e.keyCode !== 229) {
            e.preventDefault();
            send();
          }
        }
      }
    ), /* @__PURE__ */ React.createElement("div", { className: "fd-send" }, /* @__PURE__ */ React.createElement("span", null, "Enter 发送 · Shift + Enter 换行"), /* @__PURE__ */ React.createElement(
      "button",
      {
        type: "button",
        className: "pf-btn primary",
        disabled: busy || !text.trim() || blocked,
        onClick: send
      },
      busy ? "发送中" : "发送"
    )));
  }
  var providers = { ark: "火山方舟", google: "Google", openai: "OpenAI", codex: "Codex CLI" };
  var family = { ark: "Seedream", google: "Nano Banana", openai: "GPT Image" };
  // A reference ID is immutable (AUTOINCREMENT). Editing changes labels only.
const refPreviews = new Map()
function pruneRefPreviews(refs) {
  const ids = new Set(refs.map(row => row.id))
  for (const id of refPreviews.keys()) if (!ids.has(id)) refPreviews.delete(id)
}
function loadRefPreview(api, id) {
  const cached = refPreviews.get(id)
  if (cached) return cached.pending || Promise.resolve(cached.src)
  const entry = {}
  refPreviews.set(id, entry)
  entry.pending = api('drawThumb', {id, preview:true}).then(src => {
    entry.pending = null
    entry.src = src
    // Bound fallback originals when the thumbnail encoder is unavailable.
    let size = 0
    for (const item of refPreviews.values()) size += item.src?.length || 0
    for (const [key, item] of refPreviews) {
      if (size <= 24 * 1024 * 1024) break
      if (item.src) {
        size -= item.src.length
        refPreviews.delete(key)
      }
    }
    return src
  }).catch(error => {
    if (refPreviews.get(id) === entry) refPreviews.delete(id)
    throw error
  })
  return entry.pending
}
function Thumb({ api, row }) {
  const [loaded, set] = useState(null)
  const src = row.data || (loaded?.id === row.id ? loaded.src : refPreviews.get(row.id)?.src)
  const marker = useRef();
    useEffect(() => {
      let valid = true;
      if (src || !marker.current) return;
      const watch = new IntersectionObserver(([entry]) => {
        if (!entry.isIntersecting) return;
        watch.disconnect();
        loadRefPreview(api, row.id).then(url => valid && set({id:row.id,src:url})).catch(() => {
        });
      });
      watch.observe(marker.current);
      return () => {
        valid = false;
        watch.disconnect();
      };
    }, [api, row.id, src]);
    return src ? /* @__PURE__ */ React.createElement("img", { src, alt: row.who || "人设预览" }) : /* @__PURE__ */ React.createElement("span", { ref: marker }, /* @__PURE__ */ React.createElement(Picture, null));
  }
  var refFields = [
    ["who", "人物名", "例如 DeepSeek、大肥鱼"],
    ["outfit", "服装名", "例如 常服、女仆装"],
    ["details", "细节", "例如 异色瞳、左眼下有泪痣"]
  ];
  function splitTags(value) {
    const unique = /* @__PURE__ */ new Map();
    for (const part of value.split(/[、\r\n]/)) {
      const word = part.trim();
      const key = word.normalize("NFKC").toLowerCase();
      if (word && !unique.has(key)) unique.set(key, word);
    }
    return [...unique.values()];
  }
  var nameKey = (word) => word.normalize("NFKC").toLowerCase();
  function registeredPeople(refs, editingId) {
    const byName = /* @__PURE__ */ new Map();
    for (const row of refs) {
      if (row.id === editingId) continue;
      const names = splitTags(row.who);
      const matches = new Set(names.map((name) => byName.get(nameKey(name))).filter(Boolean));
      const rows = [...matches].flatMap((person2) => person2.rows).concat(row);
      const aliases = splitTags(rows.map((item) => item.who).join("、"));
      const person = { rows, aliases };
      for (const alias of aliases) byName.set(nameKey(alias), person);
    }
    return [...new Set(byName.values())].map(({ rows, aliases }) => {
      const sets = aliases.join("、").length <= 48 ? [aliases] : rows.map((row) => splitTags(row.who));
      return {
        row: rows.find((row) => row.self) || rows[0],
        variants: sets.map((names) => ({ names, keys: names.map(nameKey) }))
      };
    });
  }
  function matchingPeople(people, words, text) {
    const terms = nameKey(text).split(/[\s,、]+/).filter(Boolean);
    const selected = words.map(nameKey);
    const options = [];
    for (const { row, variants } of people) {
      let best;
      for (const { names, keys } of variants) {
        if (selected.length >= keys.length || !selected.every((word) => keys.includes(word))) continue;
        const scores = terms.map(
          (term) => Math.max(...keys.map((key) => key === term ? 3 : key.startsWith(term) ? 2 : key.includes(term) ? 1 : 0))
        );
        if (scores.includes(0)) continue;
        const score = scores.reduce((a, b) => a + b, 0);
        if (!best || score > best.score) best = { row, names, score };
      }
      if (best) options.push(best);
    }
    return options.sort((a, b) => b.score - a.score).slice(0, 3);
  }
  function RefTags({ name, label, example, value, change, refs, editingId, api }) {
    const input = useRef();
    const [words, setWords] = useState(() => splitTags(value));
    const [text, setText] = useState("");
    const people = React.useMemo(() => refs ? registeredPeople(refs, editingId) : [], [refs, editingId]);
    const [open, setOpen] = useState(false);
    const [cursor, move] = useState(-1);
    const options = people.length ? matchingPeople(people, words, text) : [];
    const visible = open && options.length > 0;
    const listId = "fd-person-options";
    function toggle(show) {
      setOpen(show);
      move(-1);
    }
    function choose(option) {
      update(option.names);
      toggle(false);
      input.current.focus();
    }
    function update(items, draft = "") {
      setWords(items);
      setText(draft);
      change(splitTags([...items, draft].join("、")).join("、"));
    }
    function type(next, composing) {
      if (people.length) toggle(!composing && !!next.trim());
      if (composing || !/[、\r\n]/.test(next)) return update(words, next);
      const parts = next.split(/[、\r\n]/);
      const tail = parts.pop();
      update(splitTags([...words, ...parts].join("、")), tail);
    }
    const commit = () => update(splitTags([...words, text].join("、")));
    return /* @__PURE__ */ React.createElement("div", { className: people.length ? "fd-control fish-listen fq-qq-search fd-person" : "fd-control fish-listen" }, /* @__PURE__ */ React.createElement("label", { htmlFor: "fd-ref-" + name }, label), /* @__PURE__ */ React.createElement(
      "div",
      {
        className: "fl-chips",
        "data-suggestions": options.length || void 0,
        onMouseDown: (e) => {
          if (people.length && e.target === e.currentTarget) e.preventDefault();
        },
        onClick: (e) => {
          if (e.target === e.currentTarget) {
            input.current.focus();
            if (people.length) toggle(!visible);
          } else if (people.length && e.target === input.current) toggle(true);
        }
      },
      words.map((word) => /* @__PURE__ */ React.createElement(
        "button",
        {
          type: "button",
          key: word,
          "aria-label": "删除" + label + " " + word,
          onMouseDown: (e) => e.preventDefault(),
          onClick: () => {
            toggle(false);
            update(
              words.filter((w) => w !== word),
              text
            );
            input.current.focus();
          }
        },
        word,
        " ×"
      )),
      /* @__PURE__ */ React.createElement(
        "input",
        {
          ref: input,
          id: "fd-ref-" + name,
          autoFocus: name === "who",
          autoComplete: "off",
          ...people.length ? {
            role: "combobox",
            "aria-autocomplete": "list",
            "aria-expanded": visible,
            "aria-controls": listId,
            "aria-activedescendant": visible && options[cursor] ? listId + "-" + cursor : void 0
          } : {},
          placeholder: words.length ? "继续添加" : people.length ? "输入新名字或搜索已登记人物" : example,
          value: text,
          onChange: (e) => type(e.target.value, e.nativeEvent.isComposing),
          onCompositionEnd: (e) => type(e.currentTarget.value, false),
          onPaste: (e) => {
            const pasted = e.clipboardData.getData("text/plain");
            if (!text && /[、\r\n]/.test(pasted)) {
              e.preventDefault();
              update(splitTags([...words, pasted].join("、")));
            }
          },
          onBlur: () => {
            toggle(false);
            if (text) commit();
          },
          onKeyDown: (e) => {
            if (e.nativeEvent.isComposing || e.keyCode === 229) return;
            if (options.length && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
              e.preventDefault();
              e.stopPropagation();
              setOpen(true);
              const n = options.length;
              move(e.key === "ArrowDown" ? (cursor + 1) % n : cursor <= 0 ? n - 1 : cursor - 1);
            } else if (visible && e.key === "Escape") {
              e.preventDefault();
              e.stopPropagation();
              toggle(false);
            } else if (e.key === "Enter") {
              e.preventDefault();
              e.stopPropagation();
              if (visible && options[cursor]) return choose(options[cursor]);
              toggle(false);
              commit();
            } else if (e.key === "Backspace" && !text && words.length) {
              e.preventDefault();
              toggle(false);
              update(words.slice(0, -1), words.at(-1));
            }
          }
        }
      )
    ), !!people.length && /* @__PURE__ */ React.createElement("div", { id: listId, className: "fq-qq-list", role: "listbox", "aria-label": "已登记人物", hidden: !visible }, visible && options.map((option, index) => /* @__PURE__ */ React.createElement(
      "button",
      {
        key: option.row.id,
        id: listId + "-" + index,
        type: "button",
        role: "option",
        tabIndex: -1,
        "aria-selected": cursor === index,
        "aria-label": option.names.join("、"),
        title: option.names.join("、"),
        onMouseDown: (e) => e.preventDefault(),
        onClick: () => choose(option)
      },
      /* @__PURE__ */ React.createElement("span", { className: "fd-person-preview", "aria-hidden": "true" }, /* @__PURE__ */ React.createElement(Thumb, { api, row: option.row })),
      /* @__PURE__ */ React.createElement("span", { className: "fq-qq-name" }, option.names[0]),
      /* @__PURE__ */ React.createElement("span", { className: "fd-person-alias" }, option.names.slice(1).join("、"))
    ))), name === "details" && /* @__PURE__ */ React.createElement("small", null, "填写生图模型容易忽略的人物细节。"));
  }
  function HistoryImage({ api, row, small = false, loaded }) {
    const [src, set] = useState("");
    const [failed, fail] = useState(false);
    const [zoom, expand] = useState(false);
    useEffect(() => {
      if (!row.hasImage) return;
      let current = true;
      api("drawHistoryImage", { id: row.id, small }).then((url) => { if(current){ set(url); loaded?.(url); } }).catch(() => current && fail(true));
      return () => {
        current = false;
      };
    }, [row.id, small]);
    if (!row.hasImage || failed) return /* @__PURE__ */ React.createElement("small", null, failed ? "图片加载失败" : "旧图已过期");
    if (!src) return /* @__PURE__ */ React.createElement(Picture, { size: 24 });
    const img = /* @__PURE__ */ React.createElement("img", { src, alt: small ? "生图缩略图" : row.legacy ? "旧图预览" : "生图原图" });
    return small ? img : /* @__PURE__ */ React.createElement(
      "button",
      {
        type: "button",
        className: "fd-original",
        "aria-label": zoom ? "缩小图片" : "放大图片",
        "aria-pressed": zoom,
        onClick: () => expand(!zoom)
      },
      img
    );
  }
  function HistoryPrompt({ title, text }) {
    const [hint, set] = useState("");
    useEffect(() => {
      if (hint) {
        const timer = setTimeout(() => set(""), 1800);
        return () => clearTimeout(timer);
      }
    }, [hint]);
    async function copy() {
      try {
        await navigator.clipboard.writeText(text);
        set("已复制");
      } catch {
        set("请选中文字复制");
      }
    }
    return /* @__PURE__ */ React.createElement("div", { className: "fd-prompt" }, /* @__PURE__ */ React.createElement("div", { className: "fd-hline" }, /* @__PURE__ */ React.createElement("strong", null, title), /* @__PURE__ */ React.createElement("button", { type: "button", "aria-label": "复制" + title, onClick: copy }, hint || "复制")), /* @__PURE__ */ React.createElement("div", null, text));
  }
  function HistoryViewer({ api, initial, item, query, close }) {
    const h=React.createElement, ref=useRef(null);
    const [data,set]=useState(initial), [row,select]=useState(item);
    const [src,loaded]=useState(""), [confirm,ask]=useState(false);
    const [busy,lock]=useState(false), [error,warn]=useState("");
    const index=data.rows.findIndex(r=>r.id===row.id), number=data.page*9+index+1;
    React.useLayoutEffect(()=>{
      const dialog=ref.current;
      dialog.showModal();
      return ()=>dialog.close();
    },[]);
    React.useLayoutEffect(()=>{
      window.addEventListener("keydown",key,true);
      return ()=>window.removeEventListener("keydown",key,true);
    });
    function bounce(node){
      if(matchMedia("(prefers-reduced-motion: reduce)").matches)return;
      return node.animate([{scale:"1"},{scale:"0.76",offset:.25},{scale:"1.16",offset:.55},{scale:"0.96",offset:.8},{scale:"1"}],{duration:290,easing:"ease-out"}).finished.catch(()=>{});
    }
    async function decide(ev,yes){
      lock(true);
      await bounce(ev.currentTarget);
      if(yes)await remove();
      else { ask(false);lock(false); }
    }
    async function dismiss(removed){
      const dialog=ref.current;
      if(!dialog||dialog.classList.contains("fd-closing"))return;
      lock(true);
      dialog.classList.add("fd-closing");
      await Promise.allSettled(dialog.getAnimations().filter(a=>a.animationName==="fq-stickers-out").map(a=>a.finished));
      if(dialog.isConnected)close(data.page,removed);
    }
    function exit(){if(!busy)dismiss(false)}
    async function move(delta){
      if(busy||number+delta<1||number+delta>data.total)return;
      ask(false);warn("");
      try{
        let next=data.rows[index+delta];
        if(!next){
          lock(true);
          const result=await api("drawHistory",{query,page:data.page+delta});
          next=result.rows.at(delta>0?0:-1);
          if(!next||result.page!==data.page+delta)throw Error("历史记录已变化，请刷新后重试");
          set(result);
        }
        loaded("");select(next);
      }catch(err){warn(err.message)}finally{lock(false)}
    }
    async function remove(){
      lock(true);
      try{await api("drawHistoryDelete",{id:row.id});dismiss(true)}
      catch(err){warn(err.message);lock(false)}
    }
    function key(ev){
      if(ev.isComposing)return;
      if(!["ArrowLeft","ArrowRight","Escape"].includes(ev.key))return;
      ev.preventDefault();ev.stopPropagation();
      if(ev.key==="Escape")return busy?undefined:confirm?ask(false):exit();
      move(ev.key==="ArrowLeft"?-1:1);
    }
    const ext=src.match(/^data:image\/([a-z0-9]+)/i)?.[1]||"png";
    const saveLabel=row.legacy?"保存预览图":"保存到本地";
    const name="生图-"+row.id+(row.legacy?"-预览":"")+"."+(ext==="jpeg"?"jpg":ext);
    const btn=(title,action,disabled=false,cls="")=>h("button",{type:"button",onClick:action,disabled,className:cls},title);
    return h("dialog",{ref,className:"fd-viewer","aria-label":"生图查看器",
      onCancel:ev=>{ev.preventDefault();ev.stopPropagation();exit()},
      onClick:ev=>{ev.stopPropagation();if(ev.target===ref.current)exit()}},
      h("div",{className:"fd-view-shell"},
        h("div",{className:"fd-view-bar"},
          h("strong",null,"生图历史"),
          h("button",{type:"button","aria-label":"关闭查看器",disabled:busy,onClick:exit},"×")),
        h("div",{className:"fd-view-stage"},
          h(HistoryImage,{key:row.id,row,api,loaded}),
          h("div",{className:"fd-view-controls",role:"group","aria-label":"切换图片"},
          btn("‹ 上一张",()=>move(-1),busy||number===1),
          h("span",{"aria-live":"polite"},number+" / "+data.total),
          btn("下一张 ›",()=>move(1),busy||number===data.total)),
          h("div",{className:"fd-view-actions"},
          h("a",{className:"fd-view-save",href:src||undefined,download:name,"aria-disabled":!src,"aria-label":saveLabel,title:saveLabel},
            h("svg",{width:21,height:21,viewBox:"0 0 24 24",fill:"none",stroke:"currentColor",strokeWidth:2,strokeLinecap:"round",strokeLinejoin:"round","aria-hidden":true},
              h("path",{d:"M12 3v12m-5-5 5 5 5-5M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"}))),
          h("button",{type:"button",className:"fd-view-trash",title:"删除图片","aria-label":"删除图片","aria-expanded":confirm==="trash",disabled:busy,onClick:ev=>{bounce(ev.currentTarget);ask(confirm==="trash"?false:"trash")}},
            h("svg",{width:21,height:21,viewBox:"0 0 24 24",fill:"none",stroke:"currentColor",strokeWidth:2,strokeLinecap:"round",strokeLinejoin:"round","aria-hidden":true},
              h("path",{d:"M3 6h18M9 6V3h6v3M5 6l1 13a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2l1-13M10 10v7m4-7v7"}))),
          h("div",{className:"fd-trash-confirm",role:"group","aria-label":"删除确认","aria-hidden":confirm!=="trash"},
            ["确认删除","取消"].map((label,i)=>h("button",{key:label,type:"button",disabled:busy||confirm!=="trash",title:label,"aria-label":label,onClick:ev=>decide(ev,i===0)},
              h("svg",{width:17,height:17,viewBox:"0 0 24 24",fill:"none",stroke:"currentColor",strokeWidth:2.6,strokeLinecap:"round",strokeLinejoin:"round","aria-hidden":true},
                h("path",{d:i?"M6 6l12 12M18 6L6 18":"M4 12l5 5L20 6"}))))))),
        h("aside",{className:"fd-history-detail",key:row.id},
          h("strong",null,row.kind+" · 生成于 "+new Date(row.ts).toLocaleString("zh-CN")),
          row.kind==="测试" ? h("small",null,"测试生图 · 不发送到 QQ") :
            h("div",{style:{display:"grid",gap:5,overflowWrap:"anywhere"}},
              h("b",null,row.destination||"未找到对应会话"),
              h("span",null,row.sentAt?"图片发送于 "+new Date(row.sentAt).toLocaleString("zh-CN") : row.sendError || "未查到图片发送回执")),
          h("small",null,[providers[row.provider],row.model,row.refs&&"人设图 "+row.refs].filter(Boolean).join(" · ")),
          !!row.legacy&&h("small",null,"旧记录仅保留聊天预览和可找回的画面描述。"),
          row.description&&row.description!==row.prompt&&h(HistoryPrompt,{title:"画面描述",text:row.description}),
          row.prompt&&h(HistoryPrompt,{title:"完整提示词",text:row.prompt}),
          !row.description&&!row.prompt&&h("small",null,"这条旧记录没有保留提示词。"),
          error&&h("p",{role:"alert",className:"fd-red"},error),
          h("div",{className:"fd-hline"},confirm===true?btn("取消",()=>ask(false),busy):null,
            btn(confirm===true?"确认删除":"删除",confirm===true?remove:()=>ask(true),busy,"fd-red")))));
  }
  function DrawHistory({ api }) {
    const [query, search] = useState("");
    const [page, go] = useState(0);
    const [reload, bump] = useState(0);
    const [data, set] = useState(null);
    const [row, select] = useState(null);
    const [error, warn] = useState("");
    const top = useRef();
    useEffect(() => {
      let current = true;
      const timer = setTimeout(
        async () => {
          try {
            const result = await api("drawHistory", { query, page });
            if (current) {
              set(result);
              warn("");
            }
          } catch (e) {
            if (current) warn(e.message);
          }
        },
        query ? 200 : 0
      );
      return () => {
        current = false;
        clearTimeout(timer);
      };
    }, [page, query, reload]);
    React.useLayoutEffect(() => {
      const scroller = top.current.closest(".fd-scroll");
      scroller.scrollTop = 0;
    }, [data]);
    function refreshViewer(index,removed){
      select(null);
      if(removed||index!==data.page)refresh(index);
    }
    function refresh(index) {
      go(index);
      bump((x) => x + 1);
    }
    const time = (item) => new Date(item.ts).toLocaleString("zh-CN", {
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit"
    });
    return /* @__PURE__ */ React.createElement("div", { className: "fd-history", ref: top }, error && /* @__PURE__ */ React.createElement("p", { className: "fd-red", role: "alert" }, error), row && React.createElement(HistoryViewer,{api,initial:data,item:row,query,close:refreshViewer}), /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("div", { className: "fd-hline" }, /* @__PURE__ */ React.createElement(
      "input",
      {
        type: "search",
        maxLength: 160,
        "aria-label": "搜索生图历史",
        placeholder: "搜索提示词、类型或模型",
        value: query,
        onChange: (e) => {
          search(e.target.value);
          refresh(0);
        }
      }
    ), /* @__PURE__ */ React.createElement("button", { type: "button", className: "pf-btn", onClick: () => refresh(0) }, "刷新")), data?.total > 0 ? /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("div", { className: "fd-hline" }, /* @__PURE__ */ React.createElement("small", null, "共 ", data.total, " 张 · 最近生成在前"), React.createElement("div", { role: "group", className: "fd-pager", "aria-label": "生图历史翻页" },
      React.createElement("button", { type: "button", "aria-label": "上一页", disabled: !data.page, onClick: () => refresh(data.page - 1) }, "‹"),
      React.createElement("span", { "aria-live": "polite" }, data.page + 1, " / ", data.pages),
      React.createElement("button", { type: "button", "aria-label": "下一页", disabled: data.page + 1 >= data.pages, onClick: () => refresh(data.page + 1) }, "›")
    )), /* @__PURE__ */ React.createElement("div", { className: "fd-gallery", key: data.page }, data.rows.map((item) => /* @__PURE__ */ React.createElement(
      "button",
      {
        type: "button",
        className: "fd-tile",
        key: item.id,
        onClick: () => select(item),
        title: item.description || item.kind
      },
      /* @__PURE__ */ React.createElement("span", null, /* @__PURE__ */ React.createElement(HistoryImage, { api, row: item, small: true }), /* @__PURE__ */ React.createElement("b", null, item.kind)),
      /* @__PURE__ */ React.createElement("strong", null, item.description || "未保留提示词"),
      /* @__PURE__ */ React.createElement("small", null, time(item))
    )))) : !error && /* @__PURE__ */ React.createElement("div", { className: "fd-no-history" }, /* @__PURE__ */ React.createElement(Picture, { size: 32 }), /* @__PURE__ */ React.createElement("p", null, !data ? "正在读取…" : query ? "没有找到匹配的图片" : "还没有生图记录"))));
  }
  function Studio({ api, info, Select, close, guard, useGuard, Close, Save }) {
    const origin = useToolOrigin("drawing");
    const [data, set] = useState(null), [form, change] = useState(null), [busy, wait] = useState(""), [page, tab] = useState("refs");
    const [edit, editing] = useState(null), [removing, remove] = useState(0);
    const dirty = !!form && (form.enabled !== data.enabled || form.styleEnabled !== data.styleEnabled || form.stylePrompt.trim() !== data.stylePrompt || form.daily === "" || Number(form.daily) !== data.daily || Object.keys(form.profiles).some((id) => {
      const next = form.profiles[id];
      const saved = data.profiles[id];
      return form.enabledProviders.includes(id) !== data.enabledProviders.includes(id) || next.base.trim().replace(/\/+$/, "") !== saved.base.trim().replace(/\/+$/, "") || next.model.trim() !== saved.model.trim() || !!next.key?.trim();
    }));
    const savedRef = edit && data.refs.find((row) => row.id === edit.id);
    const refDirty = !!edit && (!savedRef || !!edit.self !== !!savedRef.self || refFields.some(([name]) => edit[name] !== savedRef[name]));
    const result = useRef();
    const [catalogs, setCatalogs] = useState({}), [manual, setManual] = useState(false), [preview, show] = useState(""), [testId, pick] = useState(""), [error, warn] = useState(""), [msg, say] = useState("");
    useEffect(() => {
      if (preview) result.current?.scrollIntoView({ block: "nearest" });
    }, [preview]);
    const upload = useRef();
    const provider = form?.provider, cfg = form?.profiles[provider];
    const plan = isArkPlan(provider, cfg?.base);
    const models = plan ? planModels : catalogs[provider]?.base === cfg?.base ? catalogs[provider]?.items || [] : [];
    const styleParams = () => ({ styleEnabled: form.styleEnabled, stylePrompt: form.stylePrompt });
    const params = () => ({ ...cfg, provider });
    const chooseTab = (id) => {
      change({ ...form, provider: id });
      setManual(false);
      show("");
      warn("");
      say("");
    };
    const toggleProvider = (id) => {
      const current = form.enabledProviders;
      const adding = !current.includes(id);
      update({
        enabledProviders: adding ? [...current, id] : current.filter((x) => x !== id),
        ...adding ? { provider: id } : {}
      });
      if (adding) {
        setManual(false);
        show("");
      }
    };
    const update = (p) => {
      change({ ...form, ...p });
      warn("");
      say("");
    };
    const field = (p) => {
      update({ profiles: { ...form.profiles, [provider]: { ...cfg, ...p } } });
      show("");
      if ("base" in p || "key" in p) setCatalogs({ ...catalogs, [provider]: void 0 });
    };
    const room = { bot: info.bot, target: info.target };
    function apply(s) {
      pruneRefPreviews(s.refs)
      info.updateTools({ drawOff: !s.enabled });
      set(s);
      change(s);
    }
    async function run(label, fn) {
      if (busy) return false;
      wait(label);
      warn("");
      say("");
      try {
        await fn();
        return true;
      } catch (e) {
        warn(e.message);
        return false;
      } finally {
        wait("");
      }
    }
    useEffect(() => {
      run("读取", async () => apply(await api("drawStatus", room)));
    }, []);
    const save = () => run("保存", async () => {
      if (refDirty) {
        set(await api("drawRef", { ...edit, ...room }));
        editing(null);
        if (!dirty) return;
      }
      if (form.daily === "") throw Error("请填写每天的自拍数量");
      apply(
        await api("drawSave", {
          ...room,
          provider,
          profiles: form.profiles,
          enabledProviders: form.enabledProviders,
          enabled: form.enabled,
          daily: Number(form.daily),
          ...styleParams()
        })
      );
      say("生图设置已保存");
    });
    useGuard(guard, "生图设置", dirty || refDirty, !!busy, save);
    function chooseFile(e) {
      const file = e.target.files[0];
      e.target.value = "";
      if (!file) return;
      run("读取图片", async () => {
        if (file.size > 12 * 1024 * 1024) throw Error("单张人设图不能超过 12 MB");
        const data2 = await new Promise((ok, fail) => {
          const reader = new FileReader();
          reader.onload = () => ok(reader.result);
          reader.onerror = () => fail(Error("无法读取图片"));
          reader.readAsDataURL(file);
        });
        editing({ data: data2, who: "", outfit: "", details: "" });
        remove(0);
      });
    }
    const saveRef = () => run("人设", async () => {
      set(await api("drawRef", { ...edit, ...room }));
      editing(null);
      say("人设图已保存");
    });
    const removeRef = (id) => run("移除", async () => {
      set(await api("drawRemove", { id, ...room }));
      refPreviews.delete(id)
      remove(0);
      if (Number(testId) === id) pick("");
    });
    const checkLogin = () => run("登录", async () => {
      await api("drawModels", { provider: "codex" });
      say("已检测到 Codex CLI，ChatGPT 账号已登录");
    });
    const fetchModels = () => run("获取模型", async () => {
      if (plan) return say("plan计划不支持模型获取，请直接选择列表模型");
      const items = await api("drawModels", params());
      setCatalogs({ ...catalogs, [provider]: { base: cfg.base, items } });
      if (!items.length) throw Error("接口未列出生图模型，可直接填写模型 ID");
      setManual(false);
      if (!cfg.model) field({ model: items[0] });
      say("已获取 " + items.length + " 个生图模型");
    });
    const test = () => run("测试", async () => {
      show("");
      show(await api("drawTest", { ...params(), ...styleParams(), id: Number(testId) }));
      say("测试成功，图片已加入生图历史");
    });
    return /* @__PURE__ */ React.createElement(
      "section",
      {
        ref: origin,
        className: "fq-popup fq-stickers fd-studio",
        role: "dialog",
        "aria-label": "生图管理",
        onClick: (e) => e.stopPropagation()
      },
      /* @__PURE__ */ React.createElement("header", { className: "fq-stk-head" }, /* @__PURE__ */ React.createElement("div", { className: "fq-stk-deco", "aria-hidden": "true" }, Array.from({ length: 6 }, (_, i) => /* @__PURE__ */ React.createElement("span", { key: i }))), /* @__PURE__ */ React.createElement("div", { className: "fq-stk-id" }, /* @__PURE__ */ React.createElement("div", { className: "fq-stk-emblem" }, /* @__PURE__ */ React.createElement(Picture, { size: 21 })), /* @__PURE__ */ React.createElement("div", { className: "fq-stk-titles" }, /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("b", null, "生图管理")), /* @__PURE__ */ React.createElement("span", null, form ? "已选 " + form.enabledProviders.length + " 个接口 · 本会话今日已发 " + data.sent + " 张自拍" : "给肥鱼准备人设和画笔"))), /* @__PURE__ */ React.createElement("div", { className: "fq-stk-tools fd-tools" }, form && /* @__PURE__ */ React.createElement(
        RoomSwitch,
        {
          label: "启用生图",
          enabled: form.enabled,
          busy: !!busy,
          toggle: () => {
            if (dirty) return update({ enabled: !form.enabled });
            run("保存", async () => {
              const enabled = await api("roomFeature", { ...room, feature: "drawing", enabled: !form.enabled });
              set({ ...data, enabled });
              change({ ...form, enabled });
              info.updateTools({ drawOff: !enabled });
            });
          }
        }
      ), /* @__PURE__ */ React.createElement("button", { className: "fq-stk-close", "aria-label": "关闭生图管理", disabled: !!busy, onClick: close }, /* @__PURE__ */ React.createElement(Close, { size: 17 })))),
      form && /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("div", { className: "fq-scopes fd-tabs" }, [
        ["refs", "人设图 · " + data.refs.length],
        ["api", "生图接口"],
        ["style", "默认画风"],
        ["history", "生图历史"]
      ].map(([id, name]) => /* @__PURE__ */ React.createElement(
        "button",
        {
          key: id,
          "aria-pressed": page === id,
          onClick: () => {
            tab(id);
            warn("");
            say("");
          },
          disabled: !!busy || !!edit
        },
        name
      ))), /* @__PURE__ */ React.createElement("div", { className: "fq-stk-body fd-scroll" }, /* @__PURE__ */ React.createElement("fieldset", { disabled: !!busy }, page === "history" ? /* @__PURE__ */ React.createElement(DrawHistory, { api }) : page === "style" ? /* @__PURE__ */ React.createElement("div", { className: "fd-style" }, /* @__PURE__ */ React.createElement("div", { className: "fd-hline" }, /* @__PURE__ */ React.createElement("b", null, "画风提示词"), /* @__PURE__ */ React.createElement(
        "button",
        {
          type: "button",
          className: "fd-toggle",
          role: "switch",
          "aria-label": "启用默认画风",
          "aria-checked": form.styleEnabled,
          onClick: () => {
            update({ styleEnabled: !form.styleEnabled });
            show("");
          }
        },
        form.styleEnabled ? "已开启" : "已关闭",
        /* @__PURE__ */ React.createElement("i", null)
      )), /* @__PURE__ */ React.createElement("p", null, form.styleEnabled ? "聊天生图和自拍都会附上这段画风。可先在「生图接口」测试效果。" : "已暂停附加画风，保留下面的提示词。"), /* @__PURE__ */ React.createElement(
        "textarea",
        {
          "aria-label": "画风提示词",
          placeholder: "描述你喜欢的画风、色彩和光影…",
          maxLength: data.styleLimit,
          value: form.stylePrompt,
          onChange: (e) => {
            update({ stylePrompt: e.target.value });
            show("");
          }
        }
      ), /* @__PURE__ */ React.createElement("div", { className: "fd-hline" }, /* @__PURE__ */ React.createElement("small", null, form.stylePrompt.length, " / ", data.styleLimit), /* @__PURE__ */ React.createElement(
        "button",
        {
          type: "button",
          disabled: form.stylePrompt === data.defaultStyle,
          onClick: () => {
            update({ stylePrompt: data.defaultStyle });
            show("");
          }
        },
        "恢复默认"
      ))) : page === "refs" ? /* @__PURE__ */ React.createElement(React.Fragment, null, edit ? /* @__PURE__ */ React.createElement("div", { className: "fd-edit" }, /* @__PURE__ */ React.createElement(Thumb, { key: edit.id || 0, row: edit, api }), /* @__PURE__ */ React.createElement("div", null, refFields.map(([name, label, example]) => /* @__PURE__ */ React.createElement(
        RefTags,
        {
          key: name,
          name,
          label,
          example,
          value: edit[name] || "",
          refs: name === "who" ? data.refs : void 0,
          editingId: edit.id,
          api,
          change: (value) => editing((current) => ({ ...current, [name]: value }))
        }
      )), /* @__PURE__ */ React.createElement("div", { className: "fd-self" }, /* @__PURE__ */ React.createElement("small", null, edit.self && data.refs.some((r) => r.self && r.id !== edit.id) ? "保存后替换当前自设" : "识图对照本人，自拍优先参考"), /* @__PURE__ */ React.createElement(
        "button",
        {
          type: "button",
          className: "fd-toggle",
          role: "switch",
          "aria-label": "自设",
          "aria-checked": !!edit.self,
          onClick: () => editing({ ...edit, self: !edit.self })
        },
        "自设",
        /* @__PURE__ */ React.createElement("i", null)
      )))) : /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement(
        "input",
        {
          type: "file",
          hidden: true,
          accept: "image/jpeg,image/png,image/webp",
          ref: upload,
          onChange: chooseFile
        }
      ), /* @__PURE__ */ React.createElement("button", { className: "fd-upload", onClick: () => upload.current.click() }, /* @__PURE__ */ React.createElement(Picture, { size: 25 }), /* @__PURE__ */ React.createElement("b", null, "上传人设图"), /* @__PURE__ */ React.createElement("small", null, "推荐上传正面、侧面、背面三视图")), /* @__PURE__ */ React.createElement("p", null, "肥鱼没选编号时，会按人物名和服装名自动选图。选中人设的细节会写入提示词。"), data.refs.map((row) => /* @__PURE__ */ React.createElement("div", { key: row.id, className: "fd-row" }, /* @__PURE__ */ React.createElement(Thumb, { row, api }), /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("b", null, row.who, row.self && /* @__PURE__ */ React.createElement("span", { className: "fd-self-label" }, "自设")), /* @__PURE__ */ React.createElement("small", null, row.outfit || "未指定服装"), row.details && /* @__PURE__ */ React.createElement("small", null, "细节 · ", row.details)), removing === row.id ? /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("button", { onClick: () => remove(0) }, "取消"), /* @__PURE__ */ React.createElement("button", { className: "fd-red", onClick: () => removeRef(row.id) }, "确认删除")) : /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement(
        "button",
        {
          onClick: () => {
            editing(row);
            remove(0);
            say("");
          }
        },
        "编辑"
      ), /* @__PURE__ */ React.createElement("button", { onClick: () => remove(row.id) }, "删除")))))) : /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("div", { className: "fd-choices" }, /* @__PURE__ */ React.createElement("div", { className: "fd-providers", role: "group", "aria-label": "可用生图接口，可多选" }, Object.entries(providers).map(([id, label]) => {
        const checked = form.enabledProviders.includes(id);
        return /* @__PURE__ */ React.createElement("div", { key: id, className: "fd-provider", "data-current": provider === id }, /* @__PURE__ */ React.createElement(
          "button",
          {
            type: "button",
            className: "fd-check",
            role: "checkbox",
            "aria-label": "允许使用" + label,
            "aria-checked": checked,
            title: checked ? "取消使用" + label : "允许使用" + label,
            onClick: () => toggleProvider(id)
          },
          /* @__PURE__ */ React.createElement("i", null, /* @__PURE__ */ React.createElement(
            "svg",
            {
              width: "13",
              height: "13",
              viewBox: "0 0 16 16",
              fill: "none",
              "aria-hidden": "true"
            },
            /* @__PURE__ */ React.createElement(
              "path",
              {
                d: "m3 8 3.3 3.3L13 4.8",
                stroke: "currentColor",
                strokeWidth: "2.1",
                strokeLinecap: "round",
                strokeLinejoin: "round"
              }
            )
          ))
        ), /* @__PURE__ */ React.createElement(
          "button",
          {
            type: "button",
            className: "fd-edit-provider",
            "aria-pressed": provider === id,
            title: "配置" + label,
            onClick: () => chooseTab(id)
          },
          label
        ));
      })), /* @__PURE__ */ React.createElement("p", null, "点名称配置，勾选可用接口。肥鱼没指定时随机选一个。")), provider === "codex" ? /* @__PURE__ */ React.createElement("div", { className: "fd-codex" }, /* @__PURE__ */ React.createElement("div", { className: "fd-line" }, /* @__PURE__ */ React.createElement("div", { className: "fd-control" }, /* @__PURE__ */ React.createElement("b", null, "本机 Codex CLI"), /* @__PURE__ */ React.createElement("small", null, "内置 image_gen · 无需 API Key")), /* @__PURE__ */ React.createElement("button", { className: "pf-btn", onClick: checkLogin }, busy === "登录" ? "检查中…" : "检查登录")), /* @__PURE__ */ React.createElement("p", null, "使用本机已登录的 ChatGPT 账号。画面描述、默认画风和选中的人设图会交给 Codex 生成图片。")) : /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("label", null, "API 地址", /* @__PURE__ */ React.createElement(
        "input",
        {
          "aria-label": "API 地址",
          value: cfg.base,
          spellCheck: false,
          onChange: (e) => {
            const base = e.target.value;
            field(isArkPlan(provider, base) ? { base, model: planModel(cfg.model) } : { base });
          },
          onBlur: () => {
            if (provider === "ark" && arkBase(cfg.base) !== cfg.base) field({ base: arkBase(cfg.base) });
          }
        }
      )), /* @__PURE__ */ React.createElement("label", null, "API Key", /* @__PURE__ */ React.createElement(
        "input",
        {
          type: "password",
          autoComplete: "new-password",
          placeholder: cfg.hasKey && data.profiles[provider].base === cfg.base ? "已保存，留空沿用" : "填写密钥",
          value: cfg.key || "",
          onChange: (e) => field({ key: e.target.value })
        }
      )), /* @__PURE__ */ React.createElement("div", { className: "fd-line" }, /* @__PURE__ */ React.createElement("div", { className: "fd-control" }, /* @__PURE__ */ React.createElement("div", { className: "fd-caption" }, "模型 · ", family[provider], plan ? " · Agent Plan" : "", /* @__PURE__ */ React.createElement("button", { type: "button", onClick: () => setManual(!manual) }, manual ? "从列表选择" : "手动填写")), manual ? /* @__PURE__ */ React.createElement(
        "input",
        {
          autoFocus: true,
          "aria-label": "模型 ID",
          value: cfg.model,
          spellCheck: false,
          onChange: (e) => field({ model: e.target.value })
        }
      ) : /* @__PURE__ */ React.createElement(
        Select,
        {
          "aria-label": "可用生图模型",
          disabled: !!busy,
          value: cfg.model,
          onChange: (e) => field({ model: e.target.value })
        },
        !cfg.model && /* @__PURE__ */ React.createElement("option", { value: "", disabled: true }, "请选择模型"),
        cfg.model && !models.includes(cfg.model) && /* @__PURE__ */ React.createElement("option", { value: cfg.model }, cfg.model, models.length ? "（未在列表中）" : ""),
        models.map((m) => /* @__PURE__ */ React.createElement("option", { key: m, value: m }, m))
      )), /* @__PURE__ */ React.createElement("button", { className: "pf-btn", onClick: fetchModels }, busy === "获取模型" ? "获取中…" : "获取模型")), plan && planDescriptions.has(cfg.model) && /* @__PURE__ */ React.createElement("p", null, planDescriptions.get(cfg.model))), /* @__PURE__ */ React.createElement("div", { className: "fd-line" }, /* @__PURE__ */ React.createElement("div", { className: "fd-control" }, /* @__PURE__ */ React.createElement("span", null, "测试用图"), /* @__PURE__ */ React.createElement(
        Select,
        {
          "aria-label": "测试用图",
          disabled: !!busy,
          value: testId,
          onChange: (e) => {
            pick(e.target.value);
            show("");
          }
        },
        /* @__PURE__ */ React.createElement("option", { value: "" }, "不带人设图"),
        data.refs.map((r) => /* @__PURE__ */ React.createElement("option", { key: r.id, value: r.id }, r.who, " · ", r.outfit || "#" + r.id))
      )), /* @__PURE__ */ React.createElement("button", { className: "pf-btn", onClick: test }, busy === "测试" ? "生图中…" : "测试生图")), /* @__PURE__ */ React.createElement("p", null, "测试仅调用 ", providers[provider], "，", provider === "codex" ? "会消耗账号额度" : "可能产生费用", "，图片保存在生图历史，不会发到 QQ。"), preview && /* @__PURE__ */ React.createElement("img", { ref: result, className: "fd-preview", src: preview, alt: "测试生图结果" }))))),
      (error || msg) && /* @__PURE__ */ React.createElement("div", { role: "status", className: "fd-msg" + (error ? " fd-red" : "") }, error || msg),
      edit ? /* @__PURE__ */ React.createElement("footer", { className: "fq-stk-foot" }, /* @__PURE__ */ React.createElement("small", null, "回车添加，用顿号「、」分隔。"), /* @__PURE__ */ React.createElement("div", { className: "fd-actions", onMouseDown: (e) => e.preventDefault() }, /* @__PURE__ */ React.createElement(
        "button",
        {
          className: "pf-btn",
          disabled: !!busy,
          onClick: () => {
            editing(null);
            warn("");
          }
        },
        "取消"
      ), /* @__PURE__ */ React.createElement(
        "button",
        {
          disabled: !!busy || !refDirty || !edit.who.trim(),
          className: "pf-btn primary",
          onClick: saveRef
        },
        /* @__PURE__ */ React.createElement(Save, { size: 15 }),
        busy === "人设" ? "保存中…" : "保存人设"
      ))) : form && page !== "history" && /* @__PURE__ */ React.createElement("footer", { className: "fq-stk-foot" }, /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("label", { className: "fd-daily" }, "主动自拍", /* @__PURE__ */ React.createElement(
        "input",
        {
          type: "number",
          min: 0,
          max: 99,
          disabled: !!busy,
          value: form.daily,
          onChange: (e) => update({ daily: e.target.value })
        }
      ), " ", "张 / 天"), /* @__PURE__ */ React.createElement("small", null, "主动和随聊自拍共用，0 关闭。点图另算。")), /* @__PURE__ */ React.createElement("button", { className: "pf-btn primary", disabled: !!busy || !dirty, onClick: save }, /* @__PURE__ */ React.createElement(Save, { size: 15 }), "保存设置"))
    );
  }
  function Mic() {
    return /* @__PURE__ */ React.createElement("svg", { width: "21", height: "21", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "1.8", strokeLinecap: "round" }, /* @__PURE__ */ React.createElement("rect", { x: "8.5", y: "2", width: "7", height: "13", rx: "3.5" }), /* @__PURE__ */ React.createElement("path", { d: "M5 10v1a7 7 0 0 0 14 0v-1M12 18v4m-3 0h6" }));
  }
  function Voice({ api, info, close, Close, notify }) {
    const origin = useToolOrigin("voice");
    const { bot, target, blocked, refresh } = info;
    const [cfg, setCfg] = useState(null);
    const [draft, edit] = useState(info.text || "主人，今天也要记得好好吃饭哦。");
    const [clip, show] = useState(null);
    const [busy, wait] = useState("");
    const [error, warn] = useState("");
    async function run(label, fn) {
      if (busy) return;
      wait(label);
      warn("");
      try {
        await fn();
      } catch (e) {
        warn(e.message);
      } finally {
        wait("");
      }
    }
    const call = (op, data = {}) => api(op, { bot, target, ...data });
    useEffect(() => {
      run("读取中", async () => {
        const cfg2 = await call("voiceStatus");
        setCfg(cfg2);
        setChance(cfg2.probability);
      });
    }, []);
    const save = (patch) => run("保存中", async () => {
      const next = await call("voiceSave", { style: cfg.style, enabled: cfg.enabled, probability: cfg.probability, ...patch });
      if (next.master !== cfg.master) info.updateVoice(next.master);
      if (next.style !== cfg.style || next.pitch !== cfg.pitch || next.speed !== cfg.speed) show(null);
      setCfg(next);
      setChance(next.probability);
    });
    const tune = (value) => run("正在调音…", async () => {
      try {
        const next = await call("voiceTune", { ...value, id: clip?.id });
        setCfg((prev) => ({ ...prev, ...next.value }));
        show(clip && next.audio ? { ...clip, audio: next.audio } : null);
      } catch (e) {
        show(null);
        setCfg(await call("voiceStatus"));
        throw e;
      }
    });
    const preview = () => run("正在本机合成…", async () => {
      show(null);
      show(await call("voicePreview", { text: draft }));
    });
    const send = () => run("发送中…", async () => {
      const id = clip.id;
      show(null);
      await call("voiceSend", { id, text: draft });
      refresh();
      notify("语音已发送");
      if (origin.current) close();
    });
    const [tab, selectTab] = useState(0);
    const [sampleText, setSampleText] = useState("主人，今天也要记得好好吃饭哦。");
    const [comparison, setComparison] = useState(null);
    const comparing = busy === "正在生成对比试听";
    const compare = () => run("正在生成对比试听", async () => {
      setComparison(null);
      setComparison(await call("voiceCompare", { text: sampleText }));
    });
    const [tools, setTools] = useState(null);
    const [chance, setChance] = useState(0);
    const [waiting, setWaiting] = useState(false);
    const seq = useRef(0);
    async function request(action = "status", id, path) {
      const rev = ++seq.current;
      if (action !== "status") {
        setWaiting(true);
        warn("");
      }
      try {
        const state = await call("voiceTools", { action, id, path });
        if (rev !== seq.current) return;
        setTools(state);
        if (action === "select" || action === "device" || action === "remove" || state.model !== tools?.model) show(null);
      } catch (e) {
        warn(e.message);
      } finally {
        if (rev === seq.current) setWaiting(false);
      }
    }
    useEffect(() => {
      request();
    }, []);
    useEffect(() => {
      if (waiting || !tools?.task && !tools?.using) return;
      const timer = setTimeout(() => request(), 600);
      return () => clearTimeout(timer);
    }, [tools, waiting]);
    useEffect(() => {
      if (!comparing) return;
      const timer = setTimeout(() => request(), 400);
      return () => clearTimeout(timer);
    }, [comparing]);
    const changeChance = () => {
      if (chance !== cfg.probability && !busy) save({ probability: chance });
    };
    return /* @__PURE__ */ React.createElement(
      "section",
      {
        ref: origin,
        className: "fq-popup fq-stickers fd-studio",
        style: { width: "min(690px,100%)", height: "min(710px,100%)", maxHeight: "100%" },
        role: "dialog",
        "aria-label": "鲸鲸语音",
        onClick: (e) => e.stopPropagation()
      },
      /* @__PURE__ */ React.createElement("div", { className: "fq-stk-head", style: { height: 76, boxSizing: "border-box", alignItems: "center", paddingInline: 19 } }, /* @__PURE__ */ React.createElement("div", { className: "fq-stk-deco", "aria-hidden": "true" }, Array.from({ length: 6 }, (_, i) => /* @__PURE__ */ React.createElement("span", { key: i }))), /* @__PURE__ */ React.createElement("div", { className: "fq-stk-id" }, /* @__PURE__ */ React.createElement("div", { className: "fq-stk-emblem" }, /* @__PURE__ */ React.createElement(Mic, null)), /* @__PURE__ */ React.createElement("div", { className: "fq-stk-titles" }, /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("b", null, "鲸鲸语音")), /* @__PURE__ */ React.createElement("span", null, target.startsWith("g:") ? "群聊" : "私聊", " · ", target.slice(2), "　", tools?.ready ? deviceNames[tools.device] + " · " + voiceNames[tools.model][0].split(" ·")[0] : "本地语音合成"))), /* @__PURE__ */ React.createElement("div", { className: "fq-stk-tools fd-tools" }, cfg && /* @__PURE__ */ React.createElement(RoomSwitch, { label: "本会话语音总开关", enabled: cfg.master, busy: !!busy, toggle: () => save({ master: !cfg.master }) }), /* @__PURE__ */ React.createElement("button", { className: "fq-stk-close", "aria-label": "关闭语音配置", onClick: close }, /* @__PURE__ */ React.createElement(Close, { size: 17 })))),
      /* @__PURE__ */ React.createElement("div", { className: "fq-scopes fd-tabs" }, ["语音试听", "发送设置", "语音工具"].map((name, i) => /* @__PURE__ */ React.createElement("button", { key: name, "aria-pressed": tab === i, onClick: () => {
        selectTab(i);
        if (!waiting) request();
      } }, name))),
      cfg && !cfg.master && /* @__PURE__ */ React.createElement("div", { role: "status", style: { margin: "12px 18px 0", padding: "8px 14px", borderRadius: 10, background: "#edf5ff", color: "#45688f", fontSize: 13 } }, "本会话语音已关闭，仅可本机试听。重新开启后沿用原设置。"),
      error && /* @__PURE__ */ React.createElement("div", { role: "alert", className: "vk-warning" }, error),
      /* @__PURE__ */ React.createElement("div", { key: tab, style: { overflowY: "auto", minHeight: 0, flex: 1, padding: "15px 18px 20px", animation: "fq-stk-tab .25s var(--ease) both", color: "#173859", fontSize: 13 } }, tab === 2 ? tools ? /* @__PURE__ */ React.createElement(
        VoiceTools,
        {
          state: tools,
          request,
          waiting: waiting || !!busy,
          sample: { sampleText, setSampleText, comparison, setComparison, comparing, compare }
        }
      ) : /* @__PURE__ */ React.createElement("button", { className: "vk-act", onClick: () => request() }, "检查语音组件") : cfg && /* @__PURE__ */ React.createElement("div", { style: { display: "grid", gap: 14, lineHeight: 1.6 } }, !tools?.ready && /* @__PURE__ */ React.createElement("div", { className: "vk-banner" }, /* @__PURE__ */ React.createElement("span", null, "选择一个模型即可配齐本机语音组件。"), /* @__PURE__ */ React.createElement("button", { className: "vk-act", onClick: () => selectTab(2) }, "安装组件")), tab === 1 && /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("div", { className: "vk-banner" }, /* @__PURE__ */ React.createElement("div", { className: "vk-summary" }, /* @__PURE__ */ React.createElement("b", null, "文字自动转语音"), /* @__PURE__ */ React.createElement("span", { className: cfg.master && cfg.probability ? "vk-ready" : "" }, !cfg.master ? "已暂停" : cfg.probability ? cfg.probability + "%" : "已关闭")), "仅当前", target.startsWith("g:") ? "群聊" : "私聊", " · 自动保存"), /* @__PURE__ */ React.createElement("div", { className: "vk-box" }, /* @__PURE__ */ React.createElement("div", { className: "vk-title" }, /* @__PURE__ */ React.createElement("strong", null, "自动转换概率"), /* @__PURE__ */ React.createElement("span", null, "文字写完后抽取一次"), /* @__PURE__ */ React.createElement("b", { style: { marginLeft: "auto", color: "#1971ed", fontSize: 18 } }, chance, "%")), /* @__PURE__ */ React.createElement("div", { className: "vk-line" }, /* @__PURE__ */ React.createElement("div", { className: "fq-rate" }, /* @__PURE__ */ React.createElement(
        "input",
        {
          type: "range",
          "aria-label": "自主语音概率",
          min: "0",
          max: "100",
          step: "1",
          value: chance,
          disabled: !!busy,
          style: {
            width: "100%",
            boxSizing: "border-box",
            margin: "2px 0 6px",
            padding: 0,
            boxShadow: "none",
            "--fraction": chance === 0 || chance === 100 ? chance + "%" : "calc(" + chance + "% + " + (8 - 0.16 * chance) + "px)"
          },
          onChange: (e) => setChance(Number(e.target.value)),
          onPointerUp: changeChance,
          onKeyUp: changeChance,
          onBlur: changeChance
        }
      )), /* @__PURE__ */ React.createElement("div", { className: "vk-help", style: { display: "grid", gridTemplateColumns: "1fr auto 1fr" } }, /* @__PURE__ */ React.createElement("span", { style: { textAlign: "left" } }, "0% · 不转换"), /* @__PURE__ */ React.createElement("span", null, "50%"), /* @__PURE__ */ React.createElement("span", { style: { textAlign: "right" } }, "100% · 全部转换")), /* @__PURE__ */ React.createElement("div", { className: "vk-copy" }, /* @__PURE__ */ React.createElement("small", null, "每轮抽取一次，抽中后按段合成，每段合成好就发送。每段最多 120 字。生图配文转成语音后，先发语音再发图。引用、@ 和链接保留原样。合成失败时保留原消息。")))), /* @__PURE__ */ React.createElement("div", { className: "vk-box" }, /* @__PURE__ */ React.createElement("div", { className: "vk-line" }, /* @__PURE__ */ React.createElement("div", { className: "vk-main" }, /* @__PURE__ */ React.createElement("div", { className: "vk-copy" }, /* @__PURE__ */ React.createElement("b", null, "允许模型主动发语音"), /* @__PURE__ */ React.createElement("small", null, "模型可调用语音工具，把本轮回复直接发成语音。转换概率为 0% 时也能使用。")), /* @__PURE__ */ React.createElement("button", { className: "fd-toggle", role: "switch", "aria-label": "允许模型主动发语音", "aria-checked": cfg.voiceTool, disabled: !!busy, onClick: () => save({ voiceTool: !cfg.voiceTool }) }, cfg.voiceTool ? "已开启" : "已关闭", /* @__PURE__ */ React.createElement("i", null)))), /* @__PURE__ */ React.createElement("div", { className: "vk-line" }, /* @__PURE__ */ React.createElement("div", { className: "vk-main" }, /* @__PURE__ */ React.createElement("div", { className: "vk-copy" }, /* @__PURE__ */ React.createElement("b", null, "允许语音点播"), /* @__PURE__ */ React.createElement("small", null, "对方说「用语音说晚安」时，优先发语音，不受概率影响。")), /* @__PURE__ */ React.createElement("button", { className: "fd-toggle", role: "switch", "aria-checked": cfg.enabled, "aria-label": "本会话语音点播", disabled: !!busy, onClick: () => save({ enabled: !cfg.enabled }) }, cfg.enabled ? "已开启" : "已关闭", /* @__PURE__ */ React.createElement("i", null)))))), tab === 0 && /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("div", { className: "vk-box" }, /* @__PURE__ */ React.createElement("div", { className: "vk-title" }, /* @__PURE__ */ React.createElement("strong", null, "会话音色"), /* @__PURE__ */ React.createElement("span", null, "试听、点播和自主回复共用")), /* @__PURE__ */ React.createElement("div", { className: "fq-scopes fd-tabs", style: { margin: "12px 16px" } }, [["tease", "慵懒俏皮"], ["daily", "甜美日常"]].map(([key, title]) => /* @__PURE__ */ React.createElement("button", { key, disabled: !!busy, "aria-pressed": cfg.style === key, onClick: () => save({ style: key }) }, title)))), /* @__PURE__ */ React.createElement(GlobalVoiceTuning, { cfg, busy, save: tune }), /* @__PURE__ */ React.createElement(
        "textarea",
        {
          "aria-label": "试听文本",
          rows: 4,
          value: draft,
          maxLength: 120,
          disabled: !!busy,
          onChange: (e) => {
            edit(e.target.value);
            show(null);
          },
          style: { width: "100%", padding: 14, boxSizing: "border-box", resize: "none", border: "1px solid #c6defb", borderRadius: 12, background: "#f7fbff", font: "inherit", color: "#183e67" }
        }
      ), /* @__PURE__ */ React.createElement("div", { className: "fd-hline", style: { color: "#597591" } }, /* @__PURE__ */ React.createElement("span", null, draft.length, " / 80"), /* @__PURE__ */ React.createElement("span", null, clip ? "合成用时 " + clip.seconds + " 秒 · 试听保留 5 分钟" : "仅在本机合成，试听不会发送")), clip && /* @__PURE__ */ React.createElement("audio", { controls: true, style: { width: "100%", height: 40 }, src: "data:audio/wav;base64," + clip.audio }), /* @__PURE__ */ React.createElement("div", { style: { display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 12, flexWrap: "wrap" } }, /* @__PURE__ */ React.createElement("span", { role: "status", style: { marginRight: "auto", color: "#597591" } }, busy || clip?.device || "Breeze TTS 2 · 声音参考 @萌音nya"), /* @__PURE__ */ React.createElement("button", { className: "fq-save", style: { margin: 0 }, disabled: !!busy || !tools?.ready || !draft.trim() || draft.length > 80, onClick: preview }, clip ? "重新合成" : "合成试听"), /* @__PURE__ */ React.createElement("button", { className: "fq-save", style: { margin: 0 }, disabled: !!busy || !cfg.master || !clip || blocked, onClick: send }, "发送语音")))))
    );
  }
  var voiceNames = {
    engine: ["Breeze TTS 2.cpp", "本地合成引擎 · Windows x64"],
    sounds: ["鲸鱼娘声音包", "慵懒俏皮、甜美日常 · @萌音nya"],
    q4: ["Q4_K · 轻量", "内存占用较低，适合普通电脑"],
    q6: ["Q6_K · 均衡", "保留更多精度，体积适中"],
    q8: ["Q8_0 · 高品质", "上游推荐，适合内存充足的电脑"],
    f16: ["F16 · 原始精度", "未量化，对内存要求较高"]
  };
  var formatBytes = (n) => n >= 1073741824 ? (n / 1073741824).toFixed(2) + " GB" : (n / 1048576).toFixed(1) + " MB";
  var deviceNames = { auto: "自动选择", cpu: "CPU", vulkan: "Vulkan" };
  function VoiceTools({ state, request, waiting, sample }) {
    const { sampleText, setSampleText, comparison, setComparison, comparing, compare } = sample;
    const [confirm, setConfirm] = useState(null);
    const [path, setPath] = useState("");
    const panel = useRef();
    const { rows, task, device, ready, using, failure, available, last } = state;
    const disabled = !!(waiting || task || using);
    useEffect(() => {
      panel.current?.querySelector(confirm ? ".vk-confirm" : ".vk-working")?.scrollIntoView({ block: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
    }, [confirm, task?.id]);
    const ask = (action, id) => {
      setConfirm({ action, id });
      setPath("");
    };
    function item(row) {
      const { id, installed, active, external, owned, bytes, partial } = row;
      const [title, note] = voiceNames[id];
      const isModel = id !== "engine" && id !== "sounds";
      const action = confirm?.id === id && confirm.action;
      const doing = task?.id === id;
      const dependencies = isModel ? rows.slice(0, 2).filter((x) => !x.installed) : [];
      const total = dependencies.reduce((n, x) => n + x.bytes - x.partial, Math.max(0, bytes - partial));
      const percent = doing ? Math.min(100, Math.floor(100 * task.loaded / bytes)) : 0;
      const badge = active ? "使用中" : external ? "复用本机" : installed ? "已安装" : owned ? "需清理" : task?.plan.includes(id) && !doing ? "等待下载" : "";
      return /* @__PURE__ */ React.createElement("div", { key: id, className: "vk-line vk-" + ({ sounds: "whisper", q4: "tiny", q8: "small" }[id] || id) + (doing ? " vk-working" : "") }, /* @__PURE__ */ React.createElement("div", { className: "vk-main" }, /* @__PURE__ */ React.createElement("span", { className: "vk-tile" }, /* @__PURE__ */ React.createElement(FishKitIcon, { kind: isModel ? "model" : id === "sounds" ? "whisper" : "kit", size: 20 })), /* @__PURE__ */ React.createElement("div", { className: "vk-copy" }, /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("b", null, title), badge && /* @__PURE__ */ React.createElement("span", { className: "vk-badge" }, badge)), /* @__PURE__ */ React.createElement("small", null, note, active && external ? " · 复用本机" : "")), /* @__PURE__ */ React.createElement("div", { className: "vk-actions" }, /* @__PURE__ */ React.createElement("span", null, formatBytes(bytes)), doing ? /* @__PURE__ */ React.createElement("button", { className: "vk-act", onClick: () => request("cancel") }, "取消") : !installed && !owned ? /* @__PURE__ */ React.createElement("button", { className: "vk-act", disabled: !available || disabled, onClick: () => ask("install", id) }, /* @__PURE__ */ React.createElement(FishKitIcon, { kind: "download", size: 15 }), partial ? "继续" : "下载") : installed && isModel && !active ? /* @__PURE__ */ React.createElement("button", { className: "vk-act", disabled, onClick: () => request("select", id) }, "使用") : installed && !isModel ? /* @__PURE__ */ React.createElement("span", { className: "vk-system" }, /* @__PURE__ */ React.createElement(FishKitIcon, { kind: "ok", size: 15 }), "已就绪") : null, (owned || partial > 0) && !doing && /* @__PURE__ */ React.createElement("button", { className: "vk-delete", "aria-label": "清理" + title, disabled, onClick: () => ask("remove", id) }, /* @__PURE__ */ React.createElement(FishKitIcon, { kind: "remove", size: 16 })))), doing && /* @__PURE__ */ React.createElement("div", { className: "vk-meter" }, /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("span", null, { probe: "正在测试下载源", download: (task.source || "") + " · " + formatBytes(task.loaded) + " · " + formatBytes(task.speed || 0) + "/s", check: "正在校验 SHA-256", install: "正在安装" }[task.phase]), /* @__PURE__ */ React.createElement("span", null, task.phase === "download" ? percent + "%" : "")), /* @__PURE__ */ React.createElement("div", { role: "progressbar", "aria-label": title, "aria-valuenow": percent }, /* @__PURE__ */ React.createElement("i", { className: task.phase === "download" ? "" : "vk-pulse", style: { width: task.phase === "download" ? percent + "%" : "24%" } }))), action && /* @__PURE__ */ React.createElement("div", { className: "vk-confirm" }, /* @__PURE__ */ React.createElement("div", null, action === "remove" ? "清理本机组件？" : action === "import" ? "导入 " + title : "预计下载 " + formatBytes(total), /* @__PURE__ */ React.createElement("small", null, action === "remove" ? "仅清理插件管理的文件。" + (active ? "将切换到其他已安装模型，若无则暂停合成。" : "") : action === "import" ? "复制并校验原版 GGUF 文件，保留原文件。" : (dependencies.length ? "同时安装" + dependencies.map((x) => voiceNames[x.id][0]).join("、") + "。" : "") + "下载完成后校验文件。"), action === "import" && /* @__PURE__ */ React.createElement("input", { "aria-label": "模型文件路径", style: { width: "100%", marginTop: 8 }, placeholder: "粘贴本机 .gguf 文件完整路径", value: path, onChange: (e) => setPath(e.target.value) })), isModel && action === "install" && /* @__PURE__ */ React.createElement("button", { className: "vk-act", onClick: () => ask("import", id) }, "本地导入"), /* @__PURE__ */ React.createElement("button", { className: "vk-act", onClick: () => setConfirm(null) }, "取消"), /* @__PURE__ */ React.createElement(
        "button",
        {
          disabled: disabled || action === "import" && !path.trim(),
          className: "vk-act vk-confirm-btn" + (action === "remove" ? " vk-red" : ""),
          onClick: () => {
            setConfirm(null);
            request(action, id, path.trim().replace(/^"|"$/g, ""));
          }
        },
        action === "remove" ? "确认清理" : action === "import" ? "确认导入" : "确认下载"
      )));
    }
    return /* @__PURE__ */ React.createElement("div", { className: "vk-panel", ref: panel, style: { display: "grid", gap: 12, color: "#173859", fontSize: 13, containerType: "inline-size" } }, /* @__PURE__ */ React.createElement("div", { className: "vk-banner" }, /* @__PURE__ */ React.createElement("div", { className: "vk-summary" }, /* @__PURE__ */ React.createElement("b", null, "本地语音合成"), /* @__PURE__ */ React.createElement("span", { className: ready ? "vk-ready" : "" }, ready ? "已就绪" : "待安装"), state.model && /* @__PURE__ */ React.createElement("span", { className: "vk-ready" }, voiceNames[state.model][0].split(" ·")[0])), /* @__PURE__ */ React.createElement("div", { className: "vk-disk", title: state.directory }, /* @__PURE__ */ React.createElement(FishKitIcon, { kind: "disk" }), "组件占用 ", /* @__PURE__ */ React.createElement("b", null, formatBytes(rows.reduce((n, x) => n + x.disk + (x.external ? x.localBytes : 0), 0))))), !available && /* @__PURE__ */ React.createElement("div", { className: "vk-warning" }, "当前版本需要 Windows x64。"), failure && /* @__PURE__ */ React.createElement("div", { className: "vk-warning" }, failure), /* @__PURE__ */ React.createElement("div", { className: "vk-box" }, /* @__PURE__ */ React.createElement("div", { className: "vk-title" }, /* @__PURE__ */ React.createElement("strong", null, "运算设备"), /* @__PURE__ */ React.createElement("span", null, "所有会话共用")), /* @__PURE__ */ React.createElement("div", { className: "vk-line" }, /* @__PURE__ */ React.createElement("div", { className: "vk-main", style: { flexWrap: "wrap" } }, Object.entries(deviceNames).map(([key, name]) => /* @__PURE__ */ React.createElement(
      "button",
      {
        key,
        className: "vk-act",
        "aria-pressed": key === device,
        style: key === device ? { background: "#287cff", color: "white" } : {},
        disabled,
        onClick: () => request("device", key)
      },
      name
    )), /* @__PURE__ */ React.createElement("div", { style: { flex: "1 1 220px", lineHeight: 1.55 } }, /* @__PURE__ */ React.createElement("small", null, last ? "上次合成 · " + last : device === "auto" ? "优先 Vulkan，不可用时使用 CPU" : device === "vulkan" ? "需要支持 Vulkan 的显卡驱动" : "仅使用处理器"), device !== "cpu" && /* @__PURE__ */ React.createElement("small", { style: { marginTop: 3 } }, "部分核显使用 Vulkan 时可能出现杂音或失真，可切换到 CPU 对比试听。")))), /* @__PURE__ */ React.createElement("div", { className: "vk-line", "data-voice-compare": "" }, /* @__PURE__ */ React.createElement("div", { className: "vk-main", style: { flexWrap: "wrap" } }, /* @__PURE__ */ React.createElement("div", { className: "vk-copy" }, /* @__PURE__ */ React.createElement("b", null, "CPU / 显卡对比试听"), /* @__PURE__ */ React.createElement("small", null, "同一句话、同一音色和调音，仅本机试听。")), /* @__PURE__ */ React.createElement("button", { className: "vk-act vk-confirm-btn", disabled: !ready || disabled || !sampleText.trim(), onClick: compare }, comparing ? "生成中…" : comparison ? "重新对比" : "生成两条试听")), /* @__PURE__ */ React.createElement(
      "input",
      {
        "aria-label": "对比试听文本",
        maxLength: 80,
        value: sampleText,
        disabled: comparing,
        style: { boxSizing: "border-box", width: "100%", marginTop: 10, padding: "9px 12px", borderRadius: 10, border: "1px solid #cfe1fa", background: "#f7fbff", color: "#173859", fontSize: 13 },
        onChange: (e) => {
          setSampleText(e.target.value);
          setComparison(null);
        }
      }
    ), comparing && /* @__PURE__ */ React.createElement("div", { role: "status", className: "vk-meter", style: { marginLeft: 0 } }, /* @__PURE__ */ React.createElement("div", null, state.comparing || "正在准备两条试听…"), /* @__PURE__ */ React.createElement("div", { role: "progressbar" }, /* @__PURE__ */ React.createElement("i", { className: "vk-pulse", style: { width: "24%" } }))), comparison && /* @__PURE__ */ React.createElement("div", { style: { marginTop: 10, animation: "fq-stk-tab .25s var(--ease) both" } }, /* @__PURE__ */ React.createElement("div", { className: "vk-help" }, comparison.parallel ? "同时生成" : "依次生成，减少内存占用", " · ", voiceNames[comparison.model][0].split(" ·")[0], " · ", comparison.style === "daily" ? "甜美日常" : "慵懒俏皮", " · ", comparison.pitch, " 半音 · ", comparison.speed.toFixed(2), " 倍"), /* @__PURE__ */ React.createElement("div", { style: { display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(245px,100%),1fr))", gap: 10, marginTop: 8 } }, comparison.clips.map((x) => /* @__PURE__ */ React.createElement("div", { key: x.device, style: { padding: 10, background: "#f4f8ff", borderRadius: 12, minWidth: 0 } }, /* @__PURE__ */ React.createElement("div", { className: "vk-main", style: { justifyContent: "space-between" } }, /* @__PURE__ */ React.createElement("b", null, x.device === "cpu" ? "CPU" : "显卡 · Vulkan"), x.audio && /* @__PURE__ */ React.createElement("span", { className: "vk-badge" }, x.seconds, " 秒")), x.audio ? /* @__PURE__ */ React.createElement(
      "audio",
      {
        controls: true,
        "aria-label": x.device === "cpu" ? "CPU 试听" : "显卡试听",
        title: x.backend,
        onPlay: (e) => {
          for (const other of panel.current.querySelectorAll("audio")) if (other !== e.currentTarget) other.pause();
        },
        style: { width: "100%", height: 36, marginTop: 8 },
        src: "data:audio/wav;base64," + x.audio
      }
    ) : /* @__PURE__ */ React.createElement("small", null, x.error))))))), /* @__PURE__ */ React.createElement("div", { className: "vk-box" }, /* @__PURE__ */ React.createElement("div", { className: "vk-title" }, /* @__PURE__ */ React.createElement("strong", null, "基础工具"), /* @__PURE__ */ React.createElement("span", null, "优先复用本机组件")), rows.slice(0, 2).map(item)), /* @__PURE__ */ React.createElement("div", { className: "vk-box" }, /* @__PURE__ */ React.createElement("div", { className: "vk-title" }, /* @__PURE__ */ React.createElement("strong", null, "语音模型"), /* @__PURE__ */ React.createElement("span", null, "任选一个 · 下载时可选择本地导入")), rows.slice(2).map(item)), /* @__PURE__ */ React.createElement("div", { className: "vk-help" }, "模型仅限研究与非商业用途 · 声音作者 ", /* @__PURE__ */ React.createElement("a", { href: "https://space.bilibili.com/548945918", target: "_blank", rel: "noreferrer" }, "@萌音nya"), " · ", /* @__PURE__ */ React.createElement("a", { href: "https://github.com/mynya/jingjing-voice", target: "_blank", rel: "noreferrer" }, "声音来源"), " · ", /* @__PURE__ */ React.createElement("a", { href: "https://huggingface.co/HoppouAI/Breeze-TTS-2.cpp", target: "_blank", rel: "noreferrer" }, "模型与许可"), " · ", /* @__PURE__ */ React.createElement("a", { href: "https://github.com/HoppouAI/Breeze-TTS-2.cpp/releases/tag/v0.1.7", target: "_blank", rel: "noreferrer" }, "推理引擎")));
  }
  function GlobalVoiceTuning({ cfg, clip, busy, save }) {
    const [draft, setDraft] = useState({ pitch: cfg.pitch, speed: cfg.speed });
    useEffect(() => setDraft({ pitch: cfg.pitch, speed: cfg.speed }), [cfg.pitch, cfg.speed]);
    const commit = () => {
      if (!busy && (draft.pitch !== cfg.pitch || draft.speed !== cfg.speed)) save(draft);
    };
    const slider = (key, title, min, max, step, value, left, right) => {
      const pct = Math.max(0, Math.min(100, (draft[key] - min) / (max - min) * 100));
      const fraction = pct <= 0.01 ? "0%" : pct >= 99.99 ? "100%" : "calc(" + pct + "% + " + (8 - 0.16 * pct) + "px)";
      return /* @__PURE__ */ React.createElement("label", { style: { display: "grid", gap: 6, minWidth: 0 } }, /* @__PURE__ */ React.createElement("span", { style: { display: "flex", justifyContent: "space-between", alignItems: "center" } }, /* @__PURE__ */ React.createElement("b", null, title), /* @__PURE__ */ React.createElement("strong", { style: { color: "#1971ed", fontVariantNumeric: "tabular-nums" } }, value)), /* @__PURE__ */ React.createElement("span", { className: "fq-rate", style: { display: "block" } }, /* @__PURE__ */ React.createElement(
        "input",
        {
          "aria-label": title,
          "aria-valuetext": value,
          type: "range",
          min,
          max,
          step,
          style: {
            width: "100%",
            boxSizing: "border-box",
            margin: "2px 0 6px",
            padding: 0,
            boxShadow: "none",
            "--fraction": fraction
          },
          value: draft[key],
          disabled: !!busy,
          onChange: (e) => setDraft({ ...draft, [key]: Number(e.target.value) }),
          onPointerUp: commit,
          onKeyUp: commit,
          onBlur: commit
        }
      )), /* @__PURE__ */ React.createElement("span", { className: "vk-help", style: { display: "flex", justifyContent: "space-between" } }, /* @__PURE__ */ React.createElement("span", null, left), /* @__PURE__ */ React.createElement("span", null, right)));
    };
    return /* @__PURE__ */ React.createElement("div", { className: "vk-box" }, /* @__PURE__ */ React.createElement("div", { className: "vk-title" }, /* @__PURE__ */ React.createElement("strong", null, "全局调音"), /* @__PURE__ */ React.createElement("span", null, "所有群聊和私聊共用 · 自动保存"), /* @__PURE__ */ React.createElement(
      "button",
      {
        className: "vk-act",
        style: { marginLeft: "auto" },
        disabled: !!busy || cfg.pitch === 0 && cfg.speed === 1,
        onClick: () => save({ pitch: 0, speed: 1 })
      },
      "恢复原声"
    )), /* @__PURE__ */ React.createElement("div", { className: "vk-line", style: { display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(175px,1fr))", gap: "12px 28px" } }, slider("pitch", "音高", -6, 6, 0.1, (draft.pitch > 0 ? "+" : "") + draft.pitch.toFixed(1) + " 半音", "−6 低沉", "+6 明亮"), slider("speed", "语速", 0.7, 1.5, 0.05, draft.speed.toFixed(2) + " 倍", "0.70 慢", "1.50 快")), clip && /* @__PURE__ */ React.createElement("div", { className: "vk-line" }, /* @__PURE__ */ React.createElement("div", { className: "vk-main" }, /* @__PURE__ */ React.createElement("span", { style: { whiteSpace: "nowrap" } }, "试听调音"), /* @__PURE__ */ React.createElement("audio", { controls: true, style: { width: "100%", height: 36 }, src: "data:audio/wav;base64," + clip.audio }))));
  }
  function ParserFolder() {
    return /* @__PURE__ */ React.createElement("svg", { width: "21", height: "21", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "1.8", strokeLinejoin: "round", strokeLinecap: "round", "aria-hidden": "true" }, /* @__PURE__ */ React.createElement("path", { d: "M2 17.5V6a2 2 0 0 1 2-2h5l2.4 2.6H18a2 2 0 0 1 2 2V10" }), /* @__PURE__ */ React.createElement("path", { d: "M2 17.5 4.4 11a1.6 1.6 0 0 1 1.5-1h15a1.1 1.1 0 0 1 1.1 1.5L19.7 19a1.6 1.6 0 0 1-1.5 1H4a2 2 0 0 1-2-2.5Z" }));
  }
  var parserSites = [
    ["B 站", /* @__PURE__ */ React.createElement("g", { fill: "none", stroke: "currentColor", strokeWidth: "2.3", strokeLinecap: "round" }, /* @__PURE__ */ React.createElement("rect", { x: "3.5", y: "8", width: "25", height: "19", rx: "5" }), /* @__PURE__ */ React.createElement("path", { d: "m10 3 5 5m7-5-5 5M10 15v4m12-4v4" }))],
    ["抖音", /* @__PURE__ */ React.createElement("path", { d: "M17 3h5c.6 4.4 3.4 7 7 7v5a14 14 0 0 1-7-2.4v8a9 9 0 1 1-10-9v5a4 4 0 1 0 5 4Z" })],
    ["快手", /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("circle", { cx: "10", cy: "8", r: "5.2" }), /* @__PURE__ */ React.createElement("circle", { cx: "22", cy: "8", r: "5.2" }), /* @__PURE__ */ React.createElement("path", { fillRule: "evenodd", d: "M7 15h18q3 0 3 3v8q0 3-3 3H7q-3 0-3-3v-8q0-3 3-3Zm9 2a5 5 0 1 0 .01 0Zm0 2.5a2.5 2.5 0 1 1-.01 0Z" }))],
    ["小红书", /* @__PURE__ */ React.createElement("text", { x: "16", y: "20.5", fontSize: "11.5", textAnchor: "middle", fontWeight: "900", textLength: "30", lengthAdjust: "spacingAndGlyphs" }, "小红书")],
    ["微博", /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("path", { fillRule: "evenodd", d: "M3 18Q8 7 15 7q3 0 1.8 5C22 10 25 11 23 15c10 3 4 13-10 13C6 28 0 24 3 18Zm4 3a8.5 5.5-12 1 0 17-3 8.5 5.5-12 1 0-17 3Zm4-1a4 3.6 0 1 1 8 0 4 3.6 0 1 1-8 0Zm1.5 0a1.25 1.25 0 1 0 2.5 0 1.25 1.25 0 1 0-2.5 0Z" }), /* @__PURE__ */ React.createElement("path", { d: "M21 3q9 0 9 9m-9-5q5 0 5 5", fill: "none", stroke: "currentColor", strokeWidth: "2.2", strokeLinecap: "round" }))],
    ["A 站", /* @__PURE__ */ React.createElement("text", { x: "16", y: "21", fontSize: "13", fontWeight: "900", fontStyle: "italic", textAnchor: "middle", textLength: "30", lengthAdjust: "spacingAndGlyphs" }, "AcFun")],
    ["小黑盒", /* @__PURE__ */ React.createElement("g", { stroke: "currentColor", strokeWidth: "2.6", fill: "none", strokeLinejoin: "round" }, /* @__PURE__ */ React.createElement("path", { d: "m16 2 12 7v14l-12 7-12-7V9Z M4 9l12 7 12-7M16 16v14M10 6l12 7v7" }))],
    ["微信视频号", /* @__PURE__ */ React.createElement("path", { fill: "none", stroke: "currentColor", strokeWidth: "3.4", d: "M16 16C10 3 3 6 3 14c0 9 9 13 13 2C22 3 29 6 29 14c0 9-9 13-13 2Z" })],
    ["YouTube", /* @__PURE__ */ React.createElement("path", { fillRule: "evenodd", d: "M2 16C2 6 3 6 16 6s14 0 14 10-1 10-14 10S2 26 2 16Zm11-5v10l9-5Z" })],
    ["TikTok", /* @__PURE__ */ React.createElement("g", { transform: "translate(-1 0)" }, /* @__PURE__ */ React.createElement("path", { d: "M17 3h5c.6 4.4 3.4 7 7 7v5a14 14 0 0 1-7-2.4v8a9 9 0 1 1-10-9v5a4 4 0 1 0 5 4Z", style: { filter: "drop-shadow(2px 1px 0 #a5dcff)" } }))],
    ["Instagram", /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("g", { stroke: "currentColor", strokeWidth: "2.6", fill: "none" }, /* @__PURE__ */ React.createElement("rect", { x: "4", y: "4", width: "24", height: "24", rx: "7" }), /* @__PURE__ */ React.createElement("circle", { cx: "16", cy: "16", r: "5.8" })), /* @__PURE__ */ React.createElement("circle", { cx: "23.2", cy: "8.9", r: "1.65" }))],
    ["X", /* @__PURE__ */ React.createElement("path", { fillRule: "evenodd", d: "M3 4h8l6.5 8.8L25 4h3l-9.1 10.7L29 28h-8l-7.2-9.6L5.6 28H2.5l10-11.5Zm4.3 2.2 15 19.6h2.5L10 6.2Z" })]
  ];
  function ParserMenu({ api, info, close, Close, notify }) {
    const origin = useToolOrigin("parser");
    const { bot, target, updateTools } = info;
    const [enabled, setEnabled] = useState(!info.parserOff);
    const [busy, wait] = useState(false);
    async function toggle() {
      wait(true);
      try {
        const next = await api("roomFeature", { bot, target, feature: "shareParser", enabled: !enabled });
        setEnabled(next);
        updateTools({ parserOff: !next });
      } catch (e) {
        notify(e.message);
      } finally {
        wait(false);
      }
    }
    return /* @__PURE__ */ React.createElement("section", { ref: origin, role: "dialog", "aria-label": "万能解析", className: "fq-popup fq-stickers fd-studio fd-parser", onClick: (e) => e.stopPropagation() }, /* @__PURE__ */ React.createElement("div", { className: "fq-stk-head", style: { height: 76, boxSizing: "border-box", alignItems: "center", paddingInline: 19 } }, /* @__PURE__ */ React.createElement("div", { className: "fq-stk-deco", "aria-hidden": "true" }, Array.from({ length: 6 }, (_, i) => /* @__PURE__ */ React.createElement("span", { key: i }))), /* @__PURE__ */ React.createElement("div", { className: "fq-stk-id" }, /* @__PURE__ */ React.createElement("div", { className: "fq-stk-emblem" }, /* @__PURE__ */ React.createElement(ParserFolder, null)), /* @__PURE__ */ React.createElement("div", { className: "fq-stk-titles" }, /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("b", null, "万能解析")), /* @__PURE__ */ React.createElement("span", null, target.startsWith("g:") ? "群聊" : "私聊", " · ", target.slice(2)))), /* @__PURE__ */ React.createElement("div", { className: "fq-stk-tools fd-tools" }, /* @__PURE__ */ React.createElement(RoomSwitch, { label: "本会话解析总开关", enabled, busy, toggle }), /* @__PURE__ */ React.createElement("button", { className: "fq-stk-close", "aria-label": "关闭万能解析", onClick: close }, /* @__PURE__ */ React.createElement(Close, { size: 17 })))), /* @__PURE__ */ React.createElement("div", { className: "fd-parser-body" }, /* @__PURE__ */ React.createElement("div", { className: "fd-parser-caption" }, /* @__PURE__ */ React.createElement("b", null, "支持平台"), /* @__PURE__ */ React.createElement("span", null, "收到链接或卡片后，自动回传视频或图集")), /* @__PURE__ */ React.createElement("ul", null, parserSites.map(([name, mark]) => /* @__PURE__ */ React.createElement("li", { key: name }, /* @__PURE__ */ React.createElement("svg", { viewBox: "0 0 32 32", "aria-hidden": "true", fill: "currentColor" }, mark), name)))));
  }
  return __toCommonJS(Drawing_exports);
})();
;return FishDrawing})(o.default);const FishMessageRow=o.default.memo(function FishMessageRow({v,stamp,a,r,t,l,u,K,I}){let y=!!v.mine;return o.default.createElement(o.default.Fragment,{key:v.id},stamp&&o.default.createElement("div",{className:"fq-stamp"},Ta(v.ts,!0)),o.default.createElement("div",{className:"fq-line"+(y?" fq-own":"")},o.default.createElement("button",{className:"fq-headshot","aria-label":"查看"+v.nick+"的记忆画像",title:v.nick+" · QQ "+v.uid+" · 记忆画像",onClick:()=>I({profile:y?r:v.uid,own:y?l:void 0})},o.default.createElement(Ga,{api:a,bot:r,thread:t,uid:y?void 0:v.uid,name:v.nick,own:y?l:void 0})),o.default.createElement("div",{className:"fq-word"},o.default.createElement("span",{className:"fq-speaker"},y?v.nick||t.selfNick||u:v.nick,v.owner&&o.default.createElement("i",{className:"fq-owner"},o.default.createElement(ha,{size:11}),"主人"),v.role==="owner"&&o.default.createElement("em",{className:"fq-role fq-role-owner"},"群主"),v.role==="admin"&&o.default.createElement("em",{className:"fq-role fq-role-admin"},"管理"),v.isAgent&&o.default.createElement("em",{className:"fq-role fq-role-ai"},v.reason==="手动发送"?"手动":"Agent")),v.reference&&o.default.createElement(FishQuote,{reference:v.reference,api:a,bot:r,target:K}),(v.art||v.photoCount||v.photoSlots||!v.forwardStatus&&!y&&/\[(?:图片|动画表情)\]/.test(v.text))?o.default.createElement(FishPhotoMessage,{item:v,bot:r,target:K,name:u,api:a,inspect:()=>I({item:v})}):o.default.createElement("button",{className:"fq-bubble"+(v.reason==="工作"?" fq-work":""),onClick:()=>v.reason==="手动发送"?null:I({item:v}),title:v.reason==="手动发送"?"通过 QQ 手动发送":v.reason==="工作"?"查看工作任务":y?"查看本次思考":"查看唤醒判断"},o.default.createElement(o.default.Fragment,null,FishMentions(v),v.text)),["生成中","回复失败","预判中","执行中"].includes(v.state)&&o.default.createElement("small",{className:"fq-status"},v.state)),y&&v.returnCount>0&&o.default.createElement("button",{type:"button",className:"fq-return-count",title:"课堂打回 "+v.returnCount+" 次","aria-label":"查看课堂打回记录，共 "+v.returnCount+" 次",onClick:()=>I({item:{...v,traceOnly:true}})},v.returnCount)))})
function mr({hint,count,schedule,updateTools,updateGreeting,updateMode,api:a,thread:t,bot:r,own:l,name:u,notify:c,Thumb:w,back:s,choose:I,pick:g}){let[p,m]=(0,o.useState)([]),[f,k]=(0,o.useState)(!1),[S,x]=(0,o.useState)(null),[F,z]=(0,o.useState)(!1),[C,T]=(0,o.useState)(!0),[q,H]=(0,o.useState)(!1),O=(0,o.useRef)(),V=(0,o.useRef)(!0),W=(0,o.useRef)(0),Q=(0,o.useRef)(!0),j=(0,o.useRef)(!1),refreshChat=o.useRef(),K=t.target;
 const rowThread=o.useMemo(()=>({target:K,name:t.name,group:t.group,directory:t.directory,id:t.id,selfNick:t.selfNick}),[K,t.name,t.group,t.directory,t.id,t.selfNick])
 const pickRef=o.useRef(I)
 pickRef.current=I
 const pickRow=o.useCallback(value=>pickRef.current(value),[]);
 (0,o.useEffect)(()=>{Q.current=true
 const feed=watchFishPanel(a,'messages',2200,()=>({bot:r,target:K}),(U,prev)=>{
   if(j.current)return false
   x(U.followUp||null)
   if(!W.current)k(U.more)
   if(U.items!==prev?.items)m(old=>{
     if(!W.current)return U.items
     const first=U.items[0]?.id
     if(!first)return []
     const previous=new Set(prev?.items?.map(row=>row.id))
     return old.filter(row=>row.id<first&&(!previous.has(row.id)||U.more&&U.items.length===60)).concat(U.items)
   })
   H(true)
 },()=>H(true))
 refreshChat.current=()=>feed.refresh()
 return()=>{Q.current=false;feed.close()}},[K,r]),(0,o.useLayoutEffect)(()=>{let v=O.current;v&&(typeof V.current=="number"?v.scrollTop=v.scrollHeight-V.current:V.current&&(v.scrollTop=v.scrollHeight))},[p]);let E=async()=>{if(!(j.current||!p.length)){z(!0),j.current=!0;try{let v=await a("messages",{target:K,bot:r,before:p[0].id});if(!Q.current)return;W.current++,V.current=O.current.scrollHeight-O.current.scrollTop,m(D=>v.items.concat(D)),k(v.more)}catch(v){c(v.message)}finally{z(!1),j.current=!1}}};function J(v){let D=v.currentTarget,y=D.scrollHeight-D.clientHeight-D.scrollTop<32;V.current=y,T(y)}let n=()=>{V.current=!0,O.current.scrollTop=O.current.scrollHeight};return o.default.createElement("div",{className:"fq-thread"},o.default.createElement("div",{className:"fq-head"},o.default.createElement("button",{className:"fq-back","aria-label":"返回会话列表",onClick:s},o.default.createElement(ie,{size:20})),o.default.createElement("div",{className:"fq-heading"},o.default.createElement("div",{className:"fq-title"},t.group?o.default.createElement("b",null,t.name):o.default.createElement("button",{className:"fq-link",title:"打开记忆画像",onClick:()=>I({profile:t.id})},o.default.createElement("b",null,t.name)),t.owner&&o.default.createElement("i",{className:"fq-owner"},"主人"),t.mute?o.default.createElement(Se,{size:15}):t.group?o.default.createElement("span",null,"群聊"):null,o.default.createElement("small",null,t.id),o.default.createElement(RoomMemory,{api:a,bot:r,thread:t,notify:c,update:updateMode})),o.default.createElement(Pond.ContextButton,{status:t.context,Book:ve,open:()=>I({context:true}),expanded:!!g?.context})),S?.active&&o.default.createElement("button",{className:"fq-live",title:"回复检查 · "+S.phase,onClick:()=>{let v=p.find(D=>D.id===S.anchor);v&&I({item:v})}},o.default.createElement(Je,{size:14}),o.default.createElement("span",null,S.phase)),o.default.createElement(RoomGreeting,{api:a,bot:r,thread:t,config:schedule,notify:c,update:updateGreeting}),o.default.createElement("button",{className:"fq-dots",title:"发言频率","aria-label":"发言频率设置","aria-expanded":!!g?.rate,onClick:()=>I({rate:!0})},o.default.createElement(Pe,{size:22}))),o.default.createElement("div",{className:"fq-stream",ref:O,onScroll:J},f&&o.default.createElement("button",{className:"fq-earlier",disabled:F,onClick:E},"查看更早的消息"),q&&!p.length&&o.default.createElement("div",{className:"fq-welcome"},o.default.createElement(ba,{size:36}),o.default.createElement("b",null,"这里还没有消息"),o.default.createElement("span",null,"收到的消息和肥鱼的回复会出现在这里")),p.map((v,D)=>o.default.createElement(FishMessageRow,{key:v.id,v,stamp:!D||v.ts-p[D-1].ts>=3e5,a,r,t:rowThread,l,u,K,I:pickRow}))),!C&&o.default.createElement("button",{className:"fq-bottom","aria-label":"跳到最新消息",onClick:n},o.default.createElement(ia,{size:19})),o.default.createElement(FishPaint.Compose,{parserOff:t.parserOff,voiceOff:t.voiceOff,drawOff:t.drawOff,stickerOff:t.stickerOff,globalOff:schedule?.stickers===false,updateTools,hint,count,api:a,bot:r,target:K,choose:I,notify:c,Smile:me,blocked:!!t.mute,refresh:()=>{n();refreshChat.current?.()}}))}function FishSlash({size=20}){return o.default.createElement("svg",{width:size,height:size,viewBox:"0 0 24 24",stroke:"currentColor",strokeWidth:"2",fill:"none",strokeLinecap:"round",strokeLinejoin:"round","aria-hidden":"true"},o.default.createElement("path",{d:"M10 4 4 20"}),o.default.createElement("path",{d:"M14 6l6 6-6 6"}))}function FishCommands({close,config}){const[copied,set]=o.default.useState("");const timer=o.default.useRef();o.default.useEffect(()=>()=>clearTimeout(timer.current),[]);async function copy(text){try{await navigator.clipboard.writeText(text);set(text)}catch{set("!"+text)}clearTimeout(timer.current);timer.current=setTimeout(()=>set(""),1800)}const row=(text,tip)=>o.default.createElement("button",{type:"button",className:"fc-item",onClick:()=>copy(text),"aria-label":"\u590D\u5236 "+text},o.default.createElement("span",null,o.default.createElement("b",null,text),o.default.createElement("small",null,tip)),o.default.createElement("span",{className:"fc-copy","aria-live":"polite"},copied===text?"\u5DF2\u590D\u5236":copied==="!"+text?"\u8BF7\u624B\u52A8\u590D\u5236":o.default.createElement("svg",{width:"17",height:"17",viewBox:"0 0 24 24",stroke:"currentColor",fill:"none",strokeWidth:"1.8"},o.default.createElement("rect",{x:"8",y:"8",width:"13",height:"13",rx:"3"}),o.default.createElement("path",{d:"M15 5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2"}))));return o.default.createElement("div",{role:"dialog","aria-label":"QQ \u6307\u4EE4",className:"fq-popup fq-directory fc-box",onClick:ev=>ev.stopPropagation()},o.default.createElement(Ja,{icon:FishSlash,title:"QQ \u6307\u4EE4",close}),o.default.createElement("div",{className:"fc-body"},o.default.createElement("div",{className:"fc-hint"},o.default.createElement("strong",null,"\u4EC5\u9650\u4E3B\u4EBA")," \u70B9\u51FB\u590D\u5236\uFF0C\u5728\u76EE\u6807 QQ \u4F1A\u8BDD\u4E2D\u53D1\u9001\u3002"),o.default.createElement("h4",null,"\u4F1A\u8BDD\u7BA1\u7406"),row("/\u6E05\u7A7A\u4E0A\u4E0B\u6587","从这里开始新对话，保留聊天记录和长期记忆。"),row("/compact","整理前情摘要，下一轮接上最近 10 条原话。可附重点说明。"),o.default.createElement("h4",null,"\u72EC\u7ACB\u5DE5\u4F5C ",o.default.createElement("small",null,config?.workEnabled?"\u5DF2\u5F00\u542F":"\u5728\u300C\u966A\u4F34\u300D\u4E2D\u5F00\u542F\u6D3E\u6D3B")),row("主人私聊","直接说要做的事，肥鱼可以使用 DSH 工作工具。"),row("/dsh 任务内容","兼容旧指令，单独派发任务。"),row("/dsh 新建 任务内容","另开独立会话。"),row("/dsh 继续 T1 补充要求","继续指定任务，补充要求可省略。"),row("/dsh \u72B6\u6001","\u67E5\u770B\u5F53\u524D\u4F1A\u8BDD\u7684\u4EFB\u52A1\u8FDB\u5EA6\uFF0C\u53EF\u8FFD\u52A0\u7F16\u53F7\u3002"),row("/dsh \u53D6\u6D88 T1","\u5C06 T1 \u6362\u6210\u8981\u505C\u6B62\u7684\u4EFB\u52A1\u7F16\u53F7\u3002"),row("/dsh \u5E2E\u52A9","\u67E5\u770B\u6D3E\u6D3B\u3001\u67E5\u8BE2\u548C\u53D6\u6D88\u7684\u7528\u6CD5\u3002")))}
const {Notice:FishSleepNotice,Panel:_sq,label:fishSleepLabel,useNow:useFishClock,isSleeping:fishSleeping}=(()=>{
const FishMoon=xa,FishArrow=na
function sleepRanges(c) {
  const spans = [];
  function add(start, end, kind) {
    if (!Number.isFinite(start) || !Number.isFinite(end) || start === end) return;
    if (start < end) spans.push({ start, end, kind });
    else {
      spans.push({ start, end: 1440, kind });
      if (end) spans.push({ start: 0, end, kind });
    }
  }
  add(c.quietStart * 60, c.quietEnd * 60, "night");
  if (c.napEnabled) add(c.napStart, c.napEnd, "nap");
  return spans;
}
function quiet(c, date = /* @__PURE__ */ new Date()) {
  if (c.sleepWindows) return c.sleepWindows.some(([start, end]) => start <= +date && +date < end);
  const minute = date.getHours() * 60 + date.getMinutes();
  return sleepRanges(c).some(({ start, end }) => start <= minute && minute < end);
}
function awakeHours(c) {
  let total = 0, until = 0;
  for (const { start, end } of sleepRanges(c).sort((a, b) => a.start - b.start)) {
    total += Math.max(0, end - Math.max(start, until));
    until = Math.max(until, end);
  }
  return (1440 - total) / 60;
}
function useFishClock() {
  const [now, set] = d.useState(() => /* @__PURE__ */ new Date());
  d.useEffect(() => {
    let timer;
    function refresh() {
      clearTimeout(timer);
      set(/* @__PURE__ */ new Date());
      timer = setTimeout(refresh, 6e4 - Date.now() % 6e4);
    }
    refresh();
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);
  return now;
}
function FishSleepNotice({ config,dream }) {
  const active = quiet(config, useFishClock());
  return /* @__PURE__ */ d.default.createElement("div", { className: "fish-rest-wrap", "data-active": active, "aria-hidden": !active }, /* @__PURE__ */ d.default.createElement("span", { className: "fish-rest", role: "status" }, /* @__PURE__ */ d.default.createElement(FishMoon, { size: 15, "aria-hidden": "true" }), dream?.running?"大肥鱼正在做梦":dream?.done?"大肥鱼睡得很香":"大肥鱼睡眠休息中"));
}
function fishTime(minute) {
  return [Math.floor(minute / 60), minute % 60].map((n) => String(n).padStart(2, "0")).join(":");
}
function fishSleepLabel(c) {
  const items = [];
  if (c.quietStart !== c.quietEnd) items.push("夜间约 " + fishTime(c.quietStart * 60) + " \u2013 " + fishTime(c.quietEnd * 60));
  if (c.napEnabled) items.push("午睡约 " + fishTime(c.napStart) + " \u2013 " + fishTime(c.napEnd));
  return items.join(" \xB7 ") || "\u7761\u7720\u65F6\u6BB5\u5DF2\u5173\u95ED";
}
function FishSleepPeriod({ nap = false, enabled, toggle, start, end, change, busy }) {
  const label = nap ? "\u5348\u7761" : "\u591C\u95F4\u7761\u7720";
  const step = nap ? 15 : 60;
  const times = Array.from({ length: 1440 / step }, (_, n) => n * step);
  const pick = (first) => {
    const value = first ? start : end;
    const options = times.includes(value) ? times : [...times, value].sort((a, b) => a - b);
    return /* @__PURE__ */ d.default.createElement("label", null, /* @__PURE__ */ d.default.createElement("span", null, first ? "\u5F00\u59CB" : "\u7ED3\u675F", nap ? "\u5348\u7761" : "\u7761\u7720"), /* @__PURE__ */ d.default.createElement(
      _Sel,
      {
        "aria-label": (first ? "\u5F00\u59CB" : "\u7ED3\u675F") + (nap ? "\u5348\u7761" : "\u7761\u7720") + "\u65F6\u95F4",
        value,
        disabled: !enabled || busy,
        onChange: (ev) => {
          const n = +ev.target.value;
          change(first ? [n, end] : [start, n]);
        }
      },
      options.map((n) => /* @__PURE__ */ d.default.createElement("option", { key: n, value: n }, fishTime(n)))
    ));
  };
  const presets = [["\u6807\u51C6", 23, 8], ["\u591C\u732B", 0, 8], ["\u665A\u7761", 1, 9], ["\u65E9\u7761", 22, 7]];
  return /* @__PURE__ */ d.default.createElement("div", { className: "fish-period" + (nap ? " is-nap" : "") }, /* @__PURE__ */ d.default.createElement("button", { type: "button", disabled: busy, role: "switch", "aria-label": label, "aria-checked": enabled, className: "pf-toggle fq-sleep-switch", onClick: () => toggle(!enabled) }, /* @__PURE__ */ d.default.createElement("span", null, label), /* @__PURE__ */ d.default.createElement("i", null)), /* @__PURE__ */ d.default.createElement("div", { className: "fq-sleep-drawer" + (enabled ? " open" : ""), "aria-hidden": !enabled }, /* @__PURE__ */ d.default.createElement("div", { className: "fq-sleep-drawer-inner" }, /* @__PURE__ */ d.default.createElement("div", { className: "fq-sleep-grid" }, pick(true), /* @__PURE__ */ d.default.createElement("div", { className: "fq-sleep-arrow" }, end < start && /* @__PURE__ */ d.default.createElement("em", null, "\u6B21\u65E5"), /* @__PURE__ */ d.default.createElement(FishArrow, { size: 15 })), pick(false)), !nap && /* @__PURE__ */ d.default.createElement("div", { className: "fq-sleep-presets" }, presets.map(([name, a, b]) => /* @__PURE__ */ d.default.createElement("button", { type: "button", key: name, disabled: busy, "aria-pressed": start === a * 60 && end === b * 60, onClick: () => change([a * 60, b * 60]) }, /* @__PURE__ */ d.default.createElement("b", null, name), /* @__PURE__ */ d.default.createElement("span", null, String(a).padStart(2, "0"), "\u2013", String(b).padStart(2, "0"))))))));
}
function _sq({ api, config: c, notify, close, dismiss, guard, onSave }) {
  const now = useFishClock();
  const [night, setNight] = d.useState(c.quietStart !== c.quietEnd);
  const [nap, setNap] = d.useState(!!c.napEnabled);
  const [[a, b], changeNight] = d.useState(night ? [c.quietStart * 60, c.quietEnd * 60] : [1380, 480]);
  const [[x, y], changeNap] = d.useState([c.napStart ?? 750, c.napEnd ?? 810]);
  const [busy, setBusy] = d.useState(false);
  const draft = { quietStart: night ? a / 60 : 0, quietEnd: night ? b / 60 : 0, napEnabled: nap, napStart: x, napEnd: y };
  const dirty = night !== (c.quietStart !== c.quietEnd) || (night && (a !== c.quietStart * 60 || b !== c.quietEnd * 60)) || nap !== !!c.napEnabled || x !== (c.napStart ?? 750) || y !== (c.napEnd ?? 810);
  const error = night && a === b ? "\u591C\u95F4\u8D77\u6B62\u65F6\u95F4\u4E0D\u80FD\u76F8\u540C" : nap && x === y ? "\u5348\u7761\u8D77\u6B62\u65F6\u95F4\u4E0D\u80FD\u76F8\u540C" : "";
  const ranges = sleepRanges(draft);
  const minute = now.getHours() * 60 + now.getMinutes();
  const resting = quiet(c, now);
  const duration = Math.round(1440 - awakeHours(draft) * 60);
  const total = (duration >= 60 ? Math.floor(duration / 60) + " \u5C0F\u65F6" : "") + (duration % 60 ? " " + duration % 60 + " \u5206\u949F" : "");
  async function save() {
    if (busy || error) return false;
    setBusy(true);
    try {
      const result = await api("saveQuiet", draft);
      onSave(result);
      notify(night || nap ? "\u7761\u7720\u65F6\u6BB5\u5DF2\u66F4\u65B0" : "\u5DF2\u5173\u95ED\u7761\u7720\u65F6\u6BB5");
      return true;
    } catch (e) {
      notify(e.message);
      return false;
    } finally {
      setBusy(false);
    }
  }
  Za(guard, "\u7761\u7720\u65F6\u6BB5", dirty, busy, save);
  return /* @__PURE__ */ d.default.createElement("div", { role: "dialog", "aria-label": "\u7761\u7720\u65F6\u6BB5", className: "fq-popup fq-directory fq-quiet", onClick: (event) => event.stopPropagation() }, /* @__PURE__ */ d.default.createElement(Ja, { icon: _ac, title: "\u7761\u7720\u65F6\u6BB5", close, desc: dirty && /* @__PURE__ */ d.default.createElement("i", { className: "fq-unsaved" }, "\u672A\u4FDD\u5B58") }), /* @__PURE__ */ d.default.createElement("div", { className: "fish-rest-body" }, /* @__PURE__ */ d.default.createElement("div", { className: "fq-sleep-hero" + (ranges.length ? " is-on" : "") + (resting ? " is-now" : "") }, /* @__PURE__ */ d.default.createElement("div", { className: "fq-sleep-sky", "aria-hidden": "true" }, /* @__PURE__ */ d.default.createElement("span", null), /* @__PURE__ */ d.default.createElement("span", null), /* @__PURE__ */ d.default.createElement("span", null), /* @__PURE__ */ d.default.createElement(FishMoon, { size: 32 })), /* @__PURE__ */ d.default.createElement("div", { className: "fq-sleep-badge" }, /* @__PURE__ */ d.default.createElement("i", null), dirty ? "\u65F6\u6BB5\u9884\u89C8" : resting ? "\u6B63\u5728\u4F11\u606F" : ranges.length ? "\u5DF2\u5F00\u542F" : "\u5DF2\u5173\u95ED"), /* @__PURE__ */ d.default.createElement("div", { className: "fq-sleep-clock" }, /* @__PURE__ */ d.default.createElement("b", null, error || (duration ? "每天休息约 " + total : "\u5168\u5929\u6E05\u9192")), !error && /* @__PURE__ */ d.default.createElement("small", null, night && /* @__PURE__ */ d.default.createElement("span", null, "\u591C\u95F4"), nap && /* @__PURE__ */ d.default.createElement("span", { className: "gold" }, "\u5348\u7761"))), /* @__PURE__ */ d.default.createElement("div", { className: "fq-sleep-timeline", "aria-label": fishSleepLabel(draft) }, /* @__PURE__ */ d.default.createElement("div", { className: "fq-sleep-track" }, ranges.map(({ start, end, kind }, i) => /* @__PURE__ */ d.default.createElement("span", { key: kind + i, className: "fq-sleep-seg " + kind, style: { left: start / 14.4 + "%", width: (end - start) / 14.4 + "%" } })), /* @__PURE__ */ d.default.createElement("i", { className: "fq-sleep-now", style: { left: minute / 14.4 + "%" }, title: "\u5F53\u524D\u65F6\u95F4 " + fishTime(minute) })), /* @__PURE__ */ d.default.createElement("div", { className: "fq-sleep-ticks" }, ["00", "06", "12", "18", "24"].map((n) => /* @__PURE__ */ d.default.createElement("span", { key: n }, n))))), /* @__PURE__ */ d.default.createElement(FishSleepPeriod, { enabled: night, toggle: setNight, start: a, end: b, change: changeNight, busy }), /* @__PURE__ */ d.default.createElement(FishSleepPeriod, { nap: true, enabled: nap, toggle: setNap, start: x, end: y, change: changeNap, busy }), /* @__PURE__ */ d.default.createElement("div", { className: "fq-sleep-rule" }, /* @__PURE__ */ d.default.createElement(Se, { size: 16 }), /* @__PURE__ */ d.default.createElement("div", null, /* @__PURE__ */ d.default.createElement("strong", null, "\u7FA4\u91CC @ \u6216\u79C1\u804A\uFF0C\u5524\u9192\u5F53\u524D\u4F1A\u8BDD 2 \u5206\u949F"), /* @__PURE__ */ d.default.createElement("small", null, "\u518D\u6B21 @ \u6216\u79C1\u804A\u4F1A\u91CD\u65B0\u8BA1\u65F6\u3002\u8BFE\u5802\u3001\u7B14\u8BB0\u548C\u81EA\u52A8\u6F2B\u6E38\u4ECD\u6682\u505C\u3002")))), /* @__PURE__ */ d.default.createElement(Ya, { action: "\u4FDD\u5B58\u65F6\u6BB5", save, busy, dirty, disabled: !!error, done: dismiss }, /* @__PURE__ */ d.default.createElement(FishSleepNotice, { config: c }), /* @__PURE__ */ d.default.createElement("span", null, dirty ? "\u4FDD\u5B58\u540E\u7ACB\u5373\u751F\u6548" : "睡觉和醒来的时间会自然浮动")));
}

return {Notice:FishSleepNotice,Panel:_sq,label:fishSleepLabel,useNow:useFishClock,isSleeping:quiet}
})();function at({api:a,own:t,name:r,notify:l,leave:u,onScope:c,Thumb:w,config:cf,Stickers:_St,artCount:_acnt,artHint:_artHint,launch:_ln,onLaunchDone:_lnd}){const listFeed=o.useRef(null),refreshContexts=o.useCallback(()=>listFeed.current?.refresh(),[]);let[s,I]=(0,o.useState)({items:[]}),[g,p]=(0,o.useState)(""),[m,f]=(0,o.useState)(""),[k,S]=(0,o.useState)(!1),[x,F]=(0,o.useState)(0),[z,C]=(0,o.useState)(!1);(0,o.useEffect)(()=>{const feed=watchFishPanel(a,'conversations',3500,()=>({}),N=>{I(N);S(true)},err=>{l(err.message);S(true)},{refresh:!!x})
 listFeed.current=feed;return()=>{listFeed.current=null;feed.close()}},[x]);let T=s.items.filter(n=>(n.name+" "+n.id).toLowerCase().includes(g.trim().toLowerCase())),q=s.items.find(n=>n.target===m)||s.items[0];(0,o.useEffect)(()=>{q?.target&&!s.items.some(n=>n.target===m)&&f(q.target)},[q?.target]);let{panel:H,closing:_cl,reveal:O,close:V,dismiss:W,guard:Q,warning:j}=Ho(u);(0,o.useEffect)(()=>{H&&l("")},[H]);(0,o.useEffect)(()=>{_ln?.panel&&(O(_ln.panel),_lnd?.())},[_ln?.id]);let K={api:a,guard:Q,close:V,dismiss:W,notify:l,Face:Ga,bot:H?.bot,thread:H?.thread},E=n=>O({bot:s.bot,thread:q,...n}),J=()=>O({directory:!0}),_sl=fishSleeping(cf,useFishClock());
 const openToolRef=o.useRef(E)
 openToolRef.current=E
 const openChatTool=o.useCallback(data=>openToolRef.current(data),[])
 const chatBody=o.useMemo(()=>q&&o.default.createElement(mr,{hint:_artHint,count:_acnt,schedule:cf,updateTools:patch=>I(prev=>prev.bot!==s.bot?prev:{...prev,items:prev.items.map(row=>row.target===q.target?{...row,...patch}:row)}),updateGreeting:value=>I(prev=>prev.bot!==s.bot?prev:{...prev,items:prev.items.map(row=>row.target===q.target?{...row,sleepGreeting:value}:row)}),updateMode:value=>I(prev=>prev.bot!==s.bot?prev:{...prev,items:prev.items.map(row=>row.target===q.target?{...row,memoryMode:value}:row)}),key:s.bot+":"+q.target,api:a,bot:s.bot,thread:q,own:t,name:r,Thumb:w,notify:l,back:()=>C(!1),choose:openChatTool,pick:H?.rate||H?.context?H:null}),[q,s.bot,a,t,r,w,l,cf,_artHint,_acnt,H?.rate,H?.context,openChatTool])
 return o.default.createElement("div",{className:"fq" +(z?" fq-open":"")},o.default.createElement("aside",{className:"fq-rail"},o.default.createElement("div",{className:"fq-rail-bottom"},o.default.createElement("button",{className:"fr-compass",title:"漫游","aria-label":"漫游","aria-expanded":!!H?.roam,onClick:()=>O({roam:true})},o.default.createElement(Ue,{size:20})),o.default.createElement("button",{className:"fq-commands",title:"QQ 指令","aria-label":"QQ 指令","aria-expanded":!!H?.commands,onClick:()=>O({commands:!0})},o.default.createElement(FishSlash,{})),o.default.createElement("button",{className:"fq-rail-sleep"+(_sl?" sleeping":""),"aria-label":"睡眠时段",onClick:()=>O({quiet:!0}),title:fishSleepLabel(cf)+(_sl?"（睡眠中）":""),"aria-expanded":!!H?.quiet},o.default.createElement(_ac,{size:20}),_sl&&o.default.createElement("i",{className:"fq-sleep-dot"})),o.default.createElement("button",{className:"fq-directory-entry","aria-label":"勾选生效会话",onClick:J,title:"勾选生效会话","aria-expanded":!!H?.directory},o.default.createElement(Xe,{size:20}),k&&s.bot&&s.items.length<=1&&o.default.createElement("i",{className:"fq-sleep-dot","aria-hidden":true})))),o.default.createElement("div",{className:"fq-side"},o.default.createElement("div",{className:"fq-find"},o.default.createElement("label",null,o.default.createElement(ce,{size:16}),o.default.createElement("input",{placeholder:"搜索会话","aria-label":"搜索会话",value:g,onChange:n=>p(n.target.value)})),o.default.createElement("button",{className:"fq-refresh","aria-label":"刷新会话名称",title:"刷新会话名称",onClick:()=>F(n=>n+1)},o.default.createElement(Le,{size:15}))),o.default.createElement("div",{className:"fq-list"},T.map(n=>o.default.createElement("button",{key:n.target,className:"fq-contact","aria-pressed":q?.target===n.target,title:n.name+" · "+n.id,onClick:v=>{if(!n.group&&v.target.closest(".fq-face"))return O({bot:s.bot,thread:n,profile:n.id});f(n.target),C(!0)}},o.default.createElement(Ga,{api:a,bot:s.bot,thread:n}),o.default.createElement("div",null,o.default.createElement("div",null,o.default.createElement("b",null,n.name),n.owner&&o.default.createElement("i",{className:"fq-pinned",title:"主人 · 置顶"},o.default.createElement(Ae,{size:11}),"主人"),o.default.createElement("small",null,n.ts?Ta(n.ts):"")),o.default.createElement("div",null,o.default.createElement("span",null,n.preview),n.mute&&o.default.createElement(Se,{size:13}))))),!T.length&&(k&&!s.items.length?o.default.createElement("div",{className:"fq-start"},o.default.createElement(va,{size:28}),o.default.createElement("b",null,"选择生效会话"),o.default.createElement("button",{className:"fq-link",onClick:J},"选择好友和群聊",o.default.createElement(re,{size:15}))):o.default.createElement("small",{className:"fq-none"},k?"没有匹配的会话":"正在读取会话…"))),o.default.createElement("div",{className:"fq-foot"},o.default.createElement(ze,{size:13}),"白名单 · ",s.items.length," 个会话")),q&&chatBody,!q&&o.default.createElement("div",{className:"fq-welcome"},o.default.createElement(Ie,{size:28}),o.default.createElement("b",null,"先选几个熟悉的会话吧"),o.default.createElement("button",{className:"fq-save",onClick:J},"勾选生效会话")),H&&o.default.createElement("div",{className:"fq-shade"+(H.roam||H.commands||H.directory||H.quiet?" fq-from-left":H.remove?" fq-confirm":H.context||H.parser||H.voice||H.stickers||H.drawing||H.profile?" fq-center":"")+(_cl?" fq-closing":""),onPointerDown:n=>{n.currentTarget.dataset.backdrop=n.target===n.currentTarget?"yes":"no"},onClick:n=>{if(n.target===n.currentTarget&&n.currentTarget.dataset.backdrop==="yes")V()}},H.roam?o.default.createElement(RoamDrawer,{close:V,guard:Q}):H.commands?o.default.createElement(FishCommands,{close:V,config:cf}):H.directory?o.default.createElement(Oo,{...K,book:s,onScope:n=>{c(n),F(v=>v+1),p(""),C(!1)}}):H.quiet?o.default.createElement(_sq,{...K,config:cf,onSave:n=>c(n)}):H.parser?o.default.createElement(FishPaint.ParserMenu,{api:a,info:H.parser,close:V,Close:se,notify:l}):H.voice?o.default.createElement(FishPaint.Voice,{api:a,info:H.voice,close:V,Close:se,notify:l}):H.drawing?o.default.createElement(FishPaint.Studio,{api:a,info:H.roomTools,Select:_Sel,close:V,guard:Q,useGuard:Za,Close:se,Save:Me,notify:l}):H.stickers&&_St?o.default.createElement(_St,{close:V,roomTools:H.roomTools,initialTab:H.subTab}):H.profile?o.default.createElement(Uo,{...K,uid:H.profile,own:H.own,key:H.bot+":"+H.thread.target+":"+H.profile}):H.remove?o.default.createElement(RemoveConversation,{...K,onRemoved:n=>{c(n),I(v=>({...v,items:v.items.filter(item=>item.target!==H.thread.target)})),F(v=>v+1),p(""),f(""),C(!1)}}):H.context?o.default.createElement(Pond.ContextPanel,{...K,key:H.bot+":"+H.thread.target,Header:Ja,Book:ve,icons:{Pen:Aa,Check:ye,Close:se},refresh:refreshContexts,thread:s.bot===H.bot?s.items.find(row=>row.target===H.thread.target):null}):H.rate?o.default.createElement(zo,{...K,person:H.person,RateField:cr,onRemove:()=>O({bot:H.bot,thread:H.thread,remove:true})}):o.default.createElement(pr,{...K,item:H.item,onMember:n=>E({rate:!0,person:n})})),j)}var Eo=`.pf .fq .fq-thread {
  --fd-height: clamp(114px, 16vh, 154px);
  grid-template-rows: 66px minmax(0, 1fr) var(--fd-height);
}
.pf .fq-thread .fq-bottom {
  bottom: calc(var(--fd-height) + 12px);
}
.pf .fd-bar [data-fd-tool='parser']:hover svg { animation: fq-wink .5s var(--spring); }
.pf .fq-popup.fq-stickers.fd-studio.fd-parser { width:min(590px,100%); height:auto; max-height:100%; }
.pf .fd-parser-body { padding:18px 20px 21px; overflow:auto; container-type:inline-size; }
.pf .fd-parser-caption { display:flex; align-items:baseline; gap:10px; flex-wrap:wrap; margin-bottom:14px; color:#6281a8; font-size:12px; }
.pf .fd-parser-caption b { color:#103665; font-size:15px; }
.pf .fd-parser ul { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:10px; padding:0; margin:0; list-style:none; }
.pf .fd-parser li { display:flex; align-items:center; justify-content:center; flex-direction:column; gap:7px; padding:12px 0 11px; background:#fff; border:1px solid #dbeaff; border-radius:11px; font-size:13px; line-height:18px; font-weight:600; color:#284a74; }
.pf .fd-parser li svg { width:33px; height:33px; padding:5px; box-sizing:content-box; border-radius:12px; color:#fff; background:linear-gradient(145deg,#53b3ff,#1670fc); box-shadow:0 3px 7px #1670fc22,inset 0 1px 2px #ffffff70; }
@container (max-width:425px) { .pf .fd-parser ul { grid-template-columns:repeat(3,minmax(0,1fr)); } }
@container (max-width:286px) { .pf .fd-parser ul { grid-template-columns:repeat(2,minmax(0,1fr)); } }

.pf .fd-compose {
  display: grid;
  grid-template-rows: 30px minmax(0, 1fr) 30px;
  gap: 4px;
  padding: 6px 15px 10px;
  background: linear-gradient(130deg, #fcfeff, #f8fbff);
  border-top: 1px solid #dceaf9;
  transition: box-shadow 0.2s;
}
.pf .fd-compose:focus-within {
  box-shadow: inset 0 2px 0 #97c7ff;
}
.pf .fd-bar,
.pf .fd-send,
.pf .fd-actions,
.pf .fd-line,
.pf .fd-row {
  display: flex;
  align-items: center;
  gap: 9px;
}
.pf .fd-bar {
  gap: 3px;
  margin-left: -6px;
}
.pf .fd-bar button {
  position: relative;
  display: grid;
  place-items: center;
  color: #48678c;
  width: 32px;
  height: 30px;
  border-radius: 9px;
  transition:
    color 0.16s,
    background 0.16s;
}
.pf .fd-bar button:hover,
.pf .fd-row button:hover {
  background: #e5f1ff;
  color: var(--blue);
}
.pf .fd-bar i {
  position: absolute;
  top: 2px;
  right: 2px;
  background: #2580ff;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  outline: 2px solid white;
}
.pf .fq .fd-compose textarea {
  margin: 0;
  border: none;
  box-shadow: none;
  outline: none;
  resize: none;
  padding: 0;
  min-height: 0;
  min-width: 0;
  width: 100%;
  height: 100%;
  background: transparent;
  font: inherit;
  font-size: 14px;
  line-height: 1.55;
  color: #15365c;
  scrollbar-width: thin;
}
.pf .fd-compose textarea::placeholder {
  color: #8ca3c0;
}
.pf .fd-actions {
  flex: none;
}
.pf .fd-send,
.pf .fd-actions {
  justify-content: flex-end;
}
.pf .fd-send span {
  color: #7792b0;
  font-size: 11px;
}
.pf .fd-send .pf-btn {
  height: 29px;
  min-height: 0;
  padding: 0 23px;
  border-radius: 9px;
}
.pf .fd-bar [data-fd-tool='drawing']:hover svg,
.pf .fd-bar [data-fd-tool='stickers']:hover svg {
  animation: fq-wink 0.5s var(--spring);
}
.pf .fq-shade.fq-center:not(.fq-closing):has(> .fq-stickers) {
  animation-name: pf-fade-in;
}
.pf .fq-shade.fq-center > .fq-popup.fq-stickers {
  transform-origin: 50% 100%;
  animation: fd-tool-in 0.3s var(--ease) both;
}
.pf .fq-shade.fq-center.fq-closing > .fq-popup.fq-stickers {
  animation: fd-tool-out 0.19s cubic-bezier(0.4, 0, 1, 1) forwards;
}
@keyframes fd-tool-in {
  from {
    opacity: 0;
    transform: scale(0.28);

  }
  to {
    opacity: 1;
    transform: scale(1);

  }
}
@keyframes fd-tool-out {
  from {
    opacity: 1;
    transform: none;
  }
  to {
    opacity: 0;
    transform: scale(0.32);
  }
}
.pf .fq-popup.fq-stickers.fd-studio {
  width: min(530px, 100%);
  height: min(642px, 100%);
}
.pf .fd-studio .fd-tabs {
  margin: 14px 18px 0;
}
.pf .fd-studio .fq-scopes {
  background: #e7f1fc;
  border: 1px solid #dce9f8;
}
.pf .fd-studio .fq-scopes button {
  font-weight: 600;
  font-size: 13px;
  min-height: 32px;
}
.pf .fd-studio .fq-scopes button[aria-pressed='true'] {
  box-shadow: 0 2px 6px #2357a515;
}
.pf .fd-studio fieldset {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 0;
  border: none;
  min-width: 0;
  margin: 0;
}
.pf .fd-studio .fd-scroll {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
}
.pf .fd-studio .fd-toggle {
  display: flex;
  align-items: center;
  gap: 7px;
  color: #597591;
  font-size: 12px;
}

.pf .fq-stk-head .fq-stk-tools {
  position: relative;
  z-index: 1;
  display: flex;
  align-items: center;
  gap: 12px;
  flex: none;
}
.pf .fq-stk-head button.fd-room-switch {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 0;
  border: 0;
  background: transparent;
  font-size: 12px;
  font-weight: 400;
  color: #597591;
  white-space: nowrap;
  line-height: 1.35;
  text-align: center;
}
.pf .fq-stk-head .fd-room-switch[aria-checked='true'] { color: #1266cb; }
.pf .fd-room-switch span span { display: block; font-size: 10px; color: #6382a4; }
.pf .fd-room-switch i { display: block; flex: none; }
.pf .fd-toggle i {
  position: relative;
  width: 32px;
  height: 18px;
  border-radius: 14px;
  background: #b5c9de;
  transition: background 0.2s;
}
.pf .fd-toggle i:after {
  content: '';
  position: absolute;
  left: 3px;
  top: 3px;
  width: 12px;
  height: 12px;
  border-radius: 50%;
  background: white;
  transition: transform 0.22s var(--spring);
}
.pf .fd-toggle[aria-checked='true'] i {
  background: var(--blue);
}
.pf .fd-toggle[aria-checked='true'] i:after {
  transform: translateX(14px);
}
.pf .fd-studio .fd-upload {
  width: 100%;
  height: 124px;
  display: flex;
  flex-direction: column;
  gap: 5px;
  align-items: center;
  justify-content: center;
  color: var(--blue);
  background: #eff7ff;
  border: 1px dashed #afcff8;
  border-radius: 14px;
  transition: background 0.18s;
}
.pf .fd-studio .fd-upload:hover {
  background: #e5f2ff;
  border-color: var(--blue);
}
.pf .fd-studio small,
.pf .fd-studio p {
  display: block;
  font-size: 12px;
  color: #6382a7;
  margin: 0;
  line-height: 1.55;
}
.pf .fd-row {
  background: #fff;
  padding: 9px 10px;
  border: 1px solid #deebf9;
  border-radius: 12px;
}
.pf .fd-row > div {
  flex: 1;
  min-width: 0;
  overflow-wrap: anywhere;
}
.pf .fd-row button {
  font-size: 12px;
  color: #4270a8;
  padding: 5px;
  border-radius: 7px;
  flex: none;
}
.pf .fd-row img {
  width: 48px;
  height: 48px;
  object-fit: contain;
  border-radius: 8px;
  background: #f3f8ff;
}
.pf .fd-edit {
  display: grid;
  grid-template-columns: minmax(90px, 1fr) minmax(0, 1.55fr);
  gap: 14px;
  align-items: start;
}
.pf .fd-edit img {
  width: 100%;
  height: 240px;
  object-fit: contain;
  border: 1px solid #dbe9f7;
  border-radius: 12px;
  background: white;
}
.pf .fd-edit > div {
  display: grid;
  gap: 12px;
  min-width: 0;
}
.pf .fd-edit .fd-person .fl-chips {
  position: relative;
  padding-right: 28px;
}
.pf .fd-person .fl-chips[data-suggestions]::after {
  content: '';
  position: absolute;
  right: 13px;
  top: 50%;
  width: 6px;
  height: 6px;
  border-right: 1.5px solid #5b7fa6;
  border-bottom: 1.5px solid #5b7fa6;
  transform: translateY(-70%) rotate(45deg);
  transition: transform .2s var(--ease);
  pointer-events: none;
}
.pf .fd-person .fl-chips:has([aria-expanded=true])::after {
  transform: translateY(-25%) rotate(225deg);
  border-color: var(--blue);
}
.pf .fd-person .fq-qq-list button {
  display: flex;
  align-items: center;
  font-size: 13px;
}
.pf .fd-person-preview,
.pf .fd-person-preview img {
  display: grid;
  place-items: center;
  flex: none;
  width: 28px;
  height: 28px;
  border-radius: 7px;
  object-fit: cover;
  object-position: center top;
}
.pf .fd-person .fq-qq-name {
  max-width: 55%;
  flex-shrink: 0;
  font-weight: 600;
}
.pf .fd-person-alias {
  color: var(--muted);
  font-size: 12px;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.pf .fd-edit .fl-chips {
  cursor: text;
}
.pf .fd-edit .fl-chips input:not([type='file']) {
  width: auto;
  flex-basis: 72px;
  height: 26px;
  padding: 0 4px;
  border: 0;
  background: transparent;
  box-shadow: none;
}
.pf .fd-edit .fl-chips button {
  line-height: 1.45;
}
.pf .fd-studio .fd-control,
.pf .fd-studio label {
  display: flex;
  flex-direction: column;
  gap: 5px;
  font-size: 12px;
  color: #44658b;
  min-width: 0;
  flex: 1;
}
.pf .fd-studio input:not([type='file']) {
  display: block;
  color: #17365d;
  background: white;
  border: 1px solid #d6e6f7;
  outline: none;
  font-size: 13px;
  min-width: 0;
  width: 100%;
  padding: 6px 10px;
  height: 34px;
  border-radius: 9px;
}
.pf .fd-studio input:focus {
  border-color: #78b6fc;
  box-shadow: 0 0 0 3px #3085fe13;
}
.pf .fd-studio input[type='file'] {
  display: none;
}
.pf .fd-codex {
  display: grid;
  gap: 10px;
  padding: 14px;
  background: linear-gradient(125deg, #fff, #edf6ff);
  border: 1px solid #d6e6f7;
  border-radius: 12px;
}
.pf .fd-codex b {
  color: #153b68;
  font-size: 14px;
}
@media (prefers-reduced-motion: no-preference) {
  .pf .fd-codex {
    animation: fq-rise 0.2s var(--ease);
  }
}
.pf .fd-choices {
  container-type: inline-size;
}
.pf .fd-providers {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 6px;
  margin-bottom: 6px;
}
@container (max-width: 456px) {
  .pf .fd-providers {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
.pf .fd-provider {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  min-width: 0;
  border-radius: 11px;
  border: 1px solid #dce8f6;
  background: #f1f6fd;
  color: #587597;
  transition:
    background 0.2s,
    border-color 0.2s,
    box-shadow 0.2s;
}
.pf .fd-provider[data-current='true'] {
  color: #1469e8;
  border-color: #91bdff;
  background: white;
  box-shadow: 0 2px 7px #296ac717;
}
.pf .fd-provider button {
  color: inherit;
  height: 36px;
  font-weight: 600;
  font-size: 13px;
}
.pf .fd-provider .fd-edit-provider {
  padding: 0 10px 0 0;
}
.pf .fd-edit-provider::after {
  content: '';
  position: absolute;
  inset: 0;
}
.pf .fd-check {
  position: relative;
  z-index: 1;
  width: 32px;
  display: grid;
  place-items: center;
}
.pf .fd-check i {
  display: grid;
  place-items: center;
  width: 16px;
  height: 16px;
  border: 1.5px solid #adc6e3;
  border-radius: 5px;
  color: white;
  background: white;
  transition:
    background 0.18s,
    border-color 0.18s;
}
.pf .fd-check svg {
  transform: scale(0);
  transition: transform 0.25s var(--spring);
}
.pf .fd-check:hover i {
  border-color: #428af2;
}
.pf .fd-check[aria-checked='true'] i {
  border-color: transparent;
  background: #267df6;
}
.pf .fd-check[aria-checked='true'] svg {
  transform: scale(1);
}
.pf .fd-caption {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.pf .fd-caption button {
  color: var(--blue);
  font-size: 12px;
}
.pf .fd-studio .fd-control .pf-sel-btn {
  min-height: 34px;
  height: 34px;
  padding-block: 5px;
}
.pf .fd-studio .fd-control .pf-sel-val {
  text-align: left;
}
@container (max-width:420px) {
  .pf .fd-provider .fd-check {
    width: 24px;
  }
  .pf .fd-provider .fd-edit-provider {
    font-size: 12px;
    padding-right: 4px;
  }
  .pf .fd-caption {
    flex-wrap: wrap;
    gap: 3px;
  }
}
.pf .fd-line {
  align-items: flex-end;
}
.pf .fd-studio .pf-btn {
  height: 34px;
  font-size: 13px;
  min-height: 0;
}
.pf .fd-studio .fd-line .pf-btn {
  min-width: 88px;
}
.pf .fd-studio .fd-preview {
  width: 100%;
  height: 210px;
  object-fit: contain;
  border-radius: 12px;
  background: #eaf5ff;
}
.pf .fd-studio .fd-daily {
  flex-direction: row;
  align-items: center;
  margin-bottom: 3px;
  font-weight: 600;
}
.pf .fd-studio .fd-daily input {
  width: 48px;
  min-height: 0;
  height: 26px;
  padding: 0 3px;
  border-radius: 6px;
  text-align: center;
  font-size: 12px;
}
.pf .fd-studio .fq-stk-foot {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
}
.pf .fd-studio .fd-msg {
  padding: 5px 18px 9px;
  color: #018569;
  font-size: 12px;
}
.pf .fd-studio .fd-red {
  color: #cb435d;
}
@container (max-width:760px) {
  .pf .fq .fq-thread {
    grid-template-rows: 54px minmax(0, 1fr) var(--fd-height);
  }
  .pf .fd-send span {
    display: none;
  }
  .pf .fd-studio .fq-stk-foot small {
    font-size: 10px;
  }
  .pf .fd-studio .fd-edit {
    grid-template-columns: 1fr;
  }
  .pf .fd-edit img {
    height: 115px;
  }
}
@media (max-height: 660px) {
  .pf .fq .fq-thread {
    --fd-height: 110px;
  }
}
.pf .fd-studio .fd-tools {
  display: flex;
  align-items: center;
  gap: 14px;
  position: relative;
  z-index: 1;
}
.pf .fd-studio .fd-tools .fq-stk-close {
  display: grid;
  place-items: center;
  border: 1px solid #d4e6fa;
  background: #ffffffc9;
  color: #48678c;
}
.pf .fd-studio .fd-tools .fq-stk-close:hover {
  background: white;
  color: var(--blue);
}
.pf .fd-studio .fd-scroll fieldset {
  gap: 10px;
}
.pf .fd-studio .fd-scroll {
  padding-top: 12px;
  padding-bottom: 12px;
}
.pf .fd-studio .fd-toggle[aria-checked='true'] {
  color: #1266cb;
}
.pf .fd-studio .fd-msg {
  background: #f5faff;
}
.pf .fd-studio .fd-line .pf-btn {
  flex-shrink: 0;
}
.pf .fd-studio .fd-row .fd-red {
  color: #cb435d;
}

.pf .fd-self {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.pf .fd-self .fd-toggle {
  flex: none;
  padding: 6px 0;
  font-weight: 600;
}
.pf .fd-self-label {
  display: inline-block;
  margin-left: 7px;
  padding: 2px 7px;
  border-radius: 7px;
  color: var(--blue);
  background: #e6f1ff;
  font-size: 12px;
}

.pf .fd-studio .fd-style textarea {
  display: block;
  width: 100%;
  min-height: 155px;
  height: clamp(165px, 30vh, 255px);
  resize: vertical;
  background: white;
  border: 1px solid #d6e6f7;
  border-radius: 12px;
  padding: 12px 14px;
  outline: none;
  font: inherit;
  line-height: 1.75;
  color: #17365d;
  transition:
    border-color 0.18s,
    box-shadow 0.18s;
}
.pf .fd-studio .fd-style textarea:focus {
  border-color: #78b6fc;
  box-shadow: 0 0 0 3px #3085fe13;
}
.pf .fd-style,
.pf .fd-history,
.pf .fd-history-detail {
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-width: 0;
  color: #153b68;
  font-size: 13px;
}
.pf .fd-hline {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.pf .fd-hline button {
  color: var(--blue);
  font-size: 12px;
  padding: 5px 7px;
  white-space: nowrap;
  border-radius: 7px;
}
.pf .fd-hline button:hover {
  background: #eaf4ff;
}
.pf .fd-hline button:disabled {
  opacity: 0.45;
}
.pf .fd-scroll:has(.fd-gallery) fieldset,
.pf .fd-history:has(.fd-gallery) { flex: 1 0 auto; }
.pf .fd-pager {
  display: flex;
  gap: 9px;
  align-items: center;
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.pf .fd-pager button {
  width: 34px;
  height: 28px;
  padding: 0;
  font: 20px/24px Arial;
  background: #eaf3ff;
  border: 1px solid #d5e7ff;
}
.pf .fd-pager button:enabled:hover { background: #dcecff; }
.pf .fd-gallery {
  display: grid;
  flex: 1 0 320px;
  grid-template-rows: repeat(3, minmax(100px, 1fr));
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
}
.pf .fd-gallery .fd-tile,
.pf .fd-prompt {
  background: white;
  border: 1px solid #dae9fa;
  border-radius: 12px;
  overflow: hidden;
  text-align: left;
}
.pf .fd-gallery .fd-tile {
  display: flex;
  flex-direction: column;
  position: relative;
  min-height: 0;
  width: 100%;
  height: auto;
  min-width: 0;
  padding: 0 0 6px;
  transition:
    box-shadow 0.2s,
    transform 0.2s;
}
.pf .fd-gallery .fd-tile:hover {
  box-shadow: 0 4px 14px #2364b422;
  transform: translateY(-2px);
}
.pf .fd-tile span,
.pf .fd-no-history {
  background: #ebf5ff;
  display: grid;
  place-items: center;
  color: #76a6da;
  overflow: hidden;
  position: relative;
}
.pf .fd-tile span {
  width: 100%;
  flex: 1;
  min-height: 0;
}
.pf .fd-tile span img {
  position: absolute;
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.pf .fd-tile b {
  position: absolute;
  top: 6px;
  left: 6px;
  border-radius: 7px;
  color: white;
  background: #123761aa;
  font-size: 11px;
  font-weight: 500;
  padding: 2px 6px;
}
.pf .fd-tile strong,
.pf .fd-tile small {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  margin: 5px 8px 0;
  font-size: 12px;
}
.pf .fd-tile strong { max-width: calc(100% - 16px); line-height: 16px; }
.pf .fd-history .fd-tile > small {
  position: absolute;
  bottom: 32px;
  right: 5px;
  background: #102c49bb;
  border-radius: 5px;
  color: white;
  padding: 1px 5px;
  margin: 0;
  font-size: 11px;
}
.pf dialog.fd-viewer {
  position: fixed; inset: 0; margin: auto; padding: 0; border: 0;
  width: min(96vw,1600px); height: 92vh; max-width: none; max-height: none;
  border-radius: 18px; overflow: hidden; color: #153b68; background: #f6faff;
  box-shadow: 0 18px 70px #00163355; font-size: 13px;
}
.pf .fd-viewer::backdrop { background: #08172db0; backdrop-filter: blur(6px); }
.pf .fd-view-shell {
  height: 100%; display: grid; grid-template-columns: minmax(0,1fr) clamp(260px,23vw,350px);
  grid-template-rows: auto minmax(0,1fr);
}
.pf .fd-view-bar {
  grid-column: 1/-1; display: flex; align-items: center; padding: 10px 14px;
  gap: 12px; background: white; border-bottom: 1px solid #dbe9fc; font-variant-numeric: tabular-nums;
}
.pf .fd-view-bar button {
  background: #e8f2ff; color: #1464db; font-weight: 600; border-radius: 9px;
  padding: 8px 13px; line-height: 18px; white-space: nowrap; cursor: pointer;
}
.pf .fd-view-bar strong { margin-right: auto; }
.pf .fd-view-stage .fd-view-actions {
  position: absolute; bottom: 23px; left: max(calc(50% + 130px), calc(75% - 19px));
  display: flex; gap: clamp(12px, 3.5cqw, 35px); align-items: center;
}
.pf .fd-view-actions :is(.fd-view-save,.fd-view-trash) {
  display: grid; place-items: center; width: 38px; height: 38px; border-radius: 50%;
  color: #101010; background: #ffffffbd; backdrop-filter: blur(8px);
  box-shadow: 0 2px 9px #0002; cursor: pointer; transition: background .16s, transform .16s;
}
.pf .fd-view-actions :is(.fd-view-save,.fd-view-trash):hover { background: white; transform: translateY(-2px); }
.pf .fd-view-actions :is(.fd-view-save,.fd-view-trash):active { transform: scale(.94); }
.pf .fd-view-stage .fd-view-actions button.fd-view-trash,
.pf .fd-view-stage .fd-view-actions button.fd-view-trash:hover {
  color: white; background: #ed394d; padding: 0; border: none;
  box-shadow: 0 3px 12px #a00f3038;
}
.pf .fd-trash-confirm {
  position: absolute; bottom: 49px; right: -16px; display: flex; gap: 10px;
  pointer-events: none;
}
.pf .fd-view-actions .fd-trash-confirm button {
  width: 30px; height: 30px; min-width: 0; padding: 0; border: 0; border-radius: 50%;
  display: grid; place-items: center; color: white; background: #e93449;
  box-shadow: 0 2px 9px #00132945; cursor: pointer;
  visibility: hidden; opacity: 0; transform: translate(20px,41px) scale(.2);
  transition: transform .17s ease-in, opacity .14s ease-in, visibility 0s .17s;
}
.pf .fd-view-actions .fd-trash-confirm button:last-child {
  background: #47576e; transform: translate(-20px,41px) scale(.2);
}
.pf .fd-view-actions .fd-trash-confirm[aria-hidden=false] button {
  visibility: visible; opacity: 1; transform: none; pointer-events: auto;
  transition: transform .36s cubic-bezier(.2,1.65,.4,1), opacity .13s ease-out;
}
.pf .fd-view-actions .fd-trash-confirm[aria-hidden=false] button:last-child { transition-delay: 45ms; }
.pf .fd-view-actions .fd-trash-confirm button:enabled:hover { filter: brightness(1.15); }
.pf .fd-view-actions .fd-trash-confirm button:disabled { opacity: 0; }
.pf .fd-view-actions .fd-trash-confirm[aria-hidden=false] button:disabled { opacity: 1; }
@media (prefers-reduced-motion: reduce) {
  .pf .fd-view-actions .fd-trash-confirm button { transition: none !important; }
}
.pf .fd-view-save[aria-disabled=true] { opacity: .45; pointer-events: none; }
@container (max-width: 485px) {
  .pf .fd-view-stage .fd-view-actions { left: auto; right: 22px; bottom: 78px; }
}
.pf .fd-view-bar button:last-child { font-size: 21px; width: 34px; padding: 7px; }
.pf .fd-view-bar button:hover { filter: brightness(.95); }
.pf .fd-view-bar button:disabled { opacity: .45; pointer-events: none; }
.pf .fd-viewer .fd-history-detail { padding: 18px; overflow: auto; gap: 14px; }
.pf .fd-viewer .fd-prompt { flex: none; }
@media (prefers-reduced-motion: no-preference) {
  .pf dialog.fd-viewer[open] { animation: fq-stickers-in .26s var(--ease,ease-out) both; }
  .pf dialog.fd-viewer[open].fd-closing { animation: fq-stickers-out .19s ease-in both; }
  @keyframes fd-backdrop-in { from { opacity: 0; } to { opacity: 1; } }
  .pf .fd-viewer[open]::backdrop { animation: fd-backdrop-in .22s ease-out both; }
  .pf .fd-viewer[open].fd-closing::backdrop { animation: fq-fade-out .18s ease-in both; }
}
.pf .fd-viewer.fd-closing { pointer-events: none; }
.pf .fd-view-controls {
  position: absolute; bottom: 18px; left: 50%; transform: translateX(-50%);
  display: flex; align-items: center; gap: 8px; padding: 5px;
  background: #0b192dd9; color: white; border: 1px solid #ffffff38;
  border-radius: 24px; box-shadow: 0 3px 15px #0003; backdrop-filter: blur(10px);
  font-size: 13px; white-space: nowrap; font-variant-numeric: tabular-nums;
}
.pf .fd-view-controls button {
  padding: 8px 13px; color: white; border-radius: 20px;
  background: #ffffff1c; transition: background .16s, transform .16s;
}
.pf .fd-view-controls button:enabled:hover { background: #237afa; }
.pf .fd-view-controls button:enabled:active { transform: scale(.95); }
.pf .fd-view-controls button:disabled { opacity: .42; cursor: default; }
.pf .fd-view-controls span { min-width: 52px; text-align: center; }
.pf .fd-view-stage { container-type: inline-size; position: relative; display: grid; place-items: center; background: #101a29; min-height: 0; overflow: hidden; grid-template: minmax(0,1fr) / minmax(0,1fr); }
.pf .fd-view-stage .fd-original { width: 100%; height: 100%; padding: 0; display: block; overflow: auto; cursor: zoom-in; }
.pf .fd-original img { display: block; width: 100%; height: 100%; object-fit: contain; }
.pf .fd-original[aria-pressed='true'] { cursor: zoom-out; }
.pf .fd-original[aria-pressed='true'] img { max-width: none; max-height: none; width: auto; height: auto; min-width: 145%; }
@media (max-width: 800px) {
  .pf .fd-view-shell { grid-template-columns: 100%; grid-template-rows: auto minmax(0,1fr) 24%; }
  .pf .fd-view-bar { gap: 5px; padding: 7px; font-size: 12px; }
  .pf .fd-view-bar button { padding: 7px; }
}
.pf .fd-history-detail small {
  overflow-wrap: anywhere;
}
.pf .fd-prompt {
  padding: 6px 12px 12px;
  line-height: 1.65;
  overflow-wrap: anywhere;
}
.pf .fd-prompt > div:last-child {
  user-select: text;
  white-space: pre-wrap;
  color: #365982;
}
.pf .fd-no-history {
  min-height: 220px;
  align-content: center;
  gap: 10px;
  background: none;
}
@media (prefers-reduced-motion: no-preference) {
  .pf .fd-style,
  .pf .fd-gallery,
  .pf .fd-history-detail {
    animation: fq-rise 0.2s var(--ease);
  }
}
@media (max-width: 420px) {
  .pf .fd-gallery { gap: 6px; }
  .pf .fd-history .fd-tile > small { font-size: 10px; right: 2px; }
}

.pf-big .pf-main:has(.fq) {
  padding: 18px;
  scrollbar-gutter: auto;
  overflow: hidden;
}
.pf-big .pf-page:has(.fq) {
  height: 100%;
  max-width: none;
  grid-template-rows: minmax(0, 1fr);
}
.pf .fq,
.pf .fq-empty {
  border-radius: 18px;
  border: 1px solid #d9e7f7;
  overflow: hidden;
  background: white;
  box-shadow: 0 6px 18px #1a62a806;
}
.pf .fq-empty,
.pf .fq-welcome {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-direction: column;
  gap: 12px;
  color: var(--muted);
  min-height: 250px;
}
.pf .fq-welcome {
  height: 100%;
  font-size: 13px;
  text-align: center;
  padding: 15px;
}
.pf :is(.fq-welcome, .fq-empty) > svg {
  color: #6da5ef;
}
.pf :is(.fq-empty, .fq-welcome) strong {
  color: var(--ink);
}
.pf .fq {
  display: grid;
  grid-template-columns: clamp(188px, 29%, 266px) minmax(0, 1fr);
  height: clamp(451px, 64vh, 738px);
  text-align: left;
  position: relative;
  line-height: 1.55;
  overflow-wrap: anywhere;
}
.pf-big .fq {
  height: 100%;
}
.pf .fq svg {
  flex: none;
}
.pf .fq-side,
.pf .fq-thread {
  display: grid;
  grid-template-rows: 66px minmax(0, 1fr) 42px;
  min-height: 0;
  position: relative;
  overflow: hidden;
}
.pf .fq-side {
  background: white;
  border-right: 1px solid #dfeaf7;
}
.pf .fq-thread {
  background: linear-gradient(150deg, #f0f6fe, #f7fbff 50%, #edf6ff);
}
.pf .fq-find,
.pf .fq-head,
.pf .fq-foot,
.pf .fq-title,
.pf .fq-popup-title,
.pf .fq-popup footer,
.pf .fq-number {
  display: flex;
  align-items: center;
  gap: 8px;
}
.pf .fq-find {
  padding: 15px 12px 13px 16px;
}
.pf .fq-find label,
.pf .fq-number {
  display: flex;
  align-items: center;
  gap: 7px;
  flex: 1;
  padding: 0 11px;
  border-radius: 11px;
  border: 1px solid transparent;
  color: #718da9;
  background: #f0f5fb;
}
.pf .fq-find label:focus-within,
.pf .fq-number:focus-within {
  border-color: #89bafa;
  background: white;
}
.pf .fq-find input,
.pf .fq-number input {
  background: transparent;
  border: 0;
  padding: 4px 0;
  min-height: 33px;
  color: var(--ink);
  outline: 0;
}
.pf .fq button.fq-refresh,
.pf .fq .fq-dots,
.pf .fq .fq-back,
.pf .fq-popup-title button {
  color: #5c7795;
  border-radius: 10px;
  width: 34px;
  height: 34px;
  flex: none;
}
.pf .fq button.fq-refresh {
  width: 30px;
}
.pf .fq button.fq-refresh:hover,
.pf .fq .fq-dots:hover,
.pf .fq .fq-back:hover,
.pf .fq-popup-title button:hover,
.pf .fq .fq-dots[aria-expanded='true'] {
  color: var(--blue);
  background: var(--ice);
}
.pf .fq-list,
.pf .fq-stream,
.pf .fq-popup {
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-width: thin;
  scrollbar-color: #bcd3ea transparent;
}
.pf .fq-list {
  padding: 0 9px;
}
.pf button.fq-contact {
  display: flex;
  width: 100%;
  border-radius: 13px;
  align-items: center;
  gap: 11px;
  justify-content: flex-start;
  text-align: left;
  padding: 13px 11px;
  margin: 1px 0 4px;
}
.pf button.fq-contact:hover {
  background: #f5f9fe;
}
.pf button.fq-contact[aria-pressed='true'] {
  background: #e5f1ff;
  color: #105cc3;
}
.pf .fq-face {
  width: 41px;
  aspect-ratio: 1;
  flex: none;
  display: grid;
  place-items: center;
  border-radius: 50%;
  color: hsl(var(--h) 64% 39%);
  background: linear-gradient(135deg, hsl(var(--h) 80% 95%), hsl(var(--h) 82% 86%));
  font-size: 16px;
  font-weight: 600;
  overflow: hidden;
  align-self: flex-start;
}
.pf .fq-face img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.pf .fq-contact > div {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.pf .fq-contact > div > div {
  display: flex;
  align-items: center;
  gap: 5px;
  justify-content: space-between;
}
.pf .fq-contact b,
.pf .fq-contact div span,
.pf .fq-title b {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.pf .fq-contact b {
  font-weight: 600;
  font-size: 14px;
}
.pf .fq-contact small,
.pf .fq-tech,
.pf .fq-meta,
.pf .fq-stamp {
  font-size: 11.5px;
  color: #7b94ae;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.pf .fq-contact small {
  flex: none;
}
.pf .fq-contact div span,
.pf .fq-contact div svg {
  font-size: 12px;
  color: #7087a0;
}
.pf .fq-contact[aria-pressed='true'] div span {
  color: #4e79ae;
}
.pf .fq-none {
  text-align: center;
  padding: 21px;
  display: block;
  color: var(--muted);
}
.pf .fq-head {
  padding: 0 20px 0 25px;
  background: #fbfdff;
  border-bottom: 1px solid #e2ecf7;
}
.pf .fq-head button.fq-greeting{
 display:inline-flex;align-items:center;gap:5px;flex:none;padding:0 9px;height:29px;border-radius:99px!important;
 color:#536e90;background:#f3f7fc;border:1px solid #dbe6f4;cursor:pointer;transition:box-shadow .2s,border-color .2s,color .2s
}
.pf .fq-greeting strong{font-size:12px;font-weight:600;white-space:nowrap;color:inherit}
.pf .fq-greeting i{display:block;width:22px;height:13px;background:#b6c7dd;border-radius:20px;margin-left:2px;transition:background .2s}
.pf .fq-greeting i:after{content:'';display:block;width:9px;height:9px;margin:2px;background:white;box-shadow:0 1px 3px #23487b40;border-radius:50%;transition:transform .24s var(--spring-soft)}
.pf .fq-head button.fq-greeting[aria-checked=true]{color:#3159ad;border-color:#bfd6fc;background:linear-gradient(110deg,#fff4d9,#f1f6ff 50%,#e4edff)}
.pf .fq-greeting[aria-checked=true] svg{color:#d58510}
.pf .fq-greeting[aria-checked=true] i{background:#367dfa}
.pf .fq-greeting[aria-checked=true] i:after{transform:translateX(9px)}
.pf .fq-head button.fq-greeting:hover{border-color:#95bafa;box-shadow:0 2px 8px #245ed214}
.pf .fq-head button.fq-greeting:focus-visible{outline:2px solid #468aff;outline-offset:2px}
.pf .fq-thread{container-type:inline-size}
@container (max-width:460px){.pf .fq-greeting strong{display:none}.pf .fq-title small{display:none}}
@container (max-width:375px){.pf .fq-head button.fq-greeting{padding:0 5px}.pf .fq-greeting svg{display:none}}
@media(prefers-reduced-motion:reduce){.pf .fq-greeting i:after{transition:none}}
.pf .fq-title {min-width:0}
.pf .fq-title .fq-link{min-width:0;overflow:hidden}
.pf .fq-title button.fq-memmode{
 flex:none;display:inline-flex;align-items:center;justify-content:center;gap:6px;
 font:inherit;font-size:11px;height:22px;min-width:94px;padding:0 11px;
 border-radius:99px!important;background:#e0f8ef;color:#087856;border:1px solid #aeead7;
 cursor:pointer;overflow:hidden;white-space:nowrap;
 transition:background .23s,color .23s,border-color .23s,transform .18s var(--spring-soft),box-shadow .2s
}
.pf .fq-title .fq-memmode[data-mode=read]{background:#fff5cd;color:#885900;border-color:#ffe397}
.pf .fq-title .fq-memmode[data-mode=off]{background:#ffebee;color:#bd3348;border-color:#ffcad0}
.pf .fq-title .fq-memmode::before{content:'';width:6px;height:6px;border-radius:50%;background:currentColor;box-shadow:0 0 0 3px #ffffff85}
.pf .fq-title .fq-memmode strong{color:inherit;font-size:11px;font-weight:600;animation:pf-rise-in .28s var(--spring-soft) both}
.pf .fq-title .fq-memmode:hover{transform:translateY(-1px);box-shadow:0 3px 8px #21447514}
.pf .fq-title .fq-memmode:active{transform:scale(.95)}
@media(prefers-reduced-motion:reduce){.pf .fq-title button.fq-memmode,.pf .fq-title .fq-memmode strong{animation:none;transition:none;transform:none}}
.pf .fq-title {
  flex: 1;
  gap: 10px;
}
.pf .fq-title b {
  font-size: 17px;
  font-weight: 650;
}
.pf .fq-title span {
  background: #e5f2ff;
  color: #1d71d4;
  font-size: 11px;
  padding: 2px 6px;
  border-radius: 6px;
  white-space: nowrap;
}
.pf .fq-title small {
  color: var(--muted);
}
.pf .fq .fq-back {
  display: none;
}
.pf .fq-stream {
  padding: 7px 23px 19px;
  overflow-anchor: none;
}
.pf button.fq-earlier {
  display: flex;
  margin: 8px auto;
  color: var(--blue);
  font-size: 12px;
}
.pf .fq-stamp {
  text-align: center;
  margin: 13px 0 18px;
  letter-spacing: 0.3px;
}
.pf .fq-line {
  display: flex;
  gap: 10px;
  margin: 0 0 17px;
  align-items: flex-start;
}
.pf .fq-own .fq-word { min-width:0 }
.pf .fq .fq-own button.fq-return-count {
  flex:0 0 24px; height:24px; align-self:center; padding:0;
  border-radius:50%; border:1px solid #bbd8ff; background:#eaf3ff; color:#1867cf;
  font:600 13px/1 system-ui; cursor:pointer; transition:background .16s,color .16s,transform .16s;
}
.pf .fq .fq-own button.fq-return-count:is(:hover,:focus-visible) {
  background:#236ee9; color:white; transform:scale(1.08)
}
.pf .fq-line.fq-own {
  flex-direction: row-reverse;
}
.pf .fq-line .fq-face {
  width: 37px;
}
.pf .fq-word {
  display: flex;
  align-items: flex-start;
  flex-direction: column;
  max-width: min(77%, 500px);
  gap: 4px;
}
.pf .fq-own .fq-word {
  align-items: flex-end;
}
.pf .fq-speaker {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 12px;
  color: #5a7592;
  padding-left: 2px;
}
.pf .fq-own .fq-speaker {
  padding-left: 0;
  padding-right: 2px;
}
.pf .fq-role {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  font-style: normal;
  height: 18px;
  padding: 0 6px;
  border-radius: 999px;
  font-size: 11px;
  line-height: 1;
  font-weight: 600;
  letter-spacing: 0;
  color: #fff;
}
.pf .fq-role-owner {
  background: #f59e0b;
  box-shadow: 0 2px 5px #f59e0b30;
}
.pf .fq-role-admin {
  background: #10b981;
  box-shadow: 0 2px 5px #10b98130;
}
.pf .fq-role-ai {
  background: #1898ff;
  box-shadow: 0 2px 5px #1898ff30;
}
.pf button.fq-bubble {
  display: block;
  text-align: left;
  padding: 10px 15px;
  white-space: pre-wrap;
  font-size: 14px;
  color: #193959;
  line-height: 1.65;
  max-width: 100%;
  background: white;
  border-radius: 4px 16px 16px 16px;
  box-shadow:
    0 2px 6px #265a8b0b,
    0 0 0 1px #d8e7f750;
  overflow-wrap: anywhere;
  user-select: text;
}
.pf .fq-bubble b {
  color: #1974e9;
  font-weight: 600;
}
.pf .fq-own .fq-bubble {
  background: linear-gradient(123deg, #307cf2, #1a6be5);
  color: #fff;
  border-radius: 16px 4px 16px 16px;
  box-shadow: 0 2px 5px #2c74ce13;
}
.pf .fq-own .fq-bubble b {
  color: white;
}
.pf .fq button.fq-media {
  padding: 0;
  box-shadow: none;
  background: none;
  overflow: hidden;
  min-height: 70px;
  display: grid;
  place-items: center;
}
.pf .fq-media img {
  display: block;
  max-width: 100%;
  width: auto;
  height: auto;
  max-height: 145px;
  border-radius: 12px;
}
.pf .fq button.fq-bubble:hover {
  box-shadow:
    0 0 0 2px #77afff,
    0 4px 10px #296cc41c;
  transform: translateY(-1px);
}
.pf .fq-status {
  color: #6888ae;
  font-size: 11px;
}
.pf .fq-foot {
  border-top: 1px solid #e4eef8;
  background: #fbfdff;
  color: #7089a4;
  font-size: 11.5px;
  gap: 6px;
  justify-content: center;
  white-space: nowrap;
}
.pf .fq-foot i {
  width: 3px;
  height: 3px;
  border-radius: 50%;
  background: #9db6d2;
  margin: 0 7px;
}
.pf .fq-bottom {
  position: absolute;
  bottom: 57px;
  right: 18px;
  width: 34px;
  height: 34px;
  color: var(--blue);
  border-radius: 50%;
  background: white;
  box-shadow: 0 2px 10px #2369ac21;
}
.pf .fq-shade {
  position: absolute;
  inset: 0;
  z-index: 3;
  display: flex;
  align-items: flex-start;
  justify-content: flex-end;
  padding: 56px 15px 15px;
  background: #10386915;
  animation: pf-in 0.17s ease;
}
.pf .fq-popup {
  background: #fff;
  border-radius: 18px;
  box-shadow:
    0 12px 46px #183f6b22,
    0 2px 7px #19345512;
  width: 358px;
  max-width: 100%;
  max-height: 100%;
  border: 1px solid #dceafa;
  padding: 14px 18px 18px;
  display: flex;
  flex-direction: column;
  gap: 13px;
  outline: 0;
  font-size: 13px;
}
.pf .fq-popup > * {
  flex-shrink: 0;
}
.pf .fq-popup-title {
  font-size: 16px;
  gap: 9px;
}
.pf .fq-popup-title > svg {
  color: var(--blue);
}
.pf .fq-popup-title button {
  margin-left: auto;
}
.pf .fq-scopes {
  display: flex;
  align-items: center;
  background: #f0f5fc;
  border-radius: 11px;
  padding: 3px;
  gap: 2px;
}
.pf .fq-scopes button {
  flex: 1;
  border-radius: 9px;
  padding: 6px 0;
  font-size: 12px;
  color: var(--muted);
}
.pf .fq-scopes [aria-pressed='true'] {
  background: white;
  color: var(--blue);
  box-shadow: 0 2px 5px #16548f12;
  font-weight: 600;
}
.pf .fq-verdict b,
.pf .fq-verdict span {
  font-size: 12px;
  padding: 4px 9px;
  background: #f2f6fb;
  color: #556e8a;
  border-radius: 9px;
}
.pf .fq-verdict b {
  color: #1268db;
  background: #e9f3ff;
}
.pf .fq-verdict span.fq-mood-up {
  color: #087856;
  background: #e0f8ef;
}
.pf .fq-verdict span.fq-mood-down {
  color: #bd3348;
  background: #ffebee;
}
.pf .fq-popup small {
  display: block;
  color: var(--muted);
  line-height: 1.65;
  font-size: 12px;
}
.pf .fq-rate > div,
.pf .fq-rate label {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 7px;
}
.pf .fq-rate strong {
  font-weight: 600;
  font-size: 14px;
}
.pf .fq-rate label {
  white-space: nowrap;
  color: var(--blue);
  font-weight: 600;
}
.pf .fq-rate input[type='number'] {
  width: 57px;
  padding: 3px 4px;
  text-align: center;
  min-height: 28px;
  font-size: 14px;
  border-color: #e1ecf8;
}
.pf .fq-rate input[type='range'] {
  appearance: none;
  display: block;
  padding: 0;
  margin: 9px 0 4px;
  background: transparent;
  border: none;
  min-height: 18px;
  cursor: pointer;
}
.pf .fq-rate input[type='range']::-webkit-slider-runnable-track {
  height: 6px;
  background: linear-gradient(to right, #3086fa var(--fraction), #e5eef8 var(--fraction));
  border-radius: 8px;
}
.pf .fq-rate input[type='range']::-webkit-slider-thumb {
  appearance: none;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  margin-top: -5px;
  background: white;
  border: 4px solid #237afa;
  box-shadow: 0 2px 6px #2861bd30;
}
.pf .fq-scale {
  font-size: 11px;
  color: #8094ae;
}
.pf .fq-info {
  background: #f1f7ff;
  border-radius: 10px;
  padding: 8px 10px;
}
.pf .fq-link {
  color: #186dde;
  font-size: 13px;
  justify-content: flex-start;
}
.pf .fq-save {
  margin-left: auto;
  background: #226fec;
  color: white;
  border-radius: 10px;
  padding: 8px 14px;
  font-size: 13px;
  font-weight: 550;
}
.pf .fq-save:hover {
  background: #175fd7;
}
.pf .fq-detail {
  width: 415px;
  gap: 10px;
}

.pf .fq-sample {
  font-size: 13px;
  color: #547293;
  background: #f4f8fc;
  padding: 10px 12px;
  border-radius: 10px;
  max-height: 110px;
  overflow: auto;
  white-space: pre-wrap;
}
.pf .fq-verdict {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
  margin: 3px 0;
}
.pf .fq-detail p,
.pf .fq-detail h4 {
  margin: 0;
  line-height: 1.75;
  font-size: 14px;
  white-space: pre-wrap;
}
.pf .fq-detail h4 {
  font-weight: 600;
  color: #305784;
  font-size: 13px;
}
.pf .fq-detail .fq-thought {
  font-size: 13px;
  line-height: 1.85;
  color: #506c8f;
}
.pf .fq-tech {
  border-top: 1px solid var(--rule);
  padding: 12px 0 0;
  white-space: normal;
}
@container (max-width:760px) {
  .pf .fq {
    grid-template-columns: 180px minmax(0, 1fr);
  }
  .pf .fq-stream {
    padding: 8px 13px;
  }
  .pf button.fq-contact {
    padding: 10px 7px;
    gap: 7px;
  }
  .pf .fq-face,
  .pf .fq-line .fq-face {
    width: 32px;
  }
  .pf .fq-contact b {
    font-size: 13px;
  }
  .pf .fq-title small,
  .pf .fq-contact small {
    display: none;
  }
  .pf .fq-foot {
    font-size: 10.5px;
    gap: 3px;
  }
  .pf .fq-head {
    padding: 0 11px;
  }
  .pf .fq-stream .fq-bubble {
    font-size: 13px;
  }
  .pf .fq-side,
  .pf .fq-thread {
    grid-template-rows: 54px minmax(0, 1fr) 34px;
  }
  .pf .fq-shade {
    padding: 8px;
  }
  .pf .fq-popup {
    padding: 10px 14px;
  }
}
@container (max-width:548px) {
  .pf .fq {
    grid-template-columns: 1fr;
  }
  .pf .fq:not(.fq-open) .fq-thread,
  .pf .fq-open .fq-side {
    display: none;
  }
  .pf .fq .fq-back {
    display: inline-flex;
  }
  .pf .fq-contact small {
    display: block;
  }
  .pf .fq-thread .fq-foot svg,
  .pf .fq-thread .fq-foot i {
    display: none;
  }
  .pf .fq-thread .fq-foot {
    white-space: normal;
    text-align: center;
    gap: 6px;
  }
}

.pf .fq-popup footer {
  position: sticky;
  bottom: -18px;
  z-index: 2;
  background: white;
  margin: -3px -3px -18px;
  padding: 8px 3px 15px;
  box-shadow: 0 -6px 7px #fff;
}
.pf .fq-popup .fq-rate > div:last-child {
  padding: 0 1px;
}
@container (max-width:760px) {
  .pf .fq-popup {
    gap: 9px;
  }
  .pf .fq-popup footer {
    bottom: -10px;
    margin-bottom: -10px;
    padding: 7px 3px 10px;
  }
  .pf .fq-rate input[type='range'] {
    margin: 5px 0 2px;
  }
  .pf .fq-info {
    padding: 5px 8px;
  }
  }
@container (max-width:440px) {
  .pf:not(.pf-big) nav button {
    font-size: 11px;
  }
}

.pf .fq-word { min-width:0 }
.pf .fq .fq-quote {
  box-sizing:border-box;
  display:flex;
  align-items:flex-start;
  gap:10px;
  max-width:100%;
  min-width:0;
  border:0;
  border-left:3px solid #97bbee;
  padding:6px 10px;
  font-size:12px;
  line-height:1.6;
  font-weight:400;
  text-align:left;
  background:#e9f2fc;
  color:#46688c;
  border-radius:4px 9px 9px 4px;
  transition:background .18s, border-color .18s;
}
.pf .fq button.fq-quote { cursor:pointer }
.pf .fq .fq-quote:is(:hover,:focus-visible,[aria-expanded=true]) {
  border-color:#3889f4;
  background:#e0eeff;
}
.pf .fq .fq-quote-missing { color:#6c819a; border-color:#c7d6e7 }
.pf .fq-quote-copy {
  flex:1;
  min-width:0;
  white-space:pre-wrap;
  overflow-wrap:anywhere;
}
.pf .fq-quote[aria-expanded=false] .fq-quote-copy {
  display:-webkit-box;
  -webkit-line-clamp:2;
  -webkit-box-orient:vertical;
  overflow:hidden;
}
.pf .fq-quote[aria-expanded=true] .fq-quote-copy {
  animation:pf-act-fade-in .18s var(--ease);
  user-select:text;
}
.pf .fq-quote-copy strong { color:#315b89; font-weight:600 }
.pf .fq-quote-copy b { color:#236bc7 }
.pf .fq-quote-chevron {
  flex:none; width:6px; height:6px; margin:5px 2px 0 0;
  border:solid #648bba; border-width:0 1.5px 1.5px 0;
  transform:rotate(45deg);
  transition:transform .2s var(--ease);
}
.pf .fq-quote[aria-expanded=true] .fq-quote-chevron { transform:translateY(3px) rotate(225deg) }
.pf .fq-quote-info { display:block; margin-top:4px; color:#54749a; font-size:11px }
.pf .fq-quote-images { display:flex; flex-wrap:wrap; gap:5px; margin-top:5px }
.pf .fq-quote-images .fp-tile { width:86px; height:72px; border-radius:7px }
.pf .fq-quote-images .fp-tile img { width:100%; height:100%; object-fit:contain; border-radius:7px }
@media (prefers-reduced-motion:reduce) {
  .pf .fq .fq-quote, .pf .fq-quote-chevron {transition:none}
  .pf .fq-quote[aria-expanded=true] .fq-quote-copy {animation:none}
}
.pf button.fq-media span {
  color: var(--ink);
  padding: 5px 8px;
  border-radius: 8px;
  background: white;
}
.pf .fq button.fq-media img {
  max-width: min(156px, 100%);
}

.pf .fq button.fp-tiles {
  display: grid;
  max-width: 100%;
  min-width: 0;
  padding: 0;
  border-radius: 12px;
  overflow: hidden;
  color: #4878a8;
  cursor: pointer;
}
.pf .fq button.fp-grid {
  grid-template-columns: repeat(var(--cols),minmax(0,1fr));
  width: calc(108px * var(--cols));
  gap: 4px;
}
.pf .fp-tile {
  display: grid;
  place-items: center;
  position: relative;
  min-width: 0;
  height: 146px;
  border-radius: 12px;
  overflow: hidden;
}
.pf .fp-tile img {
  display: block;
  max-width: min(156px,100%);
  max-height: 146px;
  border-radius: 12px;
  animation: pf-act-fade-in .2s var(--ease);
}
.pf .fq .fp-grid .fp-tile {
  height: auto;
  aspect-ratio: 1;
  background: #eaf3ff;
}
.pf .fp-grid .fp-tile img {
  width: 100%;
  height: 100%;
  position: absolute;
  inset: 0;
  object-fit: cover;
}

@media (prefers-reduced-motion: reduce) {
  .pf .fp-tile img { animation: none !important; }
}
/* Contact rail and context drawers */
.pf .fq {
  grid-template-columns: 48px clamp(200px, 25%, 272px) minmax(0, 1fr);
  isolation: isolate;
}
.pf .fq-rail {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: flex-end;
  background: linear-gradient(178deg, #f2f8ff, #e4f0ff);
  border-right: 1px solid #dceaf9;
  padding: 16px 4px 10px;
}
.pf .fq-rail button {
  display: grid;
  place-items: center;
  width: 34px;
  height: 34px;
  border-radius: 11px;
  color: #357cde;
}
.pf .fq-rail button:hover,
.pf .fq-rail button[aria-expanded='true'] {
  background: white;
  box-shadow: 0 2px 8px #2462ac1c;
  translate: 0 -2px;
}
.pf .fq-popup.fq-directory.fc-box{width:min(432px,100%);max-height:100%;height:auto;display:flex;flex-direction:column;gap:12px;padding:16px;background:linear-gradient(155deg,#eff7ff,white 42%);overflow:hidden}
.pf .fc-box .fq-popup-title{flex:none}
.pf .fc-body{overflow:auto;scrollbar-width:thin;padding:2px 3px 5px;min-height:0}
.pf .fc-hint{padding:11px 10px;border-radius:12px;background:#e6f2ff;color:#476791;font-size:12px;line-height:1.6}
.pf .fc-hint strong{color:#1566d3;margin-right:5px}
.pf .fc-body h4{display:flex;align-items:center;justify-content:space-between;font-size:13px;color:#49668b;margin:15px 0 8px}
.pf .fc-body h4 small{font-size:11px;color:#2473db;font-weight:500}
.pf .fc-box .fc-item{display:flex;align-items:center;justify-content:space-between;gap:9px;width:100%;padding:11px 13px;border:1px solid #deebfb;background:white;border-radius:12px;text-align:left;margin-top:7px;transition:background .18s,border-color .18s}
.pf .fc-item b{font-size:14px;color:#125dcb;user-select:text}
.pf .fc-item small{display:block;margin-top:4px;color:#597494;line-height:1.5;font-size:12px}
.pf .fc-item .fc-copy{display:grid;place-items:center;min-width:29px;height:29px;padding:0 6px;border-radius:9px;background:#eef6ff;color:#2579ec;font-size:11px;white-space:nowrap}
.pf .fc-box .fc-item:is(:hover,:focus-visible){background:#f5faff;border-color:#8bbdff}
@media (prefers-reduced-motion: no-preference) {
  .pf .fq-rail .fq-directory-entry svg { overflow: visible; }
  .pf .fq-rail .fq-directory-entry:hover svg > :is(path, circle),
  .pf .fq-rail .fq-commands:hover path { animation: fq-rail-open .36s ease-in-out; }
  .pf .fq-rail .fq-directory-entry svg > :is(path:first-of-type, circle),
  .pf .fq-rail .fq-commands path:first-child { --fq-shift: -2px; }
  @keyframes fq-rail-open {
    50% { transform: translateX(var(--fq-shift, 2px)); }
  }
}
.pf .fq-rail .fr-compass:hover svg { transform:rotate(35deg); }
.pf .fq-rail .fr-compass svg { transition:transform .3s var(--ease); }
.pf .fr-trip .fq-stk-close { position:relative; flex-shrink:0; }
.pf .fr-trip .fq-stk-pill.fr-off { color:#946221; background:#fff5dd; }
.pf .fr-trip .fr-off i { background:#e29c2c; }
.pf .fr-trip .fq-stk-pill.fr-missing {
  color:#c52640;
  background:#fff4f6;
  border-color:#ffcbd3;
}
.pf .fr-trip .fr-missing i { background:#ec4058; }
.pf .fr-trip .fr-nav button { position:relative; }
.pf .fr-trip .fr-nav .pf-module-dot { top:5px; right:6px; translate:none; }
.pf dialog.fr-bili {
  position:fixed; inset:0; padding:0; margin:auto; width:min(348px,calc(100vw - 32px)); max-height:calc(100dvh - 24px);
  border:1px solid #d9e8fc; border-radius:20px; color:#143863; background:white;
  box-shadow:0 16px 64px #10325b36; overflow:auto; animation:fq-stk-tab .22s var(--ease) both;
}
.pf dialog.fr-bili::backdrop { background:#17396047; animation:fr-bili-fade .18s ease-out; }
@keyframes fr-bili-fade { from {opacity:0} to {opacity:1} }
.pf .fr-bili-card { background:linear-gradient(160deg,#eef7ff,white 50%); padding:16px 20px 18px; text-align:center; }
.pf .fr-bili-card header { display:flex; align-items:center; gap:9px; font-size:16px; }
.pf .fr-bili-card header>span { display:grid; place-items:center; border-radius:9px; width:32px; height:32px; color:#fb528d; background:#ffe6f0; }
.pf .fr-bili-card .fq-stk-close { margin-left:auto; width:30px; height:30px; }
.pf .fr-bili .fr-code {
  display:grid; place-items:center; padding:16px; width:min(216px,100%,max(164px,48dvh)); aspect-ratio:1;
  margin:18px auto 14px; background:white; border:1px solid #d7e8ff; border-radius:16px; box-shadow:0 6px 20px #2967bd10;
}
.pf .fr-code img { display:block; width:100%; aspect-ratio:1; image-rendering:pixelated; animation:fr-bili-fade .16s ease-out; }
.pf .fr-code i { width:32px; height:32px; border-radius:50%; border:3px solid #e2efff; border-top-color:#347fff; animation:fr-bili-spin .8s linear infinite; }
@keyframes fr-bili-spin { to {transform:rotate(360deg)} }
.pf .fr-code span { display:grid; place-items:center; border-radius:50%; width:76px; height:76px; color:#207bff; background:#e6f2ff; animation:fq-stk-tab .22s ease-out; }
.pf .fr-code.fr-success span { color:#00ad90; background:#dcfaf5; }
.pf .fr-bili-note { font-size:15px; font-weight:650; line-height:1.5; }
.pf .fr-bili-card small { display:block; margin:4px auto 8px; font-size:13px; color:#6680a4; }
.pf .fr-bili-card .fq-link { font-size:13px; }
@media (prefers-reduced-motion:reduce) { .pf dialog.fr-bili,.pf dialog.fr-bili::backdrop,.pf .fr-bili .fr-code>* { animation:none; } }

.pf .fr-trip .vk-panel { display:grid;gap:13px;color:#173859;font-size:13px;animation:fq-stk-tab .25s var(--ease) both;container-type:inline-size; }
.pf .vk-banner,.pf .vk-title,.pf .vk-main,.pf .vk-actions,.pf .vk-copy>div,.pf .vk-confirm,.pf .vk-meter>div,.pf .vk-summary,.pf .vk-disk {display:flex;align-items:center;gap:9px;}
.pf .vk-banner {flex-wrap:wrap;justify-content:space-between;padding:14px 17px;border-radius:15px;background:linear-gradient(110deg,#e3f1ff,#effaff);border:1px solid #cfe6ff;}
.pf .vk-summary {flex-wrap:wrap;gap:8px}
.pf .vk-summary b {font-size:15px;margin-right:4px}
.pf .vk-summary span,.pf .vk-badge {font-size:11px;font-weight:550;line-height:20px;border-radius:7px;padding:0 7px;white-space:nowrap;color:#647f9c;background:#ffffffc4;}
.pf .vk-summary .vk-ready,.pf .vk-badge {color:#07896f;background:#e1f8f3;}
.pf .vk-ready::before {content:'';display:inline-block;width:6px;height:6px;border-radius:50%;margin:0 5px 1px 0;background:#10bb98;}
.pf .vk-disk {color:#507197;font-size:12px;gap:6px;}
.pf .vk-disk b {color:#1a67d3;font-size:14px;}
.pf .vk-box {border:1px solid #dce9f9;background:white;border-radius:15px;box-shadow:0 3px 10px #386bb608;overflow:hidden;}
.pf .vk-title {padding:12px 17px 10px;gap:10px;background:#f8fbff;flex-wrap:wrap;border-bottom:1px solid #edf3fc;}
.pf .vk-title strong {font-size:14px;}
.pf .vk-title span,.pf .vk-copy small,.pf .vk-help,.pf .vk-confirm small {display:block;font-size:12px;color:#647e9f;line-height:1.5;}
.pf .vk-line {padding:12px 17px;transition:background .2s;}
.pf .vk-line+.vk-line {border-top:1px solid #eff4fb;}
.pf .vk-line:hover,.pf .vk-working {background:#fafdff;}
.pf .vk-tile {display:grid;place-items:center;color:#2676ed;background:#eaf3ff;width:37px;height:37px;border-radius:11px;flex-shrink:0;}
.pf .vk-whisper .vk-tile {color:#7861e7;background:#f1edff;}
.pf .vk-tiny .vk-tile {color:#00a194;background:#e3faf7;}
.pf .vk-small .vk-tile {color:#8360d9;background:#f5efff;}
.pf .vk-copy {flex:1;min-width:0;}
.pf .vk-copy>div {flex-wrap:wrap;gap:5px;}
.pf .vk-copy b {font-size:14px;}
.pf .vk-copy small,.pf .vk-confirm small {margin-top:3px;}
.pf .vk-badge.vk-pale {color:#3772bc;background:#edf5ff;}
.pf .vk-actions {gap:10px;font-variant-numeric:tabular-nums;font-size:12px;color:#5c799c;white-space:nowrap;}
.pf .vk-act,.pf .vk-delete,.pf .vk-system {display:inline-flex;gap:5px;align-items:center;justify-content:center;color:#2170e7;background:#eff6ff;border:1px solid #d4e7ff;border-radius:9px;min-height:32px;min-width:74px;padding:5px 10px;font-size:12px;font-weight:600;transition:background .2s,transform .18s;}
.pf .vk-act:hover:enabled {background:#e2efff;transform:translateY(-1px);}
.pf .vk-delete {color:#7690b4;background:transparent;border-color:transparent;min-width:32px;padding:5px;}
.pf .vk-delete:hover:enabled {color:#d54c60;background:#fff1f5;}
.pf .vk-system {color:#098773;background:transparent;border-color:transparent;}
.pf .vk-line button:disabled {opacity:.5;cursor:default;}
.pf .vk-confirm,.pf .vk-warning,.pf .vk-meter {animation:fq-stk-tab .2s var(--ease) both;margin:10px 0 0 46px;scroll-margin-block:16px;}
.pf .vk-confirm {padding:10px 12px;border-radius:11px;background:#edf6ff;flex-wrap:wrap;}
.pf .vk-confirm>div {flex:1 1 175px;}
.pf .vk-confirm .vk-confirm-btn {background:#287cff;border-color:transparent;color:white;}
.pf .vk-confirm .vk-confirm-btn:hover:enabled {background:#1164dc;}
.pf .vk-confirm .vk-red,.pf .vk-confirm .vk-red:hover:enabled {background:#e25870;}
.pf .vk-meter>div {justify-content:space-between;color:#216ed5;font-size:12px;flex-wrap:wrap;font-variant-numeric:tabular-nums;gap:3px;}
.pf .vk-meter>[role=progressbar] {height:6px;background:#e1edff;overflow:hidden;border-radius:8px;margin-top:7px;}
.pf .vk-meter i {display:block;height:100%;border-radius:8px;background:linear-gradient(90deg,#2f7cff,#4fcaff);transition:width .38s ease;}
.pf .vk-meter .vk-pulse {animation:vk-probe 1s ease-in-out alternate infinite;}
@keyframes vk-probe {from {transform:translateX(0)}to {transform:translateX(315%)}}
.pf .vk-help {text-align:center;}
.pf .vk-warning {color:#b76322;background:#fff6e9;border-radius:9px;padding:8px 11px;margin:5px 0;font-size:12px;}
@container (max-width:540px) {
 .pf .vk-banner,.pf .vk-line,.pf .vk-title {padding:11px 12px;}
 .pf .vk-main {flex-wrap:wrap;gap:7px;}
 .pf .vk-copy {flex:1 1 170px;}
 .pf .vk-copy small {font-size:11px;}
 .pf .vk-actions {margin-left:auto;gap:6px;}
 .pf .vk-confirm,.pf .vk-meter {margin-left:0;}
 .pf .vk-confirm>div {flex-basis:100%;}
 .pf .vk-title {gap:5px;}
}
@container (max-width:350px) {
 .pf .fr-trip .fr-nav button {font-size:11px;padding-inline:1px;}
 .pf .vk-tile {width:28px;height:28px;}
}
@media (prefers-reduced-motion:reduce) { .pf .fr-trip .vk-panel,.pf .vk-confirm,.pf .vk-warning,.pf .vk-meter,.pf .vk-meter .vk-pulse {animation:none;} .pf .vk-meter i {transition:none;} }

.pf .fr-trip .fr-nav:has(> :nth-child(5)) {
  --n: 5;
}
.pf .fr-trip .fr-nav:has(> :nth-child(5)[aria-pressed='true']) {
  --i: 4;
}
.pf .bc-platform {
  display:flex; align-items:center; gap:clamp(8px,2vw,22px);
  border-bottom:1px solid #d6e6f8; min-width:0;
}
.pf .bc-platform strong {
  display:flex; align-items:center; gap:8px; font-size:14px; color:#173c68; white-space:nowrap;
}
.pf .bc-platform strong::before {
  content:""; width:3px; height:14px; background:#378bff; border-radius:4px;
}
.pf .bc-platform button {
  --site:#d63377; display:inline-flex; align-items:center; justify-content:center;
  gap:6px; position:relative; padding:7px 5px 10px; min-height:36px;
  border:0; background:transparent; color:#536f92; font:inherit;
  font-size:13px; font-weight:600; white-space:nowrap; cursor:pointer;
  transition:color .18s ease;
}
.pf .bc-platform button[data-site=douyin] { --site:#007b92; }
.pf .bc-platform button:is(:hover,[aria-pressed=true]) { color:var(--site); }
.pf .bc-platform button::after {
  position:absolute; content:""; inset:auto 1px -1px; height:3px; border-radius:4px;
  background:var(--site); transform:scaleX(0); transition:transform .22s var(--ease,ease-out);
}
.pf .bc-platform button[aria-pressed=true]::after { transform:scaleX(1); }
.pf .bc-platform button:focus-visible { outline:2px solid #60a5fa; outline-offset:1px; border-radius:5px; }
@media(prefers-reduced-motion:reduce){.pf .bc-platform button,.pf .bc-platform button::after{transition:none}}
.pf .fr-trip .bc-panel {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 15px;
  border: 0;
  box-shadow: none;
  background: transparent;
  padding: 0;
  min-width: 0;
}
.pf .bc-panel :is(svg, time) {
  flex: none;
}
.pf .bc-panel .bc-top,
.pf .bc-panel :is(.bc-row, .bc-empty) {
  background: #fff;
  border: 1px solid #d9e9fb;
  border-radius: 16px;
  box-shadow: 0 3px 12px #19508f07;
}
.pf .bc-panel .bc-top {
  padding: 16px 19px;
  background: linear-gradient(112deg, #fff 50%, #f0f8ff);
}
.pf .bc-top .pf-toggle {
  font-weight: 640;
  gap: 16px;
}
.pf .bc-top .pf-toggle small {
  font-weight: 400;
  line-height: 1.65;
}
.pf .bc-limit,
.pf .bc-tools,
.pf .bc-meta,
.pf .bc-video,
.pf .bc-video a,
.pf .bc-kind,
.pf .bc-actions,
.pf .bc-actions :is(a, button),
.pf .bc-pages,
.pf .bc-last {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.pf .bc-limit {
  margin-top: 12px;
  gap: 12px;
  font-size: 12px;
  color: #527094;
  flex-wrap: wrap;
}
.pf .bc-limit b {
  font-weight: 650;
  color: #196ce2;
  font-size: 16px;
}
.pf .bc-limit small {
  font-size: 12px;
}
.pf .bc-meter {
  flex: 1;
  max-width: 165px;
  min-width: 50px;
  height: 5px;
  background: #e7f0fb;
  border-radius: 7px;
  overflow: hidden;
}
.pf .bc-meter i {
  display: block;
  height: 100%;
  background: linear-gradient(100deg, #39acff, #307aff);
  border-radius: inherit;
  transition: width 0.35s var(--ease);
}
.pf .bc-last {
  font-size: 12px;
  line-height: 1.6;
  padding: 0 6px;
  overflow-wrap: anywhere;
  color: #517298;
  margin-top: -5px;
}
.pf .bc-last svg {
  color: #2584ec;
}
.pf .bc-tools {
  gap: 10px;
}
.pf .bc-panel .bc-filters {
  flex: 1.3;
  min-width: 290px;
}
.pf .bc-panel .bc-filters button {
  white-space: nowrap;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  padding-block: 6px;
}
.pf .bc-filters button small {
  font-size: 11px;
  font-weight: 500;
  color: inherit;
  opacity: 0.85;
  font-variant-numeric: tabular-nums;
}
.pf .bc-search {
  position: relative;
  flex: 1;
  min-width: 0;
  color: #86a3c6;
}
.pf .bc-panel .bc-search input {
  width: 100%;
  font-size: 13px;
  padding: 0 29px 0 33px;
  height: 38px;
  background: #fff;
  border: 1px solid #d4e5fa;
  border-radius: 11px;
}
.pf .bc-panel .bc-search input:focus {
  border-color: #6eabff;
}
.pf .bc-search > svg,
.pf .bc-search button {
  position: absolute;
  top: 50%;
  transform: translateY(-50%);
  left: 10px;
}
.pf .bc-search > svg {
  pointer-events: none;
}
.pf .bc-search button {
  left: auto;
  right: 4px;
  width: 26px;
  height: 26px;
  color: #708eb1;
}
.pf .bc-panel button.bc-refresh,
.pf .bc-panel .bc-pages button {
  color: #3975ba;
  background: white;
  display: inline-grid;
  place-items: center;
  border: 1px solid #d9e8f9;
  border-radius: 11px;
  font-size: 13px;
  height: 38px;
  padding: 0 12px;
}
.pf .bc-panel button.bc-refresh {
  width: 38px;
  padding: 0;
  flex: none;
}
.pf .bc-refresh svg {
  transition: transform 0.35s var(--ease);
}
.pf .bc-refresh:hover svg {
  transform: rotate(-40deg);
}
.pf .bc-rows {
  display: grid;
  gap: 12px;
  min-width: 0;
  grid-template-columns: minmax(0, 1fr);
}
.pf .bc-panel .bc-row {
  padding: 14px 16px 12px;
  min-width: 0;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 10px;
  overflow-wrap: anywhere;
  box-shadow: 0 2px 10px rgba(24, 62, 107, 0.04);
  transition: border-color 0.2s, box-shadow 0.2s;
}
.pf .bc-panel .bc-row:hover {
  border-color: #bad7fc;
  box-shadow: 0 4px 14px rgba(35, 137, 252, 0.08);
}
.pf .bc-meta {
  font-size: 12px;
  flex-wrap: wrap;
}
.pf .bc-meta time {
  color: #6884a9;
  font-variant-numeric: tabular-nums;
  margin-left: auto;
}
.pf .bc-kind,
.pf .bc-status {
  font-size: 12px;
  color: #1268d7;
  font-weight: 600;
  background: #eaf4ff;
  gap: 5px;
  padding: 4px 8px;
  border-radius: 7px;
  line-height: 1.24;
}
.pf .bc-reply {
  color: #5263cd;
  background: #f0f1ff;
}
.pf .bc-status,
.pf .bc-note {
  color: #995d17;
  background: #fff5e7;
}
.pf .bc-panel .bc-note {
  border-radius: 8px;
  line-height: 1.6;
  padding: 7px 11px;
  font-size: 13px;
}
.pf .bc-panel a {
  color: inherit;
  text-decoration: none;
}
.pf .bc-panel a:hover {
  color: #146fe0;
}
.pf .bc-video {
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 4px 12px;
  background: #f4f8fe;
  border: 1px solid #e3eefb;
  border-radius: 10px;
  padding: 8px 12px;
  transition: border-color 0.18s, background 0.18s;
}
.pf .bc-video:hover {
  background: #eef5ff;
  border-color: #c6defb;
}
.pf .bc-video a {
  font-weight: 600;
  font-size: 13.5px;
  color: #2b4e78;
  max-width: 100%;
  flex: 1 1 220px;
  min-width: 0;
}
.pf .bc-video a svg {
  color: #4a8ae5;
  flex-shrink: 0;
}
.pf .bc-video :is(span, small) {
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  min-width: 0;
}
.pf .bc-video small {
  font-size: 12px;
  color: #6783a6;
  background: rgba(255, 255, 255, 0.78);
  border: 1px solid #e1ecf9;
  border-radius: 6px;
  padding: 2px 7px;
  flex-shrink: 0;
}
.pf .bc-quote {
  background: #f5f6ff;
  border: 1px solid #e5e7fb;
  border-left: 3px solid #8c9cf0;
  border-radius: 5px 10px 10px 5px;
  color: #4d5c8a;
  line-height: 1.6;
  padding: 8px 12px;
  font-size: 13px;
  max-height: 10.8em;
  overflow: auto;
}
.pf .bc-quote b {
  margin-right: 8px;
  color: #4453a8;
  font-weight: 600;
}
.pf .bc-row .bc-body {
  background: linear-gradient(180deg, #ffffff 0%, #f9fcff 100%);
  border: 1px solid #dceafc;
  border-left: 3px solid #388bf8;
  border-radius: 6px 12px 12px 6px;
  padding: 11px 14px;
  color: #102a4c;
  line-height: 1.72;
  font-size: 14.5px;
  white-space: pre-wrap;
}
.pf .bc-row:has(.bc-reply) .bc-body {
  border-color: #e3e6fc;
  border-left-color: #6c7be0;
  background: linear-gradient(180deg, #ffffff 0%, #fafaff 100%);
}
.pf .bc-panel .bc-actions {
  border-top: 1px solid #edf3fb;
  padding-top: 9px;
  gap: 8px;
  flex-wrap: wrap;
}
.pf .bc-panel .bc-actions :is(a, button) {
  font-size: 12px;
  font-weight: 550;
  gap: 5px;
  line-height: 1.4;
  padding: 6px 9px;
  border-radius: 9px;
  background: #f2f7ff;
  color: #2866ae;
  transition:
    background 0.18s,
    transform 0.2s var(--spring);
}
.pf .bc-panel .bc-actions button:active {
  transform: scale(0.965);
}
.pf .bc-ev {
  font-size: 12px;
  color: #6b86a8;
  line-height: 1.5;
  flex: 1 1 200px;
  min-width: 0;
}
.pf .bc-links {
  margin-left: auto;
  display: flex;
  align-items: center;
}
.pf .bc-panel .bc-links :is(.bc-copy, .bc-open) {
  background: transparent;
  color: #226ed4;
}
.pf .bc-panel .bc-links .bc-copy {
  color: #688bb6;
  padding: 7px;
}
.pf .bc-reset {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: #517298;
  margin: -7px 2px;
}
.pf .bc-reset button {
  font-size: 12px;
  color: #146fe0;
  padding: 4px 5px;
}
.pf .bc-panel .bc-actions :is(a, button):hover,
.pf .bc-actions button[aria-expanded='true'] {
  background: #e6f1ff;
  color: #0e69dd;
}
.pf .bc-panel .bc-actions .bc-returns b {
  display: inline-grid;
  place-items: center;
  font-size: 11px;
  background: #3288f9;
  color: white;
  border-radius: 99px;
  min-width: 17px;
  height: 17px;
  line-height: 17px;
}
.pf .bc-panel .bc-trace .fq-class-log {
  margin: 1px 0;
  background: #f4f8ff;
  border-radius: 12px;
}
.pf .bc-trace .fq-class-log > summary {
  display: none;
}
.pf .bc-trace .fq-trace {
  display: grid;
  border-bottom: 1px solid #e1ebfb;
  font-size: 13px;
}
.pf .bc-trace .fq-trace:last-child {
  border-bottom: none;
}
.pf .bc-panel .bc-empty {
  display: grid;
  justify-items: center;
  text-align: center;
  align-content: center;
  padding: 30px 12px;
  gap: 8px;
  min-height: 195px;
}
.pf .bc-empty > div {
  position: relative;
  display: grid;
  place-items: center;
  width: 54px;
  height: 54px;
  border-radius: 17px;
  transform: rotate(-6deg);
  color: #2389fc;
  background: linear-gradient(135deg, #ebf6ff, #deedff);
  margin-bottom: 7px;
}
.pf .bc-empty svg + svg {
  position: absolute;
  right: -4px;
  top: -3px;
  color: #68afff;
  fill: #cce9ff;
}
.pf .bc-empty b {
  font-size: 15px;
  font-weight: 620;
  color: #2f5989;
}
.pf .bc-panel .bc-pages {
  justify-content: center;
  gap: 15px;
}
@media (prefers-reduced-motion: no-preference) {
  .pf .bc-panel .bc-row,
  .pf .bc-empty,
  .pf .bc-trace {
    animation: fq-stk-tab 0.25s var(--ease) both;
  }
}
@container (max-width:735px) {
  .pf .bc-panel .bc-tools {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 8px;
  }
  .pf .bc-panel .bc-filters {
    grid-column: 1/-1;
    min-width: 0;
  }
  .pf .bc-panel .bc-row,
  .pf .bc-panel .bc-top {
    padding: 13px;
  }
  .pf .bc-limit {
    gap: 7px;
  }
  .pf .bc-limit small {
    width: 100%;
  }
}
@container (max-width:540px) {
  .pf .fr-trip .fr-nav button svg {
    display: none;
  }
  .pf .fr-trip .fr-nav button {
    font-size: 12px;
    padding-inline: 1px;
    white-space: nowrap;
  }
  .pf .bc-panel .bc-actions :is(a, button) {
    padding: 6px;
    font-size: 12px;
  }
  .pf .bc-panel .bc-filters button {
    font-size: 12px;
    gap: 3px;
  }
}
@container (max-width:365px) {
  .pf .bc-panel .bc-filters button small,
  .pf .bc-panel .bc-actions :is(.bc-returns, .fq-add-lesson) > svg {
    display: none;
  }
  .pf .bc-panel .bc-row {
    padding: 10px;
  }
  .pf .bc-panel .bc-actions {
    gap: 4px;
  }
}

.pf .fr-trip .fr-nav { flex:none; margin:14px 18px 0; }
.pf .fr-trip .fr-nav button { display:flex; align-items:center; gap:6px; justify-content:center; min-height:34px; }
.pf .fr-trip .fr-fields { min-width:0; border:0; padding:0; margin:0; }
.pf .fr-trip .fr-fields>.pf-card { animation:fq-stk-tab .25s var(--ease) both; }
.pf .fr-trip .pf-app header { display:flex; align-items:center; gap:7px; flex-wrap:wrap; }
.pf .fr-trip .fr-logout { margin-left:auto; }
.pf .fr-trip .fr-logout .pf-row { gap:4px; }
.pf .fr-trip .fr-logout .pf-btn { min-height:28px; height:auto; padding:4px 7px; font-size:12px; }
.pf .fr-trip .fr-logout > .pf-btn:not(:disabled):hover { background:#ffedf0; color:#c83b53; }
.pf .fr-trip .pf-app header svg { color:var(--site); }
.pf .fr-trip .pf-app.bili { --site:#e65790; background:linear-gradient(120deg,#fff6fb,#fff 82%); }
.pf .fr-trip .pf-app.douyin { --site:#168eab; background:linear-gradient(120deg,#effbff,#fff 82%); }
.pf .fr-trip .pf-watch { overflow-wrap:anywhere; }
.pf .fr-trip .pf-inline { flex-wrap:wrap; }
.pf .fr-trip .pf-inline input { min-width:min(175px,100%); }
.pf .fr-trip .fq-stk-foot-note { margin-right:auto; }
.pf .fr-trip .fq-stk-foot { gap:12px; }
@container (max-width:620px) {
 .pf .fr-trip .fr-nav { margin:10px 12px 0; }
 .pf .fr-trip .fr-nav button { font-size:12px; gap:4px; }
 .pf .fr-trip .fq-stk-body { padding:10px 12px; }
 .pf .fr-trip .pf-inline input { flex-basis:100%; }
 .pf .fr-trip .pf-inline button { flex:1; }
}
@container (max-width:410px) {
 .pf .fr-trip .fq-stk-titles > span,.pf .fr-trip .fr-nav svg { display:none; }
 .pf .fr-trip .fq-stk-foot { padding:9px; gap:8px; }
}
.pf .fr-trip button.fq-stk-close { display:grid;place-items:center; background:white; border:1px solid #d5e5f8; color:#426991; }
.pf .fr-trip button.fq-stk-close:hover { color:#146bdf; border-color:#a7ccff; }
.pf .fr-trip .fq-stk-body { overflow-anchor:none; }
.pf .fr-trip .fr-fields .pf-app { min-width:0; }
.pf .fq-rail-bottom {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
}
.pf .fq-rail-sleep {
  position: relative;
}
.pf .fq-rail-sleep:hover svg {
  animation: fq-ring 0.46s var(--ease);
}
.pf .fq-rail-sleep.sleeping {
  color: #3b5be0;
  background: #ffffffbf;
}
.pf .fq-sleep-dot {
  position: absolute;
  top: 6px;
  right: 6px;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #5b7cff;
  box-shadow: 0 0 0 2px #eaf3ff;
  animation: fq-twinkle 2.2s ease-in-out infinite;
}
.pf .fq-popup.fq-quiet {
  width: 416px;
  height: auto;
  max-height: 100%;
  padding: 15px 18px 0;
  gap: 12px;
  transform-origin: 0% 88%;
}
.pf .fq-popup.fq-quiet footer {
  position: static;
  box-shadow: none;
  margin: 2px -18px 0;
  padding: 11px 18px 13px;
  border-top: 1px solid #e6edf8;
}
.pf .fq-sleep-hero {
  position: relative;
  overflow: hidden;
  border-radius: 15px;
  padding: 15px 16px 13px;
  background: linear-gradient(135deg, #f3f7fd, #ebf3fc);
  border: 1px solid #dfeaf8;
  display: flex;
  flex-direction: column;
  gap: 9px;
  transition:
    background 0.35s var(--ease),
    border-color 0.35s var(--ease);
}
.pf .fq-sleep-hero.is-on {
  background: linear-gradient(135deg, #e7f0ff 0%, #e1e8ff 52%, #e6f4ff 100%);
  border-color: #c8dcff;
}
.pf .fq-sleep-hero.is-now {
  background: linear-gradient(135deg, #dee9ff 0%, #d8e1ff 50%, #dff0ff 100%);
  border-color: #b5ceff;
}
.pf .fq-sleep-sky {
  position: absolute;
  right: 14px;
  top: 12px;
  color: #5b89e655;
  pointer-events: none;
  display: grid;
  place-items: center;
}
.pf .fq-sleep-hero.is-on .fq-sleep-sky {
  color: #3f6be066;
}
.pf .fq-sleep-sky svg {
  animation: fq-float 4.2s ease-in-out infinite;
}
.pf .fq-sleep-sky span {
  position: absolute;
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: #5c88ff88;
  animation: fq-twinkle 2.6s ease-in-out infinite;
}
.pf .fq-sleep-sky span:nth-child(1) {
  left: -14px;
  top: 4px;
}
.pf .fq-sleep-sky span:nth-child(2) {
  left: -24px;
  top: 18px;
  width: 3px;
  height: 3px;
  animation-delay: 0.7s;
}
.pf .fq-sleep-sky span:nth-child(3) {
  right: 4px;
  bottom: -6px;
  width: 3px;
  height: 3px;
  animation-delay: 1.3s;
}
.pf .fq-sleep-badge {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  width: fit-content;
  font-size: 11.5px;
  font-weight: 600;
  color: #5b7699;
  background: #ffffffc7;
  border: 1px solid #dce7f5;
  padding: 3px 9px;
  border-radius: 999px;
}
.pf .fq-sleep-hero.is-on .fq-sleep-badge {
  color: #2557c4;
  border-color: #c8dcff;
}
.pf .fq-sleep-badge i {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #9eb3cc;
}
.pf .fq-sleep-hero.is-on .fq-sleep-badge i {
  background: #3374f2;
}
.pf .fq-sleep-hero.is-now .fq-sleep-badge i {
  background: #5b6cff;
  box-shadow: 0 0 0 3px #5b6cff2e;
}
.pf .fq-sleep-clock {
  display: flex;
  align-items: baseline;
  gap: 6px;
  flex-wrap: wrap;
  font-variant-numeric: tabular-nums;
  color: #123664;
}
.pf .fq-sleep-clock b {
  font-size: 21px;
  font-weight: 700;
  letter-spacing: -0.02em;
}
.pf .fq-sleep-dash {
  color: #7d99bc;
  font-weight: 500;
}
.pf .fq-sleep-clock em {
  font-style: normal;
  font-size: 11px;
  font-weight: 600;
  color: #2e60cc;
  background: #ffffffc4;
  border: 1px solid #c9ddff;
  padding: 1px 6px;
  border-radius: 6px;
  align-self: center;
}
.pf .fq-sleep-clock small {
  margin-left: auto;
  font-size: 12px;
  color: #466996;
}
.pf .fq-sleep-timeline {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-top: 2px;
}
.pf .fq-sleep-track {
  position: relative;
  height: 9px;
  border-radius: 999px;
  background: #ffffffba;
  border: 1px solid #d4e3f7;
  overflow: hidden;
}
.pf .fq-sleep-seg {
  position: absolute;
  top: 0;
  bottom: 0;
  border-radius: 999px;
  background: linear-gradient(90deg, #4b8bff, #5b6dff);
  transition:
    left 0.3s var(--ease),
    width 0.3s var(--ease),
    opacity 0.24s var(--ease);
}
.pf .fq-sleep-now {
  position: absolute;
  top: -1px;
  bottom: -1px;
  width: 2px;
  margin-left: -1px;
  background: #ff7a45;
  border-radius: 2px;
  box-shadow: 0 0 4px #ff7a4580;
}
.pf .fq-sleep-ticks {
  display: flex;
  justify-content: space-between;
  font-size: 10.5px;
  color: #6b86a8;
  font-variant-numeric: tabular-nums;
  padding: 0 1px;
}
.pf .fq-sleep-switch {
  padding: 10px 12px;
  border-radius: 12px;
  background: #f6faff;
  border: 1px solid #e2edf9;
}
.pf .fq-sleep-drawer {
  display: grid;
  grid-template-rows: 0fr;
  opacity: 0;
  margin-top: -12px;
  pointer-events: none;
  visibility: hidden;
  transition:
    grid-template-rows 0.28s var(--ease),
    opacity 0.22s var(--ease),
    margin-top 0.28s var(--ease),
    visibility 0s linear 0.28s;
}
.pf .fq-sleep-drawer.open {
  grid-template-rows: 1fr;
  opacity: 1;
  margin-top: 0;
  pointer-events: auto;
  visibility: visible;
  transition:
    grid-template-rows 0.3s var(--ease),
    opacity 0.24s var(--ease),
    margin-top 0.3s var(--ease),
    visibility 0s linear 0s;
}
.pf .fq-sleep-drawer-inner {
  overflow: hidden;
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: 10px;
  transform: translateY(-6px) scale(0.985);
  transform-origin: top center;
  transition: transform 0.28s var(--ease);
}
.pf .fq-sleep-drawer.open > .fq-sleep-drawer-inner {
  transform: translateY(0) scale(1);
}
.pf .fq-sleep-grid {
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  align-items: end;
  gap: 10px;
}
.pf .fq-sleep-grid label {
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.pf .fq-sleep-grid label > span {
  font-size: 12px;
  font-weight: 600;
  color: #426188;
}
.pf .fq-sleep-grid .pf-sel-lbl {
  font-variant-numeric: tabular-nums;
  font-weight: 550;
}
.pf .fq-sleep-grid select,
.pf .fq-sleep-grid .pf-sel-btn {
  width: 100%;
  min-height: 38px;
  border-radius: 11px;
  border: 1px solid #d5e5f8;
  background: #fbfdff;
  color: #123664;
  font-size: 14px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  padding: 0 32px 0 12px;
  cursor: pointer;
  transition:
    border-color 0.2s,
    box-shadow 0.2s;
}
.pf .fq-sleep-grid select:focus,
.pf .fq-sleep-grid .pf-sel[data-open='true'] > .pf-sel-btn,
.pf .fq-sleep-grid .pf-sel-btn:focus-visible {
  border-color: #6ea9fb;
  background: #ffffff;
  box-shadow: 0 0 0 3px #4b8bff24;
  outline: none;
}
.pf .fq-sleep-arrow {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 3px;
  min-height: 38px;
  color: #6988ad;
}
.pf .fq-sleep-arrow em {
  font-style: normal;
  font-size: 10px;
  font-weight: 600;
  color: #2b60cf;
  background: #e8f1ff;
  padding: 1px 5px;
  border-radius: 5px;
  line-height: 1.3;
}
.pf .fq-sleep-presets {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 6px;
}
.pf .fq-sleep-presets button {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 1px;
  padding: 7px 4px;
  border-radius: 10px;
  border: 1px solid #e1ecf9;
  background: #f8fbff;
  color: #46648a;
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  transition:
    background 0.2s,
    border-color 0.2s,
    color 0.2s,
    transform 0.16s var(--ease);
}
.pf .fq-sleep-presets button b {
  font-size: 12px;
  font-weight: 600;
}
.pf .fq-sleep-presets button:hover {
  border-color: #b8d6fb;
  background: #eff6ff;
  transform: translateY(-1px);
}
.pf .fq-sleep-presets button[aria-pressed='true'] {
  background: linear-gradient(135deg, #e7f2ff, #ddeaff);
  border-color: #84b4fc;
  color: #1659c7;
  box-shadow: 0 2px 8px #266ee81c;
}
.pf .fq-sleep-rule {
  display: flex;
  align-items: flex-start;
  gap: 9px;
  padding: 11px 12px;
  border-radius: 12px;
  background: #f4f8ff;
  border: 1px solid #dce9fa;
  color: #29568f;
}
.pf .fq-sleep-rule > svg {
  flex: none;
  margin-top: 2px;
  color: #2d70e6;
}
.pf .fq-sleep-rule strong {
  display: block;
  font-size: 12.5px;
  font-weight: 650;
  color: #143c70;
  margin-bottom: 2px;
}
.pf .fq-sleep-rule small {
  font-size: 11.5px;
  line-height: 1.55;
  color: #547091;
}
@keyframes fq-ring {
  0%,
  100% {
    transform: rotate(0deg);
  }
  20% {
    transform: rotate(-13deg);
  }
  45% {
    transform: rotate(11deg);
  }
  70% {
    transform: rotate(-6deg);
  }
  85% {
    transform: rotate(4deg);
  }
}
@keyframes fq-float {
  0%,
  100% {
    transform: translateY(0);
  }
  50% {
    transform: translateY(-4px);
  }
}
@keyframes fq-twinkle {
  0%,
  100% {
    opacity: 0.45;
    transform: scale(0.9);
  }
  50% {
    opacity: 1;
    transform: scale(1.15);
  }
}
.pf .fq-start,
.pf .fq-empty-rate {
  text-align: center;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 9px;
  min-height: 95px;
  margin-top: 14px;
  color: var(--muted);
}
.pf .fq-welcome .fq-save {
  margin: 0;
}
.pf .fq-contact small {
  margin-left: auto;
}
.pf .fq-speaker,
.pf .fq-person-head > div > div,
.pf .fq-person-form label > span,
.pf .fq-affinity,
.pf .fq-memory-top,
.pf .fq-review b {
  display: flex;
  align-items: center;
  gap: 6px;
}
.pf .fq .fq-pinned,
.pf .fq .fq-owner,
.pf .fq .fq-unsaved {
  display: inline-flex;
  gap: 3px;
  align-items: center;
  width: max-content;
  flex: none;
  padding: 1px 6px;
  color: #1566d3;
  background: #e0efff;
  border-radius: 6px;
  font-size: 11px;
  line-height: 1.5;
  font-style: normal;
  font-weight: 550;
}
.pf .fq .fq-pinned {
  color: #387cce;
  background: transparent;
  padding: 0;
}
.pf .fq .fq-pinned svg {
  color: inherit;
}
.pf .fq .fq-unsaved {
  color: #995915;
  background: #fff3dc;
  font-size: 11px;
}
.pf .fq-speaker:has(.fq-owner) + button.fq-bubble {
  box-shadow:
    0 0 0 1px #b9d9ff,
    0 2px 8px #1177df08;
}
.pf button.fq-headshot {
  flex: none;
  border-radius: 50%;
}
.pf button.fq-headshot:hover,
.pf button.fq-headshot:focus-visible {
  box-shadow:
    0 0 0 3px white,
    0 0 0 5px #82b7fb;
  translate: 0 -1px;
}
.pf .fq-live {
  font-size: 11px;
  color: #1873cf;
  background: #e7f4ff;
  padding: 4px 8px;
  border-radius: 20px;
  flex: none;
}
.pf .fq-meta {
  display: flex;
  align-items: center;
  gap: 6px;
  white-space: normal;
  flex-wrap: wrap;
}
.pf .fq-meta b {
  font-weight: 600;
  color: #41627f;
}
.pf .fq-source {
  font-variant-numeric: tabular-nums;
}
.pf .fq-model-tag {
  margin-left: auto;
  padding: 1px 8px;
  border-radius: 9px;
  background: #e9f3ff;
  color: #1268db;
  font-size: 11px;
  font-weight: 500;
  line-height: 1.6;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.pf .fq-review,
.pf .fq-diagnostics {
  border-radius: 12px;
  color: #37587b;
  padding: 10px 13px;
  background: #f0f7ff;
}
.pf .fq-review b {
  font-size: 13px;
  color: #165dad;
}
.pf .fq-review p,
.pf .fq-diagnostics small {
  margin-top: 5px;
  font-size: 12px;
}
.pf .fq-review small {
  margin-top: 7px;
}
.pf .fq-detail button.fq-add-lesson{display:flex;align-items:center;justify-content:center;gap:7px;width:100%;border:1px solid #cfe3ff;background:#edf6ff;color:#1263ce;padding:9px 12px;font-weight:600;border-radius:10px;margin:12px 0;font-size:14px;cursor:pointer;transition:background .18s}
.pf .fq-detail button.fq-add-lesson:hover{background:#ddebff}
.pf dialog.fq-teach-dialog{position:fixed;inset:0;margin:auto;padding:0;border:0;background:transparent;width:100vw;height:100vh;max-height:100vh;max-width:100vw;overflow:hidden}
.pf dialog.fq-teach-dialog::backdrop{background:rgba(16,42,78,.36)}
.pf dialog.fq-teach-dialog iframe{display:block;width:100%;height:100%;border:0;background:transparent}

.pf .fq-class-log {margin:10px 0;overflow-wrap:anywhere}
.pf .fq-class-log summary {padding:9px 12px;background:#edf5ff;border-radius:10px;color:#185bab;font-size:14px;font-weight:600}
.pf .fq-class-log summary:hover {background:#e3efff}
.pf .fq-class-log summary strong {float:right;color:#1769dc}
.pf .fq-class-history .fq-trace {padding:12px;gap:9px;white-space:pre-wrap;line-height:1.6}
.pf .fq-class-history b {color:#275685}
.pf .fq-class-history .fq-draft {padding:9px 12px;background:#fff;border-radius:9px;color:#183854}
.pf .fq-class-hit {display:grid;gap:3px}
.pf .fq-hit-heading {display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.pf .fq-hit-heading button.fq-edit-hit {border:0;background:none;padding:2px 5px;border-radius:6px;color:#176cff;font-size:0.92em;font-weight:500;cursor:pointer;transition:background-color .16s ease}
.pf .fq-hit-heading button.fq-edit-hit:hover,.pf .fq-hit-heading button.fq-edit-hit:focus-visible {background:#247eff18;color:#085ddc}
.pf .fq-class-hit span {color:#426e9f;margin-right:8px}
@media(prefers-reduced-motion:no-preference){.pf .fq-class-log[open] .fq-class-history {animation:fq-reveal .18s var(--ease) both}}

.pf .fq-diagnostics summary,
.pf .fq-options summary {
  cursor: pointer;
  color: #365f8d;
  font-size: 12px;
}
.pf .fq-popup {
  animation: fq-reveal 0.23s var(--ease) both;
  transform-origin: 90% 6%;
}
.pf .fq-popup .fq-popup-title {
  min-height: 30px;
}

.pf .fq-popup.fq-rates{overflow:auto;overscroll-behavior:contain;gap:10px;scrollbar-width:thin}
.pf .fq-periods{display:grid;gap:7px}
.pf .fq-hours{background:#f2f7ff;border-radius:11px;padding:0 11px;color:#2169db}
.pf .fq-hours.silent{background:#f3f4fc;color:#5869ad}
.pf .fq-hours button{display:flex;width:100%;align-items:center;gap:9px;padding:10px 0;border:0;background:transparent;color:inherit;cursor:pointer;font:inherit}
.pf .fq-hours strong{font-size:13px;color:#193b64}
.pf .fq-hours span{font-size:12px}
.pf .fq-hours i{display:block;margin-left:auto;width:31px;border-radius:20px;background:#c6d5ea;padding:3px;transition:background .18s}
.pf .fq-hours i:before{content:'';display:block;width:13px;height:13px;border-radius:50%;background:white;transition:transform .18s}
.pf .fq-hours [aria-checked=true] i{background:currentColor}
.pf .fq-hours [aria-checked=true] i:before{transform:translateX(12px)}
.pf .fq-times{display:grid;grid-template-columns:1fr auto 1fr auto;align-items:center;gap:6px;padding:0 0 10px;animation:fq-rise .18s ease-out}
.pf .fq-hours .fq-times input{min-width:0;width:100%;padding:3px 5px;background:white;border:1px solid #dce8fa;color:#204671;border-radius:7px;font:13px system-ui;height:30px}
.pf .fish-listen{display:grid;gap:12px;min-width:0;grid-template-columns:minmax(0,1fr);font-size:13px}
.pf .fish-listen .fl-block{padding:11px 12px;background:#f4f8ff;border-radius:12px;display:grid;gap:8px;grid-template-columns:minmax(0,1fr)}
.pf .fish-listen small,.pf .fl-title span{color:#607da3;font-size:12px;line-height:1.6}
.pf .fl-title,.pf .fl-title button,.pf .fl-chips,.pf .fl-quick,.pf .fq-addrow{display:flex;align-items:center;gap:7px}
.pf .fl-title{justify-content:space-between;flex-wrap:wrap;color:#1a406a}
.pf .fl-title button,.pf .fl-chips button,.pf .fl-quick button,.pf .fq-hours .fq-mini{border:0;background:transparent;font-size:12px;cursor:pointer;color:#3773bd;padding:0;width:auto}
.pf .fl-title i{background:#bdcee2;display:block;width:32px;height:19px;border-radius:16px;padding:3px;transition:background .18s}
.pf .fl-title i:before{display:block;content:'';width:13px;height:13px;border-radius:50%;background:white;transition:transform .18s}
.pf .fl-title [aria-checked=true] i{background:#267bff}
.pf .fl-title [aria-checked=true] i:before{transform:translateX(13px)}
.pf .fl-expand{animation:fq-rise .22s ease-out}
.pf .fl-chips,.pf .fl-quick{flex-wrap:wrap;gap:5px}
.pf .fl-chips{background:white;border:1px solid #d8e6fa;border-radius:10px;padding:6px}
.pf .fl-chips:focus-within{border-color:#70adff}
.pf .fl-chips input{min-width:0;flex:1 1 134px;height:26px;border:0;padding:0 4px;font-size:13px;outline:none;box-shadow:none}
.pf .fl-chips button,.pf .fl-quick button{padding:4px 8px;background:#e9f2ff;border-radius:14px;white-space:normal;overflow-wrap:anywhere;max-width:100%;animation:fq-rise .15s ease-out}
.pf .fl-quick{margin-top:8px}
.pf .fl-quick button{background:white;border:1px solid #d8e6fa}
.pf .fl-chips button:hover,.pf .fl-quick button:hover{background:#d9eaff}
.pf .fq-addrow button[role=switch]{flex:1;min-width:0;flex-wrap:wrap;gap:5px}
.pf .fq-hours button.fq-mini{display:grid;place-items:center;background:white;border-radius:8px;color:inherit;width:23px;height:23px;font-size:16px}
.pf .fq-hours button.fq-mini:hover{background:#dbeaff}
.pf .fq-hours button.fq-mini:disabled{opacity:.42;cursor:default}
.pf .fq-hours .fq-times{grid-template-columns:minmax(0,1fr) auto minmax(0,1fr) auto auto;gap:4px}
.pf .fq-hours .fq-times input{padding:2px}
.pf .fq-popup.fq-rates footer{position:sticky;bottom:-18px;background:white;z-index:1;padding:8px 0;box-shadow:0 -6px 10px #ffffffed}
@container (max-width:340px){.pf .fq-times .fl-day{display:none}.pf .fq-hours .fq-times{grid-template-columns:1fr auto 1fr auto}}
.pf .fr-keywords .bad-chip {
  max-width:100%; min-width:0; display:inline-flex; align-items:center;
  border-radius:14px; background:#e9f2ff; color:#2563cb;
}
.pf .fr-keywords .bad-chip button { font:inherit; font-size:13px; line-height:1.5; cursor:pointer; background:none;
  border:0; border-radius:13px; padding:4px 4px 4px 10px; color:inherit; text-align:left; }
.pf .fr-keywords .bad-chip .bad-name { min-width:0; white-space:pre-wrap; overflow-wrap:anywhere; }
.pf .fr-keywords .bad-chip .bad-remove { padding:2px 8px 2px 5px; font-size:16px; flex:none; }
.pf .fr-keywords .bad-chip button:hover:not(:disabled) { background:#e9f2ff; }
.pf .fr-keywords .bad-chip .bad-remove:hover:not(:disabled) { color:#cd3957; background:#ffe9ed; }
.pf .fr-keywords .bad-chip button:disabled { cursor:default; }
.pf .fr-keywords .fl-chips{max-height:170px;overflow-y:auto;align-content:flex-start}
@media(prefers-reduced-motion:no-preference){.pf .fr-keywords .bad-chip:last-of-type{animation:fq-rise .22s ease-out}}
.pf .fish-listen .fl-chips input:not([type=checkbox]){min-height:26px;background:transparent;box-shadow:none}
.pf .fq-hours .fq-times input[type=time]{min-height:30px}
.pf .fish-listen .fq-rate input[type=range]{width:100%}

.pf .fq-qq-search { position:relative; z-index:3; animation:fq-rise .2s var(--ease) }
.pf .fq-qq-search .fq-number { transition:background .18s,border-color .18s,box-shadow .18s }
.pf .fq-qq-search .fq-number:focus-within { box-shadow:0 0 0 3px #226ef012 }
.pf .fq-qq-search .fq-number input:focus { box-shadow:none; border:0; outline:none }
.pf .fq-qq-search .fq-number input { min-width:9ch; font-variant-numeric:tabular-nums }
.pf .fq-qq-search .fq-number > :is(svg,button) { flex:none }
.pf .fq-qq-name { overflow:hidden; text-overflow:ellipsis; white-space:nowrap }
.pf .fq-number .fq-qq-name { max-width:38%; color:var(--blue); font-size:12px }
.pf .fq-qq-list {
  position:absolute; inset:calc(100% + 5px) 0 auto;
  padding:4px; background:white; border:1px solid #d4e6ff; border-radius:12px;
  box-shadow:0 8px 22px #10427c1c,0 2px 5px #10427c0b;
  transform-origin:top center; animation:fq-reveal .18s var(--ease);
}
.pf .fq-qq-list[hidden] { display:none; pointer-events:none }
@media (prefers-reduced-motion:no-preference) {
  @supports (transition-behavior:allow-discrete) {
    .pf .fq-qq-list[hidden] { opacity:0; transform:translateY(-4px) scale(.98); animation:none;
      transition:opacity .12s ease,transform .12s ease,display .12s allow-discrete }
  }
}
.pf .fq-qq-list button {
  width:100%; height:37px; justify-content:flex-start; padding:0 9px; gap:9px; border-radius:8px;
}
.pf .fq-qq-list button:is(:hover,[aria-selected=true]) {background:var(--ice);color:var(--blue)}
.pf .fq-qq-list button .fq-face {width:25px; height:25px; align-self:center; font-size:12px}
.pf .fq-qq-id { flex:none; margin-left:auto; color:var(--muted); font-size:12px; font-variant-numeric:tabular-nums }
.pf .fq-qq-id b {color:var(--blue);font-weight:650}
.pf .fq-qq-search:has([aria-expanded=true]) + .fq-empty-rate { visibility:hidden }
.pf .fq-qq-search + .fq-empty-rate { margin:0; min-height:163px; display:flex }
@container (max-width:760px) {
  .pf .fq-qq-search + .fq-empty-rate { min-height:151px }
}
.pf .fq-rates .fq-action-note { display:flex; align-items:center; gap:12px }
.pf .fq-rates .fq-rate-cancel { padding:7px 14px; color:#476586; background:#f3f7fd; border-radius:10px; font-size:13px }
.pf .fq-rates .fq-rate-cancel:hover {background:#e6f0fe;color:var(--blue)}
.pf .fq-rates .fq-save { min-width:83px }
@container (max-width:365px) {
  .pf .fq-qq-list button { gap:5px; padding:0 5px }
  .pf .fq-rates .fq-action-note { gap:6px }
}
@media (prefers-reduced-motion:reduce) {
  .pf .fq-qq-search, .pf .fq-qq-list { animation:none }
}

.pf .fq-rates {
  width: 382px;
}
.pf .fq-fields {
  display: flex;
  flex-direction: column;
  gap: 12px;
  animation: fq-rise 0.2s var(--ease);
}
.pf .fq .fq-number {
  min-height: 36px;
  flex: 0 0 auto;
}
.pf .fq .fq-number input {
  width: 100%;
  flex: 1;
}
.pf .fq-action-note {
  color: var(--muted);
  font-size: 12px;
}
.pf .fq-shade.fq-from-left,
.pf .fq-shade.fq-center,
.pf .fq-shade.fq-confirm {
  align-items: center;
  justify-content: center;
  padding: 14px;
}
.pf .fq-shade.fq-from-left {
  justify-content: flex-start;
  padding-left: 54px;
}
.pf .fq-shade.fq-confirm {
  z-index: 6;
  background: #12366738;
}
.pf .fq-confirm .fq-popup {
  transform-origin: center;
  width: 356px;
}
.pf .fq-directory-entry { position:relative }
.pf .fq-directory-entry .fq-sleep-dot { background:#f34e61; width:7px; height:7px }
.pf .fq-popup-title button.fq-remove-link {
  color:#d84151; font-size:12px; width:auto; padding:0 7px; white-space:nowrap;
}
.pf .fq-popup-title button.fq-remove-link:hover { background:#fff1f2; color:#c5273b }
.pf .fq-popup-title .fq-remove-link ~ button { margin-left:0 }
.pf .fq-confirm .fq-popup.fq-remove { width:402px; overflow:auto; overflow-wrap:anywhere }
.pf .fq-remove > span { color:var(--muted); line-height:1.7 }
.pf .fq-remove > [role=alert] { color:#cb3449 }
.pf .fq-remove .fq-confirm-options { flex-wrap:wrap; gap:8px }
.pf .fq-remove .fq-link { margin-right:auto }
.pf .fq-remove button.fq-danger { background:#dc4153; box-shadow:none; color:white }
.pf .fq-remove button.fq-danger:hover { background:#bf3043 }
.pf .fq-confirm-options {
  display: flex;
  align-items: center;
  gap: 16px;
  margin-top: 8px;
}
.pf .fq-confirm-options .fq-save {
  margin-left: 0;
}
.pf .fq-confirm-options .fq-abandon {
  color: #ac5261;
  margin-right: auto;
}
.pf .fq-popup:is(.fq-person, .fq-directory) {
  max-height: 100%;
  height: 660px;
  width: 486px;
  overflow: hidden;
  gap: 11px;
  padding: 13px 16px 0;
  transform-origin: center;
}
.pf .fq-popup.fq-directory {
  animation-name: fq-drawer;
  transform-origin: 0% 95%;
}
.pf .fq-popup:is(.fq-person, .fq-directory) footer {
  position: static;
  box-shadow: none;
  margin: 0 -16px;
  padding: 11px 16px 13px;
  border-top: 1px solid #e6edf8;
}
.pf .fq-popup :is(.fq-profile-scroll, .fq-options) {
  flex: 1;
  overflow: auto;
  scrollbar-width: thin;
  scrollbar-color: #c3d8f1 transparent;
  min-height: 0;
  overscroll-behavior: contain;
  padding: 1px 4px 4px 1px;
  display: flex;
  flex-direction: column;
  gap: 8px;
  animation: fq-rise 0.22s var(--ease);
}
.pf :is(.fq-profile-scroll, .fq-options) > * {
  flex-shrink: 0;
}
.pf .fq-person-head,
.pf .fq-summary {
  display: flex;
  position: relative;
  align-items: center;
  background: linear-gradient(120deg, #edf6ff, #f1faff);
  border-radius: 13px;
  padding: 13px 16px;
  gap: 12px;
  overflow: hidden;
}
.pf .fq-person-head > .fq-face {
  width: 48px;
  border: 2px solid #fff;
  align-self: center;
  box-shadow: 0 0 0 1px #cfdef3;
}
.pf .fq-person-head .fq-identity {
  min-width: 0;
  flex: 1;
}
.pf .fq-person-head .fq-identity .fq-owner { flex: none }
.pf .fq-person-head button.fq-agent {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  position: relative;
  padding: 0 6px;
  height: 18px;
  border-radius: 999px !important;
  border: 1px solid #d7e0eb;
  background: #e8edf3;
  color: #53657a;
  font-size: 11px;
  line-height: 1;
  font-weight: 600;
  letter-spacing: 0;
  cursor: pointer;
  transition: color .18s, border-color .18s, background-color .18s,
    box-shadow .2s, transform .22s var(--spring);
}
.pf .fq-person-head button.fq-agent::after {
  content: "";
  position: absolute;
  inset: -4px -2px;
  border-radius: inherit;
}
.pf .fq-person-head button.fq-agent[aria-pressed=true] {
  background: #1898ff;
  color: #fff;
  border-color: transparent;
  box-shadow: 0 2px 5px #1898ff30;
}
.pf .fq-person-head button.fq-agent[aria-disabled=false]:hover {
  transform: translateY(-1px);
  border-color: #60baff;
  box-shadow: 0 0 0 3px #1898ff1c;
}
.pf .fq-person-head button.fq-agent[aria-disabled=false]:active { transform: scale(.94) }
.pf .fq-person-head button.fq-agent:focus-visible { outline: 2px solid #1898ff; outline-offset: 3px }
.pf .fq-person-head button.fq-agent:disabled { opacity: 1; cursor: default }
.pf .fq-person-head button.fq-agent[aria-busy=true] { cursor: progress }
.pf .fq-person-head button.fq-agent > span {
  flex: none;
  animation: pf-pop .28s var(--spring);
}
.pf .fq .fq-popup.fq-agent-self {
  height: auto;
  width: 384px;
  padding-bottom: 16px;
}
.pf .fq .fq-agent-explain { line-height: 1.65; padding: 0 4px }
.pf:has(.fq-person) .pf-toast { pointer-events: none }
.pf-big:has(.fq-person) .pf-toast { bottom: 145px }

.pf .fq-person-head strong {
  font-size: 16px;
  white-space: nowrap;
  text-overflow: ellipsis;
  overflow: hidden;
}
.pf .fq-affinity {
  margin-left: auto;
  flex-direction: column;
  gap: 0;
  flex: none;
}
.pf .fq-affinity b {
  font-weight: 640;
  font-size: 18px;
  color: #236bcd;
}
.pf .fq-person-form {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 13px 11px;
  padding: 2px;
}
.pf .fq-person-form :is(.fq-person-impression, .fq-person-roomNames, .fq-person-tags, .fq-info) {
  grid-column: 1/-1;
}
.pf .fq-person-form label > span {
  font-size: 12px;
  font-weight: 600;
  color: #47698f;
  margin-bottom: 4px;
}
.pf .fq-person-form label small {
  font-weight: 400;
}
.pf :is(.fq-person-form, .fq-options, .fq-modify) :is(textarea, input) {
  width: 100%;
  min-height: 34px;
  border-radius: 9px;
  padding: 7px 10px;
  font-size: 13px;
  border: 1px solid #dbe8f8;
  background: #fcfdff;
  resize: vertical;
}
.pf :is(.fq-person-form, .fq-options, .fq-modify) :is(textarea, input):focus {
  border-color: #7eb5fb;
  box-shadow: 0 0 0 2px #70b0ff25;
  outline: none;
}
.pf :is(.fq-person-form, .fq-modify) textarea {
  line-height: 1.65;
}
.pf .fq-note-find,
.pf .fq-note-pager,
.pf .fq-modify > div {
  display: flex;
  gap: 10px;
  align-items: center;
}
.pf .fq .fq-note-find .fq-number {
  flex: 1;
}
.pf .fq-note-pager {
  justify-content: space-between;
  padding: 5px 8px;
}
.pf .fq-memory {
  padding: 11px 13px;
  border-radius: 12px;
  background: #f7faff;
  border: 1px solid #e4eefc;
}
.pf .fq-memory-top b {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: #2065b4;
}
.pf .fq-memory-top button {
  margin-left: auto;
  font-size: 12px;
}
.pf .fq-memory p {
  margin: 5px 0 7px;
  line-height: 1.65;
  white-space: pre-wrap;
}
.pf .fq-memory small {
  font-size: 11.5px;
}
.pf .fq-memory.modified {
  background: #f0f7ff;
  border-color: #9cc8ff;
}
.pf .fq-modify {
  display: grid;
  gap: 7px;
  margin: 8px 0;
}
.pf .fq-modify > div > button {
  flex: none;
  border-radius: 9px;
  padding: 5px 9px;
}
.pf .fq-modify > div > button[aria-pressed='true'] {
  background: #dcecff;
  color: var(--blue);
}
.pf .fq-note-find > .fq-link svg {
  transition: transform 0.24s var(--ease);
}
.pf .fq-note-find > .fq-link[aria-expanded='true'] svg {
  transform: rotate(45deg);
}
.pf .fq-note-drawer {
  display: grid;
  grid-template-rows: 0fr;
  opacity: 0;
  margin-top: -8px;
  pointer-events: none;
  visibility: hidden;
  transition:
    grid-template-rows 0.28s var(--ease),
    opacity 0.22s var(--ease),
    margin-top 0.28s var(--ease),
    visibility 0s linear 0.28s;
}
.pf .fq-note-drawer.open {
  grid-template-rows: 1fr;
  opacity: 1;
  margin-top: 0;
  pointer-events: auto;
  visibility: visible;
  transition:
    grid-template-rows 0.3s var(--ease),
    opacity 0.24s var(--ease),
    margin-top 0.3s var(--ease),
    visibility 0s linear 0s;
}
.pf .fq-note-drawer-inner {
  overflow: hidden;
  min-height: 0;
  transform: translateY(-8px) scale(0.985);
  transform-origin: top center;
  transition: transform 0.28s var(--ease);
}
.pf .fq-note-drawer.open > .fq-note-drawer-inner {
  transform: translateY(0) scale(1);
}
.pf .fq-summary {
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
  color: #254f7c;
  isolation: isolate;
}
.pf .fq-summary b {
  color: #145ebd;
  font-size: 19px;
}
.pf .fq-summary-wave {
  inset: 0;
  position: absolute;
  overflow: hidden;
  z-index: -1;
  background: linear-gradient(125deg, transparent 52%, #cfeeff);
}
.pf .fq-summary-wave:before,
.pf .fq-summary-wave:after {
  content: '';
  position: absolute;
  background: #7fc9ff66;
  width: 78%;
  height: 124%;
  left: 42%;
  bottom: -91%;
  border-radius: 45%;
  transform: rotate(-11deg);
}
.pf .fq-summary-wave:after {
  left: 63%;
  bottom: -75%;
  background: #4e9aff40;
  transform: rotate(7deg);
}
.pf .fq-summary-wave span {
  display: block;
  position: absolute;
  border-radius: 50%;
  right: 18px;
  top: 10px;
  width: 13px;
  aspect-ratio: 1;
  background: #ffffff80;
  border: 1px solid white;
  animation: fq-bubble 0.55s var(--ease) both;
}
.pf .fq-summary-wave span:nth-child(2) {
  right: 44px;
  top: 31px;
  width: 8px;
  animation-delay: 0.1s;
}
.pf .fq-summary-wave span:nth-child(3) {
  right: 66px;
  top: 13px;
  width: 20px;
  animation-delay: 0.05s;
}
.pf .fq-find-select {
  display: grid;
  gap: 9px;
}
.pf .fq-options .fq-option {
  position: relative;
  border-radius: 13px;
  background: #fbfdff;
  border: 1px solid #e5eef9;
  transition:
    background 0.2s,
    border-color 0.2s;
}
.pf .fq-options .fq-option.enabled {
  background: #f1f7ff;
  border-color: #cae2ff;
}
.pf .fq-options .fq-option.locked {
  background: linear-gradient(105deg, #e2f1ff, #f2f8ff);
  border-color: #b6d7ff;
}
.pf .fq-options .fq-option:hover {
  border-color: #9bcaff;
}
.pf .fq-options button[role='checkbox'] {
  display: flex;
  align-items: center;
  justify-content: flex-start;
  gap: 12px;
  padding: 10px 14px;
  width: 100%;
  border-radius: 12px;
}
.pf .fq-options button[role='checkbox']:disabled {
  opacity: 1;
  cursor: default;
}
.pf .fq-option .fq-face {
  width: 37px;
}
.pf .fq-option button > div {
  display: grid;
  gap: 2px;
  margin-right: 29px;
}
.pf .fq-option button b {
  text-overflow: ellipsis;
  white-space: nowrap;
  overflow: hidden;
  font-size: 13px;
}
.pf .fq-option button b i {
  margin-left: 6px;
}
.pf .fq-option button small {
  font-size: 11px;
}
.pf .fq-marker {
  display: grid;
  place-items: center;
  margin-left: auto;
  flex: none;
  width: 21px;
  aspect-ratio: 1;
  background: white;
  border-radius: 50%;
  border: 1.5px solid #c5d6e9;
  color: white;
}
.pf .fq-option.enabled .fq-marker {
  background: #267bf4;
  border-color: transparent;
  box-shadow: 0 2px 5px #2278ef20;
}
.pf .fq-option.enabled .fq-marker svg {
  animation: fq-bubble 0.24s var(--ease);
}
.pf .fq-option .fq-mute {
  position: absolute;
  right: 42px;
  top: 50%;
  transform: translateY(-50%);
  padding: 6px;
  border-radius: 9px;
  color: #7893b0;
}
.pf .fq-option button.fq-mute:hover,
.pf .fq-option button.fq-mute[aria-pressed='true'] {
  color: var(--blue);
  background: #dbeafe;
}
.pf .fq-manual-add {
  display: flex;
  flex-wrap: wrap;
  gap: 7px;
}
.pf .fq-manual-add:empty {
  display: none;
}
.pf .fq-manual-add button {
  background: #e9f5ff;
  color: #1c68be;
  border-radius: 9px;
  font-size: 12px;
  padding: 7px 10px;
}
.pf .fq-options details {
  padding: 7px 4px;
}
.pf .fq-options textarea {
  margin: 8px 0 4px;
}
@keyframes fq-bubble {
  from {
    opacity: 0;
    transform: translateY(4px) scale(0.7);
  }
  to {
    opacity: 1;
    transform: none;
  }
}
@keyframes fq-rise {
  from {
    opacity: 0.35;
    transform: translateY(5px);
  }
  to {
    opacity: 1;
    transform: none;
  }
}
@keyframes fq-reveal {
  from {
    opacity: 0;
    transform: translateY(-6px) scale(0.96);
  }
  to {
    opacity: 1;
    transform: none;
  }
}
@keyframes fq-drawer {
  from {
    opacity: 0;
    transform: translateX(-18px) scale(0.98);
  }
  to {
    opacity: 1;
    transform: none;
  }
}
@keyframes fq-fade-out {
  from {
    opacity: 1;
  }
  to {
    opacity: 0;
  }
}
@keyframes fq-reveal-out {
  from {
    opacity: 1;
    transform: none;
  }
  to {
    opacity: 0;
    transform: translateY(-6px) scale(0.95);
  }
}
@keyframes fq-drawer-out {
  from {
    opacity: 1;
    transform: none;
  }
  to {
    opacity: 0;
    transform: translateX(-18px) scale(0.97);
  }
}
.pf .fq-shade.fq-closing {
  pointer-events: none;
  animation: fq-fade-out 0.19s ease-in forwards;
}
.pf .fq-shade.fq-closing > .fq-popup {
  animation: fq-reveal-out 0.19s cubic-bezier(0.4, 0, 1, 1) forwards;
}
.pf .fq-popup.fq-stickers {
  width: min(768px, calc(100% - 8px));
  height: min(100%, 760px);
  max-height: 100%;
  padding: 0;
  gap: 0;
  overflow: hidden;
  border-radius: 20px;
  border: 1px solid #d5e5f9;
  background: linear-gradient(180deg, #fafdff 0%, #f3f9ff 100%);
  box-shadow:
    0 0 0 1px rgba(255, 255, 255, 0.88) inset,
    0 28px 66px -18px rgba(10, 44, 92, 0.28),
    0 10px 26px -10px rgba(26, 111, 240, 0.14);
  transform-origin: 0% 78%;
  animation: fq-stickers-in 0.3s var(--ease) both;
}
.pf .fq-stk-head {
  position: relative;
  overflow: hidden;
  flex: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 15px 18px 14px;
  background: linear-gradient(125deg, #e7f3ff 0%, #f3f9ff 52%, #eaf5ff 100%);
  border-bottom: 1px solid #dbe9fa;
}
.pf .fq-stk-head::before,
.pf .fq-stk-head::after {
  content: '';
  position: absolute;
  border-radius: 50%;
  pointer-events: none;
}
.pf .fq-stk-head::before {
  width: 150px;
  height: 150px;
  right: 48px;
  top: -76px;
  background: radial-gradient(circle, #79c5ff38 0%, transparent 72%);
}
.pf .fq-stk-head::after {
  width: 96px;
  height: 96px;
  right: -14px;
  bottom: -44px;
  background: radial-gradient(circle, #4c95ff2b 0%, transparent 70%);
}
.pf .fq-stk-deco {
  position: absolute;
  right: 54px;
  top: 0;
  bottom: 0;
  width: 118px;
  pointer-events: none;
  overflow: hidden;
}
.pf .fq-stk-deco span {
  position: absolute;
  bottom: -18px;
  border-radius: 50%;
  background: radial-gradient(
    circle at 32% 28%,
    rgba(255, 255, 255, 0.95) 0%,
    rgba(191, 226, 255, 0.36) 46%,
    rgba(72, 156, 255, 0.16) 100%
  );
  border: 1px solid rgba(118, 182, 255, 0.52);
  box-shadow:
    inset 1.5px 1.5px 3px rgba(255, 255, 255, 0.95),
    inset -2px -2px 4px rgba(56, 134, 245, 0.14);
  animation: fq-bub-rise var(--dur, 4.8s) ease-in-out var(--del, 0s) infinite;
}
.pf .fq-stk-deco span::after {
  content: '';
  position: absolute;
  left: 24%;
  top: 22%;
  width: 28%;
  height: 28%;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.95);
}
.pf .fq-stk-deco span:nth-child(1) {
  left: 56px;
  width: 18px;
  height: 18px;
  --dur: 5.4s;
  --del: -0.9s;
  --sway: 6px;
}
.pf .fq-stk-deco span:nth-child(2) {
  left: 34px;
  width: 11px;
  height: 11px;
  --dur: 4.3s;
  --del: -2.2s;
  --sway: -5px;
}
.pf .fq-stk-deco span:nth-child(3) {
  left: 82px;
  width: 13px;
  height: 13px;
  --dur: 4.9s;
  --del: -3.4s;
  --sway: 5px;
}
.pf .fq-stk-deco span:nth-child(4) {
  left: 16px;
  width: 8px;
  height: 8px;
  --dur: 3.9s;
  --del: -1.5s;
  --sway: 4px;
}
.pf .fq-stk-deco span:nth-child(5) {
  left: 68px;
  width: 7px;
  height: 7px;
  --dur: 3.6s;
  --del: -0.3s;
  --sway: -4px;
}
.pf .fq-stk-deco span:nth-child(6) {
  left: 98px;
  width: 9px;
  height: 9px;
  --dur: 4.6s;
  --del: -2.8s;
  --sway: -5px;
}
.pf-still .fq-stk-deco span {
  bottom: auto;
  top: 22px;
  opacity: 0.72;
}
.pf-still .fq-stk-deco span:nth-child(2) {
  top: 38px;
}
.pf-still .fq-stk-deco span:nth-child(3) {
  top: 14px;
}
.pf-still .fq-stk-deco span:nth-child(4) {
  top: 44px;
}
.pf-still .fq-stk-deco span:nth-child(5) {
  top: 46px;
}
.pf-still .fq-stk-deco span:nth-child(6) {
  top: 32px;
}
@keyframes fq-bub-rise {
  0% {
    transform: translate(0, 0) scale(0.68);
    opacity: 0;
  }
  18% {
    opacity: 0.92;
  }
  50% {
    transform: translate(var(--sway, 5px), -42px) scale(0.95);
    opacity: 0.85;
  }
  84% {
    opacity: 0.65;
  }
  100% {
    transform: translate(calc(var(--sway, 5px) * -0.6), -84px) scale(1.08);
    opacity: 0;
  }
}
.pf .fq-stk-id {
  position: relative;
  z-index: 1;
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
}
.pf .fq-stk-emblem {
  flex: none;
  width: 38px;
  height: 38px;
  border-radius: 12px;
  display: grid;
  place-items: center;
  color: white;
  background: linear-gradient(135deg, #54b2ff 0%, #1a6ff0 100%);
  box-shadow:
    0 0 0 1px rgba(255, 255, 255, 0.35) inset,
    0 8px 18px -6px #1a6ff082;
  transition: transform 0.35s var(--spring);
}
.pf .fq-stk-head:hover .fq-stk-emblem {
  transform: rotate(-6deg) scale(1.05);
}
.pf .fq-stk-titles {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.pf .fq-stk-titles > div {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.pf .fq-stk-titles b {
  font-size: 16px;
  font-weight: 700;
  color: #0e3463;
  letter-spacing: 0.01em;
}
.pf .fq-stk-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 2px 9px;
  border-radius: 999px;
  font-style: normal;
  font-size: 11.5px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  color: #1862d4;
  background: rgba(255, 255, 255, 0.82);
  border: 1px solid #cce0fa;
  box-shadow: 0 1px 4px #1a6ff012;
}
.pf .fq-stk-pill i {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #2b89ff;
}
.pf .fq-stk-titles > span {
  font-size: 12px;
  color: #547295;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.pf button.fq-stk-tools {
  position: relative;
  z-index: 1;
  display: flex;
  align-items: center;
  gap: 8px;
  flex: none;
}
.pf button.fq-stk-back,
.pf button.pf-back-pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 32px;
  padding: 0 12px 0 9px;
  border-radius: 10px;
  font-size: 12.5px;
  font-weight: 600;
  color: #1359c9;
  background: rgba(255, 255, 255, 0.88);
  border: 1px solid #bcd8fa;
  cursor: pointer;
  white-space: nowrap;
  transition: background-color 0.2s ease, border-color 0.2s ease, box-shadow 0.22s ease, transform 0.16s ease;
}
.pf button.pf-back-pill {
  height: 30px;
  border-radius: 999px;
  font-size: 12px;
  padding: 0 11px 0 8px;
}
.pf button.fq-stk-back:hover,
.pf button.pf-back-pill:hover {
  background: #ffffff;
  border-color: #7eb4f7;
  box-shadow: 0 4px 12px -4px #1a6ff038;
  transform: translateY(-0.5px);
}
.fq-stk-close {
  position: relative;
  z-index: 1;
  flex: none;
  width: 32px;
  height: 32px;
  border-radius: 10px;
  color: #4c6c91;
  background: rgba(255, 255, 255, 0.76);
  border: 1px solid #d5e5f8;
  transition:
    background-color 0.2s ease,
    color 0.2s ease,
    border-color 0.2s ease,
    box-shadow 0.25s var(--ease),
    scale 0.18s var(--ease);
}
.pf button.fq-stk-close svg {
  transition: transform 0.34s var(--spring);
}
.pf button.fq-stk-close:hover {
  color: #1359c9;
  background: white;
  border-color: #b5d4f7;
  box-shadow: 0 4px 12px -4px #1a6ff02e;
}
.pf button.fq-stk-close:hover svg {
  transform: rotate(90deg);
}
.pf .fq-stk-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;
  overscroll-behavior: contain;
  padding: 15px 18px 20px;
  display: flex;
  flex-direction: column;
  gap: 14px;
  scrollbar-width: thin;
  scrollbar-color: #c2daf6 transparent;
}
.pf .fq-stk-body::-webkit-scrollbar {
  width: 6px;
}
.pf .fq-stk-body::-webkit-scrollbar-track {
  background: transparent;
}
.pf .fq-stk-body::-webkit-scrollbar-thumb {
  background: #c2daf6;
  border-radius: 99px;
}
.pf .fq-stk-body::-webkit-scrollbar-thumb:hover {
  background: #97bfef;
}
.pf .fq-stk-body > * {
  flex-shrink: 0;
}
.pf .fq-stk-body .pf-artNav {
  background: #e9f3ff;
  border: 1px solid #d7e7fb;
  border-radius: 13px;
  padding: 4px;
  box-shadow: inset 0 1px 2px #10427f0a;
}
.pf .fq-stk-body .pf-artNav button {
  min-height: 34px;
  border-radius: 9.5px;
  font-weight: 550;
}
.pf .fq-stk-body .pf-card {
  border-radius: 16px;
  border-color: #e0ecf9;
  box-shadow: 0 2px 12px -6px #144d9618;
}
.pf .fq-stk-stage {
  display: flex;
  flex-direction: column;
  gap: 14px;
  animation: fq-stk-tab 0.25s var(--ease) both;
}
.pf .fq-popup.fq-stickers > footer.fq-stk-foot {
  position: static;
  margin: 0;
  padding: 11px 18px;
  flex: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  background: rgba(255, 255, 255, 0.94);
  backdrop-filter: blur(12px);
  border-top: 1px solid #dbe9fa;
  box-shadow: 0 -8px 20px -12px #12488c1a;
  animation: fq-rise 0.22s var(--ease) both;
}
.pf .fq-stk-foot-note {
  display: flex;
  align-items: center;
  gap: 7px;
  font-size: 12.5px;
  color: #46658a;
}
.pf .fq-stk-foot-note i {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #f0a136;
  box-shadow: 0 0 0 3px #f0a13626;
}
@keyframes fq-wink {
  0% {
    transform: rotate(0) scale(1);
  }
  30% {
    transform: rotate(-12deg) scale(1.12);
  }
  65% {
    transform: rotate(8deg) scale(1.06);
  }
  100% {
    transform: rotate(0) scale(1);
  }
}
@keyframes fq-stickers-in {
  from {
    opacity: 0;
    transform: translateX(-26px) translateY(10px) scale(0.955);
    filter: blur(2.5px);
  }
  to {
    opacity: 1;
    transform: none;
    filter: none;
  }
}
@keyframes fq-stickers-out {
  from {
    opacity: 1;
    transform: none;
  }
  to {
    opacity: 0;
    transform: translateX(-22px) translateY(8px) scale(0.965);
  }
}
@keyframes fq-stk-tab {
  from {
    opacity: 0;
    translate: 0 8px;
  }
  to {
    opacity: 1;
    translate: 0 0;
  }
}
.pf .fq-shade.fq-closing > .fq-popup.fq-directory {
  animation-name: fq-drawer-out;
}
.pf .fq-shade.fq-closing > .fq-popup.fq-stickers {
  animation: fq-stickers-out 0.19s cubic-bezier(0.4, 0, 1, 1) forwards;
}
@container (max-width:760px) {
  .pf .fq {
    grid-template-columns: 40px 171px minmax(0, 1fr);
  }
  .pf .fq-shade.fq-from-left {
    padding: 8px 9px 8px 43px;
  }
  .pf .fq-shade.fq-center {
    padding: 8px;
  }
  .pf .fq-rail {
    padding: 13px 2px 7px;
  }
  .pf .fq-title {
    gap: 6px;
  }
  .pf .fq-title b {
    font-size: 15px;
  }
  .pf .fq-live span {
    display: none;
  }
  .pf .fq .fq-person,
  .pf .fq .fq-directory {
    gap: 7px;
    padding: 8px 12px 0;
  }
  .pf .fq-popup.fq-stickers {
    width: 100%;
    border-radius: 16px;
  }
  .pf .fq-stk-head {
    padding: 12px 14px;
  }
  .pf .fq-stk-body {
    padding: 12px 13px 16px;
  }
  .pf .fq-popup:is(.fq-person, .fq-directory) footer {
    padding: 8px 14px;
    margin: 0 -12px;
  }
  .pf .fq-summary,
  .pf .fq-person-head {
    padding: 7px 12px;
  }
  .pf .fq-directory .fq-face {
    width: 32px;
  }
  .pf .fq-options button[role='checkbox'] {
    padding: 8px 10px;
  }
  .pf .fq-person-head .fq-face {
    width: 38px;
  }
  .pf .fq-person-form {
    gap: 8px;
  }
  .pf .fq-person-form textarea {
    height: 79px;
  }
}
@container (max-width:548px) {
  .pf .fq {
    grid-template-columns: 40px minmax(0, 1fr);
  }
  .pf .fq.fq-open {
    grid-template-columns: minmax(0, 1fr);
  }
  .pf .fq-open .fq-rail,
  .pf .fq > .fq-welcome {
    display: none;
  }
  .pf .fq-shade.fq-from-left,
  .pf .fq-shade.fq-confirm {
    padding: 7px;
  }
  .pf .fq-confirm-options {
    gap: 10px;
    flex-wrap: wrap;
  }
  .pf .fq .fq-save {
    padding: 8px 11px;
  }
  .pf .fq-confirm-options .fq-link {
    font-size: 12px;
  }
  .pf .fq-title small {
    display: none;
  }
  .pf .fq-live span {
    display: inline;
  }
  .pf .fq .fq-popup {
    max-height: 100%;
    min-height: 0;
  }
}
@container (max-width:365px) {
  .pf .fq-live span {
    display: none;
  }
  .pf .fq-popup .fq-scopes button {
    font-size: 11px;
  }
  .pf .fq .fq-person-head {
    gap: 7px;
    padding: 9px;
  }
  .pf .fq .fq-affinity {
    display: none;
  }
}
`;var Go=`.pf .fm-top,
.pf .fm-switch,
.pf .fm-ehead,
.pf .fm-info,
.pf .fm-status,
.pf .fm-wmeta,
.pf .fm-wmeta small {
  display: flex;
  align-items: center;
  gap: 8px;
}
.pf .fm-top,
.pf .fm-ehead,
.pf .fm-wmeta {
  justify-content: space-between;
  flex-wrap: wrap;
}
.pf .fm-switch {
  flex-wrap:wrap;
  border: 1px solid #dbeaf9;
  border-radius: 14px;
  background: #edf5ff;
  padding: 4px;
  gap: 3px;
}
.pf .fm-switch button {
  font-size: 13px;
  font-weight: 550;
  padding: 8px 17px;
  gap: 7px;
  color: #486585;
  border-radius: 10px;
  white-space: nowrap;
  transition: background-color 0.18s ease;
}
.pf .fm-switch button:hover {
  background: #ffffff8c;
}
.pf .fm-switch button[aria-selected='true'] {
  background: white;
  color: #1369df;
  box-shadow: 0 2px 5px #22588816;
}


.pf [data-vector-hint]{position:relative}
.pf [data-vector-hint]::after{
 content:"";position:absolute;z-index:2;right:4px;top:4px;width:6px;height:6px;border-radius:50%;
 background:#287bff;box-shadow:0 0 0 1px #fff,0 0 0 3px #287bff20;pointer-events:none;
 animation:fish-guide-in .28s ease-out both
}
@keyframes fish-guide-in{from{opacity:0;transform:scale(.45)}70%{transform:scale(1.18)}to{opacity:1;transform:scale(1)}}
@media(prefers-reduced-motion:reduce){.pf [data-vector-hint]::after{animation:none}}

.pf .fm-missing[data-vector-hint]{padding-right:15px}
.pf .pf-catalogStatus button[data-vector-hint]::after{right:7px}

.pf .fm-vector{display:grid;justify-items:end;gap:2px}
.pf .fm-missing{display:flex;align-items:center;gap:5px;border:0;border-radius:12px;color:#1766d5;background:#e1eeff;font:inherit;font-size:12px;font-weight:600;line-height:20px;padding:0 8px;cursor:pointer;transition:background .18s,transform .18s}
.pf .fm-missing.complete{color:#167970;background:#def6f2}
.pf .fm-missing:hover{background:#cfe4ff;transform:translateY(-1px)}
.pf .fm-missing span{font-size:16px;transition:transform .18s}
.pf .fm-missing:hover span{transform:translateX(2px)}
.pf .fm-spin{animation:pf-spin 1s linear infinite}
.pf dialog.fm-fill{margin:auto;padding:0;width:min(390px,90vw);max-height:90vh;overflow:auto}
.pf dialog.fm-fill::backdrop{background:#0e305735;animation:pf-act-fade-in .2s ease both}
.pf dialog.fm-fill.closing{animation:pf-act-pop-out .17s ease forwards;pointer-events:none}
.pf dialog.fm-fill.closing::backdrop{animation:pf-act-fade-out .17s ease forwards}
@media(prefers-reduced-motion:reduce){.pf .fm-missing,.pf .fm-missing span{transition:none}.pf dialog.fm-fill,.pf dialog.fm-fill::backdrop,.pf .fm-spin{animation:none!important}}
.pf .fm-status {
  color: #517191;
  font-size: 12px;
  padding: 0 7px;
}
.pf .fm-status svg {
  color: #3985e0;
}
.pf .fm-info {
  flex-wrap: wrap;
  gap: 6px;
}
.pf .fm-badge {
  font-style: normal;
  display: inline-block;
  padding: 2px 9px;
  font-weight: 550;
  font-size: 11.5px;
  color: #1265ce;
  background: #eaf4ff;
  border-radius: 7px;
}
.pf .fm-badge.confirmed {
  color: #087466;
  background: #e2f8f2;
}
.pf .fm-badge:is(.review, .pending) {
  background: #fff4e3;
  color: #955717;
}
.pf .fm-badge:is(.past, .hidden, .ignored) {
  color: #687995;
  background: #ecf0f6;
}
.pf .fm-status,
.pf .fm-info small,
.pf .fm-ehead small,
.pf .fm-hit small,
.pf .fm-proof small {
  line-height: 1.65;
}
.pf:not(.pf-still) .fm-note {
  animation: pf-rb-row-in .25s var(--ease) backwards;
}
.pf .fm-note > .pf-note { animation: none; }
.pf:not(.pf-still) .fm-note.fm-leaving {
  animation: pf-rb-row-out .21s ease forwards;
  pointer-events: none;
}
@media (prefers-reduced-motion: reduce) {
  .pf .fm-note { animation: none !important; }
}
.pf .fm-note {
  border-top: 1px solid var(--rule);
}
.pf .fm-note .pf-note {
  border: 0;
  margin: 0;
  padding: 13px 1px;
}
.pf .fm-note .pf-note p,
.pf .fm-hit p {
  margin: 6px 0 0;
  font-size: 14px;
  color: var(--ink);
}
.pf .fm-note .pf-btn {
  padding: 6px 8px;
}
.pf .fm-note .pf-row {
  gap: 2px;
  flex-shrink: 0;
}
.pf .fm-evidence,
.pf .fm-results {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 14px 17px;
  border-radius: 14px;
  background: #f2f8ff;
  border: 1px solid #e3effe;
  margin-bottom: 10px;
}
.pf .fm-results > b,
.pf .fm-evidence b {
  font-size: 13px;
  color: #185dae;
}
.pf .fm-hit {
  background: white;
  border: 1px solid #e1edf9;
  border-radius: 12px;
  padding: 12px 14px;
}
.pf .fm-hit > small {
  display: block;
  margin-top: 6px;
  color: #477499;
}
.pf .fm-chain {
  display: grid;
  gap: 10px;
  margin: 4px 0 3px 5px;
  padding: 0 0 0 15px;
  border-left: 1px solid #c2dcfa;
}
.pf .fm-chain > div {
  position: relative;
  font-size: 13px;
}
.pf .fm-chain > div:before {
  position: absolute;
  left: -19.5px;
  top: 6px;
  content: '';
  width: 8px;
  height: 8px;
  background: #bdd2e5;
  border: 2px solid #f2f8ff;
  box-shadow: 0 0 0 1px #b1cee7;
  border-radius: 50%;
}
.pf .fm-chain > div.active:before {
  background: #176ded;
  box-shadow: 0 0 0 1px #3889f1;
}
.pf .fm-chain small {
  display: block;
}
.pf .fm-proof {
  padding: 6px 12px;
  border-left: 3px solid #8abaf7;
  border-radius: 0 6px 6px 0;
  background: #fff;
  display: flex;
  flex-wrap: wrap;
  gap: 7px 14px;
  align-items: baseline;
}
.pf .fm-proof span {
  flex: 1 1 240px;
  font-size: 13px;
}
.pf .fm-filters {
  display: grid;
  grid-template-columns: 1.1fr 0.65fr 1.25fr;
  gap: 12px;
}
.pf .fm-words {
  animation: pf-slide-in 0.4s var(--ease) backwards;
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(max(296px, 45%), 100%), 1fr));
  gap: 12px;
}
.pf button.fm-word {
  background: white;
  border: 1px solid #dce9f8;
  padding: 16px 18px;
  border-radius: 14px;
  display: flex;
  align-items: stretch;
  flex-direction: column;
  gap: 9px;
  text-align: left;
  white-space: normal;
  box-shadow: 0 3px 9px #30557a06;
  transition:
    background-color 0.18s ease,
    border-color 0.18s ease;
}
.pf button.fm-word:hover {
  background: #f7fbff;
  border-color: #83b9ff;
}
.pf .fm-word b {
  font-size: 16px;
}
.pf .fm-word > span {
  font-size: 14px;
}
.pf .fm-wmeta {
  margin-top: auto;
  border-top: 1px solid #e7eef7;
  padding-top: 11px;
}
.pf .fm-wmeta small {
  gap: 5px;
  font-size: 11.5px;
}
.pf .fm-legend {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
}
.pf .fm-legend div {
  padding: 16px 18px;
  background: #f2f8ff;
  border-radius: 15px;
  display: grid;
  gap: 8px;
  align-content: start;
}
.pf .fm-legend b {
  font-size: 14px;
  color: #155db7;
}
.pf .fq-trace {
  display: grid;
  gap: 5px;
  padding: 10px 12px;
  background: #f0f7ff;
  margin: 6px 0;
  border-radius: 10px;
  font-size: 13px;
}
.pf .fq-trace small {
  display: block;
  color: #507195;
}
@container (max-width:680px) {
  .pf .fm-legend {
    grid-template-columns: 1fr;
  }
  .pf .fm-switch button {
    padding: 7px 11px;
  }
  .pf .fm-filters {
    grid-template-columns: 1.5fr 1fr;
  }
  .pf .fm-filters input {
    grid-column: 1/-1;
  }
  .pf .fm-top {
    gap: 10px;
  }
  .pf .fm-note .pf-note {
    align-items: stretch;
    flex-direction: column;
  }
  .pf .fm-note .pf-row {
    justify-content: flex-end;
  }
}
@container (max-width:395px) {
  .pf .fm-switch button {
    padding: 7px 8px;
    font-size: 12px;
  }
  .pf .fm-switch button svg {
    display: none;
  }
  .pf .fm-filters {
    grid-template-columns: 1fr;
  }
}
`;var h=Oa(require("react"));var Vo={pending:"观察中",confirmed:"已学会",ignored:"已忽略",active:"使用中",hidden:"已归档",past:"旧说法",review:"待核对"};function FishMemoryFill({info}){
 const {refresh,toast}=ue(), el=h.default.createElement, [open,show]=h.useState(false), [busy,setBusy]=h.useState(false), ref=h.useRef(null), watching=h.useRef(false)
 const n=info.missing, running=info.running, prog=info.progress, ready=n>0&&!running
 h.useEffect(()=>{
   if(running) watching.current=true
   else if(watching.current){
     watching.current=false
     toast(n?'补建结束，仍缺失 '+n+' 条，请查看鱼塘日志':'记忆向量已补齐')
   }
 },[running,n])
 h.useEffect(()=>{if(open===true)ref.current.showModal()
   if(open==='closing'){const timer=setTimeout(()=>show(false),170);return ()=>clearTimeout(timer)}
 },[open])
 function close(){if(!busy)show('closing')}
 async function start(){
   if(busy||!ready)return
   setBusy(true)
   try{
     const result=await X('fillMemoryVectors')
     watching.current=result.running
     if(!result.running)toast(result.missing?'补建未启动，请检查向量设置':'记忆向量已补齐')
     show('closing')
     await refresh()
   }catch(err){toast(err.message);show('closing')}
   finally{setBusy(false)}
 }
 return el(h.default.Fragment,null,
   el('button',{type:'button','data-vector-hint':n>0?'':undefined,className:'fm-missing'+(!n?' complete':''),'aria-haspopup':'dialog',onClick:()=>show(true)},
     running?el(xe,{size:13,className:'fm-spin'}):null,'缺失 '+n+' 条',running?' · 补建中':'',el('span',{'aria-hidden':true},'›')),
   open&&el('dialog',{ref,role:'dialog','aria-label':'补建记忆向量',className:'pf-act-dialog fm-fill'+(open==='closing'?' closing':''),onKeyDown:event=>{if(event.key==='Escape'){event.preventDefault();event.stopPropagation();close()}},onCancel:event=>{event.preventDefault();close()},onClick:event=>{if(event.target===event.currentTarget)close()}},
    el('div',null,
     el('div',{className:'pf-act-head'},el('span',{className:'pf-act-icon'},el(Ce,{size:21})),el('strong',null,running?'正在补建记忆向量':ready?'补建记忆向量？':'记忆向量已齐全')),
     el('div',{className:'pf-act-body'},
      el('div',{className:'pf-act-row'},el('span',null,info.provider==='local'?'本地 BGE':'向量 API',' · 已索引 '+info.indexed+' 条'),el('span',{className:'pf-act-pill teal'},'缺失 '+n+' 条')),
      el('p',{className:'pf-act-note'},running?'本次已补建 '+(prog?.added||0)+' 条，关闭窗口后会继续处理。':ready?'将调用当前向量模型，每批 5 条，只补建缺失的向量。切换页面后会继续处理。':'当前没有需要补建的记忆。')),
     el('div',{className:'pf-act-foot'},el(A,{onClick:close,disabled:busy},ready?'取消':'关闭'),ready&&el(A,{kind:'primary',disabled:busy||open!==true,onClick:start},busy?'启动中…':'确认补建')))))
}
function DreamPage({kit}){
 const el=e.default.createElement,{c,api,toast,task,day,label}=kit
 const {s,refresh}=ue()
 const [kind,choose]=e.useState('night'),[state,filter]=e.useState('pending'),[page,go]=e.useState(0)
 const [data,set]=e.useState(null),[open,expand]=e.useState(0),[busy,lock]=e.useState(false)
 const epoch=e.useRef(0)
 const request=async()=>{
   const version=++epoch.current
   const value=await api('dreams',{kind,state,page})
   if(version===epoch.current){set(value);if(page!==value.page)go(value.page)}
 }
 e.useEffect(()=>{
   request().catch(err=>toast(err.message))
   return ()=>{epoch.current++}
 },[kind,state,page,kit.revision,s.dream?.running,s.dream?.last?.added])
 const change=(fn,k)=>{
   if(k===(fn===choose?kind:state))return
   fn(k);go(0);expand(0)
   // Status filters share counts and the nightly summary. Only the list needs reloading.
   set(prev=>fn===filter&&prev?{...prev,items:null,total:0}:null)
 }
 const update=async(action,d,row)=>{
   if(busy)return
   lock(true)
   try{
     if(d){
       await api('dreamAction',{id:d.id,action,changed:d.changed})
       if(row?.isConnected && rt(c.animation)){
         row.classList.add('fm-leaving')
         await Promise.allSettled(row.getAnimations().filter(a=>a.animationName==='pf-rb-row-out').map(a=>a.finished))
       }
       toast(action==='accept'?'已采纳，可在「已采纳」中撤销':action==='ignore'?'已忽略':'已退回待确认')
     }else{
       const result=await api('dreamHistory')
       toast(result.count?'整理了 '+result.count+' 条往事，共 '+result.parts+' 个片段':'没有更多可分段的往事')
       filter('pending');go(0)
     }
     expand(0)
     await request()
     await refresh()
   }catch(err){row?.classList.remove('fm-leaving');toast(err.message);request().catch(()=>{})}
   finally{lock(false)}
 }
 const tabs=(options,active,setter)=>el('div',{className:'fm-switch'},options.map(([k,title])=>el('button',{key:k,type:'button',disabled:busy,'aria-selected':active===k,onClick:()=>change(setter,k)},title)))
 const history=kind==='history',last=data?.last,stats=data?.stats||{},pages=Math.ceil((data?.total||0)/5)
 const item=d=>el('div',{className:'fm-note',key:d.id},
   el('div',{className:'pf-note'},
    el('div',null,el('span',{className:'fm-info'},el('i',{className:'fm-badge active'},({lesson:'内部经验',event:'共同经历',impression:'人物印象',history:'往事片段'})[d.kind]),
     el('small',null,label(d.room),d.uid?' · '+d.uid:'',' · ',day(d.ts),' · ',d.notes.length+' 条来源')),
     d.parts.map((text,i)=>el('p',{key:i},d.parts.length>1?(i+1)+' · ':'',text)),
     d.outdated&&el('small',null,'后来有了新变化。这条仅供回看，暂不用于聊天。'),
     d.kind==='lesson'&&el('small',null,'仅用于内部复查，不送入对外聊天。'),!d.outdated&&d.kind==='impression'&&el('small',null,'采纳后显示在本会话的画像建议中，手填印象优先。')),
    el(te,null,el(A,{kind:'clear',icon:be,'aria-expanded':open===d.id,onClick:()=>expand(open===d.id?0:d.id)},'来历'),
      ...(d.state==='pending'?[['ignore','忽略'],['accept','采纳']]:[['undo','撤销']]).map(([op,title])=>
       el(A,{key:op,disabled:busy||!d.editable||(d.outdated&&op==='accept'),kind:op==='accept'?'primary':'clear',onClick:ev=>update(op,d,ev.currentTarget.closest('.fm-note'))},title)))),
   open===d.id&&el('div',{className:'fm-evidence'},
    el('div',{className:'fm-ehead'},el('b',null,'原记忆'),el('small',null,'原文和来历均保留')),
    d.notes.map(n=>el('div',{key:n.id,className:'fm-proof'},el('small',null,'#'+n.id+' · '+day(n.ts)),el('span',null,n.text))),
    d.evidence.length>0&&el('b',null,'当时的聊天'),
    d.evidence.map((m,i)=>el('div',{key:i,className:'fm-proof'},el('small',null,m.who+' · '+day(m.ts)),el('span',null,m.text)))))
 return el(e.default.Fragment,null,
  el(R,{icon:xa,title:data?.running?'大肥鱼正在做梦':'梦境整理',extra:tabs([['night','夜间回顾'],['history','往事整理']],kind,choose)},
   history?el('div',{className:'fm-ehead'},el('small',null,'在本机整理导入的记忆，隐藏长号码和链接，跳过敏感句。采纳后建立片段索引。'),
    el(A,{disabled:busy||!c.memory,onClick:()=>update()},'预览下一批 · 最多 10 条')):
   el(e.default.Fragment,null,el(ee,{k:'dream',title:'夜间整理',disabled:!c.memory||!c.learn,tip:'入睡 10 分钟后回顾白天的经历，每晚最多 3 组。采纳后才用于回忆。'}),
    el('small',null,!c.learn||!c.memory?'记忆或自动学习已关闭':c.quietStart===c.quietEnd?'尚未设置夜间睡眠':last?day(last.start)+' · 已尝试 '+last.attempted+' 组 · 新增 '+last.added+' 条预览':'还没有夜间回顾，午睡期间不整理'))),
  el(R,{icon:ve,title:history?'往事':'梦境记录',extra:pages>1&&el(te,null,
    el(A,{icon:ie,title:'上一页',disabled:busy||!page,onClick:()=>go(page-1)}),el('small',null,page+1+' / '+pages),
    el(A,{icon:re,title:'下一页',disabled:busy||page+1>=pages,onClick:()=>go(page+1)}))},
   el('div',{className:'fm-ehead'},tabs([['pending','待确认'],['accepted','已采纳'],['ignored','已忽略']].map(([k,t])=>[k,t+' '+(stats[k]??'')]),state,filter),
    el(A,{kind:'clear',disabled:busy,onClick:()=>request().catch(err=>toast(err.message))},'刷新')),
   !data?.items?el(Fe,null,'读取中…'):data.items.length?data.items.map(item):el(Fe,null,history&&state==='pending'?'点击「预览下一批」整理导入的记忆':'这里暂时没有记录')))
}

function Wo({section:a,select:t,info:r,enabled:l}){return h.default.createElement("div",{className:"fm-top"},h.default.createElement("div",{className:"fm-switch",role:"tablist","aria-label":"记忆工具"},[[ve,"记忆簿"],[Ke,"黑话"],[xa,"梦境"],[Ve,"记忆规则"]].map(([u,c])=>h.default.createElement("button",{key:c,type:"button",role:"tab","data-vector-hint":c==="记忆规则"&&r?.missing>0&&r.provider==="off"?"":undefined,"aria-selected":a===c,onClick:()=>t(c)},h.default.createElement(u,{size:16}),c))),h.default.createElement("div",{className:"fm-vector"},h.default.createElement(l&&r?.bySource&&r.provider!=="off"?FishVectorStatus:"span",{className:"fm-status",...(l&&r?.bySource&&r.provider!=="off"?{info:r}:{})},h.default.createElement(Ce,{size:16}),l?r?.provider==="off"?"文字与时间线索":(r?.provider==="local"?"本地 BGE":"向量 API")+" · 已索引 "+r?.indexed+" 条":"召回已关闭"),l&&r&&r.provider!=="off"&&h.default.createElement(FishMemoryFill,{info:r})))}function FishMemoryDetail({kit,n,data,refresh}){
 const el=h.default.createElement,{Btn,Row,day,api,task,label}=kit
 const {info,roles=[],times=[],facts,timeline=[],links=[],versions=[],groups=[],relations=[]}=data
 if(!info)return null
 const shared=info.audience==='shared', room=n.room.split(':'), scoped=room.length===3
 const run=(op,params)=>task(async()=>{await api(op,params);await refresh()})
 const line=(tag,s,key=tag)=>el('div',{className:'fm-proof',key},el('small',null,tag),el('span',null,s))
 const area=({room:'仅本会话',group:'本群背景 · 遵循共享群设置',public:'全部会话',shared:'同一 QQ · 已接入的群聊',archive:'独立留档 · 仅采纳的片段可回忆',internal:'仅内部整理'})[info.audience]
 return el(h.default.Fragment,null,
  el('div',{className:'fm-ehead'},el('b',null,info.category+' · '+info.nature),el('small',null,area)),
  roles.length>0&&line('相关人物',roles.map(p=>p.role+' '+p.uid).join(' · ')),
  relations.map(x=>line('人物关系',x.actor+' → '+x.target+' · '+x.relation,x.target)),
  facts&&line(facts.attribute,[facts.negative?'否定':'',facts.value,facts.condition,facts.confidence].filter(Boolean).join(' · ')),
  facts&&line('有效时间',day(facts.validFrom)+' 至 '+(facts.validUntil?day(facts.validUntil):'现在')),
  times.map(d=>line(day(d.starts),d.clause,'t'+d.position)),
  timeline.length>1&&el('b',null,'事件进展 · '+timeline[0].topic),
  timeline.length>1&&timeline.map(d=>line(day(d.ts)+' · '+d.status,d.text,'s'+d.item)),
  links.map(d=>line((d.src===n.id?'向前追溯':'后续记录')+' · '+d.relation+' #'+d.id,d.text,'l'+d.src+'-'+d.dst+d.relation)),
  versions.length>1&&el('b',null,'编辑历史'),
  versions.length>1&&versions.map(d=>line(day(d.changed)+' · 第 '+(d.revision+1)+' 版',d.body,'v'+d.revision)),
  data.shareable&&el('small',null,'公开后同一 QQ 在其他已接入群聊可用，包含以后新接入的群。当前其他群 · '+(groups.map(g=>label(room[0]+':g:'+g)).join('、')||'暂无')),
  scoped&&el(Row,null,
    data.shareable&&el(Btn,{kind:'clear',onClick:()=>run('shareFact',{id:n.id,revision:n.revision,share:!shared})},shared?'改为本群可见':'跨群公开这条事实'),
    el(Btn,{kind:'clear',onClick:()=>run('memoryOrganize',{bot:room[0],target:room.slice(1).join(':'),enabled:!data.organize})},data.organize?'暂停本会话整理':'允许本会话整理')),
  null)
}


function Xo({kit:a,n:t,edit:r,onChange:l}){const row=h.useRef(null);let{Row:u,Btn:c,Confirm:w,task:s,api:I,label:g,day:p}=a,[m,f]=(0,h.useState)(null);(0,h.useEffect)(()=>f(null),[t.revision,t.state,t.pin,t.confirmations]);let k=t.state==="active",S=()=>s(async()=>{await I("noteStatus",{id:t.id,action:k?"archive":"restore"}),f(null),l()});return h.default.createElement("div",{className:"fm-note",ref:row},h.default.createElement("div",{className:"pf-note"},h.default.createElement("div",null,h.default.createElement("span",{className:"fm-info"},h.default.createElement("i",{className:"fm-badge "+t.state},t.pin?"★ ":"",t.category||t.kind),!k&&h.default.createElement("i",{className:"fm-badge "+t.state},Vo[t.state]),h.default.createElement("small",null,g(t.room),t.nature?" · "+t.nature:" ",t.uid?" · "+t.uid:""," · ",p(t.ts))),h.default.createElement("p",null,t.displayText || t.text)),h.default.createElement(u,null,h.default.createElement(c,{kind:"clear",icon:be,title:"原话与变更","aria-expanded":!!m,onClick:()=>m?f(null):s(async()=>f(await I("noteEvidence",{id:t.id})))},"来历"),h.default.createElement(c,{kind:"clear",icon:Ma,title:"编辑记忆",onClick:()=>r(t)}),k?h.default.createElement(c,{kind:"clear",icon:ua,title:"归档记忆",onClick:S}):h.default.createElement(w,{text:t.state==="past"?"用这条替换现有说法":"恢复",icon:we,doIt:S}),h.default.createElement(w,{doIt:()=>a.remove(t.id,row.current,()=>l(t.id))}))),m&&h.default.createElement("div",{className:"fm-evidence"},h.default.createElement(FishMemoryDetail,{kit:a,n:t,data:m,refresh:async()=>{f(await I("noteEvidence",{id:t.id}));l()}}),h.default.createElement("div",{className:"fm-ehead"},h.default.createElement("b",null,t.origin==="手记"?"手动记录":t.actor==="fish"?"肥鱼实际发出的消息":"来源消息"),h.default.createElement("small",null,t.actor!=="fish"&&t.confirmations?"独立记录 "+t.confirmations+" 次 · ":"","随回复使用 ",t.exposures||0," 次",t.eventAt?" · 发生于 "+new Date(t.eventAt).toLocaleDateString("zh-CN"):"")),m.sources.map(x=>h.default.createElement("div",{className:"fm-proof",key:x.seq},h.default.createElement("small",null,p(x.ts)),h.default.createElement("span",null,x.quote))),!m.sources.length&&h.default.createElement("small",null,t.origin==="手记"?"由你亲自写下。":"这条旧记忆没有可用原话。"),m.chain.length>1&&h.default.createElement(h.default.Fragment,null,h.default.createElement("b",null,"同一件事的不同说法"),h.default.createElement("div",{className:"fm-chain"},m.chain.map(x=>h.default.createElement("div",{key:x.id+"-"+x.confirmedAt,className:x.state},h.default.createElement("small",null,p(x.confirmedAt)," · ",x.state==="active"?"当前":"过去"),x.text)))),t.keywords&&h.default.createElement("small",null,"记忆线索 · ",t.keywords)))}function _o({hits:a,day:t}){return h.default.createElement("div",{className:"fm-results"},h.default.createElement("b",null,"召回候选 · ",a.filter(r=>r.state!=="excluded").length),a.map((r,l)=>h.default.createElement("div",{className:"fm-hit",key:l},h.default.createElement("span",{className:"fm-info"},h.default.createElement("i",{className:"fm-badge "+r.state},r.kind),h.default.createElement("small",null,r.state==="past"?"旧说法 · ":"",r.ts?t(r.ts):"",r.strength!=null?" · 记忆强度 "+r.strength+"%":"")),h.default.createElement("p",null,r.text),h.default.createElement("small",null,(r.basis||[]).join(" · ")))),!a.length&&h.default.createElement("small",null,"没有足够相关的线索。可以补充当时的日期、地点或用词。"))}function Qo({kit:a,rooms:t,initial:r}){let{api:l,task:u,revision:c,toast:w,day:s,label:I,Row:g,Btn:p,Confirm:m,Grid:f,Card:k,Empty:S,Field:x,Toggle:F,c:z}=a,[C,T]=(0,h.useState)(a.cache.terms.room??r),[q,H]=(0,h.useState)(a.cache.terms.q??""),[O,V]=(0,h.useState)(a.cache.terms.state??""),[W,Q]=(0,h.useState)(a.cache.terms.page??0),terms=useFishList(a.cache,"terms",{q,room:C,state:O,page:W},true,l,w,c),[E,J]=(0,h.useState)(null),[n,v]=(0,h.useState)([]),[D,y]=(0,h.useState)(!1),[P,U]=(0,h.useState)(!1);
const previousTerms=h.useRef(null)
const scope=JSON.stringify([C,q,O])
const loading=!terms.pageSize
const j=loading && previousTerms.current?.scope===scope ? previousTerms.current.data : terms
const pages=Math.ceil(j.total/j.pageSize)||1
h.useLayoutEffect(()=>{
  if(loading)return
  if(W>=pages){Q(pages-1);return}
  previousTerms.current={scope,data:terms,page:W}
},[terms,loading,scope,W,pages])
const shownPage=loading ? previousTerms.current?.page??W : W
const pager=pages>1&&h.default.createElement(g,null,
  h.default.createElement(p,{icon:ie,title:"上一页",disabled:loading||!W,onClick:()=>Q(W-1)}),
  h.default.createElement("small",{"aria-live":"polite"},shownPage+1," / ",pages),
  h.default.createElement(p,{icon:re,title:"下一页",disabled:loading||W+1>=pages,onClick:()=>Q(W+1)}))
h.useLayoutEffect(()=>{a.cache.terms={room:C,q,state:O,page:W}},[a.cache,C,q,O,W]);let N=()=>{J(null),v([]),U(!1)},$=(M,_)=>J(b=>({...b,[M]:_})),Y=M=>u(async()=>{let _=await l("termEvidence",{id:M});v(_.sources),J(_.term),U(!1)}),B=(M,_="save")=>u(async()=>{await l("term",{...M,action:_}),_==="save"&&(T(M.room),V(""),Q(0),H("")),N(),w({save:"词条已保存",ignore:"已忽略这个词",pending:"已放回候选",confirm:"肥鱼学会啦",delete:"词条已删除"}[_])}),L=()=>u(async()=>{y(!0);try{let M=await l("termDraft",{id:E.id});J(_=>_?.id===E.id?{..._,...M}:_),U(!0)}finally{y(!1)}}),Z=[["term","词语","群里常说的词"],["meaning","词义","在这里是什么意思"],["usage","使用场合","什么时候自然"],["example","例句","一句自然的用法"],["caution","使用提醒","哪些时候容易用错"]];return h.default.createElement(k,{icon:Ke,title:"黑话词典 · "+j.total,extra:h.default.createElement(g,null,pager,h.default.createElement(p,{icon:he,disabled:D,onClick:()=>{N(),J({room:"public",term:"",meaning:"",usage:"",example:"",caution:""})}},"新增黑话"))},h.default.createElement(F,{k:"slangLearn",title:"黑话自主学习",disabled:!z.memory||!z.slang,tip:"从群友原话积累用例，证据足够时自动学会。关掉后仍可用已有的词，也能手动编辑。"}),h.default.createElement("div",{className:"fm-filters"},h.default.createElement(_Sel,{"aria-label":"黑话范围",value:C,onChange:M=>{Q(0),T(M.target.value)}},h.default.createElement("option",{value:""},"全部范围"),t),h.default.createElement(_Sel,{"aria-label":"词条状态",value:O,onChange:M=>{Q(0),V(M.target.value)}},h.default.createElement("option",{value:""},"全部状态"),h.default.createElement("option",{value:"pending"},"观察中"),h.default.createElement("option",{value:"confirmed"},"已学会"),h.default.createElement("option",{value:"ignored"},"已忽略")),h.default.createElement("input",{"aria-label":"搜索黑话",value:q,placeholder:"搜索词语或含义",onChange:M=>{Q(0),H(M.target.value)}})),E&&h.default.createElement("div",{className:"pf-edit fm-editor"},h.default.createElement("div",{className:"fm-ehead"},h.default.createElement("b",null,E.id?"编辑词条":"教肥鱼一个词"),h.default.createElement(p,{kind:"clear",icon:se,disabled:D,title:"关闭词条",onClick:N})),h.default.createElement(f,null,h.default.createElement(x,{label:"生效范围"},h.default.createElement(_Sel,{"aria-label":"词条生效范围",value:E.room,disabled:D,onChange:M=>$("room",M.target.value)},t)),Z.map(([M,_,b])=>h.default.createElement(x,{label:_,key:M},h.default.createElement("input",{"aria-label":_,maxLength:M==="term"?24:M==="meaning"?150:110,disabled:D,value:E[M],placeholder:b,onChange:G=>$(M,G.target.value)})))),E.room==="public"&&h.default.createElement("small",{className:"pf-warn"},"公共词条会给所有群聊和私聊使用。"),n.length>0&&h.default.createElement(h.default.Fragment,null,h.default.createElement("div",{className:"fm-ehead"},h.default.createElement("b",null,"群友原话"),h.default.createElement(p,{icon:pe,disabled:D,onClick:L},D?"正在整理":"用陪伴模型整理词义")),n.map((M,_)=>h.default.createElement("div",{className:"fm-proof",key:_},h.default.createElement("small",null,s(M.ts)," · ",M.uid),h.default.createElement("span",null,M.quote)))),P&&h.default.createElement("small",null,"已根据原话整理用法。"),h.default.createElement(g,null,h.default.createElement(p,{kind:"primary",icon:ye,disabled:D||!E.term.trim()||!E.meaning.trim(),onClick:()=>B(E)},"保存词条"),E.id&&E.state!=="ignored"&&h.default.createElement(p,{kind:"clear",icon:La,disabled:D,onClick:()=>B(E,"ignore")},"忽略"),E.id&&!D&&h.default.createElement(m,{doIt:()=>B(E,"delete")}))),h.default.createElement("div",{className:"fm-words",key:shownPage,"aria-busy":loading},j.items.map(M=>h.default.createElement("button",{type:"button",className:"fm-word",key:M.id,onClick:()=>Y(M.id),disabled:D},h.default.createElement("div",{className:"fm-ehead"},h.default.createElement("b",null,M.term),h.default.createElement("i",{className:"fm-badge "+M.state},Vo[M.state])),h.default.createElement("span",null,M.meaning||"正在积累用例"),M.usage&&h.default.createElement("small",null,M.usage),h.default.createElement("div",{className:"fm-wmeta"},h.default.createElement("small",null,I(M.room)),h.default.createElement("small",null,h.default.createElement(ya,{size:13}),M.observations," 条用例 · 用过 ",M.used," 次"))))),!E&&!loading&&!j.items.length&&h.default.createElement(S,null,"这里还没有词条，听到群里的特别用语会先记在候选里。"))}var ot="/plugins/dsh-feiyupara/assets/icon.webp",_icoNote=i({name:"book-open",size:24,node:[["path",{d:"M12 7v14",key:"1"}],["path",{d:"M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z",key:"2"}]]}),_icoClass=i({name:"graduation-cap",size:24,node:[["path",{d:"M21.42 10.922a1 1 0 0 0-.019-1.838L12.83 5.18a2 2 0 0 0-1.66 0L2.6 9.08a1 1 0 0 0 0 1.832l8.57 3.908a2 2 0 0 0 1.66 0z",key:"1"}],["path",{d:"M22 10v6",key:"2"}],["path",{d:"M6 12.5V16a6 3 0 0 0 12 0v-3.5",key:"3"}]]}),Lr=[["鱼塘",Ie],["接入",ea],["陪伴",$e],["记忆",Ca],["表情",me],["漫游",Ue],["",Ne],["主页",Re],["笔记",_icoNote],["课堂",_icoClass]],jo=(0,e.createContext)({}),ue=()=>(0,e.useContext)(jo),Va={bili:"哔哩哔哩",douyin:"抖音"},Ko=a=>new Date(a).toLocaleTimeString("zh-CN",{hour:"2-digit",minute:"2-digit",second:"2-digit"}),za=a=>new Date(a).toLocaleString("zh-CN",{month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit"}),Zo=a=>a==="public"?"全部会话":a==="desk"?"本地":a?.replace(/^\d+:/,"").replace("g:","群 ").replace("p:","私聊 "),la=a=>[...new Set(String(a||"").split(/[，,\s；;]+/).filter(Boolean))];let fishMemoryEpoch = 0
const fishMemoryWrites = new Set(['note','forget','noteStatus','forgetRoom','term','saveProfile','updatePortrait','profileNote'])
function useFishMemoryCache(status,config,root,tab) {
  const scope = JSON.stringify([status?.bridge?.self,config?.bot,config?.owner,config?.groups,config?.friends,config?.blocked])
  const cache = e.useMemo(()=>({pages:new Map(),pending:new Map(),view:{},terms:{},top:0}),[scope])
  e.useLayoutEffect(()=>{
    if(tab===3 && cache.top) root.current?.querySelector('.pf-main')?.scrollTo(0,cache.top)
  },[cache,tab,root])
  return cache
}
function useFishList(cache,op,params,active,api,toast,revision,count) {
  const [,refresh] = e.useReducer(n=>n+1,0)
  const key = JSON.stringify([op,params])
  const epoch = fishMemoryEpoch
  const entry = cache.pages.get(key)
  const latest = e.useRef(toast)
  latest.current=toast
  const previous = e.useRef(params.q)
  e.useEffect(()=>{
    if(!active) return
    let alive=true, timer
    const typing = previous.current !== params.q
    previous.current=params.q
    const ttl=60000
    function load(){
      if (!alive || fishMemoryEpoch!==epoch || cache.deleting===key) return
      const old=cache.pages.get(key)
      if(old && old.epoch===epoch && old.count===count && Date.now()-old.time<ttl){
        cache.pages.delete(key)
        cache.pages.set(key,old)
        timer=setTimeout(load, ttl-(Date.now()-old.time)+5)
        return
      }
      const id=JSON.stringify([key,epoch,count])
      let request=cache.pending.get(id)
      if(!request){
        request=api(op,params).then(value=>{
          if(fishMemoryEpoch!==epoch) return
          cache.pages.delete(key)
          cache.pages.set(key,{value,epoch,count,time:Date.now()})
          while(cache.pages.size>12) cache.pages.delete(cache.pages.keys().next().value)
        }).finally(()=>cache.pending.delete(id))
        cache.pending.set(id,request)
      }
      request.then(()=>{
        if(!alive) return
        refresh()
        timer=setTimeout(load,ttl)
      },err=>{
        if(!alive)return
        latest.current(err.message)
        timer=setTimeout(load,15000)
      })
    }
    if(typing && !entry)timer=setTimeout(load,op==='notes'?220:160)
    else load()
    return ()=>{alive=false;clearTimeout(timer)}
  },[cache,key,active,epoch,count,revision])
  return entry?.epoch===epoch ? entry.value : {items:[],total:0}
}

// Only cache the initial library view and idle local voice inventory.
// Explicit refreshes, edits and running tasks always bypass these entries.
const fishToolReads = new Map()
function fishReadTool(key, load, valid) {
  const old = fishToolReads.get(key)
  if (old && old.until > Date.now()) return old.promise
  const entry = {until:Date.now()+12000}
  const drop = () => { if (fishToolReads.get(key)===entry) fishToolReads.delete(key) }
  entry.promise = load().then(value=>{
    if (!valid(value)) drop()
    return value
  },error=>{drop();throw error})
  fishToolReads.set(key,entry)
  return entry.promise
}
function fishLibrary() {
  return fishReadTool('library', async()=>{
    const [sem,art] = await Promise.all([X('semantic'),X('art')])
    return {sem,art}
  },({sem})=>!sem.job.active && !sem.queued)
}
function fishInvalidateTool(op,args) {
  if (/art|semantic|pack|sticker|vector|import|category|favorites/i.test(op) && !['art','semantic','artThumbs'].includes(op))
    fishToolReads.delete('library')
  if (op==='voiceTools' && args.action!=='status' || /^voice(Preview|Compare|Save|Tune|Send)$/.test(op))
    fishToolReads.delete('voice')
}
const fishImageQueue = new Map(), fishImagesPending = new Map()
function fishThumb(id) {
  if (fishImagesPending.has(id)) return fishImagesPending.get(id)
  const pending = new Promise((resolve,reject)=>{
    if (!fishImageQueue.size) queueMicrotask(flushFishThumbs)
    fishImageQueue.set(id,{resolve,reject})
  }).finally(()=>fishImagesPending.delete(id))
  fishImagesPending.set(id,pending)
  return pending
}
async function flushFishThumbs() {
  const batch = Array.from(fishImageQueue)
  fishImageQueue.clear()
  for (let i=0;i<batch.length;i+=24) {
    const part=batch.slice(i,i+24)
    let rows
    try { rows=await X('artThumbs',{ids:part.map(([id])=>id)}) } catch {}
    for (const [id,request] of part) {
      if (rows?.[id]) request.resolve(rows[id])
      else X('image',{id,thumb:true}).then(request.resolve,request.reject)
    }
  }
}

async function X(a,t={}){
  if (a==='voiceTools' && t.action==='status')
    return fishReadTool('voice',()=>fishRequest(a,t),v=>!v.task&&!v.using&&!v.comparing)
  fishInvalidateTool(a,t)
  const value=await fishRequest(a,t)
  fishInvalidateTool(a,t)
  return value
}
async function fishRequest(a,t){let r=await fetch("/qq-fish/api",{signal:a==="panelSync"?AbortSignal.timeout(10000):undefined,method:"POST",headers:{"content-type":"application/json","x-qq-fish":"1"},body:JSON.stringify({op:a,...t})});if([401,403].includes(r.status))throw Error("请在本机 DSH 设置中打开");let l=await r.json();if(!l.ok)throw Error(l.error||"请求未完成");if(fishMemoryWrites.has(a))fishMemoryEpoch++;return l.value}function Jo(a,t=4){if(a.size>t*1024*1024)throw Error("文件超过 "+t+" MB");return new Promise((r,l)=>{let u=new FileReader;u.onload=()=>r(u.result.split(",")[1]),u.onerror=l,u.readAsDataURL(a)})}function A({icon:a,children:t,kind:r="",...l}){return e.default.createElement("button",{type:"button",className:"pf-btn "+r,...l},a&&e.default.createElement(a,{size:16}),t)}function FishUsage({ value, errors = false }) {
  const title = errors ? "错误日志" : "今日用量";
  const Chevron = re;
  const [open, show] = e.useState(false);
  const [data, setData] = e.useState(null);
  const [busy, setBusy] = e.useState(false);
  const [err, setErr] = e.useState("");
  const [turn, setTurn] = e.useState({ dir: "fade", seq: 0 });
  const body = e.useRef(null);
  const retry = e.useRef(null);
  const prevPage = e.useRef(null);
  const ref = e.useRef(null), seq = e.useRef(0);
  const n = (v) => v == null ? "—" : Number(v).toLocaleString("zh-CN");
  const pct = (v, base) => base ? (100 * v / base).toFixed(1) + "%" : "—";
  const clock = (ts) => new Date(ts).toTimeString().slice(0, 8);
  function close() {
    seq.current++;
    show("closing");
  }
  async function load(target, source = data?.source) {
    retry.current = [target, source];
    const id = ++seq.current;
    const fromPage = prevPage.current;
    setBusy(true);
    setErr("");
    try {
      const result = await X(
        errors ? "errors" : "usage",
        target ? { page: target, day: data.day, anchor: data.anchor, source } : { page: 1, source }
      );
      if (id === seq.current) {
        const nextPage = result?.page || 1;
        const dir = target && fromPage != null && nextPage !== fromPage
          ? nextPage > fromPage ? "next" : "prev"
          : "fade";
        prevPage.current = nextPage;
        setTurn((t) => ({ dir, seq: t.seq + 1 }));
        setData(result);
      }
    } catch (error) {
      if (id === seq.current) setErr(error.message);
    } finally {
      if (id === seq.current) setBusy(false);
    }
  }
  e.useEffect(() => {
    if (!open) return;
    function onEscape(ev) {
      if (ev.key !== "Escape" || ev.isComposing || !ref.current?.open) return;
      ev.preventDefault();
      ev.stopImmediatePropagation();
      if (ev.type === "keydown") close();
    }
    window.addEventListener("keydown", onEscape, true);
    window.addEventListener("keyup", onEscape, true);
    return () => {
      window.removeEventListener("keydown", onEscape, true);
      window.removeEventListener("keyup", onEscape, true);
    };
  }, [open]);
  e.useEffect(() => {
    if (open === true) {
      if (!ref.current.open) ref.current.showModal();
      load();
    } else if (open === "closing") {
      const id = setTimeout(() => {
        show(false);
        setData(null);
        prevPage.current = null;
      }, 170);
      return () => clearTimeout(id);
    }
  }, [open]);
  e.useLayoutEffect(() => {
    if (data && body.current) body.current.scrollTop = 0;
  }, [data]);
  const kinds = data?.kinds || [];
  const vectors = data?.vectors || [];
  const vc = (k) => vectors.reduce((n2, r) => n2 + (r[k] || 0), 0);
  const sum = (k) => kinds.reduce((n2, r) => n2 + (r[k] || 0), 0);
  const total = sum("tokens"), calls = errors ? data?.total || 0 : sum("calls"), known = (k) => kinds.some((r) => r[k] != null) ? n(sum(k)) : "—";
  const { page = 1, pages = 1, size = 10 } = data || {};
  const first = (page - 1) * size + 1;
  const start = Math.min(Math.max(2, page - 1), pages - 3);
  const pageLinks = pages <= 7 ? Array.from({ length: pages }, (_, i) => i + 1) : [
    1,
    start > 2 ? "prev" : null,
    start,
    start + 1,
    start + 2,
    start + 3 < pages ? "next" : null,
    pages
  ].filter(Boolean);
  const cacheBase = sum("cacheBase");
  const partial = ["inputCalls", "outputCalls", "readCalls", "reasoningCalls"].some((k) => sum(k) < calls);
  const hasCache = cacheBase > 0;
  const bar = (r, i) => ({
    width: (total ? 100 * r.tokens / total : 0) + "%",
    background: ["#237df1", "#0db7a2", "#6a89ee", "#3bb2dc"][i % 4]
  });
  const metrics = [
    ["输入", known("input")],
    ["输出", known("output")],
    ["缓存命中", hasCache ? pct(sum("cacheHits"), cacheBase) : "—"],
    ["其中推理", known("reasoning")]
  ];
  return e.default.createElement(e.Fragment, null, errors ?
    e.default.createElement("button", {type:"button","aria-haspopup":"dialog",onClick:()=>show(true)},
      e.default.createElement("span",null,e.default.createElement(Pond.Warning),title),
      e.default.createElement(Yo,{value})) : e.default.createElement(
    "button",
    {
      type: "button",
      className: "fu-open",
      "aria-haspopup": "dialog",
      title: "查看今日用量明细",
      onClick: () => show(true)
    },
    "消耗",
    /* @__PURE__ */ e.default.createElement("b", null, value, /* @__PURE__ */ e.default.createElement(Chevron, { size: 13 }))
  ), open && /* @__PURE__ */ e.default.createElement(
    "dialog",
    {
      role: "dialog",
      ref,
      className: "pf-act-dialog fu-dialog" + (open === "closing" ? " closing" : ""),
      "aria-label": title,
      onClick: (ev) => {
        if (ev.target === ev.currentTarget) close();
      },
      onCancel: (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        close();
      },
      onKeyDown: (ev) => {
        if (ev.key === "Escape") {
          ev.preventDefault();
          ev.stopPropagation();
          close();
        }
      }
    },
    /* @__PURE__ */ e.default.createElement("div", null, /* @__PURE__ */ e.default.createElement("div", { className: "pf-act-head" }, /* @__PURE__ */ e.default.createElement("span", { className: "pf-act-icon" }, /* @__PURE__ */ e.default.createElement(errors ? Pond.Warning : Ia, { size: 21 })), e.default.createElement("strong", null, title), /* @__PURE__ */ e.default.createElement("span", { className: "fu-total" }, errors ? (data ? "共 " + n(calls) + " 条（仅当日）" : "") : data ? (calls && calls === sum("unknown") ? "—" : n(total)) + " tokens · " + n(calls) + " 次" : ""), /* @__PURE__ */ e.default.createElement(A, { kind: "clear", icon: Le, title: errors ? "刷新日志" : "刷新用量", disabled: busy, onClick: () => load() }), /* @__PURE__ */ e.default.createElement(A, { kind: "link", onClick: close }, "关闭")), err && /* @__PURE__ */ e.default.createElement("div", { className: "fu-error", role: "alert" }, err, /* @__PURE__ */ e.default.createElement(A, { kind: "link", disabled: busy, onClick: () => load(...retry.current) }, "重试")), /* @__PURE__ */ e.default.createElement("div", { className: "pf-act-body fu-body", ref: body, "aria-busy": busy }, !data && busy && /* @__PURE__ */ e.default.createElement("div", { className: "pf-empty" }, "正在读取" + title + "…"), data && (errors ? e.default.createElement(Pond.ErrorCards,{data,turn,busy,load}) : !calls ? /* @__PURE__ */ e.default.createElement("div", { className: "pf-empty" }, "今天还没有生成请求") : /* @__PURE__ */ e.default.createElement(e.Fragment, null, /* @__PURE__ */ e.default.createElement("div", { className: "fu-figs" }, metrics.map(([k, v]) => /* @__PURE__ */ e.default.createElement("div", { key: k }, /* @__PURE__ */ e.default.createElement("span", null, k), /* @__PURE__ */ e.default.createElement("b", null, v)))), /* @__PURE__ */ e.default.createElement("details", { className: "fu-breakdown" }, /* @__PURE__ */ e.default.createElement("summary", null, /* @__PURE__ */ e.default.createElement(Chevron, { size: 14 }), /* @__PURE__ */ e.default.createElement("b", null, "用量分布"), /* @__PURE__ */ e.default.createElement("span", { className: "fu-strip", "aria-hidden": "true" }, kinds.map((r, i) => /* @__PURE__ */ e.default.createElement("i", { key: r.kind, style: bar(r, i) }))), /* @__PURE__ */ e.default.createElement("span", null, kinds.length, " 类调用")), /* @__PURE__ */ e.default.createElement("div", { className: "fu-sections" }, kinds.map((r, i) => /* @__PURE__ */ e.default.createElement("div", { className: "fu-kind", key: r.kind }, /* @__PURE__ */ e.default.createElement("b", null, r.kind), /* @__PURE__ */ e.default.createElement("span", null, r.calls, " 次"), /* @__PURE__ */ e.default.createElement("span", { className: "fu-track" }, /* @__PURE__ */ e.default.createElement("i", { style: bar(r, i) })), /* @__PURE__ */ e.default.createElement("b", null, r.unknown === r.calls ? "—" : n(r.tokens)), /* @__PURE__ */ e.default.createElement("span", null, r.unknown === r.calls ? "—" : pct(r.tokens, total))))), /* @__PURE__ */ e.default.createElement("div", { className: "pf-act-note" }, "按本机当天统计生成请求，含重试。缓存已计入输入，推理已计入输出。", sum("legacy") > 0 ? "其中 " + sum("legacy") + " 次为旧记录，只有总量。" : "", sum("unknown") > 0 ? "有 " + sum("unknown") + " 次未返回总量，未计入总和。" : "", partial ? "分项仅统计已返回的数据，缺失显示为「—」。" : "", hasCache && sum("cacheCalls") < calls ? "缓存命中率按其中 " + sum("cacheCalls") + " 次返回缓存数据的请求计算。" : "")))), vectors.length > 0 && /* @__PURE__ */ e.default.createElement("details", { className: "fu-vec" }, /* @__PURE__ */ e.default.createElement("summary", null, "向量 API 另计　", vc("calls"), " 次 · ", vc("calls") === vc("unknown") ? "—" : n(vc("tokens")), " ", "tokens", vc("unknown") > 0 ? " · " + vc("unknown") + " 次用量未知" : ""), vectors.map((x) => /* @__PURE__ */ e.default.createElement("div", { key: x.kind + x.model }, x.kind, " · ", x.model, " · ", x.calls, " 次 · ", x.items, " 条 · ", n(x.tokens), " tokens", x.failed ? " · " + x.failed + " 次未完成" : "", x.unknown ? " · " + x.unknown + " 次未返回用量" : ""))), !errors && calls > 0 && /* @__PURE__ */ e.default.createElement(e.Fragment, null, /* @__PURE__ */ e.default.createElement("div", { className: "fu-legend" }, /* @__PURE__ */ e.default.createElement("b", null, "调用明细"), /* @__PURE__ */ e.default.createElement("span", null, "展开查看用量与上下文")), /* @__PURE__ */ e.default.createElement("div", { key: data.day + "/" + page + "/" + turn.seq, className: "fu-list", "data-dir": turn.dir, "data-loading": busy || void 0 }, data.rows.map(({ id, kind, tokens, ms, ts, detail: d }, idx) => /* @__PURE__ */ e.default.createElement("details", { key: id, style: { "--i": idx } }, /* @__PURE__ */ e.default.createElement("summary", null, /* @__PURE__ */ e.default.createElement(Chevron, { size: 14 }), /* @__PURE__ */ e.default.createElement("time", null, clock(ts)), /* @__PURE__ */ e.default.createElement("b", null, kind), /* @__PURE__ */ e.default.createElement("span", null, d ? d.cause === kind ? "" : d.cause : "旧记录", d?.failed ? " · 未完成" : ""), /* @__PURE__ */ e.default.createElement("b", null, n(tokens))), /* @__PURE__ */ e.default.createElement("div", { className: "fu-more" }, /* @__PURE__ */ e.default.createElement("div", null, d?.model || "模型未记录", " · ", (ms / 1e3).toFixed(2), " 秒", d?.api ? " · 独立接口" : "", d?.round ? " · 轮次 " + d.round.slice(-8) + " · 第 " + d.try + " 次" : ""), d && /* @__PURE__ */ e.default.createElement(e.Fragment, null, /* @__PURE__ */ e.default.createElement("div", null, "输入 ", n(d.input), "　输出 ", n(d.output), "　缓存读 ", n(d.read), "　缓存写 ", n(d.write), "推理 ", n(d.reasoning), d.derived ? "　总量按输入与输出相加" : ""), d.tool && e.default.createElement("div",null,fishToolLabel(d.tool)), d.maxRows != null && /* @__PURE__ */ e.default.createElement("div", null, "历史 ", d.history, " / ", d.maxRows, " 条 · 最早", " ", d.history ? Math.ceil(d.oldest / 60) : 0, " / ", d.maxMinutes, " 分钟 · 本轮", " ", d.fresh, " 条 · 记忆 ", d.memory, " 条"), d.chars != null && /* @__PURE__ */ e.default.createElement("div", null, "图片 ", d.images, " 张 · 文本 ", n(d.chars), " 字符", d.compressed ? " · 已压缩" : ""), d.estimate != null && /* @__PURE__ */ e.default.createElement("div", null, "预计输入 ", n(d.estimate), " / ", n(d.budget), " tokens · 估算仅用于窗口保护"), d.occupancy != null && /* @__PURE__ */ e.default.createElement("div", null, "DSH 会话 ", n(d.occupancy), " / ", n(d.budget), " tokens ·", " ", d.anchored ? "按最近用量与增量估算" : "按当前上下文估算"), /* @__PURE__ */ e.default.createElement("div", { className: "fu-chips" }, Object.entries(d.parts).filter(([, len]) => len > 0).sort((a, b) => b[1] - a[1]).map(([k, len]) => /* @__PURE__ */ e.default.createElement("span", { key: k }, k, " ", n(len), " 字符")))))))))), calls > 0 && /* @__PURE__ */ e.default.createElement(
      "div",
      {
        role: "navigation",
        className: "fu-pager",
        "data-multi": pages > 1 || void 0,
        "aria-label": errors ? "错误日志翻页" : "调用明细翻页"
      },
      /* @__PURE__ */ e.default.createElement("span", { className: "fu-range", role: "status", "aria-live": "polite", "aria-atomic": "true" }, /* @__PURE__ */ e.default.createElement("b", null, n(first), "–", n(first + data.rows.length - 1)), " ", "条 · 共 ", n(calls), " 条"),
      /* @__PURE__ */ e.default.createElement("div", { className: "fu-pages" }, /* @__PURE__ */ e.default.createElement(
        "button",
        {
          type: "button",
          title: "上一页",
          "aria-label": "上一页",
          disabled: busy || page === 1,
          onClick: () => load(page - 1)
        },
        /* @__PURE__ */ e.default.createElement(Chevron, { size: 16 })
      ), pageLinks.map(
        (item) => typeof item === "number" ? /* @__PURE__ */ e.default.createElement(
          "button",
          {
            type: "button",
            key: item,
            "aria-label": "第 " + item + " 页",
            "aria-current": item === page ? "page" : void 0,
            disabled: busy,
            onClick: () => item !== page && load(item)
          },
          item
        ) : /* @__PURE__ */ e.default.createElement(
          "button",
          {
            type: "button",
            key: item,
            className: "fu-skip",
            title: item === "prev" ? "向前翻 5 页" : "向后翻 5 页",
            disabled: busy,
            onClick: () => load(Math.max(1, Math.min(pages, page + (item === "prev" ? -5 : 5))))
          },
          "…"
        )
      ), /* @__PURE__ */ e.default.createElement("span", { className: "fu-page-index" }, page, " / ", pages), /* @__PURE__ */ e.default.createElement(
        "button",
        {
          type: "button",
          title: "下一页",
          "aria-label": "下一页",
          disabled: busy || page === pages,
          onClick: () => load(page + 1)
        },
        /* @__PURE__ */ e.default.createElement(Chevron, { size: 16 })
      ))
    ))
  ));
}

function R({title:a,icon:t,extra:r,children:l,cls:u=""}){return e.default.createElement("section",{className:"pf-card "+u},a&&e.default.createElement("header",null,t&&e.default.createElement(t,{size:17}),e.default.createElement("b",null,a),r),l)}function fe({label:a,tip:t,children:r,full:l,hintDot}){return e.default.createElement("label",{"data-vector-hint":hintDot?"":undefined,className:l?"pf-field span":"pf-field"},e.default.createElement("span",null,a),r,t&&e.default.createElement("small",null,t))}function FishDraftText({field,area,props,change}){
 const {dirty}=ue()
 const [text,setText]=e.useState(props.value)
 const pending=e.useRef(null),timer=e.useRef()
 const flush=()=>{
   clearTimeout(timer.current)
   if(pending.current===null)return
   const value=pending.current
   pending.current=null
   change({[field]:value})
 }
 e.useLayoutEffect(()=>{if(pending.current===null)setText(props.value)},[props.value])
 e.useLayoutEffect(()=>flush,[field])
 return e.default.createElement(area?'textarea':'input',{...props,rows:area||undefined,value:text,
   onChange:event=>{
     const value=event.target.value
     setText(value)
     pending.current=value
     clearTimeout(timer.current)
     if(!dirty)flush()
     else timer.current=setTimeout(flush,220)
   },
   onBlur:event=>{flush();props.onBlur?.(event)}
 })
}
function ae({k:a,title:t,tip:r,hintDot,type:l="text",full:u=!1,options:c,area:w,...s}){let{c:I,change:g}=ue(),p=I[a],m={"aria-label":t,value:p??"",onChange:f=>g({[a]:f.target.value}),...s};return e.default.createElement(fe,{label:t,tip:r,full:u,hintDot},!c&&l==='text'&&!s.onChange&&!('value' in s)?e.default.createElement(FishDraftText,{key:a,field:a,area:w,props:m,change:g}):c?e.default.createElement(_Sel,{...m},c.map(([f,k])=>e.default.createElement("option",{key:f,value:f},k))):w?e.default.createElement("textarea",{rows:w,...m}):e.default.createElement("input",{type:l,...m}))}function FishMergeSeconds(){let{c,change}=ue(),ms=c.mergeMs;return e.default.createElement(ae,{k:"mergeMs",title:"连发等待（秒）",type:"number",min:0,max:8,step:1,value:ms==null||ms===""?"":Math.round(Number(ms)/1000),onChange:event=>{const v=event.target.value;if(v===""){change({mergeMs:""});return}const n=Number(v);if(Number.isFinite(n))change({mergeMs:Math.max(0,Math.min(8,Math.round(n)))*1000})}})}function le({k:a,title:t,min:r,max:l,tip:u}){return e.default.createElement(ae,{k:a,title:t,type:"number",min:r,max:l,tip:u})}function ee({k:a,title:t,tip:r,disabled:l=!1}){let{c:u,change:c}=ue();return e.default.createElement("button",{type:"button",role:"switch","aria-checked":!!u[a]&&(a!=="reply"||u.enabled),className:"pf-toggle",disabled:l,onClick:()=>c({[a]:!u[a]})},e.default.createElement("span",null,t,r&&e.default.createElement("small",null,r)),e.default.createElement("i",null))}function te({children:a}){return e.default.createElement("div",{className:"pf-row"},a)}function oe({children:a}){return e.default.createElement("div",{className:"pf-grid"},a)}function Fe({children:a}){return e.default.createElement("div",{className:"pf-empty"},e.default.createElement(Be,{size:21}),a)}function tt({cls:a=""}){return e.default.createElement("span",{className:"pf-fish "+a},e.default.createElement("img",{src:ot,alt:"肥鱼头像"}))}var React=e.default;
var Pond=(()=>{var F=Object.defineProperty;var J=Object.getOwnPropertyDescriptor;var Y=Object.getOwnPropertyNames;var Z=Object.prototype.hasOwnProperty;var tt=(t,n)=>{for(var s in n)F(t,s,{get:n[s],enumerable:!0})},et=(t,n,s,a)=>{if(n&&typeof n=="object"||typeof n=="function")for(let o of Y(n))!Z.call(t,o)&&o!==s&&F(t,o,{get:()=>n[o],enumerable:!(a=J(n,o))||a.enumerable});return t};var nt=t=>et(F({},"__esModule",{value:!0}),t);var ut={};tt(ut,{Avatar:()=>rt,ContextButton:()=>L,ContextPanel:()=>O,ErrorCards:()=>lt,Face:()=>it,Title:()=>st,Warning:()=>V,hydrate:()=>ot,knownAvatar:()=>at});var y=t=>t.toLocaleString("zh-CN");function L({status:t,Book:n,open:s,expanded:a}){if(!t)return null;let{turns:o,maxTurns:c,tokens:r,maxTokens:l,enabled:e,compacting:u}=t,f=e?"本段对话 "+o+" / "+c+" 轮，"+y(r)+" / "+y(l)+" tokens。查看前情摘要":t.disabledReason;return React.createElement("button",{type:"button",className:"fq-context-open",onClick:s,title:f,"aria-haspopup":"dialog","aria-expanded":a},React.createElement(n,{size:14}),React.createElement("span",null,u?"整理前情中…":e?"上下文 · "+o+" 轮":"上下文"),e&&!u&&React.createElement("small",null,y(r)," tokens"))}function Q({label:t,value:n,limit:s,unit:a="",hint:o,field:c,name:r,min:l,max:e,save:u,icons:f}){let{Pen:R,Check:N,Close:g}=f,[v,d]=React.useState(null),[m,C]=React.useState(!1),[q,h]=React.useState(""),p=React.useRef(null),b=React.useRef(null),x=!!u&&v!==null,T=y(l)+"–"+y(e);function z(){d(null),h(""),requestAnimationFrame(()=>{document.activeElement===document.body&&b.current?.focus({preventScroll:!0})})}async function D(i=!1){if(m)return;let w=v.trim().replaceAll("，",","),I=Number(w.replaceAll(",",""));if(!i&&(!/^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(w)||I<l||I>e)){h("请输入 "+T+" 的整数"),p.current?.select();return}C(!0),h("");try{await u(c,i?null:I),z()}catch($){h($.message)}finally{C(!1)}}function E(i){!x||i.nativeEvent.isComposing||(i.key==="Escape"?(i.preventDefault(),i.stopPropagation(),m||z()):i.key==="Enter"&&i.target===p.current&&(i.preventDefault(),D()))}return React.createElement("div",{className:"fq-context-meter",title:o,"data-editing":x,onKeyDown:E},React.createElement("small",null,x?r:t,x&&React.createElement("button",{type:"button",className:"fq-context-reset",disabled:m,"aria-label":"恢复默认"+r,onClick:()=>D(!0)},"恢复默认")),React.createElement("div",{className:"fq-context-value"},React.createElement("span",{className:"fq-context-current"},React.createElement("strong",null,y(n))," / "),x?React.createElement(React.Fragment,null,React.createElement("input",{ref:p,autoFocus:!0,inputMode:"numeric","aria-label":r,"aria-invalid":!!q,title:T,value:v,readOnly:m,onFocus:i=>i.target.select(),onChange:i=>{d(i.target.value),h("")}}),a,React.createElement("button",{type:"button",className:"fq-context-icon fq-context-check",disabled:m,"aria-label":"保存"+r,title:"保存 (Enter)",onClick:()=>D()},React.createElement(N,{size:15})),React.createElement("button",{type:"button",className:"fq-context-icon",disabled:m,"aria-label":"取消编辑"+r,title:"取消 (Esc)",onClick:z},React.createElement(g,{size:14}))):React.createElement(React.Fragment,null,React.createElement("span",null,y(s),a),u&&React.createElement("button",{ref:b,type:"button",className:"fq-context-icon","aria-label":"编辑"+r,title:"编辑本会话的"+r+" · "+T,onClick:()=>d(String(s))},React.createElement(R,{size:13})))),React.createElement("progress",{"aria-label":t,value:n,max:s}),q&&React.createElement("div",{className:"fq-context-feedback","data-kind":"error",role:"alert"},q))}function O({api:t,bot:n,thread:s,close:a,refresh:o,Header:c,Book:r,icons:l}){let e=s?.context,u=s?.target,f=e?.revision,R=React.useRef(null),[N,g]=React.useState(null),[v,d]=React.useReducer(i=>i+1,0),[m,C]=React.useState(!1),[q,h]=React.useState(null);React.useEffect(()=>{R.current?.focus({preventScroll:!0})},[]),React.useEffect(()=>{if(!f)return;let i=!0;return t("roomContext",{bot:n,target:u}).then(w=>{i&&(w.revision!==f&&o(),g(w))}).catch(()=>{i&&g({revision:f,failed:!0})}),()=>{i=!1}},[t,n,u,f,v,o]);let p=f&&N?.revision===f?N:null,b=m||e?.compacting;async function x(i,w){await t("setRoomContextLimit",{bot:n,target:u,field:i,value:w}),await o()}async function T(){if(!(b||e.blocked||!p||p.failed)){C(!0),h(null);try{let i=await t("compactRoom",{bot:n,target:u,revision:f});h({text:"前情已整理好 · "+y(i.beforeTokens)+" → "+y(i.afterTokens)+" tokens"})}catch(i){h({error:!0,text:i.message})}finally{await o(),C(!1)}}}let z=f?p?p.failed?"暂时读不到摘要。":p.summary||"还没有摘要，当前按原话续聊。":"读取中…":"还没有对话。",D=e?.retryAfter>Date.now()?"上次压缩没完成，暂缓自动重试。原对话已保留，仍可手动压缩。":"",E=b?"正在整理前情，新消息会等整理完成后再处理。":q?.text||e?.turns&&e.blocked||D;return React.createElement("div",{ref:R,tabIndex:-1,role:"dialog","aria-label":"会话上下文",className:"fq-popup fq-context",onClick:i=>i.stopPropagation()},React.createElement(c,{icon:r,title:"会话上下文",close:a,desc:s&&React.createElement("small",{title:s.name},s.name)}),e?.enabled?React.createElement(React.Fragment,null,React.createElement("div",{className:"fq-context-stats"},React.createElement(Q,{field:"maxTurns",name:"轮数上限",min:3,max:200,save:e.fixed?null:x,icons:l,label:"本段对话",value:e.turns,limit:e.maxTurns,unit:" 轮",hint:"一次实际回复计一轮，压缩后重新计数。"}),React.createElement(Q,{field:"maxTokens",name:"tokens 上限",min:2e4,max:1e6,save:e.fixed?null:x,icons:l,label:e.tokens&&!e.turns?"上下文估算 · tokens":"上下文用量 · tokens",value:e.tokens,limit:e.maxTokens,hint:"按最近一轮的输入量统计，压缩后显示系统提示和摘要的估算值。上限为本会话的自动压缩阈值。"})),React.createElement("div",{className:"fq-context-actions"},React.createElement("b",null,"前情摘要"),React.createElement("button",{type:"button",className:"fq-save",disabled:!!(b||e.blocked||!p||p.failed),title:e.blocked||"调用聊天模型整理本会话的前情",onClick:T},React.createElement(r,{size:15}),b?"整理中…":"压缩会话")),React.createElement("div",{className:"fq-context-summary",role:"region","aria-label":"前情摘要",tabIndex:0,"data-empty":!p?.summary,key:p?.summary||"empty"},z,p?.failed&&React.createElement("button",{className:"fq-link",type:"button",onClick:()=>{g(null),d()}},"重新读取")),E&&React.createElement("div",{className:"fq-context-feedback",role:"status","data-kind":b?"busy":q?.error?"error":q?"ok":"info"},E),React.createElement("p",null,e.fixed?"群聊上限固定。":"点铅笔可调整本私聊的上限。","空闲满 1 小时且用量超过 ",y(e.maxTokens/2)," tokens（上限的一半）时，自动整理前情。 轮数达到上限或用量超限时，下轮也会整理。压缩后接上最近 10 条原话，保留聊天记录和长期记忆。")):React.createElement("p",{role:"status"},e?.disabledReason||"会话已变化，请重新选择。"))}var A=t=>t.nickname?.trim()||t.self;function st({bridge:t}){return t.online?React.createElement("h2",{className:"pf-pond-title",title:A(t)+"的鱼塘"},React.createElement("bdi",null,A(t)),"的鱼塘"):React.createElement("h2",null,"鱼塘闲置中")}function H(){return React.createElement("svg",{viewBox:"0 0 48 48","aria-hidden":"true"},React.createElement("path",{d:"M24 8v32M8 24h32",fill:"none",stroke:"currentColor",strokeWidth:"7",strokeLinecap:"round"}))}var S=new Map,k,j;function G(t){if(!S.has(t)){if(S.size>=256){for(let[n,s]of S)if(!s.listeners.size&&!s.busy&&s!==k){S.delete(n);break}}S.set(t,{src:"",hash:"",next:0,listeners:new Set})}return S.get(t)}function at(){return k?.hash?{bot:j,hash:k.hash}:null}function ot(t){let n=t.photoBot||t.self;j=n,k=n?G(n+":self"):null,k&&t.photo?.value&&!k.src&&(k.src=t.photo.value,k.hash=t.photo.hash)}var B=[],M=0;function K(){for(;M<4&&B.length;)M++,B.shift()().finally(()=>{M--,K()})}async function W(t,n){let s=typeof n=="string"?n:n?.value;if(!s||s===t.src)return;let a=new Image;a.src=s,await a.decode(),t.src=s,t.hash=n.hash||"";for(let o of t.listeners)o()}function P(t){if(t.busy||!t.listeners.size)return;if(clearTimeout(t.timer),t.next>Date.now()){t.timer=setTimeout(()=>P(t),t.next-Date.now());return}let{api:n,args:s,self:a}=t.request;t.busy=!0;let o=async()=>{let r=61e3;try{if(!t.listeners.size)return;let l=await n(a?"pondAvatar":"avatar",{...s,known:t.hash});if(a&&t.request.args.session!==s.session)return;await W(t,l),l&&!l.retry&&(r=a?9e5:216e5)}catch{}finally{t.busy=!1,t.next=a&&t.request.args.session!==s.session?0:Date.now()+r,P(t)}};async function c(){if(!a&&!t.src)try{await W(t,await n("avatar",{...s,cacheOnly:!0}))}catch{}if(a)return o();B.push(o),K()}c()}function U(t,n,s,a,o,c){let r=!a,l=r?"self":o?"p:"+o:a.target,e=G(t+":"+l),u=r&&n.online&&t===n.self?n.session:0,[,f]=React.useReducer(g=>g+1,0),R=a?.target,N=a?.directory;return React.useEffect(()=>{if(!t||r&&!u)return;let g=r?{bot:t,session:u}:{bot:t,target:R,uid:o,directory:N};function v(){r&&u!==e.request?.args.session&&(e.next=0),e.request={api:s,args:g,self:r},e.listeners.add(f),f(),P(e)}let d;return r?v():(d=new IntersectionObserver(m=>{m.some(C=>C.isIntersecting)&&(d.disconnect(),v())},{rootMargin:"60px"}),d.observe(c.current)),()=>{d?.disconnect(),e.listeners.delete(f),e.listeners.size||clearTimeout(e.timer)}},[e,u,s,t,r,R,N,o]),e.src}function rt({bridge:t,connect:n}){let s=t.photoBot||t.self,a=U(s,t,X);return!t.online&&!a?React.createElement("button",{type:"button",className:"pf-fish pf-swim pf-pond-avatar idle",onClick:n,title:"接入 QQ","aria-label":"前往接入 QQ"},React.createElement(H,null)):React.createElement("span",{className:"pf-fish pf-swim pf-pond-avatar"+(a?"":" pending")},a?React.createElement("img",{src:a,alt:t.online?A(t)+"的 QQ 头像":"QQ 头像"}):React.createElement(H,null))}function it({api:t,bot:n,bridge:s,thread:a,uid:o,name:c,own:r,Group:l}){let e=React.useRef(),u=U(n,s,t,r?null:a,o,e)||r;return React.createElement("span",{ref:e,className:"fq-face",style:{"--h":Number(o||a.id)%6*14+185},title:!r&&!o&&!a.group&&!a.directory?"打开记忆画像":void 0},u?React.createElement("img",{alt:c||a.name,src:u}):!o&&a.group?React.createElement(l,{size:19}):Array.from(c||a.name||"")[0])}function V({size:t=16}){return React.createElement("svg",{width:t,height:t,viewBox:"0 0 24 24",fill:"none",stroke:"currentColor",strokeWidth:"2",strokeLinecap:"round",strokeLinejoin:"round","aria-hidden":"true"},React.createElement("path",{d:"M10.25 4.1a2 2 0 0 1 3.5 0l8 14A2 2 0 0 1 20 21H4a2 2 0 0 1-1.75-2.9zM12 9v4M12 17h.01"}))}function _(t){return String(t).replace(/(?:https?|wss?):\/\/\S+|Bearer\s+\S+|\b(?:sk-|ghp_|github_pat_)[\w-]+/gi,"[隐藏]").replace(/(?:token|password|secret|api[_-]?key|cookie|authorization|密码|密钥)["']?\s*[:=：]\s*[^\n]+/gi,"[隐藏]").replace(/(?:[a-z]:[\\/]|\/(?:Users|home|root|tmp|var)\/)[^\r\n]+/gi,"[路径]").replace(/[\w.+-]+@[\w.-]+\.[a-z]+|\b(?:\d{1,3}\.){3}\d{1,3}\b|\d{5,}/gi,"[隐藏]").replace(/@/g,"＠")}function ct({row:t,data:n}){let[s,a]=React.useState(""),o=React.useRef();React.useEffect(()=>()=>clearTimeout(o.current),[]);let c=n.environment,r=["### 大肥鱼小窝 · "+_(t.category),"","- 记录来源："+(n.source==="calls"?"调用记录（可能包含取消或重试）":"错误日志"),"- 发生时间（UTC）："+new Date(t.ts).toISOString(),"- 当前插件版本："+c.version,"- 当前运行环境："+c.platform+" "+c.arch+" / Node.js "+c.node,"","### 诊断信息","",..._(t.detail).split(/\r?\n/).map(e=>"    "+e),"","### 复现步骤","1. ","","### 预期结果",""].join(`
`);async function l(){clearTimeout(o.current);try{await navigator.clipboard.writeText(r),a("已复制"),o.current=setTimeout(()=>a(""),2e3)}catch{a("手动复制")}}return React.createElement(React.Fragment,null,React.createElement("button",{type:"button",className:"pf-btn link pond-copy",title:"复制为 GitHub Issue，提交前请检查隐私信息",onClick:l},React.createElement("svg",{width:"14",height:"14",viewBox:"0 0 24 24",fill:"none",stroke:"currentColor",strokeWidth:"2","aria-hidden":"true"},React.createElement("rect",{x:"8",y:"8",width:"13",height:"13",rx:"3"}),React.createElement("path",{d:"M15 5V4a2 2 0 0 0-2-2H5a3 3 0 0 0-3 3v8a2 2 0 0 0 2 2h1"})),React.createElement("span",{"aria-live":"polite"},s||"复制 Issue")),s==="手动复制"&&React.createElement("textarea",{"aria-label":"手动复制 Issue 内容",readOnly:!0,autoFocus:!0,onFocus:e=>e.target.select(),value:r}))}function lt({data:t,turn:n,busy:s,load:a}){let o=t.source==="calls";return React.createElement(React.Fragment,null,React.createElement("div",{className:"pf-choice",role:"group","aria-label":"日志来源"},["错误日志","调用记录"].map((c,r)=>React.createElement("button",{type:"button",key:c,"aria-pressed":o===!!r,disabled:s,onClick:()=>o!==!!r&&a(null,r?"calls":"errors")},c))),React.createElement("small",null,o?"仅列出未正常结束的调用，可能包含取消、重试或已有报错。":"复制后可粘贴到 GitHub Issue，提交前请检查隐私信息。"),t.rows.length?React.createElement("div",{className:"fu-list pond-errors",key:n.seq,"data-dir":n.dir,"data-loading":s||void 0},t.rows.map((c,r)=>{let[l,e]=c.detail.split(`

[诊断]
`);return React.createElement("article",{key:c.id,style:{"--i":r}},React.createElement("header",null,React.createElement(V,null),React.createElement("strong",null,c.category),React.createElement("time",null,new Date(c.ts).toLocaleString("zh-CN",{hour12:!1})),React.createElement(ct,{row:c,data:t})),React.createElement("p",null,l),e&&React.createElement("details",null,React.createElement("summary",null,"诊断信息"),React.createElement("p",null,e)))})):React.createElement("div",{className:"pf-empty"},o?"暂无异常调用":"暂无错误日志"))}return nt(ut);})();

function gr(){return e.default.createElement("div",{className:"pf-sea","aria-hidden":"true"},e.default.createElement("svg",{viewBox:"0 0 600 204",preserveAspectRatio:"none",className:"pf-water"},e.default.createElement("path",{fill:"#b4e3fe",d:"M0 177Q84 155 181 175T391 160T600 106V204H0Z"}),e.default.createElement("path",{fill:"#8ed5fe",d:"M0 198Q120 168 209 186T448 170T600 152V204H0Z"}),e.default.createElement("path",{fill:"#63bcfa",d:"M0 184C100 157 182 218 345 190S521 172 600 186V205H0Z"}),e.default.createElement("path",{fill:"#43a8f2",d:"M449 205Q538 164 610 172V205Z"}),e.default.createElement("g",{fill:"none",strokeLinecap:"round"},e.default.createElement("path",{d:"M574 185q-24-23-14-55M571 165q6-20 2-32M567 162q-18-5-22-21",stroke:"#48b5be",strokeWidth:"8"}),e.default.createElement("path",{d:"M354 195q-12-16-10-40M347 174q9-7 7-18M350 184q-17-7-20-15",stroke:"#62c6dc",strokeWidth:"7"}),e.default.createElement("path",{d:"M593 186q-9-23 10-64M593 169q-14-12-12-22",stroke:"#338dde",strokeWidth:"9"}))),e.default.createElement("div",{className:"pf-schools"},[1,2,3].map(a=>e.default.createElement("svg",{key:a,viewBox:"0 0 32 16"},e.default.createElement("path",{d:"M3 8Q11-3 23 6L30 1 29 15 23 10Q12 19 3 8",fill:"currentColor"})))),e.default.createElement("div",{className:"pf-bubbles"},[1,2,3,4,5,6].map(a=>e.default.createElement("i",{key:a}))))}var rt=a=>!!a&&!matchMedia("(prefers-reduced-motion: reduce)").matches;function Yo({value:a,as:t="b"}){let{c:r}=ue(),l=rt(r.animation),[u,c]=(0,e.useState)(l?0:a),w=(0,e.useRef)(l?0:a);return(0,e.useEffect)(()=>{let s=w.current;if(!l||!Number.isFinite(a)||!Number.isFinite(s)||a===s){w.current=a,c(a);return}let I,g=performance.now();function p(m){let f=Math.max(0,Math.min(1,(m-g)/740)),k=f<1?Math.round(s+(a-s)*(1-Math.pow(1-f,3))):a;k!==w.current&&(w.current=k,c(k)),f<1&&(I=requestAnimationFrame(p))}return I=requestAnimationFrame(p),()=>cancelAnimationFrame(I)},[l,a]),e.default.createElement(t,null,u)}function Ir(a){if(a.button!==0||!rt(!0))return;let t=a.target.closest?.("button");if(!t||t.disabled||t.closest(".pf-toggle,.fq,.pf-sel-btn")||!a.currentTarget.contains(t))return;let r=t.getBoundingClientRect();t.style.setProperty("--rx",a.clientX-r.left+"px"),t.style.setProperty("--ry",a.clientY-r.top+"px"),t.style.setProperty("--rs",String(Math.ceil(Math.hypot(r.width,r.height)/8)+1));let l=t.getAnimations().find(u=>u.animationName==="pf-ripple");if(l)l.currentTime=0;else{t.classList.add("pf-ripple");let u=c=>{c.animationName==="pf-ripple"&&(t.classList.remove("pf-ripple"),t.removeEventListener("animationend",u),t.removeEventListener("animationcancel",u))};t.addEventListener("animationend",u),t.addEventListener("animationcancel",u)}}function Cr(){let{s:a,c:t,go:r,refresh:l,busy:u,task}=ue(),c=a.bridge,w=a.stats,s=la(t.groups).length+new Set([...la(t.friends),t.owner].filter(Boolean)).size,I=[c.online,!!(a.config.name&&a.config.persona),s>0,a.config.reply];return e.default.createElement(e.default.Fragment,null,e.default.createElement("section",{className:"pf-hero"},e.default.createElement(gr,null),e.default.createElement(Pond.Avatar,{bridge:c,connect:()=>r(1)}),e.default.createElement("div",{className:"pf-surface"},e.default.createElement("span",{className:"pf-eyebrow"},e.default.createElement("span",{className:"pf-dot "+(c.online&&a.config.reply?"ok":"")}),a.config.reply?c.online?"畅游中":c.state:"已停用"),e.default.createElement(Pond.Title,{bridge:c}),e.default.createElement("p",null,c.online?a.config.reply?a.rhythm:"插件已停止工作":"连接 QQ 后自动同步昵称和头像"),!(c.online&&a.config.reply)&&e.default.createElement(A,{kind:"primary",onClick:()=>r(1)},c.online?"开启插件":"接入 QQ",e.default.createElement(na,{size:15})))),e.default.createElement("div",{className:"pf-metrics"},[[Re,w.incoming,"今日收到",7],[aa,w.sent,"今日发出",7],[me,w.art,"可用表情",4]].map(([g,p,m,f])=>e.default.createElement("button",{type:"button",key:m,onClick:()=>r(f)},e.default.createElement("span",null,e.default.createElement(g,{size:16}),m),e.default.createElement(Yo,{value:p}))),e.default.createElement(FishUsage,{errors:true,value:a.errorCount??0})),e.default.createElement("div",{className:"pf-columns"},e.default.createElement("div",null,I.every(Boolean)?e.default.createElement(R,{icon:je,title:"今日对话"},e.default.createElement("div",{className:"pf-chart"},Array.from({length:24},(g,p)=>{let m=a.hours.find(f=>+f.h===p)?.n||0;return e.default.createElement("i",{key:p,title:p+" 点 · "+m+" 条",style:{animationDelay:p*22+"ms",height:Math.max(3,100*m/Math.max(1,...a.hours.map(f=>f.n)))+"%"}})})),e.default.createElement("div",{className:"pf-between"},e.default.createElement("small",null,"0 时"),e.default.createElement("small",null,"12 时"),e.default.createElement("small",null,"23 时"))):e.default.createElement(R,{icon:ze,title:"入水准备",extra:e.default.createElement("small",null,I.filter(Boolean).length," / 4")},["连接 OneBot","填写名字和性格","在主页选择好友与群聊","开启插件总开关"].map((g,p)=>e.default.createElement("button",{type:"button",className:"pf-step",onClick:()=>r([1,2,7,1][p]),key:g},I[p]?e.default.createElement(qe,{size:17,color:"#12ae91"}):e.default.createElement("span",null,p+1),g,e.default.createElement(re,{size:16})))),e.default.createElement(R,{icon:Ia,title:"运行状态",extra:e.default.createElement(A,{kind:"clear",icon:Le,title:"刷新",disabled:u,onClick:l})},e.default.createElement("button",{className:"pf-model",onClick:()=>r(2)},e.default.createElement("span",null,"当前模型"),e.default.createElement("strong",null,a.model.model),e.default.createElement(re,{size:15})),e.default.createElement("div",{className:"pf-run"},[["今日调用",w.calls+" 次"],["消耗",w.tokens.toLocaleString()+" tokens"],["平均耗时",w.avg?(w.avg/1e3).toFixed(2)+" s":"—"],["等待处理",a.queue]].map(([g,p])=>g==="消耗"?e.default.createElement(FishUsage,{key:g,value:p}):e.default.createElement("p",{key:g},g,e.default.createElement("b",null,p)))))),e.default.createElement("div",null,e.default.createElement(R,{icon:Ue,title:"漫游见闻",extra:e.default.createElement(A,{kind:"link",onClick:()=>r(5)},"去看看",e.default.createElement(re,{size:14}))},a.last?e.default.createElement(e.default.Fragment,null,e.default.createElement("strong",null,a.last.title),e.default.createElement("p",null,a.last.summary)):e.default.createElement("p",null,"逛逛 B 站和抖音，把有趣的片段带回鱼塘。")),e.default.createElement(R,{icon:Ze,title:"最近动态"},e.default.createElement("div",{className:"pf-log"},a.events.length?a.events.map(g=>{
  const site=g.category==="漫游"&&["douyin","bili"].find(id=>{
    const issue=a.roam?.access?.[id]
    return issue?.label==="需要安全验证"&&g.detail===(id==="douyin"?"抖音":"B 站")+" · "+issue.detail
  })
  const visible=site&&a.roam.visible.includes(site)
  const props=site?{type:"button",className:"pf-log-verify",disabled:u||!!a.roam.busy,
    title:visible?"切回验证窗口":"打开浏览器完成安全验证",
    onClick:()=>task(()=>X("login",{site}))}:{}
  return e.default.createElement(site?"button":"div",{key:g.id,...props},
    e.default.createElement("time",null,Ko(g.ts)),e.default.createElement("b",null,g.category),
    e.default.createElement("span",null,g.detail),
    site&&e.default.createElement("strong",null,visible?"查看窗口":"去验证",e.default.createElement(re,{size:13})))
}):e.default.createElement(Fe,null,"连接和回复记录会显示在这里"))))))}function fishModuleHint(s, id) {
  const v = s.missingVectors
  if (id === 1) return s.bridge.online ? '' : 'QQ 未接入'
  const item = ({
    3: [s.memory?.missing, '记忆', '条'],
    7: [v?.stickers, '表情包', '张'],
    8: [v?.guide, '笔记', '条'],
    9: [v?.cards, '课堂', '张说话卡'],
  })[id]
  return item?.[0] > 0 ? item[1] + ' · ' + item[0] + ' ' + item[2] + '缺少向量' : ''
}
function fishStatusDot(offline) {
  return e.default.createElement('span', {className:'pf-module-dot'+(offline?' pf-offline':''),'aria-hidden':true})
}
function FishConnectionNotice({status}) {
  const {bridge, config} = status
  if (bridge.online) return null
  const hint = !config.enabled ? '打开下方「连接 QQ」，再点击「保存连接」。'
    : bridge.state === '令牌校验失败' ? '请核对这里的访问令牌与协议端是否一致。'
    : /账号/.test(bridge.state) && bridge.state !== '正在核对账号' ? '请核对协议端登录的账号和「机器人 QQ」。'
    : /端口|监听失败/.test(bridge.state) ? '请检查监听端口，确保没有其他程序占用。'
    : bridge.state === '正在核对账号' ? '正在核对机器人账号，请稍候。'
    : config.connection === 'forward' ? '请确认 QQ 已登录，并检查 OneBot 服务地址和令牌。'
    : '请确认 QQ 已登录，并核对协议端的反向连接地址和令牌。'
  const h = e.default.createElement
  return h('div',{className:'pf-connect-notice',role:'status'},
    h('span',{className:'pf-connect-mark','aria-hidden':true},h(ea,{size:21})),
    h('div',null,h('strong',null,'QQ 未接入'),h('p',null,hint)))
}

function br(){let{c:a,s:t,task:r,busy:l,change:u,save:c,toast:w}=ue(),[s,I]=(0,e.useState)([]),[g,p]=(0,e.useState)(null),m="ws://127.0.0.1:"+a.port+a.path;return e.default.createElement(e.default.Fragment,null,e.default.createElement(FishConnectionNotice,{status:t}),e.default.createElement(R,{title:"OneBot v11",icon:ea,extra:e.default.createElement("small",null,t.bridge.state," ",t.bridge.self)},e.default.createElement("div",{className:"pf-choice"},[["reverse","反向 WebSocket（推荐）"],["forward","正向 WebSocket"]].map(([f,k])=>e.default.createElement("button",{type:"button",key:f,"aria-pressed":a.connection===f,onClick:()=>u({connection:f})},k))),a.connection==="reverse"?e.default.createElement(e.default.Fragment,null,e.default.createElement(oe,null,e.default.createElement(le,{k:"port",title:"监听端口"}),e.default.createElement(ae,{k:"path",title:"连接路径"})),e.default.createElement("div",{className:"pf-copy"},e.default.createElement("code",null,m),e.default.createElement(A,{icon:ke,title:"复制地址",kind:"clear",onClick:()=>r(async()=>{await navigator.clipboard.writeText(m),w("已复制地址")})})),e.default.createElement("small",null,"在 NapCat 或 SnowLuma 添加反向 WS 客户端，角色选 Universal，填入相同地址和令牌。")):e.default.createElement(ae,{k:"address",title:"OneBot 服务地址",placeholder:"ws://127.0.0.1:3001/"}),e.default.createElement(oe,null,e.default.createElement(ae,{k:"token",title:"访问令牌",type:"password",autoComplete:"new-password",placeholder:a.hasToken?"已保存，留空沿用":"两端填写相同令牌"}),e.default.createElement(ae,{k:"bot",title:"机器人 QQ",placeholder:"留空时自动识别"})),e.default.createElement(te,null,e.default.createElement(A,{icon:Oe,onClick:()=>r(async()=>{let f=Array.from(crypto.getRandomValues(new Uint8Array(20)),k=>k.toString(16).padStart(2,"0")).join("");await navigator.clipboard.writeText(f),u({token:f}),w("新令牌已复制，请粘贴到协议端并保存")})},"生成并复制令牌"),e.default.createElement(A,{kind:"link",disabled:l,onClick:()=>r(async()=>{let f=await X("snow");I(f),f.length||w("请设置 SNOWLUMA_CONFIG_DIR 指向配置目录，或手动填写连接")})},"读取 SnowLuma"),a.hasToken&&a.connection==="forward"&&e.default.createElement(A,{kind:"link",onClick:()=>u({clear:!a.clear})},a.clear?"保留原令牌":"清除已存令牌")),s.map((f,k)=>e.default.createElement("div",{key:k,className:"pf-copy"},e.default.createElement("span",null,f.bot||"默认"," · ",f.port,f.path," · ",f.hasToken?"有令牌":"无令牌"),e.default.createElement(A,{kind:"link",onClick:()=>p(k)},"选用"))),g!==null&&e.default.createElement("div",{className:"pf-callout"},"将保存当前设置并导入端口 ",s[g].port," 的连接和账号，关闭养鱼收发。切换前请释放旧端口。",e.default.createElement(te,null,e.default.createElement(A,{onClick:()=>{c(g),p(null)}},"确认导入"),e.default.createElement(A,{kind:"link",onClick:()=>p(null)},"取消"))),e.default.createElement(ee,{k:"enabled",title:"连接 QQ",tip:"仅保持 QQ 协议端连接（用于读取会话名单），实际工作由下方「插件总开关」控制。"}),e.default.createElement(te,null,e.default.createElement(A,{kind:"primary",icon:Me,disabled:l,onClick:()=>c()},"保存连接"),t.config.enabled&&e.default.createElement(A,{icon:Le,onClick:()=>r(()=>X("retry"))},"重连"))),e.default.createElement(R,{title:"主人设置",icon:Xe},e.default.createElement(ae,{k:"owner",title:"主人 QQ",placeholder:"输入主人的 QQ 号"}),e.default.createElement("small",null,"首次填写主人 QQ 后，私聊默认启用并置顶。在「主页」左下角可勾选好友和群聊。"),e.default.createElement(A,{icon:Me,kind:"primary",onClick:()=>c(),disabled:l},"保存设置")),e.default.createElement(R,{title:"插件总开关",icon:_pw,extra:e.default.createElement("small",null,t.config.reply?"运行中":"已停用")},e.default.createElement(ee,{k:"reply",title:"插件总开关",tip:a.enabled?"先在「陪伴」填写名字和性格。开启后会响应 QQ 消息，按设置启用各项功能并消耗模型额度。请先停掉同账号的旧机器人。":"请先在上方开启「连接 QQ」并保存，再打开插件总开关。关闭后插件停止工作。",disabled:!a.enabled}),e.default.createElement(A,{icon:Me,kind:"primary",onClick:()=>c(),disabled:l},"保存并应用")))}function kr(){let{s:a,c:t,models:r,change:l,go:u,dirty:c,task:w,busy:s}=ue(),[I,g]=(0,e.useState)(null);(0,e.useEffect)(()=>g(null),[c]);let[p,m]=(0,e.useState)([]);return(0,e.useEffect)(()=>{X("workspaces").then(m).catch(()=>{})},[]),e.default.createElement(e.default.Fragment,null,e.default.createElement(R,{icon:ga,title:"肥鱼档案"},e.default.createElement(oe,null,e.default.createElement(ae,{k:"name",title:"名字",placeholder:"给伙伴起个名字",maxLength:20}),e.default.createElement(ae,{k:"aliases",title:"唤醒词",tip:"选填，多个用逗号分隔"})),e.default.createElement(ae,{k:"persona",title:"性格和说话习惯",placeholder:"写下你希望的性格、称呼和聊天方式",area:5,maxLength:5e3}),e.default.createElement(ee,{k:"syncMainPersona",title:"同步到 DSH 工作区人格",tip:"开启后，DeepSeek Harness 工作区会自动跟随这里的名字、唤醒词和性格，保存后立即生效。"}),e.default.createElement(ae,{k:"model",title:"DSH 模型",options:[["","跟随 DSH 默认模型"],...r.map(f=>[f.id,f.name+(f.vision?" · 可读图":"")])]}),e.default.createElement(oe,null,e.default.createElement(ae,{k:"effort",title:"思考强度",options:[["","跟随模型"],["off","关闭"],["low","低"],["medium","中"],["high","高"],["max","最高"]],tip:"未支持的档位跟随模型"}),e.default.createElement(le,{k:"maxChars",title:"回复字数上限",min:30,max:1500}))),e.default.createElement(R,{icon:Ce,title:"唤醒预判（监听）"},e.default.createElement(ee,{k:"wakeEnabled",title:"启用预判模型",tip:"开启后由预判模型判断群聊是否接话，并支持群聊回复检查；关闭后不调用预判模型，群聊仅响应 @肥鱼、引用肥鱼和戳一戳。"}),e.default.createElement(FishListening,{config:t,change:l}),t.wakeEnabled!==false&&e.default.createElement(e.default.Fragment,null,e.default.createElement(t.wakeKind==="api"?e.default.Fragment:oe,null,e.default.createElement(fe,{label:"预判模型",tip:"独立读取白名单对话，沿用肥鱼的名字和人设。可指定一个更快的模型。"},e.default.createElement(_Sel,{"aria-label":"预判模型",value:t.wakeKind==="api"?"__api__":t.wakeRoute,onChange:f=>l({wakeKind:f.target.value==="__api__"?"api":"dsh",wakeRoute:f.target.value==="__api__"?"":f.target.value})},e.default.createElement("option",{value:""},"沿用陪伴模型 · 独立调用"),r.map(f=>e.default.createElement("option",{key:f.id,value:f.id},f.name)),e.default.createElement("option",{value:"__api__"},"自定义预判 API"))),t.wakeKind!=="api"&&e.default.createElement(ae,{k:"wakeEffort",title:"思考强度",options:[["","默认（自动低档）"],["follow","跟随模型"],["off","关闭"],["low","低"],["medium","中"],["high","高"],["max","最高"]],tip:"单独控制唤醒预判与回复检查的思考档位，未支持的档位跟随模型"})),t.wakeKind==="api"&&e.default.createElement(e.default.Fragment,null,e.default.createElement(ae,{k:"wakeBase",title:"预判 API Base URL",placeholder:"https://api.example.com/v1"}),e.default.createElement(oe,null,e.default.createElement(ae,{k:"wakeModel",title:"预判模型名",placeholder:"模型 ID"}),e.default.createElement(ae,{k:"wakeKey",title:"预判 API Key",type:"password",autoComplete:"new-password",placeholder:a.config.hasWakeKey&&t.wakeBase===a.config.wakeBase?"已保存，留空沿用":"本地无鉴权可留空"})),a.config.hasWakeKey&&e.default.createElement("label",{className:"pf-check"},e.default.createElement("input",{type:"checkbox",checked:!!t.clearWake,onChange:f=>l({clearWake:f.target.checked})}),"清除预判密钥"),e.default.createElement("small",null,"兼容 OpenAI 的 chat/completions。普通聊天文字和近期上下文会发到此地址，工作任务另行处理。")),e.default.createElement(ee,{k:"replyCheck",title:"群聊回复检查",tip:"发完约半分钟回看群友有没有接话。没人回应时再观察 5 分钟，期间不调用模型。"}),e.default.createElement("small",null,"每次独立预判最多读取 10 条，含本轮消息。不带入上一次的判断。@肥鱼、引用肥鱼和戳一戳直接唤醒，点名和兴趣词交给预判模型。是否发言由肥鱼自己决定。每个会话的发言频率可以在右上角的「···」调整。"),e.default.createElement(te,null,e.default.createElement(A,{icon:Ee,disabled:s||c,onClick:()=>w(async()=>g(await X("wakePreview")))},"测试预判"),e.default.createElement("small",null,c?"保存设置后即可测试":"用一条模拟群消息测试，不会发到 QQ。")),I&&e.default.createElement("div",{className:"pf-edit"},e.default.createElement("b",null,I.text),e.default.createElement("p",null,{self:"与自己相关",join:"可以参与",pass:"继续旁听"}[I.relation]||I.relation,Number.isFinite(I.confidence)?" · "+Math.round(I.confidence*100)+"%":"","　",I.reason),e.default.createElement("small",null,I.model," · ",I.ms," ms")))),e.default.createElement(R,{icon:Ne,title:"聊天习惯"},e.default.createElement(oe,null,e.default.createElement(FishMergeSeconds,null),e.default.createElement(le,{k:"context",title:"最近消息上限",min:2,max:80}),e.default.createElement(le,{k:"agentLimit",title:"连续 Agent 消息上限（条）",min:1,max:99,tip:"同一会话内，肥鱼和其他标记为 Agent 的成员合计连续发满指定条数后，肥鱼暂停接话，等其他人发言后恢复。"}),e.default.createElement(le,{k:"retention",title:"历史消息保存（天）",min:1,max:365,tip:"默认 30 天；仅供肥鱼在需要时按时间、关键词或用户查询，非模型上下文。"}))),e.default.createElement(R,{icon:We,title:"DSH 原生 Agent"},e.default.createElement(ee,{k:"workEnabled",title:"允许主人私聊使用工作工具",tip:"仅主人私聊可用。群聊、其他好友、主动发言和预判不开放工作工具。"}),t.workEnabled&&e.default.createElement(e.default.Fragment,null,e.default.createElement(oe,null,e.default.createElement(ae,{k:"workModel",title:"独立派工模型",options:[["","跟随 DSH 默认模型"],...r.map(f=>[f.id,f.name])]}),e.default.createElement(ae,{k:"workspace",title:"工作区",options:[["","独立的 大肥鱼小窝工作台"],...p.map(f=>[f.id,f.title+" · "+f.path])]})),e.default.createElement("small",null,"主人私聊直接使用聊天模型和所选工作区，无需 /dsh。旧版 /dsh 独立派工仍可用，独立派工模型仅影响旧指令。")))) }function da({text:a="删除",doIt:t,icon:r=De}){let[l,u]=(0,e.useState)(!1);return l?e.default.createElement(te,null,e.default.createElement(A,{kind:"danger",onClick:()=>{t(),u(!1)}},"确认",a),e.default.createElement(A,{kind:"clear",onClick:()=>u(!1)},"取消")):e.default.createElement(A,{icon:r,kind:"clear",title:a,onClick:()=>u(!0)},a!=="删除"&&a)}function MemoryFive({rows,render,card,children}){
  const [page,set]=e.useState(0),pages=Math.ceil(rows.length/5),at=Math.min(page,Math.max(0,pages-1))
  const pager=pages>1&&e.default.createElement(te,null,
    e.default.createElement(A,{icon:ie,title:"上一页",disabled:!at,onClick:()=>set(at-1)}),
    e.default.createElement("small",{"aria-live":"polite"},at+1," / ",pages),
    e.default.createElement(A,{icon:re,title:"下一页",disabled:at+1>=pages,onClick:()=>set(at+1)}))
  const items=rows.slice(at*5,at*5+5).map(render)
  return card?e.default.createElement(R,{...card,extra:pager},items,children)
    :e.default.createElement(e.default.Fragment,null,pager,items)
}
// Keep the current page mounted while the server fills the vacated slot.
function useNoteRemoval(kit, params, page, setPage, count) {
  const {cache,task,api,toast,c}=kit
  const key=JSON.stringify(['notes',params])
  const before=e.useRef(null)
  e.useLayoutEffect(()=>{
    const positions=before.current
    if(!positions) return
    before.current=null
    for(const [node,top] of positions) {
      if(!node.isConnected) continue
      const dy=top-node.getBoundingClientRect().top
      if(Math.abs(dy)>1) node.animate([{translate:'0 '+dy+'px'},{translate:'0 0'}],
        {duration:230,easing:'cubic-bezier(.22,.68,.3,1)'})
    }
  })
  kit.remove=(id,row,done)=>task(async()=>{
    if (cache.deleting) return
    cache.deleting=key
    try {
      await api('forget',{id})
      const epoch=fishMemoryEpoch
      const saved=cache.pages.get(key)
      const current=saved?.value || page
      const items=current.items.filter(n=>n.id!==id)
      const total=Math.max(0,current.total-(items.length!==current.items.length?1:0))
      const target=Math.min(params.page,Math.max(0,Math.ceil(total/current.pageSize)-1))
      const query={...params,page:target}
      const nextKey=JSON.stringify(['notes',query])
      cache.pages.set(key,{value:current,epoch,count,time:Date.now()})
      const active=()=>fishMemoryEpoch===epoch && row?.isConnected
      const motion=active() && rt(c.animation)
      const refill=api('notes',query).then(value=>({value}),error=>({error}))
      if (motion) {
        row.classList.add('fm-leaving')
        await Promise.allSettled(row.getAnimations().filter(a=>a.animationName==='pf-rb-row-out').map(a=>a.finished))
      }
      const {value,error}=await refill
      if (fishMemoryEpoch!==epoch) return
      if (motion && active() && value && target===params.page && value.items.length===current.items.length) {
        before.current=new Map(Array.from(row.parentElement.querySelectorAll(':scope > .fm-note'),
          node=>[node,node.getBoundingClientRect().top]))
      } else if (motion && active() && target===params.page) {
        const height=row.getBoundingClientRect().height
        row.style.overflow='hidden'
        await row.animate([{height:height+'px'},{height:'0px'}],
          {duration:190,easing:'cubic-bezier(.22,.68,.3,1)',fill:'forwards'}).finished.catch(()=>{})
      }
      const fallback={...current,items,total}
      cache.pages.delete(key)
      cache.pages.set(value?nextKey:key,{
        value:value||fallback,epoch,count:count==null?count:Math.max(0,count-1),time:value?Date.now():0
      })
      if (active()) {
        if (value && target!==params.page) setPage(target)
        done()
      }
      if (error) toast('记忆已删除，补载列表失败，将自动重试')
    } finally {
      delete cache.deleting
    }
  })
}
function wr(){let{memoryCache:cache,s:a,c:t,task:r,toast:l,revision:u}=ue(),[c,w]=(0,e.useState)(cache.view.tab??"记忆簿"),[s,I]=(0,e.useState)(cache.view.state??""),g=n=>a.rooms.find(v=>v.room===n)?.name||Zo(n),p={cache,Toggle:ee,c:t,api:X,task:r,toast:l,revision:u,Btn:A,Grid:oe,Card:R,Confirm:da,Empty:Fe,Row:te,Field:fe,label:g,day:za},[m,f]=(0,e.useState)(cache.view.room??""),[k,S]=(0,e.useState)(cache.view.q??""),[x,F]=(0,e.useState)(cache.view.page??0),z=useFishList(cache,"notes",{q:k,room:m,page:x,state:s},c==="记忆簿",X,l,u,a.stats?.notes),[T,q]=(0,e.useState)(null),[H,O]=(0,e.useState)([]),[V,W]=(0,e.useState)(null),[Q,j]=(0,e.useState)(""),K=[...new Set(["public",...a.rooms.map(n=>n.room),...a.bridge.self||t.bot?[...la(t.groups).map(n=>(a.bridge.self||t.bot)+":g:"+n),...[...la(t.friends),t.owner].filter(Boolean).map(n=>(a.bridge.self||t.bot)+":p:"+n)]:[]])];useNoteRemoval(p,{q:k,room:m,page:x,state:s},z,F,a.stats?.notes);e.useEffect(()=>{if(c==="记忆簿"&&z.pageSize&&x>0&&x*z.pageSize>=z.total)F(Math.max(0,Math.ceil(z.total/z.pageSize)-1))},[c,x,z.total,z.pageSize]);e.useLayoutEffect(()=>{cache.view={tab:c,state:s,room:m,q:k,page:x}},[cache,c,s,m,k,x]);let E=K.map(n=>e.default.createElement("option",{key:n,value:n},g(n))),J=n=>q({...T,...n});return e.default.createElement(e.default.Fragment,null,e.default.createElement(Wo,{section:c,select:w,info:a.memory,enabled:t.memory}),c==="梦境"?e.default.createElement(DreamPage,{kit:p}):c==="黑话"?e.default.createElement(Qo,{kit:p,rooms:E,initial:m}):c==="记忆规则"?e.default.createElement(e.default.Fragment,null,e.default.createElement(R,{icon:Be,title:"记忆规则"},e.default.createElement(ee,{title:"自动记下新信息",k:"learn",disabled:!t.memory,tip:"从对方的原话中提取偏好、称呼、约定与经历。肥鱼说过的承诺单独记录。"}),e.default.createElement(ee,{k:"slang",title:"使用黑话词典",disabled:!t.memory,tip:"在「黑话」页单独控制自主学习。只使用已有词条时，关闭自主学习即可。"}),e.default.createElement("div",{className:"pf-callout"},e.default.createElement("b",null,"记忆向量 · ",a.memory?.indexed||0," / ",a.memory?.total||0),e.default.createElement("small",null,"待补 ",a.memory?.missing||0," 条 · 已过滤 ",a.memory?.filtered||0," 条",a.memory?.dim?" · "+a.memory.dim+" 维":""),e.default.createElement("small",null,"每天本机时间 23:00 检查，每批最多 5 条。客户端没开就跳过当天。"),a.memory?.running&&e.default.createElement("small",null,"正在补齐…"),a.memory?.last?.ended&&e.default.createElement("small",null,"最近一次 · ",za(a.memory.last.ended)," · 成功 ",a.memory.last.added||0," 条 · 失败"," ",a.memory.last.failed||0," 条")),e.default.createElement(oe,null,e.default.createElement(ae,{title:"记忆向量",hintDot:a.memory?.missing>0&&a.memory.provider==="off",k:"memoryVector",options:[["local",a.memory?.local?"本地 BGE · 不出本机":"本地 BGE 未安装 · 仅文字"],["off","仅文字与时间线索"],["shared","使用表情页的向量模型"]],tip:t.memoryVector==="shared"?"如果选择了向量 API，会发送记忆正文和检索词。":"模型不可用时，自动使用原词、关联线索和时间。"}),e.default.createElement(le,{k:"recall",title:"每次最多召回（条）",min:1,max:15,tip:"自动联想会跳过已见内容，明确追问可以再次回忆"}))),e.default.createElement("div",{className:"fm-legend"},e.default.createElement("div",null,e.default.createElement("b",null,"QQ 身份与可见范围"),e.default.createElement("small",null,"私聊留在原会话。群内个人事实可在「来历」中单独公开。旧导入在「往事档案」，采纳片段后才会召回。")),e.default.createElement("div",null,e.default.createElement("b",null,"分清现在和过去"),e.default.createElement("small",null,"改了称呼、住址或喜好，会保留旧说法。问现状沿用更正后的记录，问以前可以找回当时的版本。")),e.default.createElement("div",null,e.default.createElement("b",null,"久远的细节会变淡"),e.default.createElement("small",null,"时间和聊天活跃度共同影响记忆强度。独特的线索可以唤回旧事。归档后不再召回，随时可以恢复。")))):e.default.createElement(e.default.Fragment,null,e.default.createElement(R,{icon:Pa,title:(s==="archive"?"往事档案 · ":"记忆簿 · ")+z.total,extra:e.default.createElement(te,null,
  z.total>z.pageSize&&e.default.createElement(te,null,
    e.default.createElement(A,{icon:ie,title:"上一页",disabled:x===0,onClick:()=>F(x-1)}),
    e.default.createElement("small",{"aria-live":"polite"},x+1," / ",Math.ceil(z.total/z.pageSize)),
    e.default.createElement(A,{icon:re,title:"下一页",disabled:(x+1)*z.pageSize>=z.total,onClick:()=>F(x+1)})),
  e.default.createElement(A,{icon:he,onClick:()=>q({room:m||"public",uid:"",kind:"日常",text:"",pin:!1})},"新增"))},e.default.createElement("div",{className:"fm-filters"},e.default.createElement(_Sel,{"aria-label":"记忆范围",value:m,onChange:n=>{f(n.target.value),F(0),O([]),W(null),j("")}},e.default.createElement("option",{value:""},"所有范围"),E),e.default.createElement(_Sel,{"aria-label":"记忆状态",value:s,onChange:n=>{I(n.target.value),F(0)}},e.default.createElement("option",{value:""},"全部状态"),e.default.createElement("option",{value:"active"},"使用中"),e.default.createElement("option",{value:"past"},"旧说法"),e.default.createElement("option",{value:"review"},"待核对"),e.default.createElement("option",{value:"hidden"},"已归档"),e.default.createElement("option",{value:"archive"},"往事档案")),e.default.createElement("input",{placeholder:"搜索内容、分类或 QQ",value:k,onChange:n=>{S(n.target.value),F(0),W(null)}})),m&&m!=="public"&&k&&e.default.createElement(e.default.Fragment,null,e.default.createElement(te,null,m.includes(":g:")&&e.default.createElement("input",{placeholder:"测试对象 QQ，留空只读群语",value:Q,onChange:n=>{j(n.target.value),W(null)}}),e.default.createElement(A,{icon:ce,onClick:()=>r(async()=>W(await X("recall",{room:m,q:k,uid:Q})))},"测试召回")),V&&e.default.createElement(_o,{hits:V,day:za})),T&&e.default.createElement("div",{className:"pf-edit"},e.default.createElement(oe,null,e.default.createElement(fe,{label:"生效范围"},e.default.createElement(_Sel,{disabled:!!T.id,value:T.room,onChange:n=>J({room:n.target.value,uid:""})},E)),e.default.createElement(fe,{label:"分类"},e.default.createElement("input",{value:T.kind,onChange:n=>J({kind:n.target.value})}))),T.room==="public"?e.default.createElement("small",{className:"pf-warn"},"此条会在所有群聊和私聊召回，请只写公开信息。"):T.room.includes(":g:")&&e.default.createElement("input",{placeholder:"特定 QQ，留空时全群可见",value:T.uid,disabled:!!T.id,onChange:n=>J({uid:n.target.value})}),e.default.createElement("textarea",{placeholder:"想让肥鱼记住什么？",maxLength:300,value:T.text,onChange:n=>J({text:n.target.value})}),e.default.createElement(te,null,e.default.createElement("label",{className:"pf-check"},e.default.createElement("input",{type:"checkbox",checked:!!T.pin,onChange:n=>J({pin:n.target.checked})}),"置顶"),e.default.createElement(A,{kind:"primary",onClick:()=>r(async()=>{await X("note",T),q(null),W(null),l("记忆已保存")})},"保存记忆"),e.default.createElement(A,{kind:"clear",onClick:()=>q(null)},"取消"))),z.items.map(n=>e.default.createElement(Xo,{key:n.id,n,kit:p,edit:q,onChange:id=>{W(null),q(prev=>id&&prev?.id!==id?prev:null)}})),!z.items.length&&e.default.createElement(Fe,null,"这里还没有记忆"),m.includes(":")&&e.default.createElement(e.default.Fragment,null,e.default.createElement(te,null,e.default.createElement(A,{onClick:()=>r(async()=>O(await X("history",{room:m})))},"最近 60 条对话"),e.default.createElement(da,{text:"清除本会话和记忆",doIt:()=>r(async()=>{await X("forgetRoom",{room:m}),f(""),F(0),O([]),W(null)})})),e.default.createElement(MemoryFive,{rows:H,key:m,render:n=>e.default.createElement("p",{key:n.id},e.default.createElement("small",null,Ko(n.ts)," · ",n.mine?"肥鱼":n.nick," · ",n.reason),n.text)})))),c==="记忆簿"&&e.default.createElement(MemoryFive,{card:{icon:$e,title:"相处记录"},rows:a.people,render:n=>e.default.createElement("div",{className:"pf-note",key:n.bot+":"+n.uid},e.default.createElement("span",null,n.nick||"朋友",e.default.createElement("small",null,"QQ ",n.uid," · ",n.turns," 次互动")),e.default.createElement("span",null,"熟悉度 ",Math.round(n.affinity),e.default.createElement("progress",{max:"100",value:Math.max(0,n.affinity)})))},!a.people.length&&e.default.createElement(Fe,null,"和肥鱼交流后，这里会记下熟悉度")))}async function Sr(a){let t;try{t=await createImageBitmap(a);let r=document.createElement("canvas"),l=Math.min(1,156/Math.max(t.width,t.height));r.width=Math.max(1,Math.round(t.width*l)),r.height=Math.max(1,Math.round(t.height*l));let u=r.getContext("2d");return u.fillStyle="#fff",u.fillRect(0,0,r.width,r.height),u.drawImage(t,0,0,r.width,r.height),r.toDataURL("image/jpeg",.8).split(",")[1]}catch{return""}finally{t?.close()}}var _e=new Map;function _a({id:a,full:t=!1}){let[r,l]=(0,e.useState)(t?null:_e.get(a));return(0,e.useEffect)(()=>{let u=!0,c=!t&&_e.get(a);if(l(c||null),!c)return (t?X("image",{id:a,thumb:false}):fishThumb(a)).then(w=>{!t&&w.length<36e4&&(_e.size>=72&&_e.delete(_e.keys().next().value),_e.set(a,w)),u&&l(w)}).catch(()=>{}),()=>{u=!1}},[a,t]),r?e.default.createElement("img",{src:r,loading:"lazy",alt:"表情"}):e.default.createElement(Be,{size:22})}function Xa({label:a,checked:t,set:r,detail:l,disabled:u}){return e.default.createElement("button",{type:"button",className:"pf-toggle",role:"switch","aria-checked":!!t,disabled:u,onClick:()=>r(!t)},e.default.createElement("span",null,a,l&&e.default.createElement("small",null,l)),e.default.createElement("i",null))}function Ha({k:a,label:t,item:r,set:l,area:u=0,tip:_tip,...c}){let w={"aria-label":t,value:r[a]??"",onChange:s=>l({...r,[a]:s.target.value}),...c};return e.default.createElement(fe,{label:t,tip:_tip},u?e.default.createElement("textarea",{rows:u,...w}):e.default.createElement("input",{...w}))}function $o({scope:a,setScope:t,pack:r,choosePack:l,sem:u}){return e.default.createElement(oe,null,e.default.createElement(fe,{label:"处理范围"},e.default.createElement(_Sel,{"aria-label":"处理范围",value:a,onChange:c=>t(c.target.value)},e.default.createElement("option",{value:"missing"},"只补缺失语义"),e.default.createElement("option",{value:"all"},"全部重新标注"))),e.default.createElement(fe,{label:"来源表情包"},e.default.createElement(_Sel,{"aria-label":"来源表情包",value:r,onChange:c=>l(c.target.value)},e.default.createElement("option",{value:""},"所有来源"),u.packs.map(c=>e.default.createElement("option",{key:c.pack,value:c.pack},c.pack," · ",c.n)))))}function vr({sem:a,sync:t,scopeProps:r,draft:l,setDraft:u,onVecSwitch:_onVS}){let{busy:c,models:w,task:s,toast:I,s:g}=ue(),p=l||a.config,_su=q=>u(q&&_cfgDirty(q,a.config)?q:null),m=(q,H)=>_su({...p,[q]:H}),f=c||a.job.active,k=p.provider==="api",S=p.provider==="local",x=p.provider==="off",F=(q,H,O={})=>e.default.createElement(Ha,{label:q,k:H,item:p,set:_su,...O}),_vk=q=>q.provider==="off"?"off":q.provider==="local"?"local":"api:"+(q.base||"").trim()+":"+(q.model||"").trim(),z=async()=>{if(!l)return!1;let _prev=a.config,q=await X("saveSemantic",{config:l});return t(q),u(null),q.config.provider!=="off"&&_vk(_prev)!==_vk(q.config)&&(_onVS?.(),!0)},C=(q,H=!1)=>s(async()=>{await z(),await X("semanticStart",{mode:q,scope:r.scope,pack:r.pack,force:H}),I("已开始，切换页面不影响后台处理")}),T=r.scope!=="missing";return e.default.createElement(e.default.Fragment,null,e.default.createElement(R,{title:"识别与检索",icon:Ve,extra:e.default.createElement("small",null,a.dimension?a.dimension+" 维":"未建立索引")},e.default.createElement(oe,null,e.default.createElement(fe,{label:"图像语义识别模型",tip:p.visionKind==="api"?"兼容 OpenAI 图文聊天，凭据与向量模型分开保存。":"与陪伴对话分开选择，沿用客户端的服务和凭据。"},e.default.createElement(_Sel,{"aria-label":"图像语义识别模型",value:p.visionKind==="api"?"__api__":p.vision,onChange:q=>_su({...p,visionKind:q.target.value==="__api__"?"api":"dsh",vision:q.target.value==="__api__"?"":q.target.value,autoVision:!1})},e.default.createElement("option",{value:""},"跟随 DSH 默认 · ",g.model?.model||"未选定"),w.map(q=>e.default.createElement("option",{key:q.id,value:q.id},q.name,q.vision?" · 可读图":" · 未声明读图")),e.default.createElement("option",{value:"__api__"},"自定义图像 API"))),e.default.createElement(fe,{label:"向量模型",hintDot:x&&a.counts.missingVector>0,tip:S?"仅在使用时启动，空闲 30 秒释放。":k?"兼容 OpenAI embeddings，向量服务只接收文字。":"保留现有标注，可继续按关键词选图。"},e.default.createElement(_Sel,{"aria-label":"向量模型",value:p.provider,onChange:q=>_su({...p,provider:q.target.value})},a.local&&e.default.createElement("option",{value:"local"},"本机 · BGE small 中文 v1.5"),e.default.createElement("option",{value:"api"},"自定义 API"),e.default.createElement("option",{value:"off"},"暂停向量功能")))),p.visionKind==="api"&&e.default.createElement("div",{className:"pf-edit"},F("图像 API Base URL","imageBase",{type:"url",placeholder:"https://api.example.com/v1",autoComplete:"off",spellCheck:!1}),e.default.createElement(oe,null,F("图像 API Key","imageKey",{type:"password",placeholder:a.config.hasImageKey&&p.imageBase===a.config.imageBase?"已保存，留空沿用":"无鉴权服务可留空",autoComplete:"new-password"}),F("图像模型名","imageModel",{placeholder:"填写可读图的模型名"})),a.config.hasImageKey&&e.default.createElement("label",{className:"pf-check"},e.default.createElement("input",{type:"checkbox",checked:!!p.clearImage,onChange:q=>m("clearImage",q.target.checked)}),"清除图像密钥")),k&&e.default.createElement("div",{className:"pf-edit"},F("API Base URL","base",{type:"url",placeholder:"https://api.example.com/v1",autoComplete:"off",spellCheck:!1}),e.default.createElement(oe,null,F("API Key","key",{type:"password",placeholder:a.config.hasKey&&p.base===a.config.base?"已保存，留空沿用":"无鉴权服务可留空",autoComplete:"new-password"}),F("模型名","model",{placeholder:"如 BAAI/bge-m3",spellCheck:!1})),a.config.hasKey&&e.default.createElement("label",{className:"pf-check"},e.default.createElement("input",{type:"checkbox",checked:!!p.clear,onChange:q=>m("clear",q.target.checked)}),"清除原密钥"),e.default.createElement("small",null,"更换服务地址后，旧密钥不会带过去。更换向量模型后请重新补建向量。")),!x&&e.default.createElement(e.default.Fragment,null,e.default.createElement(fe,{label:"选图方式",tip:"混合检索先按向量相似度筛选，再结合名称、标签和梗词排序。请先建立向量。"},e.default.createElement(_Sel,{"aria-label":"选图方式",value:["hybrid","vector","keyword"].includes(p.searchMode)?p.searchMode:p.useSearch?"vector":"keyword",onChange:q=>_su({...p,searchMode:q.target.value})},e.default.createElement("option",{value:"vector"},"向量检索"),e.default.createElement("option",{value:"hybrid"},"关键词 + 向量（推荐）"),e.default.createElement("option",{value:"keyword"},"关键词检索"))),e.default.createElement("div",{className:"pf-vectorOptions"},e.default.createElement(fe,{label:"聊天检索依据"},e.default.createElement(_Sel,{"aria-label":"聊天检索依据",value:p.query,onChange:q=>m("query",q.target.value)},e.default.createElement("option",{value:"intent"},"肥鱼想表达的语气和动作"),e.default.createElement("option",{value:"reply"},"肥鱼准备发送的回复"))),F("每次召回表情数","topK",{type:"number",min:1,max:20,tip:"默认 3 张，避免塞太多表情分散模型注意力。"}),e.default.createElement(FishStickerMatch,{config:p,change:m}))),e.default.createElement(te,null,e.default.createElement(A,{icon:Me,kind:"primary",disabled:f||!l,onClick:()=>s(async()=>{await z(),I("已保存语义设置")})},"保存语义设置"),!x&&e.default.createElement(A,{disabled:f,icon:je,onClick:()=>s(async()=>{await z();let q=await X("vectorTest");I("向量模型可用 · "+q.dimension+" 维")})},l?"保存并测试向量":"测试向量"),l&&e.default.createElement(A,{kind:"clear",onClick:()=>u(null)},"还原"))))}function yr({sem:a}){
 const h=e.default.createElement,{busy:r,task:l,toast:u}=ue(),[s,I]=e.useState(a.config.provider!=="off"),[g,p]=e.useState(null),[copied,setCopied]=e.useState(false),[manual,setManual]=e.useState(""),[current,setCurrent]=e.useState(null),m=e.useRef(),timer=e.useRef()
 const f=current||a.batches[0],missing=Math.max(0,a.counts.total-a.counts.labeled)
 const jobs=current?[current,...a.batches.filter(x=>x.scope!==current.scope&&x.batch!==current.batch)]:a.batches
 const scopeName=x=>x.scope==="missing"?"补缺":"全库"
 e.useEffect(()=>()=>clearTimeout(timer.current),[])
 const copy=scope=>l(async()=>{
   const item=await X("agentExport",{scope})
   setCurrent(item);p(null);setManual("");setCopied(false)
   try{await navigator.clipboard.writeText(item.command)}
   catch{setManual(item.command);u("请选中下方完整指令手动复制");return}
   setCopied(scope);clearTimeout(timer.current);timer.current=setTimeout(()=>setCopied(false),2200)
   u("已复制"+scopeName(item)+"标注指令，共 "+item.total+" 张")
 })
 const S=(x,job=f)=>l(async()=>{let F;if(x){if(x.size>12*1024**2)throw Error("请选择 12 MB 以内的 JSON 文件");F=JSON.parse((await x.text()).replace(/^\uFEFF/,""))}if(x&&!jobs.some(j=>j.batch===F?.batch))throw Error("请选择当前全库或补缺清单对应的结果文件")
 const z=await X("agentImport",{batch:x?F.batch:job.batch,results:F,classify:s});p(z);u(z.updated?"成功写入 "+z.updated+" 条表情语义":"本次未发现新的已填语义，请确认 Agent 已保存 results.json")})
 return h("div",{className:"pf-ag-wrap"},
  h("div",{className:"pf-ag-intro"},h(pe,{size:17}),h("div",null,"把指令发给能读取本机图片、编辑文件的 Agent，等它写好后取回标注。")),
  h("div",{className:"pf-ag-step active"},
   h("div",{className:"pf-ag-hd"},h("span",{className:"pf-ag-num"},"1"),
    h("div",{className:"pf-ag-hd-txt"},h("b",null,"复制标注指令"),h("small",null,"补缺仅处理尚无语义的表情，导入文件名不算标注。两种指令分别保存进度。")),
    h("span",{className:"pf-act-pill"},"共 "+a.counts.total+" 张 · 缺语义 "+missing+" 张")),
   h("div",{className:"pf-ag-bar"},
    h(A,{icon:ke,kind:copied==="all"?"pf-ag-copied":"primary",disabled:r||!a.counts.total,onClick:()=>copy("all")},copied==="all"?"✓ 已复制全库指令":"复制全库标注指令"),
    h(A,{icon:ke,kind:copied==="missing"?"pf-ag-copied":"",disabled:r||!missing,onClick:()=>copy("missing")},copied==="missing"?"✓ 已复制补缺指令":"复制补缺标注指令"),
    !missing&&h("small",null,"暂无缺失语义")),
   manual&&h("textarea",{readOnly:true,value:manual,rows:7,style:{width:"100%"},"aria-label":scopeName(f)+"标注指令",onFocus:x=>x.target.select()})),
  h("div",{className:"pf-ag-step"+(f?"":" dim")},
   h("div",{className:"pf-ag-hd"},h("span",{className:"pf-ag-num"+(g?.updated?" done":"")},g?.updated?"✓":"2"),
    h("div",{className:"pf-ag-hd-txt"},h("b",null,"一键取回语义"),h("small",null,"支持分次取回，自动补建向量仅处理本次写入的表情。"))),
  f?e.default.createElement(e.default.Fragment,null,a.config.provider!=="off"&&e.default.createElement(Xa,{label:"取回后自动补建向量",detail:a.config.provider==="local"?"导入语义后自动用本机 BGE 建向量（每批固定 5 张）。":"导入语义后自动调用向量 API 建向量（每批固定 5 张）。",checked:s,set:I}),e.default.createElement("div",{className:"pf-ag-bar"},jobs.map((job,i)=>h(A,{key:job.batch,icon:ve,kind:i?"":"primary",disabled:r||a.job.active,onClick:()=>S(null,job)},"读取"+scopeName(job)+"结果")),e.default.createElement(A,{icon:ta,disabled:r||a.job.active,onClick:()=>m.current.click()},"手动选择 JSON 文件"),e.default.createElement("input",{hidden:!0,ref:m,type:"file",accept:".json",onChange:x=>{let F=x.target.files[0];x.target.value="",F&&S(F)}})),g&&e.default.createElement("div",{className:"pf-ag-stats"},e.default.createElement("span",{className:"pf-act-pill teal"},"✓ 成功写入 ",g.updated," 条"),g.empty>0&&e.default.createElement("span",{className:"pf-act-pill"},"未填写 ",g.empty," 条（可续写后再读）"),g.changed>0&&e.default.createElement("span",{className:"pf-act-pill amber"},"已手动改动跳过 ",g.changed," 条"),g.invalid>0&&e.default.createElement("span",{className:"pf-act-pill amber"},"格式无效 ",g.invalid," 条"),!!g.errors?.length&&e.default.createElement("small",{style:{width:"100%",color:"#935308"}},g.errors.join(" / "))),e.default.createElement("small",null,"可反复点击取回；留空未写完的条目和导出后你手动改过的表情都不会被覆盖。")):e.default.createElement("div",{className:"pf-ag-empty"},"复制指令后，等 Agent 写好结果再取回。")))}var _RB_MAX=5,_rb={items:[],subs:new Set,refreshSubs:new Set,emit(){let snap=[...this.items];for(let fn of this.subs)fn(snap)},refresh(){for(let fn of this.refreshSubs)fn()},activeCount(){return this.items.filter(x=>x.status==="vision"||x.status==="vector").length},hasActive(id){return this.items.some(x=>x.id===id&&(x.status==="vision"||x.status==="vector"))},dismiss(key){let it=this.items.find(x=>x.key===key);if(!it||it.leaving)return;clearInterval(it._tick),clearTimeout(it._bye),it.leaving=!0,this.emit(),setTimeout(()=>{this.items=this.items.filter(x=>x.key!==key),this.emit()},210)},start(art,feedback,provider,toast){if(this.hasActive(art.id))return toast?.("「"+(art.name||"#"+art.id)+"」正在重建中"),!1;if(this.activeCount()>=_RB_MAX)return toast?.("最多同时进行 "+_RB_MAX+" 个重建任务，请稍候"),!1;this.items=this.items.filter(x=>x.id!==art.id);let item={key:art.id+"-"+Date.now(),id:art.id,name:art.name||"#"+art.id,status:"vision",stage:"视觉识图中…",progress:14,leaving:!1};return this.items=[...this.items,item],item._tick=setInterval(()=>{item.status==="vision"&&item.progress<56?(item.progress=Math.min(56,item.progress+(56-item.progress)*.14+.8),this.emit()):item.status==="vector"&&item.progress<93&&(item.progress=Math.min(93,item.progress+(93-item.progress)*.18+1),this.emit())},300),this.emit(),(async()=>{try{let k=await X("tag",{id:art.id,feedback});await X("editArt",{...art,...k,revision:art.revision,modelLabel:!0}),this.refresh(),provider!=="off"?(item.status="vector",item.stage="生成向量中…",item.progress=Math.max(item.progress,64),this.emit(),await X("vectorOne",{id:art.id}),this.refresh(),item.stage="已读 "+k.frames+" 帧 · 语义与向量已重建"):item.stage="已读 "+k.frames+" 帧 · 语义已重建（向量已暂停）",clearInterval(item._tick),item.status="done",item.progress=100,this.emit(),item._bye=setTimeout(()=>this.dismiss(item.key),2600)}catch(err){clearInterval(item._tick),item.status="error",item.stage=err?.message||"重建失败",item.progress=100,this.emit(),item._bye=setTimeout(()=>this.dismiss(item.key),9e3)}})(),!0}};function _RbDock(){let[items,setItems]=(0,e.useState)(()=>[..._rb.items]),[mini,setMini]=(0,e.useState)(!1);if((0,e.useEffect)(()=>((_rb.subs.add(setItems)),()=>{_rb.subs.delete(setItems)}),[]),!items.length)return null;let running=items.filter(x=>x.status==="vision"||x.status==="vector"),avg=Math.round(items.reduce((s,x)=>s+x.progress,0)/items.length);return e.default.createElement("div",{className:"pf-rb-wrap","aria-live":"polite"},e.default.createElement("div",{className:"pf-rb-dock"+(mini?" mini":"")},e.default.createElement("div",{className:"pf-rb-head"},e.default.createElement("i",{className:"pf-rb-pulse"+(running.length?"":" done")}),e.default.createElement("b",null,"重建语义与向量"),e.default.createElement("span",{className:"pf-rb-count"+(running.length?"":" done")},running.length?"进行中 "+running.length+" / "+_RB_MAX:"已完成"),e.default.createElement("button",{type:"button",className:"pf-rb-toggle",onClick:()=>setMini(v=>!v)},mini?"展开 ▴":"收起 ▾")),mini?e.default.createElement("div",{className:"pf-rb-miniTrack"},e.default.createElement("div",{className:"pf-rb-fill"+(running.length?" busy":" done"),style:{width:avg+"%"}})):e.default.createElement("div",{className:"pf-rb-list"},items.map(it=>{let busy=it.status==="vision"||it.status==="vector";return e.default.createElement("div",{key:it.key,className:"pf-rb-row "+it.status+(it.leaving?" leaving":"")},e.default.createElement("div",{className:"pf-rb-thumb"},e.default.createElement(_a,{id:it.id})),e.default.createElement("div",{className:"pf-rb-main"},e.default.createElement("div",{className:"pf-rb-meta"},e.default.createElement("span",{className:"pf-rb-name",title:it.name},it.name),e.default.createElement("span",{className:"pf-rb-stage",title:it.stage},it.stage),e.default.createElement("span",{className:"pf-rb-pct"},it.status==="done"?"✓":it.status==="error"?"✕":Math.round(it.progress)+"%")),e.default.createElement("div",{className:"pf-rb-track"},e.default.createElement("div",{className:"pf-rb-fill "+it.status+(busy?" busy":""),style:{width:Math.round(it.progress)+"%"}}))),!busy&&e.default.createElement("button",{type:"button",className:"pf-rb-x","aria-label":"关闭进度",onClick:()=>_rb.dismiss(it.key)},e.default.createElement(se,{size:13})))}))))}function _stkPreview(a){if(!a)return"";let raw=String(a.caption||a.name||"未命名表情").replace(/\s+/g," ").trim(),desc=raw;if(desc.length>48){let h=desc.slice(0,48),st=Math.max(h.lastIndexOf("。"),h.lastIndexOf("；"),h.lastIndexOf("！"),h.lastIndexOf("？")),cm=Math.max(h.lastIndexOf("，"),h.lastIndexOf(","));desc=st>=14?h.slice(0,st):cm>=20?h.slice(0,cm):h.replace(/[，,、；;：:\s]+$/,"")}else desc=desc.replace(/[。；;]+$/,"");let seen=new Set,tags=[];for(let p of String(a.tags||"").split(/[,，、;；\s]+/)){let t=p.trim().slice(0,16);if(!t||t.startsWith("category:")||seen.has(t))continue;if(seen.add(t),tags.push(t),tags.length>=5)break}let tg=tags.join("、");const name=String(a.name||"").trim().slice(0,42).replace(/[【】「」]/g,"").replace(/\s+/g," ").trim()
const title=name&&name!=="未命名"?"「"+name+"」":""
const words=String(a.visible_text||"").trim().slice(0,30).replace(/[【】]/g,"").trim()
const body=title&&(!a.caption?.trim()||desc===name)?"":desc
return a.id+" "+title+(a.category?"["+a.category+"]":"")+body+(words&&!desc.includes(words)?" 图中文字「"+words+"」":"")+(tg?" · "+tg:"")}function ArtTagBubbles({value,onChange,disabled}){
 const h=e.default.createElement, [edit,setEdit]=e.useState(null), input=e.useRef(null), composing=e.useRef(false)
 const normalize=values=>[...new Set(values.flatMap(v=>v.split(/[,，、;；\s]+/)).map(v=>v.slice(0,16)).filter(v=>v&&!v.startsWith('category:')))].slice(0,5)
 const words=normalize([value||''])
 const at=edit?.index??words.length
 const write=arr=>onChange(normalize(arr).join(' '))
 function commit(text){
   const next=words.slice()
   next.splice(at,1,text)
   write(next)
   setEdit(null)
 }
 function type(text,ime){
   if(!ime&&!composing.current&&/[,，、;；\s]/.test(text))commit(text)
   else setEdit({index:at,text})
 }
 function start(index){
   setEdit({index,text:words[index]||''})
   requestAnimationFrame(()=>{input.current?.focus();input.current?.select()})
 }
 const entry=h('input',{key:'entry',ref:input,disabled,'aria-label':at<words.length?'编辑标签':'添加标签',
   value:edit?.text??'',placeholder:at<words.length?'编辑':'+ 添加标签',autoComplete:'off',
   onCompositionStart:()=>{composing.current=true},
   onCompositionEnd:ev=>{composing.current=false;type(ev.target.value,false)},
   onChange:ev=>type(ev.target.value,ev.nativeEvent.isComposing),
   onBlur:ev=>{if(edit)commit(ev.target.value)},
   onKeyDown:ev=>{
     if(composing.current||ev.nativeEvent.isComposing||ev.keyCode===229)return
     if(ev.key==='Enter'){ev.preventDefault();commit(ev.currentTarget.value)}
     if(ev.key==='Escape'){ev.preventDefault();ev.stopPropagation();setEdit(null)}
     if(ev.key==='Backspace'&&!ev.currentTarget.value&&at===words.length&&words.length){
       ev.preventDefault();write(words.slice(0,-1));setEdit(null)
     }
   }})
 return h('div',{className:'pf-field'},h('span',null,'标签（动作、情绪、梗意，最多 5 个）'),
  h('div',{className:'fl-chips pf-artTags',role:'group','aria-label':'表情标签',onClick:ev=>{if(ev.target===ev.currentTarget)input.current?.focus()}},
   ...words.map((word,i)=>i===at?entry:h('span',{key:word},
     h('button',{type:'button',disabled,title:'点击修改标签',onClick:()=>start(i)},word),
     h('button',{type:'button',disabled,'aria-label':'删除标签 '+word,onClick:()=>{write(words.filter((_,j)=>j!==i));setEdit(null)}},h(se,{size:12})))),
   at===words.length&&words.length<5?entry:null))
}
function FishLabelOne({art,model,close,blocked}){
 const h=e.default.createElement,[hint,setHint]=e.useState("")
 return h("div",{role:"alertdialog","aria-modal":true,"aria-label":"补语义",className:"pf-act-dialog",onClick:ev=>ev.stopPropagation()},
  h("div",{className:"pf-act-head"},
   h("div",{className:"pf-act-icon"},h(pe,{size:19})),
   h("div",{className:"pf-act-title"},h("b",null,"为这张表情补语义？"),h("small",null,"仅处理当前表情")),
   h("button",{type:"button",className:"pf-act-close","aria-label":"关闭提示",onClick:()=>close()},h(se,{size:16}))),
  h("div",{className:"pf-act-body"},
   h("div",{className:"pf-act-meta"},
    h("div",{className:"pf-act-row"},h("span",null,"当前表情"),h("strong",null,"#"+art.id+" · "+art.name)),
    h("div",{className:"pf-act-row"},h("span",null,"视觉模型"),h("strong",{title:model},model))),
   h("p",{className:"pf-act-note"},"将调用视觉模型读图，可能产生费用。结果会覆盖描述、标签和图中文字，保留名称和手动分类。语义更新后可再补向量。"),
   h("input",{"aria-label":"读图提示",placeholder:"读图提示（可选），例如重点看第二帧",maxLength:300,value:hint,onChange:ev=>setHint(ev.target.value)})),
  h("div",{className:"pf-act-foot"},h("div",{className:"pf-act-actions"},
   h(A,{onClick:()=>close()},"取消"),
   h(A,{kind:"primary",icon:pe,disabled:blocked,onClick:()=>close(()=>art.confirm(hint))},"确认补语义"))))
}
function qr({draft:a,edit:setDraft,sem:r,nav,row,refreshRows,writer,openAction}){
const {busy:l,task:u,toast:c}=ue(),[I,g]=e.useState([]),[p,m]=e.useState(false),f=e.useRef()
const h=e.default.createElement,[state,status]=e.useState("")
const queue=e.useRef({saved:a,next:null,timer:null,running:null}).current
const semanticKeys=["name","caption","visible_text","tags","category"]
const keys=[...semanticKeys,"enabled"]
const suggestion=!a.category&&Object.hasOwn(r.classes,a.auto)?a.auto:""
const differs=(v,x,k)=>k==="enabled"?!!v[k]!==!!x[k]:String(v[k]??"").trim()!==String(x[k]??"").trim()
function t(update){
 const next=typeof update==="function"?update(queue.next||a):update
 setDraft(next)
 queue.next=next
 clearTimeout(queue.timer)
 status("同步中")
 queue.timer=setTimeout(flush,240)
}
function flush(){
 clearTimeout(queue.timer)
 if(queue.running)return queue.running
 if(!queue.next)return Promise.resolve(true)
 queue.running=Promise.resolve().then(async()=>{
  while(queue.next){
   const next=queue.next
   queue.next=null
   if(!keys.some(k=>differs(next,queue.saved,k)))continue
   const patch=Object.fromEntries(keys.map(k=>[k,next[k]]))
   try{
    const res=await X("editArt",{...patch,id:a.id,revision:queue.saved.revision,liveEdit:true})
    if(!res)throw Error("表情已移除")
    const info=res.revision!=null?res:{revision:queue.saved.revision+1}
    queue.saved={...next,...info,...(info.vectorDeferred?{hasVector:0,legacyVector:0}:{})}
    setDraft(old=>old?.id===a.id?{...old,...info}:old)
   }catch(err){
    queue.next??=next
    status("同步失败")
    c("表情 #"+a.id+" 同步失败 · "+err.message)
    return false
   }
  }
  status("已同步")
  refreshRows()
  return true
 }).finally(()=>{queue.running=null})
 return queue.running
}
e.useLayoutEffect(()=>{writer.current=flush;return ()=>{writer.current=null;flush()}},[])
async function turn(step){if(!l&&await flush())nav.go(step)}
const latest=row?.revision>=queue.saved.revision?row:queue.saved
const changed=semanticKeys.some(k=>differs(a,latest,k))
const hasMeaning=!!(a.category?.trim()||a.caption?.trim()||a.tags?.trim()||a.visible_text?.trim()||(a.name?.trim()&&a.name.trim()!=="未命名"&&(latest.semanticSource||differs(a,latest,"name"))))
const vectorStatus=!hasMeaning?"缺语义":changed?"语义已改 · 向量待重建":latest.legacyVector?"旧向量未含名称 · 待重建":latest.hasVector&&!latest.vectorDeferred?"向量已就绪":"向量待重建"
const ready=vectorStatus==="向量已就绪"
async function prepare(labelOne){
 if(!await flush()||!f.current)return
 const target={id:a.id,name:a.name.trim()||"未命名",revision:queue.saved.revision}
 if(!labelOne)return openAction(target)
 openAction({...target,labelOne:true,confirm:feedback=>u(async()=>{
   if(!f.current||!await flush()||target.revision!==queue.saved.revision)return c("表情已变更，请重新确认")
   const {frames,...data}=await X("tag",{id:a.id,feedback})
   const info=await X("editArt",{id:a.id,...data,revision:target.revision,modelLabel:true,liveEdit:true})
   if(!info)throw Error("表情已移除")
   queue.saved={...queue.saved,...data,...info,...(info.vectorDeferred?{hasVector:0,legacyVector:0}:{})}
   if(f.current){
     setDraft(old=>old?.id===a.id?{...old,...data,...info}:old)
     status("已同步")
     refreshRows()
   }
   c("已读 "+frames+" 帧，语义已保存")
 })})
}
const field=(label,k,maxLength,area=0)=>h(Ha,{label,k,item:a,set:t,maxLength,area,disabled:l})
const button=(title,onClick,disabled=false,icon,kind='')=>h(A,{onClick,disabled:l||disabled,icon,kind},title)
async function closeArtEditor(){
  if(!await flush())return
  const panel=f.current
  if(!panel || panel.inert) return
  if(!matchMedia('(prefers-reduced-motion: reduce)').matches){
    panel.inert=true
    const height=panel.offsetHeight
    Object.assign(panel.style,{overflow:'hidden',minHeight:'0',alignContent:'start'})
    await panel.animate([
      {height:height+'px',opacity:getComputedStyle(panel).opacity},
      {height:'0px',paddingBlock:'0px',borderBlockWidth:'0px',opacity:0,translate:'0 -6px'}
    ],{duration:190,easing:'cubic-bezier(.22,.68,.3,1)',fill:'forwards'}).finished.catch(()=>{})
  }
  if(f.current===panel) t(null)
}

e.useEffect(()=>{
 let active=true
 X("sources",{id:a.id}).then(rows=>{if(active)g(rows)}).catch(err=>c(err.message))
 f.current?.scrollIntoView({block:"nearest"})
 return ()=>{active=false}
},[a.id,a.packList])
return h("div",{ref:f,className:"pf-edit pf-artEditor"},
 h("div",{className:"pf-between"},
  h(te,null,h(A,{icon:FishArtBack,kind:"pf-art-back",disabled:l,title:"返回表情库","aria-label":"返回表情库",onClick:closeArtEditor}),h("b",null,a.semanticSource||"待标注"," · #",a.id,state?" · "+state:"",state==="同步失败"&&button("重试",flush))),
  h(te,null,button("上一张",()=>turn(-1),nav.index<=0,ie),
   h("small",{style:{fontVariantNumeric:"tabular-nums"}},nav.index+1," / ",nav.count),
   button("下一张",()=>turn(1),nav.index>=nav.count-1,re))),
 h("div",{className:"pf-artEdit"},
  h("button",{type:"button",className:"pf-fullImage "+(p?"large":""),onClick:()=>m(!p),title:"切换大图"},h(_a,{id:a.id,full:true})),
  h("div",null,
   h("div",{className:"pf-artPair"},field("名称","name",42),field("图中文字（可选）","visible_text",80)),
   h(ArtTagBubbles,{value:a.tags,disabled:l,onChange:tags=>t(old=>({...old,tags}))}),
   field("表情描述（可选，建议 15～35 字）","caption",160,2))),
 h("div",{className:"pf-artPair"},
  ...a.packList.map(from=>h(fe,{key:from,label:a.packList.length>1?"移动来源 · "+from:"移动来源"},
   h(_Sel,{"aria-label":"移动来源 "+from,value:from,disabled:l,onChange:ev=>{
    const pack=ev.target.value
    u(async()=>{
      await X("moveArt",{id:a.id,from,pack})
      setDraft(old=>old?.id===a.id?{...old,packList:[...new Set(old.packList.map(x=>x===from?pack:x))]}:old)
      c("已移至 "+pack)
    })
   }},r.packs.map(x=>h("option",{key:x.pack,value:x.pack},x.pack))))),
  h(fe,{label:"表情分类（可选，不建议强行归类）"},h(_Sel,{"aria-label":"手动指定分类",value:a.category||"",disabled:l,onChange:k=>{const category=k.target.value;t(old=>({...old,category}))}},
   suggestion&&h("option",{value:suggestion},"建议分类 · "+suggestion),
   h("option",{value:""},"待分类"),
   Object.keys(r.classes).filter(k=>k!==suggestion).map(k=>h("option",{key:k,value:k},k))))),
 h("small",{className:"pf-artMeta"},I.map(k=>k.pack+(k.folder?" / "+k.folder:"")).join("、")||a.packList.join("、"),"　·　发过 ",a.uses," 次"),
 h("div",{className:"pf-ag-intro",style:{padding:"6px 10px",fontSize:"12px",alignItems:"center"}},
  h("strong",{style:{whiteSpace:"nowrap"}},"模型所见"),h("span",{style:{overflowWrap:"anywhere"}},_stkPreview(a))),
 h("div",{className:"pf-art-tools"},
  h("label",{className:"pf-check"},h("input",{type:"checkbox",disabled:l,checked:!!a.enabled,onChange:k=>t(old=>({...old,enabled:k.target.checked}))}),"启用"),
  h("div",{className:"pf-art-actions"},
    h("small",{role:"status",className:ready?"ready":""},!hasMeaning?"请先补语义":vectorStatus),
    button("补语义",()=>prepare(true),r.job.active,pe),
    h(A,{icon:Ve,disabled:l||r.job.active||!hasMeaning||ready,title:!hasMeaning?"请先填写名称、标签、描述或图中文字":ready?"向量已就绪":"仅重建当前表情的向量",onClick:()=>prepare(false)},"补向量")),
  h(da,{text:"移除",doIt:()=>u(async()=>{if(!await flush())return;await X("removeArt",{id:a.id});_e.delete(a.id);nav.removed()})})))
}
function artNavigation(order,rows,filtered,current,pageSize,setPage,edit,setRows){
 const byId=new Map(rows.map(x=>[x.id,x]))
 const ids=order.filter(id=>byId.has(id)||id===current)
 const index=ids.indexOf(current)
 return {index,count:ids.length,removed(){
   const target=byId.get(ids[index+1]??ids[index-1])
   setRows(list=>list.filter(x=>x.id!==current))
   if(!target||index<0)return edit(null)
   const pos=filtered.filter(x=>x.id!==current).findIndex(x=>x.id===target.id)
   if(pos>=0)setPage(Math.floor(pos/pageSize))
   edit(target)
 },go(step){
   const target=byId.get(ids[index+step])
   if(!target||index<0)return
   const pos=filtered.findIndex(x=>x.id===target.id)
   if(pos>=0)setPage(Math.floor(pos/pageSize))
   edit(target)
 }}
}
var FishZip=(()=>{var ns=Object.defineProperty;var L_=Object.getOwnPropertyDescriptor;var P_=Object.getOwnPropertyNames;var y_=Object.prototype.hasOwnProperty;var ct=(t,e,n)=>()=>{if(n)throw n[0];try{return t&&(e=t(t=0)),e}catch(r){throw n=[r],r}};var Mc=(t,e)=>{for(var n in e)ns(t,n,{get:e[n],enumerable:!0})},C_=(t,e,n,r)=>{if(e&&typeof e=="object"||typeof e=="function")for(let i of P_(e))!y_.call(t,i)&&i!==n&&ns(t,i,{get:()=>e[i],enumerable:!(r=L_(e,i))||r.enumerable});return t};var F_=t=>C_(ns({},"__esModule",{value:!0}),t);var lr,be,O,Ze,Sn,mn,Te,ze,Ut,st,fr,ne,xc,rs,j,di,is,Hc,Bc,It=ct(()=>{lr=new Date(2107,11,31,23,59,58),be=new Date(1980,0,1),O=void 0,Ze=1/0,Sn="Local file header not found",mn="Overlapping entry found",Te="Zip64 extra field not found",ze="Encryption method not supported",Ut="undefined",st="function",fr="object",ne="string",xc="number",rs="boolean",j=new Uint8Array,di=Symbol.asyncDispose||Symbol(),is=Symbol(),Hc=/(^|[\\/])\.\.([\\/]|$)/,Bc=/^[a-zA-Z]:/});function je(t){if(t&&typeof t!=st)throw new Error(TE);return t}function OE(t){if(t&&(typeof t!=fr||Array.isArray(t)))throw new Error(AE);return t}function Tr(t){if(t&&(typeof t.addEventListener!=st||typeof t.aborted!=rs||!t.aborted&&typeof t.removeEventListener!=st))throw new Error(dE);return t||O}function Pt(t){if(t&&t.aborted)throw t.reason===O?new DOMException(IE,b_):t.reason}function gi(t,e){if(t&&typeof t!=ne||e&&!(e instanceof Uint8Array))throw new Error(fs)}function dr(t){if(t!==O&&typeof t!=rs&&t!==hi)throw new Error(RE);return t}function Rr(t,e,n){if(!Number.isInteger(t)||t<0||t>e)throw new Error(n)}function Me(t,e,n){t!==O&&Rr(t,e,n)}function Re(t){return typeof t==ne&&t.trim()?Number(t):t}var Yc,vc,Gc,kc,Vc,Ri,Ai,ur,We,Xc,Zc,zc,os,Wc,Kc,jc,qc,Jc,Ii,Oi,Ni,Qc,$c,tE,eE,Si,nE,rE,iE,ss,as,oE,sE,_r,Ke,aE,cE,EE,cs,lE,fE,Es,uE,_E,ls,mi,Di,Ue,wi,de,hi,TE,dE,fs,RE,AE,IE,b_,Ar=ct(()=>{It();Yc="filenameEncoding",vc="commentEncoding",Gc="decodeText",kc="extractPrependedData",Vc="extractAppendedData",Ri="password",Ai="rawPassword",ur="passThrough",We="signal",Xc="checkPasswordOnly",Zc="checkOverlappingEntryOnly",zc="checkOverlappingEntry",os="checkAmbiguity",Wc="checkLocalDirectory",Kc="checkLocalFilename",jc="checkSignature",qc="checkCrc32",Jc="checkAuthenticationCode",Ii="useWebWorkers",Oi="useCompressionStream",Ni="preventClose",Qc="encryptionStrength",$c="extendedTimestamp",tE="ntfsTimestamp",eE="keepOrder",Si="level",nE="bufferedWrite",rE="createTempStream",iE="dataDescriptorSignature",ss="useUnicodeFileNames",as="dataDescriptor",oE="supportZip64SplitFile",sE="encodeText",_r="offset",Ke="usdz",aE="unixExtraFieldType",cE="localExtraField",EE="centralExtraField",cs="strictness",lE="filenameValidation",fE="normalizeFilename",Es="maxAppendedDataSize",uE="decryptCentralDirectory",_E="signCentralDirectory",ls="entry",mi="filename",Di="comment",Ue="strict",wi="balanced",de="tolerant",hi="compressed",TE="Invalid option (must be a function)",dE="Invalid signal (must be an AbortSignal instance)",fs="Invalid password (password must be a string, rawPassword must be a Uint8Array)",RE="Invalid passThrough option (must be a boolean or 'compressed')",AE="Invalid readerOptions (must be an object)",IE="The operation was aborted",b_="AbortError"});function Ae(){return FE}function Ir(t){return us(t.chunkSize)}function us(t){return t=Re(t),Number.isInteger(t)&&t>=SE?Math.max(t,U_):NE}function H_(t){let e={};for(let n of x_){let r=t[n];r!==O&&(e[n]=B_(n,r))}return e}function B_(t,e){if(yE.includes(t)){if(e=Re(e),t==pE&&(!Number.isInteger(e)||e<SE))throw new Error(mE)}else if(CE.includes(t))je(e);else if(t==LE){if(e&&typeof e!=ne)throw new Error(DE)}else if(PE.includes(t)&&e&&typeof e!=ne&&typeof e!=st)throw new Error(wE);return e}function Y_(t){t=t||{};let{CompressionStreamZlib:e,DecompressionStreamZlib:n}=t;if(e===O&&n===O)return t;let r=Object.assign({},t);return r.CompressionStreamFallback===O&&(r.CompressionStreamFallback=e),r.DecompressionStreamFallback===O&&(r.DecompressionStreamFallback=n),r}function pi(t){let e=H_(Y_(t));Object.assign(gE,e),Object.assign(FE,e)}var NE,U_,SE,mE,DE,wE,hE,gE,pE,LE,PE,M_,yE,CE,x_,FE,Ie=ct(()=>{It();Ar();NE=256*1024,U_=64,SE=1,mE="Invalid maxWorkers (must be an integer greater than 0)",DE="Invalid baseURI (must be a string)",wE="Invalid URI (must be a string or a function returning a string)",hE=2;try{typeof navigator!=Ut&&navigator.hardwareConcurrency&&(hE=navigator.hardwareConcurrency)}catch{}gE={workerURI:"./core/web-worker-wasm.js",wasmURI:"./core/streams/zlib-wasm/zlib-streams.wasm",chunkSize:NE,maxWorkers:hE,terminateWorkerTimeout:5e3,workerStarvationTimeout:5e3,workerStartupTimeout:5e3,useWebWorkers:!0,useCompressionStream:!0,CompressionStream:typeof CompressionStream!=Ut&&CompressionStream,DecompressionStream:typeof DecompressionStream!=Ut&&DecompressionStream},pE="maxWorkers",LE="baseURI",PE=["wasmURI","workerURI"],M_=["useCompressionStream","useWebWorkers"],yE=["chunkSize",pE,"terminateWorkerTimeout","workerStarvationTimeout","workerStartupTimeout"],CE=["createWorker","CompressionStream","DecompressionStream","CompressionStreamFallback","DecompressionStreamFallback"],x_=[LE,...PE,...M_,...yE,...CE],FE={...gE}});function vt(t,e){let n=new Uint8Array(t.length+e.length);return n.set(t),n.set(e,t.length),n}function _s(t){return t.byteOffset||t.byteLength!=t.buffer.byteLength?new Uint8Array(t):t}function G(t){return new DataView(t.buffer,t.byteOffset,t.byteLength)}var qe=ct(()=>{});function gt(t){return!!t&&typeof t=="object"}var Dn=ct(()=>{});var Or,bE,v_,G_,k_,V_,X_,Z_,z_,$t,Nr=ct(()=>{Or=[[],[],[],[],[],[],[],[]];for(let t=0;t<256;t++){let e=t;for(let n=0;n<8;n++)e=e&1?e>>>1^3988292384:e>>>1;Or[0][t]=e}for(let t=0;t<256;t++)for(let e=1;e<8;e++){let n=Or[e-1][t];Or[e][t]=n>>>8^Or[0][n&255]}[bE,v_,G_,k_,V_,X_,Z_,z_]=Or,$t=class{constructor(e){this.crc=e||-1}append(e){let n=this.crc|0,r=e.length|0,i=0;if(r>=8&&e.buffer){let o=new DataView(e.buffer,e.byteOffset,r),s=r-8;for(;i<=s;i+=8){let a=n^o.getInt32(i,!0),c=o.getInt32(i+4,!0);n=z_[a&255]^Z_[a>>>8&255]^X_[a>>>16&255]^V_[a>>>24&255]^k_[c&255]^G_[c>>>8&255]^v_[c>>>16&255]^bE[c>>>24&255]}}for(;i<r;i++)n=n>>>8^bE[(n^e[i])&255];this.crc=n}get(){return~this.crc}}});var Sr,UE=ct(()=>{Nr();Sr=class extends TransformStream{constructor(){let e,n=new $t;super({transform(r,i){n.append(r),i.enqueue(r)},flush(){let r=new Uint8Array(4);new DataView(r.buffer).setUint32(0,n.get()),e.value=r}}),e=this}}});function xe(t){if(typeof TextEncoder==Ut){t=unescape(encodeURIComponent(t));let e=new Uint8Array(t.length);for(let n=0;n<e.length;n++)e[n]=t.charCodeAt(n);return e}else return new TextEncoder().encode(t)}var Li=ct(()=>{It()});function BE(t,e){Q_();let n=new Int32Array(60),r=$_(t,n),i=new Int32Array(16/4),o=vE(e),s=0,a=0,c=0,u=0;return{process(l,E){E&&o.update(l,0,l.length),A(l),E||o.update(l,0,l.length)},digest(){return o.digest()}};function A(l){let E=new DataView(l.buffer,l.byteOffset,l.byteLength),R=l.length,_=0;for(;_+16<=R;_+=16)I(),E.setInt32(_,E.getInt32(_)^i[0]),E.setInt32(_+4,E.getInt32(_+4)^i[1]),E.setInt32(_+8,E.getInt32(_+8)^i[2]),E.setInt32(_+12,E.getInt32(_+12)^i[3]);if(_<R){I();for(let T=0;_<R;_++,T++)l[_]^=i[T>>2]>>>24-8*(T&3)}}function I(){s=s+1|0,s||(a=a+1|0,a||(c=c+1|0,c||(u=u+1|0)));let l=Pi(s)^n[0],E=Pi(a)^n[1],R=Pi(c)^n[2],_=Pi(u)^n[3],T=b[l>>>24]^U[E>>>16&255]^M[R>>>8&255]^x[_&255]^n[4],f=b[E>>>24]^U[R>>>16&255]^M[_>>>8&255]^x[l&255]^n[5],d=b[R>>>24]^U[_>>>16&255]^M[l>>>8&255]^x[E&255]^n[6],N=b[_>>>24]^U[l>>>16&255]^M[E>>>8&255]^x[R&255]^n[7];l=b[T>>>24]^U[f>>>16&255]^M[d>>>8&255]^x[N&255]^n[8],E=b[f>>>24]^U[d>>>16&255]^M[N>>>8&255]^x[T&255]^n[9],R=b[d>>>24]^U[N>>>16&255]^M[T>>>8&255]^x[f&255]^n[10],_=b[N>>>24]^U[T>>>16&255]^M[f>>>8&255]^x[d&255]^n[11],T=b[l>>>24]^U[E>>>16&255]^M[R>>>8&255]^x[_&255]^n[12],f=b[E>>>24]^U[R>>>16&255]^M[_>>>8&255]^x[l&255]^n[13],d=b[R>>>24]^U[_>>>16&255]^M[l>>>8&255]^x[E&255]^n[14],N=b[_>>>24]^U[l>>>16&255]^M[E>>>8&255]^x[R&255]^n[15],l=b[T>>>24]^U[f>>>16&255]^M[d>>>8&255]^x[N&255]^n[16],E=b[f>>>24]^U[d>>>16&255]^M[N>>>8&255]^x[T&255]^n[17],R=b[d>>>24]^U[N>>>16&255]^M[T>>>8&255]^x[f&255]^n[18],_=b[N>>>24]^U[T>>>16&255]^M[f>>>8&255]^x[d&255]^n[19],T=b[l>>>24]^U[E>>>16&255]^M[R>>>8&255]^x[_&255]^n[20],f=b[E>>>24]^U[R>>>16&255]^M[_>>>8&255]^x[l&255]^n[21],d=b[R>>>24]^U[_>>>16&255]^M[l>>>8&255]^x[E&255]^n[22],N=b[_>>>24]^U[l>>>16&255]^M[E>>>8&255]^x[R&255]^n[23],l=b[T>>>24]^U[f>>>16&255]^M[d>>>8&255]^x[N&255]^n[24],E=b[f>>>24]^U[d>>>16&255]^M[N>>>8&255]^x[T&255]^n[25],R=b[d>>>24]^U[N>>>16&255]^M[T>>>8&255]^x[f&255]^n[26],_=b[N>>>24]^U[T>>>16&255]^M[f>>>8&255]^x[d&255]^n[27],T=b[l>>>24]^U[E>>>16&255]^M[R>>>8&255]^x[_&255]^n[28],f=b[E>>>24]^U[R>>>16&255]^M[_>>>8&255]^x[l&255]^n[29],d=b[R>>>24]^U[_>>>16&255]^M[l>>>8&255]^x[E&255]^n[30],N=b[_>>>24]^U[l>>>16&255]^M[E>>>8&255]^x[R&255]^n[31],l=b[T>>>24]^U[f>>>16&255]^M[d>>>8&255]^x[N&255]^n[32],E=b[f>>>24]^U[d>>>16&255]^M[N>>>8&255]^x[T&255]^n[33],R=b[d>>>24]^U[N>>>16&255]^M[T>>>8&255]^x[f&255]^n[34],_=b[N>>>24]^U[T>>>16&255]^M[f>>>8&255]^x[d&255]^n[35],T=b[l>>>24]^U[E>>>16&255]^M[R>>>8&255]^x[_&255]^n[36],f=b[E>>>24]^U[R>>>16&255]^M[_>>>8&255]^x[l&255]^n[37],d=b[R>>>24]^U[_>>>16&255]^M[l>>>8&255]^x[E&255]^n[38],N=b[_>>>24]^U[l>>>16&255]^M[E>>>8&255]^x[R&255]^n[39];let S=40;r>10&&(l=b[T>>>24]^U[f>>>16&255]^M[d>>>8&255]^x[N&255]^n[40],E=b[f>>>24]^U[d>>>16&255]^M[N>>>8&255]^x[T&255]^n[41],R=b[d>>>24]^U[N>>>16&255]^M[T>>>8&255]^x[f&255]^n[42],_=b[N>>>24]^U[T>>>16&255]^M[f>>>8&255]^x[d&255]^n[43],T=b[l>>>24]^U[E>>>16&255]^M[R>>>8&255]^x[_&255]^n[44],f=b[E>>>24]^U[R>>>16&255]^M[_>>>8&255]^x[l&255]^n[45],d=b[R>>>24]^U[_>>>16&255]^M[l>>>8&255]^x[E&255]^n[46],N=b[_>>>24]^U[l>>>16&255]^M[E>>>8&255]^x[R&255]^n[47],S=48),r>12&&(l=b[T>>>24]^U[f>>>16&255]^M[d>>>8&255]^x[N&255]^n[48],E=b[f>>>24]^U[d>>>16&255]^M[N>>>8&255]^x[T&255]^n[49],R=b[d>>>24]^U[N>>>16&255]^M[T>>>8&255]^x[f&255]^n[50],_=b[N>>>24]^U[T>>>16&255]^M[f>>>8&255]^x[d&255]^n[51],T=b[l>>>24]^U[E>>>16&255]^M[R>>>8&255]^x[_&255]^n[52],f=b[E>>>24]^U[R>>>16&255]^M[_>>>8&255]^x[l&255]^n[53],d=b[R>>>24]^U[_>>>16&255]^M[l>>>8&255]^x[E&255]^n[54],N=b[_>>>24]^U[l>>>16&255]^M[E>>>8&255]^x[R&255]^n[55],S=56),i[0]=(lt[T>>>24]<<24|lt[f>>>16&255]<<16|lt[d>>>8&255]<<8|lt[N&255])^n[S],i[1]=(lt[f>>>24]<<24|lt[d>>>16&255]<<16|lt[N>>>8&255]<<8|lt[T&255])^n[S+1],i[2]=(lt[d>>>24]<<24|lt[N>>>16&255]<<16|lt[T>>>8&255]<<8|lt[f&255])^n[S+2],i[3]=(lt[N>>>24]<<24|lt[T>>>16&255]<<16|lt[f>>>8&255]<<8|lt[d&255])^n[S+3]}}function YE(t,e,n,r){let i=vE(t),o=new Uint8Array(r),s=new Uint8Array(e.length+4),a=new DataView(s.buffer);s.set(e);for(let c=1,u=0;u<r;c++,u+=20){a.setUint32(e.length,c),i.update(s,0,s.length);let A=i.digest(),I=A.slice();for(let l=1;l<n;l++){i.update(A,0,20),A=i.digest();for(let E=0;E<20;E++)I[E]^=A[E]}o.set(I.subarray(0,Math.min(20,r-u)),u)}return o}function vE(t){let e=J_(),n=new Uint8Array(64),r=new Uint8Array(64);t.length>64&&(e.update(t,0,t.length),t=e.digest());for(let i=0;i<64;i++){let o=i<t.length?t[i]:0;n[i]=o^j_,r[i]=o^q_}return e.update(n,0,64),{update(i,o,s){e.update(i,o,s)},digest(){let i=e.digest();e.update(r,0,64),e.update(i,0,20);let o=e.digest();return e.update(n,0,64),o}}}function J_(){let t=new Int32Array(ME),e=new Int32Array(16),n=new Uint8Array(64),r=new DataView(n.buffer),i=new Uint8Array(8),o=0,s=0;return{update:a,digest:c};function a(A,I,l){let E=I+l;if(s+=l,o){for(;I<E&&o<64;)n[o++]=A[I++];o==64&&(u(r,0),o=0)}if(I+64<=E){let R=new DataView(A.buffer,A.byteOffset,A.byteLength);for(;I+64<=E;I+=64)u(R,I)}for(;I<E;)n[o++]=A[I++]}function c(){let A=s*8,I=Math.floor(A/4294967296),l=A>>>0;for(a(W_,0,1);o!=56;)a(K_,0,1);i[0]=I>>>24,i[1]=I>>>16,i[2]=I>>>8,i[3]=I,i[4]=l>>>24,i[5]=l>>>16,i[6]=l>>>8,i[7]=l,a(i,0,8);let E=new Uint8Array(20),R=new DataView(E.buffer);for(let _=0;_<t.length;_++)R.setInt32(4*_,t[_]);return t.set(ME),o=0,s=0,E}function u(A,I){for(let d=0;d<16;d++)e[d]=A.getInt32(I+4*d);let l=t[0],E=t[1],R=t[2],_=t[3],T=t[4],f;for(let d=0;d<15;d+=5)T=(l<<5|l>>>27)+((R^_)&E^_)+T+1518500249+e[d]|0,E=E<<30|E>>>2,_=(T<<5|T>>>27)+((E^R)&l^R)+_+1518500249+e[d+1]|0,l=l<<30|l>>>2,R=(_<<5|_>>>27)+((l^E)&T^E)+R+1518500249+e[d+2]|0,T=T<<30|T>>>2,E=(R<<5|R>>>27)+((T^l)&_^l)+E+1518500249+e[d+3]|0,_=_<<30|_>>>2,l=(E<<5|E>>>27)+((_^T)&R^T)+l+1518500249+e[d+4]|0,R=R<<30|R>>>2;T=(l<<5|l>>>27)+((R^_)&E^_)+T+1518500249+e[15]|0,E=E<<30|E>>>2,f=e[13]^e[8]^e[2]^e[0],f=f<<1|f>>>31,e[0]=f,_=(T<<5|T>>>27)+((E^R)&l^R)+_+1518500249+f|0,l=l<<30|l>>>2,f=e[14]^e[9]^e[3]^e[1],f=f<<1|f>>>31,e[1]=f,R=(_<<5|_>>>27)+((l^E)&T^E)+R+1518500249+f|0,T=T<<30|T>>>2,f=e[15]^e[10]^e[4]^e[2],f=f<<1|f>>>31,e[2]=f,E=(R<<5|R>>>27)+((T^l)&_^l)+E+1518500249+f|0,_=_<<30|_>>>2,f=e[0]^e[11]^e[5]^e[3],f=f<<1|f>>>31,e[3]=f,l=(E<<5|E>>>27)+((_^T)&R^T)+l+1518500249+f|0,R=R<<30|R>>>2;for(let d=20;d<40;d+=5)f=e[d-3&15]^e[d-8&15]^e[d-14&15]^e[d&15],f=f<<1|f>>>31,e[d&15]=f,T=(l<<5|l>>>27)+(E^R^_)+T+1859775393+f|0,E=E<<30|E>>>2,f=e[d-2&15]^e[d-7&15]^e[d-13&15]^e[d+1&15],f=f<<1|f>>>31,e[d+1&15]=f,_=(T<<5|T>>>27)+(l^E^R)+_+1859775393+f|0,l=l<<30|l>>>2,f=e[d-1&15]^e[d-6&15]^e[d-12&15]^e[d+2&15],f=f<<1|f>>>31,e[d+2&15]=f,R=(_<<5|_>>>27)+(T^l^E)+R+1859775393+f|0,T=T<<30|T>>>2,f=e[d&15]^e[d-5&15]^e[d-11&15]^e[d+3&15],f=f<<1|f>>>31,e[d+3&15]=f,E=(R<<5|R>>>27)+(_^T^l)+E+1859775393+f|0,_=_<<30|_>>>2,f=e[d+1&15]^e[d-4&15]^e[d-10&15]^e[d+4&15],f=f<<1|f>>>31,e[d+4&15]=f,l=(E<<5|E>>>27)+(R^_^T)+l+1859775393+f|0,R=R<<30|R>>>2;for(let d=40;d<60;d+=5)f=e[d-3&15]^e[d-8&15]^e[d-14&15]^e[d&15],f=f<<1|f>>>31,e[d&15]=f,T=(l<<5|l>>>27)+(E&R|(E|R)&_)+T+2400959708+f|0,E=E<<30|E>>>2,f=e[d-2&15]^e[d-7&15]^e[d-13&15]^e[d+1&15],f=f<<1|f>>>31,e[d+1&15]=f,_=(T<<5|T>>>27)+(l&E|(l|E)&R)+_+2400959708+f|0,l=l<<30|l>>>2,f=e[d-1&15]^e[d-6&15]^e[d-12&15]^e[d+2&15],f=f<<1|f>>>31,e[d+2&15]=f,R=(_<<5|_>>>27)+(T&l|(T|l)&E)+R+2400959708+f|0,T=T<<30|T>>>2,f=e[d&15]^e[d-5&15]^e[d-11&15]^e[d+3&15],f=f<<1|f>>>31,e[d+3&15]=f,E=(R<<5|R>>>27)+(_&T|(_|T)&l)+E+2400959708+f|0,_=_<<30|_>>>2,f=e[d+1&15]^e[d-4&15]^e[d-10&15]^e[d+4&15],f=f<<1|f>>>31,e[d+4&15]=f,l=(E<<5|E>>>27)+(R&_|(R|_)&T)+l+2400959708+f|0,R=R<<30|R>>>2;for(let d=60;d<80;d+=5)f=e[d-3&15]^e[d-8&15]^e[d-14&15]^e[d&15],f=f<<1|f>>>31,e[d&15]=f,T=(l<<5|l>>>27)+(E^R^_)+T+3395469782+f|0,E=E<<30|E>>>2,f=e[d-2&15]^e[d-7&15]^e[d-13&15]^e[d+1&15],f=f<<1|f>>>31,e[d+1&15]=f,_=(T<<5|T>>>27)+(l^E^R)+_+3395469782+f|0,l=l<<30|l>>>2,f=e[d-1&15]^e[d-6&15]^e[d-12&15]^e[d+2&15],f=f<<1|f>>>31,e[d+2&15]=f,R=(_<<5|_>>>27)+(T^l^E)+R+3395469782+f|0,T=T<<30|T>>>2,f=e[d&15]^e[d-5&15]^e[d-11&15]^e[d+3&15],f=f<<1|f>>>31,e[d+3&15]=f,E=(R<<5|R>>>27)+(_^T^l)+E+3395469782+f|0,_=_<<30|_>>>2,f=e[d+1&15]^e[d-4&15]^e[d-10&15]^e[d+4&15],f=f<<1|f>>>31,e[d+4&15]=f,l=(E<<5|E>>>27)+(R^_^T)+l+3395469782+f|0,R=R<<30|R>>>2;t[0]=t[0]+l|0,t[1]=t[1]+E|0,t[2]=t[2]+R|0,t[3]=t[3]+_|0,t[4]=t[4]+T|0}}function Q_(){if(!xE){let t=1,e=1;do t=(t^t<<1^(t&128?27:0))&255,e=(e^e<<1)&255,e=(e^e<<2)&255,e=(e^e<<4)&255,e&128&&(e^=9),lt[t]=(e^(e<<1|e>>7)^(e<<2|e>>6)^(e<<3|e>>5)^(e<<4|e>>4)^99)&255;while(t!=1);lt[0]=99;for(let n=0;n<256;n++){let r=lt[n],i=GE(r),o=i<<24|r<<16|r<<8|i^r;b[n]=o,U[n]=o>>>8|o<<24,M[n]=o>>>16|o<<16,x[n]=o>>>24|o<<8}xE=!0}}function $_(t,e){let n=t.length>>2,r=n+6,i=4*(r+1),o=1;for(let s=0;s<n;s++)e[s]=t[4*s]<<24|t[4*s+1]<<16|t[4*s+2]<<8|t[4*s+3];for(let s=n;s<i;s++){let a=e[s-1];s%n==0?(a=HE(a<<8|a>>>24)^o<<24,o=GE(o)):n>6&&s%n==4&&(a=HE(a)),e[s]=e[s-n]^a}return r}function HE(t){return lt[t>>>24]<<24|lt[t>>>16&255]<<16|lt[t>>>8&255]<<8|lt[t&255]}function Pi(t){return t<<24|(t&65280)<<8|t>>>8&65280|t>>>24}function GE(t){return(t<<1^(t>>7)*27)&255}var W_,K_,ME,j_,q_,lt,b,U,M,x,xE,kE=ct(()=>{W_=new Uint8Array([128]),K_=new Uint8Array(1),ME=new Int32Array([1732584193,4023233417,2562383102,271733878,3285377520]),j_=54,q_=92,lt=new Uint8Array(256),b=new Int32Array(256),U=new Int32Array(256),M=new Int32Array(256),x=new Int32Array(256),xE=!1});function yi(t){if(tT)return crypto.getRandomValues(t);throw new Error(wn)}var tT,re,He,Oe,wn,Ci=ct(()=>{It();tT=typeof crypto!=Ut&&typeof crypto.getRandomValues==st,re="Invalid password",He="Invalid authentication code",Oe="zipjs-abort-check-password",wn="Crypto API not supported"});function KE(t,e,n,r){Object.assign(t,{ready:new Promise(i=>t.resolveReady=i),password:uT(e,n),strength:r-1,pendingInput:j,discarded:!1})}function jE(t,e){let n=t.readable.getReader(),r=new ReadableStream({async pull(i){try{let{value:o,done:s}=await n.read();s?i.close():i.enqueue(o)}catch(o){throw wr(e),n.cancel(o).catch(()=>{}),o}},cancel(i){return wr(e),n.cancel(i)}});Object.defineProperty(t,"readable",{get(){return r}})}function qE(t,e,n,r,i,o){let{engine:s,pendingInput:a}=t;a.length&&(e=vt(a,e));let c=e.length-i,u=c-c%ds;if(n=_T(n,r+u),u){let A=Gt(n,r,r+u);A.set(Gt(e,0,u)),s.process(A,o)}return t.pendingInput=Gt(e,u),n}async function lT(t,e,n,r){let i=await JE(t,e,n,Gt(r,0,mr[e])),o=Gt(r,mr[e]);if(i[0]!=o[0]||i[1]!=o[1])throw wr(t),new Error(re)}function wr(t){let{engine:e}=t;t.discarded=!0,e&&e.dispose&&e.dispose()}async function XE(t,e,n){let r=yi(new Uint8Array(mr[e])),i=await JE(t,e,n,r);return vt(r,i)}async function JE(t,e,n,r){t.password=null;let i=aT[e],o=await fT(n,r,i*2+Ts);return t.engine=ET(Gt(o,0,i),Gt(o,i,i*2)),t.discarded&&wr(t),Gt(o,i*2)}async function fT(t,e,n){if(VE)try{let r=await Dr.importKey(eT,t,iT,!1,sT);return new Uint8Array(await Dr.deriveBits(Object.assign({salt:e},oT),r,n*8))}catch{VE=!1}return YE(t,e,zE,n)}function uT(t,e){return e===O?xe(t):e}function _T(t,e){if(e&&e>t.length){let n=t;t=new Uint8Array(e),t.set(n,0)}return t}function Gt(t,e,n){return t.subarray(e,n)}var ds,eT,ZE,nT,rT,zE,iT,oT,sT,mr,aT,Be,Ts,WE,Dr,cT,VE,ET,Fi,bi,QE=ct(()=>{It();Li();qe();kE();Ci();ds=16,eT="raw",ZE={name:"PBKDF2"},nT={name:"HMAC"},rT="SHA-1",zE=1e3,iT=Object.assign({hash:nT},ZE),oT=Object.assign({iterations:zE,hash:{name:rT}},ZE),sT=["deriveBits"],mr=[8,12,16],aT=[16,24,32],Be=10,Ts=2,WE=typeof crypto!=Ut,Dr=WE&&crypto.subtle,cT=WE&&typeof Dr!=Ut,VE=cT&&typeof Dr.importKey==st&&typeof Dr.deriveBits==st,ET=BE,Fi=class extends TransformStream{constructor({password:e,rawPassword:n,encryptionStrength:r,checkPasswordOnly:i,checkAuthenticationCode:o=!0}){let s={};super({start(){KE(s,e,n,r)},async transform(a,c){let{password:u,strength:A,resolveReady:I,ready:l}=s;if(u?(await lT(s,A,u,Gt(a,0,mr[A]+Ts)),a=Gt(a,mr[A]+Ts),i?(wr(s),c.error(new Error(Oe))):I()):await l,s.discarded)return;let E=new Uint8Array(a.length-Be-(a.length-Be)%ds);c.enqueue(qE(s,a,E,0,Be,!0))},async flush(a){let{engine:c,pendingInput:u,ready:A}=s;if(c){if(await A,s.discarded)return;let I=Gt(u,u.length-Be),l=new Uint8Array(Gt(u,0,u.length-Be));c.process(l,!0);let E=c.digest(),R=u.length<Be?1:0;for(let _=0;_<Be;_++)R|=E[_]^I[_];if(R&&o){a.error(new Error(He));return}a.enqueue(l)}}}),jE(this,s)}},bi=class extends TransformStream{constructor({password:e,rawPassword:n,encryptionStrength:r}){let i={};super({start(){KE(i,e,n,r)},async transform(o,s){let{password:a,strength:c,resolveReady:u,ready:A}=i,I=j;if(a?(I=await XE(i,c,a),u()):await A,i.discarded)return;let l=new Uint8Array(I.length+o.length-o.length%ds);l.set(I,0),s.enqueue(qE(i,o,l,I.length,0,!1))},async flush(o){let s=j;i.password&&(s=await XE(i,i.strength,i.password),i.resolveReady());let{engine:a,pendingInput:c,ready:u}=i;if(a){if(await u,i.discarded)return;let A=new Uint8Array(c);a.process(A,!1);let I=Gt(a.digest(),0,Be);o.enqueue(vt(s,vt(A,I)))}}}),jE(this,i)}}});function el(t,e,n,r){Object.assign(t,{password:e,rawPassword:n,passwordVerification:r}),ol(t,n||xe(e))}function nl(t,e){return rl(t,e)[hn-1]==t.passwordVerification}function TT(t,e,n){return ol(t,dT(n)),nl(t,e)}function dT(t){let e=new Uint8Array(t.length);for(let n=0;n<t.length;n++)e[n]=t.charCodeAt(n);return e}function $E(t){t.password=t.rawPassword=null;let e=yi(new Uint8Array(hn));return e[hn-1]=t.passwordVerification,il(t,e)}function rl(t,e){let n=new Uint8Array(e.length);for(let r=0;r<e.length;r++)n[r]=sl(t)^e[r],Rs(t,n[r]);return n}function il(t,e){let n=new Uint8Array(e.length);for(let r=0;r<e.length;r++)n[r]=sl(t)^e[r],Rs(t,e[r]);return n}function ol(t,e){let n=[305419896,591751049,878082192];Object.assign(t,{cryptoKeys:n,crcKey0:new $t(n[0]),crcKey2:new $t(n[2])});for(let r=0;r<e.length;r++)Rs(t,e[r])}function Rs(t,e){let[,n]=t.cryptoKeys;t.crcKey0.append([e]);let r=~t.crcKey0.get();n=tl(Math.imul(tl(n+al(r)),134775813)+1),t.crcKey2.append([n>>>24]);let i=~t.crcKey2.get();t.cryptoKeys=[r,n,i]}function sl(t){let e=t.cryptoKeys[2]|2;return al(Math.imul(e,e^1)>>>8)}function al(t){return t&255}function tl(t){return t&4294967295}var hn,Ui,Mi,cl=ct(()=>{Nr();Ci();Li();hn=12,Ui=class extends TransformStream{constructor({password:e,rawPassword:n,passwordVerification:r,checkPasswordOnly:i}){super({start(){el(this,e,n,r)},transform(o,s){let a=this;if(a.password||a.rawPassword){let c=o.subarray(0,hn);if(a.password=a.rawPassword=null,!nl(a,c)&&(n||!TT(a,c,e)))throw new Error(re);o=o.subarray(hn)}i?s.error(new Error(Oe)):s.enqueue(rl(a,o))}})}},Mi=class extends TransformStream{constructor({password:e,rawPassword:n,passwordVerification:r}){super({start(){el(this,e,n,r)},transform(i,o){let s=this,a,c;if(s.password||s.rawPassword){let u=$E(s);a=new Uint8Array(i.length+u.length),a.set(u,0),c=hn}else a=new Uint8Array(i.length),c=0;a.set(il(s,i),c),o.enqueue(a)},flush(i){let o=this;(o.password||o.rawPassword)&&i.enqueue($E(o))}})}}});function Wt(t){if(t instanceof ReadableStream)return t;let e=t.getReader();return new ReadableStream({async pull(n){try{let{value:r,done:i}=await e.read();i?n.close():n.enqueue(r)}catch(r){throw e.cancel(r).catch(()=>{}),r}},cancel(n){return e.cancel(n)}})}function Ne(t,e){t=Wt(t);let n=e?{type:e}:{};if(RT())return new Response(t).blob().then(i=>e?new Blob([i],n):i);let r=[];return t.pipeTo(new WritableStream({write(i){r.push(i)}})).then(()=>new Blob(r,n))}function RT(){return typeof Blob.prototype.stream!=st||new Blob([]).stream()instanceof ReadableStream}function El(t){if(t instanceof WritableStream)return t;let e=t.getWriter();return new WritableStream({write(n){return e.write(n)},close(){return e.close()},abort(n){return e.abort(n)}})}var gn=ct(()=>{It()});function xi(t){return AT.get(t)}function Hi(t){return As.get(t)}function IT(t,e){let{CompressionStream:n,DecompressionStream:r}=e;if(typeof n!=st&&typeof r!=st)throw new Error(ll);As.set(t,{CompressionStream:n,DecompressionStream:r})}async function fl(t,e){!As.has(t)&&e&&IT(t,await import(e))}var ll,Se,AT,As,Qe=ct(()=>{It();ll="Invalid codec module",Se="Compression method not supported",AT=new Map,As=new Map});function ST(t,e,n,r,i){let o=e.writable.getWriter(),s=e.readable.getReader(),a=r===O?new $t:O,c=0,u=!1,A=!1,I,l,E=new ReadableStream({start(S){l=S},pull(){d()},cancel(S){return A=!0,d(),s.cancel(S)}});return R(),_(),E;async function R(){let S=t.getReader();try{let D=new Uint8Array(Tl);for(D.set(NT),await o.write(D);;){await f(),await o.ready;let{value:w,done:m}=await ml(S,i);if(m)break;for(let B of Nl(w,dl))await f(),await o.write(B)}a&&await o.write(new Uint8Array(0));let g=new Uint8Array(Is),p=G(g);p.setUint32(0,a?a.get():r,!0),p.setUint32(4,n,!0),u=!0,await o.write(g),await o.close()}catch(D){await Sl(o,D),await Gi(S,D)}}async function _(){try{for(;;){let{value:S,done:D}=await T();if(D)break;if(c+=S.length,c>n)throw new Error(De);a&&a.append(S),l.enqueue(S)}A||(A=!0,l.close())}catch(S){N(S),await Gi(s,S)}}function T(){return s.read().catch(S=>{if(u){if(!a)throw Vi(S,tn);if(c!=n)throw Vi(S,De);return{done:!0}}throw Dl(S,i)})}function f(){if(!A&&l.desiredSize<=0)return new Promise(S=>I=S)}function d(){if(I){let S=I;I=O,S()}}function N(S){A||(A=!0,l.error(S),d())}}function Ns(t,e){if(!t)return!1;let n=ul.get(t);n||(n=new Map,ul.set(t,n));let r=n.get(e);if(r===O){try{new t(e),r=!0}catch{r=!1}n.set(e,r)}return r}function Xi(t){return Ns(t,Os)}function Ss(t){return Ns(t,Pn)}function Rl(t,e,n){e=me(e,new TransformStream({flush:n})),Object.defineProperty(t,"readable",{get(){return e}})}function Al(t,e,n){if(!t)throw new Error(Se);return new t(e,n)}function Il(t,e,n){if(t&&e)return e;if(n&&n.requiresModule)return n}function Ol(t,e,n,r,i,o,s){let a=e&&r?r:i||r,c=n.deflate64?_l:Os,u;try{u=new a(c,n)}catch(A){if(e&&i&&a!=i)u=new i(c,n);else throw A}return hr(t,u,o,s)}function me(t,e){return Wt(t).pipeThrough(e)}function hr(t,e,n,r){let i=e.writable.getWriter(),o=t.getReader();return s(),e.readable;async function s(){try{for(;;){await i.ready;let a=await ml(o,n);if(a.done){await i.close();break}for(let c of Nl(a.value,r))await i.write(c)}}catch(a){await Sl(i,a),await Gi(o,a)}}}function Nl(t,e){if(!e||t.length<=e)return[t];let n=[];for(let r=0;r<t.length;r+=e)n.push(t.subarray(r,r+e));return n}async function Sl(t,e){try{await t.abort(e)}catch{}}async function Gi(t,e){try{await t.cancel(e)}catch{}}function ml(t,e){let n=t.read();return e?n.catch(r=>{throw e.add(r),r}):n}function Dl(t,e){return e.has(t)?t:Vi(t,wl(t)?$e:yn)}function ki(t){return wl(t)?Vi(t,$e):t}function wl(t){return gt(t)&&t.code==OT}function Vi(t,e){let n=new Error(e);return n.cause=t,n}function mT(t,e){let n=t.getReader();return new ReadableStream({async pull(r){try{let{value:i,done:o}=await n.read();o?r.close():r.enqueue(i)}catch(i){throw await Gi(n,i),Dl(i,e)}},cancel(r){return n.cancel(r)}})}var De,yn,$e,tn,OT,Os,_l,Pn,Tl,Is,NT,dl,Bi,Yi,vi,ul,ms=ct(()=>{Nr();UE();QE();cl();Ci();It();qe();gn();Dn();Qe();De="Invalid uncompressed size",yn="Invalid compressed data",$e="Codec out of memory",tn="Invalid CRC32",OT="Z_MEM_ERROR",Os="deflate-raw",_l="deflate64-raw",Pn="gzip",Tl=10,Is=8,NT=[31,139,8],dl=64*1024,Bi=class extends TransformStream{constructor(e,{chunkSize:n,CompressionStreamFallback:r,CompressionStream:i}){super({});let{compressed:o,encrypted:s,useCompressionStream:a,zipCrypto:c,computeCrc32:u,level:A,deflate64:I,format:l,compressionMethod:E,inputSize:R}=e,_=this,T,f,d,N=super.readable,S=l&&Hi(l),D=Il(a,i,r),g=u&&o&&!I&&!S&&(!s||c)&&!!D;if((!s||c)&&u&&!g&&(T=new Sr,N=me(N,T)),o)if(S)N=hr(N,Al(S.CompressionStream,l,{level:A,chunkSize:n,compressionMethod:E,uncompressedSize:R}));else if(g)d=new Yi,N=hr(N,new D(Pn,{level:A,chunkSize:n})),N=me(N,d);else try{N=Ol(N,a,{level:A,chunkSize:n},i,r)}catch(p){if(!a&&r)throw ki(p);let w;try{w=new i(Pn)}catch{throw ki(p)}N=hr(N,w),N=me(N,new Yi)}s&&(c?N=me(N,new Mi(e)):(f=new bi(e),N=me(N,f))),Rl(_,N,()=>{(!s||c)&&u&&(_.crc32=g?d.crc32:new DataView(T.value.buffer).getUint32(0))})}},Yi=class extends TransformStream{constructor(){let e,n=Tl,r=new Uint8Array(0);super({transform(i,o){if(n){let u=Math.min(n,i.length);if(n-=u,i=i.subarray(u),!i.length)return}let s=r.length+i.length;if(s<=Is){r=vt(r,i);return}let a=s-Is,c=Math.min(a,r.length);o.enqueue(vt(r.subarray(0,c),i.subarray(0,a-c))),r=vt(r.subarray(c),i.subarray(a-c))},flush(){let i=G(r);e.crc32=i.getUint32(0,!0),e.uncompressedSize=i.getUint32(4,!0)}}),e=this}};vi=class extends TransformStream{constructor(e,{chunkSize:n,DecompressionStreamFallback:r,DecompressionStream:i}){super({});let{zipCrypto:o,encrypted:s,checkCrc32:a,crc32:c,compressed:u,useCompressionStream:A,deflate64:I,format:l,compressionMethod:E,rawBitFlag:R,outputSize:_}=e,T,f,d,N=super.readable;if(s&&(o?N=me(N,new Ui(e)):(f=new Fi(e),N=me(N,f))),u){let S=new Set,D=l&&Hi(l),g;if(D)N=hr(N,Al(D.DecompressionStream,l,{chunkSize:n,compressionMethod:E,rawBitFlag:R,uncompressedSize:_}),S);else{let p=Il(A,i,r);if(a&&!I&&c!==O&&_!==O&&p)try{g=new p(Pn,{chunkSize:n})}catch{g=O}if(!g)try{N=Ol(N,A,{chunkSize:n,deflate64:I},i,r,S,dl)}catch(w){if(I||_===O||!A&&r)throw ki(w);try{g=new i(Pn)}catch{throw ki(w)}}}g?(d=!0,N=ST(N,g,_,c,S)):N=mT(N,S)}a&&!d&&(T=new Sr,N=me(N,T)),Rl(this,N,()=>{if(T){let S=new DataView(T.value.buffer).getUint32(0,!1);if(c!=S)throw new Error(tn)}})}},ul=new Map});var DT,hl,gl,pl,Ds,Ll,Pl,Cn,zi,Zi,gr,Wi=ct(()=>{It();ms();DT=256*1024,hl="message",gl="start",pl="pull",Ds="data",Ll="ack",Pl="close",Cn="deflate",zi="inflate",Zi=class extends TransformStream{constructor(e,n){super({});let r=this,{codecType:i}=e,o;i.startsWith(Cn)?o=Bi:i.startsWith(zi)&&(o=vi),r.outputSize=0;let s=0,a=new o(e,n),c=super.readable,u=new TransformStream({transform(I,l){I&&I.length&&(s+=I.length,l.enqueue(I))},flush(){Object.assign(r,{inputSize:s})}}),A=new TransformStream({transform(I,l){if(I&&I.length&&(l.enqueue(I),r.outputSize+=I.length,e.outputSize!==O&&r.outputSize>e.outputSize))throw new Error(De)},flush(){let{crc32:I}=a;Object.assign(r,{crc32:I,inputSize:s})}});Object.defineProperty(r,"readable",{get(){return c.pipeThrough(u).pipeThrough(a).pipeThrough(A)}})}},gr=class extends TransformStream{constructor(e){let n=[],r=0,i=0;(!Number.isFinite(e)||e<1)&&(e=DT),super({transform(a,c){for(n.push(a),r+=a.length;r>e;)i+=e,c.enqueue(o())},flush(a){r&&(i+=r,a.enqueue(s(n,r)))}}),Object.defineProperty(this,"outputSize",{get:()=>i});function o(){let a=new Uint8Array(e),c=0;for(;c<e;){let u=n[0],A=e-c;u.length<=A?(a.set(u,c),c+=u.length,n.shift()):(a.set(u.subarray(0,A),c),n[0]=u.subarray(A),c+=A)}return r-=e,a}function s(a,c){let u=new Uint8Array(c),A=0;for(let I of a)u.set(I,A),A+=I.length;return u}}}});function Fl(t){hs=t}async function bl(t){let{CompressionStream:e,CompressionStreamFallback:n}=t;return n&&!n.requiresModule||Xi(e)||Ss(e)?!0:n?await Ul(t):!1}async function Ul(t){if(yl)try{return await yl(t),!0}catch{}return!1}function ps(t){t.createWorker?Cl=!0:Ki=!1}async function ws(t,...e){try{await t(...e)}catch{}}function Ls(t,e){return{run:()=>ji(t,e)}}async function ji({options:t,readable:e,writable:n,onTaskFinished:r,workerOptions:i},o){let s,a,c;try{if(t.compressed&&!t.format){let R=t.codecType.startsWith(Cn),_=R?o.CompressionStreamFallback:o.DecompressionStreamFallback,T=R?o.CompressionStream:o.DecompressionStream;t.useCompressionStream?_&&_.requiresModule&&!Xi(T)&&await u():!await u()&&(!_||_.requiresModule)&&(t.useCompressionStream=!0)}t.encrypted&&!t.zipCrypto&&await u(),s=new Zi(t,o),a=new gr(Ir(o));let{signal:A}=i.streamOptions;await e.pipeThrough(s).pipeThrough(a).pipeTo(n,{preventClose:!0,preventAbort:!0,signal:A});let{crc32:I,inputSize:l,outputSize:E}=s;return{crc32:I,inputSize:l,outputSize:E}}catch(A){if(s){let I=a?a.outputSize:0;if(i.outputSize=I,gt(A))try{A.outputSize=I}catch{}}throw A}finally{r()}function u(){return c||(c=Ul(o)),c}}var en,Ki,Cl,hs,yl,Ye,gs,qi=ct(()=>{It();Ie();Dn();Wi();en="Worker startup timeout",yl=()=>{};Ye=class{constructor(e,{readable:n,writable:r},i,o){let{options:s,config:a,streamOptions:c,useWebWorkers:u,workerURI:A}=i,{createWorker:I}=i,{signal:l}=c;return Cl&&(I=O),Object.assign(e,{busy:!0,generation:(e.generation||0)+1,readable:n.pipeThrough(new gr(Ir(a))).pipeThrough(new gs(c),{signal:l}),writable:r,options:Object.assign({},s),workerOptions:i,workerURI:A,createWorker:I,terminate(){return new Promise(E=>{let{worker:R,busy:_}=e;_?(e.terminateResolvers=e.terminateResolvers||[],e.terminateResolvers.push(E)):(R&&(R.terminate(),e.worker=null),E()),e.interface=null})},onTaskFinished(){if(e.busy){let{terminateResolvers:E,worker:R}=e;E&&(e.terminateResolvers=null,R&&(e.terminated=!0,R.terminate())),e.busy=!1;let _=o(e);E&&E.forEach(T=>T(_))}}}),Ki===O&&(Ki=typeof Worker!=Ut),(u&&hs&&(Ki&&A||I)?hs:Ls)(e,a)}},gs=class extends TransformStream{constructor({onstart:e,onprogress:n,size:r,onend:i}){let o=0;super({async start(){e&&await ws(e,r)},async transform(s,a){o+=s.length,n&&await ws(n,o,r),a.enqueue(s)},async flush(){i&&await ws(i,o)}})}}});async function to(t,e){let{options:n,config:r}=e,{useWebWorkers:i,useCompressionStream:o,compressed:s,checkCrc32:a,computeCrc32:c,encrypted:u,format:A,codecURI:I}=n,{workerURI:l,createWorker:E,maxWorkers:R}=r;A&&(I&&(n.codecURI=CT(I,r.baseURI)),await fl(A,n.codecURI));let _=!s&&!a&&!c&&!u,T=A===O||!!n.codecURI;return e.useWebWorkers=!_&&T&&(i||i===O&&r.useWebWorkers),e.workerURI=e.useWebWorkers&&l?l:O,e.createWorker=e.useWebWorkers&&E?E:O,n.useCompressionStream=o||o===O&&r.useCompressionStream,(await f()).run();async function f(){let N=nn.find(S=>!S.busy);if(N)return Vl(N),new Ye(N,t,e,d);if(nn.length<R){let S={indexWorker:kl};return kl++,nn.push(S),new Ye(S,t,e,d)}else return new Promise(S=>{rn.push({resolve:S,stream:t,workerOptions:e}),Qi=r.workerStarvationTimeout,$i()})}function d(N){if(bs(),N.terminated)return N.terminated=!1,bT();if(rn.length){let[{resolve:S,stream:D,workerOptions:g}]=rn.splice(0,1);S(new Ye(N,D,g,d)),$i()}else N.worker?(Vl(N),UT(N,e)):nn=nn.filter(S=>S!=N)}}function CT(t,e){try{return new URL(t,e).toString()}catch{return t}}function $i(){!Fn&&rn.length&&Number.isFinite(Qi)&&Qi>=0&&(Fn=setTimeout(FT,Qi))}function bs(){Fn&&(clearTimeout(Fn),Fn=null)}function FT(){if(Fn=null,rn.length){let[{resolve:t,stream:e,workerOptions:n}]=rn.splice(0,1);t(new Ye({},e,Xl(n),Zl)),$i()}}function bT(){let t=rn.splice(0).map(({resolve:e,stream:n,workerOptions:r})=>new Promise(i=>{e(new Ye({},n,Xl(r),()=>{Zl(),i()}))}));return bs(),Promise.all(t)}function Xl(t){return Object.assign({},t,{useWebWorkers:!1,workerURI:O,createWorker:O})}function Zl(){bs(),$i()}function UT(t,e){let{config:n}=e,{terminateWorkerTimeout:r}=n;Number.isFinite(r)&&r>=0&&(t.terminateTimeout=setTimeout(async()=>{nn=nn.filter(i=>i!=t);try{await t.terminate()}catch{}},r))}function Vl(t){let{terminateTimeout:e}=t;e&&(clearTimeout(e),t.terminateTimeout=null)}var nn,rn,Fn,Qi,kl,eo=ct(()=>{It();Wi();Qe();qi();nn=[],rn=[],kl=0});function zl(t){let e="";for(let n=0;n<t.length;n++)e+=MT[t[n]];return e}var MT,Wl=ct(()=>{MT="\0\u263A\u263B\u2665\u2666\u2663\u2660\u2022\u25D8\u25CB\u25D9\u2642\u2640\u266A\u266B\u263C\u25BA\u25C4\u2195\u203C\xB6\xA7\u25AC\u21A8\u2191\u2193\u2192\u2190\u221F\u2194\u25B2\u25BC !\"#$%&'()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[\\]^_`abcdefghijklmnopqrstuvwxyz{|}~\u2302\xC7\xFC\xE9\xE2\xE4\xE0\xE5\xE7\xEA\xEB\xE8\xEF\xEE\xEC\xC4\xC5\xC9\xE6\xC6\xF4\xF6\xF2\xFB\xF9\xFF\xD6\xDC\xA2\xA3\xA5\u20A7\u0192\xE1\xED\xF3\xFA\xF1\xD1\xAA\xBA\xBF\u2310\xAC\xBD\xBC\xA1\xAB\xBB\u2591\u2592\u2593\u2502\u2524\u2561\u2562\u2556\u2555\u2563\u2551\u2557\u255D\u255C\u255B\u2510\u2514\u2534\u252C\u251C\u2500\u253C\u255E\u255F\u255A\u2554\u2569\u2566\u2560\u2550\u256C\u2567\u2568\u2564\u2565\u2559\u2558\u2552\u2553\u256B\u256A\u2518\u250C\u2588\u2584\u258C\u2590\u2580\u03B1\xDF\u0393\u03C0\u03A3\u03C3\xB5\u03C4\u03A6\u0398\u03A9\u03B4\u221E\u03C6\u03B5\u2229\u2261\xB1\u2265\u2264\u2320\u2321\xF7\u2248\xB0\u2219\xB7\u221A\u207F\xB2\u25A0\xA0".split("")});function pr(t,e){return xT(t,e,!0)}function Us(t){if(t.some(e=>e>127))try{return new TextDecoder("utf-8",{fatal:!0}).decode(t),!0}catch{return!1}else return!1}function xT(t,e,n){return e&&e.trim().toLowerCase()=="cp437"?zl(t):new TextDecoder(e,{ignoreBOM:n}).decode(t)}var Ms=ct(()=>{Wl()});function BT(){Jl=(async()=>{try{let e=new Blob([new Uint8Array(3)]).slice(1,2).stream().getReader(),n=0,r=await e.read();for(;!r.done;)n+=r.value.length,r=await e.read();xs=n==1}catch{xs=!1}})()}function oo(t){return!!(t&&t.getData)}async function Dt(t,e){if(t.init&&!t.initialized)await t.init(e);else return Promise.resolve()}async function YT(t){return t=new we(t),await Dt(t),(t.size===O||!t.readUint8Array)&&(t=new te(await Ne(t.readable)),await Dt(t)),t}function ot(t,e,n){return t.readUint8Array(e,n)}function Hs(t,e){return t.createReadable?t.createReadable(e):t.readUint8Array?bn.prototype.createReadable.call(t,e):t.readable}var jl,ql,PI,yI,CI,HT,Kl,no,bn,xs,Jl,te,ro,io,we,on,so=ct(()=>{It();Ie();qe();gn();Ms();jl="Writer iterator completed too soon",ql="Invalid writer (size must be writable)",PI=256*1024,yI=16*1024*1024,CI=65557,HT="writable",Kl=Symbol(),no=class{constructor(){this.size=0}init(){this.initialized=!0}},bn=class extends no{get readable(){return this.createReadable()}createReadable({offset:e=0,size:n,chunkSize:r=Ir(Ae())}={}){let i=this,o=0;return r=us(r),new ReadableStream({async pull(s){let a=n===O?r:Math.min(r,n-o),c=await ot(i,e+o,a);c.length&&(s.enqueue(c),o+=c.length),(n!==O&&o>=n||!c.length&&a)&&s.close()}})}};te=class extends bn{constructor(e){super(),Object.assign(this,{sourceBlob:e,size:e.size}),Jl||BT()}createReadable(e){let n=this,{sourceBlob:r,size:i}=n,{offset:o=0,size:s=i-o}=e||{};if(typeof r.stream==st){if(!o&&s>=i)return Wt(r.stream());if(xs)return Wt(r.slice(o,o+s).stream())}return super.createReadable(e)}async readUint8Array(e,n){let r=this,i=e+n,a=await(!e&&i>=r.size?r.sourceBlob:r.sourceBlob.slice(e,i)).arrayBuffer();return a.byteLength>n&&(a=a.slice(e,i)),new Uint8Array(a)}},ro=class extends bn{constructor(e){super(),this.readers=e}async init(){let e=this;e.lastDiskNumber=0;let n=e.readers=await Promise.all(e.readers.map(YT));e.diskOffsets=n.map(r=>{let i=e.size;return e.size+=r.size,i}),super.init()}getDiskOffset(e){let{diskOffsets:n,size:r}=this,i=n[e];return i===O?r:i}async readUint8Array(e,n){let r=this,{readers:i}=this,o,s=0,a=e;for(;i[s]&&a>=i[s].size;)a-=i[s].size,s++;let c=i[s];if(c){let u=c.size;if(a+n<=u)o=await ot(c,a,n);else{let A=u-a,I=await ot(c,a,A),l=await r.readUint8Array(e+A,n-A);o=vt(I,l)}}else o=j;return r.lastDiskNumber=Math.max(s,r.lastDiskNumber),o}},io=class extends no{constructor(e,n=4294967295){super();let r=this;Object.assign(r,{diskNumber:0,diskOffset:0,size:0,maxSize:n,availableSize:n});let i,o,s,a=new WritableStream({async write(I){if(I===Kl){s&&await u();return}let{availableSize:l}=r;if(s)I.length>=l?(await c(I.subarray(0,l)),await u(),I.length>l&&await this.write(I.subarray(l))):await c(I);else{let{value:E,done:R}=await e.next();if(R&&!E)throw new Error(jl);i=new on(E),i.size=0,i.maxSize&&(r.maxSize=i.maxSize),r.availableSize=r.maxSize,await Dt(i),o=i.writable,s=o.getWriter(),await this.write(I)}},async close(){s&&(await s.ready,await A())},async abort(I){s&&await s.abort(I)}});Object.defineProperty(r,HT,{get(){return a}});async function c(I){let l=I.length;l&&(await s.ready,await s.write(I),i.size+=l,r.availableSize-=l)}async function u(){await A(),r.diskOffset+=i.size,r.diskNumber++,s=null,r.availableSize=r.maxSize}async function A(){await s.close()}}async closeDisk(){let e=this.writable.getWriter();try{await e.ready,await e.write(Kl)}finally{e.releaseLock()}}},we=class{constructor(e){return Array.isArray(e)&&(e=new ro(e)),(e instanceof ReadableStream||typeof e.getReader==st)&&(e={readable:Wt(e)}),e}},on=class{constructor(e){e.writable===O&&typeof e.next==st&&(e=new io(e)),(e instanceof WritableStream||typeof e.getWriter==st)&&(e={writable:El(e)});try{e.size=e.size===O?0:e.size}catch{throw new Error(ql)}return e}}});function wt(t,e,n){if(!t.some(r=>r.reason==e)){let r={reason:e};n!==O&&(r.filename=n),t.push(r)}}var Bs=ct(()=>{It()});function Ql(t){if(t){let e=new Map;if(t.forEach((n,r)=>{cd.has(r)||e.set(r,n.data)}),e.size)return e}}function Br(t,e,n){return t?e?12:16+n*4:0}var Vs,Xs,Fr,Zs,br,zs,Ws,Ks,sn,xn,Ur,js,Mr,qs,Js,Qs,$s,ta,ea,ao,na,ra,ia,oa,an,sa,vT,aa,xr,GT,Hr,kT,VT,XT,ZT,ca,Ea,la,fa,ua,_a,zT,WT,KT,jT,qT,JT,QT,$T,td,ed,nd,rd,id,od,sd,ad,he,cd,Ta=ct(()=>{It();Vs="filename",Xs="rawFilename",Fr="comment",Zs="rawComment",br="uncompressedSize",zs="compressedSize",Ws="offset",Ks="diskNumberStart",sn="lastModDate",xn="rawLastModDate",Ur="lastAccessDate",js="rawLastAccessDate",Mr="creationDate",qs="rawCreationDate",Js="internalFileAttributes",Qs="externalFileAttributes",$s="msdosAttributesRaw",ta="msdosAttributes",ea="msDosCompatible",ao="zip64",na="encrypted",ra="version",ia="versionMadeBy",oa="zipCrypto",an="directory",sa="executable",vT="symlink",aa="compressionMethod",xr="signature",GT="crc32",Hr="extraField",kT="extraFieldInfoZip",VT="extraFieldUnix",XT="extraFieldUnixType1",ZT="extraFieldPkwareUnix",ca="uid",Ea="gid",la="unixMode",fa="setuid",ua="setgid",_a="sticky",zT="bitFlag",WT="rawBitFlag",KT="filenameLength",jT="extraFieldLength",qT="unixExternalUpper",JT="filenameUTF8",QT="commentUTF8",$T="rawExtraField",td="extraFieldZip64",ed="extraFieldUnicodePath",nd="extraFieldUnicodeComment",rd="extraFieldAES",id="extraFieldNTFS",od="extraFieldExtendedTimestamp",sd="extraFieldUSDZ",ad=[Vs,Xs,br,zs,sn,xn,Fr,Zs,Ur,js,Mr,qs,Ws,Ks,Js,Qs,$s,ta,ea,ao,na,ra,ia,oa,an,sa,vT,aa,xr,GT,Hr,VT,kT,XT,ZT,ca,Ea,la,qT,fa,ua,_a,zT,WT,KT,jT,JT,QT,$T,td,ed,nd,rd,id,od,sd],he=class{constructor(e){ad.forEach(n=>this[n]=e[n])}},cd=new Set([1,39169,10,21589,28789,25461,6534,30837,30805,22613,13])});var Lf={};Mc(Lf,{ERR_AMBIGUOUS_ARCHIVE:()=>Ca,ERR_BAD_FORMAT:()=>En,ERR_CENTRAL_DIRECTORY_NOT_FOUND:()=>La,ERR_CODEC_OUT_OF_MEMORY:()=>$e,ERR_ENCRYPTED:()=>Pa,ERR_ENCRYPTED_CENTRAL_DIRECTORY:()=>Fa,ERR_ENTRY_DATA_OUT_OF_BOUNDS:()=>ya,ERR_EOCDR_LOCATOR_ZIP64_NOT_FOUND:()=>lo,ERR_EOCDR_NOT_FOUND:()=>pa,ERR_EXTRAFIELD_ZIP64_NOT_FOUND:()=>Te,ERR_INVALID_AUTHENTICATION_CODE:()=>He,ERR_INVALID_COMPRESSED_DATA:()=>yn,ERR_INVALID_CRC32:()=>tn,ERR_INVALID_FILENAME_VALIDATION:()=>Ma,ERR_INVALID_MAX_APPENDED_DATA_SIZE:()=>xa,ERR_INVALID_PASSWORD:()=>re,ERR_INVALID_STRICTNESS:()=>Ua,ERR_INVALID_UNCOMPRESSED_SIZE:()=>De,ERR_LOCAL_FILE_HEADER_NOT_FOUND:()=>Sn,ERR_OVERLAPPING_ENTRY:()=>mn,ERR_SPLIT_ZIP_FILE:()=>fo,ERR_UNSAFE_FILENAME:()=>ba,ERR_UNSUPPORTED_COMPRESSION:()=>Se,ERR_UNSUPPORTED_ENCRYPTION:()=>ze,ERR_UNSUPPORTED_UINT64:()=>Ha,ERR_WORKER_STARTUP_TIMEOUT:()=>en,WARNING_APPENDED_DATA:()=>_o,WARNING_COMPRESSED_PATCHED_DATA:()=>va,WARNING_DUPLICATE_FILENAME:()=>za,WARNING_MALFORMED_EXTRA_FIELD:()=>yo,WARNING_MISMATCHED_CENTRAL_DIRECTORY_OFFSET:()=>Xa,WARNING_MISMATCHED_LOCAL_FILE_HEADER_BIT_FLAG:()=>ja,WARNING_MISMATCHED_LOCAL_FILE_HEADER_COMPRESSION_METHOD:()=>qa,WARNING_MISMATCHED_LOCAL_FILE_HEADER_CRC32_OR_SIZES:()=>Co,WARNING_MISMATCHED_LOCAL_FILE_HEADER_FILENAME:()=>Ka,WARNING_MISMATCHED_ZIP64_END_OF_CENTRAL_DIRECTORY:()=>Hn,WARNING_MISSING_ZIP64_EXTRA_FIELD:()=>Za,WARNING_MULTIPLE_END_OF_CENTRAL_DIRECTORY:()=>Wa,WARNING_PREPENDED_CENTRAL_DIRECTORY:()=>ka,WARNING_PREPENDED_DATA:()=>To,WARNING_TRAILING_CENTRAL_DIRECTORY_DATA:()=>Va,WARNING_UNKNOWN_VERSION:()=>Ya,WARNING_UNKNOWN_ZIP64_EXTENSIBLE_DATA:()=>Ga,WARNING_UNSORTED_CENTRAL_DIRECTORY:()=>Ba,WARNING_WRAPPED_ENTRIES_COUNT:()=>uo,ZipReader:()=>un,ZipReaderStream:()=>Ao,getEntryDataDescriptorLength:()=>Cd,isZipFile:()=>Af});function Ad(t,e){let{readable:n,writable:r}=new TransformStream,i,o={cancel:async a=>{e.delete(o),await(i?i.cancel(a):n.cancel(a))}};return o.readable=new ReadableStream({async pull(a){i||(i=n.getReader(),e.add(o),s());let{done:c,value:u}=await i.read();c?a.close():a.enqueue(u)},cancel:a=>o.cancel(a)},{highWaterMark:0}),o;async function s(){try{await t.getData(r,{preventClose:!1})}catch(a){try{await r.abort(a)}catch{}}finally{e.delete(o)}}}async function Af(t,e={}){if(t=new we(t),await Dt(t),(t.size===O||!t.readUint8Array)&&(t=new te(await Ne(t.readable)),await Dt(t)),t.size<22)return!1;let n=Qa(e,{}),r=n!=de,i=wf(e[Es],n),{endOfDirectoryInfo:o,endOfDirectoryReachingEndCount:s}=await hf(t,r,i);if(!o||n==Ue&&s>1)return!1;let a=W(G(o),20),c=o.offset+22+a;return t.size-c<=i}function da(t){return t.byteLength>=4&&k(t,0)==134630224}function sf(t,e,n){let r=0;for(;n+46<=e.length&&k(t,n)==33639248;)n+=46+W(t,n+28)+W(t,n+30)+W(t,n+32),r++;return r%65536?0:r}function af(t,e){return Io(t,e,33639248)}async function Io(t,e,n){if(e<0||e+4>t.size)return!1;let r=await ot(t,e,4);return k(G(r),0)==n}async function Id(t,e){let n=Math.max(0,e-65541),r=await ot(t,n,e-n),i=G(r);for(let o=r.length-6;o>=0;o--)if(k(i,o)==84233040&&o+6+W(i,o+4)==r.length)return n+o}async function Od(t,e){let n=Math.max(0,e-65591),r=await ot(t,n,e-n),i=G(r);for(let o=r.length-56;o>=0;o--)if(k(i,o)==101075792&&o+12+Number(i.getBigUint64(o+4,!0))==r.length)return n+o}async function Nd(t,e,n,r){let i={localHeaderFound:!1,shiftedLocalHeaderFound:!1},o=0;for(;o+46<=e.length&&k(n,o)==33639248;){let s=Sd(e,n,o);if(s!==O){let a=await Io(t,s,67324752),c=await Io(t,s+r,67324752);if(o||(i={localHeaderFound:a,shiftedLocalHeaderFound:c}),a!=c)return{localHeaderFound:a,shiftedLocalHeaderFound:c}}o+=46+W(n,o+28)+W(n,o+30)+W(n,o+32)}return i}function Sd(t,e,n){let r=k(e,n+42);if(r!=4294967295)return r;let i=n+46+W(e,n+28),o=Math.min(i+W(e,n+30),t.length);for(;i+4<=o;){let s=W(e,i),a=W(e,i+2);if(s==1){let c=i+4;return k(e,n+24)==4294967295&&(c+=8),k(e,n+20)==4294967295&&(c+=8),c+8<=o?Mt(e,c):O}i+=4+a}return O}function Ra(t){if(t.length>=6){let e=G(t);if(k(e,0)==84233040){let n=W(e,4);if(6+n<=t.length)return new Uint8Array(t.subarray(6,6+n))}}}function md(t,e,n){let r=t&&t.compressedSize?t.compressedSize:e;return r>0&&r<=n?r:n}function Dd(t){let e={rawExtensibleData:t};if(t.length>=28){let n=G(t),r=W(n,26);Object.assign(e,{compressionMethod:W(n,0),compressedSize:Mt(n,2),uncompressedSize:Mt(n,10),encryptionAlgorithm:W(n,18),bitLength:W(n,20),flags:W(n,22),hashAlgorithm:W(n,24),hashData:t.subarray(28,28+r)})}return e}async function If(t,e,n){if(t.zip64ExtraFieldMissing)throw new Error(Te);let{reader:r,diskNumberStart:i,offset:o}=t,s=e.localDirectory={},a=e.warnings=[],c=Bn(r,i)+o,u=await ot(r,c,30),A=G(u);if(u.length<30||k(A,0)!=67324752)throw new Error(Sn);Of(s,A,4);let{extraFieldLength:I,filenameLength:l}=s;s.dataOffset=c+30+l+I;let E=Et(t,n,Wc),R=Qa(n,t.options),_=Md(E,R),T=Et(t,n,Kc),f=xd(T===O?E:T,R),d=j;if(f&&(l||I)){let p=await ot(r,c+30,l+I);d=p.subarray(0,l),s.rawExtraField=p.subarray(l)}else s.rawExtraField=I?await ot(r,c+30+l,I):j;f&&(s.rawFilename=d),Nf(t,s,A,4,!0)&&wt(a,yo),vd(t,s,d,f,_?O:a);let{lastAccessDate:N,creationDate:S,uid:D,gid:g}=s;return N&&e.lastAccessDate===O&&(e.lastAccessDate=N),S&&e.creationDate===O&&(e.creationDate=S),D!==O&&e.uid===O&&(e.uid=D),g!==O&&e.gid===O&&(e.gid=g),{offset:c,checkLocalDirectory:_,localDirectory:s,warnings:a}}function Of(t,e,n){let r=t.rawBitFlag=W(e,n+2),i=(r&1)==1,o=k(e,n+6);Object.assign(t,{encrypted:i,version:W(e,n),bitFlag:{level:(r&6)>>1,dataDescriptor:(r&8)==8,strongEncryption:!!(r&64),languageEncodingFlag:(r&2048)==2048},rawLastModDate:o,lastModDate:kd(o),filenameLength:W(e,n+22),extraFieldLength:W(e,n+24)})}function Nf(t,e,n,r,i){let{rawExtraField:o}=e,s=e.extraField=new Map,a=G(o),c=0,u=!1;try{for(;c<o.length;){let w=W(a,c),m=W(a,c+2);s.set(w,{type:w,data:o.slice(c+4,c+4+m)}),c+=4+m}}catch{u=!0}c>o.length&&(u=!0);let A=W(n,r+4);Object.assign(e,{signature:k(n,r+10),crc32:k(n,r+10),compressedSize:k(n,r+14),uncompressedSize:k(n,r+18)});let I=s.get(1),l;I?(wd(I,e,i)||(u=!0),e.extraFieldZip64=I):Rf.some(([w,m])=>e[w]==m)&&(i?u=!0:l=!0);let E=s.get(28789);E&&(cf(E,Vs,Xs,e,t),e.extraFieldUnicodePath=E);let R=s.get(25461);R&&(cf(R,Fr,Zs,e,t),e.extraFieldUnicodeComment=R);let _=s.get(39169);_&&(A==99||e.encrypted)&&_.data.length>=7?(hd(_,e,A),e.extraFieldAES=_):(_&&(u=!0),e.compressionMethod=A);let T=s.get(13);T&&(Ef(T,e),e.extraFieldPkwareUnix=T);let f=s.get(22613);f&&(Ef(f,e),e.extraFieldUnixType1=f);let d=s.get(21589);d&&(pd(d,e,i),e.extraFieldExtendedTimestamp=d);let N=s.get(10);N&&(gd(N,e),e.extraFieldNTFS=N);let S=s.get(30837),D;S&&(D=lf(S,e,!0),e.extraFieldInfoZip=S);let g=s.get(30805);g&&(lf(g,D?{}:e,!1),e.extraFieldUnix=g);let p=s.get(6534);if(p&&(e.extraFieldUSDZ=p),l)throw new Error(Te);return u}function wd(t,e,n){e.zip64=!0;let r=G(t.data),i=Rf.filter(([a,c])=>e[a]==c),o=i.reduce((a,[,c])=>a+rf[c].bytes,0);if(t.data.length<o){if(n)return!1;throw new Error(Te)}let s=[];try{for(let a=0,c=0;a<i.length;a++){let[,u]=i[a],A=rf[u];s.push(A.getValue(r,c)),c+=A.bytes}}catch(a){if(n)return!1;throw a}return i.forEach(([a],c)=>{e[a]=t[a]=s[c]}),!0}function cf(t,e,n,r,i){if(t.data.length<5){t.valid=!1;return}let o=G(t.data),s=new $t;s.append(i[n]);let a=G(new Uint8Array(4));a.setUint32(0,s.get(),!0);let c=k(o,1),u=Ge(o,0);Object.assign(t,{version:u,[e]:pr(t.data.subarray(5)),valid:u==1&&!i.bitFlag.languageEncodingFlag&&c==k(a,0)}),t.valid&&(r[e]=t[e],r[e+_d]=!0)}function hd(t,e,n){let r=G(t.data),i=Ge(r,4);Object.assign(t,{vendorVersion:Ge(r,0),vendorId:Ge(r,2),strength:i,originalCompressionMethod:n,compressionMethod:W(r,5)}),e.compressionMethod=t.compressionMethod,t.vendorVersion!=df&&(e.crc32=O)}function gd(t,e){let n=G(t.data),r=4,i;try{for(;r<t.data.length&&!i;){let o=W(n,r),s=W(n,r+2);o==1&&(i=t.data.slice(r+4,r+4+s)),r+=4+s}}catch{}if(i&&i.length==24){let o=G(i),s=o.getBigUint64(0,!0),a=o.getBigUint64(8,!0),c=o.getBigUint64(16,!0);Object.assign(t,{rawLastModDate:s,rawLastAccessDate:a,rawCreationDate:c});let u=Ia(s),A=Ia(a),I=Ia(c),l={lastModDate:u,lastAccessDate:A,creationDate:I};Object.assign(t,l),Object.assign(e,l,{rawLastAccessDate:a,rawCreationDate:c})}}function Ef(t,e){if(t.data.length<8)return;let n=G(t.data),r=new Date((k(n,0)|0)*1e3),i=new Date((k(n,4)|0)*1e3),o={lastAccessDate:r,lastModDate:i};t.data.length>=12&&(o.uid=W(n,8),o.gid=W(n,10)),Object.assign(t,o),Object.assign(e,o)}function lf(t,e,n){try{let r=G(t.data),i,o;if(n){let s=0,a=Ge(r,s++),c=Ge(r,s++);i=ff(t.data.subarray(s,s+c)),s+=c;let u=Ge(r,s++);o=ff(t.data.subarray(s,s+u)),Object.assign(t,{version:a,uid:i,gid:o})}else t.data.length>=4&&(i=W(r,0),o=W(r,2),Object.assign(t,{uid:i,gid:o}));return i!==O&&(e.uid=i),o!==O&&(e.gid=o),i!==O||o!==O}catch{}}function ff(t){let e=new Uint8Array(4);return e.set(t,0),new DataView(e.buffer,e.byteOffset,4).getUint32(0,!0)}function pd(t,e,n){if(!t.data.length)return;let r=G(t.data),i=Ge(r,0),o=[],s=[];n?((i&1)==1&&(o.push(sn),s.push(xn)),(i&2)==2&&(o.push(Ur),s.push(js)),(i&4)==4&&(o.push(Mr),s.push(qs))):t.data.length>=5&&(o.push(sn),s.push(xn));let a=1;o.forEach((c,u)=>{if(t.data.length>=a+4){let A=k(r,a);e[c]=t[c]=new Date((A|0)*1e3);let I=s[u];t[I]=A}a+=4})}async function Ld({reader:t,fileEntry:e,index:n,offset:r,crc32:i,compressedSize:o,uncompressedSize:s,dataOffset:a,dataDescriptor:c,extraFieldZip64:u,readRanges:A}){let I=0;if(c){let T=!!u,f=await Sf(t,a+o,{crc32:i,compressedSize:o,uncompressedSize:s,zip64:T});f?(e.localDirectory.dataDescriptor=f,I=Oo(f.zip64,f.signature)):I=Oo(T,!1)}let l={start:r,end:a+o+I,fileEntry:e},{indexes:E,sortedRanges:R,pendingRanges:_}=A;if(!E.has(n)){let T=Pd(R,l)||_.find(f=>Na(l,f));if(T){let f=new Error(mn);throw f.overlappingEntry=T.fileEntry,f}E.add(n),_.push(l),_.length*_.length>R.length&&(_.sort((f,d)=>f.start-d.start),A.sortedRanges=yd(R,_),_.length=0)}}function Pd(t,e){let n=0,r=t.length;for(;n<r;){let s=n+r>>>1;t[s].start<e.start?n=s+1:r=s}let i=t[n-1],o=t[n];if(i&&Na(e,i))return i;if(o&&Na(e,o))return o}function Na(t,e){return t.start<e.end&&e.start<t.end}function yd(t,e){let n=[],r=0,i=0;for(;r<t.length||i<e.length;)i==e.length||r<t.length&&t[r].start<e[i].start?n.push(t[r++]):n.push(e[i++]);return n}async function Sf(t,e,{crc32:n,compressedSize:r,uncompressedSize:i,zip64:o}){let s=24,a=Math.min(s,Math.max(0,t.size-e)),c=a?await ot(t,e,a):j,u=G(c),A=[[o,!0],[o,!1],[!o,!0],[!o,!1]].map(([I,l])=>Aa(u,I,l)).filter(I=>I&&I.compressedSize==r&&I.uncompressedSize==i);return A.find(I=>I.crc32==n)||A[0]||Aa(u,o,!0)||Aa(u,o,!1)}async function Cd(t,e,{crc32:n,compressedSize:r,uncompressedSize:i,extraFieldZip64:o}){let s=await Sf(t,e,{crc32:n,compressedSize:r,uncompressedSize:i,zip64:!!o});if(s&&s.compressedSize==r&&s.uncompressedSize==i)return Oo(s.zip64,s.signature)}function Aa(t,e,n){let r=n?4:0;if(t.byteLength<Oo(e,n)||n&&k(t,0)!=134695760)return O;let i=k(t,r),o,s;try{e?(o=Mt(t,r+4),s=Mt(t,r+12)):(o=k(t,r+4),s=k(t,r+8))}catch{return O}return{signature:n,zip64:e,crc32:i,compressedSize:o,uncompressedSize:s}}function Oo(t,e){return(t?20:12)+(e?4:0)}function Bn(t,e){return t.getDiskOffset?t.getDiskOffset(e):0}async function Fd(t){return await mf(t)==134695760}async function bd(t){let e=await mf(t);return e==134695760||e==808471376}async function mf(t){let e=await ot(t,0,4);return k(G(e))}function Df(t){return t===Ue||t===wi||t===de}function Ud(t,e,n){return Math.min(t,n?e*Rd:e)}function Qa(t,e){return uf(t,uf(e,wi))}function uf(t,e){let n=t[cs];if(n!==O){if(!Df(n))throw new Error(Ua);return n}let r=t[os];return r===O?e:r?Ue:e==de?de:wi}function Md(t,e){return t===O?e!=de:!!t}function xd(t,e){return t===O?e==Ue:!!t}function Hd(t,e){if(t===O)return e;if(!Df(t))throw new Error(Ma);return t}function Bd(t,e){if(e==de)return!1;let n=t.split("/");return n.length>1&&n[n.length-1]===""&&n.pop(),Hc.test(t)||t.startsWith("/")||t.startsWith("\\")||Bc.test(t)?!0:e==Ue&&(n.includes(".")||n.includes("")||t.includes("\0"))}function wf(t,e){if(t!==O){let n=Re(t);if(typeof n!=xc||Number.isNaN(n)||n<0)throw new Error(xa);return n}return e==Ue?0:e==de?1/0:65535}async function hf(t,e,n){let{size:r}=t,i=Math.min(r,65557),o={remaining:dd},s,a,c=0;for await(let[u,A,I,l,E]of gf(t,i)){let R=W(u,l+20);if(E+22+R==r){let _=await pf(t,u,A,l,E,r,o);if(_==Ro){if(s||(s=Sa(I,l,E)),c++,!e||c>1)break}else _==Ja&&!a&&(a=Sa(I,l,E))}}return s||(s=a),s||(s=await Yd(t,n,o)),{endOfDirectoryInfo:s,endOfDirectoryReachingEndCount:c}}async function Yd(t,e,n){let{size:r}=t,i=Math.min(r,e==1/0?r:65557+e),o,s;for await(let[a,c,u,A,I]of gf(t,i)){let l=Sa(u,A,I);o||(o=l);let E=await pf(t,a,c,A,I,r,n);if(E==Ro)return l;E==Ja&&!s&&(s=l)}return s||o}async function*gf(t,e){let n=t.size-e,r=await ot(t,n,e),i=G(r);for(let o=r.length-22;o>=0;o--)k(i,o)==101010256&&(yield[i,n,r,o,n+o])}function Sa(t,e,n){return{offset:n,buffer:new Uint8Array(t.subarray(e,e+22)).buffer}}async function pf(t,e,n,r,i,o,s){let a=W(e,r+10),c=k(e,r+12),u=k(e,r+16);if(a==65535||c==4294967295||u==4294967295)return await _f(t,e,n,i-20,o,s)==117853008?Ro:of;if(!a&&!c)return Ja;let A=W(e,r+6);for(let I of[i-c,Bn(t,A)+u])if(await _f(t,e,n,I,o,s)==33639248)return Ro;return of}async function _f(t,e,n,r,i,o){if(r<0||r+4>i)return O;if(r>=n)return k(e,r-n);if(o.remaining>0){o.remaining--;let s=await ot(t,r,4);return k(G(s),0)}return O}function vd(t,e,n,r,i){let{rawFilename:o}=t,s=!i,a=t.decryptedDirectory&&(e.rawBitFlag&8192)==8192;r&&!a&&(n.length!=o.length||n.some((c,u)=>c!=o[u]))&&jt(s,i,Ka),(e.rawBitFlag&nf)!=(t.rawBitFlag&nf)&&jt(s,i,ja),e.compressionMethod!=t.compressionMethod&&jt(s,i,qa),!e.bitFlag.dataDescriptor&&!a&&(e.crc32||e.compressedSize||e.uncompressedSize)&&(e.crc32!=t.crc32||e.compressedSize!=t.compressedSize||e.uncompressedSize!=t.uncompressedSize)&&jt(s,i,Co)}function Gd(t,e,n){let{dataDescriptor:r}=e,i=t.decryptedDirectory&&(e.rawBitFlag&8192)==8192;r&&!i&&(t.crc32!==O&&r.crc32!=t.crc32||r.compressedSize!=t.compressedSize||r.uncompressedSize!=t.uncompressedSize)&&jt(!n,n,Co)}function jt(t,e,n){t?co(n):wt(e,n)}function co(t){let e=new Error(Ca);throw e.reason=t,e}function Et(t,e,n){return e[n]===O?t.options[n]:e[n]}function Tf(t,e,n){return je(Et(t,e,n))}function kd(t){let e=(t&4294901760)>>16,n=t&65535,r=new Date(1980+((e&65024)>>9),((e&480)>>5)-1,e&31,(n&63488)>>11,(n&2016)>>5,(n&31)*2,0);return r<be?be:r}function Ia(t){return new Date(Number(t/BigInt(1e4)-BigInt(116444736e5)))}function Ge(t,e){return t.getUint8(e)}function W(t,e){return t.getUint16(e,!0)}function k(t,e){return t.getUint32(e,!0)}function Mt(t,e){let n=t.getBigUint64(e,!0);if(n>Td)throw new Error(Ha);return Number(n)}var En,pa,lo,La,Pa,fo,ya,Ca,Fa,ba,Ua,Ma,xa,Ha,Ba,Ya,va,yo,Ga,uo,_o,To,ka,Va,Xa,Za,za,Hn,Wa,Ka,ja,qa,Co,ud,tf,_d,ef,nf,df,Rf,rf,Td,dd,Rd,of,Ja,Ro,un,Ao,Oa,$a=ct(()=>{It();Ie();Qe();eo();so();Ms();qe();Bs();gn();Dn();Nr();Ta();Ar();En="File format is not recognized",pa="End of central directory not found",lo="End of Zip64 central directory locator not found",La="Central directory header not found",Pa="File contains encrypted entry",fo="Split zip file",ya="Entry data out of bounds",Ca="Ambiguous archive",Fa="Encrypted central directory is not supported",ba="Unsafe filename",Ua="Invalid strictness (must be 'strict', 'balanced' or 'tolerant')",Ma="Invalid filenameValidation (must be 'strict', 'balanced' or 'tolerant')",xa="Invalid maxAppendedDataSize (must be a number greater than or equal to 0)",Ha="64-bit value exceeds Number.MAX_SAFE_INTEGER",Ba="unsorted central directory",Ya="unknown version needed to extract",va="compressed patched data",yo="malformed extra field",Ga="unknown zip64 extensible data",uo="wrapped entries count",_o="appended data",To="prepended data",ka="prepended central directory",Va="trailing central directory data",Xa="mismatched central directory offset",Za="missing zip64 extra field",za="duplicate filename",Hn="mismatched zip64 end of central directory record",Wa="multiple end of central directory records",Ka="mismatched local file header (filename)",ja="mismatched local file header (general purpose bit flag)",qa="mismatched local file header (compression method)",Co="mismatched local file header (crc32 or sizes)",ud=63,tf="utf-8",_d="UTF8",ef="cp437",nf=2121,df=1,Rf=[[br,4294967295],[zs,4294967295],[Ws,4294967295],[Ks,65535]],rf={65535:{getValue:k,bytes:4},4294967295:{getValue:Mt,bytes:8}},Td=BigInt(Number.MAX_SAFE_INTEGER),dd=64,Rd=1032,of=0,Ja=1,Ro=2,un=class{constructor(e,n={}){Object.assign(this,{reader:new we(e),options:n||{},readRanges:{indexes:new Set,sortedRanges:[],pendingRanges:[]},entriesMissingZip64ExtraField:new WeakSet})}async*getEntriesGenerator(e={}){let n=this,r=Tr(Et(n,e,We));Pt(r);let{reader:i}=n;if(await Dt(i),Pt(r),i.size===O||!i.readUint8Array){let z=r?Wt(i.readable).pipeThrough(new TransformStream,{signal:r}):i.readable;i=new te(await Ne(z)),await Dt(i),Pt(r)}if(i.size<22)throw new Error(En);let o=n.warnings=[],s=Qa(e,n.options),a=s==Ue,c=s!=de,u=wf(Et(n,e,Es),s),A=Hd(Et(n,e,lE),s),I=Et(n,e,fE),{endOfDirectoryInfo:l,endOfDirectoryReachingEndCount:E}=await hf(i,c,u);if(Pt(r),!l)throw await Fd(i)?new Error(fo):new Error(pa);c&&E>1&&co(Wa);let R=G(l),_=k(R,12),T=k(R,16),f=l.offset,d=W(R,20),N=f+22+d,S=i.size-N;S>u&&co(_o),S>0&&wt(o,_o);let D=W(R,4),g=i.lastDiskNumber||0,p=W(R,6),w=W(R,10),m=0,B,y,C,h,L=56,V,X=T==4294967295||_==4294967295||w==65535||p==65535;if(T!=4294967295&&p!=65535&&(T+=Bn(i,p)),X){let z=l.offset>=20?await ot(i,l.offset-20,20):j,P=G(z);if(z.length==20&&k(P,0)==117853008){T=Bn(i,k(P,4))+Mt(P,8);let nt=await ot(i,T,56),v=G(nt);if(nt.length<56||k(v,0)!=101075792){let Tt=l.offset-20,it=Tt-56;if(await Io(i,it,101075792)||(it=await Od(i,Tt)),it!==O&&it>=0&&T!=it){let Qt=T;T=it,T>Qt&&(m=T-Qt),nt=await ot(i,T,56),v=G(nt)}}if(nt.length<56||k(v,0)!=101075792)throw new Error(lo);if(C=!0,h=Mt(v,4)>44,h){let Tt=Math.min(Mt(v,4)-44,i.size-T-56);if(Tt>0){L+=Tt;let it=await ot(i,T+56,Tt);V=Dd(it)}}D==65535?D=k(v,16):D!=k(v,16)&&jt(a,o,Hn),p==65535?p=k(v,20):p!=k(v,20)&&jt(a,o,Hn),w==65535?w=Mt(v,32):w!=Mt(v,32)&&jt(a,o,Hn),_==4294967295?_=Mt(v,40):_!=Mt(v,40)&&jt(a,o,Hn),T=Bn(i,p)+Mt(v,48)+m}else if(T==4294967295||_==4294967295||p==65535)throw new Error(lo)}let Y=_,$=l.offset-(C?L+20:0);if(g!=D)throw new Error(fo);if(T<0)throw new Error(En);let Z=0,K=T<i.size?await ot(i,T,_):j;Pt(r);let F=G(K);if(_){let z=$-_;if(T!=z&&p==D){let P=K.length>=4&&(k(F,Z)==33639248||!!(V&&V.compressedSize)||da(F));if(!P&&z<0)throw new Error(En);let nt=!P;if(z>=0&&z+4<=i.size){let v=await af(i,z);if(!v){let Tt=await Id(i,$),it=Tt-_;Tt!==O&&it>=0&&await af(i,it)&&(z=it,v=!0)}P&&(nt=v)}if(nt&&z!=T){let v=T;T=z,K=await ot(i,T,_),F=G(K);let Tt=T-v,{localHeaderFound:it,shiftedLocalHeaderFound:Qt}=await Nd(i,K,F,Tt);Tt>0&&!(it&&!Qt)?(m+=Tt,B=P):(jt(a,o,Xa),Tt<0&&!it&&Qt&&(m+=Tt))}}if(K.length<4)throw new Error(En)}else!w&&T<$&&p==D&&(m+=$-T,T=$);let at=$-T;if(_!=at&&at>=0&&p==D&&(_=at,K=await ot(i,T,_),F=G(K)),T<0||T>=i.size)throw new Error(En);n.directoryOffset=T,n.directoryLength=Y;let Ot=Tf(n,e,uE),Nt,Vt;if(Ot&&w&&K.length>=4&&k(F,0)!=33639248&&(h||da(F))){let z=md(V,Y,K.length);Vt=K.subarray(z),K=await Ot(K.subarray(0,z),V),F=G(K),Y=K.length,Nt=!0}V&&!Nt&&(K.length<4||k(F,0)==33639248)&&wt(o,Ga),y=T;let Ft=Et(n,e,Yc),St=Et(n,e,vc),Xt=new Set,Zt,ee=-1/0,ue=!a&&!C;!w&&ue&&(w=sf(F,K,Z),w&&wt(o,uo));let Jt=Object.assign({},n.options,e,{[cs]:s});delete Jt[os],delete Jt.onprogress,Jt[We]=n.options[We],Pt(r);for(let z=0;z<w;z++){let P=new Oa(i,Jt);if(Z+46>K.length||k(F,Z)!=33639248)throw z==0&&!Nt&&(h||da(F))?new Error(Fa):new Error(La);Of(P,F,Z+6);let nt=!!P.bitFlag.languageEncodingFlag,v=Z+46,it=v+P.filenameLength+P.extraFieldLength,Qt=W(F,Z+4),ci=Qt>>8==0,ts=Qt>>8==3,Ei=W(F,Z+32),li=it+Ei,sr=new Uint8Array(K.subarray(v,li)),In=sr.subarray(0,P.filenameLength),On=sr.subarray(P.filenameLength+P.extraFieldLength),Pe=nt||!Ft&&Us(In),fi=nt||!St&&Us(On),ui=k(F,Z+38),ye=ui&255,ar={readOnly:!!(ye&1),hidden:!!(ye&2),system:!!(ye&4),directory:!!(ye&16),archive:!!(ye&32)},Nn=k(F,Z+42),Ce=Tf(n,e,Gc)||pr,_e=Pe?tf:Ft||ef,_i=fi?tf:St||ef,ht=Ce(In,_e,mi);ht===O&&(ht=pr(In,_e));let cr=Ce(On,_i,Di);cr===O&&(cr=pr(On,_i)),Object.assign(P,{index:z,decryptedDirectory:Nt,versionMadeBy:Qt,msDosCompatible:ci,zip64:!1,compressedSize:0,uncompressedSize:0,commentLength:Ei,offset:Nn,diskNumberStart:W(F,Z+34),internalFileAttributes:W(F,Z+36),externalFileAttributes:ui,msdosAttributesRaw:ye,msdosAttributes:ar,rawFilename:In,filenameUTF8:Pe,commentUTF8:fi,rawExtraField:sr.subarray(P.filenameLength,P.filenameLength+P.extraFieldLength),rawComment:On,filename:ht,comment:cr});let Er;try{Er=Nf(P,P,F,Z+6)}catch(dt){if(a||dt.message!=Te)throw dt;P.zip64ExtraFieldMissing=!0,wt(o,Za,P.filename)}if(ht=P.filename,I){let dt=I(ht);dt!==O&&(ht=P.filename=dt)}if(Bd(ht,A)){let dt=new Error(ba);throw dt.filename=ht,dt}if(Er&&wt(o,yo,ht),P.zip64ExtraFieldMissing&&P.offset==4294967295)y=0;else{P.offset+=m;let dt=Bn(i,P.diskNumberStart)+P.offset;y=Math.min(dt,y),dt<ee&&wt(o,Ba,ht),ee=dt}(P.version&255)>ud&&wt(o,Ya,ht),(P.rawBitFlag&32)==32&&wt(o,va,ht),Xt.has(P.filename)&&(Zt=!0),Xt.add(P.filename);let Lt=P.externalFileAttributes>>16&65535;P.unixMode===O&&(Lt&16877)!=0&&(P.unixMode=Lt);let Ti=!!(P.unixMode&2048),m_=!!(P.unixMode&1024),D_=!!(P.unixMode&512),Fc=((P.unixMode===O?Lt:P.unixMode)&61440)==40960,w_=P.unixMode!==O&&(P.unixMode&61440)==16384,h_=(Lt&61440)==16384,es=w_||h_||ci&&ar.directory||P.filename.endsWith("/"),g_=!Fc&&!es&&(P.unixMode!==O?(P.unixMode&73)!=0:ts&&(Lt&73)!=0);Object.assign(P,{setuid:Ti,setgid:m_,sticky:D_,symlink:Fc,unixExternalUpper:Lt,executable:g_,directory:es,zipCrypto:P.encrypted&&!P.extraFieldAES&&!P.bitFlag.strongEncryption});let Fe=new he(P);if(P.zip64ExtraFieldMissing&&n.entriesMissingZip64ExtraField.add(Fe),e[is]&&!es&&(Fe[is]=async dt=>{let Xe=Object.create(Fe);return await If(P,Xe,dt),Xe}),Fe.getData=(dt,Xe)=>P.getData(dt,Fe,n,Xe),Fe.arrayBuffer=async dt=>{let Xe=new TransformStream,Uc=Ne(Xe.readable).then(p_=>p_.arrayBuffer());return Uc.catch(()=>{}),await P.getData(Xe,Fe,n,Object.assign({},dt,{preventClose:!1})),Uc},Z=li,z==w-1&&ue){let dt=sf(F,K,Z);dt&&(w+=dt,wt(o,uo))}let{onprogress:bc}=e;if(bc)try{await bc(z+1,w,new he(P))}catch{}Pt(r),yield Fe,Pt(r)}let bt=Z,ut=Ra(K.subarray(Z))||(Nt?Ra(Vt):O);if(!ut&&!Nt){let z=T+Z,P=Math.min($-z,65541);P>=6&&(ut=Ra(await ot(i,z,P)))}ut&&(n.digitalSignature=ut,bt=Z+6+ut.length),(Z!=Y&&bt!=Y||!Nt&&Z!=_&&bt!=_)&&jt(a,o,Va),Zt&&jt(a,o,za);let zt=Et(n,e,kc),Rt=Et(n,e,Vc),et=(a||zt)&&w&&y==4&&await bd(i)?4:0;return a&&(m>0||w&&y>et)&&co(To),(m>0||w&&y>4)&&wt(o,To),B&&wt(o,ka),zt&&(n.prependedData=y>et?await ot(i,et,y-et):j),n.comment=d?await ot(i,f+22,d):j,Rt&&(n.appendedData=N<i.size?await ot(i,N,i.size-N):j),Pt(r),!0}async getEntries(e={}){let n=[];for await(let r of this.getEntriesGenerator(e))n.push(r);return n}async close(){let{reader:e}=this;!e.readUint8Array&&e.readable&&!e.readable.locked&&await e.readable.cancel()}[di](){return this.close()}},Ao=class{constructor(e={}){let n,{readable:r,writable:i}=new TransformStream({start(c){n=c}}),o=new un(r,e),s=o.getEntriesGenerator(),a=new Set;this.readable=new ReadableStream({async pull(c){let{done:u,value:A}=await s.next();if(u)return c.close();let I=Ad(A,a),l={...A,readable:I.readable};delete l.getData,Object.defineProperties(l,{localDirectory:{get:()=>A.localDirectory,enumerable:!0},warnings:{get:()=>A.warnings,enumerable:!0}}),c.enqueue(l)},async cancel(c){let u=Array.from(a);a.clear(),n.error(c),await Promise.allSettled(u.map(A=>A.cancel(c))),await Promise.allSettled([s.return(),o.close()])}}),this.writable=i}};Oa=class{constructor(e,n){Object.assign(this,{reader:e,options:n})}async getData(e,n,r,i={}){let o=this,{readRanges:s,directoryOffset:a}=r,c=Ae(),{reader:u,index:A,extraFieldAES:I,extraFieldZip64:l,compressionMethod:E,bitFlag:R,rawBitFlag:_,crc32:T,rawLastModDate:f,uncompressedSize:d,compressedSize:N}=o,{dataDescriptor:S}=R,D=Et(o,i,Ri),g=Et(o,i,Ai),p=dr(Et(o,i,ur)),w=!!p,m=p===!0;if(gi(D,g),D=D&&D.length?D:O,g=g&&g.length?g:O,I&&I.originalCompressionMethod!=99)throw new Error(Se);let{offset:B,checkLocalDirectory:y,localDirectory:C,warnings:h}=await If(o,n,i),{dataOffset:L}=C,V=Et(o,i,Xc),X=o.encrypted&&(!m||V),Y=X&&o.zipCrypto;if(X&&(o.rawBitFlag&64)==64)throw new Error(ze);let $=w?O:xi(E);if(E!=0&&E!=8&&E!=9&&!$&&!w)throw new Error(Se);if(X){if(!Y&&(I.strength<1||I.strength>3))throw new Error(ze);if(!D&&!g)throw new Error(Pa)}if(L+N>Math.min(u.size,a))throw new Error(ya);let Z=N,K=Tr(Et(o,i,We));Pt(K);let F=Et(o,i,zc),at=Et(o,i,Zc);at&&(F=!0);let{onstart:Ot,onprogress:Nt,onend:Vt}=i,Ft=E!=0&&!w,St=w?N-Br(X,Y,I&&I.strength):d,Xt=E==9,Zt=Et(o,i,Oi);Xt&&(Zt=!1);let ee=Et(o,i,qc),ue=(ee===O?Et(o,i,jc):ee)&&!w&&(!X||Y||I&&I.vendorVersion==df),Jt={options:{codecType:zi,password:D,rawPassword:g,zipCrypto:Y,encryptionStrength:I&&I.strength,checkCrc32:ue,checkAuthenticationCode:Et(o,i,Jc),passwordVerification:Y&&(S?f>>>8&255:T>>>24&255),outputSize:St,crc32:T,compressed:Ft,encrypted:X,useWebWorkers:Et(o,i,Ii),useCompressionStream:Zt,deflate64:Xt,format:$?$.format:O,codecURI:$?$.codecURI:O,compressionMethod:E,rawBitFlag:_,checkPasswordOnly:V},config:c,streamOptions:{signal:K,size:Z,onstart:Ot,onprogress:Nt,onend:Vt}};F&&(await Ld({reader:u,fileEntry:n,index:A,offset:B,crc32:T,compressedSize:N,uncompressedSize:d,dataOffset:L,dataDescriptor:S||C.bitFlag.dataDescriptor,extraFieldZip64:l||C.extraFieldZip64,readRanges:s}),Gd(o,C,y?O:h));let bt,ut,zt;try{if(!at){V&&(e=new WritableStream),e=new on(e),await Dt(e,Ud(St,N,Ft)),{writable:bt}=e;let Rt=Wt(u.createReadable({offset:L,size:Z})),{outputSize:et}=await to({readable:Rt,writable:bt},Jt);if(Pt(K),et!=St)throw Object.assign(new Error(De),{outputSize:et});e.size+=et}}catch(Rt){if(gt(Rt)&&Rt.outputSize!==O&&(e.size+=Rt.outputSize),!V||!gt(Rt)||Rt.message!=Oe)throw ut=Rt,zt=!0,Rt}finally{let Rt=!oo(e)&&Et(o,i,Ni);if(bt&&!bt.locked){let et=bt.getWriter();try{!zt&&et.desiredSize===null?await et.closed:!Rt&&zt?await et.abort(ut).catch(()=>{}):Rt||await et.close()}finally{et.releaseLock()}}}return V||at?O:e.getData?e.getData():bt}}});var f0={};Mc(f0,{BlobReader:()=>te,ZipReader:()=>un});Ie();It();qe();Dn();Wi();qi();var Ml={type:"module"},ys="error",wT="messageerror",xl="abort",Hl,Ps,Bl;Fl(hT);function hT(t,e){let{baseURI:n,chunkSize:r,workerStartupTimeout:i}=e,{wasmURI:o}=e;if(!t.interface){typeof o==st&&(o=o());let s;try{s=Ji(t.workerURI,n,t)}catch{return ps(t),Ls(t,e)}Object.assign(t,{worker:s,workerAlive:!1,terminated:!1,startupError:null,interface:{run:async()=>{try{return await gT(t,{chunkSize:r,wasmURI:o,baseURI:n,workerStartupTimeout:i})}catch(a){if(a&&a.workerStartupFailed)return ps(t),Yl(t),ji(t,e);if(a&&a.codecImportFailed){if(t.reader)return Yl(t),ji(t,e);t.onTaskFinished()}throw a}}}})}return t.interface}async function gT(t,e){if(!t.worker){let{startupError:l}=t;t.startupError=null;let E=l||new Error(en);throw E.workerStartupFailed=!0,E}let n,r,i=new Promise((l,E)=>{n=l,r=R=>{let{outputSize:_,workerOptions:T}=t;if(T.outputSize=_,gt(R))try{R.outputSize=_}catch{}E(R)}});Object.assign(t,{reader:null,writer:null,outputSize:0,destinationFailed:!1,destinationError:null,resolveResult:n,rejectResult:r,result:i});let{readable:o,options:s}=t,{writable:a,closed:c,abortPipe:u}=pT(t.writable,t);try{Cs({type:gl,options:s,config:e},t)}catch(l){u();try{await c}catch{}throw t.onTaskFinished(),l}Object.assign(t,{reader:o.getReader(),writer:a.getWriter()});let{workerStartupTimeout:A}=e;!t.workerAlive&&Number.isFinite(A)&&A>=0&&(t.startupTimeout=setTimeout(()=>LT(t),A));try{let l=await i;return await I(),await c,l}catch(l){await I(),u();try{await c}catch{}let{outputSize:E,workerOptions:R,destinationFailed:_,destinationError:T}=t;R.outputSize=E;let f=gt(l)&&(l.codecImportFailed||l.workerStartupFailed),d=_&&!f?T:l;if(gt(d))try{d.outputSize=E}catch{}throw d}async function I(){if(!a.locked)try{await a.getWriter().close()}catch{}}}function pT(t,e){let n=new AbortController,r,{writable:i,readable:o}=new TransformStream({transform(c,u){e.outputSize+=c.length,u.enqueue(c)}}),s=o.pipeTo(t,{preventClose:!0,preventAbort:!0,signal:n.signal});s.catch(c=>{r||Object.assign(e,{destinationFailed:!0,destinationError:c})});let{signal:a}=e.workerOptions.streamOptions;if(a){let c=()=>n.abort(a.reason),u=()=>a.removeEventListener(xl,c);a.addEventListener(xl,c),s.then(u,u)}return{writable:i,closed:s,abortPipe:()=>{r=!0,n.abort()}}}function Yl(t){let{reader:e}=t;e&&e.releaseLock(),t.reader=null,t.writer=null}function Fs(t){let{worker:e}=t;if(e)try{e.terminate()}catch{}t.interface=null}function Ji(t,e,n,r,i=!0){let{createWorker:o}=n,s,a,c;if(o)s=o();else if(Ps===O||Hl!==t){let u=typeof t==st;u?a=t(i):a=t;let A=a.startsWith("data:"),I=a.startsWith("blob:");if(A||I){r===O&&(r=!1),r&&(c=Ml);try{s=new Worker(a,c)}catch(l){if(I)try{URL.revokeObjectURL(a)}catch{}if(u&&I)return Ji(t,e,n,r,!1);if(r)throw l;return Ji(t,e,n,!0,!1)}}else{r===O&&(r=!0),r&&(c=Ml);try{a=new URL(a,e)}catch{}try{s=new Worker(a,c)}catch(l){if(r)return Ji(t,e,n,!1,i);throw l}}Hl=t,Ps=a,Bl=c}else s=new Worker(Ps,Bl);return s.addEventListener(hl,u=>{n.workerAlive=!0,Gl(n),PT(u,n)}),s.addEventListener(ys,u=>vl(u,n)),s.addEventListener(wT,u=>vl(u,n)),s}function LT(t){if(t.startupTimeout=null,t.workerAlive)return;let{rejectResult:e,writer:n}=t;if(Fs(t),t.worker=null,e){let r=new Error(en);r.workerStartupFailed=!0,e(r),n&&n.releaseLock()}}function Gl(t){let{startupTimeout:e}=t;e&&(clearTimeout(e),t.startupTimeout=null)}function vl(t,e){t.preventDefault&&t.preventDefault(),Gl(e);let{workerAlive:n,rejectResult:r,writer:i,onTaskFinished:o}=e;Fs(e),n||(e.worker=null);let s=t.error||new Error(t.message||ys);n||(s=Object.assign(new Error(s.message||ys),{workerStartupFailed:!0}),e.startupError=s),r&&(r(s),i&&i.releaseLock(),n&&o())}function Cs(t,{worker:e,writer:n}){try{let{value:r}=t;if(r){t.value=_s(r);try{e.postMessage(t,[t.value.buffer])}catch{e.postMessage(t)}}else e.postMessage(t)}catch(r){throw n&&n.releaseLock(),r}}async function PT({data:t},e){let{type:n,value:r,messageId:i,result:o,error:s,errorValue:a}=t,{reader:c,writer:u,resolveResult:A,rejectResult:I,onTaskFinished:l,generation:E}=e,R=()=>e.generation!=E;try{if(s)_(yT(s,a));else{if(n==pl){let{value:d,done:N}=await c.read();R()||Cs({type:Ds,value:d,done:N,messageId:i},e)}if(n==Ds){let d=new Uint8Array(r);await u.ready,await u.write(d),R()||Cs({type:Ll,messageId:i},e)}n==Pl&&T(o)}}catch(d){R()||(Fs(e),_(d))}function _(d){R()||(I(d),f(),gt(d)&&d.codecImportFailed||l())}function T(d){R()||(A(d),f(),l())}function f(){u&&u.releaseLock()}}function yT(t,e){let{message:n,stack:r,code:i,name:o,outputSize:s,cause:a,codecImportFailed:c}=t,u;if(e?u=e.value:u=Object.assign(new Error(n),{stack:r,code:i,name:o}),gt(u))try{s!==O&&(u.outputSize=s),c&&(u.codecImportFailed=!0),a&&(gt(u.cause)||(u.cause=Object.assign(new Error(a.message),{name:a.name})),a.code!==O&&u.cause.code!==a.code&&(u.cause.code=a.code)),e&&(u.name!==o&&(u.name=o),u.code!==i&&(u.code=i))}catch{}return u}$a();It();Ie();Qe();qi();eo();so();Li();qe();Bs();gn();Dn();Ta();Ar();var cc="File already exists",Ec="Zip file comment exceeds 64KB",Gf="Invalid zip file comment (must be a Uint8Array)",kf="File entry comment exceeds 64KB",Vf="Invalid file entry comment (must be a string)",Xf="Invalid date (must be a valid Date instance)",Zf="File entry name exceeds 64KB",lc="Invalid version (must be integer 0..65535)",zf="The strength must equal 1, 2, or 3",Wf="Encryption is not supported in USDZ files",Kf="Split zip files are not supported in USDZ files",jf="Encryption is not supported when the 'passThrough' option is set to true (use 'compressed' instead)",qf="Invalid extra field (must be a Map)",Jf="Invalid extra field type (must be integer 0..65535)",Qf="Invalid extra field data (must be a Uint8Array)",Bo="Extra field data exceeds 64KB",$f=-2147483648,tu=2147483647,Ff=BigInt(0),bf=BigInt("0x7fffffffffffffff"),Yo="Zip64 is not supported (set the 'zip64' option to 'true')",eu="Undefined uncompressed size",nu="Undefined compression method",ru="Undefined CRC32";var iu="Undefined reader",ou="Invalid reader (must be a Reader instance, a ReadableStream instance, or an object with a 'readable' property)",su="Zip file not empty",au="Invalid uid (must be integer 0..2^32-1)",cu="Invalid gid (must be integer 0..2^32-1)",Eu="Invalid UNIX mode (must be integer 0..65535)",lu="Invalid unixExtraFieldType (must be 'infozip' or 'unix')",fu="uid/gid must be 0..65535 for unixExtraFieldType 'unix' (use 'infozip' for larger ids)",uu="Invalid msdosAttributesRaw (must be integer 0..255)",_u="Invalid externalFileAttributes (must be a 32-bit integer)",Tu="Invalid internalFileAttributes (must be integer 0..65535)",du="Invalid msdosAttributes (must be an object with boolean flags)",Ru="Invalid level (must be integer 0..9)",Au="Invalid uncompressedSize option (must be a non-negative integer)",Iu="Signature data exceeds 64KB",Ou="Invalid entry option (must be an entry returned by ZipReader#getEntries())",Nu="The last modification date of an entry encrypted with ZipCrypto cannot be changed when passThrough is set",$d=-2147483648,Su="compression unavailable",mu="clamped last modification date",Uf=new Uint8Array([7,0,2,0,65,69,3,0,0]),tR=4,eR=9,nR=67,rR=32,iR=126,oR=1,Mo="infozip",xo="unix",sR=[8,9,5,3],aR=9,ic=class{constructor(e,n={}){e=new on(e);let{availableSize:r=Ze,maxSize:i=Ze}=e,o=r>0&&r!==Ze&&i>0&&i!==Ze;if(o&&n[Ke])throw new Error(Kf);Object.assign(this,{writer:e,addSplitZipSignature:o,options:n,fileEntries:new Map,filenames:new Set,offset:n[_r]===O?e.size||e.writable.size||0:n[_r],initialOffset:n[_r]===O?0:n[_r]-(e.size||e.writable.size||0),pendingAddFileCalls:new Set,pendingErrors:[],activeEntries:0,pendingEntries:[],warnings:[],bufferedWrites:0,directWrites:0,lastFileEntry:O,archiveClosed:!1})}prependZip(e){return tc(this,lR(this,e))}appendZip(e,n={}){return tc(this,wu(this,e,n))}add(e="",n,r={}){let i=this,{pendingAddFileCalls:o}=i,s=fR(i,e,n,r);o.add(s);let a=()=>o.delete(s);return Promise.prototype.then.call(s,a,a),tc(i,s)}remove(e){let{filenames:n,fileEntries:r}=this;if(typeof e==ne&&(e=r.get(e)),e&&e.filename!==O){let{filename:i}=e;if(n.has(i)&&r.has(i))return n.delete(i),r.delete(i),!0}return!1}close(e=j,n={}){let r=this;return r.archiveClosed?Promise.resolve(Du(r.writer)):(r.pendingClose||(r.pendingClose=cR(r,e,n).finally(()=>r.pendingClose=O)),r.pendingClose)}[di](){return this.close()}};async function cR(t,e,n){let{pendingAddFileCalls:r,writer:i}=t,{writable:o}=i;if(!(e instanceof Uint8Array))throw new Error(Gf);if(q(e)>65535)throw new Error(Ec);for(;r.size;)await Promise.allSettled(Array.from(r));await Promise.allSettled(t.pendingErrors.map(c=>c.recorded));let s=t.pendingErrors.filter(c=>c.failed&&!c.observed);if(s.length){let c=s.map(A=>A.error);s.forEach(A=>A.observed=!0);let[u]=c;try{u.entryErrors=c}catch{}throw u}return await pR(t,e,n),t.archiveClosed=!0,!oo(i)&&J(t,n,Ni)||await o.getWriter().close(),Du(i)}var oc=class extends Promise{then(e,n){let{watcher:r}=this;return r&&(r.observed=!0),super.then(e,n)}};function Du(t){return t.getData?t.getData():t.writable}function tc(t,e){let n=new oc((i,o)=>Promise.prototype.then.call(e,i,o)),r={};return n.watcher=r,r.recorded=Promise.prototype.then.call(n,O,i=>Object.assign(r,{failed:!0,error:i})),t.pendingErrors.push(r),n}async function wu(t,e,n={}){let{pendingAddFileCalls:r,filenames:i,fileEntries:o}=t,s=je(n.filter),a=OE(n.readerOptions);for(;r.size;)await Promise.allSettled(Array.from(r));let c,u=new Promise(l=>c=l);r.add(u);let A=[],I;try{e=new we(e),await Dt(e),(e.size===O||!e.readUint8Array)&&(e=new te(await Ne(e.readable)),await Dt(e));let{ZipReader:l,getEntryDataDescriptorLength:E}=await Promise.resolve().then(()=>($a(),Lf)),R=new l(e,a),_=[],T;try{T=await R.getEntries();for(let D of T)(!s||await s(D,ER(o,D.filename)))&&_.push(D)}finally{await R.close()}await Dt(t.writer);let{directoryOffset:f,entriesMissingZip64ExtraField:d}=R;_.forEach(D=>{let{filename:g}=D;if(d.has(D))throw new Error(Te);if(i.has(g))throw new Error(cc);i.add(g),A.push(g)}),t.writerLocked=!0;let{lockWriter:N}=t;t.lockWriter=new Promise(D=>I=()=>{t.writerLocked=!1,D()}),await N,t.addSplitZipSignature&&(delete t.addSplitZipSignature,(s||!await FR(e))&&(await Ee(t.writer,gu()),t.offset+=4));let S=await bR(t,e,T,_,f,!!s,E);_.forEach(D=>{let{version:g,rawLastModDate:p,rawFilename:w,rawBitFlag:m,uncompressedSize:B,compressedSize:y,extraFieldZip64:C}=D,{compressionMethod:h,rawExtraField:L}=D;L=hu(L||j),D.extraFieldAES&&(h=99);let V=q(L),X=!!C&&C.uncompressedSize!==O,Y=!!C&&C.compressedSize!==O,{headerArray:$,headerView:Z}=Pu({version:g,bitFlag:m,compressionMethod:h,uncompressedSize:B,compressedSize:y,rawLastModDate:p,rawFilename:w,zip64CompressedSize:Y,zip64UncompressedSize:X,extraFieldLength:V}),{crc32:K}=D;K!==O&&mt(Z,10,K);let{offset:F,diskNumberStart:at}=S.get(D);o.set(D.filename,Object.assign({},D,{zip64Enabled:!0,zip64UncompressedSize:X,zip64CompressedSize:Y,offset:F,diskNumberStart:at,zip64DiskNumberStart:!1,rawExtraFieldZip64:j,rawExtraFieldAES:j,rawExtraFieldExtendedTimestamp:j,rawExtraFieldNTFS:j,rawExtraFieldUnix:j,rawCentralExtraFieldUnix:j,rawExtraField:L,rawCentralExtraField:j,headerArray:$,headerView:Z}))})}catch(l){throw A.forEach(E=>i.delete(E)),l}finally{c(),r.delete(u),I&&I()}}function ER(t,e){let n=t.get(e);return n?new he(n):O}async function lR(t,e){if(t.filenames.size)throw new Error(su);await wu(t,e)}async function fR(t,e,n,r){r=Object.assign({},r);let i=r[ls];if(i!==O){let{entryOptions:o,passThroughOptions:s}=_R(i,dr(J(t,r,ur)),J(t,r,sn));delete r[ls],r=Object.assign(o,s,r)}if(J(t,r,an)&&!e.endsWith("/")&&(e+="/"),t.filenames.has(e))throw new Error(cc);t.filenames.add(e),t.activeEntries<Ae().maxWorkers?t.activeEntries++:await new Promise(o=>t.pendingEntries.push(o));try{return await uR(t,e,n,r)}catch(o){throw t.filenames.delete(e),o}finally{let o=t.pendingEntries.shift();o?o():t.activeEntries--}}async function uR(t,e,n,r){let i=dR(t,e,r);({name:e}=i);let o=RR(t,e,r),{comment:s}=o,a=r[Hr];t.fileEntries.set(e,O);let c=t.lastFileEntry,u={},A;o.resolvedOptions.keepOrder&&(u.lockFileEntry=new Promise(l=>A=l)),t.lastFileEntry=u;let I;try{let{resolvedOptions:l}=o;l.level!=0&&l.compressionMethod===O&&!l.passThroughCompression&&!await bl(Ae())&&(l.level=0,wt(t.warnings,Su,e));let E=await AR(t,n,o,r);({reader:n}=E);let R=Xr(t.writer),_=pe(t.writer),T=r.crc32===O?r[xr]:r.crc32,f=E.resolvedOptions.encrypted&&!l.zipCrypto;if(l.passThroughCompression&&!l.passThroughEncryption&&f&&(T=O),l.passThroughCompression&&n&&!f&&T===O)throw new Error(ru);r=Object.assign({},r,i.resolvedOptions,o.resolvedOptions,E.resolvedOptions,{signature:r[xr],crc32:T,offset:t.offset-R,diskNumberStart:_,[Ke]:t.options[Ke]});let d=SR(r);d.lastModDateClamped&&wt(t.warnings,mu,e);let N=wR(r),S=q(d.localHeaderArray,N.dataDescriptorArray);I=await OR(t,e,n,{headerInfo:d,dataDescriptorInfo:N,metadataSize:S,fileEntry:u,previousFileEntry:c,releaseLockFileEntry:A},r)}catch(l){throw t.fileEntries.delete(e),l}finally{A&&A(c&&c.lockFileEntry)}return Object.assign(I,{name:e,comment:s,extraField:a}),new he(I)}function _R(t,e,n){if(t===null||typeof t!=fr||Array.isArray(t))throw new Error(Ou);let{externalFileAttributes:r,versionMadeBy:i,comment:o,lastModDate:s,rawLastModDate:a,creationDate:c,lastAccessDate:u,uncompressedSize:A,encrypted:I,zipCrypto:l,crc32:E,compressionMethod:R,extraFieldAES:_,extraFieldUnix:T,internalFileAttributes:f,extraField:d,bitFlag:N,directory:S,uid:D,gid:g}=t,p={externalFileAttributes:r,versionMadeBy:i,comment:o,lastModDate:s,creationDate:c,lastAccessDate:u,internalFileAttributes:f,directory:S};N&&N.languageEncodingFlag&&(p[ss]=!0);let w=Ql(d);w&&(p[Hr]=w),(D!==O||g!==O)&&Object.assign(p,{uid:D,gid:g,unixExtraFieldType:T?xo:Mo});let m={};if(e&&!S){if(Object.assign(m,{uncompressedSize:A,crc32:E,compressionMethod:R}),e!==hi){if(I&&t.rawBitFlag&64)throw new Error(ze);Object.assign(m,{encrypted:I,zipCrypto:l,encryptionStrength:_?_.strength:O})}if(N&&(m.dataDescriptor=N.dataDescriptor,m[Si]=sR[N.level]),n===O)m.rawLastModDate=a;else if(e!==hi&&l&&(!N||N.dataDescriptor)&&n instanceof Date&&TR(n)!=(a>>>8&255))throw new Error(Nu)}return{entryOptions:p,passThroughOptions:m}}function TR(t){let e=new Date(Math.ceil(Math.floor(t.getTime()/1e3)/2)*2e3);return e<be?e=be:e>lr&&(e=lr),(e.getHours()<<3|e.getMinutes()>>3)&255}function dR(t,e,n){let r=J(t,n,ea),i=ae(t,n,ia,r?20:768),o=J(t,n,sa),s=ae(t,n,ca),a=ae(t,n,Ea),c=ae(t,n,la),u=J(t,n,aE),A=J(t,n,fa),I=J(t,n,ua),l=J(t,n,_a);if(Rr(i,65535,lc),Me(s,4294967295,au),Me(a,4294967295,cu),Me(c,65535,Eu),u!==O&&u!==Mo&&u!==xo)throw new Error(lu);if(u===xo&&(s!==O&&s>65535||a!==O&&a>65535))throw new Error(fu);u===O&&(s!==O||a!==O)&&(u=Mo);let E=ae(t,n,$s),R=J(t,n,ta)||O,_=s!==O||a!==O||c!==O||u||o,T=E!==O||R!==O;if(_?(r=!1,i=i&255|768):T&&(r=!0,i=i&255),Me(E,255,uu),R&&(typeof R!==fr||Array.isArray(R)))throw new Error(du);let f=ae(t,n,Qs),d=f!==O;if(d&&(!Number.isInteger(f)||f<$d||f>4294967295))throw new Error(_u);f>>>=0,!n[an]&&e.endsWith("/")&&(n[an]=!0);let N=J(t,n,an);if(N?(e.endsWith("/")||(e+="/"),d||(f=16,r||(f|=16877<<16))):!r&&!d&&(o?f=493<<16:f=420<<16),!r){let g=c!==O||!!(A||I||l),p=f>>16&65535;c=c===O?p:c&65535,A?c|=2048:A=!!(c&2048),I?c|=1024:I=!!(c&1024),l?c|=512:l=!!(c&512),(!d||g)&&(N?c=c&-61441|16384:c&61440||(c|=32768),f=((c&65535)<<16|f&65535)>>>0)}if(T){E===O&&(E=mR(R));let g=N?-240:-256;f=(f&g|E)>>>0}E=f&255,R=DR(E);let S=f>>16&65535,D=c!==O&&(c&61440)==40960;return{name:e,resolvedOptions:{versionMadeBy:i,msDosCompatible:!!r,externalFileAttributes:f,unixExternalUpper:S,uid:s,gid:a,unixMode:c,unixExtraFieldType:u,symlink:D,setuid:A,setgid:I,sticky:l,msdosAttributesRaw:E,msdosAttributes:R}}}function RR(t,e,n){let r=sc(t,n,sE)||xe,i=r(e,mi);if(i===O&&(i=xe(e)),q(i)>65535)throw new Error(Zf);let o=n[Fr]||"";if(typeof o!=ne)throw new Error(Vf);let s=r(o,Di);if(s===O&&(s=xe(o)),q(s)>65535)throw new Error(kf);let a=ae(t,n,ra);Me(a,65535,lc);let c=rc(t,n,sn,new Date),u=J(t,n,xn),A=rc(t,n,Ur),I=rc(t,n,Mr),l=ae(t,n,Js,0);Rr(l,65535,Tu);let E=dr(J(t,n,ur)),R=!!E,_=E===!0,T=J(t,n,Ri),f=J(t,n,Ai);gi(T,f),T=T&&T.length?T:O,f=f&&f.length?f:O;let d=ae(t,n,Qc,3),N=J(t,n,oa),S=J(t,n,$c,!0),D=J(t,n,tE),g=J(t,n,eE,!0),p=J(t,n,Ii),w=J(t,n,nE),m=sc(t,n,rE),B=J(t,n,iE,!0),y=Tr(J(t,n,We));Pt(y);let C=J(t,n,ss,!vf(i)||!vf(s)),h=J(t,n,aa),L=R||h===O?O:xi(h);if(!R&&h!==O&&h!==0&&h!==8&&!L)throw new Error(Se);let V=ae(t,n,Si);if(Me(V,aR,Ru),t.options[Ke]){if(T!==O||f!==O)throw new Error(Wf);V===O&&h===O&&(V=0)}R&&(V=Re(n[Si]));let X=J(t,n,Oi),Y=J(t,n,as);w&&Y===O&&(Y=!1),(Y===O||N&&!_)&&(Y=!0),V!==O&&V!=6&&(X=!1);let $=J(t,n,ao);if(!N&&(T!==O||f!==O)&&!(Number.isInteger(d)&&d>=1&&d<=3))throw new Error(zf);let Z=ec(n[Hr]),K=ec(n[cE]),F=ec(n[EE]);return{comment:o,resolvedOptions:{rawFilename:i,rawComment:s,version:a,lastModDate:c,rawLastModDate:u,lastAccessDate:A,creationDate:I,internalFileAttributes:l,passThroughCompression:R,passThroughEncryption:_,password:T,rawPassword:f,encryptionStrength:d,zipCrypto:N,extendedTimestamp:S,ntfsTimestamp:D,keepOrder:g,useWebWorkers:p,bufferedWrite:w,createTempStream:m,dataDescriptorSignature:B,signal:y,useUnicodeFileNames:C,compressionMethod:h,format:L?L.format:O,codecURI:L?L.codecURI:O,codecVersionNeeded:L?L.versionNeeded:O,level:V,useCompressionStream:X,dataDescriptor:Y,zip64:$,rawExtraField:Z,rawLocalExtraField:K,rawCentralExtraField:F}}}function ec(t){if(!t)return j;if(!(t instanceof Map))throw new Error(qf);let e=0,n=0;t.forEach((o,s)=>{if(Rr(s,65535,Jf),!(o instanceof Uint8Array))throw new Error(Qf);if(q(o)>65535)throw new Error(Bo);e+=4+q(o)});let r=new Uint8Array(e),i=G(r);return t.forEach((o,s)=>{ce(i,n,s),ce(i,n+2,q(o)),Wr(r,o,n+4),n+=4+q(o)}),r}async function AR(t,e,{resolvedOptions:n},r){if(n.passThroughCompression&&!e&&!J(t,r,an))throw new Error(iu);let i;if(e){if(e=new we(e),await Dt(e),!e.readUint8Array&&!e.readable)throw new Error(ou);({size:i}=e)}return Object.assign({reader:e},IR(t,!!e,i,n,r))}function IR(t,e,n,r,i){let{passThroughCompression:o,passThroughEncryption:s,zipCrypto:a,password:c,rawPassword:u,encryptionStrength:A}=r,{dataDescriptor:I,zip64:l,level:E,compressionMethod:R}=r,_=0,T=0,f=!1,d=Re(i[br]);if(Me(d,Number.MAX_SAFE_INTEGER,Au),o&&e){if(T=d,T===O)throw new Error(eu);if(R===O)throw new Error(nu)}let N=l===!0,S=J(t,i,na);if(e&&s&&!S&&q(c,u))throw new Error(jf);let D=e&&(!!(c&&q(c)||u&&q(u))||s&&S);e||(E=0,R=0);let g=Br(D,a,A);if(e)if(o)i.uncompressedSize=T,_=n===O?Yf(T)+g:n+(s?0:g);else{let C=n===O?d:n;C===O?(l||l===O)&&(l=f=!0,_=4294967296):(i.uncompressedSize=T=C,_=(ac(R,E)?Yf(T):T)+g)}let p=!D&&(!e||n===0&&!o)&&!ac(R,E),w=i.crc32!==O||i[xr]!==O,m=o&&e&&n!==O&&!(D&&a)&&(w||D&&!a);(p||m)&&J(t,i,as)===O&&(I=!1);let B=N||f||T>=4294967295,y=N||_>=4294967295;if(B||y){if(l===!1)throw new Error(Yo);l=!0}return l=l||!1,{maximumCompressedSize:_,resolvedOptions:{dataDescriptor:I,emptyEntry:p,completeHeader:m,knownCompressedSize:m?_:O,zip64:l,zip64Enabled:N,unknownSize:f,zip64UncompressedSize:B,zip64CompressedSize:y,uncompressedSize:T,level:E,compressionMethod:R,encrypted:D}}}async function OR(t,e,n,r,i){let{fileEntries:o,writer:s}=t,{keepOrder:a,dataDescriptor:c,emptyEntry:u,completeHeader:A,signal:I}=i,{headerInfo:l,fileEntry:E,previousFileEntry:R,releaseLockFileEntry:_}=r,T=t.options[Ke],f=E,d,N,S,D,g,p,w=0,m,B=a&&R?R.lockFileEntry:O;o.set(e,f);try{i.bufferedWrite||!a||t.writerLocked||t.bufferedWrites||t.directWrites||!c&&!u&&!A?(d=!0,t.bufferedWrites++,i.createTempStream?m=await i.createTempStream():m=new TransformStream(O,O,{highWaterMark:Ze}),m.size=0,await Dt(s)):(N=!0,t.directWrites++,m=s,await B,await y()),await Dt(m);let h=Xr(s);t.addSplitZipSignature&&!d&&await Hf(t,s),T&&!d&&Mf(r,t.offset-h);let{localHeaderArray:L}=l;d||await C();let V=pe(s),X=Zr(t,s);if(f.diskNumberStart=V,d||(g=!0,p=s.size,await Ee(m,L)),f=await NR(n,m,f,r,Ae(),i),d||(g=!1),o.set(e,f),f.filename=e,d){if(await Promise.all([m.writable.getWriter().close(),B]),await y(),t.addSplitZipSignature&&await Hf(t,s),D=!0,p=s.size,await C(),f.diskNumberStart=pe(s),f.offset=Zr(t,s),T){let Y=r.metadataSize;Mf(r,t.offset-Xr(s)),f.size+=r.metadataSize-Y}gR(f,l.localHeaderView,i),await Ee(s,l.localHeaderArray),await pu(m.readable,s,I,Y=>w+=Y),s.size+=m.size,D=!1}else f.diskNumberStart=V,f.offset=X;return t.offset+=f.size,f}catch(h){if(D||g){if(t.hasCorruptedEntries=!0,h)try{h.corruptedEntry=!0}catch{}t.offset+=s.size-p,d&&(t.offset+=w)}throw o.delete(e),h}finally{if(d&&t.bufferedWrites--,N&&t.directWrites--,_&&_(B),S&&S(),d&&m&&m.dispose)try{await m.dispose()}catch{}}async function y(){t.writerLocked=!0;let{lockWriter:h}=t;t.lockWriter=new Promise(L=>S=()=>{t.writerLocked=!1,L()}),await h}async function C(){Kn(s,q(l.localHeaderArray))&&await s.closeDisk()}}async function NR(t,e,{diskNumberStart:n,lockFileEntry:r},i,o,s){let{headerInfo:a,dataDescriptorInfo:c,metadataSize:u}=i,{headerArray:A,headerView:I,lastModDate:l,rawLastModDate:E,encrypted:R,compressed:_,version:T,compressionMethod:f,rawExtraFieldZip64:d,localExtraFieldZip64Length:N,rawExtraFieldExtendedTimestamp:S,extraFieldExtendedTimestampFlag:D,extraFieldExtendedTimestampTime:g,rawExtraFieldNTFS:p,rawExtraFieldUnix:w,rawCentralExtraFieldUnix:m,rawExtraFieldAES:B}=a,{dataDescriptorArray:y}=c,{rawFilename:C,lastAccessDate:h,creationDate:L,password:V,rawPassword:X,level:Y,useUnicodeFileNames:$,zip64:Z,zip64Enabled:K,zip64UncompressedSize:F,zip64CompressedSize:at,zipCrypto:Ot,dataDescriptor:Nt,directory:Vt,executable:Ft,versionMadeBy:St,rawComment:Xt,rawExtraField:Zt,rawCentralExtraField:ee,useWebWorkers:ue,onstart:Jt,onprogress:bt,onend:ut,signal:zt,encryptionStrength:Rt,extendedTimestamp:et,msDosCompatible:z,internalFileAttributes:P,externalFileAttributes:nt,uid:v,gid:Tt,unixMode:it,symlink:Qt,setuid:ci,setgid:ts,sticky:Ei,unixExternalUpper:li,msdosAttributesRaw:sr,msdosAttributes:In,useCompressionStream:On,passThroughCompression:Pe,passThroughEncryption:fi,format:ui,codecURI:ye}=s,ar={lockFileEntry:r,versionMadeBy:St,zip64:Z,zip64Enabled:K,directory:!!Vt,executable:!!Ft,filenameUTF8:!!$,rawFilename:C,commentUTF8:!!$,rawComment:Xt,rawExtraFieldZip64:d,localExtraFieldZip64Length:N,rawExtraFieldExtendedTimestamp:S,rawExtraFieldNTFS:p,rawExtraFieldUnix:w,rawCentralExtraFieldUnix:m,rawExtraFieldAES:B,rawExtraField:Zt,rawCentralExtraField:ee,extendedTimestamp:et,msDosCompatible:z,internalFileAttributes:P,externalFileAttributes:nt,diskNumberStart:n,uid:v,gid:Tt,unixMode:it,symlink:!!Qt,setuid:ci,setgid:ts,sticky:Ei,unixExternalUpper:li,msdosAttributesRaw:sr,msdosAttributes:In},{crc32:Nn,uncompressedSize:Ce}=s,_e=0;Pe||(Ce=0);let{writable:_i}=e;if(t){let ht=t.size,cr=Wt(Hs(t,{size:ht})),Er={options:{codecType:Cn,inputSize:ht,level:Y,rawPassword:X,password:V,encryptionStrength:Rt,zipCrypto:R&&Ot,passwordVerification:R&&Ot&&E>>8&255,computeCrc32:!Pe,compressed:_&&!Pe,encrypted:R&&!fi,useWebWorkers:ue,useCompressionStream:On,format:ui,codecURI:ye,compressionMethod:f},config:o,streamOptions:{signal:zt,size:ht,onstart:Jt,onprogress:bt,onend:ut}};try{let Lt=await to({readable:cr,writable:_i},Er);if(_e=Lt.outputSize,e.size+=_e,Pt(zt),Pe||(Ce=Lt.inputSize,(!R||Ot)&&(Nn=Lt.crc32)),!at&&_e>=4294967295||!F&&Ce>=4294967295)throw new Error(Yo)}catch(Lt){let{outputSize:Ti}=Er;throw Ti!==O?e.size+=Ti:gt(Lt)&&Lt.outputSize!==O&&(e.size+=Lt.outputSize),Lt}}return hR({crc32:Nn,compressedSize:_e,uncompressedSize:Ce,headerInfo:a,dataDescriptorInfo:c},s),Nt&&await Ee(e,y),Object.assign(ar,{uncompressedSize:Ce,compressedSize:_e,lastModDate:l,rawLastModDate:E,creationDate:L,lastAccessDate:h,encrypted:!!R,zipCrypto:!!Ot,size:u+_e,compressionMethod:f,version:T,headerArray:A,headerView:I,signature:Nn,crc32:R&&!Ot&&!Pe?O:Nn,extraFieldExtendedTimestampFlag:D,extraFieldExtendedTimestampTime:g,zip64UncompressedSize:F,zip64CompressedSize:at}),ar}function SR(t){let{rawFilename:e,lastModDate:n,rawLastModDate:r,lastAccessDate:i,creationDate:o,level:s,zip64:a,zipCrypto:c,useUnicodeFileNames:u,dataDescriptor:A,directory:I,rawExtraField:l,rawLocalExtraField:E,encryptionStrength:R,extendedTimestamp:_,ntfsTimestamp:T,passThroughCompression:f,encrypted:d,zip64UncompressedSize:N,zip64CompressedSize:S,uncompressedSize:D,knownCompressedSize:g,unknownSize:p,crc32:w}=t,{version:m,compressionMethod:B}=t,y=A?O:g,C=!I&&ac(B,s),h,L=f||!C,V=a&&(t.bufferedWrite||!A||!N&&!S||L&&!p),X=V||a&&A&&(N||S);if(a&&(N||S)){let z=Bt(20);if(z.writeUint16(1),z.writeUint16(16),h=z.array,V&&(z.writeUint64(D),L)){let P=Br(d,c,R);z.writeUint64(f?y===O?0:y:D+P)}}else h=j;let Y;if(d&&!c){let et=Bt(q(Uf)+2);et.writeUint16(39169),et.writeBytes(Uf),Y=et.array,Y[8]=R}else Y=j;let $,Z,K,F;if(_){let et=bo(n),z=xR(et);if(z){let nt=9+(i?4:0)+(o?4:0),v=Bt(nt);K=1+(i?2:0)+(o?4:0),F=et,v.writeUint16(21589),v.writeUint16(nt-4),v.writeUint8(K),v.writeUint32(et),i&&v.writeUint32(Bf(bo(i))),o&&v.writeUint32(Bf(bo(o))),Z=v.array}else Z=j;if(T===O?!z||!!(i||o):T)try{let nt=nc(n),v=Bt(36);v.writeUint16(10),v.writeUint16(32),v.skip(4),v.writeUint16(1),v.writeUint16(24),v.writeUint64(nt),v.writeUint64(i?nc(i):nt),v.writeUint64(o?nc(o):nt),$=v.array}catch{$=j}else $=j}else $=Z=j;let at,Ot;try{let{uid:et,gid:z,unixExtraFieldType:P}=t;if(P==Mo&&(et!==O||z!==O)){let nt=xf(et===O?0:et),v=xf(z===O?0:z),Tt=3+nt.length+v.length,it=Bt(4+Tt);it.writeUint16(30837),it.writeUint16(Tt),it.writeUint8(1),it.writeUint8(nt.length),it.writeBytes(nt),it.writeUint8(v.length),it.writeBytes(v),at=Ot=it.array}else if(P==xo&&(et!==O||z!==O)){let nt=Bt(8);nt.writeUint16(30805),nt.writeUint16(4),nt.writeUint16((et===O?0:et)&65535),nt.writeUint16((z===O?0:z)&65535),at=nt.array;let v=Bt(4);v.writeUint16(30805),v.writeUint16(0),Ot=v.array}else at=Ot=j}catch{at=Ot=j}B===O&&(B=C?8:0),m===O&&(m=B==0&&!I&&!d?10:20);let{codecVersionNeeded:Nt}=t;C&&Nt!==O&&(m=m>Nt?m:Nt),a&&(m=m>45?m:45),d&&!c&&(m=m>51?m:51,f&&w!==O&&(Y[tR]=oR),ce(G(Y),eR,B),B=99);let Vt=X?q(h):0,Ft=Vt+q(Y,Z,$,at,l,E),St=t[Ke]?nR:0;if(Ft+St>65535)throw new Error(Bo);let Xt=new Date(Math.ceil(Math.floor(n.getTime()/1e3)/2)*2e3),Zt=Xt<be?be:Xt>lr?lr:Xt,ee=q(Z)?new Date(bo(n)*1e3):q($)?n:Zt,{headerArray:ue,headerView:Jt,rawLastModDate:bt}=Pu({version:m,bitFlag:BR(s,u,A,d,B),compressionMethod:B,uncompressedSize:D,compressedSize:y,lastModDate:Zt,rawLastModDate:r,rawFilename:e,zip64CompressedSize:S,zip64UncompressedSize:N,extraFieldLength:Ft});y!==O&&f&&w!==O&&mt(Jt,10,w);let ut=Bt(30+q(e)+Ft),zt=ut.array,Rt=G(zt);return ut.writeUint32(67324752),ut.writeBytes(ue),ut.writeBytes(e),X&&ut.writeBytes(h),ut.writeBytes(Y),ut.writeBytes(Z),ut.writeBytes($),ut.writeBytes(at),ut.writeBytes(l),ut.writeBytes(E),A&&(S||mt(Rt,18,0),N||mt(Rt,22,0)),{localHeaderArray:zt,localHeaderView:Rt,headerArray:ue,headerView:Jt,lastModDate:ee,lastModDateClamped:ee===Zt&&Xt.getTime()!=Zt.getTime(),rawLastModDate:bt,encrypted:d,compressed:C,version:m,compressionMethod:B,extraFieldExtendedTimestampFlag:K,extraFieldExtendedTimestampTime:F,rawExtraFieldZip64:j,localExtraFieldZip64Length:Vt,rawExtraFieldExtendedTimestamp:Z,rawExtraFieldNTFS:$,rawExtraFieldUnix:at,rawCentralExtraFieldUnix:Ot,rawExtraFieldAES:Y,extraFieldLength:Ft}}function Mf(t,e){let{headerInfo:n}=t,{localHeaderArray:r,extraFieldLength:i}=n,o=64-(e+q(r))%64;o<4&&(o+=64);let s=new Uint8Array(o),a=G(s);ce(a,0,6534),ce(a,2,o-4);let c=r;n.localHeaderArray=r=new Uint8Array(q(c)+o),Wr(r,c),Wr(r,s,q(c));let u=G(r);ce(u,28,i+o),n.localHeaderView=u,t.metadataSize+=o}function xf(t){let e=new Uint8Array(4);G(e).setUint32(0,t,!0);let r=4;for(;r>1&&e[r-1]===0;)r--;return e.subarray(0,r)}function mR({readOnly:t,hidden:e,system:n,directory:r,archive:i}){return(t?1:0)|(e?2:0)|(n?4:0)|(r?16:0)|(i?32:0)}function DR(t){return{readOnly:!!(t&1),hidden:!!(t&2),system:!!(t&4),directory:!!(t&16),archive:!!(t&32)}}function wR({zip64:t,dataDescriptor:e,dataDescriptorSignature:n}){let r=j,i,o=0,s=t?20:12;return n&&(s+=4),e&&(r=new Uint8Array(s),i=G(r),n&&(o=4,mt(i,0,134695760))),{dataDescriptorArray:r,dataDescriptorView:i,dataDescriptorOffset:o}}function hR({crc32:t,compressedSize:e,uncompressedSize:n,headerInfo:r,dataDescriptorInfo:i},{zip64:o,zipCrypto:s,passThroughCompression:a,dataDescriptor:c}){let{headerView:u,encrypted:A}=r,{dataDescriptorView:I,dataDescriptorOffset:l}=i;(!A||s||a)&&t!==O&&(mt(u,10,t),c&&mt(I,l,t)),o?c&&(zr(I,l+4,BigInt(e)),zr(I,l+12,BigInt(n))):(mt(u,14,e),mt(u,18,n),c&&(mt(I,l+4,e),mt(I,l+8,n)))}function gR({rawFilename:t,encrypted:e,zip64:n,localExtraFieldZip64Length:r,crc32:i,compressedSize:o,uncompressedSize:s,zip64UncompressedSize:a,zip64CompressedSize:c},u,{dataDescriptor:A,passThroughCompression:I}){if(A||((!e||I&&i!==O)&&mt(u,14,i),c||mt(u,18,o),a||mt(u,22,s)),n&&r){let l=30+q(t)+4;zr(u,l,BigInt(s)),zr(u,l+8,BigInt(o))}}async function pR(t,e,n){let{directoryDataLength:r,zip64Entries:i}=LR(t.fileEntries),{directoryStart:o,directoryEnd:s,directoryArray:a}=await PR(t,r,n),c=await yR(t,a,n);await CR(t,e,n,{directoryStart:o,directoryEnd:s,directoryDataLength:r,signatureLength:c,zip64Entries:i})}function LR(t){let e=0,n=!1;for(let[,r]of t){let{rawFilename:i,rawExtraFieldAES:o,rawComment:s,rawExtraFieldNTFS:a,rawCentralExtraFieldUnix:c,rawExtraField:u,rawCentralExtraField:A,extraFieldExtendedTimestampFlag:I,extraFieldExtendedTimestampTime:l,zip64Enabled:E,uncompressedSize:R,compressedSize:_}=r,{zip64UncompressedSize:T,zip64CompressedSize:f}=r;E||(T&&R<4294967295&&(T=r.zip64UncompressedSize=!1),f&&_<4294967295&&(f=r.zip64CompressedSize=!1)),n=n||T||f;let d=r.offset>=4294967295,N=r.diskNumberStart>=65535,S;if(d||N||T||f){let p=4+(T?8:0)+(f?8:0)+(d?8:0)+(N?4:0),w=Bt(p);w.writeUint16(1),w.writeUint16(p-4),T&&w.writeUint64(R),f&&w.writeUint64(_),d&&w.writeUint64(r.offset),N&&w.writeUint32(r.diskNumberStart),S=w.array}else S=j;r.rawExtraFieldZip64=S,r.zip64Offset=d,r.zip64DiskNumberStart=N;let D;if(l===O)D=j;else{let p=Bt(9);p.writeUint16(21589),p.writeUint16(5),p.writeUint8(I),p.writeUint32(l),D=p.array}r.rawExtraFieldExtendedTimestamp=D;let g=q(S,o,a,c,D,u,A);if(g>65535)throw new Error(Bo);e+=46+q(i,s)+g}return{directoryDataLength:e,zip64Entries:n}}async function PR(t,e,n){let{fileEntries:r,writer:i}=t,o=new Uint8Array(e);await Dt(i);let s=0,a=0,c=pe(i),u=Xr(i),A=0;for(let[I,l]of Array.from(r.values()).entries()){let{offset:E,rawFilename:R,rawExtraFieldZip64:_,rawExtraFieldAES:T,rawExtraFieldExtendedTimestamp:f,rawExtraFieldNTFS:d,rawCentralExtraFieldUnix:N,rawExtraField:S,rawCentralExtraField:D,rawComment:g,versionMadeBy:p,headerArray:w,headerView:m,zip64UncompressedSize:B,zip64CompressedSize:y,zip64DiskNumberStart:C,zip64Offset:h,internalFileAttributes:L,externalFileAttributes:V,diskNumberStart:X,uncompressedSize:Y,compressedSize:$}=l,Z=q(_,T,f,d,N,S,D),K=46+q(R,g)+Z;Kn(i,s+K-a)&&(await Ee(i,o.slice(a,s)),a=s,A=0,await i.closeDisk()),I==0&&(c=pe(i),u=Xr(i)),B||mt(m,18,Y),y||mt(m,14,$),(h||C)&&l.version<45&&ce(m,0,45);let F=Bt(K);if(F.writeUint32(33639248),F.writeUint16(p),F.writeBytes(w.subarray(0,24)),F.writeUint16(Z),F.writeUint16(q(g)),F.writeUint16(C?65535:X),F.writeUint16(L),F.writeUint32(V),F.writeUint32(h?4294967295:E),F.writeBytes(R),F.writeBytes(_),F.writeBytes(T),F.writeBytes(f),F.writeBytes(d),F.writeBytes(N),F.writeBytes(S),F.writeBytes(D),F.writeBytes(g),Wr(o,F.array,s),s+=K,A++,n.onprogress)try{await n.onprogress(I+1,r.size,new he(l))}catch{}}return await Ee(i,a?o.slice(a):o),{directoryStart:{diskNumber:c,diskOffset:u},directoryEnd:{diskNumber:pe(i),entriesLength:A},directoryArray:o}}async function yR(t,e,n){let r=sc(t,n,_E);if(r){let i=await r(e),o=q(i);if(o>65535)throw new Error(Iu);let s=Bt(6+o);s.writeUint32(84233040),s.writeUint16(o),s.writeBytes(i);let{writer:a}=t;return Kn(a,q(s.array))&&await a.closeDisk(),await Ee(a,s.array),6+o}return 0}async function CR(t,e,n,r){let{writer:i}=t,{directoryStart:o,directoryEnd:s,signatureLength:a,zip64Entries:c}=r,{directoryDataLength:u}=r,A=t.fileEntries.size,I=o.diskNumber,l=Zr(t,o),E=q(e);if(E>65535)throw new Error(Ec);let R=J(t,n,ao),_=pe(i);if(Kn(i,(R?98:22)+E)&&_++,l>=4294967295||u>=4294967295||A>=65535||_>=65535){if(R===!1)throw new Error(Yo);R=!0}else R===O&&c&&(R=!0);let T=Bt(R?98:22);Kn(i,q(T.array)+E)&&await i.closeDisk(),_=pe(i);let f=_==s.diskNumber?s.entriesLength:0;R&&(T.writeUint32(101075792),T.writeUint64(44),T.writeUint16(45),T.writeUint16(45),T.writeUint32(_),T.writeUint32(I),T.writeUint64(f),T.writeUint64(A),T.writeUint64(u),T.writeUint64(l),T.writeUint32(117853008),T.writeUint32(_),T.writeUint64(BigInt(Zr(t,i))+BigInt(u)+BigInt(a)),T.writeUint32(_+1),J(t,n,oE,!0)&&(_=65535,I=65535),f=65535,A=65535,l=4294967295,u=4294967295),T.writeUint32(101010256),T.writeUint16(_),T.writeUint16(I),T.writeUint16(f),T.writeUint16(A),T.writeUint32(u),T.writeUint32(l),T.writeUint16(E),await Ee(i,T.array),E&&await Ee(i,e)}function Bt(t){let e=new Uint8Array(t),n=G(e),r=0;return{array:e,writeUint8:i=>{HR(n,r,i),r+=1},writeUint16:i=>{ce(n,r,i),r+=2},writeUint32:i=>{mt(n,r,i),r+=4},writeUint64:i=>{zr(n,r,BigInt(i)),r+=8},writeBytes:i=>{Wr(e,i,r),r+=q(i)},skip:i=>r+=i}}function pe(t){let{diskNumber:e=0}=t;return e}function Xr(t){let{diskOffset:e=0}=t;return e}function Kn(t,e){let{availableSize:n=Ze}=t;return e>n}function Zr(t,{diskNumber:e=0,diskOffset:n=0}){return t.offset-n-(e?t.initialOffset:0)}async function FR(t){let e=await ot(t,0,4);return Lu(G(e),0)==134695760}function hu(t){let e=G(t),n=0;for(;n+4<=q(t);){let r=4+Ho(e,n+2);if(Ho(e,n)==1)return hu(vt(t.subarray(0,n),t.subarray(Math.min(n+r,q(t)))));n+=r}return t}async function bR(t,e,n,r,i,o,s){let{writer:a}=t,c=new Map;if(a.closeDisk||o){let u=Array.from(n).sort((_,T)=>ke(e,_)-ke(e,T)),A=UR(e,u,i),I=new Set(r),l=new Map;for(let _=0;_<u.length;_++){let T=u[_];if(I.has(T)){let f=ke(e,T),d=await MR(e,f);if(d===O)throw new Error(Sn);let N=f+d+T.compressedSize;if(T.bitFlag.dataDescriptor){let S=await s(e,N,T);N=S===O?Math.max(N,A[_]):N+S}if(N>A[_])throw new Error(mn);A[_]=N,l.set(T,d)}}let E=0,R;for(let _=0;_<u.length;_++){let T=u[_];if(I.has(T)){let f=ke(e,T);f<E?c.set(T,R):(o||await Fo(t,e,E,f-E),a.closeDisk&&Kn(a,l.get(T))&&await a.closeDisk(),R={offset:Zr(t,a),diskNumberStart:pe(a)},c.set(T,R),await Fo(t,e,f,A[_]-f),E=A[_])}}o||await Fo(t,e,E,i-E)}else{let u=t.offset;await Fo(t,e,0,i),n.forEach(A=>c.set(A,{offset:u+ke(e,A),diskNumberStart:0}))}return c}function UR(t,e,n){let r=new Array(e.length),i=n;for(let o=e.length-1;o>=0;o--){let s=ke(t,e[o]),a=e[o+1];a&&ke(t,a)>s&&(i=Math.min(ke(t,a),n)),r[o]=i}return r}async function Fo(t,e,n,r){if(r>0){let{writer:i}=t,o=0;try{await pu(Hs(e,{offset:n,size:r}),i,O,s=>o+=s)}catch(s){if(o){t.hasCorruptedEntries=!0;try{s.corruptedEntry=!0}catch{}}throw s}finally{i.size+=o,t.offset+=o}}}async function MR(t,e){let n=e>=0&&e+30<=t.size?await ot(t,e,30):j;if(q(n)<30)return O;let r=G(n);return Lu(r,0)!=67324752?O:30+Ho(r,26)+Ho(r,28)}function ke(t,{offset:e,diskNumberStart:n}){return e+(t.getDiskOffset?t.getDiskOffset(n):0)}function gu(){let t=new Uint8Array(4);return mt(G(t),0,134695760),t}async function Hf(t,e){delete t.addSplitZipSignature,await Ee(e,gu()),t.offset+=4}async function Ee(t,e){let{writable:n}=t,r=n.getWriter();try{await r.ready,t.size+=q(e),await r.write(e)}finally{r.releaseLock()}}async function pu(t,e,n,r){let i=e.writable.getWriter();try{await t.pipeTo(new WritableStream({async write(o){await i.ready,await i.write(o),r(q(o))}}),{preventClose:!0,preventAbort:!0,signal:n})}finally{i.releaseLock()}}function nc(t){if(t){let e=(BigInt(t.getTime())+BigInt(116444736e5))*BigInt(1e4);return e<Ff?Ff:e>bf?bf:e}}function bo(t){return Math.floor(t.getTime()/1e3)}function xR(t){return t>=$f&&t<=tu}function Bf(t){return Math.min(tu,Math.max($f,t))}function J(t,e,n,r){let i=e[n]===O?t.options[n]:e[n];return i===O?r:i}function rc(t,e,n,r){let i=J(t,e,n,r);if(i===null)return r;if(i!==O&&(typeof i.getTime!=st||Number.isNaN(i.getTime())))throw new Error(Xf);return i}function sc(t,e,n){return je(J(t,e,n))}function ae(t,e,n,r){return Re(J(t,e,n,r))}function Yf(t){return t+5*(Math.floor(t/16383)+1)}function ac(t,e){return t===O?e===O||e>0:t!==0}function Ho(t,e){return t.getUint16(e,!0)}function Lu(t,e){return t.getUint32(e,!0)}function HR(t,e,n){t.setUint8(e,n)}function ce(t,e,n){t.setUint16(e,n,!0)}function mt(t,e,n){t.setUint32(e,n,!0)}function zr(t,e,n){t.setBigUint64(e,n,!0)}function Wr(t,e,n){t.set(e,n)}function q(...t){let e=0;return t.forEach(n=>n&&(e+=n.length)),e}function Pu({version:t,bitFlag:e,compressionMethod:n,uncompressedSize:r,compressedSize:i,lastModDate:o,rawLastModDate:s,rawFilename:a,zip64CompressedSize:c,zip64UncompressedSize:u,extraFieldLength:A}){let I=Bt(26),l=I.array,E=G(l);if(I.writeUint16(t),I.writeUint16(e),I.writeUint16(n),s===O){let R=new Uint32Array(1),_=G(R);ce(_,0,(o.getHours()<<6|o.getMinutes())<<5|o.getSeconds()/2),ce(_,2,(o.getFullYear()-1980<<4|o.getMonth()+1)<<5|o.getDate()),s=R[0]}return I.writeUint32(s),I.skip(4),c||i!==O?I.writeUint32(c?4294967295:i):I.skip(4),u||r!==O?I.writeUint32(u?4294967295:r):I.skip(4),I.writeUint16(q(a)),I.writeUint16(A),{headerArray:l,headerView:E,rawLastModDate:s}}function vf(t){return t.every(e=>e>=rR&&e<=iR)}function BR(t,e,n,r,i){let o=0;return e&&(o=o|2048),n&&(o=o|8),(i==8||i==9)&&(t>=0&&t<=3&&(o=o|6),t>3&&t<=5&&(o=o|4),t==9&&(o=o|2)),r&&(o=o|1),o}so();Ar();Ie();Qe();It();Ie();Qe();ms();var hO=1024*1024;gn();var LO=1024*1024;var yO=1024*1024;var CO=512*1024;var vR={};try{pi({baseURI:vR.url})}catch{}Ie();var{Uint8Array:_t,Uint16Array:At,Int32Array:An,TransformStream:GR,Math:ir,Error:dn,Array:Ve}=globalThis,Xo=[16,17,18,0,8,7,9,6,10,5,11,4,12,3,13,2,14,1,15],Ct=new _t(0),fc=new At(0),si=[];for(let t=0;t<6;t++)si.push(t,t==0?8:4);si.push(0,1);var Jo=[];for(let t=0;t<14;t++)Jo.push(t,t==0?4:2);var gc=new At([0,1,2,3,4,6,8,12,16,24,32,48,64,96,128,192,256,384,512,768,1024,1536,2048,3072,4096,6144,8192,12288,16384,24576]),pc=new At([0,1,2,3,4,5,6,7,8,10,12,14,16,20,24,28,32,40,48,56,64,80,96,112,128,160,192,224,0]);function pt(t,e,n,r,i){if(i==0)return;let o=t instanceof _t?t:new _t(t.buffer,t.byteOffset,t.byteLength),s=n instanceof _t?n.subarray(r,r+i):new _t(n.buffer,n.byteOffset+r,i);o.set(s,e)}function Ac(t,e,n){n!=0&&(t instanceof _t?t:new _t(t.buffer,t.byteOffset,t.byteLength)).fill(0,e,e+n)}function Gu(){return{next_in:Ct,next_in_index:0,avail_in:0,total_in:0,next_out:Ct,next_out_index:0,avail_out:0,total_out:0,msg:"",t:0,i:0,l:0,_:void 0}}function ku(t,e){let n=1<<e;return{o:t,u:new _t(n),h:n,k:e,m:0,v:0,A:0,p:0}}function or(t){let e=[];for(let n=0;n<t.length;n+=2){let r=t[n],i=t[n+1];for(let o=0;o<i;o++)e.push(r)}return new At(e)}var Go=class{constructor(t,e){this.M=t,this.R=e,this.B=0}},ko=class{constructor(t,e,n,r,i){this.W=t,this.G=e,this.V=n,this.S=r,this.C=i}};function Vu(t){return nA[t<-6||t>2?9:2-t]||""}function Kr(t,e){try{t.msg=Vu(e)}catch(n){t.msg="zlib error "+String(e)+" ("+n+")"}return e}function Xu(t,e){let n=t>>>0,r=0;for(let i=0;i<e;i++)r=r<<1|1&n,n>>>=1;return r}function Q(t,e){t.D[t.H++]=e}function ei(t,e){Q(t,255&e),Q(t,e>>>8&255)}function Lc(t,e,n){let r=255&n,i=65535&e,o=t.j+t.I;return t.D[o]=255&i,t.D[o+1]=i>>>8&255,t.D[o+2]=r,t.I+=3,i=i-1&65535,t.N[Ju[r]+rr+1].L++,t.Z[Zu(i)].L++,t.I==t.J}function ni(t,e){let n=255&e,r=t.j+t.I;return t.D[r]=0,t.D[r+1]=0,t.D[r+2]=n,t.I+=3,t.N[n].L++,t.I==t.J}function ri(t){return t.h-nr}function Zu(t){return t<256?yu[t]:yu[256+(t>>7)]}function zu(t){let e=Ic+7,n=1<<e,r=(1<<e)-1,i=ir.floor((e+rt-1)/rt),o=1<<8+Ic;return{...ku(t,15),o:t,P:42,O:0,T:void 0,U:32767,q:e,X:n,F:r,Y:i,$:new At(32768),K:new At(n),ee:o,D:new _t(32768),te:0,ne:32768,H:0,re:0,ie:0,fe:0,le:0,_e:0,oe:-2,ae:0,ue:0,ce:0,se:0,he:0,we:0,de:0,be:0,ge:0,ke:0,me:0,ve:0,xe:0,Ae:0,pe:new An(2*Zo+1),ye:new _t(2*Zo+1),ze:new At(ii+1),I:0,J:0,Me:Ct,j:0,Re:0,Be:0,We:8,Ge:32768,Ve:0,Se:0,Ce:0,N:new Ve(er).fill(0).map(()=>fe()),Z:new Ve(2*qr+1).fill(0).map(()=>fe()),De:new Ve(2*$n+1).fill(0).map(()=>fe()),He:uc(),je:uc(),Ie:uc()}}function Wu(t){let e=[];for(let n=0;n<t.length;n+=2){let r=t[n],i=t[n+1],o=fe();o.Qe=r,o.Le=i,e.push(o)}return e}function fe(){return{L:0,Qe:0,Ne:0,Le:0}}function uc(){return new Go([],kR(null,Ct,0,0,0))}function kR(t,e,n,r,i){return new ko(t,e,n,r,i)}function VR(){let t=new Ve(288).fill(0);for(let e=0;e<=143;e++)t[e]=8;for(let e=144;e<=255;e++)t[e]=9;for(let e=256;e<=279;e++)t[e]=7;for(let e=280;e<=287;e++)t[e]=8;return t}function Ku(t){let{code:e,length:n}=WR(t),r=new At(2*t.length),i=0;for(let o=0;o<t.length;o++){let s=n[o]||0,a=e[o]||0;r[i++]=s?Xu(a,s):0,r[i++]=s}return new At(r)}function XR(t,e,n){let r=0;for(let s=0;s<t.length;s++){let a=e[s]?1<<e[s]:1,c=t[s]+a-1;c>r&&(r=c)}r<n&&(r=n);let i=new _t(r+1);for(let s=0;s<=r;s++)for(let a=0;a<t.length;a++){let c=e[a]?1<<e[a]:1,u=t[a];if(s>=u&&s<=u+c-1){i[s]=a;break}}let o=0;for(let s=0;s<t.length-1;s++){let a=e[s]?1<<e[s]:1,c=t[s]+a-1;c>o&&(o=c)}return i[o]=t.length-1,i}function ZR(t,e){let n=0;for(let i=0;i<t.length;i++){let o=e[i]?1<<e[i]:1,s=t[i]+o-1;s>n&&(n=s)}let r=new _t(n+1);for(let i=0;i<=n;i++)for(let o=0;o<t.length;o++){let s=e[o]?1<<e[o]:1,a=t[o];if(i>=a&&i<=a+s-1){r[i]=o;break}}return r}function zR(t){let e=new _t(512),n=t.length-1;for(let r=0;r<256;r++)e[r]=r<=n?t[r]:t[n];for(let r=256;r<=n;r++){let i=r>>7;e[256+(i>255?255:i)]=t[r]}for(let r=257;r<512;r++)e[r]==0&&(e[r]=e[r-1]);return e}function WR(t){let e=ir.max(...t),n=new Ve(e+1).fill(0);for(let s of t)s>0&&n[s]++;let r=new Ve(t.length).fill(0),i=new Ve(e+1).fill(0),o=0;for(let s=1;s<=e;s++)o=o+n[s-1]<<1,i[s]=o;for(let s=0;s<t.length;s++){let a=t[s];a!=0&&(r[s]=i[a]++)}return{code:r,length:t}}var Ic=8,rt=3,Le=258,nr=Le+rt+1,KR=4096,_c=16,vo=Le,jR=29,rr=256,Zo=rr+1+jR,qr=30,$n=19,er=2*Zo+1,ii=15,qR=9,JR=255,QR=32,$R=4,oi=256,Oc=16,Nc=17,Sc=18,tA=0,ju=1,eA=2,le=-1,nA=["need dictionary","stream end","","file error","stream error","data error","insufficient memory","buffer error",""],Pc=or(si),yc=or(Jo),Vo=new At(19);Vo[16]=2,Vo[17]=3,Vo[18]=7;var rA=Ku(VR()),iA=Ku(new Ve(30).fill(5)),zo=Wu(rA),qu=Wu(iA),Ju=XR(pc,Pc,Le),yu=zR(ZR(gc,yc));function Qr(t,e,n){if(e===void 0||n===void 0)return 1;let r=65535&t,i=t>>>16&65535,o=0;for(;n>0;){let s=n>2e3?2e3:n;n-=s;do r=r+e[o++]|0,i=i+r|0;while(--s);r%=65521,i%=65521}return(i<<16|r)>>>0}var $r=[[],[],[],[],[],[],[],[]];for(let t=0;t<256;t++){let e=t;for(let n=0;n<8;n++)e=1&e?3988292384^e>>>1:e>>>1;$r[0][t]=e}for(let t=0;t<256;t++)for(let e=1;e<8;e++){let n=$r[e-1][t];$r[e][t]=n>>>8^$r[0][255&n]}var[Cu,oA,sA,aA,cA,EA,lA,fA]=$r;function Yt(t=0,e,n){if(!e)return 0;n===void 0&&(n=e.length);let r=0|~t,i=0;if((n=ir.min(n,e.length))>=8){let o=new DataView(e.buffer,e.byteOffset,n),s=n-8;for(;i<=s;i+=8){let a=r^o.getInt32(i,!0),c=o.getInt32(i+4,!0);r=fA[255&a]^lA[a>>>8&255]^EA[a>>>16&255]^cA[a>>>24&255]^aA[255&c]^sA[c>>>8&255]^oA[c>>>16&255]^Cu[c>>>24&255]}}for(;i<n;i++)r=r>>>8^Cu[255&(r^e[i])];return(4294967295^r)>>>0}function Qu(t){t.p==16?(ei(t,t.A),t.A=0,t.p=0):t.p>=8&&(Q(t,t.A),t.A>>=8,t.p-=8)}function $u(t){t.p>8?ei(t,t.A):t.p>0&&Q(t,t.A),t.Re=1+(t.p-1&7),t.A=0,t.p=0}function uA(t,e,n){let r,i,o=[],s=0;for(r=1;r<=ii;r++)s=s+n[r-1]<<1,o[r]=s;for(i=0;i<=e;i++){let a=t[i].Le;a!=0&&(t[i].Qe=Xu(o[a]++,a))}}function ft(t,e,n){t.p>_c-n?(t.A=65535&(t.A|e<<t.p),ei(t,t.A),t.A=e>>_c-t.p&65535,t.p+=n-_c):(t.A=65535&(t.A|e<<t.p),t.p+=n)}function t_(t){for(let e=0;e<t.N.length;e++)t.N[e].L=0;for(let e=0;e<t.Z.length;e++)t.Z[e].L=0;for(let e=0;e<t.De.length;e++)t.De[e].L=0;t.N[oi].L=1,t.ie=t.fe=0,t.I=t.le=0}function _A(t){if(t.N&&t.N.length>=er)for(let e=0;e<er;e++)t.N[e]=fe();else{t.N=[];for(let e=0;e<er;e++)t.N.push(fe())}if(t.Z&&t.Z.length>=2*qr+1)for(let e=0;e<2*qr+1;e++)t.Z[e]=fe();else{t.Z=[];for(let e=0;e<2*qr+1;e++)t.Z.push(fe())}if(t.De&&t.De.length>=2*$n+1)for(let e=0;e<2*$n+1;e++)t.De[e]=fe();else{t.De=[];for(let e=0;e<2*$n+1;e++)t.De.push(fe())}t.He=new Go(t.N,new ko(zo,Pc,rr+1,Zo,ii)),t.je=new Go(t.Z,new ko(qu,yc,0,qr,ii)),t.Ie=new Go(t.De,new ko(null,Vo,0,$n,7)),t.A=0,t.p=0,t.Re=0,t_(t)}var Rn=1;function TA(t,e,n){return n=t.pe[Rn],t.pe[Rn]=t.pe[t.Se--],mc(t,e,Rn),n}function Fu(t,e,n,r){return t[e].L<t[n].L||t[e].L==t[n].L&&r[e]<=r[n]}function mc(t,e,n){let r=t.pe[n],i=n<<1;for(;i<=t.Se&&(i<t.Se&&Fu(e,t.pe[i+1],t.pe[i],t.ye)&&i++,!Fu(e,r,t.pe[i],t.ye));)t.pe[n]=t.pe[i],n=i,i<<=1;t.pe[n]=r}function dA(t,e){let n,r,i,o,s,a,c=e.M,u=e.B,A=e.R.W,I=e.R.G,l=e.R.V,E=e.R.C,R=0;for(o=0;o<=ii;o++)t.ze[o]=0;for(c[t.pe[t.Ce]].Le=0,n=t.Ce+1;n<er;n++)r=t.pe[n],o=c[c[r].Ne].Le+1,o>E&&(o=E,R++),c[r].Le=o,!(r>u)&&(t.ze[o]++,s=0,r>=l&&(s=I[r-l]),a=c[r].L,t.ie+=a*(o+s),A&&(t.fe+=a*(A[r].Le+s)));if(R!=0){do{for(o=E-1;t.ze[o]==0;)o--;t.ze[o]--,t.ze[o+1]+=2,t.ze[E]--,R-=2}while(R>0);for(o=E;o!=0;o--)for(r=t.ze[o];r!=0;)i=t.pe[--n],!(i>u)&&(c[i].Le!=o&&(t.ie+=(o-c[i].Le)*c[i].L,c[i].Le=o),r--)}}function Dc(t,e){let n,r,i,o=e.M,s=e.R.W,a=e.R.S,c=-1;for(t.Se=0,t.Ce=er,n=0;n<a;n++)o[n].L!=0?(t.pe[++t.Se]=c=n,t.ye[n]=0):o[n].Le=0;for(;t.Se<2;)i=t.pe[++t.Se]=c<2?++c:0,o[i].L=1,t.ye[i]=0,t.ie--,s&&(t.fe-=s[i].Le);for(e.B=c,n=ir.floor(t.Se/2);n>=1;n--)mc(t,o,n);i=a;do n=TA(t,o,n),r=t.pe[Rn],t.pe[--t.Ce]=n,t.pe[--t.Ce]=r,o[i].L=o[n].L+o[r].L,t.ye[i]=(t.ye[n]>=t.ye[r]?t.ye[n]:t.ye[r])+1,o[n].Ne=o[r].Ne=i,t.pe[Rn]=i++,mc(t,o,Rn);while(t.Se>=2);t.pe[--t.Ce]=t.pe[Rn],dA(t,e),uA(o,e.B,t.ze)}function bu(t,e,n){let r,i,o=-1,s=e[0].Le,a=0,c=7,u=4;for(s==0&&(c=138,u=3),e[n+1].Le=65535,r=0;r<=n;r++)i=s,s=e[r+1].Le,!(++a<c&&i==s)&&(a<u?t.De[i].L+=a:i!=0?(i!=o&&t.De[i].L++,t.De[Oc].L++):a<=10?t.De[Nc].L++:t.De[Sc].L++,a=0,o=i,s==0?(c=138,u=3):i==s?(c=6,u=3):(c=7,u=4))}function Uu(t,e,n){let r,i=-1,o=e[0].Le,s=0,a=7,c=4;o==0&&(a=138,c=3);for(let u=0;u<=n;u++)if(r=o,o=e[u+1].Le,!(++s<a&&r==o)){if(s<c)do ft(t,t.De[r].Qe,t.De[r].Le);while(--s!=0);else r!=0?(r!=i&&(ft(t,t.De[r].Qe,t.De[r].Le),s--),ft(t,t.De[Oc].Qe,t.De[Oc].Le),ft(t,s-3,2)):s<=10?(ft(t,t.De[Nc].Qe,t.De[Nc].Le),ft(t,s-3,3)):(ft(t,t.De[Sc].Qe,t.De[Sc].Le),ft(t,s-11,7));s=0,i=r,o==0?(a=138,c=3):r==o?(a=6,c=3):(a=7,c=4)}}function RA(t){let e;for(bu(t,t.N,t.He.B),bu(t,t.Z,t.je.B),Dc(t,t.Ie),e=$n-1;e>=3&&t.De[Xo[e]].Le==0;e--);return t.ie+=3*(e+1)+5+5+4,e}function AA(t,e,n,r){let i;for(ft(t,e-257,5),ft(t,n-1,5),ft(t,r-4,4),i=0;i<r;i++)ft(t,t.De[Xo[i]].Le,3);Uu(t,t.N,e-1),Uu(t,t.Z,n-1)}function Wo(t,e,n,r,i=0){ft(t,(tA<<1)+r,3),$u(t),ei(t,n),ei(t,~n),n&&e&&pt(t.D,t.H,e,i,n),t.H+=n}function IA(t){Qu(t)}function OA(t){ft(t,ju<<1,3),ft(t,zo[oi].Qe,zo[oi].Le),Qu(t)}function Mu(t,e,n){let r,i,o,s,a=0;if(t.I!=0)do r=255&t.Me[a],r+=(255&t.Me[a+1])<<8,i=t.Me[a+2],a+=3,r==0?ft(t,e[i].Qe,e[i].Le):(o=Ju[i],ft(t,e[o+rr+1].Qe,e[o+rr+1].Le),s=Pc[o],s!=0&&(i-=pc[o],ft(t,i,s)),r--,o=Zu(r),ft(t,n[o].Qe,n[o].Le),s=yc[o],s!=0&&(r-=gc[o],ft(t,r,s)));while(a<t.I);ft(t,e[oi].Qe,e[oi].Le)}function NA(t){let e,n=4093624447;for(e=0;e<=31;e++,n>>=1)if(1&n&&t.N[e].L!=0)return 0;if(t.N[9].L!=0||t.N[10].L!=0||t.N[13].L!=0)return 1;for(e=32;e<rr;e++)if(t.N[e].L!=0)return 1;return 0}function SA(t,e,n,r,i=0){let o,s,a=0;t.ge>0?(t.o.t==2&&(t.o.t=NA(t)),Dc(t,t.He),Dc(t,t.je),a=RA(t),o=t.ie+3+7>>3,s=t.fe+3+7>>3,(s<=o||t.ke==4)&&(o=s)):o=s=n+5,n+4<=o&&e?Wo(t,e,n,r,i):s==o?(ft(t,(ju<<1)+r,3),Mu(t,zo,qu)):(ft(t,(eA<<1)+r,3),AA(t,t.He.B+1,t.je.B+1,a+1),Mu(t,t.N,t.Z)),t_(t),r&&$u(t)}function mA(){let t=Gu();return t._=zu(t),t}var Jr=[{Ze:o_,Je:0,Pe:0,Oe:0,Te:0},{Ze:Tc,Je:4,Pe:4,Oe:8,Te:4},{Ze:Tc,Je:4,Pe:5,Oe:16,Te:8},{Ze:Tc,Je:4,Pe:6,Oe:32,Te:32},{Ze:Jn,Je:4,Pe:4,Oe:16,Te:16},{Ze:Jn,Je:8,Pe:16,Oe:32,Te:32},{Ze:Jn,Je:8,Pe:16,Oe:128,Te:128},{Ze:Jn,Je:8,Pe:32,Oe:128,Te:256},{Ze:Jn,Je:32,Pe:128,Oe:258,Te:1024},{Ze:Jn,Je:32,Pe:258,Oe:258,Te:4096}];function xu(t){return 2*t-(t>4?9:0)}function Ko(t,e,n){return((e<<t.Y^n)&t.F)>>>0}function jo(t,e){t.be=Ko(t,t.be,t.u[e+(rt-1)]);let n=t.$[e&t.U]=t.K[t.be];return t.K[t.be]=e,n}function e_(t){t.K[t.X-1]=0,Ac(t.K,0,(t.X-1)*t.K.BYTES_PER_ELEMENT)}function DA(t){let e,n,r=t.h;for(e=t.X;e>0;)e--,n=t.K[e],t.K[e]=n>=r?n-r:0;for(e=r;e>0;)e--,n=t.$[e],t.$[e]=n>=r?n-r:0}function wc(t,e,n,r){let i=t.avail_in;return i>r&&(i=r),i==0?0:(t.avail_in-=i,pt(e,n,t.next_in,t.next_in_index,i),t._.O==1?t.i=Qr(t.i,new _t(e.buffer,e.byteOffset+n,i),i):t._.O==2&&(t.i=Yt(t.i,new _t(e.buffer,e.byteOffset+n,i),i)),t.next_in_index+=i,t.total_in+=i,i)}function Qo(t){let e,n,r=t.h;do{if(n=t.Ge-t.ce-t.ue,n==0&&t.ue==0&&t.ce==0?n=r:n==-1&&n--,t.ue>=r+ri(t)&&(pt(t.u,0,t.u,r,r-n),t.Ve-=r,t.ue-=r,t.ae-=r,t._e>t.ue&&(t._e=t.ue),DA(t),n+=r),t.o.avail_in==0)break;if(e=wc(t.o,t.u,t.ue+t.ce,n),t.ce+=e,t.ce+t._e>=rt){let i=t.ue-t._e;for(t.be=t.u[i],t.be=Ko(t,t.be,t.u[i+1]);t._e&&(t.be=Ko(t,t.be,t.u[i+rt-1]),t.$[i&t.U]=t.K[t.be],t.K[t.be]=i,i++,t._e--,!(t.ce+t._e<rt)););}}while(t.ce<nr&&t.o.avail_in!=0);if(t.m<t.Ge){let i,o=t.ue+t.ce;t.m<o?(i=t.Ge-o,i>vo&&(i=vo),Ac(t.u,o,i),t.m=o+i):t.m<o+vo&&(i=o+vo-t.m,i>t.Ge-t.m&&(i=t.Ge-t.m),Ac(t.u,t.m,i),t.m+=i)}}function wA(t,e,n=8,r=15,i=Ic,o=0){let s=1;if(!t)return-2;if(t.msg="",e==-1&&(e=6),r<0){if(s=0,r<-15)return-2;r=-r}else r>15&&(s=2,r-=16);if(i<1||i>qR||n!=8||r<8||r>15||e<0||e>9||o<0||o>4||r==8&&s!=1)return-2;r==8&&(r=9);let a=zu(t);return a?(t._=a,a.o=t,a.P=42,a.O=s,a.T=void 0,a.k=r,a.h=1<<a.k,a.U=a.h-1,a.q=i+7,a.X=1<<a.q,a.F=a.X-1,a.Y=(a.q+rt-1)/rt,a.u=new _t(2*a.h),a.$=new At(a.h),a.K=new At(a.X),a.m=0,a.ee=1<<i+6,a.D=new _t(a.ee*$R),a.ne=4*a.ee,a.u&&a.$&&a.K&&a.D?(a.Me=a.D.subarray(a.ee),a.j=a.te+a.ee,a.J=3*(a.ee-1),a.ge=e,a.ke=o,a.We=n,pA(t)):(a.P=666,t.msg=Vu(-4),n_(t),-4)):-4}function Cc(t){if(t==null)return!0;let e=t._;return!e||e.o!=t||e.P!=42&&e.P!=57&&e.P!=69&&e.P!=73&&e.P!=91&&e.P!=103&&e.P!=113&&e.P!=666}function hA(t){let e;return Cc(t)?-2:(t.total_in=t.total_out=0,t.msg="",t.t=2,e=t._,e.H=0,e.re=e.te,e.O<0&&(e.O=-e.O),e.P=e.O==2?57:42,t.i=e.O==2?Yt(0):Qr(0),e.oe=-2,_A(e),0)}function gA(t){t.Ge=2*t.h,e_(t),t.Ae=Jr[t.ge].Pe,t.me=Jr[t.ge].Je,t.ve=Jr[t.ge].Oe,t.xe=Jr[t.ge].Te,t.ue=0,t.ae=0,t.ce=0,t._e=0,t.se=t.he=rt-1,t.de=0,t.be=0}function pA(t){let e=hA(t);return e==0&&gA(t._),e}function jr(t,e){Q(t,e>>8),Q(t,255&e)}function kt(t){let e,n=t._;IA(n),e=n.H,e>t.avail_out&&(e=t.avail_out),e!=0&&(pt(t.next_out,t.next_out_index,n.D,n.re,e),t.next_out_index+=e,n.re+=e,t.total_out+=e,t.avail_out-=e,n.H-=e,n.H==0&&(n.re=n.te))}function jn(t,e){let n=t._;n.T&&n.T.Ue&&(t.i=Yt(t.i,new _t(n.D.buffer,n.te+e,n.H-e),n.H-e))}function LA(t,e){let n,r=t._;if(Cc(t)||e>5||e<0||!t.next_out||t.avail_in!=0&&!t.next_in||r.P==666&&e!=4)return Kr(t,-2);if(t.avail_out==0)return Kr(t,-5);if(n=r.oe,r.oe=e,r.H!=0){if(kt(t),t.avail_out==0)return r.oe=le,0}else if(t.avail_in==0&&xu(e)<=xu(n)&&e!=4)return Kr(t,-5);if(r.P==666&&t.avail_in!=0)return Kr(t,-5);if(r.P==42&&r.O==0&&(r.P=113),r.P==42){let i,o=8+(r.k-8<<4)<<8;if(i=r.ke>=2||r.ge<2?0:r.ge<6?1:r.ge==6?2:3,o|=i<<6,r.ue!=0&&(o|=QR),o+=31-o%31,jr(r,o),r.ue!=0&&(jr(r,t.i>>16),jr(r,65535&t.i)),t.i=1,r.P=113,kt(t),r.H!=0)return r.oe=le,0}if(r.P==57){if(t.i=Yt(0),Q(r,31),Q(r,139),Q(r,8),r.T)Q(r,(r.T.Ee?1:0)+(r.T.Ue?2:0)+(r.T.qe==null?0:4)+(r.T.Xe==null?0:8)+(r.T.Fe==null?0:16)),Q(r,255&r.T.Ye),Q(r,r.T.Ye>>>8&255),Q(r,r.T.Ye>>>16&255),Q(r,r.T.Ye>>>24&255),Q(r,r.ge==9?2:r.ke>=2||r.ge<2?4:0),Q(r,255&r.T.$e),r.T.qe!=null&&(Q(r,255&r.T.Ke),Q(r,r.T.Ke>>>8&255)),r.T.Ue&&(t.i=Yt(t.i,r.D,r.H)),r.Be=0,r.P=69;else if(Q(r,0),Q(r,0),Q(r,0),Q(r,0),Q(r,0),Q(r,r.ge==9?2:r.ke>=2||r.ge<2?4:0),Q(r,JR),r.P=113,kt(t),r.H!=0)return r.oe=le,0}if(r.P==69){if(r.T&&r.T.qe!=null){let i=r.H,o=(65535&r.T.Ke)-r.Be;for(;r.H+o>r.ne;){let s=r.ne-r.H;if(pt(r.D,r.H,r.T.qe,r.Be,s),r.H=r.ne,jn(t,i),r.Be+=s,kt(t),r.H!=0)return r.oe=le,0;i=0,o-=s}pt(r.D,r.H,r.T.qe,r.Be,o),r.H+=o,jn(t,i),r.Be=0}r.P=73}if(r.P==73){if(r.T&&r.T.Xe&&r.T.Xe.length){let i,o=r.H;do{if(r.H==r.ne){if(jn(t,o),kt(t),r.H!=0)return r.oe=le,0;o=0}i=r.T.Xe[r.Be++],Q(r,i)}while(i!=0);jn(t,o),r.Be=0}r.P=91}if(r.P==91){if(r.T&&r.T.Fe&&r.T.Fe.length){let i,o=r.H;do{if(r.H==r.ne){if(jn(t,o),kt(t),r.H!=0)return r.oe=le,0;o=0}i=r.T.Fe[r.Be++],Q(r,i)}while(i!=0);jn(t,o)}r.P=103}if(r.P==103){if(r.T&&r.T.Ue){if(r.H+2>r.ne&&(kt(t),r.H!=0))return r.oe=le,0;Q(r,255&t.i),Q(r,t.i>>>8&255),t.i=Yt(0)}if(r.P=113,kt(t),r.H!=0)return r.oe=le,0}if(t.avail_in!=0||r.ce!=0||e!=0&&r.P!=666){let i=r.ge==0?o_(r,e):r.ke==2?yA(r,e):r.ke==3?PA(r,e):Jr[r.ge].Ze(r,e);if((i==2||i==3)&&(r.P=666),i==0||i==2)return t.avail_out==0&&(r.oe=le),0;if(i==1&&(e==1?OA(r):e!=5&&(Wo(r,null,0,0),e==3&&(e_(r),r.ce==0&&(r.ue=0,r.ae=0,r._e=0))),kt(t),t.avail_out==0))return r.oe=le,0}return e!=4?0:r.O<=0?1:(r.O==2?(Q(r,255&t.i),Q(r,t.i>>>8&255),Q(r,t.i>>>16&255),Q(r,t.i>>>24&255),Q(r,255&t.total_in),Q(r,t.total_in>>>8&255),Q(r,t.total_in>>>16&255),Q(r,t.total_in>>>24&255)):(jr(r,t.i>>>16&65535),jr(r,65535&t.i)),kt(t),r.O>0&&(r.O=-r.O),r.H!=0?0:1)}function n_(t){if(Cc(t))return-2;let e=t._,n=e.P;return e.u=Ct,e.$=fc,e.K=fc,e.D=Ct,e.Me=Ct,e.pe=new An(0),e.ye=Ct,e.ze=fc,e.N.length=0,e.Z.length=0,e.De.length=0,e.T=void 0,e.te=0,e.re=0,e.j=0,n==113?-3:0}function r_(t,e){let n,r,i=t.xe,o=t.ue,s=t.he,a=t.ve,c=t.ue>ri(t)?t.ue-ri(t):0,u=t.$,A=t.U,I=t.u,l=t.ce,E=Le<l?Le:l,R=I[o],_=I[o+1],T=I[o+s-1],f=I[o+s];s>=t.me&&(i>>=2),a>l&&(a=l);do{if(n=e,I[n+s]!=f||I[n+s-1]!=T||I[n]!=R||I[n+1]!=_)continue;let d=2;for(;d<E&&I[o+d]==I[n+d];)d++;if(r=d,r>s){if(t.Ve=e,s=r,r>=a)break;T=I[o+s-1],f=I[o+s]}}while((e=u[e&A])>c&&--i!=0);return s<=l?s:l}function i_(t,e){SA(t,t.u,t.ue-t.ae,e,t.ae),t.ae=t.ue,kt(t.o)}function qt(t,e){return i_(t,e?1:0),t.o.avail_out==0?e?2:0:null}var Hu=65535;function qn(t,e){return t<e?t:e}function o_(t,e){let n,r,i,o=qn(t.ne-5,t.h),s=0,a=t.o.avail_in;do{if(n=Hu,i=t.p+42>>3,t.o.avail_out<i||(i=t.o.avail_out-i,r=t.ue-t.ae,n>r+t.o.avail_in&&(n=r+t.o.avail_in),n>i&&(n=i),n<o&&(n==0&&e!=4||e==0||n!=r+t.o.avail_in)))break;s=e==4&&n==r+t.o.avail_in?1:0,Wo(t,null,0,s),t.D[t.H-4]=n,t.D[t.H-3]=n>>8,t.D[t.H-2]=~n,t.D[t.H-1]=~n>>8,kt(t.o),r&&(r>n&&(r=n),pt(t.o.next_out,t.o.next_out_index,t.u,t.ae,r),t.o.next_out_index+=r,t.o.avail_out-=r,t.o.total_out+=r,t.ae+=r,n-=r),n&&(wc(t.o,t.o.next_out,t.o.next_out_index,n),t.o.next_out_index+=n,t.o.avail_out-=n,t.o.total_out+=n)}while(s==0);if(a-=t.o.avail_in,a){if(a>=t.h){t.le=2;let c=t.o.next_in_index-t.h;pt(t.u,0,t.o.next_in,c,t.h),t.ue=t.h,t._e=t.ue}else t.Ge-t.ue<=a&&(t.ue-=t.h,pt(t.u,0,t.u,t.h,t.ue),t.le<2&&t.le++,t._e>t.ue&&(t._e=t.ue)),pt(t.u,t.ue,t.o.next_in,t.o.next_in_index-a,a),t.ue+=a,t._e+=qn(a,t.h-t._e);t.ae=t.ue}return t.m<t.ue&&(t.m=t.ue),s?(t.Re=8,3):e!=0&&e!=4&&t.o.avail_in==0&&t.ue==t.ae?1:(i=t.Ge-t.ue,t.o.avail_in>i&&t.ae>=t.h&&(t.ae-=t.h,t.ue-=t.h,pt(t.u,0,t.u,t.h,t.ue),t.le<2&&t.le++,i+=t.h,t._e>t.ue&&(t._e=t.ue)),i>t.o.avail_in&&(i=t.o.avail_in),i&&(wc(t.o,t.u,t.ue,i),t.ue+=i,t._e+=qn(i,t.h-t._e)),t.m<t.ue&&(t.m=t.ue),i=t.p+42>>3,i=qn(t.ne-i,Hu),o=qn(i,t.h),r=t.ue-t.ae,(r>=o||(r||e==4)&&e!=0&&t.o.avail_in==0&&r<=i)&&(n=qn(r,i),s=e==4&&t.o.avail_in==0&&n==r?1:0,Wo(t,t.u,n,s,t.ae),t.ae+=n,kt(t.o)),s&&(t.Re=8),s?2:0)}function Tc(t,e){let n,r=!1;for(;;){if(t.ce<nr){if(Qo(t),t.ce<nr&&e==0)return 0;if(t.ce==0)break}if(n=0,t.ce>=rt&&(n=jo(t,t.ue)),n!=0&&t.ue-n<=ri(t)&&(t.se=r_(t,n)),t.se>=rt)if(t.ue,t.Ve,t.se,r=Lc(t,t.ue-t.Ve,t.se-rt),t.ce-=t.se,t.se<=t.Ae&&t.ce>=rt){t.se--;do t.ue++,n=jo(t,t.ue);while(--t.se!=0);t.ue++}else t.ue+=t.se,t.se=0,t.be=t.u[t.ue],t.be=Ko(t,t.be,t.u[t.ue+1]);else r=ni(t,t.u[t.ue]),t.ce--,t.ue++;if(r){let i=qt(t,!1);if(i!=null)return i}}if(t._e=t.ue<rt-1?t.ue:rt-1,e==4){let i=qt(t,!0);return i??3}if(t.I){let i=qt(t,!1);if(i!=null)return i}return 1}function Jn(t,e){let n,r=!1;for(;;){if(t.ce<nr){if(Qo(t),t.ce<nr&&e==0)return 0;if(t.ce==0)break}if(n=0,t.ce>=rt&&(n=jo(t,t.ue)),t.he=t.se,t.we=t.Ve,t.se=rt-1,n!=0&&t.he<t.Ae&&t.ue-n<=ri(t)&&(t.se=r_(t,n),t.se<=5&&(t.ke==1||t.se==rt&&t.ue-t.Ve>KR)&&(t.se=rt-1)),t.he>=rt&&t.se<=t.he){let i=t.ue+t.ce-rt;t.ue,t.we,t.he,r=Lc(t,t.ue-1-t.we,t.he-rt),t.ce-=t.he-1,t.he-=2;do++t.ue<=i&&(n=jo(t,t.ue));while(--t.he!=0);if(t.de=0,t.se=rt-1,t.ue++,r){let o=qt(t,!1);if(o!=null)return o}}else if(t.de){if(r=ni(t,t.u[t.ue-1]),r&&i_(t,0),t.ue++,t.ce--,t.o.avail_out==0)return 0}else t.de=1,t.ue++,t.ce--}if(t.de&&(r=ni(t,t.u[t.ue-1]),t.de=0),t._e=t.ue<rt-1?t.ue:rt-1,e==4){let i=qt(t,!0);return i??3}if(t.I){let i=qt(t,!1);if(i!=null)return i}return 1}function PA(t,e){let n,r,i,o;for(;;){if(t.ce<=Le){if(Qo(t),t.ce<=Le&&e==0)return 0;if(t.ce==0)break}if(t.se=0,t.ce>=rt&&t.ue>0&&(i=t.ue-1,r=t.u[i],r==++i&&r==++i&&r==++i)){o=t.ue+Le;do;while(r==++i&&r==++i&&r==++i&&r==++i&&r==++i&&r==++i&&r==++i&&r==++i&&i<o);t.se=Le-(o-i),t.se>t.ce&&(t.se=t.ce)}if(t.se>=rt?(t.ue,t.ue,t.se,n=Lc(t,1,t.se-rt),t.ce-=t.se,t.ue+=t.se,t.se=0):(n=ni(t,t.u[t.ue]),t.ce--,t.ue++),n){let s=qt(t,!1);if(s!=null)return s}}if(t._e=0,e==4){let s=qt(t,!0);return s??3}if(t.I){let s=qt(t,!1);if(s!=null)return s}return 1}function yA(t,e){let n=!1;for(;;){if(t.ce==0&&(Qo(t),t.ce==0)){if(e==0)return 0;break}if(t.se=0,n=ni(t,t.u[t.ue]),t.ce--,t.ue++,n){let r=qt(t,!1);if(r!=null)return r}}if(t._e=0,e==4){let r=qt(t,!0);return r??3}if(t.I){let r=qt(t,!1);if(r!=null)return r}return 1}var tr=852,s_=592,a_=594,c_=gc.map(t=>t+1),E_=pc.subarray(0,-1).map(t=>t+3),CA=[16,1,73,1,200,1],FA=[144,1,72,1,78,1],l_=Jo.map(T_),f_=Jo.map(d_);l_.push(64,2),f_.push(142,2);var u_=si.slice(0,-2).map(T_),__=si.slice(0,-2).map(d_);u_.push(...CA),__.push(...FA);var bA=new At([...E_,258,0,0]),UA=new At([...E_,3,0,0]),MA=or(u_),xA=or(__),HA=new At([...c_,0,0]),BA=new At([...c_,32769,49153]),YA=or(l_),vA=or(f_);function T_(t,e){return e%2?t:t+16}function d_(t,e){return e%2?t:t+128}function GA(t,e){let n,r=t._,i=t.next_in_index,o=t.next_out_index,s=t.next_in,a=t.next_out,c=r.u,u=r.A>>>0,A=r.p>>>0,I=r.et,l=r.tt,E=(1<<r.nt)-1,R=(1<<r.rt)-1,_=r.h>>>0,T=r.m>>>0,f=r.v>>>0,d=r.it,N=o-(e-t.avail_out),S=o+(t.avail_out-257),D=i+(t.avail_in-5),g=0,p=0,w=0,m=0;t:do{for(;A<15;){if(!(i<s.length))break t;u+=s[i++]<<A,A+=8}n=I[u&E];e:for(;;){if(w=n>>>16&255,u>>>=w,A-=w,w=n>>>24,w==0){a[o++]=65535&n;break}if(16&w){if(g=65535&n,w&=15,w){for(;A<w;){if(!(i<s.length)){r.ft=16200;break t}u+=s[i++]<<A,A+=8}g+=u&(1<<w)-1,u>>>=w,A-=w}for(;A<15;){if(!(i<s.length)){r.ft=16200;break t}u+=s[i++]<<A,A+=8}n=l[u&R];n:for(;;){if(w=n>>>16&255,u>>>=w,A-=w,w=n>>>24,16&w){if(p=65535&n,w&=15,w){for(;A<w;){if(!(i<s.length)){r.ft=16200;break t}u+=s[i++]<<A,A+=8}p+=u&(1<<w)-1,u>>>=w,A-=w}let y=g,C=o-N;if(p>C){let h=p-C;if(h>T&&d){t.msg="invalid distance too far back",r.ft=16209;break t}if(f==0){if(m=_-h,!(h<y)){for(let L=0;L<y;++L)a[o++]=c[m++];continue t}for(let L=0;L<h;++L)a[o++]=c[m++];y-=h,m=o-p}else if(f<h){m=_+f-h;let L=h-f;if(!(L<y)){for(let V=0;V<y;++V)a[o++]=c[m++];continue t}for(let V=0;V<L;++V)a[o++]=c[m++];if(y-=L,m=0,!(f<y)){for(let V=0;V<y;++V)a[o++]=c[m++];continue t}for(let V=0;V<f;++V)a[o++]=c[m++];y-=f,m=o-p}else{if(m=f-h,!(h<y)){for(let L=0;L<y;++L)a[o++]=c[m++];continue t}for(let L=0;L<h;++L)a[o++]=c[m++];y-=h,m=o-p}for(;y>2;)a[o++]=a[m++],a[o++]=a[m++],a[o++]=a[m++],y-=3;y&&(a[o++]=a[m++],y>1&&(a[o++]=a[m++]))}else{for(m=o-p;y>2;)a[o++]=a[m++],a[o++]=a[m++],a[o++]=a[m++],y-=3;y&&(a[o++]=a[m++],y>1&&(a[o++]=a[m++]))}break}if(64&w){t.msg="invalid distance code",r.ft=16209;break t}n=l[(65535&n)+(u&(1<<w)-1)];continue n}break}if(64&w){if(32&w){r.ft=16191;break t}t.msg="invalid literal/length code",r.ft=16209;break t}n=I[(65535&n)+(u&(1<<w)-1)];continue e}}while(i<D&&o<S);let B=A>>3;i-=B,A-=B<<3,u&=(1<<A)-1,t.next_in_index=i,t.next_out_index=o,t.avail_in=i<D?D-i+5:5-(i-D),t.avail_out=o<S?S-o+257:257-(o-S),r.A=u>>>0,r.p=A>>>0}var kA=new An(0);function R_(t,e){let n=kA,r=e?tr+a_:tr+s_;return{...ku(t,0),o:t,ft:16180,lt:!1,O:0,_t:!1,ot:0,ut:0,ct:0,st:0,u:Ct,ht:0,wt:0,qe:0,et:n,tt:n,nt:0,rt:0,dt:0,bt:0,gt:0,kt:0,vt:n,xt:new At(320),At:new At(288),yt:new An(r),zt:0,it:!0,Mt:0,Rt:0,Bt:e}}function $o(t,e,n){return t<<24|e<<16|n}function dc(t=0,e=0,n=0){return $o(t,e,n)}function Rc(t=1){return $o(64,t,0)}function VA(t=0){return $o(96,t,0)}function Bu(t){return((255&t)<<24|(t>>8&255)<<16|(t>>16&255)<<8|t>>24&255)>>>0}var Qn=15,XA={Bt:!1,Wt:bA,Gt:MA,Vt:HA,St:YA,Ct:20,Dt:257,Ht:0,jt:s_,It:!1,Qt:!0},ZA={Bt:!0,Wt:UA,Gt:xA,Vt:BA,St:vA,Ct:19,Dt:256,Ht:-1,jt:a_,It:!0,Qt:!1};function ti(t,e,n,r,i,o,s,a){let c,u,A,I,l,E,R,_,T,f,d,N,S,D,g,p,w,m,B,y=new At(Qn+1),C=new At(Qn+1),h=a?ZA:XA;for(c=0;c<=Qn;c++)y[c]=0;for(u=0;u<n;u++)y[e[u]]++;for(l=i.Lt,I=Qn;I>=1&&y[I]==0;I--);if(l>I&&(l=I),I==0)return h.Qt?(g=Rc(1),r.Lt[0]=g,r.Lt[1]=g,i.Lt=1,0):-1;for(A=1;A<I&&y[A]==0;A++);for(l<A&&(l=A),_=1,c=1;c<=Qn;c++)if(_<<=1,_-=y[c],_<0)return-1;if(_>0&&(t==0||I!=1))return-1;for(C[1]=0,c=1;c<Qn;c++)C[c+1]=C[c]+y[c];for(u=0;u<n;u++)e[u]!=0&&(o[C[e[u]]++]=u);switch(t){case 0:w=m=o,B=h.Ct;break;case 1:w=h.Wt,m=h.Gt,B=h.Dt;break;default:w=h.Vt,m=h.St,B=h.Ht}if(f=0,u=0,c=A,p=s.Lt,E=l,R=0,S=-1,T=1<<l,D=T-1,t==1&&(h.It?T>=tr:T>tr)||t==2&&(h.It?T>=h.jt:T>h.jt))return 1;for(;;){g=zA(o,u,c,R,t,w,m,B,h.Bt),d=1<<c-R,N=1<<E,A=N;do{N-=d;let L=(f>>R)+N;r.Lt[p+L]=g}while(N!=0);for(d=1<<c-1;f&d;)d>>=1;if(d!=0?(f&=d-1,f+=d):f=0,u++,--y[c]==0){if(c==I)break;c=e[o[u]]}if(c>l&&(f&D)!=S){for(R==0&&(R=l),p+=1<<E,E=c-R,_=1<<E;E+R<I&&(_-=y[E+R],!(_<=0));)E++,_<<=1;if(T+=1<<E,t==1&&(h.It?T>=tr:T>tr)||t==2&&(h.It?T>=h.jt:T>h.jt))return 1;S=f&D,r.Lt[s.Lt+S]=$o(E,l,p-s.Lt)}}if(f!=0)for(g=Rc(c-R);f!=0;){for(R!=0&&(f&D)!=S&&(R=0,c=l,p=s.Lt,E=l,g=Rc(c)),r.Lt[p+(f>>R)]=g,d=1<<c-1;f&d;)d>>=1;d!=0?(f&=d-1,f+=d):f=0}return s.Lt+=T,i.Lt=l,0}function zA(t,e,n,r,i,o,s,a,c){let u;if(c?t[e]<a:t[e]+1<a)u=dc(0,n-r,t[e]);else if(c?t[e]>a:t[e]>=a)if(c&&i==1){let A=t[e]-257;u=dc(s[A],n-r,o[A])}else{let A=c?t[e]:t[e]-a;u=dc(s[A],n-r,o[A])}else u=VA(n-r);return u}var qo=new An(0),WA={Nt:!0,Zt:new An(544),Jt:qo,Pt:qo},KA={Nt:!0,Zt:new An(544),Jt:qo,Pt:qo};function jA(){let t=Gu();return t._=R_(t,!1),t}function ai(t){let e;return!(t&&(e=t._,!(!e||e.o!=t||e.Bt&&(e.ft<16191||e.ft>16209)||!e.Bt&&(e.ft<16180||e.ft>16211))))}function qA(t){let e;return ai(t)?-2:(e=t._,t.total_in=t.total_out=e.st=0,t.msg="",e.O&&(t.i=1&e.O),e.ft=e.Bt?16191:16180,e.lt=!1,e._t=!1,e.ot=-1,e.ut=e.Bt?65536:32768,delete e.T,e.A=0,e.p=0,e.et=e.yt,e.tt=e.yt,e.vt=e.yt,e.it=!0,e.Mt=-1,0)}function JA(t){let e;return ai(t)?-2:(e=t._,e.h=0,e.m=0,e.v=0,qA(t))}function QA(t,e){let n,r;if(ai(t))return-2;if(r=t._,e<0){if(e<-16)return-2;n=0,r.Bt=e==-16,e=-e}else n=5+(e>>4),r.Bt=!1,e<48&&(e&=15);let i=r.Bt?16:15;return e&&(e<8||e>i)?-2:(r.u.length>0&&r.k!=e&&(r.u=Ct),r.O=n,r.k=e,JA(t))}function $A(t,e){let n,r;if(!t)return-2;t.msg="";let i=e==-16;return r=R_(t,i),t._=r,r.o=t,r.ft=i?16191:16180,n=QA(t,e),n}function t0(t){let e=t.Bt?KA:WA,n={Lt:0};if(e.Nt){let r,i,o;for(r=0;r<144;)t.xt[r++]=8;for(;r<256;)t.xt[r++]=9;for(;r<280;)t.xt[r++]=7;for(;r<288;)t.xt[r++]=8;e.Zt.fill(0),o=e.Zt,e.Jt=o,i=9;let s={Lt:o},a={Lt:i},c={Lt:0};for(ti(1,t.xt,288,s,a,t.At,c,t.Bt),o=s.Lt,i=a.Lt,t.zt=c.Lt,r=0;r<32;)t.xt[r++]=5;i=5;let u=c.Lt,A={Lt:o},I={Lt:i};n.Lt=u,ti(2,t.xt,32,A,I,t.At,n,t.Bt),e.Pt=o.slice(u),e.Nt=!1}t.et=e.Jt,t.nt=9,t.tt=e.Pt,t.rt=5,t.zt=n.Lt}function e0(t,e,n){let r=t._;if(!(r.u&&r.u.length!=0||(r.u=new _t(1<<r.k),r.u)))return 1;if(r.h==0&&(r.h=1<<r.k,r.v=0,r.m=0),n>=r.h)pt(r.u,0,e,e.length-r.h,r.h),r.v=0,r.m=r.h;else{let i=r.h-r.v;i>n&&(i=n),pt(r.u,r.v,e,e.length-n,i),(n-=i)?(pt(r.u,0,e,e.length-n,n),r.v=n,r.m=r.h):(r.v+=i,r.v==r.h&&(r.v=0),r.m<r.h&&(r.m+=i))}return 0}var Yu=class extends dn{constructor(){super("Need more input")}};function n0(t,e){let n,r,i,o,s,a,c,u,A,I,l,E,R,_,T,f,d,N=new _t(4);if(ai(t)||!t.next_out||!t.next_in&&t.avail_in!=0)return-2;a=0,u=0,c=0,A=0,r=Ct,i=0,o=Ct,s=0,n=t._,n.ft==16191&&(n.ft=16192),w(),I=a,l=c,d=0;try{for(;;)switch(n.ft){case 16180:if(n.O==0){n.ft=16192;break}if(C(16),2&n.O&&u==35615){n.k==0&&(n.k=15),n.ct=Yt(0),n.ct=g(n.ct,u),B(),n.ft=16181;break}if(n.T&&(n.T.Ot=-1),!(1&n.O)||((h(8)<<8)+(u>>8))%31){t.msg="incorrect header check",n.ft=16209;break}if(h(4)!=8){t.msg="unknown compression method",n.ft=16209;break}if(L(4),f=h(4)+8,n.k==0&&(n.k=f),f>15||f>n.k){t.msg="invalid window size",n.ft=16209;break}n.ut=1<<f,n.ot=0,t.i=n.ct=Qr(0),n.ft=512&u?16189:16191,B();break;case 16181:if(C(16),n.ot=u,(255&n.ot)!=8){t.msg="unknown compression method",n.ft=16209;break}if(57344&n.ot){t.msg="unknown header flags set",n.ft=16209;break}n.T&&(n.T.Ee=u>>8&1),512&n.ot&&4&n.O&&(n.ct=g(n.ct,u)),B(),n.ft=16182;case 16182:C(32),n.T&&(n.T.Ye=u),512&n.ot&&4&n.O&&(n.ct=p(n.ct,u)),B(),n.ft=16183;case 16183:C(16),n.T&&(n.T.Tt=255&u,n.T.$e=u>>8),512&n.ot&&4&n.O&&(n.ct=g(n.ct,u)),B(),n.ft=16184;case 16184:1024&n.ot?(C(16),n.ht=u,n.T&&(n.T.Ke=u),512&n.ot&&4&n.O&&(n.ct=g(n.ct,u)),B()):n.T&&(n.T.qe=Ct),n.ft=16185;case 16185:if(1024&n.ot&&(E=n.ht,E>a&&(E=a),E&&(n.T&&n.T.qe&&n.T.Ut&&(f=n.T.Ke-n.ht)<n.T.Ut&&pt(n.T.qe,f,r,i,E),512&n.ot&&4&n.O&&(n.ct=Yt(n.ct,r.subarray(i,i+E),E)),a-=E,i+=E,n.ht-=E),n.ht))return S();n.ht=0,n.ft=16186;case 16186:if(2048&n.ot){if(a==0)return S();E=0;do f=r[i+E++],n.T&&n.T.Et&&n.ht<n.T.Et&&(n.T.Xe[n.ht++]=f);while(f&&E<a);if(512&n.ot&&4&n.O&&(n.ct=Yt(n.ct,r.subarray(i,i+E),E)),a-=E,i+=E,f)return S()}else n.T&&(n.T.Xe=Ct);n.ht=0,n.ft=16187;case 16187:if(4096&n.ot){if(a==0)return S();E=0;do f=r[i+E++],n.T&&n.T.qt&&n.ht<n.T.qt&&(n.T.Fe[n.ht++]=f);while(f&&E<a);if(512&n.ot&&4&n.O&&(n.ct=Yt(n.ct,r.subarray(i,i+E),E)),a-=E,i+=E,f)return S()}else n.T&&(n.T.Fe=Ct);n.ft=16188;case 16188:if(512&n.ot){if(C(16),4&n.O&&u!=(65535&n.ct)){t.msg="header crc mismatch",n.ft=16209;break}B()}n.T&&(n.T.Ue=n.ot>>9&1,n.T.Ot=1),t.i=n.ct=Yt(0),n.ft=16191;break;case 16189:C(32),t.i=n.ct=Bu(u),B(),n.ft=16190;case 16190:if(!n._t)return m(),2;t.i=n.ct=Qr(0),n.ft=16191;case 16191:if(e==5||e==6)return S();case 16192:if(n.lt){V(),n.ft=16206;break}switch(C(3),n.lt=!!h(1),L(1),h(2)){case 0:n.ft=16193;break;case 1:if(t0(n),n.ft=16199,e==6)return L(2),S();break;case 2:n.ft=16196;break;case 3:t.msg="invalid block type",n.ft=16209}L(2);break;case 16193:if(V(),C(32),(65535&u)!=(u>>>16^65535)){t.msg="invalid stored block lengths",n.ft=16209;break}if(n.ht=65535&u,B(),n.ft=16194,e==6)return S();case 16194:n.ft=16195;case 16195:if(E=n.ht,E){if(E>a&&(E=a),E>c&&(E=c),E==0)return S();pt(o,s,r,i,E),a-=E,i+=E,c-=E,s+=E,n.ht-=E;break}n.ft=16191;break;case 16196:if(C(14),n.bt=h(5)+257,L(5),n.gt=h(5)+1,L(5),n.dt=h(4)+4,L(4),n.bt>286||!n.Bt&&n.gt>30){t.msg=n.Bt?"too many length":"too many length or distance symbols",n.ft=16209;break}n.kt=0,n.ft=16197;case 16197:for(;n.kt<n.dt;)C(3),n.xt[Xo[n.kt++]]=h(3),L(3);for(;n.kt<19;)n.xt[Xo[n.kt++]]=0;n.vt=n.yt,n.et=n.tt=n.vt,n.nt=7;let X={Lt:n.vt},Y={Lt:n.nt},$={Lt:0};if(d=ti(0,n.xt,19,X,Y,n.At,$,n.Bt),n.vt=X.Lt,n.nt=Y.Lt,d){t.msg="invalid code lengths set",n.ft=16209;break}n.kt=0,n.ft=16198;case 16198:for(;n.kt<n.bt+n.gt;){for(;_=n.et[h(n.nt)],!((_>>>16&255)<=A);)y();if((65535&_)<16)L(_>>>16&255),n.xt[n.kt++]=65535&_;else{if((65535&_)==16){if(C(2+(_>>>16&255)),L(_>>>16&255),n.kt==0){t.msg="invalid bit length repeat",n.ft=16209;break}f=n.xt[n.kt-1],E=3+h(2),L(2)}else(65535&_)==17?(C(3+(_>>>16&255)),L(_>>>16&255),f=0,E=3+h(3),L(3)):(C(7+(_>>>16&255)),L(_>>>16&255),f=0,E=11+h(7),L(7));if(n.kt+E>n.bt+n.gt){t.msg="invalid bit length repeat",n.ft=16209;break}for(;E--;)n.xt[n.kt++]=f}}if(n.ft==16209)break;if(n.xt[256]==0){t.msg="invalid code -- missing end-of-block",n.ft=16209;break}n.vt=n.yt,n.nt=9;let Z={Lt:n.vt},K={Lt:n.nt},F={Lt:0};d=ti(1,n.xt,n.bt,Z,K,n.At,F,n.Bt),n.vt=Z.Lt,n.nt=K.Lt;let at=F.Lt;if(n.et=n.vt.slice(0,at),d){t.msg="invalid literal/lengths set",n.ft=16209;break}n.rt=6;let Ot=n.xt.subarray(n.bt,n.bt+n.gt),Nt={Lt:n.vt},Vt={Lt:n.rt},Ft={Lt:at};if(d=ti(2,Ot,n.gt,Nt,Vt,n.At,Ft,n.Bt),n.vt=Nt.Lt,n.rt=Vt.Lt,n.tt=n.vt.slice(at),d){t.msg="invalid distances set",n.ft=16209;break}if(n.ft=16199,e==6)return S();case 16199:n.ft=16200;case 16200:if(!n.Bt&&a>=6&&c>=258){m(),GA(t,l),w(),n.ft==16191&&(n.Mt=-1);break}for(n.Mt=0;_=n.et[h(n.nt)],!((_>>>16&255)<=A);)y();if(_>>>24&&!(_>>>24&240)){for(T=_;_=n.et[(65535&T)+(h((T>>>16&255)+(T>>>24))>>(T>>>16&255))],!((T>>>16&255)+(_>>>16&255)<=A);)y();L(T>>>16&255),n.Mt+=T>>>16&255}if(L(_>>>16&255),n.Mt+=_>>>16&255,n.ht=65535&_,!(_>>>24)){n.ft=16205;break}if(_>>>24&32){n.Mt=-1,n.ft=16191;break}if(_>>>24&64){t.msg="invalid literal/length code",n.ft=16209;break}n.qe=_>>>24&(n.Bt?31:15),n.ft=16201;case 16201:n.qe&&(C(n.qe),n.ht+=h(n.qe),L(n.qe),n.Mt+=n.qe),n.Rt=n.ht,n.ft=16202;case 16202:for(;_=n.tt[h(n.rt)],!((_>>>16&255)<=A);)y();if(!(_>>>24&240)){for(T=_;_=n.tt[(65535&T)+(h((T>>>16&255)+(T>>>24))>>(T>>>16&255))],!((T>>>16&255)+(_>>>16&255)<=A);)y();L(T>>>16&255),n.Mt+=T>>>16&255}if(L(_>>>16&255),n.Mt+=_>>>16&255,_>>>24&64){t.msg="invalid distance code",n.ft=16209;break}n.wt=65535&_,n.qe=_>>>24&15,n.ft=16203;case 16203:n.qe&&(C(n.qe),n.wt+=h(n.qe),L(n.qe),n.Mt+=n.qe),n.ft=16204;case 16204:if(c==0)return S();if(E=l-c,n.wt>E){if(E=n.wt-E,E>n.m&&n.it){t.msg="invalid distance too far back",n.ft=16209;break}E>n.v?(E-=n.v,R=n.h-E):R=n.v-E,E>n.ht&&(E=n.ht),E>c&&(E=c);for(let St=0;St<E;++St)o[s]=255&n.u[R],++s,++R}else{R=s-n.wt,E=n.ht,E>c&&(E=c);for(let St=0;St<E;++St)o[s]=o[R],++s,++R}E>c&&(E=c),c-=E,n.ht-=E,n.ht==0&&(n.ft=16200);break;case 16205:if(c==0)return S();o[s++]=n.ht,c--,n.ft=16200;break;case 16206:if(n.O){if(C(32),l-=c,t.total_out+=l,n.st+=l,4&n.O&&l){let St=o.subarray(s-l,s);t.i=n.ct=D(n.ct,St,l)}if(l=c,4&n.O&&(n.ot?u:Bu(u)>>>0)!=n.ct){t.msg="incorrect data check",n.ft=16209;break}B()}n.ft=16207;case 16207:if(n.O&&n.ot){if(C(32),4&n.O&&u!=(4294967295&n.st)){t.msg="incorrect length check",n.ft=16209;break}B()}n.ft=16208;case 16208:return d=1,S();case 16209:return d=-3,S();case 16210:return-4;default:return-2}}catch(X){if(X instanceof Yu)return S();throw X}function S(){if(m(),n.h||l!=t.avail_out&&n.ft<16209&&((n.Bt?n.ft<16208:n.ft<16206)||e!=4)){let X=l-t.avail_out;if(e0(t,t.next_out.subarray(t.next_out_index-X,t.next_out_index),X))return n.ft=16210,-4}return I-=t.avail_in,l-=t.avail_out,t.total_in+=I,t.total_out+=l,n.st+=l,4&n.O&&l&&(t.i=n.ct=D(n.ct,t.next_out.subarray(t.next_out_index-l,t.next_out_index),l)),t.t=n.p+(n.lt?64:0)+(n.ft==16191?128:0)+(n.ft==16199||n.ft==16194?256:0),(I==0&&l==0&&d==0||e==4&&d==0)&&(d=-5),d}function D(X,Y,$){return n.ot?Yt(X,Y,$):Qr(X,Y,$)}function g(X,Y){return N[0]=255&Y,N[1]=Y>>>8&255,Yt(X,N,2)>>>0}function p(X,Y){return N[0]=255&Y,N[1]=Y>>>8&255,N[2]=Y>>>16&255,N[3]=Y>>>24&255,Yt(X,N,4)>>>0}function w(){o=t.next_out,s=t.next_out_index,c=t.avail_out,r=t.next_in,i=t.next_in_index,a=t.avail_in,u=n.A,A=n.p}function m(){t.next_out=o,t.next_out_index=s,t.avail_out=c,t.next_in=r,t.next_in_index=i,t.avail_in=a,n.A=u,n.p=A}function B(){u=0,A=0}function y(){if(a==0)throw new Yu;a--,u+=(255&r[i])<<A,i++,u>>>=0,A+=8}function C(X){for(;A<X;)y()}function h(X){return u&(1<<X)-1}function L(X){u>>>=X,A-=X}function V(){u>>>=7&A,A-=7&A}}function r0(t){return ai(t)?-2:0}var hc=65536,i0=32768,o0=1048576,vu="trailing data after the end of the stream",s0=class{constructor(t=16,e=hc){this.Xt=[],this.Ft=t;for(let n=0;n<ir.min(t,4);n++)this.Xt.push(new _t(e))}acquire(t=hc){for(let e=this.Xt.length-1;e>=0;e--){let n=this.Xt[e];if(n.length>=t)return this.Xt.splice(e,1),n}return new _t(t)}release(t){this.Xt.length<this.Ft&&this.Xt.push(t)}};function A_(t){let e,n,r,i=new s0(32,hc),o=null,s=null,a=!1;return{readable:new ReadableStream({start(E){e=E},pull(){l()},cancel(E){n.error(E),I(E)}},{highWaterMark:o0,size:E=>E.Yt.length}),writable:new WritableStream({start(E){n=E;let{signal:R}=E;R&&R.addEventListener("abort",()=>I(R.reason))},async write(E){try{await(async function(R){o||(o=c());let _=o.o;if(o.$t){if(R.length)throw new dn(vu);return}let T=0;for(;T<R.length;){let f=ir.min(R.length-T,i0);for(_.next_in=R.subarray(T,T+f),_.next_in_index=0,_.avail_in=f;_.avail_in>0;){if(await A(),a)throw r;let d=u(_,0);if(d==1){o.$t=!0;break}if(d!=0)throw new dn("process error: "+d)}if(o.$t){if(_.avail_in>0||T+f<R.length)throw new dn(vu);break}T+=f}})(E)}catch(R){throw e.error(R),R}},async close(){if(!a){try{await(async function(){if(o&&o.$t)return;o||(o=c());let E=o.o;for(;;){if(await A(),a)throw r;let _=u(E,4);if(_==1)break;if(_!=0)throw new dn("finalization error: "+_)}let R=t.Kt(E);if(R!=0&&R!=0)throw new dn("end failed: "+R)})()}catch(E){throw e.error(E),E}e.close()}},abort(E){e.error(E)}})};function c(){let E=t.en(),R=t.tn(E);if(R!=0&&R!=0)throw new dn("init failed: "+R);return{o:E}}function u(E,R){let _=i.acquire(),T=!1;try{E.next_out=_,E.next_out_index=0,E.avail_out=_.length;let f=t.nn(E,R),d=_.length-E.avail_out;return d>0&&(T=!0,e.enqueue((function(N,S){let D=!1;return{Yt:N.subarray(0,S),release:()=>{D||(D=!0,i.release(N))}}})(_,d))),f}finally{T||i.release(_)}}async function A(){for(;e.desiredSize<=0&&!a;)await new Promise(E=>s=E)}function I(E){a=!0,r=E,l()}function l(){if(s){let E=s;s=null,E()}}}function I_(){return new GR({start(){},transform(t,e){try{e.enqueue(t.Yt.slice(0))}finally{t.release()}},flush(){}})}var a0=new Map([["deflate",15],["gzip",31],["deflate-raw",-15]]),c0=new Map([["deflate",15],["gzip",31],["deflate-raw",-15],["deflate64-raw",-16]]);function O_(t,e){let n=t.get(e);if(n===void 0)throw new TypeError(`Unsupported format: ${e}`);return n}function E0(t="deflate",e){let n=O_(a0,t),r=e&&typeof e.level=="number"?e.level:-1;return A_({en:()=>mA(),tn:i=>wA(i,r,8,n,8,0),nn:LA,Kt:n_})}function l0(t="deflate"){let e=O_(c0,t);return A_({en:()=>jA(),tn:n=>$A(n,e),nn:n0,Kt:r0})}var N_=class{constructor(t="deflate",e){let n=E0(t,e);this.writable=n.writable,this.readable=n.readable.pipeThrough(I_())}},S_=class{constructor(t="deflate"){let e=l0(t);this.writable=e.writable,this.readable=e.readable.pipeThrough(I_())}};eo();pi({workerURI:"./core/web-worker-native.js",wasmURI:null,CompressionStreamFallback:N_,DecompressionStreamFallback:S_});return F_(f0);})();

async function fishReadZip(file,consume,stats) {
  if(file.size>512*1024**2) throw Error('ZIP 超过 512 MB')
  const reader=new FishZip.ZipReader(new FishZip.BlobReader(file),{useWebWorkers:false,filenameEncoding:'gb18030'})
  let count=0,total=0
  try {
    for await(const entry of reader.getEntriesGenerator()){
      if(++count>10000) throw Error('ZIP 超过 10000 项')
      const path=entry.filename.replaceAll('\\','/')
      if(entry.directory||entry.symlink||/(^|\/)(__MACOSX\/|\._)/i.test(path)||! /\.(png|jpe?g|gif|webp)$/i.test(path))continue
      const limit=12*1024**2
      if(entry.encrypted||!entry.uncompressedSize||entry.uncompressedSize>limit){stats.failed++;continue}
      if((total+=entry.uncompressedSize)>512*1024**2)throw Error('ZIP 图片解压后超过 512 MB')
      const chunks=[]
      let size=0
      try {
        await entry.getData(new WritableStream({write(chunk){
          size+=chunk.length
          if(size>entry.uncompressedSize||size>limit)throw Error('图片大小异常')
          chunks.push(chunk)
        }}),{checkSignature:true,useWebWorkers:false})
        const ext=path.split('.').pop().toLowerCase().replace(/^jpg$/,'jpeg')
        await consume(new File(chunks,path.split('/').pop(),{type:'image/'+ext}),path)
      } catch {stats.failed++}
    }
  } finally {await reader.close()}
}
function fishCategory(row){return row.category||"待分类"}
function FishLibraryFilters({selecting,writer,sem,rows,pack,category,choosePack,chooseCategory,changed,run,busy,toast,children}){
 const h=e.default.createElement,[open,toggle]=e.useState(false)
 const {editor,closeEditor}=usePackEditor(()=>toggle(false))
 e.useEffect(()=>{if(selecting)toggle(false)},[selecting])
 const counts=new Map()
 for(const row of rows){
   if(pack&&!row.packList.includes(pack))continue
   const k=fishCategory(row)
   counts.set(k,(counts.get(k)||0)+1)
 }
 const shared={writer,sem,run,busy,toast}
 return h("div",{className:"pf-library-tools"},
   h("div",{className:"pf-library-filters"},
     h(_Sel,{"aria-label":"按来源筛选",value:pack,disabled:busy,onChange:ev=>choosePack(ev.target.value)},
       h("option",{value:""},"全部来源"),sem.packs.map(x=>h("option",{key:x.pack,value:x.pack},x.pack+" · "+x.n))),
     h(_Sel,{"aria-label":"按分类筛选",value:category,disabled:busy,onChange:ev=>chooseCategory(ev.target.value)},
       h("option",{value:""},"全部分类"),["待分类",...Object.keys(sem.classes)].map(k=>h("option",{key:k,value:k},k+" · "+(counts.get(k)||0)))),
     children,
     h(A,{icon:Ba,disabled:selecting||open&&busy,"aria-expanded":open,title:"管理来源和分类",onClick:()=>open?closeEditor():toggle(true)},open?"收起":"管理")),
   open&&h("div",{ref:editor,className:"pf-pack-editor"},h("div",{className:"pf-pack-clip"},
     h("div",{className:"pf-library-manager"},
       h(FishPackBar,{...shared,key:"pack:"+pack,selected:pack,choose:choosePack}),
       h(FishCategoryBar,{...shared,key:"category:"+category,selected:category,changed})))))
}
function FishLibraryTarget({label,value}){
 const h=e.default.createElement
 return h("div",{className:"pf-library-target"},h("b",null,label),h("span",{title:value},value))
}
function FishCategoryBar({writer,sem,selected,run,busy,toast,changed}){
 const h=e.default.createElement,[form,set]=e.useState(null)
 const {editor,closeEditor}=usePackEditor(set)
 const locked=busy||sem.job.active,current=Object.hasOwn(sem.classes,selected)
 const btn=(text,action,disabled=false,kind="")=>h(A,{onClick:action,disabled:locked||disabled,kind},text)
 const perform=fn=>async()=>{
   if(writer.current&&!await writer.current())return
   run(fn)
 }
 const save=perform(async()=>{
   const name=await X("saveCategory",{from:form.from,category:form.name})
   set(null);changed(name,!form.from);toast(form.from?"分类已重命名":"已新建分类「"+name+"」")
 })
 const preview=perform(async()=>set({...await X("removeCategory",{category:selected}),category:selected}))
 const remove=mode=>perform(async()=>{
   const info=await X("removeCategory",{category:form.category,token:form.token,mode})
   await closeEditor();changed(mode==="keep"&&info.count?"待分类":"",false)
   toast((mode==="keep"?"已删除分类，保留 "+info.count+" 张图片":"已删除分类及 "+info.count+" 张图片")+(info.failed?"，有 "+info.failed+" 个文件清理失败":""))
 })
 return h("div",{className:"pf-pack-panel"},
   h("div",{className:"pf-pack-row"},
     h(FishLibraryTarget,{label:"分类",value:selected||"全部分类"}),
     btn("新建分类",()=>set({name:""})),
     current&&btn("重命名分类",()=>set({from:selected,name:selected})),
     current&&btn("删除分类",preview,false,"pf-pack-delete")),
   form&&(form.token?h(FishDeletePanel,{editor},
     h("strong",null,"删除分类「"+form.category+"」？共 "+form.count+" 张，包含所有来源和筛选外的图片。"),
     h("span",null,"只删除分类会保留图片并转入「待分类」，模型将收不到分类信息。"),
     form.count>0&&h("span",{style:{color:"#ac4551"}},"连同图片删除将从表情库所有来源中永久移除这 "+form.count+" 张图片"+(form.shared?"，其中 "+form.shared+" 张由多个来源共用":"")+"。"),
     h("div",{className:"pf-pack-row"},btn("取消",()=>closeEditor()),btn("仅删除分类",remove("keep"),false,"primary"),
       form.count>0&&(form.confirm?btn("确认永久删除 "+form.count+" 张图片",remove("images"),false,"pf-pack-delete"):btn("删除分类及图片",()=>set({...form,confirm:true}),false,"pf-pack-delete"))))
   :h("div",{className:"pf-pack-editor"},h("div",{className:"pf-pack-clip"},
     h("div",{className:"pf-inline",style:{flexWrap:"wrap"}},
       h("input",{"aria-label":"分类名称",placeholder:"分类名称",autoFocus:true,maxLength:40,value:form.name,onChange:ev=>set({...form,name:ev.target.value}),onKeyDown:ev=>{
         if(ev.key==="Enter"&&!ev.nativeEvent.isComposing&&!locked&&form.name.trim())save()
       }}),btn("保存",save,!form.name.trim(),"primary"),btn("取消",()=>set(null)))))))
}
function FishPackBar({writer,sem,selected,choose,run,busy,toast}) {
  const h=e.default.createElement,[form,set]=e.useState(null)
  const {editor,closeEditor}=usePackEditor(set)
  const current=sem.packs.find(x=>x.pack===selected)
  const locked=busy||sem.job.active
  const input=(label,value,onChange)=>h('input',{'aria-label':label,placeholder:label,maxLength:80,value,onChange:ev=>onChange(ev.target.value)})
  const btn=(label,click,disabled=false,kind='')=>h(A,{disabled:locked||disabled,onClick:click,kind},label)
  const previewClear=async()=>{
    if(writer.current&&!await writer.current()) return
    run(async()=>{
      const info=await X('clearPackSemantics',{pack:selected})
      if(!info.count){set(null);toast('本来源没有可清空的语义或向量');return}
      set({...info,pack:selected,clear:true})
    })
  }
  return h('div',{className:'pf-pack-panel'},
    h('div',{className:'pf-pack-row'},
      h(FishLibraryTarget,{label:"来源",value:selected||"全部来源"}),
      btn('新建来源',()=>set({pack:''})),
      current&&btn('重命名来源',()=>set({...current,from:selected})),
      current&&btn('清空本来源语义',previewClear,!current.n,'pf-pack-clear'),
      current&&btn('删除来源',()=>run(async()=>set({...await X('removePack',{pack:selected}),pack:selected})),false,'pf-pack-delete')),
    h('small',null,fishImportHint(selected)),
    form?.clear ? h('div',{className:'pf-ag-intro pf-pack-confirm'},
      h('strong',null,'清空「'+form.pack+'」中 '+form.count+' 张表情的语义和向量？'),
      h('span',null,'包含筛选外的表情。将清除描述、标签、图中文字和建议分类，保留原图、名称和手动分类。此操作无法撤销。'),
      form.shared>0&&h('strong',null,'其中 '+form.shared+' 张与其他来源共用，其他来源中的这些表情也会失去语义和向量。'),
      h(te,null,btn('取消',()=>set(null)),btn('确认清空',()=>run(async()=>{
        const info=await X('clearPackSemantics',{pack:form.pack,token:form.token})
        set(null);choose(form.pack);toast('已清空 '+info.count+' 张表情的语义和向量')
      }),false,'primary'))) :
    form?.token ? h(FishDeletePanel,{editor},
      h('strong',null,'删除整个来源「'+form.pack+'」及其中 '+form.removed+' 张独有表情？'),
      h('span',null,'保留其他来源共用的 '+form.kept+' 张。删除包含筛选外的表情，无法撤销。'),
      h(te,null,btn('取消',()=>closeEditor()),btn('确认删除',()=>run(async()=>{
        const info=await X('removePack',{pack:form.pack,token:form.token})
        await closeEditor();choose('');toast('已删除 '+info.removed+' 张，保留共享图 '+info.kept+' 张'+(info.failed?'，有 '+info.failed+' 个文件清理失败':''))
      }),false,'primary'))) :
    null,
    form&&!form.token&&!form.clear&&h('div',{className:'pf-pack-editor',ref:editor,key:form.from||''},
        h('div',{className:'pf-pack-clip'},
          h('div',{className:'pf-inline',style:{flexWrap:'wrap',paddingBottom:7}},
            input('来源名称',form.pack,pack=>set({...form,pack})),
            btn('保存',()=>run(async()=>{
              const pack=await X('savePack',{from:form.from,pack:form.pack})
              await closeEditor(()=>{choose(pack);toast('来源已保存')})
            }),!form.pack.trim(),'primary'),btn('取消',()=>closeEditor())))))
}
function fishImportHint(pack){
  return pack?'图片和 ZIP 将导入「'+pack+'」':'图片归入默认来源，ZIP 按文件名归类。'
}
function usePackEditor(set){
  const editor=e.useRef(null)
  const closeEditor=async(next)=>{
    const el=editor.current
    if(!el||el.inert) return
    if(!matchMedia('(prefers-reduced-motion: reduce)').matches){
      el.inert=true
      const height=el.offsetHeight
      el.style.overflow='hidden'
      await el.animate([{height:height+'px',opacity:getComputedStyle(el).opacity},
        {height:'0px',opacity:0,translate:'0 -6px'}],
        {duration:180,easing:'ease-in',fill:'forwards'}).finished.catch(()=>{})
    }
    if(editor.current===el){set(null);next?.()}
  }
  return {editor,closeEditor}
}
function FishDeletePanel({editor,children}){
 const h=e.default.createElement
 return h("div",{className:"pf-pack-editor",ref:editor},
   h("div",{className:"pf-pack-clip"},
     h("div",{className:"pf-ag-intro pf-pack-confirm"},children)))
}
async function fishImport(files,selected,toast,reset) {
  const stats={added:0,linked:0,duplicate:0,failed:0}
  let error=''
  for(const file of files) {
    const zip=/\.zip$/i.test(file.name)
    const pack=selected||(zip?file.name.slice(0,-4).trim().slice(0,80):'')
    async function send(image,path){
      try{
        const result=await X('importArt',{bytes:await Jo(image,12),thumb:await Sr(image),name:image.name.replace(/\.[^.]+$/,''),path,pack,existing:!!selected})
        stats[result.status]++
      }catch(err){stats.failed++;error=err.message}
    }
    if(zip)try{await fishReadZip(file,send,stats)}catch(err){stats.failed++;error=err.message}
    else await send(file,file.name)
  }
  reset()
  toast(Object.values(stats).some(Boolean)?'新增 '+stats.added+' 张，关联 '+stats.linked+' 张，重复 '+stats.duplicate+' 张，失败 '+stats.failed+' 项'+(error?' · '+error:''):'未找到支持的图片')
}

function FishBatchActions({chosen,elsewhere,sem,pack,busy,run,toast,finish,configure}){
 const h=e.default.createElement
 const [action,select]=e.useState(""),[target,destination]=e.useState("")
 const submitting=e.useRef(false)
 const items=[...chosen.values()], count=items.length
 const shared=items.filter(x=>x.packList.length>1).length
 const names={rebuild:"重建语义及向量",clear:"清除语义及向量",pack:"移动来源",category:"移动分类",delete:"删除表情"}
 const locked=busy||sem.job.active
 const moving=action==="pack"||action==="category"
 const off=action==="rebuild"&&sem.config.provider==="off"
 const targets=action==="pack"?sem.packs.map(x=>x.pack).filter(x=>x!==pack):["待分类",...Object.keys(sem.classes)]
 const danger=action==="delete"||action==="clear"
 const hint={
   clear:"清除描述、标签、图中文字、建议分类和向量，保留图片、名称与手动分类。无法撤销。",
   rebuild:off?"请先启用向量模型，再重建所选表情。":"将调用视觉和向量模型，覆盖已有语义及向量，保留手动分类。",
   pack:!targets.length?"请先退出批量选择，在「管理」中新建目标来源。":pack?"只移动「"+pack+"」中的关联，保留其他来源。":
     shared?"其中 "+shared+" 张属于多个来源，移动后仅保留目标来源。要保留其他关联，请先筛选一个来源。":"将所选表情移到目标来源，已有的图片不会重复添加。",
   category:"保留原有语义。分类变更后，旧向量将失效，需要重新构建。",
   delete:"将从所有来源永久删除所选表情及其原文件，无法撤销。"
 }
 function submit(){
   if(locked||submitting.current||!count||!action||(moving&&!targets.includes(target)))return
   submitting.current=true
   run(async()=>{
     try{
       const result=await X("artBatch",{action,items,from:pack,confirm:true,target:action==="category"&&target==="待分类"?"":target})
       const messages={rebuild:"已开始重建",clear:"已清除语义及向量",pack:"已移动来源",category:"已移动分类",delete:"已删除表情"}
       toast((result.count?messages[action]+" · "+result.count+" 张":"所选表情无需更改")+(result.failed?"，"+result.failed+" 个原文件清理失败":""))
       finish()
     }finally{submitting.current=false}
   })
 }
 const button=(key,icon)=>h(A,{key,icon,kind:"pf-batch-"+key,disabled:locked||!count,onClick:()=>{destination("");select(key)}},names[key])
 return h(e.default.Fragment,null,
   sem.job.active?h("small",null,"语义任务正在运行，完成后即可操作。"):
   !action?h("div",{className:"pf-batch-actions"},
     button("rebuild",Le),button("clear"),button("pack"),button("category"),button("delete",De)):
   h("div",{className:"pf-batch-confirm",role:"group","aria-label":names[action]},
     h("div",{className:"pf-batch-fields"},
       h("b",null,names[action]+" · "+count+" 张"),
       moving&&targets.length>0&&h(_Sel,{"aria-label":action==="pack"?"目标来源":"目标分类",value:target,disabled:busy,onChange:ev=>destination(ev.target.value)},
         h("option",{value:"",disabled:true},action==="pack"?"选择目标来源":"选择目标分类"),
         targets.map(k=>h("option",{key:k,value:k},k))),
       h(A,{disabled:busy,onClick:()=>select("")},"取消"),
       off?h(A,{kind:"primary",onClick:configure},"前往配置"):
       h(A,{kind:danger?"pf-batch-danger":"primary",disabled:locked||moving&&!targets.includes(target),onClick:submit},
         moving?"确认移动":action==="delete"?"确认删除":action==="clear"?"确认清除":"确认重建")),
     h("small",null,elsewhere?"含其他页的 "+elsewhere+" 张。":"",hint[action],!moving&&shared>0&&!off?" 其中 "+shared+" 张由多个来源共用，所有来源都会受到影响。":"")))
}

function FishArtGallery({rows,scope,sem,pack,busy,run,toast,refresh,configure,selecting,setSelecting,writer,edit,current,order,rebuilding,page,last,size,go,semanticSort,oldFirst,flip}){
 const h=e.default.createElement
 const [selection,set]=e.useState(()=>new Map())
 const [version,reset]=e.useState(0)
 function change(next){set(next);reset(n=>n+1)}
 const barRef=e.useRef(null),gridRef=e.useRef(null),headHeight=e.useRef(34)
 async function leave(after){
   const bar=barRef.current,grid=gridRef.current
   if(!bar||bar.inert)return
   if(!matchMedia('(prefers-reduced-motion: reduce)').matches){
     bar.inert=true
     grid.inert=true
     bar.style.overflow='hidden'
     bar.style.alignContent='start'
     const timing={duration:180,easing:'ease-in',fill:'forwards'}
     for(const mark of grid.querySelectorAll('.pf-batch-check')){
       mark.animate([{opacity:1,scale:1},{opacity:0,scale:.55}],timing)
     }
     await bar.animate([
       {height:bar.offsetHeight+'px',opacity:1},
       {height:headHeight.current+'px',opacity:0,translate:'0 -6px'}
     ],timing).finished.catch(()=>{})
     grid.inert=false
     if(barRef.current!==bar)return
   }
   change(new Map())
   setSelecting(false)
   after?.()
 }
 e.useEffect(()=>{if(selecting)change(new Map())},[scope])
 const snapshot=row=>({id:row.id,revision:row.revision,packList:row.packList})
 const visible=rows.slice(page*size,(page+1)*size)
 const chosen=new Map()
 if(selecting)for(const row of rows)if(selection.has(row.id))chosen.set(row.id,selection.get(row.id))
 const all=rows.length>0&&chosen.size===rows.length
 const toggle=row=>{
   const next=new Map(chosen)
   if(next.has(row.id))next.delete(row.id)
   else next.set(row.id,snapshot(row))
   change(next)
 }
 async function start(){
   if(writer.current&&!await writer.current())return
   headHeight.current=barRef.current?.offsetHeight||34
   edit(null)
   change(new Map())
   setSelecting(true)
 }
 async function open(row){
   if(selecting)return toggle(row)
   if(writer.current&&!await writer.current())return
   order.current=rows.map(x=>x.id)
   if(current?.id!==row.id)edit(row)
 }
 const pager=last>0&&h(te,null,
   h(A,{title:"上一页",icon:ie,disabled:page===0,onClick:()=>go(page-1)}),page+1," / ",last+1,
   h(A,{title:"下一页",icon:re,disabled:page>=last,onClick:()=>go(page+1)}))
 return h(e.default.Fragment,null,
   selecting?h("div",{key:"batch",ref:barRef,className:"pf-batch-bar"},
     h("div",{className:"pf-between"},
       h(te,null,
         h(A,{kind:"pf-batch-all",disabled:busy||!rows.length,title:"选择当前筛选结果的所有页","aria-pressed":all,
           onClick:()=>change(all?new Map():new Map(rows.map(x=>[x.id,snapshot(x)])))},all?"取消全选":"全选"),
         h("span",{className:"pf-batch-total","aria-live":"polite"},"已选 ",h("b",null,chosen.size)," / ",rows.length," 张"),
         h(A,{disabled:busy,onClick:()=>leave()},"退出批选")),
       pager),
     h("div",{className:"pf-pack-editor"},h("div",{className:"pf-pack-clip"},
       h(FishBatchActions,{key:version,chosen,elsewhere:chosen.size-visible.filter(row=>chosen.has(row.id)).length,sem,pack,busy,run,toast,finish:()=>leave(refresh),configure:()=>leave(configure)})))):
   h("div",{key:"gallery",ref:barRef,className:"pf-between pf-gallery-head"},
     h(te,null,h("small",null,semanticSort?"语义匹配 · ":"","共 ",rows.length," 张",semanticSort?"，按相似度和标签排序":""),
       !semanticSort&&h(A,{kind:"clear",title:"按最近移入、保存或新增的顺序排列",onClick:flip},oldFirst?"最旧在前 ↑":"最新在前 ↓"),
       h(A,{kind:"pf-batch-start",icon:qe,disabled:busy||!rows.length||sem.job.active,onClick:start},"批量选择")),
     pager),
   h("div",{ref:gridRef,className:"pf-artGrid","data-selecting":selecting?"true":undefined},visible.map((row,index)=>{
     const checked=selecting?chosen.has(row.id):current?.id===row.id
     return h("button",{type:"button",key:row.id,style:{"--d":Math.min(index,11)},disabled:selecting&&busy,
       onClick:()=>open(row),"aria-pressed":checked,title:_stkPreview(row)},
       h(_a,{id:row.id}),
       selecting&&h("i",{className:"pf-batch-check","aria-hidden":true},checked&&h(ye,{size:14,strokeWidth:3})),
       h("span",null,row.enabled?"":"○ ",row.name),
       h("small",null,rebuilding.some(x=>x.id===row.id&&(x.status==="vision"||x.status==="vector"))?"重建中…":fishCategory(row)))
   })))
}

function Pr({initialTab:_it}={}){
 const firstLibrary=e.useRef(true)
 const [selecting,setSelecting]=e.useState(false);const writer=e.useRef(null),artOrder=e.useRef([]),[oldFirst,setOldFirst]=e.useState(false);let{task:a,busy:t,revision:r,toast:l,models:_ms,s:_cfg}=ue(),[u,c]=(0,e.useState)(null),[w,s]=(0,e.useState)([]),[I,g]=(0,e.useState)(()=>typeof _it==="number"?_it:0),[p,m]=(0,e.useState)(null),[f,k]=(0,e.useState)(null),[S,x]=(0,e.useState)(""),[F,z]=(0,e.useState)("all"),[C,T]=(0,e.useState)(0),[q,H]=(0,e.useState)(""),[O,V]=(0,e.useState)(""),[W,Q]=(0,e.useState)(null),[j,K]=(0,e.useState)("missing"),[E,J]=(0,e.useState)(""),[_act,_setAct]=(0,e.useState)(null),[_actOut,_setActOut]=(0,e.useState)(!1),[_rbTick,_setRbTick]=(0,e.useState)(0),[_rbItems,_setRbItems]=(0,e.useState)(()=>[..._rb.items]),_actT=(0,e.useRef)(0),n={sem:u,scope:j,setScope:K,pack:E,choosePack:J},v=(0,e.useRef)(null),D=()=>{T(0),Q(null)},_openAct=L=>{clearTimeout(_actT.current),_setActOut(!1),_setAct(L)},_closeAct=cb=>{if(!_act)return;clearTimeout(_actT.current),_setActOut(!0),_actT.current=setTimeout(()=>{_setAct(null),_setActOut(!1),cb?.()},170)};(0,e.useEffect)(()=>{typeof _it==="number"&&g(_it)},[_it]);(0,e.useEffect)(()=>{if(!_act)return;let _ek=ev=>ev.key==="Escape"&&_closeAct();return window.addEventListener("keydown",_ek),()=>window.removeEventListener("keydown",_ek)},[_act]),(0,e.useEffect)(()=>()=>clearTimeout(_actT.current),[]);(0,e.useEffect)(()=>{let _rf=()=>_setRbTick(n=>n+1);return _rb.refreshSubs.add(_rf),_rb.subs.add(_setRbItems),()=>{_rb.refreshSubs.delete(_rf),_rb.subs.delete(_setRbItems)}},[]);if((0,e.useEffect)(()=>{let L=!0,Z,M=async()=>{try{
 const initial=firstLibrary.current
 firstLibrary.current=false
 if(!initial)fishToolReads.delete('library')
 const loaded=initial?await fishLibrary():null
 let _=loaded?.sem??await X("semantic");if(!L||(c(_),(_.job.active||_.queued)&&(Z=setTimeout(M,_.job.active?1e3:1450)),_.job.active&&w.length))return;let b=loaded?.art??await X("art");L&&s(b)}catch(_){L&&l(_.message)}};return M(),()=>{L=!1,clearTimeout(Z)}},[r,_rbTick]),!u)return e.default.createElement(Fe,null,"正在读取表情语义");const singleArt=_act?.id?_act:null;let{job:y,counts:P}=u,_missL=Math.max(0,P.total-P.labeled),_missV=P.missingVector??Math.max(0,P.total-P.classified),_readyV=P.readyVector??Math.min(_missV,P.labeled),_vName=u.config.visionKind==="api"?"自定义 API · "+(u.config.imageModel||"未填模型"):u.config.vision?_ms?.find(M=>M.id===u.config.vision)?.name||u.config.vision:"DSH 默认 · "+(_cfg?.model?.model||"未选定"),_eName=u.config.provider==="local"?"本机 · BGE small 中文 v1.5":u.config.provider==="api"?"自定义 API · "+(u.config.model||"未填模型"):"已暂停向量功能",U=S.trim().toLowerCase(),N=w.filter(L=>(W?W.some(Z=>Z.id===L.id):(L.id+" #"+L.id+" "+L.tags+" "+L.name+" "+L.caption+" "+L.visible_text+" "+L.packs+" "+L.category).toLowerCase().includes(U))&&(!q||fishCategory(L)===q)&&(!O||L.packList.includes(O))&&{all:!0,enabled:L.enabled,pending:!L.enabled,missing:!L.labeled,vector:!L.hasVector}[F]);W?N.sort((L,Z)=>W.findIndex(M=>M.id===L.id)-W.findIndex(M=>M.id===Z.id)):N.sort((left,right)=>(oldFirst?1:-1)*(((left.changeOrder||0)-(right.changeOrder||0))||left.id-right.id));let $=18,Y=Math.max(0,Math.ceil(N.length/$)-1),B=Math.min(Y,C);return e.default.createElement(e.default.Fragment,null,e.default.createElement("div",{className:"pf-choice pf-artNav"},["表情库","语义与向量","本地 Agent","斗图习惯"].map((L,Z)=>e.default.createElement("button",{key:Z,type:"button","data-vector-hint":_missV>0&&Z===(u.config.provider==="off"?1:0)?"":undefined,"aria-pressed":I===Z,onClick:()=>g(Z)},L,Z===1&&f?" ·":""))),y.started&&(y.active||I===1||y.error)&&e.default.createElement("div",{className:"pf-result"},e.default.createElement("div",{className:"pf-between"},e.default.createElement("b",null,y.stage," · ",y.done," / ",y.total),y.active&&e.default.createElement(A,{icon:Da,onClick:()=>a(()=>X("semanticStop"))},"停止"),e.default.createElement("small",null,"写入语义 ",y.labeled,"　分类 ",y.vectors,"　跳过 ",y.skipped,"　失败 ",y.failed)),y.active&&e.default.createElement("progress",{value:y.done,max:y.total||1}),y.error&&e.default.createElement("p",null,y.error)),e.default.createElement("div",{key:I,className:"fq-stk-stage"},I===0&&e.default.createElement(e.default.Fragment,null,e.default.createElement(R,{title:"表情库",icon:me,extra:e.default.createElement(te,null,e.default.createElement(A,{icon:ta,kind:"primary",title:fishImportHint(O),disabled:t,onClick:()=>v.current.click()},"导入图片 / ZIP"),e.default.createElement(A,{icon:Le,disabled:t,onClick:()=>a(async()=>{let L=await X("favorites");l("新增 "+L.added+" 张表情")})},"读取 QQ 收藏"))},e.default.createElement("input",{hidden:!0,type:"file",ref:v,multiple:!0,accept:"image/png,image/jpeg,image/webp,image/gif,.zip,application/zip",onChange:ev=>{
 const files=[...ev.target.files];ev.target.value="";if(files.length)a(()=>fishImport(files,O,l,()=>{D();z("all");x("");H("")}))
}}),e.default.createElement("div",{className:"pf-catalogStatus"},e.default.createElement("button",{type:"button",onClick:()=>{z("all"),D(),H(""),V(""),x("")}},e.default.createElement(Yo,{value:P.total,as:"strong"}),"表情数量"),e.default.createElement("button",{type:"button","data-zero":_missL===0?"true":void 0,onClick:()=>_openAct("label")},e.default.createElement(Yo,{value:_missL,as:"strong"}),"缺语义",_missL>0&&e.default.createElement("i",{className:"pf-act-dot"})),e.default.createElement("button",{type:"button","data-vector-hint":_missV>0&&u.config.provider!=="off"?"":undefined,"data-zero":_missV===0?"true":void 0,onClick:async()=>{if(!writer.current||await writer.current())_openAct("vector")}},e.default.createElement(Yo,{value:_missV,as:"strong"}),"重建向量")),e.default.createElement("div",{className:"pf-inline"},e.default.createElement("input",{"aria-label":"搜索表情",placeholder:"按编号、名称、描述、标签或图中文字搜索，或输入想表达的语气",value:S,onChange:L=>{x(L.target.value),D()}}),!!S&&e.default.createElement(A,{kind:"clear",icon:se,title:"清空搜索",onClick:()=>{x(""),D()}}),e.default.createElement(A,{icon:ce,disabled:t||!U||!P.classified||u.config.provider==="off",onClick:()=>a(async()=>{let L=await X("semanticSearch",{q:S});Q(L),z("all"),T(0),V(""),H("")})},"语义搜索")),e.default.createElement(FishLibraryFilters,{selecting,writer,sem:u,rows:w,pack:O,category:q,run:a,busy:t,toast:l,
 choosePack:pack=>{V(pack);D();m(null);J("");x("");H("");z("all")},
 chooseCategory:val=>{H(val);T(0)},
 changed:(val,created)=>{_setRbTick(n=>n+1);if(created&&p)return;D();m(null);H(val);x("");z("all")}},
 e.default.createElement(_Sel,{"aria-label":"表情筛选",value:F,onChange:L=>{z(L.target.value),T(0)}},e.default.createElement("option",{value:"all"},"全部状态"),e.default.createElement("option",{value:"enabled"},"已启用"),e.default.createElement("option",{value:"pending"},"未启用"),e.default.createElement("option",{value:"missing"},"缺语义"),e.default.createElement("option",{value:"vector"},"待建向量"))),p&&e.default.createElement(qr,{key:p.id,draft:p,edit:m,sem:u,writer,openAction:_openAct,row:w.find(x=>x.id===p.id),refreshRows:()=>_setRbTick(x=>x+1),nav:artNavigation(artOrder.current,w,N,p.id,$,T,m,s)}),e.default.createElement(FishArtGallery,{
 rows:N,scope:JSON.stringify([O,q,F,S,!!W]),sem:u,pack:O,busy:t,run:a,toast:l,refresh:()=>_setRbTick(n=>n+1),
 configure:()=>g(1),selecting,setSelecting,writer,edit:m,current:p,order:artOrder,rebuilding:_rbItems,
 page:B,last:Y,size:$,go:T,semanticSort:!!W,oldFirst,flip:()=>{setOldFirst(!oldFirst);T(0);artOrder.current=artOrder.current.slice().reverse()}
}),!N.length&&e.default.createElement(Fe,null,w.length?"没有符合条件的表情":"先导入 PNG、JPEG、WebP 或 GIF，单张最大 12 MB"))),I===1&&e.default.createElement(vr,{sem:u,sync:c,scopeProps:n,draft:f,setDraft:k,onVecSwitch:()=>_openAct("vecChanged")}),I===2&&e.default.createElement(yr,{sem:u,scopeProps:n}),I===3&&e.default.createElement(R,{icon:me,title:"斗图习惯"},e.default.createElement(ee,{k:"stickers",title:"表情总开关"}),e.default.createElement(le,{k:"chance",title:"给模型提供表情的概率（%）",min:0,max:100}),e.default.createElement(ee,{k:"collect",title:"偷图",tip:"模型会根据会话语境，有条件的偷取她想要的图片，自动建立语义向量"}),e.default.createElement("small",null,"收藏同步取协议端最近 24 条，取决于 fetch_custom_face 支持情况。同步后直接启用，发送时使用原图。"))),_act&&e.default.createElement("div",{className:"pf-act-shade"+(_actOut?" closing":""),onClick:()=>_closeAct()},_act.labelOne?e.default.createElement(FishLabelOne,{art:_act,model:_vName,close:_closeAct,blocked:t||y.active||_actOut}):e.default.createElement("div",{role:"alertdialog","aria-modal":"true","aria-label":_act==="vecChanged"?"向量模型已切换":_act==="label"?"是否调用视觉模型添加语义":singleArt?"重建当前表情向量":"重建待更新的表情向量",className:"pf-act-dialog",onClick:ev=>ev.stopPropagation()},e.default.createElement("div",{className:"pf-act-head"},e.default.createElement("div",{className:"pf-act-icon"+(_act!=="label"?" vec":"")},e.default.createElement(_act==="label"?pe:Ve,{size:19})),e.default.createElement("div",{className:"pf-act-title"},e.default.createElement("b",null,_act==="vecChanged"?"向量模型已切换":_act==="label"?"是否调用视觉模型添加语义":singleArt?"重建当前表情向量":"重建待更新的表情向量"),e.default.createElement("small",null,_act==="vecChanged"?"新模型需要重新为表情库建立向量索引":_act==="label"?"视觉模型看图识别并直接写入语义":singleArt?"仅处理当前这 1 张表情":"为缺少向量的表情建立语义索引，用于聊天搜图")),e.default.createElement("button",{type:"button",className:"pf-act-close","aria-label":"关闭提示",onClick:()=>_closeAct()},e.default.createElement(se,{size:16}))),e.default.createElement("div",{className:"pf-act-body"},_act==="vecChanged"?e.default.createElement(e.default.Fragment,null,e.default.createElement("div",{className:"pf-act-warn"},"不同的向量模型之间向量不兼容，请前往左侧表情库页面重新补建向量。"),e.default.createElement("div",{className:"pf-act-meta"},e.default.createElement("div",{className:"pf-act-row"},e.default.createElement("span",null,"当前向量模型"),e.default.createElement("strong",{title:_eName},_eName)),e.default.createElement("div",{className:"pf-act-row"},e.default.createElement("span",null,"待补建向量"),e.default.createElement("span",{className:"pf-act-pill"+(_missV>0?" teal":"")},_missV," 张待建向量")))):_act==="label"?e.default.createElement(e.default.Fragment,null,e.default.createElement("div",{className:"pf-act-meta"},e.default.createElement("div",{className:"pf-act-row"},e.default.createElement("span",null,"待处理数量"),e.default.createElement("span",{className:"pf-act-pill"+(_missL>0?" amber":"")},_missL," 张缺语义")),e.default.createElement("div",{className:"pf-act-row"},e.default.createElement("span",null,"当前视觉模型"),e.default.createElement("strong",{title:_vName},_vName))),y.active?e.default.createElement("div",{className:"pf-act-warn"},"当前已有后台任务正在运行，请等待完成或先停止后再启动。"):_missL===0?e.default.createElement("p",{className:"pf-act-note"},"当前全部 ",P.total," 张表情均已有语义。如需按新的标注规则统一重标并刷新向量，可点击下方按钮在后台全量重建。"):e.default.createElement("p",{className:"pf-act-note"},"确认后将在后台调用视觉模型补齐缺少语义的表情（生成简短描述和 2～5 个标签），切换页面不影响处理进度。"),e.default.createElement("p",{className:"pf-act-note"},"如果您有 Codex 或 Antigravity 的订阅，建议使用 ",e.default.createElement("button",{type:"button",className:"pf-act-agent",onClick:()=>_closeAct(()=>g(2))},"本地 Agent")," 标注。")):e.default.createElement(e.default.Fragment,null,e.default.createElement("div",{className:"pf-act-meta"},e.default.createElement("div",{className:"pf-act-row"},e.default.createElement("span",null,"待处理数量"),e.default.createElement("span",{className:"pf-act-pill"+(singleArt||_missV>0?" teal":"")},singleArt?1:_missV," 张待建向量",!singleArt&&_readyV>0&&_missV>_readyV?"（可立即处理 "+_readyV+" 张）":"")),e.default.createElement("div",{className:"pf-act-row"},e.default.createElement("span",null,"当前向量模型"),e.default.createElement("strong",{title:_eName},_eName)),e.default.createElement("div",{className:"pf-act-row"},e.default.createElement("span",null,singleArt?"当前表情":"单批次数量"),e.default.createElement("span",{className:"pf-act-pill",style:singleArt?{maxWidth:"72%",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}:undefined},singleArt?"#"+singleArt.id+" · "+singleArt.name:"固定 5 张 / 批"))),u.config.provider==="off"?e.default.createElement("div",{className:"pf-act-warn"},"当前已暂停向量功能，请先前往「语义与向量」启用本机 BGE 或配置向量 API。"):y.active?e.default.createElement("div",{className:"pf-act-warn"},"当前已有后台任务正在运行，请等待完成或先停止后再启动。"):singleArt?e.default.createElement("p",{className:"pf-act-note"},"使用刚同步的名称、描述、标签、图中文字和手动分类重建向量。保留人工标注，不重新识图。"):_missV===0?e.default.createElement("p",{className:"pf-act-note"},"当前所有表情均已建立向量，无需补充。"):_readyV===0?e.default.createElement("div",{className:"pf-act-warn"},"这 ",_missV," 张表情还没有语义说明，请先调用视觉模型添加语义后再生成向量。"):e.default.createElement("p",{className:"pf-act-note"},"只更新向量，不改名称、标签和描述。旧版向量仍可检索，重建后会包含名称和手动分类。每批处理 5 张。"))),e.default.createElement("div",{className:"pf-act-foot"},!singleArt&&_act!=="vecChanged"&&(_act==="label"?_missL>0:_missV>0)&&e.default.createElement("button",{type:"button",className:"pf-act-link",onClick:()=>_closeAct(()=>{z(_act==="label"?"missing":"vector"),D(),H(""),V(""),setSection(""),x("")})},"仅筛选查看"),e.default.createElement("div",{className:"pf-act-actions"},e.default.createElement(A,{onClick:()=>_closeAct()},_act==="vecChanged"?"稍后再说":"取消"),_act==="vecChanged"?e.default.createElement(A,{kind:"primary",icon:me,onClick:()=>_closeAct(()=>g(0))},"前往表情库"):_act==="label"?e.default.createElement(e.default.Fragment,null,P.total>0&&e.default.createElement(A,{icon:pe,kind:_missL===0?"primary":void 0,disabled:t||y.active,onClick:()=>{_closeAct(),a(async()=>{await X("semanticStart",{mode:u.config.provider!=="off"?"both":"label",scope:"all",pack:"",force:!0}),l("已开始按极简规范全量重标表情语义")})}},_missL===0?"全部按精简规范重标":"全部重标"),_missL>0&&e.default.createElement(A,{kind:"primary",icon:pe,disabled:t||y.active,onClick:()=>{_closeAct(),a(async()=>{await X("semanticStart",{mode:"label",scope:"missing",pack:""}),l("已开始调用视觉模型添加语义")})}},"补齐缺语义")):u.config.provider==="off"?e.default.createElement(A,{kind:"primary",onClick:()=>_closeAct(()=>g(1))},"前往配置"):!singleArt&&_missV>0&&_readyV===0?e.default.createElement(A,{kind:"primary",icon:pe,onClick:()=>_openAct("label")},"先去添加语义"):(singleArt||_readyV>0)&&e.default.createElement(A,{kind:"primary",icon:Ve,disabled:t||y.active,onClick:()=>{_closeAct(),a(async()=>{if(writer.current&&!await writer.current())return;
if(singleArt){
 const result=await X("vectorOne",{id:singleArt.id,revision:singleArt.revision})
 l(result.vectorized?"表情 #"+singleArt.id+" 向量已重建":"向量未更新，请检查表情或向量配置")
 return
}
await X("semanticStart",{mode:"vector",scope:"missing",pack:""}),l("已开始重建向量（每批固定 5 张）")})}},"确认重建向量"))))))}function _st({close:a,roomTools,initialTab:_it}){let _origin=FishPaint.useToolOrigin("stickers"),{s:t,c:draft,baseline,busy:l,save:u,retBack:_rbk}=ue(),r=["stickers","chance","collect"].some(k=>!_sameSetting(k,draft[k],baseline[k])),c=t?.stats?.art??0;return e.default.createElement("div",{ref:_origin,role:"dialog","aria-label":"表情包",className:"fq-popup fq-stickers",onClick:w=>w.stopPropagation()},e.default.createElement("div",{className:"fq-stk-head"},e.default.createElement("div",{className:"fq-stk-deco","aria-hidden":!0},e.default.createElement("span",null),e.default.createElement("span",null),e.default.createElement("span",null),e.default.createElement("span",null),e.default.createElement("span",null),e.default.createElement("span",null)),e.default.createElement("div",{className:"fq-stk-id"},e.default.createElement("div",{className:"fq-stk-emblem"},e.default.createElement(me,{size:20})),e.default.createElement("div",{className:"fq-stk-titles"},e.default.createElement("div",null,e.default.createElement("b",null,"表情包"),e.default.createElement("i",{className:"fq-stk-pill"},e.default.createElement("i",null),c," 张可用")),e.default.createElement("span",null,"表情库管理 · 语义向量 · 本地 Agent · 斗图习惯"))),e.default.createElement("div",{className:"fq-stk-tools"},roomTools&&e.default.createElement(FishPaint.StickerSwitch,{info:roomTools,globalOff:t.config.stickers===false}),_rbk&&e.default.createElement("button",{type:"button",className:"fq-stk-back",onClick:()=>_rbk.go()},e.default.createElement(ie,{size:15}),_rbk.label),e.default.createElement("button",{type:"button",className:"fq-stk-close","aria-label":"关闭表情包",onClick:a},e.default.createElement(se,{size:17})))),e.default.createElement("div",{className:"fq-stk-body"},e.default.createElement(Pr,{initialTab:_it})),r&&e.default.createElement("footer",{className:"fq-stk-foot"},e.default.createElement("div",{className:"fq-stk-foot-note"},e.default.createElement("i",null),"斗图习惯有未保存的设置"),e.default.createElement("button",{type:"button",className:"pf-btn primary",disabled:l,onClick:()=>u()},l?e.default.createElement(xe,{size:16,className:"pf-spin"}):e.default.createElement(Me,{size:16}),"保存设置")))}function FishKitIcon({size=18,kind="kit"}){const paths={kit:"M14 6a5 5 0 0 0-6 6l-5.3 5.3a2.8 2.8 0 0 0 4 4L12 16a5 5 0 0 0 6-6l-3 3-3-3 3-3z",download:"M12 3v12m-5-5 5 5 5-5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4",remove:"M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7",ffmpeg:"M4 3h16q1 0 1 2v14q0 2-2 2H5q-2 0-2-2V5q0-2 1-2zM3 8h18M3 16h18M8 3v5m8-5v5M8 16v5m8-5v5",whisper:"M3 10v4m4-8v12m5-15v18m5-14v10m4-7v4",model:"M12 3 2 8l10 5 10-5-10-5ZM2 12l10 5 10-5M2 16l10 5 10-5",disk:"M3 12l2-8h14l2 8m-18 0h18v7H3zM7 15.5h1m4 0h5",ok:"m5 12 4 4L19 6"};return e.default.createElement("svg",{width:size,height:size,viewBox:"0 0 24 24",fill:"none",stroke:"currentColor",strokeWidth:"1.85",strokeLinecap:"round",strokeLinejoin:"round","aria-hidden":"true"},e.default.createElement("path",{d:paths[kind]}))}
function useRoamVideoTools(panelOpen) {
  const [state, setState] = e.useState(null)
  const [err, setError] = e.useState('')
  const [busy, setBusy] = e.useState(false)
  const revision = e.useRef(0)
  async function request(action = 'status', row) {
    const id = ++revision.current
    const changing = action !== 'status'
    if (changing) setBusy(true)
    try {
      const result = await X('videoTools', { action, id: row?.id, plan: row?.plan })
      if (id !== revision.current) return
      setState(result)
      setError('')
      return changing
    } catch (error) {
      if (id === revision.current) setError(error.message)
    } finally {
      if (changing) setBusy(false)
    }
  }
  e.useEffect(() => {
    request()
    return () => { revision.current++ }
  }, [])
  e.useEffect(() => {
    if (busy || (!panelOpen && !state?.task) || (!state && !err)) return
    const timer = setTimeout(() => request(), state?.task && !err ? 400 : 3500)
    return () => clearTimeout(timer)
  }, [panelOpen, state, busy, err])
  const missing = state?.rows.some(row =>
    (row.id === 'ffmpeg' || row.id === 'whisper') && !row.installed
  )
  return {state, err, busy, request, missing}
}
function VideoKitPanel({state, err, busy, request}) {const names={ffmpeg:"FFmpeg + FFprobe",whisper:"Whisper.cpp",tiny:"Tiny",base:"Base",small:"Small"};const notes={ffmpeg:"提取关键帧、字幕和音轨",whisper:"在本机把视频人声转成文字",tiny:"轻量省空间，适合清晰短句",base:"兼顾速度和准确度，适合日常对白",small:"更适合复杂对白，对电脑要求较高"};const mb=n=>(n/1e6).toFixed(1)+" MB";
  const [confirm,ask] = e.useState(null)
  const panel = e.useRef(null)
  async function call(action, row) {
    if (await request(action, row)) ask(null)
  }
  const task=state?.task;e.useEffect(()=>{const el=panel.current?.querySelector(confirm?".vk-confirm":".vk-working");if(el)el.scrollIntoView({block:"nearest",behavior:window.matchMedia("(prefers-reduced-motion: reduce)").matches?"instant":"smooth"})},[confirm,task?.id]);if(!state)return e.default.createElement("div",{className:"vk-warning"},err||"正在检查本机组件…",err&&e.default.createElement("button",{className:"fq-link",onClick:()=>call()},"重试"));const{rows,available,failure,using}=state;const entry=id=>rows.find(r=>r.id===id);const sum=ids=>ids.reduce((n,i)=>n+entry(i).bytes,0);const disk=rows.reduce((n,r)=>n+r.disk,0);const active=rows.find(r=>r.active);const video=entry("ffmpeg").installed;const voice=video&&entry("whisper").installed&&active;const disabled=busy||!!task;function item(row){const{id,disk:disk2,bytes,owned,installed,external,plan}=row;const isModel=!["ffmpeg","whisper"].includes(id);const doing=task?.id===id,queued=task?.plan.includes(id)&&!doing&&!installed;const progress=doing?Math.min(100,Math.floor(task.loaded/bytes*100)):0;const phase=doing&&{probe:"正在测试下载源",download:(task.attempt>1?"已换源 · ":"")+task.source+(task.latency?" · "+task.latency+" ms":""),check:"正在校验完整性",install:"正在安装"}[task.phase];const badge=external?"复用本机":!installed&&owned?"需清理":row.active?voice?"使用中":"已选用":installed?"已安装":queued?"等待下载":"";const buttonName=failure?.target===id?"重试":"下载";const action=confirm?.id===id?confirm.action:null;return e.default.createElement("div",{key:id,className:"vk-line vk-"+id+(doing?" vk-working":"")},e.default.createElement("div",{className:"vk-main"},e.default.createElement("span",{className:"vk-tile"},e.default.createElement(FishKitIcon,{kind:isModel?"model":id,size:20})),e.default.createElement("div",{className:"vk-copy"},e.default.createElement("div",null,e.default.createElement("b",null,names[id]),badge&&e.default.createElement("span",{className:"vk-badge"+(installed?"":" vk-pale")},badge)),e.default.createElement("small",null,notes[id])),e.default.createElement("div",{className:"vk-actions"},e.default.createElement("span",null,external?"":mb(owned?disk2:bytes)),doing?e.default.createElement("button",{type:"button",disabled:busy||task.phase==="install",className:"vk-act",onClick:()=>call("cancel",{id:task.target})},"取消"):!owned&&!external?e.default.createElement("button",{type:"button",className:"vk-act","aria-label":buttonName+names[id],disabled:!available||disabled,onClick:()=>ask({action:"install",id})},e.default.createElement(FishKitIcon,{kind:"download",size:14}),buttonName):external?e.default.createElement("span",{className:"vk-system"},e.default.createElement(FishKitIcon,{kind:"ok",size:16}),"已就绪"):e.default.createElement(e.default.Fragment,null,isModel&&installed&&!row.active&&e.default.createElement("button",{type:"button",className:"vk-act",disabled,onClick:()=>call("use",row)},"选用"),e.default.createElement("button",{type:"button","aria-label":"清理"+names[id],title:using?"视频分析中，稍后可清理":"清理此组件",disabled:disabled||using,className:"vk-delete",onClick:()=>ask({action:"remove",id})},e.default.createElement(FishKitIcon,{kind:"remove",size:16}))))),doing&&e.default.createElement("div",{className:"vk-meter"},e.default.createElement("div",null,e.default.createElement("span",null,phase),e.default.createElement("span",null,task.phase==="probe"?mb(bytes):mb(task.loaded)+" / "+mb(bytes)+" · "+progress+"%")),e.default.createElement("div",{role:"progressbar","aria-label":names[id],"aria-valuenow":progress,"aria-valuemin":0,"aria-valuemax":100},e.default.createElement("i",{className:task.phase==="probe"?"vk-pulse":"",style:{width:(task.phase==="probe"?24:progress)+"%"}}))),action&&!task&&e.default.createElement("div",{className:"vk-confirm"},e.default.createElement("div",null,action==="install"?e.default.createElement(e.default.Fragment,null,e.default.createElement("b",null,"本次下载约 ",mb(sum(plan))),e.default.createElement("small",null,plan.map(i=>names[i]).join(" + ")," · 安装后自动生效")):e.default.createElement(e.default.Fragment,null,e.default.createElement("b",null,"清理 ",names[id],"，释放 ",mb(disk2),"？"),e.default.createElement("small",null,row.active?"有其他已安装模型时会自动切换。":isModel?"仅移除这个模型。":"依赖此组件的功能可能暂停。","保留观看记录。"))),e.default.createElement("button",{type:"button",className:"fq-link",disabled:busy,onClick:()=>ask(null)},"取消"),e.default.createElement("button",{type:"button",className:"vk-act vk-confirm-btn"+(action==="remove"?" vk-red":""),disabled,onClick:()=>call(action,row)},action==="install"?"确认下载":"确认清理")),failure?.id===id&&!task&&e.default.createElement("div",{className:"vk-warning",role:"alert"},failure.message))}return e.default.createElement("section",{className:"vk-panel",ref:panel,"aria-label":"视频工具管理"},e.default.createElement("div",{className:"vk-banner"},e.default.createElement("div",{className:"vk-summary"},e.default.createElement("b",null,"本地视频分析"),e.default.createElement("span",{className:video?"vk-ready":""},"画面",video?"就绪":"未就绪"),e.default.createElement("span",{className:voice?"vk-ready":""},voice?"转写 · "+names[active.id]:"转写未就绪")),e.default.createElement("div",{className:"vk-disk"},e.default.createElement(FishKitIcon,{kind:"disk",size:17}),"组件占用 ",e.default.createElement("b",null,mb(disk)))),err&&e.default.createElement("div",{className:"vk-warning",role:"alert"},err),!available&&e.default.createElement("div",{className:"vk-warning"},"自动安装需要 Windows x64 和系统自带的 curl、tar。"),e.default.createElement("div",{className:"vk-box"},e.default.createElement("div",{className:"vk-title"},e.default.createElement("strong",null,"基础工具"),e.default.createElement("span",null,"优先复用本机工具")),rows.slice(0,2).map(item)),e.default.createElement("div",{className:"vk-box"},e.default.createElement("div",{className:"vk-title"},e.default.createElement("strong",null,"语音模型"),e.default.createElement("span",null,"多语言 · Q5 量化 · 任选一个即可")),rows.slice(2).map(item)),e.default.createElement("div",{className:"vk-help"},task?"下载中可关闭面板，任务会在后台继续。":"仅清理肥鱼安装的组件。下载包和临时文件会自动清理。"))}
function FishCommentGlyph({kind="chat",size=16}){const paths={chat:"M6 4h12a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3H9l-5.5 3v-4.2A3.5 3.5 0 0 1 3 15V7a3 3 0 0 1 3-3Z M7.5 9h9M7.5 13h5.8",refresh:"M20 10a8 8 0 1 0-.9 6M20 4v6h-6",search:"M16 16l5 5M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0",video:"M6 5h12a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V8a3 3 0 0 1 3-3ZM10 9l5 3-5 3z",spark:"M12 3c.5 6.5 2.5 8.5 9 9-6.5.5-8.5 2.5-9 9-.5-6.5-2.5-8.5-9-9 6.5-.5 8.5-2.5 9-9Z",link:"M6 18 18 6M6.5 6H18v11.5",copy:"M9 9h11v11H9zM15 5V4H4v11h1M7 15h1M15 7v1",back:"M10 6 4 12l6 6M4 12h9c5 0 7 2 7 7",clear:"M6 6l12 12M18 6 6 18"};return e.default.createElement("svg",{"aria-hidden":"true",width:size,height:size,viewBox:"0 0 24 24",stroke:"currentColor",strokeWidth:"1.8",fill:"none",strokeLinecap:"round",strokeLinejoin:"round"},e.default.createElement("path",{d:paths[kind]}))}function FishCommentRow({row}){const[open,toggle]=e.useState(false);const[manual,showLink]=e.useState(false);const{toast}=ue();async function locate(event){
  if(!row.precise||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return
  event.preventDefault()
  try{
    const result=await X("openBiliReply",{id:row.id})
    if(!result.found)toast(result.message)
  }catch(err){toast(err.message)}
}async function copy(){try{await navigator.clipboard.writeText(row.url);showLink(false);toast(row.precise?"已复制评论链接":"已复制视频链接")}catch{showLink(true)}}const count=row.classroomReturns.length;const stamp=new Date(row.ts);const time=stamp.toLocaleString("zh-CN",{year:stamp.getFullYear()===new Date().getFullYear()?void 0:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hour12:false});const status={sending:"发送中",failed:"发布失败",blocked:"已拦截",unknown:"待核对"}[row.state];return e.default.createElement("article",{className:"bc-row"},e.default.createElement("div",{className:"bc-meta"},e.default.createElement("span",{className:row.level>1?"bc-kind bc-reply":"bc-kind"},e.default.createElement(FishCommentGlyph,{kind:row.level>1?"back":"chat",size:13}),row.level>1?"楼中楼":"一级评论"),status&&e.default.createElement("span",{className:"bc-status"},status),e.default.createElement("time",{dateTime:stamp.toISOString()},time)),e.default.createElement("div",{className:"bc-video"},e.default.createElement("a",{href:row.url,onClick:locate,target:"_blank",rel:"noopener noreferrer",title:row.title},e.default.createElement(FishCommentGlyph,{kind:"video"}),e.default.createElement("span",null,row.title)),row.up&&e.default.createElement("small",{title:row.up},row.site==="douyin"?"作者 · ":"UP · ",row.up)),row.original&&e.default.createElement("div",{className:"bc-quote"},e.default.createElement("b",null,row.name),e.default.createElement("span",null,row.original)),e.default.createElement("div",{className:"bc-body"},row.body),row.note&&e.default.createElement("div",{className:"bc-note"},row.note),row.blockedHit?.map(hit=>e.default.createElement("div",{key:hit.id,className:"bc-note"},"最终稿命中说话卡 #",hit.id,"「",hit.bad,"」",hit.principle?" · "+hit.principle:"")),e.default.createElement("div",{className:"bc-actions"},count>0&&e.default.createElement("button",{type:"button",className:"bc-returns","aria-expanded":open,"aria-controls":"bili-return-"+row.id,onClick:()=>toggle(v=>!v),title:"查看原评论和打回理由"},e.default.createElement(FishCommentGlyph,{kind:"back",size:14}),"课堂打回 ",e.default.createElement("b",null,count)),row.state!=="sending"&&e.default.createElement(FishAddLesson,{bot:row.mid,target:row.site==="douyin"?"douyin:comment":"bili:comment",item:row}),e.default.createElement("div",{className:"bc-links"},e.default.createElement("button",{type:"button",className:"bc-copy",title:row.precise?"复制评论链接":"复制视频链接","aria-label":row.precise?"复制评论链接":"复制视频链接",onClick:copy},e.default.createElement(FishCommentGlyph,{size:15,kind:"copy"})),e.default.createElement("a",{className:"bc-open",href:row.url,onClick:locate,target:"_blank",rel:"noopener noreferrer"},row.precise?"定位评论":"查看视频",e.default.createElement(FishCommentGlyph,{size:14,kind:"link"})))),manual&&e.default.createElement("input",{readOnly:true,"aria-label":"手动复制链接",value:row.url,autoFocus:true,onFocus:ev=>ev.target.select(),onClick:ev=>ev.target.select()}),open&&e.default.createElement("div",{id:"bili-return-"+row.id,className:"bc-trace"},e.default.createElement(FishClassTrace,{detail:row})))}
function DouyinCommentSettings({data,refresh}) {
  const {c,s,toast}=ue(), h=e.default.createElement
  const [pending,setPending]=e.useState(false)
  const stats=data?.stats, limit=c.douyinCommentLimit
  async function resume(){
    if(!window.confirm("请先在抖音核对上次发布结果并完成登录或验证。解除后只会评论新视频，待核对记录仍会保留。"))return
    setPending(true)
    try {await X("clearDouyinCommentPause");refresh(v=>v+1);toast("已解除抖音评论熔断")}
    catch(err){toast(err.message)}finally{setPending(false)}
  }
  return h(e.default.Fragment,null,
    h(oe,null,h(ee,{k:"douyinComment",title:"抖音智能评论",tip:"自动浏览和「刷一条」时可公开评论或回复。链接、搜索和看当前页只观看。"+(!s.config.reply?"开启插件总开关后生效。":"")}),
      h(le,{k:"douyinCommentLimit",title:"每日评论上限",min:1,max:30})),
    h("div",{className:"bc-limit"},h("span",null,"今日已发 ",h("b",null,stats?.today??"–")," / ",limit),
      h("div",{className:"bc-meter","aria-hidden":"true"},h("i",{style:{width:Math.min(100,100*(stats?.today||0)/limit)+"%"}})),
      h("small",null,"含楼中楼，独立计数",stats?.reserved?" · 预留 "+stats.reserved+" 条":"")),
    data?.pausedReason&&h("div",{className:"bc-last",role:"alert"},h("span",null,"已熔断 · ",data.pausedReason),
      h(A,{kind:"link",disabled:pending||s.roam.busy==="douyin",onClick:resume},"解除熔断")))
}
function RoamKeywordChips({field="keywords"}){
  const React=e.default,h=React.createElement,{c,change,toast}=ue()
  const split=text=>[...new Set(text.split(/[,，、;；\s。/]+/).filter(Boolean))]
  const words=split(c[field]||"")
  const [editing,edit]=React.useState(""),[text,setText]=React.useState("")
  const input=React.useRef(null)
  function focus(word=""){
    edit(word)
    setText(word)
    input.current?.focus()
    if(word) requestAnimationFrame(()=>input.current?.select())
  }
  function commit(value=text,remove=""){
    const parts=split(value)
    const list=words.slice()
    const index=list.indexOf(editing)
    if(index<0)list.push(...parts)
    else list.splice(index,1,...parts)
    const next=[...new Set(list.filter(w=>w!==remove))]
    if(next.length>500||parts.some(w=>w.length>60)){
      toast("最多 500 个关键词，每个不超过 60 字")
      return false
    }
    change({[field]:next.join("，")})
    setText("")
    edit("")
    return true
  }
  function keydown(ev){
    if(ev.nativeEvent.isComposing||ev.keyCode===229){ev.stopPropagation();return}
    if(ev.key==="Enter"){
      ev.preventDefault();ev.stopPropagation();commit()
    }else if(ev.key==="Escape"&&(editing||text)){
      ev.preventDefault();ev.stopPropagation();focus()
    }else if(ev.key==="Backspace"&&!text&&!editing&&words.length){
      ev.preventDefault();focus(words.at(-1))
    }
  }
  return h("div",{className:"pf-field span fish-listen fr-keywords"},
    h("span",null,"兴趣关键词"),
    h("div",{className:"fl-chips",onClick:ev=>{if(ev.target===ev.currentTarget)input.current?.focus()}},
      words.filter(w=>w!==editing).map(w=>h("span",{key:w,className:"bad-chip",onMouseDown:ev=>ev.preventDefault()},
        h("button",{type:"button",className:"bad-name",title:"点击修改关键词","aria-label":"修改关键词 "+w,onClick:()=>{if(commit())focus(w)}},w),
        h("button",{type:"button",className:"bad-remove","aria-label":"删除关键词 "+w,onClick:()=>{if(commit(text,w))focus()}},"×"))),
      h("input",{ref:input,value:text,"data-editing":!!(text||editing),"aria-label":editing?"修改兴趣关键词":"添加兴趣关键词",
        placeholder:editing?"回车确认，Esc 取消":words.length?"继续添加关键词":"输入关键词，回车添加或批量粘贴",
        onKeyDown:keydown,onChange:ev=>setText(ev.target.value),
        onBlur:()=>{if(text||editing)commit()},
        onPaste:ev=>{
          const value=ev.clipboardData.getData("text/plain")
          if(value&&!editing&&!text){ev.preventDefault();commit(value)}
        }})),
    h("small",null,"每次随机抽一个词搜索，留空看推荐流。可用顿号、逗号或空格分隔，点击气泡修改。"))
}

function RoamPlatformTabs({site,choose,label}){
  const h=e.default.createElement
  return h("div",{className:"bc-platform",role:"group","aria-label":label},
      h("strong",null,label),
      ["bili","douyin"].map(k=>h("button",{key:k,type:"button","data-site":k,"aria-pressed":site===k,onClick:()=>choose(k)},
        h("svg",{width:17,height:17,viewBox:"0 0 24 24",fill:"none",stroke:"currentColor",strokeWidth:2,strokeLinecap:"round",strokeLinejoin:"round","aria-hidden":true},
          k==="bili"?h("path",{d:"M7 3l3 4m7-4-3 4M6 7h12q4 0 4 4v6q0 4-4 4H6q-4 0-4-4v-6q0-4 4-4ZM8 12v3m8-3v3"}):
          h("path",{d:"M14 3v13a4.5 4.5 0 1 1-4.5-4.5M14 3q1 6 7 6",strokeWidth:3})),Va[k])))
}
function AutoBrowsePanel({targets}){
  const h=e.default.createElement,{s,c,roamSite:site,chooseRoamSite:choose}=ue()
  const dy=site==="douyin",name=dy?"抖音":"B 站"
  const key=k=>dy?"dy"+k[0].toUpperCase()+k.slice(1):k
  const today=s.roam.watchedToday||{},count=today[site]||0,total=(today.bili||0)+(today.douyin||0)
  const limit=c[key("budget")],share=c[key("share")]
  return h("div",{className:"bc-panel"},
    h(RoamPlatformTabs,{label:"浏览平台",site,choose}),
    h("section",{className:"bc-top",key:"top-"+site},
      h(ee,{k:dy?"roamD":"roamB",title:name+"自动浏览",tip:"按本站关键词和时段找视频。公开评论由「评论」页的本站开关控制。"}),
      h("div",{className:"bc-limit"},
        h("span",null,"今日已看 ",h("b",null,count)," / ",limit),
        h("div",{className:"bc-meter","aria-hidden":"true"},h("i",{style:{width:Math.min(100,100*count/Math.max(1,limit))+"%"}})),
        h("small",null,"两站合计 "+total+(Number(c.roamTotal)>0?" / "+c.roamTotal:"")+" 条"))),
    h(R,{key:site},
      h(RoamKeywordChips,{field:key("keywords")}),
      h(ae,{k:key("avoid"),title:"不感兴趣",placeholder:"用逗号分隔"}),
      h(oe,null,
        h(le,{k:key("start"),title:"开始（时）",min:0,max:23}),
        h(le,{k:key("end"),title:"结束（时）",min:0,max:23}),
        h(le,{k:key("period"),title:"间隔（分钟）",min:5,max:1440}),
        h(le,{k:key("budget"),title:name+"每日浏览上限",min:1,max:50})),
      h(ee,{k:key("videoMemory"),title:"把本站见闻带到主人私聊",tip:"从已开启的平台中取最近两条自动浏览见闻。"}),
      h(ae,{k:key("share"),title:"自动把本站见闻发到 QQ",options:[["","不发送"],["auto","肥鱼自己挑人"],...targets.map(t=>[t,s.rooms.find(r=>r.room.endsWith(":"+t))?.name||Zo(t)])],
        tip:share==="auto"?"根据兴趣找白名单里的熟人，合适才分享。占用主动机会，遵守静默时段。":"仅分享自动浏览的公开链接和感想，遵守安静时段。"}),
      share&&h(le,{k:key("shareLimit"),title:name+"每日分享上限",min:1,max:8})),
    h(R,{title:"两站共用上限"},
      h(oe,null,
        h(le,{k:"roamTotal",title:"每日浏览合计",min:0,max:100}),
        h(le,{k:"shareTotal",title:"每日分享合计",min:0,max:16})),
      h("small",null,"达到合计上限后，两站当天都停止对应操作。填 0 仅使用各站上限。")))
}
function BiliCommentsPanel(){
  const {roamSite:site,chooseRoamSite:choose}=ue(),h=e.default.createElement
  return h("div",{className:"bc-panel"},
    h(RoamPlatformTabs,{label:"评论平台",site,choose}),
    h(VideoCommentHistory,{site,key:site}))
}
function VideoCommentHistory({site}){const Toggle=ee,Card=R;const{c,s}=ue();const[filter,setFilter]=e.useState("all"),[q,search]=e.useState(""),[page,go]=e.useState(1);const[data,setData]=e.useState(null),[busy,load]=e.useState(true),[rev,refresh]=e.useState(0),[err,error]=e.useState("");const panel=e.useRef(null);e.useEffect(()=>{let active=true;const t=setTimeout(async()=>{load(true);try{const response=await X("biliComments",{site,q,filter,page});if(active){setData(response);error("")}}catch(x){if(active)error(x.message)}finally{if(active)load(false)}},q?180:0);return()=>{active=false;clearTimeout(t)}},[site,q,filter,page,rev,s.roam.busy]);const stats=data?.stats||{},today=stats.today||0,limit=Number(c.budget)||data?.limit||0;const opts=[["all","已发表",stats.total],["root","一级评论",stats.root],["reply","楼中楼",stats.reply]];if(stats.other||filter==="other")opts.push(["other","未完成",stats.other]);const state=data?.last;const empty=!data?.count;const turn=n=>{go(n);const body=panel.current?.closest(".fq-stk-body");if(body)body.scrollTop=0};return e.default.createElement(Card,{cls:"bc-panel"},e.default.createElement("section",{className:"bc-top",ref:panel},site==="douyin"?e.default.createElement(DouyinCommentSettings,{data,refresh}):e.default.createElement(e.default.Fragment,null,e.default.createElement(Toggle,{k:"biliComment",title:"B 站智能评论",tip:"自动浏览和「刷一条」时，肥鱼自己决定是否用已登录的 B 站账号公开评论。"+(c.biliComment&&!s.config.reply?"开启插件总开关后生效。":"")}),e.default.createElement("div",{className:"bc-limit"},e.default.createElement("span",null,"今日已发 ",e.default.createElement("b",null,today)," / ",limit),e.default.createElement("div",{className:"bc-meter","aria-hidden":"true"},e.default.createElement("i",{style:{width:Math.min(100,today*100/Math.max(1,limit))+"%"}})),e.default.createElement("small",null,"含楼中楼，跟随每日视频上限",stats.reserved>0?" · 预留 "+stats.reserved+" 条":"")))),!data?.pausedReason&&state&&state.status!=="sent"&&e.default.createElement("div",{className:"bc-last",title:state.title},e.default.createElement(FishCommentGlyph,{kind:"spark",size:14}),"上次浏览 · ",state.note),e.default.createElement("div",{className:"bc-tools"},e.default.createElement("div",{className:"pf-choice bc-filters",role:"group","aria-label":"评论类型"},opts.map(([id,name,n])=>e.default.createElement("button",{key:id,type:"button","aria-pressed":filter===id,onClick:()=>{setFilter(id);go(1)}},name,e.default.createElement("small",null,n??"–")))),e.default.createElement("div",{className:"bc-search"},e.default.createElement(FishCommentGlyph,{kind:"search"}),e.default.createElement("input",{"aria-label":"搜索评论",placeholder:"搜标题、作者、原评或正文",value:q,maxLength:120,onChange:ev=>{search(ev.target.value);go(1)}}),!!q&&e.default.createElement("button",{"aria-label":"清空搜索",type:"button",onClick:()=>{search("");go(1)}},e.default.createElement(FishCommentGlyph,{kind:"clear",size:14}))),e.default.createElement("button",{type:"button","aria-label":"刷新评论",title:"刷新评论",className:"bc-refresh",disabled:busy,onClick:()=>refresh(x=>x+1)},e.default.createElement(FishCommentGlyph,{kind:"refresh",size:17}))),(filter!=="all"||q)&&e.default.createElement("div",{className:"bc-reset"},e.default.createElement("span",{role:"status"},busy?"筛选中…":"找到 "+(data?.count||0)+" 条"),e.default.createElement("button",{type:"button",onClick:()=>{setFilter("all");search("");go(1)}},"重置筛选")),err&&e.default.createElement("p",{className:"bc-note",role:"alert"},err),e.default.createElement("section",{"aria-label":"评论列表","aria-busy":busy,className:"bc-rows"},data?.items.map(row=>e.default.createElement(FishCommentRow,{key:row.id,row})),empty&&!err&&e.default.createElement("div",{className:"bc-empty",role:"status"},e.default.createElement("div",null,e.default.createElement(FishCommentGlyph,{size:30}),e.default.createElement(FishCommentGlyph,{kind:"spark",size:14})),e.default.createElement("b",null,busy?"正在读取评论…":q?"没有找到相关评论":filter==="all"?"还没有发表过评论":"这里还没有记录"),!busy&&e.default.createElement("small",null,q?"试试视频标题、作者或对方的原评论。":filter==="all"?"肥鱼遇到想接的话，发出的评论就会出现在这里。":"换个分类看看吧。"))),data?.pages>1&&e.default.createElement("div",{className:"bc-pages"},e.default.createElement("button",{type:"button",disabled:busy||data.page<=1,onClick:()=>turn(data.page-1)},"上一页"),e.default.createElement("small",null,data.page," / ",data.pages," · ",data.count," 条"),e.default.createElement("button",{type:"button",disabled:busy||data.page>=data.pages,onClick:()=>turn(data.page+1)},"下一页")))}
function RoamDrawer({close,guard}){const ctx=ue(),CloseIcon=se;const [roamSite,chooseRoamSite]=e.useState("bili");const{s,toast}=ctx;const[login,setLogin]=e.useState("");const[signed,setSigned]=e.useState(()=>({bili:!!s.roam?.biliSigned,douyin:!!s.roam?.douyinSigned}));e.useEffect(()=>{setSigned({bili:!!s.roam?.biliSigned,douyin:!!s.roam?.douyinSigned})},[s.roam?.biliSigned,s.roam?.douyinSigned]);const[tab,setTab]=e.useState(0);const[patch,setPatch]=e.useState({});const[saving,setSaving]=e.useState(false);const baseline=Wa(s.config);const dirty=Object.keys(patch).length>0;const current={...ctx.c,...patch};const change=changes=>setPatch(old=>{const next={...old};for(const[key,value]of Object.entries(changes)){if(_sameSetting(key,value,baseline[key]))delete next[key];else next[key]=value}return next});async function save(){if(saving||ctx.busy)return false;setSaving(true);try{const saved=await X("save",{config:patch});ctx.onScope(saved,Object.keys(patch));setPatch({});toast("漫游设置已保存");return true}catch(err){toast(err.message);return false}finally{setSaving(false)}}Za(guard,"漫游",dirty,saving,save);const body=e.useRef(null);
  const kit = useRoamVideoTools(tab === 4)
  const status = kit.missing ? '缺少基础视频组件' : s.roam.busy?Va[s.roam.busy]+" 观看中":s.roam.available?"浏览器就绪":"需要 Chrome 或 Edge";return e.default.createElement("div",{className:"fq-popup fq-stickers fr-trip",role:"dialog","aria-label":"漫游",onClick:ev=>ev.stopPropagation()},e.default.createElement("div",{className:"fq-stk-head"},e.default.createElement("div",{className:"fq-stk-deco","aria-hidden":"true"},[0,1,2,3,4,5].map(k=>e.default.createElement("span",{key:k}))),e.default.createElement("div",{className:"fq-stk-id"},e.default.createElement("div",{className:"fq-stk-emblem"},e.default.createElement(Ue,{size:23})),e.default.createElement("div",{className:"fq-stk-titles"},e.default.createElement("div",null,e.default.createElement("b",null,"漫游"),e.default.createElement("i",{role:"status",className:"fq-stk-pill"+(kit.missing?" fr-missing":s.roam.available?"":" fr-off")},e.default.createElement("i",null),status)),e.default.createElement("span",null,"逛逛哔哩哔哩和抖音，把新见闻带回鱼塘。"))),e.default.createElement("button",{type:"button",className:"fq-stk-close","aria-label":"关闭漫游",onClick:close},e.default.createElement(CloseIcon,{size:17}))),e.default.createElement("div",{className:"pf-choice fr-nav",role:"group","aria-label":"漫游页面"},["看视频","自动浏览","观看记录","评论","视频工具"].map((text,i)=>{const Icon=[Ee,Ze,ve,FishCommentGlyph,FishKitIcon][i];return e.default.createElement("button",{key:text,type:"button","aria-pressed":i===tab,onClick:()=>{if(tab!==i){setTab(i);body.current.scrollTop=0}}},e.default.createElement(Icon,{size:15}),text,Icon===FishKitIcon&&kit.missing&&fishStatusDot(true))})),e.default.createElement("div",{className:"fq-stk-body",ref:body},e.default.createElement(jo.Provider,{value:{...ctx,c:current,change,roamSite,chooseRoamSite,busy:saving||ctx.busy}},e.default.createElement("fieldset",{disabled:saving,className:"fr-fields"},tab===3?e.default.createElement(BiliCommentsPanel,null):tab===4?e.default.createElement(VideoKitPanel,kit):e.default.createElement(Ar,{page:tab,onLogin:site=>setLogin(site),signed,onLogout:site=>ctx.task(async()=>{
  await X("roamLogout",{site})
  setSigned(old=>({...old,[site]:false}))
  toast(Va[site]+"已退出插件登录")
  ctx.refresh?.()
})})))),login&&e.default.createElement(BiliDialog,{site:login,close:()=>{setLogin("");ctx.refresh?.()},done:()=>{setSigned(old=>({...old,[login]:true}));setLogin("");ctx.refresh?.()},manual:pending=>{const target=login;setLogin("");ctx.task(async()=>{await pending;return X("login",{site:target})})}}),dirty&&e.default.createElement("footer",{className:"fq-stk-foot"},e.default.createElement("div",{className:"fq-stk-foot-note"},e.default.createElement("i",null),"未保存"),e.default.createElement("button",{type:"button",className:"fq-link",disabled:saving,onClick:()=>setPatch({})},"重置"),e.default.createElement("button",{type:"button",className:"pf-btn primary",disabled:ctx.busy||saving,onClick:save},e.default.createElement(Me,{size:15}),"保存设置")))}function BiliDialog({site="bili",close,done,manual}){const dialog=e.useRef(null),attempt=e.useRef(null),CloseIcon=se;const[status,setStatus]=e.useState({state:"loading"});const{state,image,error}=status;const meta=site==="douyin"?{name:"抖音",app:"抖音",startOp:"douyinQrStart",pollOp:"douyinQrPoll",cancelOp:"douyinQrCancel"}:{name:"哔哩哔哩",app:"哔哩哔哩",startOp:"biliQrStart",pollOp:"biliQrPoll",cancelOp:"biliQrCancel"};function stop(){const id=attempt.current;attempt.current=null;if(id)return X(meta.cancelOp,{attempt:id}).catch(()=>{})}function start(){const id=crypto.randomUUID();attempt.current=id;setStatus({state:"loading"});async function run(){try{let op=meta.startOp;while(attempt.current===id){const value=await X(op,{attempt:id});if(attempt.current!==id)return;setStatus(value);if(value.state==="success"){await new Promise(resolve=>setTimeout(resolve,1150));if(attempt.current===id)done();return}if(value.state==="expired")return;op=meta.pollOp;await new Promise(resolve=>setTimeout(resolve,1550))}}catch(err){if(attempt.current!==id)return;await X(meta.cancelOp,{attempt:id}).catch(()=>{});if(attempt.current===id)setStatus({state:"error",error:err.message})}}run()}e.useEffect(()=>{const el=dialog.current;el.showModal();const timer=setTimeout(start,0);return()=>{clearTimeout(timer);stop();el.close()}},[]);const retry=state==="error"||state==="expired";const message={loading:"正在获取登录二维码…",waiting:"打开"+meta.app+" App 扫一扫",scanned:"已扫码，请在手机上确认",success:"已登录"+meta.name,expired:"二维码已过期",error}[state];const dismiss=state==="success"?done:close;const outside=e.useRef(false);return e.default.createElement("dialog",{className:"fr-bili",ref:dialog,"aria-labelledby":"fr-bili-title",onCancel:ev=>{ev.preventDefault();ev.stopPropagation();dismiss()},onKeyDown:ev=>{if(ev.key==="Escape")ev.stopPropagation()},onPointerDown:ev=>{outside.current=ev.target===ev.currentTarget},onClick:ev=>{ev.stopPropagation();if(outside.current&&ev.target===ev.currentTarget)dismiss()}},e.default.createElement("div",{className:"fr-bili-card"},e.default.createElement("header",null,e.default.createElement("span",null,e.default.createElement(Ye,{size:18})),e.default.createElement("strong",{id:"fr-bili-title"},meta.name+"扫码登录"),e.default.createElement("button",{type:"button",className:"fq-stk-close","aria-label":"关闭扫码登录",onClick:dismiss},e.default.createElement(CloseIcon,{size:16}))),e.default.createElement("div",{className:"fr-code fr-"+state},image?e.default.createElement("img",{alt:meta.name+"登录二维码",src:image}):retry?e.default.createElement("button",{type:"button",className:"pf-btn primary",onClick:start},"刷新二维码"):state==="loading"?e.default.createElement("i",null):e.default.createElement("span",null,e.default.createElement(Me,{size:32}))),e.default.createElement("div",{className:"fr-bili-note",role:"status"},message),e.default.createElement("small",null,state==="success"?"登录状态已同步到漫游":retry?"也可以在独立浏览器中完成验证":"手机确认后自动登录漫游"),state!=="success"&&e.default.createElement("button",{type:"button",className:"fq-link",onClick:()=>manual(stop())},"浏览器验证")))}
function Ar({page=0,onLogin,signed,onLogout}){let{c:a,task:t,busy:r,s:l,toast:u,revision:c}=ue(),[w,s]=(0,e.useState)(""),[I,g]=(0,e.useState)(""),[f,k]=(0,e.useState)(null),[S,x]=(0,e.useState)([]);let F=(C,T,q=!1,H=!1,O="")=>t(async()=>{x([]);const watched=await X("watch",{site:C,url:T,current:q,advance:H,query:O});k(watched);u(watched.comment?.note?"已看完 · "+watched.comment.note:"已写入观看记录")}),z=[...new Set([...la(a.friends),a.owner].filter(Boolean).map(C=>"p:"+C).concat(la(a.groups).map(C=>"g:"+C)))];return e.default.createElement(e.default.Fragment,null,page===0&&e.default.createElement(R,{key:0},e.default.createElement("p",null,(l.config.biliComment||l.config.douyinComment)&&l.config.reply?"已开启智能评论的平台「刷一条」时可能公开评论。粘贴链接、手动搜索和看当前页只观看。":"肥鱼通过关键帧、字幕和文字看视频。B 站和抖音均支持扫码登录。"),e.default.createElement(oe,null,Object.keys(Va).map(C=>e.default.createElement("div",{className:"pf-app "+C,key:C},e.default.createElement("header",null,e.default.createElement(Ye,{size:18}),e.default.createElement("b",null,Va[C],C==="douyin"&&e.default.createElement("span",{style:{color:"var(--blue)",fontSize:"12px",fontWeight:600,whiteSpace:"nowrap"}},"（BETA）")),
  signed?.[C]&&onLogout&&e.default.createElement("div",{className:"fr-logout",title:"仅退出插件内的"+Va[C]+"登录"},
    r||l.roam.busy||l.roam.visible.includes(C)
      ?e.default.createElement(A,{kind:"clear",disabled:true,title:l.roam.visible.includes(C)?"请先关闭窗口":"请等待浏览结束"},"退出登录")
      :e.default.createElement(da,{icon:null,text:"退出登录",doIt:()=>onLogout(C)}))),
  e.default.createElement(te,null,l.roam.visible.includes(C)?e.default.createElement(e.default.Fragment,null,e.default.createElement(A,{icon:Ee,disabled:r,onClick:()=>F(C,"",!0)},"看当前页"),C==="douyin"&&e.default.createElement(A,{disabled:r,onClick:()=>F(C,"",!0,!0)},"下一条")):e.default.createElement(A,{icon:Ee,disabled:r||!!l.roam.busy,onClick:()=>F(C,"")},"刷一条"),l.roam.visible.includes(C)?e.default.createElement(A,{kind:"link",onClick:()=>t(()=>X("stop",{site:C}))},"关闭窗口"):l.roam.access?.[C]?e.default.createElement("button",{type:"button",className:"fq-link",style:{color:"#b45309"},title:l.roam.access[C].detail+"，点击打开浏览器核对",disabled:r||!!l.roam.busy,onClick:()=>t(()=>X("login",{site:C}))},l.roam.access[C].label):e.default.createElement(A,{kind:"link",disabled:r||l.roam.busy===C,onClick:()=>onLogin(C)},signed?.[C]?"已登录":"扫码登录"))))),e.default.createElement("div",{className:"pf-inline"},e.default.createElement("input",{placeholder:"粘贴 BV 号、B 站或抖音链接",value:w,onChange:C=>s(C.target.value)}),e.default.createElement(A,{icon:Ge,kind:"primary",disabled:!w||r,onClick:()=>F("",w)},"看视频")),e.default.createElement("div",{className:"pf-inline"},e.default.createElement("input",{"aria-label":"视频搜索关键词",value:I,maxLength:60,onChange:C=>g(C.target.value),placeholder:"这次想看什么？"}),e.default.createElement(A,{disabled:r||!I.trim()||l.roam.visible.includes("bili"),icon:ce,onClick:()=>F("bili","",!1,!1,I)},"搜 B 站"),e.default.createElement(A,{disabled:r||!I.trim()||l.roam.visible.includes("douyin"),onClick:()=>F("douyin","",!1,!1,I)},"搜抖音")),l.roam.busy&&e.default.createElement("div",{className:"pf-callout"},e.default.createElement(te,null,e.default.createElement(xe,{className:"pf-spin",size:16}),"正在浏览",Va[l.roam.busy],"…",e.default.createElement(A,{onClick:()=>X("stop",{site:l.roam.busy}).catch(C=>u(C.message))},"停止"))),f&&e.default.createElement("div",{className:"pf-edit"},e.default.createElement("b",null,f.title),e.default.createElement("p",null,f.summary),e.default.createElement("small",null,f.cached?"最近看过 · ":"",f.evidence),e.default.createElement(A,{icon:Ge,onClick:()=>t(async()=>{if(S.length)return x([]);let C=await X("preview",{id:f.id});C.length||u("本次没有可预览的画面"),x(C)})},S.length?"收起图版":"查看本次图版"),S.map((C,T)=>e.default.createElement("img",{className:"pf-sheet",src:C,key:T,alt:T?"字幕裁切":"视频抽帧图版"}))),e.default.createElement(ee,{k:"video",title:"在 QQ 里看视频",tip:"支持 B 站卡片、视频链接和 QQ 视频。可在「视频工具」中选装本地分析与语音转写。"}),e.default.createElement(ee,{k:"nativeVideo",title:"视频多模态模型",tip:"开启后将完整视频交给当前主模型，跳过本地抽帧。适用于漫游和 QQ 视频，线路需支持 video_url。"})),page===1&&e.default.createElement(AutoBrowsePanel,{targets:z}),page===2&&e.default.createElement(WatchPanel,null))}
function WatchPanel(){
  const h=e.default.createElement,{roamSite:site,chooseRoamSite:choose}=ue()
  return h("div",{className:"bc-panel"},
    h(RoamPlatformTabs,{label:"观看平台",site,choose}),
    h(PlatformWatches,{key:site,site}))
}
function PlatformWatches({site}){
  const h=e.default.createElement,{task:t,toast:u,revision,s}=ue()
  const [page,go]=e.useState(1),[data,set]=e.useState(null),[error,fail]=e.useState(""),[busy,load]=e.useState(true)
  e.useEffect(()=>{
    let active=true
    load(true)
    X("watched",{site,page}).then(result=>{
      if(!active)return
      set(result);fail("")
      if(result.page!==page)go(result.page)
    }).catch(err=>{if(active)fail(err.message)}).finally(()=>{if(active)load(false)})
    return ()=>{active=false}
  },[site,page,revision,s.roam.busy])
  if(error)return h(Fe,null,error)
  if(!data)return h(Fe,null,"正在读取观看记录…")
  if(!data.count)return h(R,null,h(Fe,null,Va[site]+" 暂时没有观看记录"))
  return h(e.default.Fragment,null,
    h("div",{className:"bc-pages"},
      data.pages>1&&h("button",{type:"button",disabled:busy||page<=1,onClick:()=>go(page-1)},"上一页"),
      h("small",null,data.page," / ",data.pages," · ",data.count," 条"),
      data.pages>1&&h("button",{type:"button",disabled:busy||page>=data.pages,onClick:()=>go(page+1)},"下一页")),
    h("div",{className:"bc-rows",key:data.page},data.items.map(C=>e.default.createElement("article",{className:"bc-row pf-watch",key:C.id},e.default.createElement("div",{className:"bc-meta"},e.default.createElement("span",{className:C.site==="douyin"?"bc-kind bc-reply":"bc-kind"},e.default.createElement(FishCommentGlyph,{kind:"video",size:13}),Va[C.site]," · ",C.source),C.shared&&e.default.createElement("span",{className:"bc-status"},"已分享"),e.default.createElement("time",null,za(C.ts)),e.default.createElement(da,{doIt:()=>t(()=>X("forgetWatch",{id:C.id}))})),e.default.createElement("div",{className:"bc-video"},/^https:/.test(C.url)?e.default.createElement("a",{href:C.url,target:"_blank",rel:"noopener noreferrer",title:C.title},e.default.createElement(FishCommentGlyph,{kind:"video"}),e.default.createElement("span",null,C.title)):e.default.createElement("span",{title:C.title},C.title),C.author&&e.default.createElement("small",{title:C.author},C.site==="bili"?"UP · ":"作者 · ",C.author)),C.summary&&e.default.createElement("div",{className:"bc-body"},C.summary),e.default.createElement("div",{className:"bc-actions"},C.evidence&&e.default.createElement("span",{className:"bc-ev"},C.evidence),/^https:/.test(C.url)&&e.default.createElement("div",{className:"bc-links"},e.default.createElement("button",{type:"button",className:"bc-copy",title:"复制链接","aria-label":"复制链接",onClick:()=>t(async()=>{await navigator.clipboard.writeText(C.url),u("链接已复制")})},e.default.createElement(FishCommentGlyph,{size:15,kind:"copy"})),e.default.createElement("a",{className:"bc-open",href:C.url,target:"_blank",rel:"noopener noreferrer"},C.site==="bili"?"去 B 站看":"查看视频",e.default.createElement(FishCommentGlyph,{size:14,kind:"link"}))))))))
}
function _normVal(v,b){if(v===void 0||v===null){if(typeof b==="boolean")return!1;if(Array.isArray(b))return"[]";return""}if(typeof v==="boolean"||typeof b==="boolean")return!!v;if(Array.isArray(v)||Array.isArray(b))return JSON.stringify(Array.isArray(v)?v:[]);if(typeof v==="object"||typeof b==="object")return JSON.stringify(v??null);if(typeof b==="number"&&typeof v==="string"&&v.trim()!==""&&Number.isFinite(Number(v)))return Number(v);if(typeof v==="number"&&typeof b==="string"&&b.trim()!==""&&Number.isFinite(Number(b)))return v;return String(v)}function _sameSetting(key,value,saved){
  if(value===saved)return true
  // An empty local word list disables inherited words. Keep it distinct from null.
  if(key==="words"&&(value==null||saved==null))return false
  if(["words","interestWords","keywords","dyKeywords"].includes(key)){
    const list=v=>Array.isArray(v)?v:String(v??"").split(/[,，、;；\s]+/).filter(Boolean)
    return JSON.stringify([...list(value)].sort())===JSON.stringify([...list(saved)].sort())
  }
  return _normVal(value,saved)===_normVal(saved,value)
}
function _cfgDirty(d,b){if(!d||!b)return!1;for(let k of new Set([...Object.keys(b),...Object.keys(d)])){let bv=b[k],dv=d[k];if(!_sameSetting(k,dv,bv))return!0}return!1}function Wa(a){let t={...a,token:"",wakeKey:""};delete t.sleepWindows;for(let r of["aliases","groups","friends","blocked","keywords","avoid","dyKeywords","dyAvoid"])t[r]=(a[r]||[]).join("，");return t}function Br(){let{toast:a,leave:t,onScope:r,s:l,launch:u,clearLaunch:c}=ue();return e.default.createElement(at,{name:l.config.name,config:l.config,api:X,own:ot,notify:a,leave:t,onScope:r,Thumb:_a,Stickers:_st,artCount:l.stats?.art??0,artHint:fishModuleHint(l,7),launch:u,onLaunchDone:c})}function _SpeechFrame({mod}){
 const frame=e.useRef(null),{s:status,refresh}=ue(),count=status.missingVectors?.[mod]
 const syncCount=()=>frame.current?.contentWindow?.postMessage({type:'fish-vector-count',module:mod,missing:count},location.origin)
 e.useEffect(()=>{syncCount()},[mod,count])
 e.useEffect(()=>{
   const report=ev=>{
     if(ev.origin===location.origin&&ev.source===frame.current?.contentWindow&&ev.data?.type==='fish-vector-summary'&&ev.data.module===mod&&ev.data.missing!==count)refresh()
   }
   window.addEventListener('message',report)
   return ()=>window.removeEventListener('message',report)
 },[mod,count,refresh])
 let{jumpStickers:_js,autoCfg:_ac,clearAutoCfg:_cac}=ue(),[h,setH]=(0,e.useState)(mod==="guide"?700:580),[openCfg]=(0,e.useState)(()=>_ac&&_ac.mod===mod?_ac.tab||"vector":"");(0,e.useEffect)(()=>{openCfg&&_cac?.()},[openCfg]);(0,e.useEffect)(()=>{function onMsg(ev){if(ev.origin!==window.location.origin)return;let d=ev.data;if(!d)return;if(d.type==="qq-fish-speech-height"&&d.module===mod&&Number.isFinite(d.height)){setH(Math.max(mod==="guide"?680:540,Math.ceil(d.height)+16))}else if(d.type==="qq-fish-speech-open-stickers"&&d.module===mod){_js?.({fromTab:mod==="cards"?9:8,fromMod:mod,subTab:typeof d.tab==="number"?d.tab:1,reopenConfig:Boolean(d.reopenConfig),reopenTab:typeof d.reopenTab==="string"&&d.reopenTab?d.reopenTab:"vector"})}}window.addEventListener("message",onMsg);return()=>window.removeEventListener("message",onMsg)},[mod,_js]);return e.default.createElement("iframe",{ref:frame,onLoad:syncCount,src:"/qq-fish/speech/panel?module="+mod+(openCfg?"&open=config&tab="+encodeURIComponent(openCfg):""),title:mod==="guide"?"人类伪装指南":"说话课堂",style:{width:"100%",height:h+"px",minHeight:(mod==="guide"?680:540)+"px",border:0,display:"block",background:"transparent",borderRadius:"12px"}})}function _SpeechNoteView(){return e.default.createElement(_SpeechFrame,{mod:"guide"})}function _SpeechClassView(){return e.default.createElement(_SpeechFrame,{mod:"cards"})}var Dr=[Cr,br,kr,wr,Pr,Ar,null,Br,_SpeechNoteView,_SpeechClassView];function Fr(){let[a,t]=(0,e.useState)(null),[r,l]=(0,e.useState)(null),[_base,_setBase]=(0,e.useState)(null),[u,c]=(0,e.useState)([]),[w,s]=(0,e.useState)(0),[I,g]=(0,e.useState)(!1),[p,m]=(0,e.useState)(""),[f,k]=(0,e.useState)(!1),[F,z]=(0,e.useState)(0),[_jp,_sjp]=(0,e.useState)(null),[_ret,_sret]=(0,e.useState)(null),[_autoCfg,_sAutoCfg]=(0,e.useState)(null),C=(0,e.useRef)(),T=(0,e.useRef)(0),q=(0,e.useRef)(),H=(0,e.useRef)(),O=(0,e.useRef)(),V=(0,e.useRef)(null),W=(0,e.useRef)(!0),Q=(0,e.useRef)(0),_rRef=(0,e.useRef)(null),_bRef=(0,e.useRef)(null),S=_cfgDirty(r,_base),j=B=>{clearTimeout(C.current),T.current++,m(B),B&&(C.current=setTimeout(()=>m(""),5e3))};_rRef.current=r,_bRef.current=_base;const statusFeed=e.useRef()
 async function K(){ await statusFeed.current?.refresh() }
 e.useEffect(()=>{
   const feed=watchFishPanel(X,'status',7000,()=>({knownAvatar:Pond.knownAvatar()}),(L,prev)=>{
     if(L.bridge!==prev?.bridge)Pond.hydrate(L.bridge)
     t(L)
     if(W.current||(!_cfgDirty(_rRef.current,_bRef.current)&&L.config!==prev?.config)){
       W.current=false
       const next=Wa(L.config)
       l(next);_setBase(next)
     }
   },err=>j(err.message))
   statusFeed.current=feed
   X("models").then(c).catch(L=>j(L.message))
   return()=>{feed.close();statusFeed.current=null;clearTimeout(q.current),clearTimeout(C.current)}},[]),(0,e.useEffect)(()=>{if(!f)return;let B=L=>{L.key!=="Escape"||L.isComposing||L.defaultPrevented||O.current?.querySelector('[role="dialog"],.pf-sel-menu[data-open="true"]')||(L.preventDefault(),L.stopPropagation(),y())};return window.addEventListener("keydown",B,!0),()=>window.removeEventListener("keydown",B,!0)},[f,r?.animation]);let E=async B=>{if(!I){g(!0);try{await B(),z(L=>L+1)}catch(L){j(L.message)}finally{g(!1),await K()}}},J=B=>l(L=>({...L,...B})),n=(B=null)=>E(async()=>{let L=await X("save",{config:r.enabled?r:{...r,reply:false},snow:B,clear:r.clear}),_wb=Wa(L);_rRef.current=_wb,_bRef.current=_wb,l(_wb),_setBase(_wb),j("已保存，设置即时生效")});function v(B,keys){let L=Wa(B),_sync=Z=>{if(!Z)return Z;let M={...Z};if(Array.isArray(keys)){for(const key of keys) M[key]=L[key];return M}for(let _ of["friends","groups","blocked","modes","active","share","quietStart","quietEnd","napEnabled","napStart","napEnd"])(!S||["friends","groups","blocked","modes","quietStart","quietEnd","napEnabled","napStart","napEnd"].includes(_))&&(M[_]=L[_]);return M};l(_sync),_setBase(_sync),t(Z=>({...Z,config:B})),z(Z=>Z+1),K()}let D=B=>V.current?V.current(B):B();function y(){D(P)}function P(){let B=O.current;if(!B||!rt(r?.animation))return k(!1);B.classList.contains("pf-closing")||(B.classList.add("pf-closing"),q.current=setTimeout(()=>k(!1),240))}function U(B){if(B===4||B===5){let L=()=>(_sjp({id:Date.now(),panel:B===5?{roam:true}:{stickers:true}}),w!==7&&N(7));return w===7?L():D(L)}B!==w&&D(()=>N(B))}function _jumpStickers(opts){let L=()=>{_sret({tab:opts.fromTab,mod:opts.fromMod,reopenConfig:Boolean(opts.reopenConfig),reopenTab:opts.reopenTab||"vector",label:opts.fromMod==="cards"?"返回课堂设置":"返回笔记设置"}),_sjp({id:Date.now(),panel:{stickers:!0,subTab:typeof opts.subTab==="number"?opts.subTab:1}}),w!==7&&N(7)};return w===7?L():D(L)}function _goBack(){if(!_ret)return;let target=_ret;D(()=>{_sret(null),target.reopenConfig&&_sAutoCfg({mod:target.mod,tab:target.reopenTab||"vector",at:Date.now()}),N(target.tab)})}function N(B){if(w===3)memoryCache.top=H.current?.querySelector(".pf-main")?.scrollTop||0;B!==7&&(_sjp(null),_sret(null)),s(B);let L=H.current;L&&(L.querySelector(".pf-main")?.scrollTo(0,0),f||L.scrollIntoView({block:"start"}))}let memoryCache=useFishMemoryCache(a,r,H,w),$=Dr[w],Y=e.default.createElement("div",{ref:H,onPointerDown:r?.animation?Ir:void 0,className:"pf "+(f?"pf-big ":"")+(r?.animation?"":"pf-still")},e.default.createElement("style",null,Mo+Eo+Go+".pf .fq-popup.fq-directory.fq-quiet {display:flex;flex-direction:column;overflow:hidden;gap:10px;max-width:100%;height:auto}\n.pf .fq-quiet .fish-rest-body {display:flex;flex-direction:column;min-height:0;overflow-y:auto;overscroll-behavior:contain;scrollbar-width:thin;scrollbar-color:#bed7f8 transparent;gap:10px;margin:0 -10px;padding:1px 10px}\n.pf .fish-rest-body > *, .pf .fq-quiet > :is(.fq-popup-title,footer) {flex:none}\n.pf .fish-rest-body .fq-sleep-hero {gap:6px;padding:12px 14px 10px}\n.pf .fish-rest-body .fq-sleep-clock b {font-size:17px}\n.pf .fish-rest-body .fq-sleep-clock small {display:flex;gap:10px;font-size:11px}\n.pf .fish-rest-body .fq-sleep-clock span {display:inline-flex;align-items:center;gap:4px}\n.pf .fish-rest-body .fq-sleep-clock span:before {content:'';background:#537bfc;width:7px;height:7px;border-radius:50%}\n.pf .fish-rest-body .fq-sleep-clock span.gold:before {background:#efa635}\n.pf .fish-rest-body .fq-sleep-seg.nap {background:linear-gradient(90deg,#ffcd62,#f1a534)}\n.pf .fish-rest-body .fq-sleep-now {z-index:1}\n.pf .fish-period {display:flex;flex-direction:column;gap:12px;background:#f8fbff;border:1px solid #dfeafb;padding:9px 12px;border-radius:13px}\n.pf .fish-period .fq-sleep-switch {padding:0;border:0;background:none;width:100%;min-height:26px;font-weight:600}\n.pf .fish-period .fq-sleep-switch > span {display:flex;align-items:center;gap:7px}\n.pf .fish-period .fq-sleep-switch > span:before {content:'';width:8px;height:8px;background:#5d83fe;border-radius:50%;box-shadow:0 0 0 3px #e6efff}\n.pf .fish-period.is-nap .fq-sleep-switch > span:before {background:#efac3b;box-shadow:0 0 0 3px #fff1ce}\n.pf .fish-period .fq-sleep-presets button {padding:5px 2px}\n.pf .fish-period .fq-sleep-drawer-inner {overflow:hidden;padding:0 1px}\n.pf .fish-rest-wrap {position:sticky;bottom:10px;z-index:5;height:0;flex:none;align-self:center;pointer-events:none;margin-top:-14px;display:flex;align-items:end;justify-content:center;opacity:0;visibility:hidden;transform:translateY(5px);transition:opacity .32s ease,transform .42s var(--ease),visibility 0s .42s}\n.pf .fish-rest-wrap[data-active=true] {visibility:visible;opacity:1;transform:none;transition-delay:0s}\n.pf .fish-rest {display:inline-flex;align-items:center;gap:6px;white-space:nowrap;border-radius:99px;font-size:12px;font-weight:550;line-height:18px;padding:5px 11px;background:linear-gradient(110deg,rgba(255,241,179,.9),rgba(255,249,218,.88));border:1px solid #ebc65f73;color:#815912;box-shadow:inset 0 1px 1px #fff9,0 3px 10px #91611912;animation:pf-fade-in .4s var(--ease)}\n.pf .fish-rest svg {color:#ad7615;stroke-width:2}\n.pf .fish-rest-wrap[data-active=true] svg {animation:fq-float 5.8s ease-in-out infinite}\n.pf-big .fish-rest-wrap {position:absolute;bottom:16px;left:0;width:175px;margin:0}\n.pf .fq-popup.fq-quiet > .fish-rest-body {flex:0 1 auto}\n.pf:not(.pf-big):has(.fq-quiet) > .fish-rest-wrap,.pf-big .fq-quiet .fish-rest-wrap {display:none}\n.pf .fq-quiet .fish-rest-wrap {position:static;height:auto;margin:0;justify-content:flex-start}\n.pf:not(.pf-big) .fq-quiet .fish-rest-wrap[data-active=true] + span {display:none}\n.pf:not(.pf-big) .fq-quiet .fish-rest-wrap[aria-hidden=true] {display:none}\n.pf:not(.pf-big) .fq-quiet .fish-period {padding-block:7px;gap:9px}\n.pf:not(.pf-big) .fq-quiet .fq-sleep-drawer:not(.open) {margin-top:-9px}\n.pf:not(.pf-big) .fq-quiet .fish-rest-body {gap:7px}\n.pf:not(.pf-big):has(.pf-save) > .fish-rest-wrap {bottom:68px}\n@media(max-width:740px),(max-height:580px) {\n .pf-big .fish-rest-wrap {width:100%;bottom:7px}\n}\n.pf.pf-still .fish-rest-wrap,.pf.pf-still .fish-rest-wrap * {transition:none;animation:none}\n@media(prefers-reduced-motion:reduce){.pf .fish-rest-wrap,.pf .fish-rest-wrap * {transition:none!important;animation:none!important}}\n"+".pf .pf-module-dot {\n  position:absolute; right:5px; top:50%; translate:0 -50%;\n  width:6px; height:6px; border-radius:50%; pointer-events:none;\n  color:var(--blue); background:currentColor;\n  box-shadow:0 0 0 3px color-mix(in srgb,currentColor 10%,transparent);\n  animation:pf-fade-in .22s var(--ease);\n}\n.pf .pf-module-dot.pf-offline {color:#ec4058}\n.pf nav button:has(.pf-module-dot) {padding-right:10px}\n@container (min-width:476px) and (max-width:555px) {\n  .pf nav button {gap:3px;font-size:12px}\n  .pf .pf-module-dot {right:3px;width:5px;height:5px}\n}\n@container (max-width:475px) {\n  .pf nav button:has(.pf-module-dot) {padding-right:0}\n  .pf .pf-module-dot {right:3px;width:5px;height:5px}\n}\n@media (min-width:741px) {\n  .pf-big nav button:has(.pf-module-dot) {padding-right:20px}\n  .pf-big nav .pf-module-dot {width:7px;height:7px;right:18px}\n}\n.pf .pf-connect-notice {\n  display:flex; align-items:center; gap:13px; padding:15px 18px;\n  background:linear-gradient(110deg,#fff0f2,#fffafb 84%);\n  border:1px solid #ffcfd6; border-radius:17px;\n  box-shadow:0 3px 12px -8px #e7375440;\n}\n.pf .pf-connect-mark {\n  display:grid; place-items:center; width:38px; height:38px; flex:none;\n  border-radius:13px; color:#df3850; background:#fff;\n  box-shadow:0 2px 8px #b8193012,inset 0 0 0 1px #ffdce2;\n}\n.pf .pf-connect-notice strong {display:block;font-size:15px;font-weight:700;color:#bd203d}\n.pf .pf-connect-notice p {font-size:13px;line-height:1.55;color:#81515f;margin:3px 0 0}\r\n"),r&&a?e.default.createElement(jo.Provider,{value:{memoryCache,c:r,baseline:_base,s:a,models:u,dirty:S,task:E,busy:I,refresh:K,go:U,change:J,save:n,toast:j,revision:F,leave:V,onScope:v,launch:_jp,clearLaunch:()=>_sjp(null),jumpStickers:_jumpStickers,retBack:_ret?{label:_ret.label,go:_goBack}:null,autoCfg:_autoCfg,clearAutoCfg:()=>_sAutoCfg(null)}},e.default.createElement("div",{className:"pf-top"},e.default.createElement("div",{className:"pf-brand"},e.default.createElement("span",null,e.default.createElement("img",{src:ot,alt:""})),"大肥鱼小窝"),e.default.createElement("div",{className:"pf-actions"},_ret&&w===7&&e.default.createElement("button",{type:"button",className:"pf-back-pill",onClick:_goBack},e.default.createElement(ie,{size:14}),_ret.label),I&&e.default.createElement(xe,{size:16,className:"pf-spin"}),e.default.createElement("button",{className:"pf-status",type:"button",onClick:()=>U(1)},e.default.createElement("span",{className:"pf-dot "+(a.bridge.online&&a.config.reply?"ok":"")}),a.config.reply?a.bridge.online?"在线":a.config.enabled?"待连接":"未连接":"已停用"),e.default.createElement(A,{kind:"clear",title:f?"收起面板":"展开面板",icon:f?qa:ka,onClick:()=>f?P():k(!0)}))),e.default.createElement("nav",null,[0,1,2,7,8,9,3].map(B=>{let[L,Z]=Lr[B],tip=fishModuleHint(a,B);return e.default.createElement("button",{type:"button",key:L,onClick:()=>U(B),"aria-pressed":w===B,title:tip||undefined,"aria-description":tip||undefined},e.default.createElement(Z,{size:16}),L,tip&&fishStatusDot(B===1))})),e.default.createElement("div",{className:"pf-main"},e.default.createElement("div",{key:w,className:"pf-page"},e.default.createElement($,null))),S&&e.default.createElement("div",{className:"pf-save"},e.default.createElement("span",null,"有未保存的设置"),e.default.createElement(A,{kind:"clear",onClick:()=>{let _wb=Wa(a.config);_rRef.current=_wb,_bRef.current=_wb,l(_wb),_setBase(_wb)}},"撤销"),e.default.createElement(A,{kind:"primary",icon:Me,disabled:I,onClick:()=>n()},"保存设置"))):e.default.createElement(A,{icon:Le,onClick:K},"读取鱼塘"),p&&e.default.createElement("div",{role:"status",key:T.current,className:"pf-toast",onClick:()=>m("")},p),a&&e.default.createElement(FishSleepNotice,{config:a.config,dream:a.dream}),e.default.createElement(_RbDock,null));return e.default.createElement(FishPanelShell,{expanded:f,dialog:O,cancel:y},Y)}
function FishPanelShell({expanded,dialog,cancel,children}){
 e.useLayoutEffect(()=>{
  const el=dialog.current
  if(el.open)el.close()
  if(expanded)el.showModal()
  else el.show()
 },[expanded])
 return e.default.createElement("dialog",{ref:dialog,onCancel:ev=>{ev.preventDefault();if(expanded)cancel()},className:expanded?"pf-modal":"pf-inline-shell",style:expanded?undefined:{display:"contents"},role:expanded?"dialog":"presentation"},children)
}
function revealDispatch(ctx) {
  const ui = ctx.get('uiWorkspace')
  if (!ui?.view?.setGroupExpanded || !ui.sessions?.list || !ui.workspaces?.list) return
  ctx.effect(() => {
    const sessions = ui.sessions.list
    const groups = ui.workspaces.list
    let previous = new Map()
    const sync = () => {
      const list = sessions.getSnapshot()
      const workspaces = groups.getSnapshot()
      if (!list?.byId || !workspaces?.items) return
      const archived = new Set(workspaces.archivedSessionIds)
      const current = new Map()
      for (const group of workspaces.items) {
        let reveal = false
        for (const id of group.sessionIds) {
          const row = list.byId[id]
          if (!row || row.blank || archived.has(id) || !/^QQ · T\d+ · /.test(row.title)) continue
          if (!previous.has(id) || (row.running && !previous.get(id))) reveal = true
          current.set(id, !!row.running)
        }
        if (reveal) ui.view.setGroupExpanded(group.workspaceId, true)
      }
      previous = current
    }
    const stop = [sessions.subscribe(sync), groups.subscribe(sync)]
    sync()
    return () => stop.forEach(off => off())
  })
}
var Tr=["slots"];function Hr(a){a.inject?.(["uiWorkspace"],revealDispatch);a.slots.inject("settings.section",()=>a.slots.register({name:"settings.section",id:"dsh-feiyupara",order:16,label:()=>"大肥鱼小窝"},Fr))}
;return module.exports}});
