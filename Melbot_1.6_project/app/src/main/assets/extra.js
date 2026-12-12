// вход, оценки, опросы
const css=document.createElement('style');css.textContent='.ov{position:fixed;inset:0;z-index:5;background:#100b22b8;backdrop-filter:blur(10px);display:flex;align-items:center;justify-content:center;padding:20px;animation:rise .3s}.box{width:min(100%,400px);background:var(--bg);border:1px solid var(--line);border-radius:28px;padding:24px;display:flex;flex-direction:column;gap:11px;box-shadow:0 25px 70px #0004;animation:pop .4s}.box h3{margin:0 0 8px;font-size:24px;letter-spacing:-1px}.box input,.box textarea{width:100%}.box button{padding:13px;border-radius:14px;background:var(--card)}.box .main{background:linear-gradient(135deg,#7958e9,#ac78ed);color:#fff;font-weight:700}.box small{color:var(--dim);font-size:11px;line-height:1.5}.box [hidden]{display:none}.acts .sel{background:var(--ac);color:#fff}';document.head.append(css);
const srv=()=>window.SERVER||L.server||'';
function modal(html){const d=document.createElement('div');d.className='ov';d.innerHTML='<div class="box">'+html+'</div>';document.body.append(d);return d}
async function api(path,body){const r=await fetch(srv().replace(/\/+$/,'')+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});const j=await r.json();if(!r.ok)throw Error(j.error||r.status);return j}
async function stretch(login,pass){const t=new TextEncoder(),k=await crypto.subtle.importKey('raw',t.encode(pass),'PBKDF2',false,['deriveBits']);
const b=await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:t.encode('melbot:'+login),iterations:200000},k,256);return[...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join('')}
function openLegal(which){const legal=$('legal');$('privacy').hidden=which!=='privacy';$('terms').hidden=which!=='terms';$('legal-title').textContent=which==='privacy'?'Конфиденциальность':'Правила использования';legal.classList.add('on');legal.setAttribute('aria-hidden','false');legal.scrollTop=0}
function closeLegal(){$('legal').classList.remove('on');$('legal').setAttribute('aria-hidden','true')}
function gate(){if(get('auth',null)&&srv()||document.querySelector('.auth-overlay'))return;
const d=modal(`<h3>Привет, это Мелбот<span style="color:var(--ac)">.</span></h3><small>Войди или создай аккаунт, чтобы начать диалог.</small>
<div class="auth-tabs"><button type="button" id="login-tab" class="active">Вход</button><button type="button" id="register-tab">Регистрация</button></div>
<form class="auth-form" id="auth-form" novalidate><label for="lg">Логин</label><input id="lg" autocomplete="username" autocapitalize="off" spellcheck="false" maxlength="20" placeholder="3–20 латинских букв, цифр или _">
<label for="pw">Пароль</label><input id="pw" type="password" autocomplete="current-password" placeholder="Не менее 8 символов">
<div id="confirm-wrap" hidden><label for="pw-confirm">Повтори пароль</label><input id="pw-confirm" type="password" autocomplete="new-password" maxlength="128" placeholder="Ещё раз пароль"></div>
<label class="consent" id="consent-wrap" hidden><input id="consent" type="checkbox"><span>Я ознакомился с <button class="text-link" type="button" id="auth-privacy">политикой конфиденциальности</button> и <button class="text-link" type="button" id="auth-terms">правилами использования</button>.</span></label>
<small id="recovery-note" hidden>Восстановление пароля пока недоступно. Сохрани пароль в надёжном месте.</small><small id="er" class="auth-error" role="alert"></small><button class="main" id="auth-submit" type="submit">Войти</button></form>`);d.classList.add('auth-overlay');
let registration=false,submitting=false;
const switchMode=value=>{registration=value;$('login-tab').classList.toggle('active',!value);$('register-tab').classList.toggle('active',value);$('confirm-wrap').hidden=!value;$('consent-wrap').hidden=!value;$('recovery-note').hidden=!value;$('pw').autocomplete=value?'new-password':'current-password';$('auth-submit').textContent=value?'Создать аккаунт':'Войти';$('er').textContent=''};
$('login-tab').onclick=()=>switchMode(false);$('register-tab').onclick=()=>switchMode(true);$('auth-privacy').onclick=()=>openLegal('privacy');$('auth-terms').onclick=()=>openLegal('terms');
$('auth-form').onsubmit=async e=>{e.preventDefault();if(submitting)return;const login=$('lg').value.trim().toLowerCase(),pass=$('pw').value;
if(!/^[a-z0-9_]{3,20}$/.test(login))return $('er').textContent='Логин: 3–20 латинских букв, цифр или символов _.';
if(pass.length<8||(registration&&pass.length>128))return $('er').textContent=registration?'Пароль должен содержать от 8 до 128 символов.':'Пароль должен содержать не менее 8 символов.';
if(registration&&pass!==$('pw-confirm').value)return $('er').textContent='Пароли не совпадают.';
if(registration&&!$('consent').checked)return $('er').textContent='Ознакомься с документами и подтверди согласие.';
if(!window.crypto||!window.crypto.subtle)return $('er').textContent='Защищённый вход недоступен в этой версии WebView. Обнови Android System WebView.';
submitting=true;const button=$('auth-submit');button.disabled=true;$('er').textContent='Подключаемся…';
try{const auth=await api(registration?'/register':'/login',{login,hash:await stretch(login,pass)});if(!auth.token||!auth.login)throw Error('Сервер вернул некорректный ответ.');put('auth',auth);$('pw').value='';$('pw-confirm').value='';d.remove();play('привет',true);flush()}
catch(error){$('er').textContent=error.name==='TypeError'?'Сервер недоступен. Проверь интернет или VPN.':error.message}
finally{submitting=false;button.disabled=false}};
}
async function flush(){const a=get('auth',null);if(!a||!srv()||flush.busy)return;flush.busy=true;let q;
while((q=get('queue',[])).length){try{await api('/feedback',{...q[0],token:a.token})}catch(e){if(/Войди/.test(e.message)){delete L.auth;gate()}break}q=get('queue',[]);q.shift();put('queue',q)}flush.busy=false}
function report(o){const q=get('queue',[]);q.push(o);put('queue',q.slice(-50));flush()}
function vote(m,i,v,row){if(m.vote)return;m.vote=v;save();row.classList.add('sel');play(v>0?'похвала':'обида',true);toast(v>0?'Спасибо!':'Учту');report({type:'vote',v,q:(cur.m[i-1]||{}).content,a:m.content})}
function survey(){if(document.querySelector('.ov'))return;const n=(get('count',0)+1);put('count',n);if(n%15)return;setTimeout(()=>{const d=modal('<h3>Как тебе Мелбот?</h3><div class="row"><button id="s1">👍 Нравится</button><button id="s0">👎 Не очень</button></div><textarea id="st" rows="3" placeholder="Что добавить или исправить?"></textarea><button class="main" id="ok">Отправить</button><button id="no">Позже</button>');let v=0;
const pick=x=>{v=x;$('s1').style.outline=x>0?'2px solid var(--ac)':'';$('s0').style.outline=x<0?'2px solid var(--ac)':''};$('s1').onclick=()=>pick(1);$('s0').onclick=()=>pick(-1);$('no').onclick=()=>d.remove();
$('ok').onclick=()=>{if(!v&&!$('st').value.trim())return toast('Выбери оценку или напиши');report({type:'survey',v,text:$('st').value});d.remove();toast('Отправлено')}},4000)}
addEventListener('online',flush);
