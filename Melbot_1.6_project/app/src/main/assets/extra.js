// вход, оценки, опросы
const css=document.createElement('style');css.textContent='.ov{position:fixed;inset:0;z-index:5;background:#100b22b8;backdrop-filter:blur(10px);display:flex;align-items:center;justify-content:center;padding:20px;animation:rise .3s}.box{width:min(100%,400px);background:var(--bg);border:1px solid var(--line);border-radius:28px;padding:24px;display:flex;flex-direction:column;gap:11px;box-shadow:0 25px 70px #0004;animation:pop .4s}.box h3{margin:0 0 8px;font-size:24px;letter-spacing:-1px}.box input,.box textarea{width:100%}.box button{padding:13px;border-radius:14px;background:var(--card)}.box .main{background:linear-gradient(135deg,#7958e9,#ac78ed);color:#fff;font-weight:700}.box small{color:var(--dim);font-size:11px;line-height:1.5}.box [hidden]{display:none}.acts .sel{background:var(--ac);color:#fff}';document.head.append(css);
const TEST_BUILD=!!(window.N&&typeof window.N.isTest==='function'&&window.N.isTest());
// Single Cloudflare Worker configuration; no server secret is stored in the client.
const BASE_URL=MelbotNet.BASE_URL;
const srv=()=>BASE_URL;
function readAuth(){const a=get('auth',null);if(!a||typeof a.token!=='string'||!a.token.trim()||a.token.length>2048||typeof a.login!=='string'||!/^[a-z0-9_]{3,20}$/.test(a.login))return null;return{token:a.token,login:a.login}}
function storeAuth(auth){if(!auth||typeof auth.token!=='string'||!auth.token.trim()||auth.token.length>2048||typeof auth.login!=='string'||!/^[a-z0-9_]{3,20}$/.test(auth.login))throw Error('Сервер вернул некорректные данные аккаунта.');put('auth',{token:auth.token,login:auth.login})}
function clearAuth(expectedToken){const current=get('auth',null);if(!expectedToken||!current||current.token===expectedToken)delete L.auth}
if(TEST_BUILD){document.body.classList.add('test-build');const mark=document.createElement('div');mark.className='test-watermark';mark.setAttribute('aria-hidden','true');mark.textContent='ТЕСТОВАЯ ВЕРСИЯ';document.body.append(mark);const notice=document.createElement('div');notice.className='test-notice';notice.setAttribute('role','dialog');notice.setAttribute('aria-modal','true');notice.setAttribute('aria-labelledby','test-title');notice.innerHTML='<div><h2 id="test-title">Тестовая версия</h2><p>Это приложение предназначено для тестирования новых функций. Это не итоговая версия, возможны ошибки и изменения. Используются обычные аккаунты MelBot. Сохранённый вход не удаляется. Возможны ошибки и изменения.</p><button type="button">Понятно</button></div>';document.body.append(notice);notice.querySelector('button').onclick=()=>notice.remove()}

function modal(html){const d=document.createElement('div');d.className='ov';d.innerHTML='<div class="box">'+html+'</div>';document.body.append(d);return d}
async function api(path,body,options){return MelbotNet.json(path,body,options)}
// The version check is informational and must never block a successful sign-in.
async function checkForUpdates(auth){
  if(!auth||!auth.token||typeof N.appVersion!=='function')return null;
  const appVersion=N.appVersion();if(typeof appVersion!=='string'||!appVersion.trim())return null;
  try{
    const response=await api('/version-check',{token:auth.token,appVersion},{timeout:8000});
    const current=readAuth();if(!current||current.token!==auth.token||!response||response.updateAvailable!==true)return response;
    const latest=typeof response.latestVersion==='string'?response.latestVersion.trim().slice(0,80):'';if(!latest)return response;
    let link=null;try{const u=new URL(response.downloadUrl);if(u.protocol==='https:'&&!u.username&&!u.password&&u.href.length<=2048)link=u.href}catch(e){}
    const d=modal('<div class="update-dialog"><span class="update-icon" aria-hidden="true">✦</span><h3 id="update-title">Вышла новая версия Melbot!</h3><p>Доступна версия: <strong id="update-version"></strong></p><p>Обновите приложение, чтобы пользоваться последними возможностями.</p><small id="update-link-error" hidden>Ссылка для скачивания недоступна.</small><button class="main" id="update-download" type="button">Скачать обновление</button><button id="update-later" type="button">Позже</button></div>');
    d.classList.add('update-overlay');d.setAttribute('role','dialog');d.setAttribute('aria-modal','true');d.setAttribute('aria-labelledby','update-title');
    d.querySelector('#update-version').textContent=latest;const download=d.querySelector('#update-download');download.disabled=!link;d.querySelector('#update-link-error').hidden=!!link;
    download.onclick=()=>{if(!link)return;if(typeof N.openLink==='function')N.openLink(link);else window.open(link,'_blank','noopener');d.remove()};
    d.querySelector('#update-later').onclick=()=>d.remove();return response;
  }catch(error){
    // Update checks never block sign-in, but failures remain visible in the safe diagnostic log.
    MelbotNet.logEvent('version_check_unavailable',{status:error.status||0,error:error.name||'Error'});return null;
  }
}
// Display once after this installed version is opened, without relying on the network.
function showReleaseNotes(onClose){
 let version='';try{if(typeof N.appVersion==='function')version=N.appVersion()}catch(e){}
 if(TEST_BUILD||version!=='1.7.0'||get('seenReleaseNotes',null)==='1.7.0'){if(onClose)onClose();return}
 const d=modal('<div class="release-notes"><span class="update-icon" aria-hidden="true">✦</span><h3 id="notes-title">Что нового в 1.7.0</h3><ul><li>Настрой стиль общения в новом тесте.</li><li>Статусы показывают процесс ответа.</li><li>Доработаны жесты, настройки и анимации.</li><li>Лимит запросов отображается по данным сервера.</li></ul><small>Интернет-поиск отправляется через Cloudflare Worker.</small><button class="main" id="notes-close" type="button">Понятно</button></div>');d.setAttribute('role','dialog');d.setAttribute('aria-modal','true');d.setAttribute('aria-labelledby','notes-title');
 d.querySelector('#notes-close').onclick=()=>{put('seenReleaseNotes','1.7.0');d.remove();if(onClose)onClose()};
}
async function stretch(login,pass){const t=new TextEncoder(),k=await crypto.subtle.importKey('raw',t.encode(pass),'PBKDF2',false,['deriveBits']);
const b=await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:t.encode('melbot:'+login),iterations:200000},k,256);return[...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join('')}
let acceptRegistration=null;
function checkLegalEnd(){const legal=$('legal');if(!legal.classList.contains('on')||!legal.clientHeight)return;const atEnd=legal.scrollTop+legal.clientHeight>=legal.scrollHeight-8;$('legal-progress').textContent=atEnd?'Документы просмотрены до конца':'Пролистай до конца';if(legal.dataset.document==='registration')$('legal-accept').disabled=!atEnd}
function openLegal(which){const legal=$('legal');if(!['privacy','terms','registration'].includes(which))return;legal.dataset.document=which;$('privacy').hidden=which==='terms';$('terms').hidden=which==='privacy';$('legal-title').textContent=which==='registration'?'Политика и правила':which==='privacy'?'Конфиденциальность':'Правила использования';$('legal-progress').textContent='Пролистай до конца';$('legal-actions').hidden=which!=='registration';$('legal-accept').disabled=true;legal.classList.add('on');legal.setAttribute('aria-hidden','false');legal.scrollTop=0;(window.requestAnimationFrame||((fn)=>setTimeout(fn,0)))(checkLegalEnd)}
document.getElementById('legal').addEventListener('scroll',checkLegalEnd,{passive:true});
function closeLegal(){acceptRegistration=null;$('legal-actions').hidden=true;$('legal').classList.remove('on');$('legal').setAttribute('aria-hidden','true')}
document.getElementById('legal-accept').onclick=()=>{checkLegalEnd();const button=$('legal-accept');if(button.disabled||!acceptRegistration)return;button.disabled=true;const finish=acceptRegistration;acceptRegistration=null;closeLegal();finish()};
function gate(){if(readAuth()||document.querySelector('.auth-overlay'))return;
const d=modal(`<div class="auth-hero"><div class="auth-brand">✳ MELBOT<span>.</span>AI</div><div class="auth-copy"><small>ТВОЙ AI-СОБЕСЕДНИК</small><strong>Привет,<br>я Мелбот<span>✦</span></strong></div><video id="auth-video" src="16.webm" playsinline muted loop preload="auto" aria-label="Приветствие Мелбота"></video></div><div class="auth-panel"><h3>Рады видеть тебя<span style="color:var(--ac)">.</span></h3><small>Войди или создай аккаунт, чтобы начать диалог.</small>
<div class="auth-tabs"><button type="button" id="login-tab" class="active">Вход</button><button type="button" id="register-tab">Регистрация</button></div>
<form class="auth-form" id="auth-form" novalidate><label for="lg">Логин</label><input id="lg" autocomplete="username" autocapitalize="off" spellcheck="false" maxlength="20" placeholder="3–20 латинских букв, цифр или _">
<label for="pw">Пароль</label><div class="password-wrap"><input id="pw" type="password" autocomplete="current-password" placeholder="Не менее 8 символов"><button type="button" id="show-password" aria-label="Показать пароль" aria-pressed="false">Показать</button></div>
<div id="confirm-wrap" hidden><label for="pw-confirm">Повтори пароль</label><input id="pw-confirm" type="password" autocomplete="new-password" maxlength="128" placeholder="Ещё раз пароль"></div>
<div id="consent-wrap" hidden><small>После нажатия кнопки откроются политика конфиденциальности и правила использования. Пролистай их и нажми «Принять».</small><div class="legal-links"><button class="text-link" type="button" id="auth-privacy">Политика конфиденциальности</button><button class="text-link" type="button" id="auth-terms">Правила использования</button></div></div>
<small id="recovery-note" hidden>Восстановление пароля пока недоступно. Сохрани пароль в надёжном месте.</small><small id="er" class="auth-error" role="alert"></small><button class="main" id="auth-submit" type="submit">Войти</button></form><div class="auth-footer">Мелбот · ${TEST_BUILD?'TEST · ':''}ИИ-пародия · 1.7.7</div></div>`);d.classList.add('auth-overlay');document.body.classList.add('auth-open');pauseStage();const greeting=$('auth-video');greeting.muted=true;if(!(window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches)){const p=greeting.play();if(p&&p.catch)p.catch(()=>{});}else greeting.load();

let registration=false,submitting=false;
const switchMode=value=>{registration=value;$('login-tab').classList.toggle('active',!value);$('register-tab').classList.toggle('active',value);$('confirm-wrap').hidden=!value;$('consent-wrap').hidden=!value;$('recovery-note').hidden=!value;$('pw').autocomplete=value?'new-password':'current-password';$('auth-submit').textContent=value?'Создать аккаунт':'Войти';$('er').textContent=''};
$('show-password').onclick=()=>{const visible=$('pw').type==='password';$('pw').type=visible?'text':'password';$('pw-confirm').type=visible?'text':'password';$('show-password').textContent=visible?'Скрыть':'Показать';$('show-password').setAttribute('aria-pressed',String(visible));$('show-password').setAttribute('aria-label',visible?'Скрыть пароль':'Показать пароль')};
$('login-tab').onclick=()=>switchMode(false);$('register-tab').onclick=()=>switchMode(true);$('auth-privacy').onclick=()=>openLegal('privacy');$('auth-terms').onclick=()=>openLegal('terms');
async function completeAuth(path,login,pass){if(submitting)return;submitting=true;const button=$('auth-submit');button.disabled=true;$('er').textContent='Подключаемся…';
try{const auth=await api(path,{login,hash:await stretch(login,pass)},{timeout:15000});storeAuth(auth);const saved=readAuth();$('pw').value='';$('pw-confirm').value='';greeting.pause();d.remove();document.body.classList.remove('auth-open');theme();play('привет',true);flush();showReleaseNotes(()=>checkForUpdates(saved))}
catch(error){$('er').textContent=error&&error.message?error.message:'Сервер недоступен. Проверь интернет или VPN.'}
finally{submitting=false;button.disabled=false}}
$('auth-form').onsubmit=e=>{e.preventDefault();if(submitting)return;const login=$('lg').value.trim().toLowerCase(),pass=$('pw').value;
if(!/^[a-z0-9_]{3,20}$/.test(login))return $('er').textContent='Логин: 3–20 латинских букв, цифр или символов _.';
if(pass.length<8||(registration&&pass.length>128))return $('er').textContent=registration?'Пароль должен содержать от 8 до 128 символов.':'Пароль должен содержать не менее 8 символов.';
if(registration&&pass!==$('pw-confirm').value)return $('er').textContent='Пароли не совпадают.';
if(!window.crypto||!window.crypto.subtle)return $('er').textContent='Защищённый вход недоступен в этой версии WebView. Обнови Android System WebView.';
$('er').textContent='';if(registration){acceptRegistration=()=>completeAuth('/register',login,pass);openLegal('registration')}else completeAuth('/login',login,pass)};
}
async function flush(){
 const auth=readAuth();if(!auth)return{ok:false,reason:'auth',status:401};if(flush.busy)return{ok:false,reason:'busy'};
 flush.busy=true;let result={ok:true};
 try{
  while(true){
   const queue=get('queue',[]);if(!queue.length)break;
   try{await api('/feedback',{...queue[0],token:auth.token},{timeout:15000})}
   catch(error){result={ok:false,reason:'http',status:error.status||0,error};if(error.status===401){clearAuth(auth.token);gate()}break}
   const latest=get('queue',[]);latest.shift();put('queue',latest);
  }
 }finally{flush.busy=false}
 return result;
}
function report(o){const queue=get('queue',[]);queue.push(o);put('queue',queue.slice(-50));return flush()}
async function vote(m,i,v,row){if(m.vote)return;m.vote=v;save();row.classList.add('sel');play(v>0?'похвала':'обида',true);const result=await report({type:'vote',v,q:(cur.m[i-1]||{}).content,a:m.content});toast(result.ok?(v>0?'Спасибо!':'Учту'):'Оценка сохранена на устройстве'+(result.status?' (HTTP '+result.status+')':'')+'. Отправим при восстановлении связи.')}
function survey(){if(document.querySelector('.ov'))return;const n=(get('count',0)+1);put('count',n);if(n%15)return;setTimeout(()=>{const d=modal('<h3>Как тебе Мелбот?</h3><div class="row"><button id="s1">👍 Нравится</button><button id="s0">👎 Не очень</button></div><textarea id="st" rows="3" placeholder="Что добавить или исправить?"></textarea><button class="main" id="ok">Отправить</button><button id="no">Позже</button>');let v=0;
const pick=x=>{v=x;$('s1').style.outline=x>0?'2px solid var(--ac)':'';$('s0').style.outline=x<0?'2px solid var(--ac)':''};$('s1').onclick=()=>pick(1);$('s0').onclick=()=>pick(-1);$('no').onclick=()=>d.remove();
$('ok').onclick=async()=>{if(!v&&!$('st').value.trim())return toast('Выбери оценку или напиши');const result=await report({type:'survey',v,text:$('st').value});d.remove();toast(result.ok?'Отправлено':'Отзыв сохранён на устройстве'+(result.status?' (HTTP '+result.status+')':'')+'. Отправим позже.')}},4000)}
addEventListener('online',()=>{flush()});
