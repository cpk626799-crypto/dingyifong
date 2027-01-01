import {supabase} from './supabase-client.js';
import {PAGE_PERMISSIONS,PLAN_LABELS} from './member-permissions.js?v=20270101-explanation-accounts';
const label=p=>PAGE_PERMISSIONS[p]?.label||({'member-tools.html':'會員首頁','admin.html':'管理後台'}[p]||p||'—');
const fmt=v=>v?new Intl.DateTimeFormat('zh-TW',{dateStyle:'short',timeStyle:'short',timeZone:'Asia/Taipei'}).format(new Date(v)):'—';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const num=v=>Number(v||0).toLocaleString('zh-TW');
let report=null,seq=0,detailSeq=0;
export function init(){
  const shell=document.querySelector('.admin-shell'); if(!shell||document.querySelector('#ts-traffic-panel'))return;
  const css=document.createElement('style');
  css.textContent=`
  .ts-tabs{margin:12px auto;max-width:1280px;width:calc(100% - 32px);display:flex;gap:10px;flex-wrap:wrap}
  .ts-tabs button,.ts-traffic button,.ts-traffic select,.ts-member-view{padding:9px 12px;border:1px solid #a38b52;border-radius:9px;background:#172337;color:#ffe1a1;font:inherit;cursor:pointer}
  .ts-tabs button[aria-selected=true]{background:#e9cb83;color:#142033;font-weight:700}
  .ts-traffic{width:min(1280px,calc(100% - 32px));margin:16px auto 36px;color:#f7e8c2}
  .ts-traffic[hidden],.admin-shell[hidden]{display:none!important}
  .ts-traffic .panel{margin:14px 0;padding:20px}
  .ts-traffic .stat-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(128px,1fr));gap:10px;margin:14px 0}
  .ts-traffic .stat{background:#142238;border:1px solid #665e49;border-radius:12px;padding:16px}
  .ts-traffic .stat strong{display:block;font-size:1.7rem;color:#ffe2a0;margin-top:8px}
  .ts-traffic .toolbar{display:flex;gap:10px;align-items:center;flex-wrap:wrap}
  .ts-traffic table{width:100%;border-collapse:collapse;font-size:.93rem}
  .ts-traffic th,.ts-traffic td{text-align:left;padding:9px;border-bottom:1px solid #514c40;overflow-wrap:anywhere}
  .ts-traffic .scroll{overflow:auto;max-height:360px}
  .ts-traffic .chart{display:flex;align-items:flex-end;gap:4px;height:180px;overflow-x:auto;padding-top:12px}
  .ts-traffic .bar{min-width:12px;flex:1;background:#d9b86a;border-radius:4px 4px 0 0}
  .ts-traffic .secondary{color:#b9c3d1;font-size:.85rem}
  .ts-traffic .split{display:grid;grid-template-columns:1fr 1fr;gap:14px}
  .ts-member-view{margin:5px 0 0;font-size:.85rem}
  @media(max-width:720px){.ts-traffic .split{grid-template-columns:1fr}}
  `;document.head.append(css);
  const tabs=document.createElement('nav');tabs.className='ts-tabs';tabs.setAttribute('aria-label','會員管理功能');
  tabs.innerHTML='<button id="ts-manage-tab" aria-selected="true">會員管理・學員邀請與批次審核</button><button id="ts-traffic-tab" aria-selected="false">在線人數與瀏覽統計</button>';
  shell.before(tabs);
  const panel=document.createElement('section');panel.id='ts-traffic-panel';panel.className='ts-traffic';panel.hidden=true;
  panel.innerHTML=`<section class="panel"><h2>網站使用統計</h2><div class="toolbar">
  <label>期間 <select id="ts-days"><option value="1">今日</option><option value="7" selected>最近 7 日</option><option value="30">最近 30 日</option><option value="90">最近 90 日</option></select></label>
  <label>方案 <select id="ts-plan"><option value="">全部會員</option><option value="free">一般（學生）</option><option value="formal">正式（付費會員）</option><option value="permanent">永久（VIP）</option></select></label>
  <button id="ts-refresh">重新整理</button><button id="ts-csv" disabled>匯出 CSV</button></div>
  <p id="ts-status" role="status" class="secondary">尚未讀取</p>
  <div id="ts-stats" class="stat-grid"></div>
  <p class="secondary">在線＝120 秒內有活動的不同會員帳號；每次成功進入查詢頁計一次瀏覽。管理員不計入會員流量。以台灣時間計日，統計自啟用日起累積。</p></section>
  <section class="panel"><h2>每日瀏覽趨勢</h2><div id="ts-chart" class="chart"></div><div id="ts-daily" class="scroll"></div></section>
  <div class="split"><section class="panel"><h2>熱門功能排行</h2><div id="ts-rank" class="scroll"></div></section><section class="panel"><h2>會員方案分布</h2><div id="ts-plans" class="scroll"></div></section></div>
  <section class="panel"><h2>目前在線會員</h2><div id="ts-online" class="scroll"></div></section>
  <section class="panel" id="ts-member-detail"><h2>個別會員使用紀錄</h2><p class="secondary">點選在線會員，或回到會員管理選擇「使用紀錄」。</p><div id="ts-detail" role="status"></div></section>`;
  shell.after(panel);
  const $=s=>document.querySelector(s);
  const table=(headers,rows)=>'<table><thead><tr>'+headers.map(h=>'<th>'+esc(h)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(c=>'<td>'+c+'</td>').join('')+'</tr>').join('')+'</tbody></table>';
  const show=traffic=>{
    shell.hidden=traffic;panel.hidden=!traffic;
    $('#ts-manage-tab').setAttribute('aria-selected',String(!traffic));$('#ts-traffic-tab').setAttribute('aria-selected',String(traffic));
    if(traffic) refresh();
  };
  $('#ts-manage-tab').onclick=()=>show(false);$('#ts-traffic-tab').onclick=()=>show(true);
  async function refresh(){
    const id=++seq;report=null;$('#ts-csv').disabled=true;$('#ts-status').textContent='讀取中…';
    for(const name of ['stats','chart','daily','rank','plans','online']) $('#ts-'+name).replaceChildren();
    const {data,error}=await supabase.rpc('traffic_admin_report',{p_days:Number($('#ts-days').value),p_plan:$('#ts-plan').value});
    if(id!==seq)return;
    if(error||!data){$('#ts-status').textContent='無法取得統計資料，請確認資料庫遷移及管理員權限。';return;}
    report=data; $('#ts-csv').disabled=false;$('#ts-status').textContent='最後更新：'+fmt(new Date());
    $('#ts-stats').innerHTML=[['在線人數',data.online],['今日瀏覽次數',data.today],['累計瀏覽次數',data.total],['期間瀏覽次數 PV',data.pv],['期間訪客 UV',data.uv]].map(([l,v])=>'<div class="stat">'+l+'<strong>'+num(v)+'</strong></div>').join('');
    const max=Math.max(1,...data.daily.map(x=>x.pv));
    $('#ts-chart').innerHTML=data.daily.map(x=>'<div class="bar" title="'+esc(x.day+'：'+x.pv+' 次')+'" style="height:'+Math.max(1,100*x.pv/max)+'%"></div>').join('');
    $('#ts-daily').innerHTML=table(['日期','瀏覽 PV','訪客 UV'],data.daily.map(x=>[esc(x.day),num(x.pv),num(x.uv)]));
    $('#ts-rank').innerHTML=table(['頁面','瀏覽 PV','訪客 UV'],data.ranking.map(x=>[esc(label(x.page)),num(x.pv),num(x.uv)]));
    $('#ts-plans').innerHTML=table(['方案','瀏覽 PV','訪客 UV'],data.plans.map(x=>[esc(PLAN_LABELS[x.plan]||x.plan),num(x.pv),num(x.uv)]));
    $('#ts-online').innerHTML=table(['會員','方案','最後活動','目前頁面','紀錄'],data.online_members.map(x=>[esc(x.display_name||x.email),esc(PLAN_LABELS[x.plan]||x.plan),esc(fmt(x.seen_at)),esc(label(x.page)),'<button data-member="'+esc(x.member_id)+'">使用紀錄</button>']));
    $('#ts-online').querySelectorAll('[data-member]').forEach(b=>b.onclick=()=>detail(b.dataset.member));
  }
  async function detail(id){
    const seq=++detailSeq;$('#ts-detail').textContent='讀取中…';
    const {data,error}=await supabase.rpc('traffic_admin_member',{p_member:id});
    if(seq!==detailSeq)return;
    if(error||!data){$('#ts-detail').textContent='無法取得紀錄';return;}
    $('#ts-detail').innerHTML='<p><strong>'+esc(data.name||data.email)+'</strong>｜'+esc(data.email)+'</p><p>最後登入：'+esc(fmt(data.last_login))+'｜最後活動：'+esc(fmt(data.last_activity))+'｜累計瀏覽：'+num(data.pv)+'</p>'+table(['時間','頁面','方案'],data.recent.map(x=>[esc(fmt(x.viewed_at)),esc(label(x.page)),esc(PLAN_LABELS[x.plan]||x.plan)]));
    $('#ts-member-detail').scrollIntoView({behavior:'smooth'});
  }
  const attach=()=>document.querySelectorAll('#memberTableBody tr[data-id]').forEach(row=>{
    if(row.querySelector('.ts-member-view'))return;
    const b=document.createElement('button');b.type='button';b.className='ts-member-view';b.textContent='使用紀錄';b.onclick=()=>{show(true);detail(row.dataset.id)};row.lastElementChild?.append(b);
  });
  const tbody=$('#memberTableBody');if(tbody){new MutationObserver(attach).observe(tbody,{childList:true,subtree:true});attach()}
  $('#ts-days').onchange=refresh;$('#ts-plan').onchange=refresh;$('#ts-refresh').onclick=refresh;
  $('#ts-csv').onclick=()=>{
    if(!report)return;
    const rows=[['資料類型','項目','瀏覽PV','訪客UV'],...report.daily.map(x=>['每日',x.day,x.pv,x.uv]),...report.ranking.map(x=>['功能',label(x.page),x.pv,x.uv]),...report.plans.map(x=>['方案',PLAN_LABELS[x.plan]||x.plan,x.pv,x.uv])];
    const csv=rows.map(row=>row.map(c=>'"'+String(c).replaceAll('"','""')+'"').join(',')).join('\r\n');
    const url=URL.createObjectURL(new Blob(['\uFEFF'+csv],{type:'text/csv;charset=utf-8'})),a=document.createElement('a');a.href=url;a.download='天書三式_瀏覽統計.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  };
  setInterval(()=>{if(!panel.hidden&&!document.hidden)refresh()},30000);
}
