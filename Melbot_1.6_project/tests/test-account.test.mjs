import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const code=await readFile(new URL('../backend/worker.js',import.meta.url),'utf8');
const {default:worker}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
const testLogin='melbot_test_only_168',hash='a'.repeat(64);
function setup(){const store=new Map();return {store,env:{TEST_LOGIN_HASH:hash,DB:{get:async k=>store.get(k)||null,put:async(k,v)=>store.set(k,v)}}}}
const call=(path,body,env)=>worker.fetch(new Request('https://example.com'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}),env);
test('test identity requires server-side secret and is isolated from normal registration and login',async()=>{
 const {store,env}=setup();assert.equal((await call('/register',{login:testLogin,hash},env)).status,403);assert.equal((await call('/login',{login:testLogin,hash},env)).status,403);assert.equal((await call('/test-login',{login:testLogin,hash:'b'.repeat(64)},env)).status,401);const res=await call('/test-login',{login:testLogin,hash},env);assert.equal(res.status,200);const auth=await res.json();assert.equal(auth.login,testLogin);assert.equal(store.get('t:'+auth.token),'test:'+testLogin);assert(!store.has('u:'+testLogin));
});
test('test login fails closed if unconfigured or collides with an existing account',async()=>{
 const {store,env}=setup();delete env.TEST_LOGIN_HASH;assert.equal((await call('/test-login',{login:testLogin,hash},env)).status,503);env.TEST_LOGIN_HASH=hash;store.set('u:'+testLogin,'existing');assert.equal((await call('/test-login',{login:testLogin,hash},env)).status,409)
});
