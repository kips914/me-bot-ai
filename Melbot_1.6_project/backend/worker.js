// Сервер Мелбота для Cloudflare Workers. Нужны: KV-привязка DB, секреты KEY и ADMIN.
const H={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'Content-Type','Content-Type':'application/json; charset=utf-8'};
const out=(o,s=200)=>new Response(JSON.stringify(o,null,1),{status:s,headers:H});
const hex=b=>[...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join('');
const sha=async s=>hex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)));
export default{async fetch(req,env){
const u=new URL(req.url);
if(req.method=='OPTIONS')return out({});
if(u.pathname=='/stats'){if(!env.ADMIN||u.searchParams.get('key')!=env.ADMIN)return out({error:'нет доступа'},403);
 const l=await env.DB.list({prefix:'f:',limit:40});const items=[];for(const k of l.keys)items.push(JSON.parse(await env.DB.get(k.name)));
 return out({likes:items.filter(i=>i.v==1).length,dislikes:items.filter(i=>i.v==-1).length,items})}
if(req.method!='POST')return out({ok:true});
let b;try{b=await req.json()}catch(e){return out({error:'плохой запрос'},400)}
// Test credentials are configured on the server, never embedded in the APK.
// This is a separate identity; normal login/registration cannot issue its tokens.
const TEST_LOGIN='melbot_test_only_168';
if(u.pathname=='/test-login'){
 if(!env.TEST_LOGIN_HASH||!/^[0-9a-f]{64}$/.test(env.TEST_LOGIN_HASH))return out({error:'Тестовый вход ещё не настроен на сервере'},503);
 if(await env.DB.get('u:'+TEST_LOGIN))return out({error:'Тестовый логин уже занят. Обратитесь к оператору.'},409);
 const tries=+await env.DB.get('r:test:'+TEST_LOGIN)||0;if(tries>=10)return out({error:'Много попыток. Подожди 10 минут.'},429);
 if(String(b.login||'').toLowerCase()!==TEST_LOGIN||b.hash!==env.TEST_LOGIN_HASH){await env.DB.put('r:test:'+TEST_LOGIN,String(tries+1),{expirationTtl:600});return out({error:'Неверный тестовый логин или пароль'},401)}
 const token=crypto.randomUUID();await env.DB.put('t:'+token,'test:'+TEST_LOGIN,{expirationTtl:7776000});return out({token,login:TEST_LOGIN})
}
if(u.pathname=='/register'||u.pathname=='/login'){
 const login=String(b.login||'').toLowerCase();
 if(!/^[a-z0-9_]{3,20}$/.test(login)||!/^[0-9a-f]{64}$/.test(b.hash))return out({error:'Логин: 3–20 латинских букв или цифр'},400);
 if(login===TEST_LOGIN)return out({error:'Этот логин зарезервирован'},403);
 const tries=+await env.DB.get('r:'+login)||0;if(tries>=10)return out({error:'Много попыток. Подожди 10 минут.'},429);
 let user=JSON.parse(await env.DB.get('u:'+login));
 if(u.pathname=='/register'){if(user)return out({error:'Логин занят'},409);
  const salt=crypto.randomUUID();user={salt,hash:await sha(salt+b.hash),at:Date.now()};await env.DB.put('u:'+login,JSON.stringify(user))}
 else if(!user||user.hash!=await sha(user.salt+b.hash)){await env.DB.put('r:'+login,String(tries+1),{expirationTtl:600});return out({error:'Неверный логин или пароль'},401)}
 const token=crypto.randomUUID();await env.DB.put('t:'+token,login,{expirationTtl:7776000});return out({token,login})}
if(u.pathname=='/search'){
 const login=await env.DB.get('t:'+b.token);if(!login)return out({error:'Войди заново'},401);
 const query=typeof b.query==='string'?b.query.trim():'';
 if(!query||query.length>300)return out({error:'Поисковый запрос должен содержать от 1 до 300 символов'},400);
 if(!env.BRAVE_SEARCH_KEY)return out({error:'Поиск по всему интернету не настроен'},503);
 const day='search:'+login+':'+new Date().toISOString().slice(0,10),n=+await env.DB.get(day)||0;
 if(n>=30)return out({error:'Лимит поисковых запросов на сегодня исчерпан'},429);
 await env.DB.put(day,String(n+1),{expirationTtl:172800});
 const search=new URL('https://api.search.brave.com/res/v1/web/search');search.searchParams.set('q',query);search.searchParams.set('count','5');search.searchParams.set('search_lang','ru');search.searchParams.set('safesearch','moderate');
 try{const r=await fetch(search.toString(),{headers:{'Accept':'application/json','X-Subscription-Token':env.BRAVE_SEARCH_KEY},signal:AbortSignal.timeout(8000)});
 if(!r.ok)return out({error:'Поисковый сервис временно недоступен'},502);
 const j=await r.json(),clean=s=>String(s||'').replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').slice(0,500);
 const results=(j.web?.results||[]).slice(0,5).flatMap(item=>{try{const link=new URL(item.url);if(link.protocol!=='https:'||link.username||link.password)return [];return [{title:clean(item.title).slice(0,150),url:link.href,snippet:clean(item.description)}]}catch{return []}});
 return out({provider:'Brave Search',results});
 }catch(e){return out({error:'Поисковый сервис не ответил'},502)}
}
if(u.pathname=='/chat'){const login=await env.DB.get('t:'+b.token);if(!login)return out({error:'Войди заново'},401);
 const model=String(b.model||'');
 if(!(model.endsWith(':free')||model=='openrouter/free'))return out({error:'Только бесплатные модели'},400);
 if(!Array.isArray(b.messages)||JSON.stringify(b.messages).length>2e6)return out({error:'Слишком большой запрос'},413);
 const day='c:'+login+':'+new Date().toISOString().slice(0,10),n=+await env.DB.get(day)||0;
 if(n>=(+env.LIMIT||40))return out({error:'per-day: твой дневной лимит исчерпан'},429);
 await env.DB.put(day,String(n+1),{expirationTtl:172800});
 const r=await fetch('https://openrouter.ai/api/v1/chat/completions',{method:'POST',headers:{Authorization:'Bearer '+env.KEY,'Content-Type':'application/json'},body:JSON.stringify({model,messages:b.messages.slice(-14),stream:true,max_tokens:1500})});
 if(r.status==401)return out({error:'Ключ на сервере не принят'},502);
 return new Response(r.body,{status:r.status,headers:{...H,'Content-Type':r.headers.get('Content-Type')||'text/plain'}})}
if(u.pathname=='/feedback'){const login=await env.DB.get('t:'+b.token);if(!login)return out({error:'Войди заново'},401);
 const cut=s=>String(s||'').slice(0,500);
 await env.DB.put('f:'+(1e13-Date.now())+':'+crypto.randomUUID().slice(0,6),JSON.stringify({login,type:cut(b.type),v:+b.v||0,q:cut(b.q),a:cut(b.a),text:cut(b.text),at:new Date().toISOString()}));
 return out({ok:true})}
return out({error:'не найдено'},404)}};
