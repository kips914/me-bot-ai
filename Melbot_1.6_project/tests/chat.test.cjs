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
  html=html.replace('</body>',`<script>window.SERVER='https://server.invalid';\n${source('extra.js')}\n${source('app.js')}</script></body>`);
  const calls=[],errors=[],vc=new VirtualConsole();vc.on('jsdomError',e=>errors.push(e.message));
  const dom=new JSDOM(html,{url:'https://app.invalid',runScripts:'dangerously',virtualConsole:vc,beforeParse(w){
    w.TextDecoder=TextDecoder;w.localStorage.setItem('auth',JSON.stringify({token:'t',login:'test'}));
    w.N={dark:()=>false,bar(){},copy(){},say(){},voice(){},openLink(){}};
    w.HTMLMediaElement.prototype.play=function(){this.dispatchEvent(new w.Event('playing'));return Promise.resolve()};w.HTMLMediaElement.prototype.pause=function(){};
    w.fetch=async(url,opts)=>{if(url.includes('/models'))return {ok:true,json:async()=>({data:models})};if(url.endsWith('/search')&&search)return search(JSON.parse(opts.body),opts);if(url.endsWith('/chat')){const body=JSON.parse(opts.body);calls.push(body);return chat(body,calls.length,opts)}throw Error('Unexpected request: '+url)};
  }});
  const w=dom.window,d=w.document;
  return {w,d,calls,errors,send(text){d.getElementById('q').value=text;d.getElementById('send').click()},close(){w.close()}};
}

test('failed message is skipped when a new question is sent',async()=>{
  const h=harness({chat:async(_body,n)=>n===1?failure(503):response('[говорит] Ответ на новый вопрос')});
  try{h.send('СТАРЫЙ ВОПРОС');await waitFor(()=>h.d.querySelector('.message-error'));h.send('НОВЫЙ ВОПРОС');await waitFor(()=>h.d.getElementById('chat').textContent.includes('Ответ на новый вопрос'));assert.equal(h.calls.length,2);let messages=h.calls[1].messages;assert(messages.some(m=>m.content==='НОВЫЙ ВОПРОС'));assert(!messages.some(m=>typeof m.content==='string'&&m.content.includes('СТАРЫЙ ВОПРОС')));assert.deepEqual(h.errors,[])}finally{h.close()}
});

test('a follow-up text question does not resend an old photo or require a vision model',async()=>{
  const h=harness({chat:async()=>response('[говорит] Текстовый ответ')});
  try{h.w.open_({t:'chat',m:[{role:'user',content:'что на фото?',img:'data:image/jpeg;base64,QUJD',status:'sent'},{role:'assistant',content:'описание'}]});h.send('Расскажи ещё');await waitFor(()=>h.d.getElementById('chat').textContent.includes('Текстовый ответ'));const messages=h.calls[0].messages;assert(!JSON.stringify(messages).includes('data:image'));assert.equal(messages[messages.length-1].content,'Расскажи ещё');assert.deepEqual(h.errors,[])}finally{h.close()}
});

test('retry sends the exact failed photo and falls back between vision models',async()=>{
  const h=harness({models:[model('example/vision-a:free',['text','image']),model('example/vision-b:free',['text','image'])],chat:async(_body,n)=>n===1?failure(503):response('[говорит] Вижу фото')});
  try{const img='data:image/jpeg;base64,QUJD';h.w.open_({t:'chat',m:[{role:'user',content:'Что это?',img,status:'failed',error:'Ошибка'}]});h.d.querySelector('.message-error button').click();await waitFor(()=>h.d.getElementById('chat').textContent.includes('Вижу фото'));assert.equal(h.calls.length,2);for(const call of h.calls){const last=call.messages[call.messages.length-1];assert.equal(last.content[0].text,'Что это?');assert.equal(last.content[1].image_url.url,img)}assert.deepEqual(h.errors,[])}finally{h.close()}
});

test('no available vision model gives a clear error without sending the photo',async()=>{
  const h=harness({chat:async()=>response('unexpected')});
  try{h.w.open_({t:'chat',m:[{role:'user',content:'Что это?',img:'data:image/jpeg;base64,QUJD',status:'failed'}]});h.d.querySelector('.message-error button').click();await waitFor(()=>h.d.getElementById('chat').textContent.includes('бесплатной модели для фото'));assert.equal(h.calls.length,0)}finally{h.close()}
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
  try{let current;h.w.URL.createObjectURL=()=> 'blob:example';h.w.URL.revokeObjectURL=()=>{};h.w.Image=class {constructor(){current=this;this.width=100;this.height=100}set src(v){}};const input=h.d.getElementById('file');Object.defineProperty(input,'files',{configurable:true,value:[{type:'image/jpeg',size:1}]});input.dispatchEvent(new h.w.Event('change'));h.d.getElementById('remove-attachment').click();current.onload();assert(h.d.getElementById('attachment-preview').hidden);h.send('Только текст');await waitFor(()=>h.calls.length>0&&h.d.querySelectorAll('#chat .m').length>1);assert(!JSON.stringify(h.calls[0].messages).includes('image_url'))}finally{h.close()}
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

test('ordinary search uses Tavily content and displays the actual source and quota',async()=>{let body;const h=harness({search:async b=>{body=b;return {ok:true,status:200,json:async()=>({provider:'tavily',remaining:19,limit:20,results:[{title:'Статья',url:'https://example.org/news',content:'Содержимое страницы',score:.95}]})}},chat:async()=>response('[говорит] Ответ [1]')});try{h.d.getElementById('web-search').click();h.send('Новости');await waitFor(()=>h.d.querySelector('.sources'));assert.equal(body.token,'t');assert.equal(body.query,'Новости');assert(JSON.stringify(h.calls[0].messages).includes('Содержимое страницы'));assert(h.d.querySelector('.sources').textContent.includes('https://example.org/news'));assert(h.d.getElementById('search-hint').textContent.includes('19/20'));assert.deepEqual(h.errors,[])}finally{h.close()}});
test('ordinary search failure does not call AI or silently fall back',async()=>{const h=harness({search:async()=>({ok:false,status:503,json:async()=>({error:'offline'})}),chat:async()=>response('unexpected')});try{h.d.getElementById('web-search').click();h.send('Новости');await waitFor(()=>h.d.querySelector('.message-error'));assert(h.d.querySelector('.message-error').textContent.includes('недоступен'));assert.equal(h.calls.length,0);assert.deepEqual(h.errors,[])}finally{h.close()}});

test('search keeps six safe sources and rejects unsafe URLs',async()=>{const results=Array.from({length:6},(_,i)=>({title:'Источник '+i,url:`https://example.org/${i}`,content:`Текст страницы ${i}`}));results.splice(1,0,{title:'bad',url:'javascript:alert(1)',content:'not safe'});results.push({title:'Последний',url:'https://example.org/7',content:'дополнительно'});const h=harness({search:async()=>({ok:true,status:200,json:async()=>({results,limit:20,remaining:18})}),chat:async()=>response('[говорит] Ответ')});try{h.d.getElementById('web-search').click();h.send('найди');await waitFor(()=>h.d.querySelector('.sources'));assert(!h.d.querySelector('.sources').textContent.includes('javascript:'));assert.equal(h.d.querySelectorAll('.sources button').length,6);assert(JSON.stringify(h.calls[0].messages).includes('Текст страницы 4'));assert(!JSON.stringify(h.calls[0].messages).includes('not safe'))}finally{h.close()}});
test('cancel during search does not send a chat request',async()=>{let finish;const h=harness({search:()=>new Promise(resolve=>{finish=resolve}),chat:async()=>response('ошибка')});try{h.d.getElementById('web-search').click();h.send('вопрос');await waitFor(()=>finish);assert(h.d.getElementById('chat').textContent.includes('Ищу информацию в интернете…'));h.d.getElementById('send').click();finish({ok:true,status:200,json:async()=>({results:[{title:'x',url:'https://example.org',content:'текст'}]})});await new Promise(r=>setTimeout(r,40));assert.equal(h.calls.length,0);assert(h.d.querySelector('.message-error').textContent.includes('Остановлено'))}finally{h.close()}});
