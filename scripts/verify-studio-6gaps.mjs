// @ts-nocheck
import {existsSync,readFileSync,readdirSync,statSync,mkdirSync} from 'node:fs';import{createServer}from'node:http';import{homedir,tmpdir}from'node:os';import{extname,join}from'node:path';import{spawn}from'node:child_process';
const dist=new URL('../dist',import.meta.url).pathname;const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.svg':'image/svg+xml','.webp':'image/webp','.jpg':'image/jpeg','.woff2':'font/woff2','.ico':'image/x-icon'};
const server=createServer((req,res)=>{const p=decodeURIComponent(new URL(req.url,'http://x').pathname);let f=join(dist,p);if(!existsSync(f)||!statSync(f).isFile()){if(extname(p)){res.writeHead(404);res.end();return}f=join(dist,'index.html')}res.writeHead(200,{'content-type':mime[extname(f)]??'application/octet-stream'});res.end(readFileSync(f))});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const base=`http://127.0.0.1:${server.address().port}`;
let bin;for(const d of readdirSync(join(homedir(),'.cache/ms-playwright')).sort().reverse()){const c=join(homedir(),'.cache/ms-playwright',d,'chrome-headless-shell-linux64/chrome-headless-shell');if(existsSync(c)){bin=c;break}}
const profile=join(tmpdir(),`studio6-${Date.now()}`);mkdirSync(profile,{recursive:true});
const chrome=spawn(bin,['--headless','--disable-gpu','--no-sandbox','--remote-debugging-port=0',`--user-data-dir=${profile}`,'about:blank'],{stdio:['ignore','pipe','pipe']});
const wsUrl=await new Promise((res,rej)=>{let b='';chrome.stderr.on('data',d=>{b+=d;const m=b.match(/DevTools listening on (ws:\/\/\S+)/);if(m)res(m[1])});setTimeout(()=>rej(new Error(b)),20000)});
const ws=new WebSocket(wsUrl);await new Promise(r=>ws.addEventListener('open',r,{once:true}));let seq=0;const pend=new Map();let errors=[];
ws.addEventListener('message',ev=>{const m=JSON.parse(ev.data);if(m.id&&pend.has(m.id)){pend.get(m.id)(m);pend.delete(m.id)}else if(m.method==='Runtime.exceptionThrown')errors.push(String(m.params.exceptionDetails?.exception?.description||m.params.exceptionDetails?.text).slice(0,200))});
const send=(method,params={},sessionId)=>new Promise(r=>{const id=++seq;pend.set(id,r);ws.send(JSON.stringify({id,method,params,...(sessionId?{sessionId}:{})}))});
const{result:{targetId}}=await send('Target.createTarget',{url:'about:blank'});const{result:{sessionId}}=await send('Target.attachToTarget',{targetId,flatten:true});const cdp=(m,p)=>send(m,p,sessionId);
await cdp('Page.enable');await cdp('Runtime.enable');await cdp('Network.enable');
const ev=async e=>{const r=await cdp('Runtime.evaluate',{expression:e,returnByValue:true,awaitPromise:true});if(r.result?.exceptionDetails)throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0,500));return r.result?.result?.value};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function wait(expr,timeout=15000){const t=Date.now();while(Date.now()-t<timeout){try{if(await ev(expr))return true}catch{}await sleep(250)}return false}
const results=[];const check=(name,ok,note='')=>{results.push({name,ok,note});console.log(`${ok?'PASS':'FAIL'} ${name} ${note}`)};
const helpers=`window.__set=(sel,val)=>{const el=document.querySelector(sel);if(!el)return false;const proto=el.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(proto,'value').set.call(el,val);el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));return true};
window.__clickText=(txt)=>{const sec={ 'المنتجات':'products','الألوان':'colors','النصوص':'texts','الهوية':'identity'}[txt];let el=sec?document.querySelector('[data-studio-section="'+sec+'"] button'):null;if(!el){const els=[...document.querySelectorAll('button')].filter(e=>e.offsetParent!==null||e.getClientRects().length);el=els.find(e=>(e.innerText||'').includes(txt))}if(!el)return false;el.scrollIntoView({block:'center'});el.click();return true};
window.__preview=()=>document.querySelector('[data-preview-stage-trap]')||document.body;
window.__prodCount=()=>document.querySelectorAll('[data-delete-product],button[aria-label^="حذف"],button[aria-label^="Delete"]').length;`;
async function goto(path,w=process.env.MOBILE?390:1366,h=process.env.MOBILE?844:768){await cdp('Emulation.setDeviceMetricsOverride',{width:w,height:h,deviceScaleFactor:1,mobile:w<600});await cdp('Page.navigate',{url:base+path});await wait(`document.body&&document.body.innerText.length>50`);await sleep(1200);await ev(helpers)}
async function reload(){await cdp('Page.reload',{});await wait(`document.body&&document.body.innerText.length>50`);await sleep(1200);await ev(helpers)}
for(const slug of ['atelier','inferno','kaira','kicks']){
  errors=[];await goto(`/studio/${slug}`);
  await ev(`localStorage.clear();sessionStorage.clear()`);await reload();
  const opened=await ev(`__clickText('المنتجات')`);await sleep(700);
  const form=await ev(`!!document.querySelector('[data-editor-name]')&&!!document.querySelector('[data-studio-add-product]')`);
  const helpBlocking=await ev(`[...document.querySelectorAll('[role=dialog]')].some(e=>e.innerText.includes('طريقة التعديل')&&e.getClientRects().length)`);
  const before=await ev(`__prodCount()`);
  await ev(`__set('[data-editor-name]','جاكيت جلد فاخر');__set('[data-editor-price]','1450')`);await sleep(300);
  await ev(`document.querySelector('[data-editor-save]')?.click()`);await sleep(1000);
  const after=await ev(`__prodCount()`);const inPreview=await ev(`__preview().innerText.includes('جاكيت جلد فاخر')`);
  check(`${slug} products add`,opened&&form&&!helpBlocking&&after===before+1&&inPreview,`before=${before} after=${after} preview=${inPreview} form=${form} help=${helpBlocking}`);
  await reload();await ev(`__clickText('المنتجات')`);await sleep(600);
  const persisted=await ev(`__preview().innerText.includes('جاكيت جلد فاخر')&&__prodCount()===${after}`);
  check(`${slug} product persists`,persisted);
  // edit added product: edit buttons aria-label contains name
  const editClicked=await ev(`(()=>{const b=[...document.querySelectorAll('button')].find(e=>{const a=e.getAttribute('aria-label')||'';return a.includes('جاكيت جلد فاخر')&&(a.includes('تعديل')||a.includes('Edit'))});if(b){b.click();return true}return false})()`);
  await sleep(600);await ev(`__set('[data-editor-price]','999')`);await ev(`document.querySelector('[data-editor-save]')?.click()`);await sleep(900);
  const edited=await ev(`__preview().innerText.includes('999')`);
  check(`${slug} product edit 999`,editClicked&&edited,`edit=${editClicked}`);
  const delClicked=await ev(`(()=>{const b=[...document.querySelectorAll('button')].find(e=>(e.getAttribute('aria-label')||'').includes('جاكيت جلد فاخر')&&(e.getAttribute('aria-label').includes('حذف')||e.getAttribute('aria-label').includes('Delete')));if(b){b.click();return true}return false})()`);
  await sleep(800);const afterDel=await ev(`__prodCount()`);
  check(`${slug} product delete`,delClicked&&afterDel===after-1,`count=${afterDel}`);
  // autosave store name (identity may be open by default; click if input absent)
  if(!await ev(`!!document.querySelector('[data-store-name-input]')`)){await ev(`__clickText('هوية المتجر')||__clickText('الهوية')`);await sleep(600)}
  await ev(`__set('[data-store-name-input]','براند النخبة')`);await sleep(900);
  const status=await ev(`document.querySelector('[data-studio-save-status]')?.getAttribute('data-studio-save-status')`);
  await reload();const nameOk=await ev(`document.body.innerText.includes('براند النخبة')`);
  check(`${slug} autosave`,status==='saved'&&nameOk,`status=${status}`);
  const overflow=await ev(`Math.max(document.documentElement.scrollWidth,document.body.scrollWidth)-innerWidth`);
  check(`${slug} no overflow/errors`,overflow<=1&&errors.length===0,`overflow=${overflow} errors=${errors.join('|')}`);
}
// colors + hero/logo + clear/restore on atelier & kaira
const png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=';
for(const slug of ['atelier','kaira']){
  await goto(`/studio/${slug}`);await ev(`localStorage.clear()`);await reload();
  // colors section
  await ev(`__clickText('الألوان')`);await sleep(700);
  const beforeVar=await ev(`(()=>{const p=__preview();const acc=[...document.querySelectorAll('[style*="--acc"]')].map(e=>e.style.getPropertyValue('--acc')).join(',');const draft=Object.entries(localStorage).filter(([k])=>k.includes('studio_draft')).map(([,v])=>v).join('');const m=draft.match(/accentColor[^,}]*/);return (acc.split(',')[0]||'')+'|'+(m?m[0]:'')})()`);
  const swatches=await ev(`document.querySelectorAll('[data-color-scheme],[data-color-swatch]').length`);
  await ev(`(()=>{const els=[...document.querySelectorAll('[data-color-scheme],[data-color-swatch]')];const el=els[Math.min(3,els.length-1)];el?.scrollIntoView({block:'center'});el?.click();return !!el})()`);await sleep(900);
  const afterVar=await ev(`(()=>{const p=__preview();const acc=[...document.querySelectorAll('[style*="--acc"]')].map(e=>e.style.getPropertyValue('--acc')).join(',');const draft=Object.entries(localStorage).filter(([k])=>k.includes('studio_draft')).map(([,v])=>v).join('');const m=draft.match(/accentColor[^,}]*/);return (acc.split(',')[0]||'')+'|'+(m?m[0]:'')})()`);
  await reload();const afterReloadVar=await ev(`(()=>{const p=__preview();const acc=[...document.querySelectorAll('[style*="--acc"]')].map(e=>e.style.getPropertyValue('--acc')).join(',');const draft=Object.entries(localStorage).filter(([k])=>k.includes('studio_draft')).map(([,v])=>v).join('');const m=draft.match(/accentColor[^,}]*/);return (acc.split(',')[0]||'')+'|'+(m?m[0]:'')})()`);
  check(`${slug} color swatch`,swatches>0&&beforeVar!==afterVar&&afterVar===afterReloadVar,`n=${swatches} before=${beforeVar} after=${afterVar}`);
  // hero controls in texts
  await ev(`__clickText('النصوص')`);await sleep(700);
  const heroFields=await ev(`!!document.querySelector('[data-hero-brand-controls] input[data-hero-headline]')&&!!document.querySelector('[data-hero-subheadline]')&&!!document.querySelector('[data-hero-cta]')`);
  console.log(slug,'heroEl',await ev(`document.querySelector('[data-hero-brand-controls] input[data-hero-headline]')?.outerHTML?.slice(0,200)`));await ev(`__set('[data-hero-brand-controls] input[data-hero-headline]','عنوان هيرو اختباري')`);await sleep(900);
  const heroInPreview=await ev(`__preview().innerText.includes('عنوان هيرو اختباري')`);
  check(`${slug} hero headline`,heroFields&&heroInPreview);
  const uploaded=await ev(`(async()=>{const inputs=[...document.querySelectorAll('[data-hero-brand-controls] input[type=file]')];if(inputs.length<2)return 'inputs='+inputs.length;const bytes=Uint8Array.from(atob('${png.split(',')[1]}'),c=>c.charCodeAt(0));for(const inp of inputs.slice(0,2)){const dt=new DataTransfer();dt.items.add(new File([bytes],'tiny.png',{type:'image/png'}));inp.files=dt.files;inp.dispatchEvent(new Event('change',{bubbles:true}));await new Promise(r=>setTimeout(r,700))}return 'ok'})()`);
  await sleep(1500);
  const imgs=await ev(`[...__preview().querySelectorAll('img')].filter(i=>(i.src.startsWith('data:')||i.src.startsWith('blob:'))&&i.naturalWidth>0).length`);
  check(`${slug} hero/logo upload`,uploaded==='ok'&&imgs>=1,`uploaded=${uploaded} dataImgs=${imgs}`);
  // clear & restore
  await ev(`__clickText('تفريغ القالب')`);await sleep(700);
  await ev(`document.querySelector('[data-clear-canvas-confirm]')?.click()`);await sleep(1000);
  const restoreVisible=await ev(`!!document.querySelector('[data-restore-canvas]')`);
  await ev(`document.querySelector('[data-restore-canvas]')?.click()`);await sleep(1000);
  const restored=await ev(`__preview().innerText.trim().length>100`);
  check(`${slug} clear/restore`,restoreVisible&&restored,`restoreBtn=${restoreVisible}`);
}
// mobile smoke kaira
await goto('/studio/kaira',390,844);await ev(`__clickText('المنتجات')`);await sleep(700);
check('kaira mobile products+overflow',await ev(`!!document.querySelector('[data-editor-name]')&&(Math.max(document.documentElement.scrollWidth,document.body.scrollWidth)-innerWidth)<=1`));
console.log(JSON.stringify({pass:results.filter(r=>r.ok).length,fail:results.filter(r=>!r.ok).length,results},null,2));
chrome.kill();server.close();process.exit(results.some(r=>!r.ok)?1:0);
