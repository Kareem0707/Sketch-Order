// @ts-nocheck
import {existsSync,mkdirSync,readFileSync,readdirSync} from 'node:fs';import {createServer} from 'node:http';import {homedir} from 'node:os';import {extname,join} from 'node:path';import {spawn} from 'node:child_process';
const dist=new URL('../dist',import.meta.url).pathname;const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.svg':'image/svg+xml','.webp':'image/webp','.jpg':'image/jpeg','.woff2':'font/woff2'};
const server=createServer((req,res)=>{let p=decodeURIComponent(new URL(req.url,'http://x').pathname);if(p==='/')p='/index.html';const f=join(dist,p);if(existsSync(f)&&!f.endsWith('/')){res.writeHead(200,{'content-type':mime[extname(f)]??'application/octet-stream'});res.end(readFileSync(f));}else{res.writeHead(404);res.end();}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const base=`http://127.0.0.1:${server.address().port}`;
let bin;for(const d of readdirSync(join(homedir(),'.cache/ms-playwright')).sort().reverse()){const c=join(homedir(),'.cache/ms-playwright',d,'chrome-headless-shell-linux64/chrome-headless-shell');if(existsSync(c)){bin=c;break;}}
const profile=`/tmp/hal-profile-${Date.now()}`;mkdirSync(profile,{recursive:true});
const chrome=spawn(bin,['--headless','--disable-gpu','--no-sandbox','--remote-debugging-port=0',`--user-data-dir=${profile}`,'about:blank'],{stdio:['ignore','pipe','pipe']});
const wsUrl=await new Promise((res,rej)=>{let b='';chrome.stderr.on('data',d=>{b+=d;const m=b.match(/DevTools listening on (ws:\/\/\S+)/);if(m)res(m[1]);});setTimeout(()=>rej(new Error('timeout')),20000);});
const ws=new WebSocket(wsUrl);await new Promise(r=>ws.addEventListener('open',r,{once:true}));
let seq=0;const pend=new Map();ws.addEventListener('message',ev=>{const m=JSON.parse(ev.data);if(m.id&&pend.has(m.id)){pend.get(m.id)(m);pend.delete(m.id);}});
const send=(method,params={},sessionId)=>new Promise(r=>{const id=++seq;pend.set(id,r);ws.send(JSON.stringify({id,method,params,...(sessionId?{sessionId}:{})}));});
const {result:{targetId}}=await send('Target.createTarget',{url:'about:blank'});const {result:{sessionId}}=await send('Target.attachToTarget',{targetId,flatten:true});
const cdp=(m,p)=>send(m,p,sessionId);await cdp('Page.enable');await cdp('Runtime.enable');
const ev=async e=>{const r=await cdp('Runtime.evaluate',{expression:e,returnByValue:true,awaitPromise:true});if(r.result?.exceptionDetails)throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0,800));return r.result?.result?.value;};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
for(const [w,h,label] of [[1440,900,'desktop'],[393,852,'mobile']]){
 await cdp('Emulation.setDeviceMetricsOverride',{width:w,height:h,deviceScaleFactor:1,mobile:w<600});
 await cdp('Page.navigate',{url:`${base}/?x=${Date.now()}#/demo/hal`});await sleep(5000);
 console.log(label,'initial',JSON.stringify(await ev(`(()=>({cats:[...document.querySelectorAll('[data-demo-category]')].map(b=>({c:b.dataset.demoCategory,pressed:b.getAttribute('aria-pressed'),img:b.querySelector('img')?.src||null})),prods:[...document.querySelectorAll('[data-demo-products] [data-product-name], [data-demo-products] h3')].slice(0,6).map(e=>e.textContent.trim()),text:document.body.innerText.slice(0,400)}))()`)));
 console.log(label,'click-cat',JSON.stringify(await ev(`(()=>{const b=[...document.querySelectorAll('[data-demo-category]')].find(x=>x.dataset.demoCategory!=='الكل');if(!b)return 'none';b.scrollIntoView();b.click();return b.dataset.demoCategory;})()`)));
 await sleep(1200);
 console.log(label,'after-cat',JSON.stringify(await ev(`(()=>({pressed:[...document.querySelectorAll('[data-demo-category]')].filter(b=>b.getAttribute('aria-pressed')==='true').map(b=>b.dataset.demoCategory),grid:document.querySelector('[data-demo-products]')?.innerText.slice(0,500)}))()`)));
 console.log(label,'click-product',JSON.stringify(await ev(`(()=>{const c=document.querySelector('[data-demo-products] button, [data-demo-products] [role=button]');if(!c)return 'none';c.scrollIntoView();const t=c.innerText.slice(0,80);c.click();return t;})()`)));
 await sleep(1200);
 console.log(label,'after-product',JSON.stringify(await ev(`(()=>({dialog:document.querySelector('[role=dialog]')?.innerText.slice(0,300)||null,toast:document.querySelector('[data-demo-toast]')?.textContent||null}))()`)));
}

// Assertions: Hal category tile images unique; filtered grid exact category only.
await cdp('Page.navigate',{url:`${base}/?x=${Date.now()}#/demo/hal`});await sleep(5000);
const imgs=await ev(`[...document.querySelectorAll('[data-demo-category] img')].map(i=>i.src)`);
if(new Set(imgs).size!==imgs.length)throw new Error('duplicate category tile images: '+imgs.join(' | '));
await ev(`[...document.querySelectorAll('[data-demo-category]')].find(b=>b.dataset.demoCategory==='أجهزة التنظيف')?.click()`);
await sleep(1000);
const gridCats=await ev(`(()=>{const t=document.querySelector('[data-demo-products]')?.innerText||'';return t;})()`);
if(gridCats.includes('فرش التنظيف'))throw new Error('filter polluted by fuzzy match');
if(!gridCats.includes('أجهزة التنظيف'))throw new Error('filtered grid empty/wrong');
// Gallery pill order: fashion, shoes, food, electronics first.
await cdp('Page.navigate',{url:`${base}/?x=${Date.now()}#/templates`});await sleep(5000);
const pills=await ev(`[...document.querySelectorAll('button')].map(b=>b.textContent.trim()).filter(t=>/ملابس وأزياء|أحذية وشنط|الطعام والمشروبات|الإلكترونيات/.test(t)).slice(0,4)`);
console.log('pill order',JSON.stringify(pills));
if(!/ملابس/.test(pills[0]||'')||!/أحذية/.test(pills[1]||'')||!/الطعام/.test(pills[2]||'')||!/الإلكترونيات/.test(pills[3]||''))throw new Error('gallery category order wrong');
console.log('PREVIEW INTERACTIVITY ASSERTIONS PASS');
chrome.kill();server.close();
