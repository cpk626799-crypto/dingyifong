import { supabase } from './supabase-client.js';
import { PAGE_PERMISSIONS, isExplanationPage, canonicalPage } from './member-permissions.js?v=20270101-explanation-accounts';
// Cloudflare Pages strips .html from the URL; use the exact guard page key.
export function trafficPage(path) {
  const name=String(path||'').split('/').pop() || 'index.html';
  return canonicalPage(name.includes('.') ? name : name+'.html');
}
const $=s=>document.querySelector(s);
let timer, busy=false,event,started=false;
const state=()=>window.TIANSHU_MEMBER;
export function startTraffic(guardPage=location.pathname){
  const page=trafficPage(guardPage);
  const permitted=page==='member-tools.html'||page==='admin.html'||(Object.hasOwn(PAGE_PERMISSIONS,page)&&!isExplanationPage(page));
  const home=page==='member-tools.html';
  if (started || !permitted || !state() || !state().canAccessPage(page)) return;
  started=true;
  if(home){
    const el=document.createElement('p');
    el.style.cssText='color:#dbca95;font-size:.9rem;margin:10px 0 0';
    el.id='ts-online-count'; el.setAttribute('role','status');
    el.textContent='● 在線人數：讀取中…';
    $('.system-header')?.append(el);
  }
  event=globalThis.crypto?.randomUUID?.() || null;
  async function tick(){
    if(busy || document.hidden) return;
    busy=true;
    try{
      const {error}=await supabase.rpc('traffic_ping',{p_page:page,p_event:event});
      if(error) throw error;
      event=null;
      if(home){
        const {data,error}=await supabase.rpc('traffic_online_count');
        if(error) throw error;
        $('#ts-online-count').textContent='● 在線人數：'+Number(data).toLocaleString('zh-TW')+' 人';
      }
    }catch(err){
      if(home && $('#ts-online-count')) $('#ts-online-count').textContent='在線人數：暫時無法取得';
    }finally{busy=false;}
  }
  tick(); timer=setInterval(tick,30000);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)tick()});
  supabase.auth.onAuthStateChange((name)=>{if(name==='SIGNED_OUT')clearInterval(timer)});
  if(page==='admin.html' && state().profile.role==='admin') import('./admin-traffic.js?v=20270101-routefix2').then(m=>m.init()).catch(console.warn);
}
