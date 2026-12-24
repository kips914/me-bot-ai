const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {webcrypto} = require('node:crypto');
const {JSDOM, VirtualConsole} = require('../../../../tests/node_modules/jsdom');
const base=path.join(__dirname,'../../main/assets');
const source=name=>fs.readFileSync(path.join(base,name),'utf8');
async function waitFor(fn){for(let i=0;i<150;i++){if(fn())return;await new Promise(r=>setTimeout(r,10))}throw Error('Timed out waiting for UI state')}
function harness(versionCheck,testMode=false,installedVersion="1.6.7",initialAuth=false){
  let html=source('index.html').replace(/<script[^>]*>[\s\S]*?<\/script>/g,'');
  html=html.replace('</body>',`<script>${source('network.js')}\n${source('extra.js')}\n${source('app.js')}</script></body>`);
  const calls=[],opened=[],errors=[],authCalls=[],vc=new VirtualConsole();vc.on('jsdomError',e=>errors.push(e.message));
  const dom=new JSDOM(html,{url:'https://app.invalid',runScripts:'dangerously',pretendToBeVisual:true,virtualConsole:vc,beforeParse(w){
    Object.defineProperty(w.crypto,'subtle',{value:webcrypto.subtle});w.TextEncoder=TextEncoder;
    if(initialAuth)w.localStorage.setItem('auth',JSON.stringify({login:'tester',token:'test-token'}));w.N={isTest:()=>testMode,dark:()=>false,bar(){},copy(){},say(){},voice(){},appVersion:()=>installedVersion,openLink:url=>opened.push(url)};
    w.HTMLMediaElement.prototype.play=function(){this.dispatchEvent(new w.Event('playing'));return Promise.resolve()};w.HTMLMediaElement.prototype.pause=function(){};
    w.fetch=async(url,opts)=>{assert.equal(new URL(url).origin,'https://melbot-cloud-api.timakasaev10.workers.dev');if(url.includes('/models'))return {ok:true,json:async()=>({data:[]})};if(url.endsWith('/test-login')){calls.push({url,body:JSON.parse(opts.body)});return {ok:true,json:async()=>({login:'melbot_test_only_168',token:'test-token'})}};if(url.endsWith('/login')||url.endsWith('/register')){authCalls.push({url,opts,body:JSON.parse(opts.body)});return {ok:true,status:200,headers:{get:()=>null},json:async()=>({login:'tester',token:'test-token'})}};if(url.endsWith('/version-check')){calls.push({url,opts,body:JSON.parse(opts.body)});return versionCheck()};throw Error('Unexpected fetch')};
  }});
  const w=dom.window,d=w.document;
  return {w,d,calls,opened,errors,authCalls,submit(){d.querySelector('#lg').value='tester';d.querySelector('#pw').value='password123';d.querySelector('#auth-form').dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}))},close(){w.close()}};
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

test('test build preserves the saved account and displays its warning',async()=>{
  const h=harness(async()=>result({updateAvailable:false}),true,'1.7.7',true);
  try{assert(h.d.querySelector('.test-notice'));assert(h.d.querySelector('.test-watermark'));assert(!h.d.querySelector('.auth-overlay'));assert.equal(JSON.parse(h.w.localStorage.getItem('auth')).token,'test-token');h.d.querySelector('#profile').click();assert(h.d.querySelector('#account-info').textContent.includes('tester'));assert(!h.d.querySelector('#out').hidden);await new Promise(r=>setTimeout(r,30));assert.deepEqual(h.errors,[])}finally{h.close()}
});
test('test build without a saved account offers login and registration',async()=>{
  const h=harness(async()=>result({updateAvailable:false}),true);
  try{assert(h.d.querySelector('.auth-overlay'));assert(h.d.querySelector('#login-tab'));assert(h.d.querySelector('#register-tab'));assert.equal(h.w.localStorage.getItem('auth'),null);assert.deepEqual(h.errors,[])}finally{h.close()}
});

test('TEST login posts the derived hash, saves only auth fields and keeps secrets out of logs',async()=>{
 const h=harness(async()=>result({updateAvailable:false}),true,'1.7.7');
 try{
  h.submit();await waitFor(()=>h.calls.length===1);assert.equal(h.authCalls.length,1);assert.equal(h.authCalls[0].url,'https://melbot-cloud-api.timakasaev10.workers.dev/login');assert.equal(h.authCalls[0].body.login,'tester');assert.match(h.authCalls[0].body.hash,/^[0-9a-f]{64}$/);assert.equal(h.authCalls[0].body.password,undefined);assert.equal(h.authCalls[0].opts.headers['Content-Type'],'application/json');assert(!h.d.querySelector('.auth-overlay'));assert.deepEqual(JSON.parse(h.w.localStorage.getItem('auth')),{token:'test-token',login:'tester'});const logs=JSON.stringify(h.w.MelbotNet.getDiagnosticLog());assert(!logs.includes(h.authCalls[0].body.hash));assert(!logs.includes('test-token'));assert(!logs.includes('password123'));assert.deepEqual(h.errors,[])
 }finally{h.close()}
});
test('version-check HTTP 503 does not block sign-in and remains visible in diagnostics',async()=>{
 const unavailable={ok:false,status:503,headers:{get:()=>null},text:async()=>JSON.stringify({error:'upstream_unavailable',message:'version route unavailable'})};
 const h=harness(async()=>unavailable);
 try{h.submit();await waitFor(()=>h.calls.length===1);await new Promise(r=>setTimeout(r,30));assert(!h.d.querySelector('.auth-overlay'));assert(!h.d.querySelector('.update-overlay'));assert.equal(JSON.parse(h.w.localStorage.getItem('auth')).token,'test-token');assert(h.w.MelbotNet.getDiagnosticLog().some(x=>x.event==='http_error'&&x.status===503));assert(h.w.MelbotNet.getDiagnosticLog().some(x=>x.event==='version_check_unavailable'&&x.status===503));assert.deepEqual(h.errors,[])}finally{h.close()}
});

test('1.7.0 release notes appear after login only until dismissed, then version is checked',async()=>{
 const h=harness(async()=>result({updateAvailable:false}));try{h.w.N.appVersion=()=> '1.7.0';h.submit();await waitFor(()=>h.d.querySelector('.release-notes'));assert.equal(h.calls.length,0);assert(h.d.querySelector('.release-notes').textContent.includes('1.7.0'));h.d.querySelector('#notes-close').click();await waitFor(()=>h.calls.length===1);assert.equal(h.calls[0].body.appVersion,'1.7.0');assert.equal(JSON.parse(h.w.localStorage.getItem('seenReleaseNotes')),'1.7.0');h.d.getElementById('out').click();h.submit();await waitFor(()=>h.calls.length===2);assert(!h.d.querySelector('.release-notes'));assert.deepEqual(h.errors,[])}finally{h.close()}
});

test('existing signed-in user sees 1.7.0 notes and sends actual version after dismissal',async()=>{
 const h=harness(async()=>result({updateAvailable:false}),false,'1.7.0',true);try{assert(h.d.querySelector('.release-notes'));assert(!h.d.querySelector('.auth-overlay'));assert.equal(h.calls.length,0);h.d.querySelector('#notes-close').click();await waitFor(()=>h.calls.length===1);assert.equal(h.calls[0].body.appVersion,'1.7.0');assert.deepEqual(h.errors,[])}finally{h.close()}
});

test('auth storage validates input, preserves token and never stores password material',async()=>{
 const h=harness(async()=>result({updateAvailable:false}),false,'1.7.7',true);
 try{
  h.w.storeAuth({token:'new-private-token',login:'tester',hash:'do-not-store',password:'do-not-store',extra:'do-not-store'});
  assert.deepEqual(JSON.parse(h.w.localStorage.getItem('auth')),{token:'new-private-token',login:'tester'});
  assert.equal(h.w.readAuth().token,'new-private-token');
  assert.throws(()=>h.w.storeAuth({token:'',login:'tester'}));
  assert.equal(JSON.parse(h.w.localStorage.getItem('auth')).token,'new-private-token');
  h.w.clearAuth('another-token');assert.equal(h.w.readAuth().token,'new-private-token');
  h.w.clearAuth('new-private-token');assert.equal(h.w.localStorage.getItem('auth'),null);
  assert(!JSON.stringify(h.w.MelbotNet.getDiagnosticLog()).includes('new-private-token'));
  assert.deepEqual(h.errors,[])
 }finally{h.close()}
});
