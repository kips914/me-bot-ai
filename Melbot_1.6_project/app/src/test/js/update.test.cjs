const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {webcrypto} = require('node:crypto');
const {JSDOM, VirtualConsole} = require('../../../../tests/node_modules/jsdom');
const base=path.join(__dirname,'../../main/assets');
const source=name=>fs.readFileSync(path.join(base,name),'utf8');
async function waitFor(fn){for(let i=0;i<150;i++){if(fn())return;await new Promise(r=>setTimeout(r,10))}throw Error('Timed out waiting for UI state')}
function harness(versionCheck,testMode=false){
  let html=source('index.html').replace(/<script[^>]*>[\s\S]*?<\/script>/g,'');
  html=html.replace('</body>',`<script>window.SERVER='https://melbot-cloud-api.timakasaev10.workers.dev';\n${source('extra.js')}\n${source('app.js')}</script></body>`);
  const calls=[],opened=[],errors=[],vc=new VirtualConsole();vc.on('jsdomError',e=>errors.push(e.message));
  const dom=new JSDOM(html,{url:'https://app.invalid',runScripts:'dangerously',pretendToBeVisual:true,virtualConsole:vc,beforeParse(w){
    Object.defineProperty(w.crypto,'subtle',{value:webcrypto.subtle});w.TextEncoder=TextEncoder;
    w.N={isTest:()=>testMode,dark:()=>false,bar(){},copy(){},say(){},voice(){},appVersion:()=>'1.6.7',openLink:url=>opened.push(url)};
    w.HTMLMediaElement.prototype.play=function(){this.dispatchEvent(new w.Event('playing'));return Promise.resolve()};w.HTMLMediaElement.prototype.pause=function(){};
    w.fetch=async(url,opts)=>{if(url.includes('/models'))return {ok:true,json:async()=>({data:[]})};if(url.endsWith('/test-login')){calls.push({url,body:JSON.parse(opts.body)});return {ok:true,json:async()=>({login:'melbot_test_only_168',token:'test-token'})}};if(url.endsWith('/login')||url.endsWith('/register'))return {ok:true,json:async()=>({login:'tester',token:'test-token'})};if(url.endsWith('/version-check')){calls.push({url,opts,body:JSON.parse(opts.body)});return versionCheck()};throw Error('Unexpected fetch')};
  }});
  const w=dom.window,d=w.document;
  return {w,d,calls,opened,errors,submit(){d.querySelector('#lg').value='tester';d.querySelector('#pw').value='password123';d.querySelector('#auth-form').dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}))},close(){w.close()}};
}
const result=body=>({ok:true,json:async()=>body});

test('successful sign-in posts the actual version and opens a safe update notice',async()=>{
  const h=harness(async()=>result({latestVersion:'1.8.0',userVersion:'1.6.7',updateAvailable:true,downloadUrl:'https://t.me/AstraEngin67'}));
  try{h.submit();await waitFor(()=>h.d.querySelector('.update-overlay'));assert.equal(h.calls.length,1);assert.equal(h.calls[0].url,'https://melbot-cloud-api.timakasaev10.workers.dev/version-check');assert.equal(h.calls[0].opts.method,'POST');assert.deepEqual(h.calls[0].body,{token:'test-token',appVersion:'1.6.7'});assert.equal(h.d.querySelector('#update-version').textContent,'1.8.0');h.d.querySelector('#update-download').click();assert.deepEqual(h.opened,['https://t.me/AstraEngin67']);assert(!h.d.querySelector('.update-overlay'));assert(!h.d.querySelector('.auth-overlay'));assert.deepEqual(h.errors,[])}finally{h.close()}
});
test('no update or a network failure does not block sign-in',async()=>{
  for(const check of [async()=>result({updateAvailable:false}),async()=>{throw new TypeError('network')}]){const h=harness(check);try{h.submit();await waitFor(()=>h.calls.length===1);await new Promise(r=>setTimeout(r,20));assert(!h.d.querySelector('.auth-overlay'));assert(!h.d.querySelector('.update-overlay'));assert.equal(JSON.parse(h.w.localStorage.getItem('auth')).token,'test-token');assert.deepEqual(h.errors,[])}finally{h.close()}}
});
test('invalid links cannot be opened and server text is not interpreted as HTML',async()=>{
  const h=harness(async()=>result({updateAvailable:true,latestVersion:'<img src=x onerror=alert(1)>',downloadUrl:'javascript:alert(1)'}));
  try{h.submit();await waitFor(()=>h.d.querySelector('.update-overlay'));assert.equal(h.d.querySelector('#update-version').textContent,'<img src=x onerror=alert(1)>');assert.equal(h.d.querySelector('#update-version img'),null);assert(h.d.querySelector('#update-download').disabled);h.d.querySelector('#update-later').click();assert(!h.d.querySelector('.update-overlay'));assert.deepEqual(h.opened,[])}finally{h.close()}
});
test('a response arriving after sign-out does not show a stale notice',async()=>{
  let resolve;const h=harness(()=>new Promise(r=>{resolve=r}));
  try{h.submit();await waitFor(()=>resolve);h.d.querySelector('#out').click();resolve(result({updateAvailable:true,latestVersion:'1.8.0',downloadUrl:'https://t.me/AstraEngin67'}));await new Promise(r=>setTimeout(r,30));assert(!h.d.querySelector('.update-overlay'));assert(h.d.querySelector('.auth-overlay'))}finally{h.close()}
});

test('a successful registration also checks for updates',async()=>{
  const h=harness(async()=>result({updateAvailable:false}));
  try{h.d.querySelector('#register-tab').click();h.d.querySelector('#pw-confirm').value='password123';h.submit();const legal=h.d.querySelector('#legal');Object.defineProperty(legal,'clientHeight',{value:400});Object.defineProperty(legal,'scrollHeight',{value:1200});legal.scrollTop=800;legal.dispatchEvent(new h.w.Event('scroll'));h.d.querySelector('#legal-accept').click();await waitFor(()=>h.calls.length===1);assert.equal(h.calls[0].body.appVersion,'1.6.7');assert(!h.d.querySelector('.auth-overlay'));assert.deepEqual(h.errors,[])}finally{h.close()}
});
test('checks again after each subsequent sign-in',async()=>{
  const h=harness(async()=>result({updateAvailable:false}));
  try{h.submit();await waitFor(()=>h.calls.length===1);h.d.querySelector('#out').click();assert(h.d.querySelector('.auth-overlay'));h.submit();await waitFor(()=>h.calls.length===2);assert.deepEqual(h.errors,[])}finally{h.close()}
});

test('test build warns, shows watermark, and uses only test login',async()=>{
  const h=harness(async()=>result({updateAvailable:false}),true);
  try{assert(h.d.querySelector('.test-notice'));assert(h.d.querySelector('.test-watermark'));assert(h.d.querySelector('#register-tab').hidden);assert(h.d.querySelector('#lg').readOnly);assert.equal(h.d.querySelector('#lg').value,'melbot_test_only_168');h.d.querySelector('.test-notice button').click();h.d.querySelector('#pw').value='password123';h.d.querySelector('#auth-form').dispatchEvent(new h.w.Event('submit',{bubbles:true,cancelable:true}));await waitFor(()=>h.calls.some(c=>c.url.endsWith('/test-login')));assert.equal(h.calls[0].body.login,'melbot_test_only_168');assert(h.d.querySelector('.test-watermark'));assert.deepEqual(h.errors,[])}finally{h.close()}
});
