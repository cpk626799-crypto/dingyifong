// Node local module fixture; no network, no real member data.
const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=process.env.TRAFFIC_ROOT || path.join(__dirname,'../v2');
const fallback=process.env.TRAFFIC_FALLBACK || root;
const read=n=>fs.readFileSync([root,fallback].map(d=>path.join(d,'assets',n)).find(fs.existsSync),'utf8');
const src=read('member-traffic.js'), perm=read('member-permissions.js');
async function run(url,role='member',explicit,blocked=false){
 const calls=[],nodes=new Map(),header={append(el){nodes.set('#'+el.id,el)}};
 let adminInit=0;
 const ctx=vm.createContext({location:{pathname:url},window:{TIANSHU_MEMBER:{profile:{role},canAccessPage:()=>!blocked}},
 document:{hidden:false,querySelector:k=>k==='.system-header'?header:nodes.get(k),createElement:()=>({style:{},setAttribute(){}}),addEventListener(){}},
 crypto:{randomUUID:()=> '00000000-0000-4000-8000-000000000001'},setInterval:()=>1,clearInterval(){},console});
 const client=new vm.SyntheticModule(['supabase'],function(){this.setExport('supabase',{rpc:async(name,args)=>{calls.push([name,args]);return {data:name==='traffic_online_count'?3:null,error:null}},auth:{onAuthStateChange(){}}})},{context:ctx});
 const permissions=new vm.SourceTextModule(perm,{context:ctx});
 const admin=new vm.SyntheticModule(['init'],function(){this.setExport('init',()=>adminInit++)},{context:ctx});await admin.link(()=>{});await admin.evaluate();
 const mod=new vm.SourceTextModule(src,{context:ctx,importModuleDynamically:async()=>admin});
 await mod.link(s=>s.includes('member-permissions')?permissions:client);await mod.evaluate();
 mod.namespace.startTraffic(explicit);
 await new Promise(r=>setImmediate(r));await new Promise(r=>setImmediate(r));
 return {calls,nodes,adminInit,normalize:mod.namespace.trafficPage};
}
(async()=>{
 for(const url of ['/member-tools','/member-tools.html']){
 const r=await run(url);assert.equal(r.calls[0][1].p_page,'member-tools.html');assert.equal(r.nodes.get('#ts-online-count').textContent,'● 在線人數：3 人');
 assert.equal(r.calls.length,2);assert.equal(r.adminInit,0);
 }
 for(const url of ['/admin','/admin.html']){const r=await run(url,'admin');assert.equal(r.calls[0][1].p_page,'admin.html');assert.equal(r.adminInit,1);}
 for(const url of ['/wenchang','/wenchang.html','/xingnian']){const r=await run(url);assert.equal(r.calls[0][1].p_page,url.endsWith('.html')?url.slice(1):url.slice(1)+'.html');}
 for(const url of ['/liunian-rules','/rules.html','/unrecognized'])assert.equal((await run(url,'admin')).calls.length,0);
 assert.equal((await run('/admin','member',undefined,true)).calls.length,0);
 assert.equal((await run('/member-tools','member','member-tools.html')).calls[0][1].p_page,'member-tools.html');
 assert.equal((await run('/member-tools')).normalize('/jishi'),'fourtime.html');
 const guard=read('member-auth.js');assert.match(guard,/startTraffic\(page\)/);
 assert.match(read('admin-traffic.js'),/學員邀請與批次審核/);
 console.log('PASS: extensionless and .html home/admin/query routing, home display, admin import, explanation and unknown route exclusion, denied route, legacy alias, canonical guard handoff.');
})().catch(e=>{console.error(e);process.exit(1)});
