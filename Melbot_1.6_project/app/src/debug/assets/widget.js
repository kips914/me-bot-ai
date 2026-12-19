'use strict';
const q=document.getElementById('question'),out=document.getElementById('reply'),send=document.getElementById('send');
const get=(key,fallback)=>{try{return JSON.parse(localStorage.getItem(key))??fallback}catch(_){return fallback}};
function auth(){const value=get('auth',null);if(!value||typeof value.token!=='string'||!value.token.trim()||value.token.length>2048||typeof value.login!=='string')return null;return{token:value.token,login:value.login}}
function visibleText(raw){return raw.replace(/^\s*\[[^\]]*\]\s*/,'')}
async function request(text){
 const account=auth();if(!account)throw Error('Сначала войди в аккаунт в приложении MelBot TEST.');
 try{
  const result=await MelbotNet.chat({token:account.token,messages:[{role:'system',content:'Ты Мелбот, дружелюбный ИИ-помощник. Отвечай по делу. Ты вымышленный персонаж, не реальный человек.'},{role:'user',content:text}]},{onText:partial=>{out.textContent=visibleText(partial)}});
  return result.text;
 }catch(error){
  if(error.status===401){const current=get('auth',null);if(current&&current.token===account.token)localStorage.removeItem('auth')}
  throw error;
 }
}
function progress(){let now=Date.now(),g=Object.assign({total:0,lastVisit:now,sad:false,recovery:0,cosmetic:'classic'},get('testGrowth',{}));if(now-g.lastVisit>=3*86400000&&!g.sad){g.sad=true;g.recovery=0}g.lastVisit=now;g.total++;if(g.sad&&++g.recovery>=10){g.sad=false;g.recovery=0}localStorage.setItem('testGrowth',JSON.stringify(g));return g.sad}
send.onclick=async()=>{const text=q.value.trim();if(!text)return;send.disabled=true;out.textContent='Думаю…';try{const raw=await request(text),emotion=(raw.match(/^\s*\[([^\]]*)\]/)||[])[1]||'',answer=visibleText(raw).trim();if(!answer)throw Error('Пустой ответ. Попробуй ещё раз.');const sad=progress();out.textContent=answer;Widget.complete(answer,sad||/грусть|обида/.test(emotion)?'sad':/радость|смех|хайп|похвала/.test(emotion)?'happy':'neutral')}catch(error){out.textContent=error&&error.message?error.message:'Не удалось отправить запрос. Попробуй ещё раз.'}finally{send.disabled=false}};
document.getElementById('close').onclick=()=>Widget.close();
