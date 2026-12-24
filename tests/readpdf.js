// 사용: node readpdf.js <mill|lathe> file.pdf [쪽 ...]   → 실제 HTML의 판독·생성 코드를 그대로 돌려 쪽마다 JSON 한 줄
// {page, ok, fail, issues[], info[], prj, nc}   ok=false: 읽지 못함(사유 fail). issues가 비어 있지 않으면 G코드가 막힌 상태.
const fs=require('fs'),vm=require('vm'),path=require('path');const [,,kind,pdf,...pp]=process.argv;
const h=fs.readFileSync(process.env.HTML||path.join(__dirname,'..',(kind==='mill'?'밀링':'선반')+'_시뮬레이터.html'),'utf8');const sc=[...h.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].map(m=>m[1]);
const mk=()=>new Proxy(function(){},{get:(t,p)=>p===Symbol.toPrimitive?()=>'':p===Symbol.iterator?function*(){}:p==='then'?undefined:p in t&&typeof p==='string'&&t.hasOwnProperty(p)?t[p]:(p==='length'?0:mk()),set:()=>true,apply:()=>mk(),construct:()=>mk()});
const doc=new Proxy({},{get:(t,p)=>p==='querySelectorAll'?()=>[]:p==='currentScript'?null:p==='addEventListener'?()=>{}:mk()});
const g=globalThis;g.window=g;g.self=g;g.document=doc;g.location={hash:'',href:'file:///x'};g.innerWidth=1512;g.innerHeight=800;g.addEventListener=()=>{};Object.defineProperty(g,'localStorage',{value:{getItem:()=>null,setItem(){},removeItem(){}},configurable:true});g.requestAnimationFrame=()=>{};g.cancelAnimationFrame=()=>{};
g.module=undefined;g.exports=undefined;const log=console.log;console.log=console.warn=console.error=()=>{};
for(const s of sc){try{vm.runInThisContext(s)}catch(e){if(process.env.DEBUG)log('SCRIPT ERR',String(e.stack).slice(0,300))}}
g.__a={log,kind,pages:pp.map(Number),data:new Uint8Array(fs.readFileSync(pdf))};
vm.runInThisContext(`(async()=>{const {log,kind,pages,data}=__a,d=await pdfjsLib.getDocument({data,disableWorker:true}).promise;if(kind==="mill")SET=clone(DEF_SET);DWG.pdf=d;DWG.name='x.pdf';
for(let p=1;p<=d.numPages;p++){if(pages.length&&!pages.includes(p))continue;const o={page:p};DWG.page=p;Object.assign(READ,{fix:[],issues:[],info:[],fail:'',ok:false});
 try{const D=await pdfItems(await d.getPage(p)),bad=drawingKind(D);if(bad)o.fail=bad;else{READ.D=D;READ.run();o.fail=READ.fail;if(!READ.fail){o.issues=READ.issues.map(q=>q.msg);o.info=READ.info;o.prj=JSON.parse(JSON.stringify(PRJ));
  if(kind==='mill'){o.nc=RES.text;}else{const r=generate(PRJ);o.nc=r.op1.map(l=>l[0]).join('\\n')+'\\n'+r.op2.map(l=>l[0]).join('\\n');o.gen=r.msgs;}}}}
 catch(e){o.fail='CRASH '+String(e.stack||e).split('\\n').slice(0,3).join(' ');}
 o.ok=!o.fail;log(JSON.stringify(o));}process.exit(0)})()`);
