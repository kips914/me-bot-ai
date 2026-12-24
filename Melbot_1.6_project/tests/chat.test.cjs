const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {JSDOM, VirtualConsole} = require('jsdom');
const base = path.join(__dirname, '../app/src/main/assets');
const source = name => fs.readFileSync(path.join(base, name), 'utf8');
const response = value => ({ok:true, status:200, body:{getReader(){let sent=false;return {async read(){if(sent)return {done:true};sent=true;return {done:false,value:new TextEncoder().encode('data: '+JSON.stringify({choices:[{delta:{content:value}}]}))}}}}}});
const model = (id, inputs=['text']) => ({id,pricing:{prompt:'0',completion:'0'},architecture:{input_modalities:inputs,output_modalities:['text']},context_length:4096});
const failure = (status, error='unavailable') => ({ok:false,status,text:async()=>error});
async function waitFor(fn){for(let i=0;i<100;i++){if(fn())return;await new Promise(r=>setTimeout(r,10))}throw Error('Timed out waiting for UI state')}
function harness({models=[model('example/text:free')],chat,search}){
  let html=source('index.html').replace(/<script[^>]*>[\s\S]*?<\/script>/g,'');
  html=html.replace('</body>',`<script>${source('network.js')}\n${source('extra.js')}\n${source('app.js')}</script></body>`);
  const calls=[],errors=[],vc=new VirtualConsole();vc.on('jsdomError',e=>errors.push(e.message));
  const dom=new JSDOM(html,{url:'https://app.invalid',runScripts:'dangerously',virtualConsole:vc,beforeParse(w){
    w.TextDecoder=TextDecoder;w.localStorage.setItem('auth',JSON.stringify({token:'t',login:'test'}));
    w.N={dark:()=>false,bar(){},copy(){},say(){},voice(){},openLink(){}};
    w.HTMLMediaElement.prototype.play=function(){this.dispatchEvent(new w.Event('playing'));return Promise.resolve()};w.HTMLMediaElement.prototype.pause=function(){};
    w.fetch=async(url,opts)=>{assert.equal(new URL(url).origin,'https://melbot-cloud-api.timakasaev10.workers.dev');if(url.includes('/models'))return {ok:true,json:async()=>({data:models})};if(url.endsWith('/search')&&search)return search(JSON.parse(opts.body),opts);if(url.endsWith('/chat')){const body=JSON.parse(opts.body);calls.push(body);return chat(body,calls.length,opts)}throw Error('Unexpected request: '+url)};
  }});
  const w=dom.window,d=w.document;
  return {w,d,calls,errors,send(text){d.getElementById('q').value=text;d.getElementById('send').click()},close(){w.close()}};
}

test('failed message is skipped when a new question is sent',async()=>{
  const h=harness({chat:async(_body,n)=>n===1?failure(503):response('[говорит] Ответ на новый вопрос')});
  try{h.send('СТАРЫЙ ВОПРОС');await waitFor(()=>h.d.querySelector('.message-error'));assert(h.d.querySelector('.message-error').textContent.includes('503'));h.send('НОВЫЙ ВОПРОС');await waitFor(()=>h.d.getElementById('chat').textContent.includes('Ответ на новый вопрос'));assert.equal(h.calls.length,2);let messages=h.calls[1].messages;assert(messages.some(m=>m.content==='НОВЫЙ ВОПРОС'));assert(!messages.some(m=>typeof m.content==='string'&&m.content.includes('СТАРЫЙ ВОПРОС')));assert.deepEqual(h.errors,[])}finally{h.close()}
});

test('a follow-up text question does not resend an old photo or require a vision model',async()=>{
  const h=harness({chat:async()=>response('[говорит] Текстовый ответ')});
  try{h.w.open_({t:'chat',m:[{role:'user',content:'что на фото?',img:'data:image/jpeg;base64,QUJD',status:'sent'},{role:'assistant',content:'описание'}]});h.send('Расскажи ещё');await waitFor(()=>h.d.getElementById('chat').textContent.includes('Текстовый ответ'));const messages=h.calls[0].messages;assert(!JSON.stringify(messages).includes('data:image'));assert.equal(messages[messages.length-1].content,'Расскажи ещё');assert.deepEqual(h.errors,[])}finally{h.close()}
});

test('failed photo can be retried without duplicate automatic provider requests',async()=>{
 const h=harness({chat:async(_body,n)=>n===1?failure(503):response('[говорит] Вижу фото')});try{const img='data:image/jpeg;base64,QUJD';h.w.open_({t:'chat',m:[{role:'user',content:'Что это?',img,status:'failed'}]});h.d.querySelector('.message-error button').click();await waitFor(()=>h.d.querySelectorAll('.message-error').length===2);assert.equal(h.calls.length,1);h.d.querySelectorAll('.message-error button')[1].click();await waitFor(()=>h.d.getElementById('chat').textContent.includes('Вижу фото'));assert.equal(h.calls.length,2);for(const call of h.calls){const last=call.messages.at(-1);assert.equal(last.content[1].image_url.url,img);assert.equal(call.model,undefined)}assert.deepEqual(h.errors,[])}finally{h.close()}
});

test('photo is sent to server without relying on OpenRouter model discovery',async()=>{
 const h=harness({models:[],chat:async()=>response('[говорит] Вижу фото')});try{h.w.open_({t:'chat',m:[{role:'user',content:'Что это?',img:'data:image/jpeg;base64,QUJD',status:'failed'}]});h.d.querySelector('.message-error button').click();await waitFor(()=>h.d.getElementById('chat').textContent.includes('Вижу фото'));assert.equal(h.calls.length,1);assert.equal(h.calls[0].messages.at(-1).content[1].image_url.url,'data:image/jpeg;base64,QUJD')}finally{h.close()}
});

test('a cancelled response cannot overwrite or attach to the next question',async()=>{
  let finishOld;const h=harness({chat:async(_body,n)=>n===1?new Promise(resolve=>{finishOld=resolve}):response('[говорит] Новый ответ')});
  try{h.send('Старый запрос');await waitFor(()=>finishOld);h.d.getElementById('send').click();h.send('Новый запрос');await waitFor(()=>h.d.getElementById('chat').textContent.includes('Новый ответ'));finishOld(response('[говорит] Старый ответ'));await new Promise(r=>setTimeout(r,40));assert(!h.d.getElementById('chat').textContent.includes('Старый ответ'));assert(!JSON.stringify(h.calls[1].messages).includes('Старый запрос'));assert.deepEqual(h.errors,[])}finally{h.close()}
});

test('legacy unanswered questions are not sent before a new question',async()=>{
  const h=harness({chat:async()=>response('[говорит] Новый ответ')});
  try{h.w.open_({t:'chat',m:[{role:'user',content:'старый без ответа'}]});h.send('актуальный');await waitFor(()=>h.d.getElementById('chat').textContent.includes('Новый ответ'));const serialized=JSON.stringify(h.calls[0].messages);assert(serialized.includes('актуальный'));assert(!serialized.includes('старый без ответа'))}finally{h.close()}
});

test('photo preparation blocks sending, compresses the selected image, and cleans up its URL',async()=>{
  const h=harness({models:[model('example/vision:free',['text','image'])],chat:async()=>response('[говорит] Вижу фото')});
  try{let current,revoked=false;h.w.URL.createObjectURL=()=> 'blob:example';h.w.URL.revokeObjectURL=()=>{revoked=true};h.w.Image=class {constructor(){current=this;this.width=1200;this.height=900}set src(v){this._src=v}};h.w.HTMLCanvasElement.prototype.getContext=()=>({fillRect(){},drawImage(){}});h.w.HTMLCanvasElement.prototype.toDataURL=()=> 'data:image/jpeg;base64,QUJD';
    const input=h.d.getElementById('file');Object.defineProperty(input,'files',{configurable:true,value:[{type:'image/jpeg',size:1234}]});input.dispatchEvent(new h.w.Event('change'));h.send('Что на фото?');assert.equal(h.calls.length,0);current.onload();assert(revoked);assert(!h.d.getElementById('attachment-preview').hidden);h.send('Что на фото?');await waitFor(()=>h.d.getElementById('chat').textContent.includes('Вижу фото'));const last=h.calls[0].messages.at(-1);assert.equal(last.content[1].image_url.url,'data:image/jpeg;base64,QUJD');assert.deepEqual(h.errors,[])
  }finally{h.close()}
});

test('removing a photo prevents a late image load from attaching it again',async()=>{
  const h=harness({chat:async()=>response('текст')});
  try{let current;h.w.URL.createObjectURL=()=> 'blob:example';h.w.URL.revokeObjectURL=()=>{};h.w.Image=class {constructor(){current=this;this.width=100;this.height=100}set src(v){}};const input=h.d.getElementById('file');Object.defineProperty(input,'files',{configurable:true,value:[{type:'image/jpeg',size:1}]});input.dispatchEvent(new h.w.Event('change'));h.d.getElementById('remove-attachment').click();current.onload();assert(h.d.getElementById('attachment-preview').hidden);h.send('Только текст');await waitFor(()=>h.d.querySelector('#chat .acts'));assert(!JSON.stringify(h.calls[0].messages).includes('image_url'))}finally{h.close()}
});

test('new keyed footage respects the sound setting',async()=>{
  const h=harness({chat:async()=>response('ответ')});
  try{for(let n=13935;n<=13943;n++)assert(fs.existsSync(path.join(base,`new_${n}.webm`)));h.w.Math.random=()=>0.99;h.w.play('говорит',true);const v=h.d.querySelector('#stage video:last-of-type');assert(v.getAttribute('src').startsWith('new_139'));assert.equal(v.muted,false);h.d.getElementById('snd').click();assert.equal(v.muted,true);assert.deepEqual(h.errors,[])}finally{h.close()}
});

test('profile opens the account and settings without losing the chat',()=>{
  const h=harness({chat:async()=>response('ответ')});
  try{h.d.getElementById('profile').click();assert(h.d.getElementById('account').classList.contains('on'));assert.equal(h.d.getElementById('profile-login').textContent,'test');assert.equal(h.d.getElementById('account').getAttribute('aria-hidden'),'false');h.d.getElementById('account-settings').click();assert(h.d.getElementById('set').classList.contains('on'));assert(!h.d.getElementById('account').classList.contains('on'));h.d.querySelector('#set .close-side').click();assert(!h.d.getElementById('set').classList.contains('on'));assert(h.d.getElementById('chat'));assert.deepEqual(h.errors,[])}finally{h.close()}
});

test('suggestion cards prepare a prompt or open the photo picker',()=>{
  const h=harness({chat:async()=>response('ответ')});
  try{const cards=h.d.querySelectorAll('#chips button');assert.equal(cards.length,4);cards[0].click();assert.equal(h.d.getElementById('q').value,'Помоги написать код');let clicked=false;h.d.getElementById('file').click=()=>{clicked=true};cards[1].click();assert(clicked);assert.equal(h.calls.length,0)}finally{h.close()}
});

test('search uses the authenticated gateway and adds verified sources to chat',async()=>{let calls=0;const h=harness({search:async(body)=>{calls++;assert.equal(body.token,'t');assert.equal(body.query,'Новости');return{ok:true,status:200,headers:{get:name=>name.toLowerCase()==='content-type'?'application/json':null},json:async()=>({provider:'Test Search',results:[{title:'Источник',url:'https://example.org/article',snippet:'Проверенный текст'}]})}},chat:async()=>response('[говорит] Ответ')});try{h.d.getElementById('web-search').click();assert.equal(h.d.getElementById('web-search').getAttribute('aria-pressed'),'true');assert(h.d.getElementById('search-hint').textContent.includes('Включён'));h.send('Новости');await waitFor(()=>h.d.getElementById('chat').textContent.includes('Ответ'));assert.equal(calls,1);assert(JSON.stringify(h.calls[0]).includes('Проверенный текст'));assert(h.d.querySelector('.sources'));assert.deepEqual(h.errors,[])}finally{h.close()}});

test('SSE framing keeps statuses separate across arbitrary UTF-8 and CRLF fragments',async()=>{
  const h=harness({chat:async()=>response('unused')});
  try{
    const wire=': heartbeat\r\nevent: melbot_status\r\ndata: {"status":"thinking",\r\ndata: "message":"Формирую ответ","provider":"groq","model":"model"}\r\n\r\ndata: {"choices":[{"delta":{"content":"**Привет"}}]}\r\n\r\ndata: {"choices":[{"delta":{"content":"!**"}}]}\n\nevent: other\ndata: {"choices":[{"delta":{"content":"BAD"}}]}\n\ndata: [DONE]\n\n';
    const bytes=new TextEncoder().encode(wire);let pos=0,cancelled=false;const r={body:{getReader(){return {async read(){if(pos===bytes.length)return {done:true};let end=Math.min(pos+3,bytes.length),value=bytes.slice(pos,end);pos=end;return {value,done:false}},async cancel(){cancelled=true}}}}};
    const texts=[],statuses=[];const result=await h.w.readStream(r,v=>texts.push(v),new h.w.AbortController().signal,v=>statuses.push(v));
    assert.equal(result,'**Привет!**');assert.deepEqual(texts,['**Привет','**Привет!**']);assert.equal(statuses.length,1);assert.equal(statuses[0].message,'Формирую ответ');assert(cancelled);
  }finally{h.close()}
});

test('status is transient in the assistant bubble while Markdown streams and is not stored',async()=>{
  let advance;const h=harness({chat:async()=>{let n=0;return {ok:true,body:{getReader(){return {async read(){n++;if(n===1)return {value:new TextEncoder().encode('event: melbot_status\ndata: {"message":"Модель формирует ответ"}\n\ndata: {"choices":[{"delta":{"content":"**Привет**"}}]}\n\n'),done:false};if(n===2)return new Promise(resolve=>advance=resolve);return {done:true}}}}}}}});
  try{h.send('Привет');await waitFor(()=>advance);assert.equal(h.d.querySelector('.generation-status').textContent,'⏳ Модель формирует ответ');assert.equal(h.d.querySelector('.generation-text b').textContent,'Привет');advance({value:new TextEncoder().encode('data: [DONE]\n\n'),done:false});await waitFor(()=>!h.d.querySelector('.generation-status'));assert(h.d.querySelector('#chat .m b'));assert(!h.w.localStorage.getItem('chats').includes('Модель формирует ответ'));assert.deepEqual(h.errors,[])}finally{h.close()}
});

test('SSE error reports an interrupted response rather than adding status to text',async()=>{
 const h=harness({chat:async()=>response('unused')});try{const bytes=new TextEncoder().encode('event: melbot_status\ndata: {"message":"ожидание"}\n\nevent: error\ndata: {"error":"unavailable"}\n\n');let sent=false,cancelled=false;const r={body:{getReader(){return {async read(){if(sent)return {done:true};sent=true;return {done:false,value:bytes}},async cancel(){cancelled=true}}}}};const statuses=[];await assert.rejects(h.w.readStream(r,()=>{},new h.w.AbortController().signal,s=>statuses.push(s)),/прервала ответ/);assert.equal(statuses.length,1);assert(cancelled)}finally{h.close()}
});

test('Worker status format is compatible with all three providers and stays out of the answer',async()=>{
  const h=harness({chat:async()=>response('unused')});
  try{for(const [provider,model] of [['openrouter','nvidia/nemotron-3.5-super-vl:free'],['groq','openai/gpt-oss-20b'],['sambanova','gpt-oss-120b']]){
    const status={status:'thinking',message:'Модель формирует ответ',provider,model};
    const frame='event: melbot_status\ndata: '+JSON.stringify(status)+'\n\n'+
      'data: '+JSON.stringify({choices:[{delta:{content:'Ответ'}}]})+'\n\n'+'data: [DONE]\n\n';
    const bytes=new TextEncoder().encode(frame);let sent=false;const r={body:{getReader(){return {async read(){if(sent)return {done:true};sent=true;return {done:false,value:bytes}},async cancel(){}}}}};const received=[];
    const answer=await h.w.readStream(r,()=>{},new h.w.AbortController().signal,s=>received.push(s));
    assert.equal(answer,'Ответ');assert.equal(received.length,1);assert.equal(received[0].provider,provider);assert.equal(received[0].model,model);assert.equal(received[0].message,status.message);
  }}finally{h.close()}
});

test('gestures ignore controls and modal, copy the correct answer, and preserve vertical scrolling',()=>{
 const h=harness({chat:async()=>response('unused')});try{let copied='';h.w.N.copy=t=>copied=t;h.w.open_({t:'Тест',m:[{role:'user',content:'Вопрос',status:'sent'},{role:'assistant',content:'Нужный ответ'}]});
 const swipe=(target,x,y,dx,dy)=>{const start=new h.w.Event('touchstart',{bubbles:true});Object.defineProperty(start,'touches',{value:[{clientX:x,clientY:y}]});target.dispatchEvent(start);const end=new h.w.Event('touchend',{bubbles:true});Object.defineProperty(end,'changedTouches',{value:[{clientX:x+dx,clientY:y+dy}]});target.dispatchEvent(end)};
 const answer=h.d.querySelectorAll('#chat .m')[1];swipe(answer,100,200,130,5);assert.equal(copied,'Нужный ответ');copied='';swipe(answer,100,200,20,130);assert.equal(copied,'');swipe(h.d.querySelector('#q'),2,200,130,3);assert(!h.d.querySelector('#hist').classList.contains('on'));swipe(h.d.querySelector('.main-content'),2,200,130,3);assert(h.d.querySelector('#hist').classList.contains('on'));h.w.side('set');h.d.querySelector('#open-style').click();swipe(h.d.querySelector('#style-title'),3,100,150,0);assert(h.d.querySelector('#set').classList.contains('on'));assert.equal(h.d.querySelector('#style-dialog').hidden,false);
 }finally{h.close()}
});

test('streaming batches rapid token updates into one frame without losing latest Markdown',()=>{
 const h=harness({chat:async()=>response('unused')});try{const pending=[];h.w.requestAnimationFrame=cb=>{pending.push(cb);return pending.length};const d=h.w.streamBubble();h.d.querySelector('#chat').append(d);h.w.streamText(d,'**один');h.w.streamText(d,'**один два**');assert.equal(pending.length,1);assert.equal(d.querySelector('.generation-text').textContent,'');pending.shift()();assert.equal(d.querySelector('.generation-text b').textContent,'один два');h.w.streamText(d,'финал');assert.equal(pending.length,1);d.remove();pending.shift()();assert.equal(d.querySelector('.generation-text b').textContent,'один два')}finally{h.close()}
});

test('release quota uses the server header without guessing a total',async()=>{const h=harness({chat:async()=>{const r=response('[говорит] Ответ');r.headers={get:k=>k.toLowerCase()==='x-melbot-remaining'?'17':null};return r}});try{assert.equal(h.d.querySelector('#quota-card').hidden,false);assert.equal(h.d.querySelector('#quota-remaining').textContent,'—');h.send('Привет');await waitFor(()=>h.d.querySelector('#quota-remaining').textContent==='17');assert.equal(h.d.querySelector('#quota-progress').hasAttribute('value'),false);assert(h.d.querySelector('#quota-used').textContent.includes('сервер не сообщил'));await waitFor(()=>h.d.getElementById('chat').textContent.includes('Ответ'))}finally{h.close()}});

test('streamed reaction starts once, stays with its answer, and can be replayed',async()=>{
 let advance;const h=harness({chat:async()=>{let n=0;return {ok:true,body:{getReader(){return {async read(){n++;if(n===1)return {value:new TextEncoder().encode('data: '+JSON.stringify({choices:[{delta:{content:'[радость] Привет'}}]})+'\n\n'),done:false};if(n===2)return new Promise(resolve=>advance=resolve);return {done:true}}}}}}}});
 try{h.send('Расскажи');await waitFor(()=>advance);assert.equal(h.d.getElementById('stage').dataset.reaction,'радость');assert.equal(h.d.getElementById('state').textContent,'Радуется');const first=h.d.querySelector('#stage video[data-pending="false"]');advance({value:new TextEncoder().encode('data: [DONE]\n\n'),done:false});await waitFor(()=>h.d.querySelector('.reaction-replay'));assert.equal(h.d.querySelector('#stage video[data-pending="false"]'),first);assert.equal(JSON.parse(h.w.localStorage.getItem('chats'))[0].m[1].reaction,'радость');h.d.getElementById('toggle-stage').click();assert(h.d.getElementById('stage').classList.contains('min'));h.d.querySelector('.reaction-replay').click();assert(!h.d.getElementById('stage').classList.contains('min'));assert.equal(h.d.getElementById('stage').dataset.reaction,'радость');assert.deepEqual(h.errors,[])}finally{h.close()}
});
