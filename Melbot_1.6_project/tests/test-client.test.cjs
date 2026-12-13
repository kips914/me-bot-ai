const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {JSDOM,VirtualConsole}=require('jsdom');
const base=path.join(__dirname,'../app/src/main/assets'),source=n=>fs.readFileSync(path.join(base,n),'utf8');
const json=(value,status=200)=>({ok:status>=200&&status<300,status,headers:{get:()=> 'application/json'},json:async()=>value});
async function wait(fn){for(let i=0;i<200;i++){if(fn())return;await new Promise(r=>setTimeout(r,10))}throw Error('timeout')}
function harness({expired=false,remaining=25}={}){
 let html=source('index.html').replace(/<script[^>]*>[\s\S]*?<\/script>/g,'');html=html.replace('</body>',`<script>window.SERVER='https://server.invalid';\n${source('extra.js')}\n${source('app.js')}</script></body>`);
 const calls=[],errors=[],vc=new VirtualConsole();vc.on('jsdomError',e=>errors.push(e.message));let sessionCount=0;
 const dom=new JSDOM(html,{url:'https://app.invalid',runScripts:'dangerously',virtualConsole:vc,beforeParse(w){w.TextDecoder=TextDecoder;w.N={isTest:()=>true,dark:()=>false,bar(){},copy(){},say(){},voice(){}};if(expired)w.localStorage.setItem('testSession',JSON.stringify('expired'));
 w.HTMLMediaElement.prototype.play=function(){this.dispatchEvent(new w.Event('playing'));return Promise.resolve()};w.HTMLMediaElement.prototype.pause=function(){};
 w.fetch=async(url,opts={})=>{calls.push({url,opts});if(url.includes('/models'))return json({data:[{id:'demo/free:free',pricing:{prompt:'0',completion:'0'},architecture:{input_modalities:['text','image'],output_modalities:['text']}}]});if(url.endsWith('/test/session'))return json({session:'new-'+(++sessionCount)});if(url.includes('/test/usage')){if(url.includes('expired'))return json({},401);return json({used:25-remaining,remaining,limit:25})}if(url.endsWith('/test/chat')){remaining--;return json({reply:'[радость] Ответ ИИ'})}throw Error('Unexpected URL '+url)};
 }});return {w:dom.window,d:dom.window.document,calls,errors,close:()=>dom.window.close()};
}
test('anonymous session, server usage, and AI chat use isolated test routes',async()=>{const h=harness();try{await wait(()=>h.d.querySelector('#test-usage').textContent.includes('25/25'));assert(!h.d.querySelector('.auth-overlay'));h.d.querySelector('#q').value='Привет';h.d.querySelector('#send').click();await wait(()=>h.d.querySelector('#chat').textContent.includes('Ответ ИИ'));await wait(()=>h.d.querySelector('#test-usage').textContent.includes('24/25'));const session=h.calls.find(x=>x.url.endsWith('/test/session'));assert(session);const chat=h.calls.find(x=>x.url.endsWith('/test/chat'));const payload=JSON.parse(chat.opts.body);assert.equal(payload.session,'new-1');assert.equal(payload.model,'demo/free:free');assert(payload.messages.some(m=>m.content==='Привет'));assert(!h.calls.some(x=>/^https:\/\/server\.invalid\/(login|register|chat)$/.test(x.url)));assert.deepEqual(h.errors,[])}finally{h.close()}});
test('expired session is renewed and exhausted limit disables sending',async()=>{const h=harness({expired:true,remaining:0});try{await wait(()=>h.d.querySelector('#test-usage').textContent.includes('0/25'));assert.equal(JSON.parse(h.w.localStorage.getItem('testSession')),'new-1');assert(h.d.querySelector('#send').disabled);assert(!h.calls.some(x=>x.url.endsWith('/test/chat')))}finally{h.close()}});
