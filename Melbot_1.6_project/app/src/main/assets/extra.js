// вход, оценки, опросы
const css=document.createElement('style');css.textContent='.ov{position:fixed;inset:0;z-index:5;background:#000a;backdrop-filter:blur(8px);display:flex;align-items:center;justify-content:center;animation:up .3s}.box{width:88%;background:var(--bg);border-radius:24px;padding:20px;display:flex;flex-direction:column;gap:10px;animation:pop .4s}.box .main{background:var(--ac);color:#fff}.box small{color:var(--dim)}.acts .sel{background:var(--ac);color:#fff}';document.head.append(css);
const srv=()=>window.SERVER||L.server||'';
function modal(html){const d=document.createElement('div');d.className='ov';d.innerHTML='<div class="box">'+html+'</div>';document.body.append(d);return d}
async function api(path,body){const r=await fetch(srv().replace(/\/+$/,'')+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});const j=await r.json();if(!r.ok)throw Error(j.error||r.status);return j}
async function stretch(login,pass){const t=new TextEncoder(),k=await crypto.subtle.importKey('raw',t.encode(pass),'PBKDF2',false,['deriveBits']);
const b=await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:t.encode('melbot:'+login),iterations:200000},k,256);return[...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join('')}
function gate(){if(get('auth',null)&&srv()||document.querySelector('.ov'))return;const d=modal('<h3>Вход в Мелбот</h3><input id="sv" placeholder="Адрес сервера https://…" autocapitalize="off"><input id="lg" placeholder="Логин (латиницей)" autocapitalize="off"><input id="pw" type="password" placeholder="Пароль, от 8 символов"><button class="main" id="in">Войти</button><button id="reg">Создать аккаунт</button><small id="er">Оценки и текст оценённых ответов отправляются на сервер приложения.</small>');
$('sv').value=srv();if(window.SERVER)$('sv').hidden=true;
const go=async path=>{if(!window.SERVER){const s=$('sv').value.trim();if(!/^https:\/\/.+\..+/.test(s))return $('er').textContent='Адрес должен начинаться с https://';L.server=s}const login=$('lg').value.trim().toLowerCase(),pass=$('pw').value;if(pass.length<8)return $('er').textContent='Пароль от 8 символов';$('er').textContent='Подключаюсь к облаку…';
try{put('auth',await api(path,{login,hash:await stretch(login,pass)}));d.remove();play('привет',true);flush()}catch(e){$('er').textContent=e.name=='TypeError'?'Сервер недоступен. Проверь интернет или VPN.':e.message}};
$('in').onclick=()=>go('/login');$('reg').onclick=()=>go('/register')}
async function flush(){const a=get('auth',null);if(!a||!srv()||flush.busy)return;flush.busy=true;let q;
while((q=get('queue',[])).length){try{await api('/feedback',{...q[0],token:a.token})}catch(e){if(/Войди/.test(e.message)){delete L.auth;gate()}break}q=get('queue',[]);q.shift();put('queue',q)}flush.busy=false}
function report(o){const q=get('queue',[]);q.push(o);put('queue',q.slice(-50));flush()}
function vote(m,i,v,row){if(m.vote)return;m.vote=v;save();row.classList.add('sel');play(v>0?'похвала':'обида',true);toast(v>0?'Спасибо!':'Учту');report({type:'vote',v,q:(cur.m[i-1]||{}).content,a:m.content})}
function survey(){const n=(get('count',0)+1);put('count',n);if(n%15)return;setTimeout(()=>{const d=modal('<h3>Как тебе Мелбот?</h3><div class="row"><button id="s1">👍 Нравится</button><button id="s0">👎 Не очень</button></div><textarea id="st" rows="3" placeholder="Что добавить или исправить?"></textarea><button class="main" id="ok">Отправить</button><button id="no">Позже</button>');let v=0;
const pick=x=>{v=x;$('s1').style.outline=x>0?'2px solid var(--ac)':'';$('s0').style.outline=x<0?'2px solid var(--ac)':''};$('s1').onclick=()=>pick(1);$('s0').onclick=()=>pick(-1);$('no').onclick=()=>d.remove();
$('ok').onclick=()=>{if(!v&&!$('st').value.trim())return toast('Выбери оценку или напиши');report({type:'survey',v,text:$('st').value});d.remove();toast('Отправлено')}},4000)}
addEventListener('online',flush);
