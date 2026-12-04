import fs from 'node:fs';
import assert from 'node:assert/strict';
const base='http://127.0.0.1:8091';
const credentials=JSON.parse(fs.readFileSync('.runtime/test-access.json','utf8'));
const target=await (await fetch('http://127.0.0.1:9225/json/new?about:blank',{method:'PUT'})).json();
const socket=new WebSocket(target.webSocketDebuggerUrl);
await new Promise(resolve=>socket.addEventListener('open',resolve,{once:true}));
let next=0;const pending=new Map(),errors=[];
socket.addEventListener('message',event=>{const data=JSON.parse(event.data);if(data.id){const entry=pending.get(data.id);pending.delete(data.id);data.error?entry.reject(new Error(data.error.message)):entry.resolve(data.result);}else if(data.method==='Runtime.exceptionThrown'){errors.push(data.params.exceptionDetails.exception?.description||data.params.exceptionDetails.text);}});
function call(method,params={}){return new Promise((resolve,reject)=>{const id=++next;pending.set(id,{resolve,reject});socket.send(JSON.stringify({id,method,params}));});}
async function evaluate(expression){const result=await call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(result.exceptionDetails)throw new Error(result.exceptionDetails.exception?.description||result.exceptionDetails.text);return result.result.value;}
await call('Runtime.enable');await call('Page.enable');
await call('Network.enable');
// Start signed out, whatever an earlier suite left in this browser profile.
await call('Network.clearBrowserCookies');
const explorationPosts=[];
socket.addEventListener('message',event=>{const data=JSON.parse(event.data);if(data.method==='Network.requestWillBeSent' && data.params.request.method==='POST' && data.params.request.url.includes('/analytics/exploration.php'))explorationPosts.push(data.params.request.url);});
// Every round the Games page sends, as the raw request body.
const playPosts=[];
socket.addEventListener('message',event=>{const data=JSON.parse(event.data);if(data.method==='Network.requestWillBeSent' && data.params.request.method==='POST' && data.params.request.url.includes('/games/plays.php'))playPosts.push(data.params.request.postData);});
// The HTTP status of every plays.php answer, in order.
const playResponses=[];
socket.addEventListener('message',event=>{const data=JSON.parse(event.data);if(data.method==='Network.responseReceived' && data.params.response.url.includes('/games/plays.php'))playResponses.push(data.params.response.status);});
async function waitFor(expression,timeout=15000){for(let waited=0;waited<timeout;waited+=200){try{if(await evaluate(expression))return true;}catch{/* The page is mid-navigation. */}await new Promise(resolve=>setTimeout(resolve,200));}return false;}
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function navigate(path){
    await call('Page.navigate',{url:base+path});
    for(let i=0;i<60;i++){
        await new Promise(resolve=>setTimeout(resolve,200));
        if(await evaluate(`location.pathname===${JSON.stringify(path.split(/[?#]/)[0])} && document.readyState==='complete'`))break;
    }
    await new Promise(resolve=>setTimeout(resolve,450));
}
// Public landing page: one h1, sequential headings, real routes and the current name only.
await navigate('/index.html');
assert.ok((await evaluate('document.title')).includes('Anthropotomy'),'Landing page title uses the product name');
assert.equal(await evaluate(`document.querySelectorAll('h1').length`),1,'Landing page has one h1');
assert.ok(await evaluate(`(()=>{let last=0;for(const h of document.querySelectorAll('h1,h2,h3,h4,h5,h6')){const level=+h.tagName[1];if(level>last+1)return false;last=level;}return true;})()`),'Landing headings are sequential');
assert.ok(await evaluate(`!/AnatomIQ/i.test(document.body.innerText+[...document.querySelectorAll('[alt],[aria-label],title')].map(e=>(e.getAttribute('alt')||'')+(e.getAttribute('aria-label')||'')+e.textContent).join(' '))`),'No outdated product name on the landing page');
assert.ok(await evaluate(`[...document.querySelectorAll('img')].every(img=>img.hasAttribute('alt'))`),'Every landing image has alt text');
assert.deepEqual(await evaluate(`[...document.querySelectorAll('[data-primary-cta]')].map(a=>a.getAttribute('href'))`),['login.html#register','login.html#register'],'Primary CTAs open registration');
assert.ok(await evaluate(`[...document.querySelectorAll('a[href]')].filter(a=>a.textContent.trim()==='Sign in').every(a=>a.getAttribute('href')==='login.html#login')`),'Sign in links open the login view');
await navigate('/login.html#register');
assert.ok(await evaluate(`!document.getElementById('registerView').hidden && document.getElementById('loginView').hidden`),'Register deep link opens the registration form');
await navigate('/login.html');
await evaluate(`document.getElementById('username').value=${JSON.stringify(credentials.username)};document.getElementById('password').value=${JSON.stringify(credentials.password)};handleLogin();`);
await waitFor(`location.pathname.startsWith('/teacher/') && document.readyState==='complete' && Boolean(document.querySelector('.sidebar-nav .nav-item'))`);
assert.ok((await evaluate('location.pathname')).includes('/teacher/'),'Teacher login redirects');
let checked=0;
for(const page of ['dashboard','students','modules','assessments','games','monitoring','reports','announcements','settings','anatomy']){
    await navigate('/teacher/'+page+'.html');
    assert.ok(!(await evaluate('location.pathname')).includes('login.html'),'Teacher stays authenticated: '+page);
    if(page==='dashboard')assert.ok(await evaluate(`Boolean(document.querySelector('.page-content a[href="anatomy.html"]'))`),'Dashboard links to teacher explorer');
    if(page==='anatomy'){
        assert.ok((await evaluate('document.body.innerText')).includes('No 3D model has been added'),'Missing model has an honest empty state');
        await evaluate(`localStorage.removeItem('anatomy.systemsOpen')`);
        await navigate('/teacher/anatomy.html');
        assert.equal(await evaluate(`document.getElementById('systemsToggle').getAttribute('aria-expanded')`),'true','Systems panel starts open on desktop');
        assert.ok(await evaluate(`document.getElementById('systemsMenu').contains(document.getElementById('systemChips'))&&getComputedStyle(document.getElementById('systemChips')).position!=='absolute'`),'The list sits inside the same panel as its header, not in a dropdown');
        await evaluate(`document.getElementById('anatomyCanvas').dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}))`);
        assert.equal(await evaluate(`document.getElementById('systemsToggle').getAttribute('aria-expanded')`),'true','Clicking the model does not collapse the systems panel');
        await evaluate(`document.getElementById('systemsToggle').click()`);
        await new Promise(resolve=>setTimeout(resolve,400));
        assert.equal(await evaluate(`document.getElementById('systemsToggle').getAttribute('aria-expanded')`),'false','The header collapses the systems panel');
        assert.equal(await evaluate(`document.getElementById('systemChips').inert`),true,'A collapsed list leaves the tab order');
        await navigate('/teacher/anatomy.html');
        assert.equal(await evaluate(`document.getElementById('systemsToggle').getAttribute('aria-expanded')`),'false','The collapsed state is remembered');
        await evaluate(`document.getElementById('systemsToggle').click()`);
        assert.equal(await evaluate(`document.getElementById('systemsToggle').getAttribute('aria-expanded')`),'true','The header expands it again');
        assert.equal(await evaluate(`document.querySelector('[data-action="zoom-in"]').disabled`),true,'Tools disabled without a model');
        // The committed single-piece skeleton, by name: system_model/ can also hold large local-only source models.
        const model='male_human_skeleton_-_zbrush_-_anatomy_study.glb';
        await evaluate(`(async()=>{
            const request=async(path,method,body)=>(await (await fetch('/api/'+path,{method,headers:{'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined})).json());
            const system=(await request('anatomy-content.php','GET')).data[0];system.model_url=${JSON.stringify('/system_model/'+model)};
            await request('anatomy-content.php?id='+system.system_id,'PUT',system);
            await request('anatomy-content.php','POST',{system_name:'Hidden anatomy',system_code:'hidden-anatomy',is_active:false,color_hex:'#123456',structures:[],key_facts:{}});
        })()`);
        await navigate('/teacher/anatomy.html');
        for(let i=0;i<25;i++){if(await evaluate('AnatomyViewer.hasVisibleLayer()'))break;await new Promise(resolve=>setTimeout(resolve,400));}
        assert.ok(await evaluate('AnatomyViewer.hasVisibleLayer()'),'Teacher loads the real GLB');
        assert.equal(await evaluate(`document.querySelectorAll('#systemChips .system-chip').length`),2,'Teacher sees hidden systems');
        assert.equal(await evaluate(`document.querySelector('#systemChips .system-chip[aria-checked="true"]').dataset.system`),'test-system','The system with a model starts switched on');
        assert.match(await evaluate(`document.getElementById('systemsToggle').textContent`),/1 on/,'The systems button counts the systems switched on');
        // The single-piece skeleton has no separately clickable parts; part clicks are checked on the layered model below.
        await evaluate(`AnatomyExplorer.activeSeconds=10;AnatomyExplorer.flushExploration()`);
        assert.deepEqual(explorationPosts,[],'Teacher viewing never posts student exploration progress');
        assert.ok(await evaluate(`Boolean(document.querySelector('#relatedModules a[href*="module_id="]'))`),'Related module comes from database');
        assert.equal(await evaluate(`document.querySelector('[data-action="zoom-in"]').disabled`),false);
        await evaluate(`(()=>{const e=document.getElementById('explorer');e.requestFullscreen=undefined;e.webkitRequestFullscreen=undefined;document.querySelector('[data-action="fullscreen"]').click();})()`);
        await new Promise(resolve=>setTimeout(resolve,300));
        assert.ok(await evaluate(`(()=>{const r=document.getElementById('explorer').getBoundingClientRect();return r.top===0&&Math.abs(r.width-innerWidth)<=1&&Math.abs(r.height-innerHeight)<=1;})()`),'Fullscreen covers navigation');
        assert.equal(await evaluate(`document.querySelector('[data-action="fullscreen"]').getAttribute('aria-label')`),'Exit fullscreen');
        await call('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
        await new Promise(resolve=>setTimeout(resolve,300));
        assert.equal(await evaluate(`document.getElementById('explorer').classList.contains('is-pseudo-fullscreen')`),false,'Escape exits fullscreen');
        // A structure chip mapped to a part of a layered model shows the structure, even when the part's own system code differs.
        const editStructures=async layered=>evaluate(`(async()=>{
            const request=async(path,method,body)=>(await (await fetch('/api/'+path,{method,headers:{'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined})).json());
            const system=(await request('anatomy-content.php','GET')).data.find(s=>s.system_code==='test-system');
            system.model_url=${JSON.stringify('/system_model/'+model)};
            system.structures=system.structures.filter(s=>s.name!=='Mapped bone');
            if(${layered}){system.model_url='/system_model/layers/skeletal.glb';system.structures.push({name:'Mapped bone',desc:'A real part from the layered skeleton.',mesh_name:'za_femur_l'});}
            await request('anatomy-content.php?id='+system.system_id,'PUT',system);
        })()`);
        const setModel=(code,url)=>evaluate(`(async()=>{
            const request=async(path,method,body)=>(await (await fetch('/api/'+path,{method,headers:{'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined})).json());
            const system=(await request('anatomy-content.php','GET')).data.find(s=>s.system_code===${JSON.stringify(code)});
            system.model_url=${JSON.stringify(url)};
            await request('anatomy-content.php?id='+system.system_id,'PUT',system);
        })()`);
        const waitFor=async expression=>{for(let i=0;i<40;i++){if(await evaluate(expression))return;await new Promise(resolve=>setTimeout(resolve,250));}};
        const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
        await editStructures(true);
        await evaluate(`localStorage.setItem('anatomy.panelOpen','1')`);
        await navigate('/teacher/anatomy.html');
        await waitFor(`AnatomyViewer.layerState('test-system')?.status==='ready'`);
        assert.ok(await evaluate(`AnatomyViewer.renderer.outputEncoding===THREE.sRGBEncoding&&AnatomyViewer.renderer.toneMapping===THREE.ACESFilmicToneMapping&&!!AnatomyViewer.scene.environment`),'Realistic renderer: sRGB output, filmic tone mapping and environment lighting');
        assert.ok(await evaluate(`(()=>{const part=AnatomyViewer.layerState('test-system').parts.get('za_femur_l');let mesh=part.isMesh?part:null;if(!mesh)part.traverse(o=>{if(!mesh&&o.isMesh)mesh=o;});const bone=[].concat(mesh.userData.baseMaterial)[0];return bone.roughness===AnatomyLayersCore.TISSUE.bone.roughness&&'#'+bone.color.clone().convertLinearToSRGB().getHexString()===AnatomyLayersCore.TISSUE.bone.color;})()`),'The femur is coloured and finished like bone');
        assert.equal(await evaluate(`(()=>{let glowing=0;AnatomyViewer.layerState('test-system').root.traverse(o=>{if(o.isMesh)[].concat(o.userData.baseMaterial).forEach(m=>{if(m.emissive&&m.emissive.getHex()!==0)glowing++;});});return glowing;})()`),0,'No part glows: Z-Anatomy emissive white is removed');
        await evaluate(`AnatomyExplorer.selectPart(AnatomyViewer.layerState('test-system').parts.get('za_femur_l'))`);
        await new Promise(resolve=>setTimeout(resolve,300));
        assert.equal(await evaluate('AnatomyViewer.focusedPart?.userData.part_id'),'za_femur_l','Clicking a part highlights it');
        for(let i=0;i<40&&!(await evaluate(`document.getElementById('selectedPartTitle').textContent==='Mapped bone'`));i++)await new Promise(resolve=>setTimeout(resolve,250));
        assert.ok(await evaluate(`document.getElementById('selectedPartTitle').textContent==='Mapped bone'`),'Card shows the clicked structure by its mapped name');
        await sleep(1000);
        const partScreen=`(()=>{const p=AnatomyViewer.focusedPart;const c=new THREE.Box3().setFromObject(p).getCenter(new THREE.Vector3()).project(AnatomyViewer.camera);const e=document.getElementById('explorer').getBoundingClientRect();const panel=document.getElementById('infoPanel').getBoundingClientRect();return {x:(c.x+1)/2*e.width,y:(1-c.y)/2*e.height,panelLeft:panel.left-e.left,sheetTop:panel.top-e.top};})()`;
        const wide=await evaluate(partScreen);
        assert.ok(Math.abs(wide.x-wide.panelLeft/2)<24,'A selected part is centred in the area the panel leaves visible: '+JSON.stringify(wide));
        await evaluate(`window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`);
        await sleep(300);
        assert.ok(await evaluate(`!AnatomyViewer.focusedPart&&document.getElementById('selectedPart').hidden`),'Escape returns to the full body and closes the name card');
        await evaluate(`(()=>{const parts=[...AnatomyViewer.layerState('test-system').parts.values()];const radius=p=>new THREE.Box3().setFromObject(p).getBoundingSphere(new THREE.Sphere()).radius;window.__small=parts.reduce((a,b)=>radius(a)<=radius(b)?a:b);AnatomyViewer.focusPart(window.__small);})()`);
        await sleep(1100);
        assert.ok(await evaluate(`(()=>{const s=new THREE.Box3().setFromObject(window.__small).getBoundingSphere(new THREE.Sphere());const fit=AnatomyLayersCore.fitDistance(s.radius,AnatomyViewer.camera.fov,AnatomyViewer.camera.aspect);const d=AnatomyViewer.camera.position.distanceTo(AnatomyViewer.controls.target);return Math.abs(d-fit)/fit<0.05;})()`),'The smallest part is framed at its fit distance, not the model-wide minimum');
        await call('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
        await sleep(1200);
        const phone=await evaluate(partScreen);
        assert.ok(phone.y<phone.sheetTop,'On phones the selected part stays above the open sheet: '+JSON.stringify(phone));
        await call('Emulation.setDeviceMetricsOverride',{width:812,height:375,deviceScaleFactor:1,mobile:true});
        await sleep(600);
        assert.ok(await evaluate(`(()=>{const e=document.getElementById('explorer').getBoundingClientRect(),c=document.getElementById('systemsToggle').getBoundingClientRect();return [...document.querySelectorAll('.toolbar .tool-btn')].every(b=>{const r=b.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2;return r.top>=e.top&&r.bottom<=e.bottom&&!(x>=c.left&&x<=c.right&&y>=c.top&&y<=c.bottom)&&b.contains(document.elementFromPoint(x,y));});})()`),'Every toolbar button is reachable on a landscape phone');
        await call('Emulation.clearDeviceMetricsOverride');
        await sleep(500);
        await setModel('hidden-anatomy','/system_model/layers/urinary.glb');
        await navigate('/teacher/anatomy.html');
        await waitFor(`AnatomyViewer.layerState('test-system')?.status==='ready'`);
        await evaluate(`(()=>{const c=document.querySelector('.system-chip[data-system="hidden-anatomy"]');c.click();c.click();c.click();})()`);
        await waitFor(`AnatomyViewer.layerState('hidden-anatomy')?.status==='ready'`);
        await sleep(1500);
        assert.equal(await evaluate(`document.querySelector('.system-chip[data-system="test-system"]').getAttribute('aria-checked')`),'true','Other systems stay on after a chip is toggled off and on during its download');
        assert.equal(await evaluate('AnatomyViewer.world.children.length'),2,'Both layers are in the scene once');
        await editStructures(false);
        await navigate('/teacher/anatomy.html');
        await waitFor('AnatomyViewer.hasVisibleLayer()');
        await evaluate(`document.querySelector('.system-chip[data-system="hidden-anatomy"]').click()`);
        await waitFor(`AnatomyViewer.layerState('hidden-anatomy')?.status==='ready'`);
        await sleep(500);
        assert.ok(await evaluate(`new THREE.Box3().setFromObject(AnatomyViewer.layerState('hidden-anatomy').root).containsPoint(AnatomyViewer.controls.target)`),'Switching from a non-layered model frames the layered one');
        await setModel('hidden-anatomy','/system_model/layers/missing-file.glb');
        await navigate('/teacher/anatomy.html?system=hidden-anatomy');
        await waitFor(`!document.querySelector('.viewer__retry').hidden`);
        await evaluate(`document.querySelector('.viewer__retry').focus();document.querySelector('.viewer__retry').click()`);
        await sleep(1500);
        assert.ok(await evaluate('document.activeElement!==document.body&&document.activeElement.getClientRects().length>0'),'Retry keeps keyboard focus in the viewer');
        await setModel('hidden-anatomy','');
        await navigate('/teacher/anatomy.html');
        await call('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
        assert.ok(await evaluate('document.documentElement.scrollWidth <= innerWidth+1'),'Teacher explorer fits mobile');
        await call('Emulation.clearDeviceMetricsOverride');
        const shot=await call('Page.captureScreenshot',{format:'png'});fs.writeFileSync('.runtime/teacher-anatomy.png',Buffer.from(shot.data,'base64'));
        // The fixture teacher is the superadmin when database/migrate.php promoted it (the first teacher, no superadmin yet).
        const staffRole=await evaluate(`Auth.getUser().role`);
        await navigate('/teacher/anatomy.html?preview=student&system=hidden-anatomy');
        assert.equal(await evaluate(`document.querySelectorAll('#systemChips .system-chip').length`),1,'Student preview excludes hidden systems');
        assert.equal(await evaluate('AnatomyExplorer.contextSystem.id'),'test-system','Hidden requested system falls back to visible content');
        assert.ok(staffRole!=='student'&&await evaluate(`Auth.getUser().role`)===staffRole,'Preview preserves the staff session');
    }
    if(page==='students'){
        assert.ok((await evaluate(`document.getElementById('studentListTbody').innerText`)).includes('Test Student'),'Student table loaded');
        // The stat tiles count up (portal-motion.js), so compare once the count has settled.
        assert.ok(await waitFor(`document.getElementById('studentCountBadge').textContent===document.getElementById('statTotal').textContent`),'Sidebar count matches loaded records');
        await evaluate(`document.getElementById('studentCountBadge').remove();loadStudents()`);
        assert.ok((await evaluate(`document.getElementById('studentListTbody').innerText`)).includes('Test Student'),'Missing optional sidebar badge cannot break the student table');
        await evaluate(`(async()=>{openModal('addStudentModal');const values={addFullName:'Browser Created Student',addSchoolId:'100000000002',addUsername:'browser-student',addPassword:'browser-password-123',addSection:'Rizal',addSchoolYear:'Browser Year'};Object.entries(values).forEach(([id,value])=>document.getElementById(id).value=value);await handleAddStudent({preventDefault(){}});})()`);
        await new Promise(resolve=>setTimeout(resolve,350));
        assert.ok((await evaluate('document.body.innerText')).includes('Browser Created Student'),'Student form saves and reloads the database roster');
    }
    if(page==='games'){
        // Teacher Games page: two tabs, Leaderboard (all games or one game) and Badges. Names and badge titles stay text.
        const api=path=>evaluate(`fetch('/api/${path}').then(r=>r.json()).then(r=>r.data)`);
        const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
        const shown=id=>`getComputedStyle(document.getElementById('${id}')).display!=='none'`;
        const pick=(id,value)=>evaluate(`(()=>{const s=document.getElementById('${id}');s.value=${JSON.stringify(value)};s.dispatchEvent(new Event('change',{bubbles:true}));})()`);
        const boardRows=`[...document.querySelectorAll('#boardRows tr')].map(r=>[r.querySelector('.tg-rank').textContent,r.querySelector('.tg-board-name').textContent,r.querySelector('.tg-board-value').textContent])`;
        assert.deepEqual(await evaluate(`[...document.querySelectorAll('#gamesTabs [role="tab"]')].map(t=>[t.textContent.trim(),t.getAttribute('aria-selected')])`),[['Leaderboard','true'],['Badges','false'],['Cases','false']],'Three tabs, Leaderboard, Badges and Cases, with Leaderboard selected');
        assert.ok(await evaluate(`[...document.querySelectorAll('#gamesTabs [role="tab"]')].every(t=>{const p=document.getElementById(t.getAttribute('aria-controls'));return p&&p.getAttribute('role')==='tabpanel'&&p.getAttribute('aria-labelledby')===t.id&&p.hidden===(t.getAttribute('aria-selected')!=='true');})`),'Each tab controls its own panel, and only the selected panel shows');
        assert.equal(await evaluate(`document.querySelectorAll('#panel-sets,#panel-missed,#setModal,#setRows,#missedRows').length`),0,'The game sets and most-missed panels are gone');
        await evaluate(`document.getElementById('tab-leaderboard').focus()`);
        await call('Input.dispatchKeyEvent',{type:'keyDown',key:'ArrowRight',code:'ArrowRight',windowsVirtualKeyCode:39});
        assert.ok(await evaluate(`document.activeElement.id==='tab-badges'&&document.getElementById('tab-badges').getAttribute('aria-selected')==='true'&&!document.getElementById('panel-badges').hidden`),'Arrow keys move between tabs');
        await evaluate(`document.getElementById('tab-leaderboard').click()`);
        assert.deepEqual(await evaluate(`[...document.querySelectorAll('a.tg-try')].map(a=>[a.textContent.trim(),a.getAttribute('href')])`),[['Try Germ Smash','../student/play.html?game=germ-smash'],['Try Cell Runner','../student/play.html?game=cell-runner'],['Try Neuron Link','../student/play.html?game=neuron-link'],['Try Barangay Doc','../student/play.html?game=barangay-doc']],'A Try link for each game opens it on the play page');
        // The leaderboard: a section and a game filter. All games is the points board; one game ranks weekly best scores.
        const sections=['Rizal','Bonifacio','Mabini','Luna'];
        assert.deepEqual(await evaluate(`[...document.getElementById('boardSection').options].map(o=>o.value)`),sections,'The section picker lists the 4 sections');
        assert.deepEqual(await evaluate(`[...document.getElementById('boardGame').options].map(o=>[o.value,o.textContent])`),[['all','All games'],['germ-smash','Germ Smash'],['cell-runner','Cell Runner'],['neuron-link','Neuron Link'],['barangay-doc','Barangay Doc']],'The game filter offers All games and each game');
        assert.equal(await evaluate(`document.getElementById('boardSection').value+'/'+document.getElementById('boardGame').value`),'Rizal/all','The board starts on the first section and All games');
        const board=(await api('games/leaderboard.php?section=Rizal')).top;
        assert.ok(board.length>0,'The fixture has points in Rizal this week');
        assert.ok(await waitFor(`document.querySelectorAll('#boardRows tr').length===${board.length}`),'The points board loads for the chosen section');
        assert.deepEqual(await evaluate(boardRows),board.map(r=>['#'+r.rank,r.full_name,`${r.points.toLocaleString('en-PH')} pts`]),'The points board keeps the server order, names as text');
        assert.equal(await evaluate(`document.getElementById('boardValueHead').textContent`),'Points','All games shows points');
        const other=(await api('games/leaderboard.php?section=Bonifacio')).top.map(r=>r.full_name);
        await pick('boardSection','Bonifacio');
        assert.ok(await waitFor(`JSON.stringify([...document.querySelectorAll('#boardRows .tg-board-name')].map(e=>e.textContent))===${JSON.stringify(JSON.stringify(other))}`),'Changing the section reloads the board');
        await pick('boardSection','Rizal');
        const gameBoard=(await api('games/leaderboard.php?game=germ-smash&section=Rizal')).top;
        assert.ok(gameBoard.length>0,'The fixture has Germ Smash scores in Rizal this week');
        await pick('boardGame','germ-smash');
        assert.ok(await waitFor(`document.getElementById('boardValueHead').textContent==='Best score'&&JSON.stringify(${boardRows})===${JSON.stringify(JSON.stringify(gameBoard.map(r=>['#'+r.rank,r.full_name,r.score.toLocaleString('en-PH')])))}`),'The Germ Smash filter shows each student\'s best score this week, in order');
        const lunaGame=(await api('games/leaderboard.php?game=germ-smash&section=Luna')).top;
        await pick('boardSection','Luna');
        assert.ok(await waitFor(`JSON.stringify([...document.querySelectorAll('#boardRows .tg-board-name')].map(e=>e.textContent))===${JSON.stringify(JSON.stringify(lunaGame.map(r=>r.full_name)))}`),'The game filter stays on while the section changes');
        await pick('boardSection','Mabini');
        assert.ok(await waitFor(`${shown('boardEmpty')}&&document.getElementById('boardEmptyTitle').textContent==='No scores yet this week'`),'A section without scores says so');
        await pick('boardSection','Rizal');
        await pick('boardGame','all');
        assert.ok(await waitFor(`document.getElementById('boardValueHead').textContent==='Points'&&document.querySelectorAll('#boardRows tr').length===${board.length}`),'All games brings the points board back');
        // Badges: the updated goals; retired quiz goals are hidden; built-ins can be turned off but not deleted.
        await evaluate(`document.getElementById('tab-badges').click()`);
        assert.ok(await waitFor(`document.querySelectorAll('#badgeRows tr.is-builtin').length===12`),'The badges list shows the 12 built-in badges that still have a goal');
        assert.ok(await evaluate(`![...document.querySelectorAll('#badgeRows .tg-badge-title')].some(e=>['Flawless','Explorer','Globetrotter'].includes(e.textContent))`),'Badges whose goal was retired are hidden');
        assert.ok(await evaluate(`[...document.querySelectorAll('#badgeRows tr.is-builtin')].every(r=>!r.querySelector('[data-action="delete"]')&&r.querySelector('[data-action="toggle"]'))`),'Built-in badges can be turned off but not deleted');
        assert.deepEqual(await evaluate(`[...document.querySelectorAll('#badgeMetric option')].map(o=>o.value)`),['study_days_total','total_time_hours','avg_quiz_score','quizzes_taken','quizzes_passed','systems_explored','games_played','best_game_streak','total_points','games_variety','cases_closed'],'The goal list is the server\'s badge metrics');
        assert.equal(await evaluate(`document.querySelector('#badgeMetric option[value="games_variety"]').textContent`),'Different games played','games_variety reads Different games played');
        await evaluate(`document.getElementById('newBadgeBtn').click()`);
        assert.ok(await evaluate(`${shown('badgeModal')}&&document.getElementById('badgeModal').contains(document.activeElement)`),'Add badge opens its dialog with focus inside it');
        assert.deepEqual(await evaluate(`[...document.querySelectorAll('input[name="badgeIcon"]')].map(i=>i.value)`),['game-controller','trophy','check-circle','target','flag','medal'],'The icon picker offers only the six badge icons');
        await evaluate(`(()=>{document.getElementById('badgeTitle').value='<i>Teacher badge</i>';document.getElementById('badgeMetric').value='games_variety';document.getElementById('badgeThreshold').value='2';document.querySelector('input[name="badgeIcon"][value="flag"]').click();document.getElementById('badgeSave').click();})()`);
        const badgeRow=`[...document.querySelectorAll('#badgeRows tr[data-badge-id]')].find(r=>r.querySelector('.tg-badge-title').textContent==='<i>Teacher badge</i>')`;
        assert.ok(await waitFor(`!(${shown('badgeModal')})&&Boolean(${badgeRow})`),'The new badge appears in the list');
        assert.ok(await evaluate(`${badgeRow}.querySelector('use').getAttribute('href').endsWith('#flag')&&!${badgeRow}.querySelector('i')&&${badgeRow}.textContent.includes('Different games played: 2')&&Boolean(${badgeRow}.querySelector('[data-action="delete"]'))`),'It shows its icon, goal and title as text, and can be deleted');
        const made=(await api('achievements.php')).find(b=>b.title==='<i>Teacher badge</i>');
        assert.ok(made&&made.icon==='flag'&&made.metric==='games_variety'&&Number(made.threshold)===2,'The badge is saved with its metric, target and icon');
        // Phones: both tabs and the badge editor fit 375px.
        await call('Emulation.setDeviceMetricsOverride',{width:375,height:812,deviceScaleFactor:1,mobile:true});
        for(const tab of ['leaderboard','badges']){
            await evaluate(`document.getElementById('tab-${tab}').click()`);
            await wait(250);
            assert.ok(await evaluate('document.documentElement.scrollWidth<=innerWidth+1'),'The '+tab+' tab fits a 375px phone');
        }
        await evaluate(`document.getElementById('newBadgeBtn').click()`);
        await wait(250);
        assert.ok(await evaluate(`document.documentElement.scrollWidth<=innerWidth+1&&document.querySelector('#badgeModal .modal-box').getBoundingClientRect().right<=innerWidth`),'The badge editor fits a 375px phone');
        await evaluate(`document.querySelector('#badgeModal .modal-close').click()`);
        await call('Emulation.clearDeviceMetricsOverride');
        await wait(250);
    }
    checked++;
}
// Germ Smash preview: Try Germ Smash opens the game for a teacher, High scores picks a section, and a full Easy
// round keeps the tag up and posts nothing.
const gameErrorsBefore=errors.length;
{
    const postsBeforePreview=playPosts.length;
    const board=(section)=>evaluate(`fetch('/api/games/leaderboard.php?game=germ-smash&section=${section}').then(r=>r.json()).then(r=>r.data.top.map(t=>['#'+t.rank,t.full_name,t.score.toLocaleString('en-US')]))`);
    const listed=`[...document.querySelectorAll('#scoresList li')].map(li=>[li.querySelector('.rank-pos').textContent,li.querySelector('.rank-name').textContent,li.querySelector('.rank-score').textContent])`;
    await navigate('/teacher/games.html');
    await evaluate(`document.querySelector('a.tg-try[href$="game=germ-smash"]').click()`);
    assert.ok(await waitFor(`location.pathname==='/student/play.html'&&location.search==='?game=germ-smash'&&!document.getElementById('s-tap').hidden`),'Try Germ Smash opens the game on the play page');
    const tagShown=`(()=>{const tag=document.getElementById('previewTag');return !tag.hidden&&tag.textContent.trim()==="Preview: scores aren't saved"&&tag.getBoundingClientRect().width>0;})()`;
    assert.ok(await evaluate(tagShown),'A teacher sees the "Preview: scores aren\'t saved" tag');
    await navigate('/student/play.html?game=germ-smash&seed=2');
    assert.ok(await waitFor(`window.__gameDebug?.screen==='tap'`),'Germ Smash opens for a teacher');
    assert.ok(await evaluate(tagShown),'The preview tag shows with a seed too');
    await evaluate(`document.getElementById('tapStart').click();document.querySelector('#s-menu [data-action="scores"]').click()`);
    assert.ok(await waitFor(`window.__gameDebug.screen==='scores'`),'High scores opens in preview');
    const rizal=await board('Rizal');
    assert.ok(rizal.length>0,'The fixture has Germ Smash scores in Rizal');
    assert.ok(await waitFor(`!document.getElementById('scoresSectionRow').hidden&&document.getElementById('scoresSection').value==='Rizal'&&JSON.stringify(${listed})===${JSON.stringify(JSON.stringify(rizal))}`),'Preview High scores starts on Rizal and lists its weekly best scores');
    assert.deepEqual(await evaluate(`[...document.getElementById('scoresSection').options].map(o=>o.value)`),['Rizal','Bonifacio','Mabini','Luna'],'The section picker lists the 4 sections');
    assert.ok(await evaluate(`document.getElementById('scoresBest').hidden&&document.getElementById('scoresYou').hidden&&!document.querySelector('#scoresList li.is-me')`),'A teacher has no best or rank of their own');
    const luna=await board('Luna');
    await evaluate(`(()=>{const s=document.getElementById('scoresSection');s.value='Luna';s.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    assert.ok(await waitFor(`JSON.stringify(${listed})===${JSON.stringify(JSON.stringify(luna))}`),'Picking a section loads its board');
    await evaluate(`document.querySelector('#s-scores .back').click()`);
    await evaluate(`document.querySelector('#s-menu [data-action="new"]').click()`);
    await evaluate(`document.querySelector('[data-level="easy"]').click();document.getElementById('startRound').click()`);
    assert.ok(await waitFor(`window.__gameDebug.screen==='playing'`,8000),'The teacher preview round starts');
    assert.ok(await evaluate(tagShown),'The preview tag stays visible during the round');
    assert.ok(await waitFor(`window.__gameDebug.screen==='over'`,75000),'The teacher preview round reaches game over');
    assert.ok(await evaluate(tagShown),'The preview tag is still visible at game over');
    assert.equal(await evaluate(`document.getElementById('saveStatus').textContent.trim()`),"Preview: scores aren't saved",'Game over in preview says the score is not saved');
    assert.equal(await evaluate(`document.getElementById('retrySave').hidden`),true,'Preview offers no Retry');
    await pause(500);
    assert.equal(playPosts.length,postsBeforePreview,'A teacher preview round posts nothing');
    await evaluate(`document.getElementById('overExit').click()`);
    assert.ok(await waitFor(`location.pathname==='/teacher/games.html'`),'Exit takes a teacher back to the teacher Games page');
}
// Prepare the existing isolated fixture for student browser checks.
const studentPassword='browser-test-'+Date.now();
const browserQuiz=await evaluate(`(async()=>{
const request=async(path,method='GET',body)=>{const r=await fetch('/api/'+path,{method,headers:body?{'Content-Type':'application/json'}:{},body:body?JSON.stringify(body):undefined});return r.json();};
const roster=await request('students.php');const student=roster.data.students.find(s=>s.username==='fixture-student');
await request('students.php?id='+student.user_id,'PUT',{is_active:true});
await request('auth/reset-password.php','POST',{action:'teacher_reset',student_id:student.user_id,new_password:${JSON.stringify(studentPassword)}});
// The committed layered skeleton, by name, so students can click its parts (system_model/ can also hold local-only models).
const systems=await request('anatomy-content.php');const system=systems.data[0];system.model_url='/system_model/layers/skeletal.glb';
await request('anatomy-content.php?id='+system.system_id,'PUT',system);
const quiz=await request('assessments.php','POST',{title:'Browser Quiz',system_id:system.system_id,status:'active',time_limit_mins:5,max_attempts:2,passing_score:75});
await request('questions.php','POST',{assessment_id:quiz.data.assessment_id,question_type:'identification',question_text:'Type the browser term',hotspot_data:{target_label:'BrowserTerm'},points:1});
await Auth.logout();
return quiz.data.assessment_id;
})()`);
await new Promise(resolve=>setTimeout(resolve,700));
await evaluate(`document.getElementById('username').value='fixture-student';document.getElementById('password').value=${JSON.stringify(studentPassword)};handleLogin();`);
await waitFor(`location.pathname.startsWith('/student/') && document.readyState==='complete' && Boolean(document.querySelector('.sidebar-nav .nav-item'))`);
// A teacher badge whose title is HTML, earned by the student's next saved round. It is added through the teacher's own session.
const teacherApi=(()=>{let cookie='';return async(path,method='GET',body)=>{const response=await fetch(base+'/api/'+path,{method,headers:{...(cookie?{Cookie:cookie}:{}),...(body===undefined?{}:{'Content-Type':'application/json'})},body:body===undefined?undefined:JSON.stringify(body)});const received=response.headers.getSetCookie();if(received.length)cookie=received.map(c=>c.split(';')[0]).join('; ');return response.json();};})();
assert.ok((await teacherApi('auth/login.php','POST',credentials)).success,'Teacher signs in to add a badge');
const gamesPlayed=await evaluate(`fetch('/api/games/badges.php').then(r=>r.json()).then(r=>r.data.find(b=>b.metric==='games_played').value)`);
assert.ok((await teacherApi('achievements.php','POST',{title:'<i>Browser badge</i>',metric:'games_played',threshold:gamesPlayed+1,icon:'trophy'})).success,'Add a badge the next round earns');
const fmt=n=>Number(n).toLocaleString('en-US');
const text=id=>evaluate(`document.getElementById('${id}').textContent.trim()`);
const gameBoard=()=>evaluate(`fetch('/api/games/leaderboard.php?game=germ-smash').then(r=>r.json()).then(r=>r.data)`);
const myId=Number(await evaluate('Auth.getUser().user_id'));
const roundScores=[];
let startBest=0;
// plays.php can be held (answered later) or failed through CDP Fetch interception.
let intercept=null;const held=[];
socket.addEventListener('message',event=>{const data=JSON.parse(event.data);if(data.method!=='Fetch.requestPaused')return;if(intercept==='fail')call('Fetch.failRequest',{requestId:data.params.requestId,errorReason:'InternetDisconnected'}).catch(()=>{});else held.push(data.params.requestId);});
const interceptPlays=async mode=>{intercept=mode;await call('Fetch.enable',{patterns:[{urlPattern:'*/api/games/plays.php*'}]});};
const stopIntercepting=async()=>{intercept=null;await call('Fetch.disable');};
// Germ Smash on its own page. ?seed= makes the round reproducible and exposes window.__gameDebug.
{
    const screen=()=>evaluate(`window.__gameDebug?.screen`);
    const onScreen=name=>waitFor(`window.__gameDebug?.screen===${JSON.stringify(name)}`);
    // Enter needs its text ('\r') for the browser to press the focused button, as a real key would.
    const press=(key,code,keyCode)=>call('Input.dispatchKeyEvent',{type:'keyDown',key,code,windowsVirtualKeyCode:keyCode,...(key==='Enter'?{text:'\r'}:{})}).then(()=>call('Input.dispatchKeyEvent',{type:'keyUp',key,code,windowsVirtualKeyCode:keyCode}));
    const tap=async(x,y)=>{for(const type of ['mousePressed','mouseReleased'])await call('Input.dispatchMouseEvent',{type,x,y,button:'left',clickCount:1});};
    const focused=()=>evaluate('document.activeElement.textContent.trim()');
    const visibleButtons=id=>evaluate(`[...document.querySelectorAll('#${id} button')].filter(b=>b.getClientRects().length).map(b=>b.textContent.trim())`);
    const seconds=text=>{const [m,s]=text.split(':').map(Number);return m*60+s;};
    // Taps a fully risen germ through the real page (CDP mouse events at poreCenter) until the score goes up.
    const smashGerm=async()=>{
        for(let tries=0;tries<20;tries++){
            const target=await evaluate(`(()=>{const d=window.__gameDebug;const i=d.state.pores.findIndex(p=>p.kind==='germ'&&p.age>0.2&&p.upFor-p.age>0.45);return i<0?null:{i,score:d.state.score,...d.poreCenter(i)};})()`);
            if(target){await tap(target.x,target.y);if(await waitFor(`window.__gameDebug.state.score>${target.score}`,1000))return true;}
            await pause(150);
        }
        return false;
    };
    // Taps every risen germ until the round ends, leaving the friendly bacteria alone.
    const smashUntilOver=async()=>{
        for(const deadline=Date.now()+80000;Date.now()<deadline;){
            const target=await evaluate(`(()=>{const d=window.__gameDebug;if(d.screen!=='playing')return {screen:d.screen};const i=d.state.pores.findIndex(p=>(p.kind==='germ'||p.kind==='tough')&&p.age>0.18&&p.upFor-p.age>0.22);return i<0?{screen:d.screen}:{screen:d.screen,...d.poreCenter(i)};})()`);
            if(target.screen==='over')return true;
            if(target.x===undefined)await pause(40);else await tap(target.x,target.y);
        }
        return false;
    };
    const setHidden=hidden=>evaluate(hidden?`Object.defineProperty(document,'visibilityState',{configurable:true,get:()=>'hidden'});Object.defineProperty(document,'hidden',{configurable:true,get:()=>true});document.dispatchEvent(new Event('visibilitychange'))`:`delete document.visibilityState;delete document.hidden;document.dispatchEvent(new Event('visibilitychange'))`);
    const listed=`[...document.querySelectorAll('#scoresList li')].map(li=>[li.querySelector('.rank-pos').textContent,li.querySelector('.rank-name').textContent,li.querySelector('.rank-score').textContent,li.classList.contains('is-me')])`;
    // High scores: the two best tiles, this week's top ten in the section, and the board rule (the student's own
    // row is highlighted when listed; otherwise one "You: #rank · score" line under the list).
    const checkScores=async label=>{
        const data=await gameBoard();
        assert.ok(await waitFor(`document.getElementById('scoresStatus').hidden&&document.querySelectorAll('#scoresList li').length===${data.top.length}`),label+': High scores lists this week\'s top scores');
        assert.deepEqual(await evaluate(listed),data.top.map(r=>['#'+r.rank,r.full_name,fmt(r.score),Number(r.user_id)===myId]),label+': in order, names as text, only the student\'s own row highlighted');
        assert.deepEqual([await text('scoresAllTime'),await text('scoresWeek')],[fmt(data.best.all_time),data.best.week===null?'–':fmt(data.best.week)],label+': the all-time and this week\'s best');
        const listedMe=data.top.some(r=>Number(r.user_id)===myId);
        assert.equal(await evaluate(`document.getElementById('scoresYou').hidden`),listedMe||!data.me,label+': a You line only when the student is ranked outside the list');
        if(!listedMe&&data.me)assert.equal(await text('scoresYou'),`You: #${data.me.rank} · ${fmt(data.me.score)}`,label+': the You line');
        return data;
    };
    intercept='fail';await call('Fetch.enable',{patterns:[{urlPattern:'*/assets/games/germ-smash/pop.*'}]});
    await navigate('/student/play.html?game=germ-smash&seed=1');
    assert.ok(await onScreen('tap'),'A sound that fails to load does not stop the game from loading');
    assert.ok(!(await evaluate(`window.__gameDebug.sounds.includes('pop')`)),'The sound that failed is simply missing');
    await stopIntercepting();
    await navigate('/student/play.html?game=germ-smash&seed=1');
    assert.ok(!(await evaluate('location.pathname')).includes('login.html'),'A student can open the play page');
    assert.ok(await onScreen('tap'),'The loading screen gives way to Tap to start');
    assert.ok(await evaluate(`document.getElementById('s-loading').hidden&&document.querySelector('#s-loading [role="progressbar"]').getAttribute('aria-valuenow')==='100'`),'Loading filled its progress bar and closed');
    await evaluate(`document.getElementById('tapStart').click()`);
    assert.ok(await onScreen('menu'),'Tap to start opens the menu');
    assert.deepEqual(await evaluate(`window.__gameDebug.sounds.slice().sort()`),['beep','buzz','chime','gameover','pop','thud','tick'],'Every Germ Smash sound loads and decodes');
    assert.ok(await evaluate(`document.getElementById('musicRow').hidden&&document.getElementById('musicVolumeRow').hidden`),'A game without music hides the Music setting');
    assert.equal(await evaluate(`document.getElementById('setSfx').click();document.getElementById('muteBtn').getAttribute('aria-pressed')`),'true','Without music, turning sound effects off shows the game as muted');
    await evaluate(`document.getElementById('setSfx').click()`);
    const startBoard=await gameBoard();
    startBest=startBoard.best.all_time;
    assert.ok(startBest>0,'The fixture student has a saved best');
    assert.ok(await waitFor(`!document.getElementById('menuBestRow').hidden&&document.getElementById('menuBest').textContent===${JSON.stringify(fmt(startBoard.best.all_time))}`),'The menu shows the saved best score from the server');
    assert.deepEqual(await visibleButtons('s-menu'),['New game','How to play','Settings','High scores','Exit to Games'],'The menu shows its five buttons');
    assert.equal(await focused(),'New game','Focus starts on New game');
    await press('ArrowDown','ArrowDown',40);
    assert.equal(await focused(),'How to play','Arrow Down moves through the menu');
    await press('Enter','Enter',13);
    assert.ok(await onScreen('how'),'Enter opens How to play');
    assert.ok(await evaluate(`document.querySelectorAll('#s-how .steps li').length>=3&&[...document.querySelectorAll('#s-how .steps use')].every(u=>/interface\\.svg\\?v=[^#]+#[a-z-]+$/.test(u.getAttribute('href')))`),'How to play lists its steps with sprite icons');
    assert.ok(await evaluate(`(()=>{const t=document.querySelector('#s-how .keys').textContent;return ['7','Q','V','1'].every(k=>t.includes(k));})()`),'How to play shows the keys for every grid');
    await evaluate(`document.querySelector('#s-how .back').click()`);
    assert.ok(await onScreen('menu'),'Back returns to the menu');
    assert.equal(await focused(),'How to play','Focus returns to the button that opened the screen');
    await evaluate(`document.querySelector('#s-menu [data-action="scores"]').click()`);
    assert.ok(await onScreen('scores'),'High scores opens');
    const before=await checkScores('Before a round');
    assert.ok(before.me&&before.me.rank>10&&!(await evaluate(`document.getElementById('scoresYou').hidden`)),'The fixture student, ranked outside the top ten, gets the You line');
    assert.ok(await evaluate(`document.getElementById('scoresSectionRow').hidden`),'A student has no section picker');
    await press('Escape','Escape',27);
    assert.ok(await onScreen('menu'),'Escape goes back to the menu');
    // Settings: Music off survives a reload.
    await evaluate(`document.querySelector('#s-menu [data-action="settings"]').click()`);
    assert.ok(await onScreen('settings'),'Settings opens');
    assert.equal(await evaluate(`document.getElementById('setMusic').checked`),true,'Music starts on');
    await evaluate(`document.getElementById('setMusic').click()`);
    assert.equal(await evaluate(`JSON.parse(localStorage.getItem('anthropotomy_game_settings')).music`),false,'Turning Music off is stored');
    await navigate('/student/play.html?game=germ-smash&seed=1');
    assert.ok(await onScreen('tap'));
    await evaluate(`document.getElementById('tapStart').click();document.querySelector('#s-menu [data-action="settings"]').click()`);
    assert.ok(await onScreen('settings'));
    assert.equal(await evaluate(`document.getElementById('setMusic').checked`),false,'Music stays off after a reload');
    await evaluate(`document.getElementById('setMusic').click()`);
    assert.equal(await evaluate(`JSON.parse(localStorage.getItem('anthropotomy_game_settings')).music`),true,'Music can be turned back on');
    await evaluate(`document.querySelector('#s-settings .back').click()`);
    assert.ok(await onScreen('menu'));
    // New game, Easy, the countdown, then the HUD.
    await evaluate(`document.querySelector('#s-menu [data-action="new"]').click()`);
    assert.ok(await onScreen('new'),'New game opens the difficulty cards');
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('#s-new [data-level]')].map(c=>c.querySelector('.mult').textContent)`),['×1','×1.5','×2'],'Each difficulty shows its points multiplier');
    await evaluate(`document.querySelector('[data-level="easy"]').click()`);
    assert.equal(await evaluate(`document.querySelector('[data-level="easy"]').getAttribute('aria-checked')`),'true','Easy is selected');
    await evaluate(`document.getElementById('startRound').click()`);
    assert.equal(await screen(),'countdown','Start begins the countdown');
    assert.ok(await onScreen('playing'),'The countdown ends and the round starts');
    assert.equal(await evaluate(`document.getElementById('hudScore').textContent`),'0','The HUD starts at 0');
    assert.equal(await evaluate(`document.getElementById('hudTimeText').textContent`),'1:00','The HUD starts at 1:00');
    assert.ok(await evaluate(`!document.getElementById('hudTime').hidden&&document.getElementById('hudLives').hidden&&document.getElementById('hudDistance').hidden`),'Germ Smash keeps its timed HUD: no hearts, no distance');
    assert.ok(await smashGerm(),'Tapping a germ where it is drawn raises the score');
    assert.equal(await evaluate(`document.getElementById('hudScore').textContent`),String(await evaluate('window.__gameDebug.state.score')),'The HUD shows the new score');
    await press('p','KeyP',80);
    assert.ok(await onScreen('paused'),'P pauses');
    assert.deepEqual(await visibleButtons('s-pause'),['Resume','Restart','Settings','Quit to menu'],'Pause offers Resume, Restart, Settings and Quit to menu');
    await press('Escape','Escape',27);
    assert.ok(await onScreen('playing'),'Escape resumes');
    // Review Focus 1: a hidden tab pauses the round for 5 s and the paused time does not count (the save below gets a 2xx).
    const timeBefore=await evaluate('window.__gameDebug.state.time');
    const hudBefore=seconds(await evaluate(`document.getElementById('hudTimeText').textContent`));
    await setHidden(true);
    assert.equal(await screen(),'paused','Hiding the page pauses the round');
    await pause(5000);
    await setHidden(false);
    assert.equal(await screen(),'paused','Coming back keeps the round paused until Resume');
    await evaluate(`document.getElementById('resumeBtn').click()`);
    assert.ok(await onScreen('playing'),'Resume returns to the round');
    const timeAfter=await evaluate('window.__gameDebug.state.time');
    assert.ok(timeAfter>=timeBefore&&timeAfter-timeBefore<1,`The round clock barely moved across a 5 s pause: ${timeBefore} -> ${timeAfter}`);
    assert.ok(Math.abs(hudBefore-seconds(await evaluate(`document.getElementById('hudTimeText').textContent`)))<=1,'The HUD time left changed by under a second');
    // Review Focus 2: a phone-sized viewport mid-round re-lays out the board, and a tap at a germ's new position hits it.
    const wideCenter=await evaluate('window.__gameDebug.poreCenter(0)');
    await call('Emulation.setDeviceMetricsOverride',{width:375,height:812,deviceScaleFactor:1,mobile:true});
    await pause(400);
    const phoneCenter=await evaluate('window.__gameDebug.poreCenter(0)');
    assert.ok(phoneCenter.x!==wideCenter.x&&phoneCenter.x>0&&phoneCenter.x<375,'The board is laid out again for the phone: '+JSON.stringify([wideCenter,phoneCenter]));
    assert.equal(await screen(),'playing','Resizing keeps the round going');
    assert.ok(await evaluate('document.documentElement.scrollWidth<=innerWidth+1'),'The round fits a 375px phone');
    const scoreBeforePhone=await evaluate('window.__gameDebug.state.score');
    assert.ok(await smashGerm(),'A tap at a germ\'s new position still hits it');
    assert.ok(await evaluate('window.__gameDebug.state.score')>scoreBeforePhone);
    await call('Emulation.clearDeviceMetricsOverride');
    // The round runs out with every germ smashed. Its save is held at the network, so the page stays on "Saving…".
    await interceptPlays('hold');
    const postsBeforeEnd=playPosts.length,responsesBeforeEnd=playResponses.length;
    assert.ok(await smashUntilOver(),'The round reaches game over');
    const final=await evaluate('JSON.parse(JSON.stringify(window.__gameDebug.state))');
    roundScores.push(final.score);
    assert.ok(final.score>startBoard.best.all_time,`Smashing every germ beats the saved best: ${final.score} > ${startBoard.best.all_time}`);
    assert.equal(await evaluate(`document.getElementById('overScore').textContent`),fmt(final.score),'Game over shows the score');
    assert.ok(await waitFor(`document.getElementById('saveStatus').textContent.trim()==='Saving…'`),'The save is in flight');
    for(let i=0;i<40&&!held.length;i++)await pause(100);
    assert.equal(held.length,1,'The save request is held');
    // Review Focus 5: Play again (twice, quickly) and Main menu do nothing while the save is in flight.
    assert.equal(await evaluate(`['playAgain','overMenu','overExit'].map(id=>document.getElementById(id).getAttribute('aria-disabled')).join()`),'true,true,true','Play again, Main menu and Exit wait for the save');
    await evaluate(`document.getElementById('playAgain').click();document.getElementById('playAgain').click();document.getElementById('overMenu').click()`);
    await pause(600);
    assert.equal(await screen(),'over','Pressing Play again twice and Main menu during "Saving…" keeps game over on screen');
    assert.equal(playPosts.length,postsBeforeEnd+1,'Pressing Play again twice quickly during "Saving…" posts once');
    await call('Fetch.continueRequest',{requestId:held.shift()});
    assert.ok(await waitFor(`document.getElementById('saveStatus').textContent.trim().startsWith('Saved')`),'The held save completes');
    await stopIntercepting();
    assert.equal(playPosts.length,postsBeforeEnd+1,'The round is posted once');
    assert.ok(playResponses.length===responsesBeforeEnd+1&&playResponses.at(-1)>=200&&playResponses.at(-1)<300,'Review Focus 1: a round with a 5 s hidden-tab pause saves (2xx): '+playResponses.at(-1));
    const posted=JSON.parse(playPosts.at(-1));
    assert.deepEqual(Object.keys(posted).sort(),['difficulty','duration_sec','game_key','round_id','score','stats'],'The plays body: '+playPosts.at(-1));
    assert.match(posted.round_id,/^[a-f0-9]{32}$/,'Each round carries its own id, so a resend is never saved twice');
    assert.deepEqual([posted.game_key,posted.difficulty,posted.score,posted.duration_sec],['germ-smash','easy',final.score,60],'Game, difficulty, score and playing seconds (pause and countdown excluded)');
    assert.deepEqual(posted.stats,{hits:final.hits,misses:final.misses,friendly_hits:final.friendlyHits,best_combo:final.bestCombo},'The round stats');
    assert.equal(await text('saveStatus'),`Saved. ${fmt(final.score)} points added to this week.`,'Game over shows "Saved" and the points from the server (Easy: x1)');
    assert.equal(await evaluate(`document.getElementById('retrySave').hidden`),true,'Review Focus 5: no Retry after a successful save');
    assert.equal(await evaluate(`document.getElementById('overNewBest').hidden`),false,'Beating the saved best says "New best!"');
    assert.equal(await text('overBest'),fmt(final.score),'The best is now this round');
    assert.ok(await waitFor(`[...document.querySelectorAll('#overBadges li')].some(li=>li.textContent.includes('<i>Browser badge</i>')&&li.querySelector('use')?.getAttribute('href').endsWith('#trophy'))`),'Game over lists the new badge with its icon');
    assert.equal(await evaluate(`document.querySelectorAll('#overBadges i, #s-over i').length`),0,'A badge title made of HTML stays text');
    const afterFirst=await gameBoard();
    assert.ok(await waitFor(`document.getElementById('overRank').textContent.trim()===${JSON.stringify(`#${afterFirst.me.rank} this week in Rizal`)}`),'Game over shows the weekly rank in the section: #'+afterFirst.me.rank);
    assert.equal(await evaluate(`['playAgain','overMenu','overExit'].map(id=>document.getElementById(id).getAttribute('aria-disabled')).join()`),'false,false,false','The buttons work again once the save is settled');
    assert.deepEqual(await visibleButtons('s-over'),['Play again','Main menu','Exit to Games'],'Game over offers Play again, Main menu and Exit');
    assert.match(await evaluate(`document.getElementById('overStars').getAttribute('aria-label')`),/^[0-3] of 3 stars$/,'Game over shows the stars');
    await call('Emulation.setDeviceMetricsOverride',{width:375,height:812,deviceScaleFactor:1,mobile:true});
    await pause(300);
    assert.ok(await evaluate(`document.documentElement.scrollWidth<=innerWidth+1&&document.getElementById('panel').getBoundingClientRect().right<=innerWidth`),'Game over fits a 375px phone');
    await call('Emulation.clearDeviceMetricsOverride');
    // Round 2, from Play again, with the network down: Retry appears, leaving asks first, and one Retry resends the same body once.
    await evaluate(`document.getElementById('playAgain').click()`);
    assert.ok(await onScreen('countdown'),'Play again starts a new round once the save is settled');
    await interceptPlays('fail');
    const postsBeforeFail=playPosts.length;
    assert.ok(await waitFor(`window.__gameDebug.screen==='over'`,75000),'The second round reaches game over');
    roundScores.push((await evaluate('window.__gameDebug.state')).score);
    assert.ok(await waitFor(`document.getElementById('saveStatus').textContent.trim()==="Couldn't save this score"`),'A failed save says so');
    assert.equal(await evaluate(`document.getElementById('retrySave').hidden`),false,'Review Focus 5: a failed save offers Retry');
    assert.equal(playPosts.length,postsBeforeFail+1,'One failed post');
    await evaluate(`document.getElementById('playAgain').click()`);
    assert.ok(await waitFor(`!document.getElementById('leaveConfirm').hidden&&document.getElementById('leaveText').textContent.trim()==='Leave without saving?'`),'Play again after a failed save asks "Leave without saving?"');
    assert.equal(await screen(),'over','Asking keeps game over on screen');
    await evaluate(`document.getElementById('leaveStay').click()`);
    assert.ok(await evaluate(`document.getElementById('leaveConfirm').hidden&&!document.getElementById('retrySave').hidden`),'Stay keeps the score and its Retry');
    assert.equal(await screen(),'over','Stay stays on game over');
    await stopIntercepting();
    await evaluate(`document.getElementById('retrySave').click()`);
    assert.ok(await waitFor(`document.getElementById('saveStatus').textContent.trim().startsWith('Saved')`),'Retry saves the round');
    assert.equal(playPosts.length,postsBeforeFail+2,'Pressing Retry once sends exactly one more POST');
    assert.equal(playPosts.at(-1),playPosts.at(-2),'Retry resends the identical request body');
    assert.equal(await evaluate(`document.getElementById('retrySave').hidden`),true,'Retry goes away once saved');
    // The menu and High scores now show the new best.
    await evaluate(`document.getElementById('overMenu').click()`);
    assert.ok(await onScreen('menu'),'Main menu returns to the menu');
    const best=Math.max(startBoard.best.all_time,...roundScores);
    assert.equal(await evaluate(`document.getElementById('menuBest').textContent`),fmt(best),'The menu shows the best score');
    await evaluate(`document.querySelector('#s-menu [data-action="scores"]').click()`);
    assert.ok(await onScreen('scores'));
    const after=await checkScores('After two rounds');
    assert.equal(after.best.all_time,best,'The server keeps the best round');
    await evaluate(`document.querySelector('#s-scores .back').click()`);
    assert.ok(await onScreen('menu'));
    await call('Emulation.setDeviceMetricsOverride',{width:375,height:812,deviceScaleFactor:1,mobile:true});
    await pause(300);
    assert.ok(await evaluate(`document.documentElement.scrollWidth<=innerWidth+1&&document.getElementById('panel').getBoundingClientRect().right<=innerWidth`),'The menu fits a 375px phone');
    await call('Emulation.clearDeviceMetricsOverride');
    await evaluate(`document.querySelector('#s-menu [data-action="exit"]').click()`);
}
// Cell Runner on the same shell: the Controls setting, on-screen buttons, hearts and distance instead of a timer,
// swipes ignored while paused, layouts from 360x640 to 1920x1080, and a run that ends after 3 hits and saves.
{
    const on=name=>waitFor(`window.__gameDebug?.screen===${JSON.stringify(name)}`);
    const st=expr=>evaluate(`(()=>{const s=window.__gameDebug.state;return ${expr};})()`);
    const key=(k,code,vk)=>call('Input.dispatchKeyEvent',{type:'keyDown',key:k,code,windowsVirtualKeyCode:vk}).then(()=>call('Input.dispatchKeyEvent',{type:'keyUp',key:k,code,windowsVirtualKeyCode:vk}));
    const swipe=async dx=>{const c=await evaluate(`(()=>{const r=document.querySelector('canvas').getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height*0.6};})()`);
        await call('Input.dispatchMouseEvent',{type:'mousePressed',x:c.x,y:c.y,button:'left',clickCount:1});
        await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:c.x+dx/2,y:c.y,button:'left'});
        await call('Input.dispatchMouseEvent',{type:'mouseReleased',x:c.x+dx,y:c.y,button:'left',clickCount:1});};
    // Settings persist in this browser profile, so start from the defaults whatever an earlier run chose.
    await evaluate(`localStorage.removeItem('anthropotomy_game_settings')`);
    await navigate('/student/play.html?game=cell-runner&seed=1');
    assert.ok(await on('tap'),'Cell Runner loads');
    assert.deepEqual(await evaluate(`window.__gameDebug.sounds.sort()`),['beep','bubble','crash','deliver','gameover','move'],'Cell Runner loads its 6 sounds');
    await evaluate(`document.getElementById('tapStart').click()`);
    assert.ok(await on('menu'),'Cell Runner opens its menu');
    await evaluate(`document.querySelector('#s-menu [data-action="settings"]').click()`);
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('#gameSettings [role="radio"]')].map(b=>[b.textContent,b.getAttribute('aria-checked')])`),[['Swipe','true'],['On-screen buttons','false']],'Settings shows Controls with Swipe chosen');
    // Up from Back wraps onto a Controls option; that must not clear the chosen level.
    await evaluate(`document.querySelector('#s-settings .back').focus()`);
    await key('ArrowUp','ArrowUp',38);
    await evaluate(`document.querySelector('#s-settings .back').click()`);
    await evaluate(`document.querySelector('#s-menu [data-action="new"]').click()`);
    assert.equal(await evaluate(`document.querySelectorAll('#s-new [data-level][aria-checked="true"]').length`),1,'Review fix: arrow keys in Settings keep a level chosen');
    await evaluate(`document.querySelector('[data-level="easy"]').click();document.getElementById('startRound').click()`);
    assert.ok(await on('playing'),'The run starts after the countdown');
    assert.ok(await evaluate(`document.getElementById('hudTime').hidden&&!document.getElementById('hudLives').hidden&&!document.getElementById('hudDistance').hidden&&document.querySelectorAll('#hudLives .heart:not(.is-empty)').length===3`),'The HUD shows 3 hearts and a distance, and no timer');
    assert.ok(await waitFor(`/^[\\d,]+ m$/.test(document.getElementById('hudDistanceText').textContent)&&document.getElementById('hudDistanceText').textContent!=='0 m'`),'The distance counts up');
    assert.ok(await evaluate(`document.getElementById('touchControls').hidden`),'Swipe controls show no on-screen buttons');
    const lane=await st('s.lane');
    await key('ArrowRight','ArrowRight',39);
    assert.equal(await st('s.lane'),lane+1,'The right arrow moves one lane right');
    await swipe(-160);
    assert.equal(await st('s.lane'),lane,'A swipe left moves one lane left');
    // Two fingers: the right one goes down, the left one rests, the right one swipes left and lifts, then the left lifts.
    await evaluate(`(()=>{const c=document.querySelector('canvas'),r=c.getBoundingClientRect(),y=r.top+r.height*0.6;
        const fire=(type,id,x)=>c.dispatchEvent(new PointerEvent(type,{pointerId:id,clientX:r.left+x,clientY:y,bubbles:true,pointerType:'touch'}));
        fire('pointerdown',2,300);fire('pointerdown',1,60);fire('pointerup',2,140);fire('pointerup',1,60);})()`);
    assert.equal(await st('s.lane'),lane-1,'Review fix: each finger\'s swipe is judged from its own start');
    await key('ArrowRight','ArrowRight',39);
    assert.equal(await st('s.lane'),lane,'The right arrow moves back');
    await key('Escape','Escape',27);
    assert.ok(await on('paused'),'Escape pauses the run');
    await swipe(-160);
    assert.equal(await st('s.lane'),lane,'Review Focus 1: a swipe while paused does not move the cell');
    await evaluate(`document.getElementById('pauseSettingsBtn').click()`);
    await evaluate(`[...document.querySelectorAll('#gameSettings [role="radio"]')].find(b=>b.dataset.value==='buttons').click()`);
    await evaluate(`document.querySelector('#s-settings .back').click()`);
    await evaluate(`document.getElementById('resumeBtn').click()`);
    assert.ok(await on('playing'),'Resume returns to the run');
    assert.ok(await evaluate(`!document.getElementById('touchControls').hidden`),'Review Focus 2: choosing On-screen buttons in the pause menu shows them on resume');
    await evaluate(`document.getElementById('touchLeft').click()`);
    assert.equal(await st('s.lane'),lane-1,'The on-screen left button moves one lane left');
    for(const [w,h] of [[360,640],[1920,1080]]){
        await call('Emulation.setDeviceMetricsOverride',{width:w,height:h,deviceScaleFactor:1,mobile:w<700});
        await pause(400);
        const fit=await evaluate(`(()=>{const c=window.__gameDebug.cellBox(),cv=document.querySelector('canvas').getBoundingClientRect();const over=id=>{const b=document.getElementById(id).getBoundingClientRect();return !(c.x+c.w<=b.left||b.right<=c.x||c.y+c.h<=b.top||b.bottom<=c.y);};return c.x>=0&&c.y>=0&&c.x+c.w<=cv.width&&c.y+c.h<=cv.height&&!over('touchLeft')&&!over('touchRight');})()`);
        assert.ok(fit,`Review Focus 5: at ${w}x${h} the cell is on screen and clear of the buttons`);
    }
    await call('Emulation.clearDeviceMetricsOverride');
    await pause(400);
    assert.ok(await waitFor(`window.__gameDebug.state.time>5.5`,15000),'The run has lasted long enough to be a real round');
    // Rows the run spawned may already have cost a life, so drop clots until the lives run out.
    for(let i=0;i<3&&!(await st('s.over'));i++){
        const lives=await st('s.lives');
        await st(`(s.invulnerable=0,s.objects.push({id:9e9+${i},kind:'clot',lane:s.lane,z:0.4,variant:0,organ:null,at:0}),1)`);
        assert.ok(await waitFor(`window.__gameDebug.state.lives<${lives}`),'A clot in the cell\'s lane costs a life');
    }
    assert.ok(await on('over'),'Losing the third life ends the run');
    assert.ok(await waitFor(`document.getElementById('saveStatus').textContent.trim().startsWith('Saved')`),'The run saves');
    await evaluate(`document.getElementById('overExit').click()`);
}
// Neuron Link: tiles turn by click and by keyboard, the solve pause ignores clicks, an 8x8 board fits a 360x640
// phone, clicks still land after a resize, and a full 2-minute round of solved boards saves.
{
    const on=name=>waitFor(`window.__gameDebug?.screen===${JSON.stringify(name)}`);
    const st=expr=>evaluate(`(()=>{const s=window.__gameDebug.state;return ${expr};})()`);
    const key=(k,code,vk)=>call('Input.dispatchKeyEvent',{type:'keyDown',key:k,code,windowsVirtualKeyCode:vk}).then(()=>call('Input.dispatchKeyEvent',{type:'keyUp',key:k,code,windowsVirtualKeyCode:vk}));
    const click=async(r,c)=>{const p=await evaluate(`window.__gameDebug.tileCenter(${r},${c})`);
        await call('Input.dispatchMouseEvent',{type:'mousePressed',x:p.x,y:p.y,button:'left',clickCount:1});
        await call('Input.dispatchMouseEvent',{type:'mouseReleased',x:p.x,y:p.y,button:'left',clickCount:1});};
    // The next path tile not yet as the solved board has it, as [r, c] (a straight looks the same either way up).
    const nextTap=()=>st(`(()=>{const b=s.board,i=b.path.find(p=>b.tiles[p]!==b.want[p]);return i===undefined?null:[Math.floor(i/b.n),i%b.n];})()`);
    const solveBoard=async()=>{const before=await st('s.boardsSolved');
        for(let k=0;k<300&&await st('s.pause')===0&&!await st('s.over');k++){const t=await nextTap();if(!t)break;await click(...t);}
        return (await st('s.boardsSolved'))>before;};
    await evaluate(`localStorage.removeItem('anthropotomy_game_settings')`);
    await navigate('/student/play.html?game=neuron-link&seed=1');
    assert.ok(await on('tap'),'Neuron Link loads');
    assert.deepEqual(await evaluate(`window.__gameDebug.sounds.sort()`),['beep','gameover','solve','turn','zap'],'Neuron Link loads its 5 sounds');
    await evaluate(`document.getElementById('tapStart').click()`);
    assert.ok(await on('menu'),'Neuron Link opens its menu');
    await evaluate(`document.querySelector('#s-menu [data-action="new"]').click()`);
    await evaluate(`document.querySelector('[data-level="easy"]').click();document.getElementById('startRound').click()`);
    assert.ok(await on('playing'),'The round starts after the countdown');
    assert.ok(await evaluate(`!document.getElementById('hudTime').hidden&&document.getElementById('hudLives').hidden&&document.getElementById('hudDistance').hidden&&document.getElementById('hudCombo').hidden`),'The HUD shows the timer, and no hearts, distance or combo');
    const first=await st('s.board.tiles[1]');
    await key('ArrowRight','ArrowRight',39);
    await key(' ','Space',32);
    assert.equal(await st('s.board.tiles[1]'),((first<<1)|(first>>3))&15,'ArrowRight then Space turns the top row\'s second tile');
    assert.ok(await solveBoard(),'Clicking the path tiles solves the first board');
    const frozen=await st('JSON.stringify([s.board.tiles,s.moves])');
    await click(0,0);
    assert.equal(await st('JSON.stringify([s.board.tiles,s.moves])'),frozen,'Review Focus 1: a click during the solve pause changes nothing');
    assert.ok(await waitFor(`window.__gameDebug.state.pause===0`),'The next board follows the pause');
    await call('Emulation.setDeviceMetricsOverride',{width:360,height:640,deviceScaleFactor:1,mobile:true});
    await pause(400);
    await evaluate(`import('/assets/js/games/neuron-link.js').then(m=>{const s=window.__gameDebug.state;s.board=m.generateBoard(8,Math.random);s.lit=m.litTiles(s.board);s.size=8;s.moves=0;})`);
    await pause(200);
    const fit=await evaluate(`(()=>{const t=window.__gameDebug.tileCenter,a=t(0,0),b=t(0,1),z=t(7,7),tile=b.x-a.x,hud=document.querySelector('.hud').getBoundingClientRect().bottom;
        return {tile,brainTop:a.y-tile/2-1.1*tile,hud,muscleBottom:z.y+tile/2+1.1*tile,left:a.x-tile/2,right:z.x+tile/2};})()`);
    assert.ok(fit.tile>=40&&fit.left>=0&&fit.right<=360,`Review Focus 5: an 8x8 board fits 360 px with tiles of at least 40 px (${fit.tile})`);
    assert.ok(fit.brainTop>=fit.hud&&fit.muscleBottom<=640,'Review Focus 5: the brain is below the HUD and the muscle on screen');
    assert.ok(await solveBoard(),'Review Focus 2: after a resize, clicks still land on their tiles and solve the board');
    await call('Emulation.clearDeviceMetricsOverride');
    await pause(400);
    for(let k=0;k<4000&&!await st('s.over');k++){
        if(await st('s.pause')>0){await pause(150);continue;}
        const t=await nextTap();if(t)await click(...t);
    }
    assert.ok(await on('over'),'The round ends when the 2 minutes are up');
    assert.ok(await st('s.boardsSolved')>=3,'Several boards were solved');
    assert.ok(await waitFor(`document.getElementById('saveStatus').textContent.trim().startsWith('Saved')`),'The round saves');
    await evaluate(`document.getElementById('overExit').click()`);
}
// Barangay Doc's gallery card shows the rank and cases closed instead of a best score (slice 1, Task 8).
assert.ok(await waitFor(`location.pathname==='/student/games.html'&&document.querySelector('#gameGallery [data-game="barangay-doc"] .game-card-best')?.dataset.loaded==='true'`),'The Barangay Doc card loads');
assert.equal(await evaluate(`document.querySelector('#gameGallery [data-game="barangay-doc"] .game-card-best-value').textContent`),'Rank: Student nurse · 1 of 1 cases closed','The card shows the rank and the case the integration rounds closed (best 90)');
// Barangay Doc (slice 1, Task 6): the case list, the 3D intro, the scan step with the lens, pausing mid-hold, a resize
// mid-scan, the keyboard, region announcements, a patient that fails to load, a lost WebGL context, and no WebGL at all.
{
    const on=name=>waitFor(`window.__gameDebug?.screen===${JSON.stringify(name)}`);
    const press=(key,code,keyCode)=>call('Input.dispatchKeyEvent',{type:'keyDown',key,code,windowsVirtualKeyCode:keyCode}).then(()=>call('Input.dispatchKeyEvent',{type:'keyUp',key,code,windowsVirtualKeyCode:keyCode}));
    const hover=(x,y)=>call('Input.dispatchMouseEvent',{type:'mouseMoved',x,y});
    const found=()=>evaluate(`!!document.getElementById('docNext')`);
    const startCase=async()=>{
        await evaluate(`document.querySelector('#s-menu [data-action="new"]').click()`);
        assert.ok(await on('cases'),'New game opens Pick a case');
        assert.ok(await waitFor(`document.querySelectorAll('#caseList .case-pick').length===1`),'The case list shows one case');
        await evaluate(`document.querySelector('#caseList .case-pick').click()`);
        assert.ok(await on('new'),'Picking a case opens Pick a level');
        await evaluate(`document.querySelector('[data-level="easy"]').click();document.getElementById('startRound').click()`);
        assert.ok(await on('playing'),'The case starts with no countdown');
    };
    const begin=async()=>{
        assert.ok(await waitFor(`!!document.getElementById('docStart')`,20000),'The intro shows once the patient has loaded');
        await evaluate(`document.getElementById('docStart').click()`);
        assert.ok(await waitFor(`window.__doc.step==='scan'&&window.__doc.idle`),'The scan step starts');
    };
    const restart=async()=>{
        await evaluate(`document.getElementById('pauseBtn').click()`);
        assert.ok(await on('paused'),'Pause opens');
        await evaluate(`document.getElementById('restartBtn').click()`);
        assert.ok(await waitFor(`window.__gameDebug.caseKey==='acl'&&!!document.getElementById('docStart')`,20000),'Restart replays the same case');
        await evaluate(`document.getElementById('docStart').click()`);
        assert.ok(await waitFor(`window.__doc.step==='scan'&&window.__doc.idle`),'The scan step starts again');
    };
    await evaluate(`localStorage.removeItem('anthropotomy_game_settings')`);
    await navigate('/student/play.html?game=barangay-doc&seed=1');
    assert.ok(await on('tap'),'Barangay Doc loads');
    assert.ok(await evaluate(`typeof THREE==='object'&&typeof THREE.GLTFLoader==='function'`),'Barangay Doc loads three.js for itself');
    await evaluate(`document.getElementById('tapStart').click()`);
    assert.ok(await on('menu'),'Barangay Doc opens its menu');
    await startCase();
    assert.ok(await waitFor(`!!document.getElementById('docStart')`,20000),'The intro shows once the patient has loaded');
    assert.ok(await evaluate(`(()=>{const t=document.getElementById('gameUi').innerText;return t.includes('Migo, 16')&&t.includes("Landed wrong after a rebound. Knee swollen, can't walk.");})()`),'The intro names the patient and the complaint');
    await evaluate(`document.getElementById('docStart').click()`);
    assert.ok(await waitFor(`window.__doc.step==='scan'&&window.__doc.idle`),'The scan step starts');
    assert.equal(await evaluate(`document.querySelector('#gameUi .doc-step').textContent`),'Step 1 of 3: scan','The tray names the step');
    // The pixels: the room shows around the lens, and the X-ray view (not the room's background) inside it.
    const pixels=await evaluate(`(()=>{const s=window.__doc.stage,gl=s.renderer.getContext(),c=s.canvas,t=window.__doc.target(),box=c.getBoundingClientRect(),k=c.width/c.clientWidth;
        const read=(x,y)=>{const p=new Uint8Array(4);gl.readPixels(Math.round(x*k),Math.round(c.height-y*k),1,1,gl.RGBA,gl.UNSIGNED_BYTE,p);return [...p.slice(0,3)];};
        s.setLens({x:t.x-box.left,y:t.y-box.top,r:60});s.render();
        return {inside:read(t.x-box.left+30,t.y-box.top+30),outside:read(t.x-box.left+200,t.y-box.top)};})()`);
    const isBackground=p=>Math.abs(p[0]-223)<6&&Math.abs(p[1]-231)<6&&Math.abs(p[2]-234)<6;
    assert.ok(!isBackground(pixels.inside)&&pixels.inside[2]>pixels.inside[0],`Inside the lens is the dark blue X-ray field or the inner parts, not the room (${pixels.inside})`);
    const before=await evaluate('window.__doc.lens');
    await press('ArrowLeft','ArrowLeft',37);
    const after=await evaluate('window.__doc.lens');
    const box=await evaluate(`(()=>{const c=document.querySelector('#gameStage canvas');return Math.min(c.clientWidth,c.clientHeight);})()`);
    assert.ok(Math.abs(before.x-after.x-0.04*box)<1,'ArrowLeft moves the lens 4% of the stage');
    // Review Focus 2: the hold stops while paused, and carries on after Resume.
    const t=await evaluate('window.__doc.target()');
    await hover(t.x,t.y);
    await pause(250);
    await evaluate(`document.getElementById('pauseBtn').click()`);
    assert.ok(await on('paused'),'Pause mid-hold');
    await pause(1500);
    assert.ok(!(await found()),'Review Focus 2: the hold does not finish while paused');
    await evaluate(`document.getElementById('resumeBtn').click()`);
    assert.ok(await waitFor(`!!document.getElementById('docNext')`,3000),'Review Focus 2: after Resume the hold carries on and finds the ACL');
    assert.equal(await evaluate(`document.querySelector('#gameUi .sr-only').textContent`),'Lens over the knee','The lens over the knee is announced');
    assert.ok(await evaluate(`(()=>{const l=document.querySelector('.doc-label');return !l.hidden&&l.textContent.startsWith('Torn ACL');})()`),'The label names the torn ACL');
    assert.ok((await evaluate(`document.getElementById('docFeedback').textContent`)).startsWith('Found it: the ACL is torn.'),'The found text shows');
    // Review Focus 1: a resize mid-scan uses the target's new position.
    await restart();
    await call('Emulation.setDeviceMetricsOverride',{width:375,height:812,deviceScaleFactor:1,mobile:true});
    await pause(500);
    const moved=await evaluate('window.__doc.target()');
    await evaluate(`window.__doc.scanAt(${moved.x},${moved.y})`);
    await press('Enter','Enter',13);
    assert.ok(await waitFor(`!!document.getElementById('docNext')`,1500),'Review Focus 1: after a resize the lens finds the target where it now is; Enter scans');
    assert.ok(await evaluate(`(()=>{const l=window.__doc.lens,c=document.querySelector('#gameStage canvas');return l.x>=0&&l.y>=0&&l.x<=c.clientWidth&&l.y<=c.clientHeight&&document.documentElement.scrollWidth<=375;})()`),'The lens stays inside the stage and nothing scrolls sideways');
    await call('Emulation.clearDeviceMetricsOverride');
    await pause(400);
    // A lost WebGL context offers Retry, which puts the case back at the same step.
    await restart();
    await evaluate('window.__doc.loseContext()');
    assert.ok(await waitFor(`document.getElementById('gameUi').innerText.includes('The 3D view stopped.')&&!!document.getElementById('docRetry')`),'A lost 3D view says so and offers Retry');
    await evaluate(`document.getElementById('docRetry').click()`);
    assert.ok(await waitFor(`window.__doc.phase==='step'&&window.__doc.step==='scan'`,20000),'Retry rebuilds the stage at the same step');
    // Review Focus 4: a patient that fails to load offers Retry, and the clock waits.
    await call('Network.setCacheDisabled',{cacheDisabled:true});
    await navigate('/student/play.html?game=barangay-doc&seed=1');
    assert.ok(await on('tap'),'Barangay Doc loads again');
    await evaluate(`document.getElementById('tapStart').click()`);
    intercept='fail';
    await call('Fetch.enable',{patterns:[{urlPattern:'*/models/acl.glb*'}]});
    await startCase();
    assert.ok(await waitFor(`document.getElementById('gameUi').innerText.includes("Couldn't load the patient.")`,20000),'Review Focus 4: a patient that fails to load says so');
    await pause(1200);
    await stopIntercepting();
    await evaluate(`document.getElementById('docRetry').click()`);
    await begin();
    await call('Network.setCacheDisabled',{cacheDisabled:false});
    // No WebGL: the case list says the game needs 3D graphics.
    const {identifier}=await call('Page.addScriptToEvaluateOnNewDocument',{source:`const real=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(type,...rest){return /webgl/.test(type)?null:real.call(this,type,...rest);};`});
    await navigate('/student/play.html?game=barangay-doc&seed=1');
    assert.ok(await on('tap'),'Barangay Doc loads without WebGL');
    await evaluate(`document.getElementById('tapStart').click()`);
    await evaluate(`document.querySelector('#s-menu [data-action="new"]').click()`);
    assert.ok(await waitFor(`document.getElementById('caseNotice').textContent==='This game needs 3D graphics, which are turned off in this browser or device.'&&!document.querySelector('#caseList .case-pick')`),'Without WebGL the case list says the game needs 3D graphics');
    await call('Page.removeScriptToEvaluateOnNewDocument',{identifier});
    await navigate('/student/play.html?game=germ-smash&seed=1');
    assert.ok(await evaluate(`typeof THREE==='undefined'`),'Germ Smash still loads no three.js');
}
// Barangay Doc (slice 1, Task 7): chart, treat, the case file and one save, on Easy with 2 mistakes.
{
    const on=name=>waitFor(`window.__gameDebug?.screen===${JSON.stringify(name)}`);
    const press=(key,code,keyCode)=>call('Input.dispatchKeyEvent',{type:'keyDown',key,code,windowsVirtualKeyCode:keyCode}).then(()=>call('Input.dispatchKeyEvent',{type:'keyUp',key,code,windowsVirtualKeyCode:keyCode}));
    const feedback=()=>evaluate(`document.getElementById('docFeedback').textContent`);
    const coins=()=>evaluate(`document.getElementById('hudScore').textContent`);
    const button=label=>`[...document.querySelectorAll('#gameUi button')].find(b=>b.textContent.trim().endsWith(${JSON.stringify(label)}))`;
    const tapKnee=async()=>{const t=await evaluate('window.__doc.target()');for(const type of ['mousePressed','mouseReleased'])await call('Input.dispatchMouseEvent',{type,x:t.x,y:t.y,button:'left',clickCount:1});await pause(150);};
    const toTreat=async reduce=>{
        await evaluate(`localStorage.setItem('anthropotomy_game_settings',JSON.stringify({reduceMotion:${reduce}}))`);
        await navigate('/student/play.html?game=barangay-doc&seed=1');
        assert.ok(await on('tap'),'Barangay Doc loads');
        await evaluate(`document.getElementById('tapStart').click()`);
        await evaluate(`document.querySelector('#s-menu [data-action="new"]').click()`);
        assert.ok(await waitFor(`!!document.querySelector('#caseList .case-pick')`),'The case list loads');
        await evaluate(`document.querySelector('#caseList .case-pick').click()`);
        await evaluate(`document.querySelector('[data-level="easy"]').click();document.getElementById('startRound').click()`);
        assert.ok(await waitFor(`!!document.getElementById('docStart')`,20000),'The intro shows');
        await evaluate(`document.getElementById('docStart').click()`);
        assert.ok(await waitFor(`window.__doc.step==='scan'&&window.__doc.idle`),'The scan step starts');
    };
    await toTreat(false);
    const started=Date.now();
    const t=await evaluate('window.__doc.target()');
    await evaluate(`window.__doc.scanAt(${t.x},${t.y})`);
    await press('Enter','Enter',13);
    assert.ok(await waitFor(`!!document.getElementById('docNext')`),'The scan finds the ACL');
    await evaluate(`document.getElementById('pauseBtn').click()`);
    await pause(2000);
    await evaluate(`document.getElementById('resumeBtn').click()`);
    assert.ok(await on('playing'),'Resumed');
    await evaluate(`document.getElementById('docNext').click()`);
    assert.ok(await waitFor(`window.__doc.step==='chart'`),'Next opens the chart step');
    assert.equal(await evaluate(`document.querySelector('#gameUi .doc-step').textContent`),'Step 2 of 3: chart the case','The tray names the chart step');
    await evaluate(`${button('Check')}.click()`);
    assert.equal(await feedback(),'Pick at least one first.','Check with nothing picked asks for a pick');
    assert.equal(await coins(),'100','An empty Check is not a mistake');
    await evaluate(`${button('Respiratory')}.click()`);
    await evaluate(`${button('Check')}.click();${button('Check')}.click()`);
    assert.equal(await feedback(),"Breathing and digestion aren't affected by a knee injury. Look again.",'A wrong pick says why');
    assert.equal(await coins(),'90','Review Focus 3: Check pressed twice quickly is one mistake');
    await evaluate(`${button('Respiratory')}.click();${button('Skeletal')}.click();${button('Muscular')}.click();${button('Nervous')}.click()`);
    await evaluate(`${button('Check')}.click()`);
    assert.equal(await feedback(),'Right. Bones, ligaments and muscles work as one system. When one part tears, walking fails. Nerves carry the pain signal, but the damage is in the skeletal and muscular systems.','The right answer adds the Nervous note');
    await evaluate(`document.getElementById('docNext').click()`);
    assert.ok(await waitFor(`window.__doc.step==='treat'&&window.__doc.idle`),'Next opens the treat step');
    await tapKnee();
    assert.equal(await feedback(),'Pick a tool first','Tapping with no tool asks for one');
    await evaluate(`${button('Heat pad')}.click()`);
    await tapKnee();
    assert.equal(await feedback(),'Not yet. Heat widens blood vessels and makes fresh swelling worse. Try something cold.','A wrong tool says why not');
    assert.equal(await coins(),'80','A wrong tool is a mistake');
    await evaluate(`${button('Ice pack')}.click()`);
    await tapKnee();
    await tapKnee();
    assert.equal(await feedback(),'Pick a tool first','Review Focus 3: a second tap with the same tool does not apply it again');
    await evaluate(`${button('Ice pack')}.click()`);
    await tapKnee();
    assert.equal(await feedback(),'Already done. Try another tool.','A used tool says it is done');
    await evaluate(`${button('Compression wrap')}.click()`);
    await tapKnee();
    assert.ok(await waitFor(`window.__doc.idle&&Math.abs(window.__doc.shape('swelling')-0.6)<0.01`),'Ice and the wrap bring the swelling down to 0.6');
    await evaluate(`${button('Pillow (raise leg)')}.click()`);
    await tapKnee();
    await evaluate(`${button('Crutches')}.click()`);
    assert.ok(await evaluate(`!!document.getElementById('docUse')`),'Picking a tool offers Use on knee');
    await evaluate(`document.getElementById('docUse').click()`);
    assert.ok(await waitFor(`!!document.getElementById('docFinish')`,5000),'Every safe tool opens the case file');
    assert.ok(await evaluate(`(()=>{const f=document.querySelector('#gameUi .doc-file');return f.querySelector('h3').textContent==='Case file: Game-day ACL'&&[...f.querySelectorAll('tbody th')].map(t=>t.textContent).join()==='Femur,Tibia,ACL,Thigh muscles'&&f.querySelectorAll('.doc-chip').length===4&&f.querySelector('.doc-closing').textContent.startsWith('Migo is sent to the doctor.');})()`),'The case file has its heading, 4 parts, 4 effects and the closing line');
    await pause(5000);   // a real student reads the case file; a case under 5 seconds of play is refused (min_sec)
    const posts=playPosts.length;
    await evaluate(`document.getElementById('docFinish').click();document.getElementById('docFinish')?.click()`);
    assert.ok(await on('over'),'Finish case ends the round');
    assert.ok(await waitFor(`document.getElementById('saveStatus').textContent.trim().startsWith('Saved')`),'The case saves');
    assert.equal(playPosts.length-posts,1,'Review Focus 3: Finish pressed twice saves once');
    const body=JSON.parse(playPosts.at(-1));
    assert.deepEqual([body.game_key,body.case_key,body.difficulty,body.score],['barangay-doc','acl','easy',80],'The save names the case, the level and 80 coins');
    assert.ok(body.duration_sec<=Math.ceil((Date.now()-started)/1000)-1,'Review Focus 2: the paused time is not counted');
    assert.equal(await evaluate(`document.getElementById('overTitle').textContent`),'Case closed','The game over title says Case closed');
    assert.equal(await evaluate(`document.getElementById('overStars').getAttribute('aria-label')`),'2 of 3 stars','80 coins is 2 stars');
    await evaluate(`document.getElementById('playAgain').click()`);
    assert.ok(await waitFor(`!!document.getElementById('docStart')&&window.__gameDebug.caseKey==='acl'`,20000),'Play Again reopens the same case');
    // Reduce motion: tools appear at once.
    await toTreat(true);
    const r=await evaluate('window.__doc.target()');
    await evaluate(`window.__doc.scanAt(${r.x},${r.y})`);
    await press('Enter','Enter',13);
    await evaluate(`document.getElementById('docNext').click()`);
    await evaluate(`${button('Skeletal')}.click();${button('Muscular')}.click();${button('Check')}.click()`);
    await evaluate(`document.getElementById('docNext').click()`);
    assert.ok(await waitFor(`window.__doc.step==='treat'`),'The treat step');
    await evaluate(`${button('Ice pack')}.click()`);
    await tapKnee();
    assert.ok(await evaluate('window.__doc.idle'),'With Reduce motion the tool appears at once');
    await evaluate(`localStorage.removeItem('anthropotomy_game_settings')`);
    await navigate('/student/games.html');
    // Task 8: the card, the badge, the menu rank, the case list header, a case file from the list, and a closed case.
    assert.ok(await waitFor(`document.querySelector('#gameGallery [data-game="barangay-doc"] .game-card-best')?.dataset.loaded==='true'`),'The card loads again');
    assert.equal(await evaluate(`document.querySelector('#gameGallery [data-game="barangay-doc"] .game-card-best-value').textContent`),'Rank: Student nurse · 1 of 1 cases closed','After the case the card counts it');
    assert.ok(await waitFor(`[...document.querySelectorAll('#badgeList .game-badge.is-earned .sd-ach-name')].some(e=>e.textContent==='First Patient')`),'The student has the First Patient badge');
    await navigate('/student/play.html?game=barangay-doc&seed=1');
    assert.ok(await on('tap'),'Barangay Doc loads for the menu checks');
    await evaluate(`document.getElementById('tapStart').click()`);
    assert.ok(await waitFor(`document.getElementById('menuBestRow').textContent==='Rank: Student nurse'`),'The menu shows the rank');
    await evaluate(`document.querySelector('#s-menu [data-action="new"]').click()`);
    assert.ok(await waitFor(`!!document.querySelector('#caseHeader .doc-rank')&&document.querySelector('#caseHeader .doc-kit').textContent==='X-ray lens'`),'The case list header shows the rank and the X-ray lens in the kit');
    await evaluate(`document.querySelector('#caseList .case-file-btn').click()`);
    assert.ok(await on('casefile'),'Case file opens from the list');
    assert.equal(await evaluate(`document.querySelectorAll('#caseFileBody tbody tr').length`),4,'The case file from the list has its 4 parts');
    assert.ok(await evaluate(`!document.querySelector('#gameStage canvas')`),'The case file from the list loads no 3D');
    await evaluate(`document.querySelector('#s-casefile .back').click()`);
    assert.ok(await on('cases'),'Back returns to the case list');
    assert.ok((await teacherApi('games/cases.php','POST',{game:'barangay-doc',case_key:'acl',open:false})).success,'The teacher closes the ACL case');
    await evaluate(`document.querySelector('#s-cases .back').click();document.querySelector('#s-menu [data-action="new"]').click()`);
    assert.ok(await waitFor(`document.querySelector('#caseList .case-tag')?.textContent==='Not open yet'&&document.querySelector('#caseList .case-pick').disabled`),'Review Focus 5: a closed case shows Not open yet and cannot be chosen');
    assert.equal(await evaluate(`document.getElementById('caseNotice').textContent`),"Your teacher hasn't opened a case yet.",'With every case closed the list says so');
    assert.ok((await teacherApi('games/cases.php','POST',{game:'barangay-doc',case_key:'acl',open:true})).success,'The teacher reopens it');
    await evaluate(`document.querySelector('#s-cases .back').click();document.querySelector('#s-menu [data-action="new"]').click()`);
    assert.ok(await waitFor(`!document.querySelector('#caseList .case-tag')&&!document.querySelector('#caseList .case-pick').disabled`),'A reopened case can be chosen');
    await navigate('/student/games.html');
}
// The Games page: one card per finished game (only Germ Smash) with the student's best, this week's points and the badges.
{
    assert.ok(await waitFor(`location.pathname==='/student/games.html'&&document.readyState==='complete'`),'Exit to Games opens the student Games page');
    const data=await gameBoard();
    assert.ok(await waitFor(`document.querySelector('#gameGallery .game-card-best')?.dataset.loaded==='true'`),'The gallery loads the best score');
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('#gameGallery .game-card')].map(c=>[c.dataset.game,c.querySelector('.game-card-title').textContent,c.querySelector('.game-card-desc').textContent,c.querySelector('a.game-play').getAttribute('href')])`),[['germ-smash','Germ Smash','Smash the germs, spare the good bacteria.','play.html?game=germ-smash'],['cell-runner','Cell Runner','Race through the bloodstream and deliver oxygen.','play.html?game=cell-runner'],['neuron-link','Neuron Link','Connect the brain to the muscle and fire the signal.','play.html?game=neuron-link'],['barangay-doc','Barangay Doc','Scan, treat and learn how body systems work together.','play.html?game=barangay-doc']],'The gallery shows a card for each finished game, whose Play button opens its play page');
    assert.equal(data.best.all_time,Math.max(startBest,...roundScores),'The saved best is the best round');
    assert.equal(await evaluate(`document.querySelector('#gameGallery .game-card-best-value').textContent`),fmt(data.best.all_time),'The card shows the best score just saved');
    assert.ok(await evaluate(`!/match pairs|sort it|beat the clock|unscramble|3d hunt/i.test(document.body.innerText+' '+[...document.querySelectorAll('*')].flatMap(e=>[...e.attributes].map(a=>a.value)).join(' '))`),'No element mentions Match Pairs, Sort It, Beat the Clock, Unscramble or 3D Hunt');
    assert.ok(await evaluate(`typeof THREE==='undefined'&&![...document.scripts].some(s=>/three|model-viewer|anatomy-layers/.test(s.src))`),'The Games page loads no 3D engine');
    assert.ok(await waitFor(`(()=>{const art=document.querySelector('#gameGallery .game-card-art'),img=art.querySelector('img'),drawn=art.querySelector('.game-card-fallback');return art.classList.contains('has-image')?img.naturalWidth>0:!img&&drawn.getBoundingClientRect().height>100&&drawn.textContent.replace(/\\s+/g,'')==='GermSmash';})()`),'The card shows its art: the image once it exists, a drawn panel with the title until then');
    const points=await evaluate(`fetch('/api/games/leaderboard.php').then(r=>r.json()).then(r=>r.data)`);
    assert.equal(await text('leaderboardTitle'),'This week in your section','Leaderboard heading');
    assert.ok(await waitFor(`document.querySelectorAll('#leaderboardList li.game-rank-row').length===${points.top.length}`),'This week\'s points board loads');
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('#leaderboardList li')].map(li=>[li.querySelector('.game-rank-pos').textContent,li.querySelector('.game-rank-name').textContent,li.querySelector('.game-rank-points').textContent,li.classList.contains('is-me')])`),points.top.map(r=>['#'+r.rank,r.full_name,`${r.points.toLocaleString('en-PH')} pts`,Number(r.user_id)===myId]),'The points board lists the top ten in order, the student\'s own row highlighted');
    const listedMe=points.top.some(r=>Number(r.user_id)===myId);
    assert.equal(await evaluate(`document.getElementById('leaderboardMe').hidden`),listedMe,'Only a student outside the top ten gets the You line');
    if(!listedMe)assert.equal(await text('leaderboardMe'),`You: #${points.me.rank} · ${points.me.points.toLocaleString('en-PH')} points`,'The You line');
    assert.equal(await text('badgesTitle'),'Badges','Badges heading');
    assert.ok(await waitFor(`document.querySelectorAll('#badgeList .game-badge.is-earned').length>0&&document.querySelectorAll('#badgeList .game-badge:not(.is-earned)').length>0`),'The badges list shows earned and locked badges');
    assert.ok(await evaluate(`[...document.querySelectorAll('#badgeList .game-badge.is-earned .sd-ach-name')].some(e=>e.textContent==='<i>Browser badge</i>'&&!e.children.length)`),'The badge earned in the round is listed, its title as text');
    assert.ok(await evaluate(`[...document.querySelectorAll('#badgeList .game-badge:not(.is-earned)')].some(b=>/\\d[\\d,]* \\/ [\\d,]+/.test(b.textContent))`),'A locked badge shows progress toward its target');
    await call('Emulation.setDeviceMetricsOverride',{width:375,height:812,deviceScaleFactor:1,mobile:true});
    await pause(400);
    assert.ok(await evaluate('document.documentElement.scrollWidth<=innerWidth+1'),'The Games page fits a 375px phone');
    await call('Emulation.clearDeviceMetricsOverride');
    await pause(300);
    await evaluate(`document.querySelector('#gameGallery a.game-play').click()`);
    assert.ok(await waitFor(`location.pathname==='/student/play.html'&&location.search==='?game=germ-smash'&&!document.getElementById('s-tap').hidden`),'Play opens Germ Smash on its own page');
    assert.equal(await evaluate('typeof window.__gameDebug'),'undefined','No debug hook without ?seed=');
    // An unknown game says so and leads back to the Games page.
    for(const key of ['nope','constructor','']){
        await navigate('/student/play.html?game='+key);
        assert.ok(await waitFor(`!document.getElementById('s-missing').hidden`),'An unknown game shows its own screen: '+key);
        assert.ok((await evaluate('document.body.innerText')).includes("That game doesn't exist"),'It says the game does not exist');
        assert.ok(await evaluate(`document.getElementById('missingExit').getClientRects().length>0`),'It offers a way back to the Games page');
    }
    await evaluate(`document.getElementById('missingExit').click()`);
    assert.ok(await waitFor(`location.pathname==='/student/games.html'`),'Back to Games takes a student to the student Games page');
    assert.deepEqual(errors.slice(gameErrorsBefore),[],'No uncaught exceptions on the game pages');
    checked++;
}
for(const page of ['dashboard','lessons','quiz','progress','scores','notifications','settings','anatomy']){
    await navigate('/student/'+page+'.html');
    assert.ok(!(await evaluate('location.pathname')).includes('login.html'),'Student stays authenticated: '+page);
    if(page==='quiz'){
        await evaluate(`initiateQuiz(${browserQuiz})`);
        assert.equal(await evaluate('questions.length'),1,'Quiz questions loaded');
        await evaluate(`(async()=>{handleIdentificationInput('BrowserTerm');await saveQuizDraft();})()`);
        const previous=await evaluate('currentSubmissionId');
        await navigate('/student/quiz.html');await evaluate(`initiateQuiz(${browserQuiz})`);
        assert.equal(await evaluate('currentSubmissionId'),previous,'Browser resumes same attempt');
        assert.equal(await evaluate('userAnswers[0].response_text'),'BrowserTerm','Browser restores saved answer');
        await evaluate('submitQuiz()');
        assert.equal(await evaluate(`document.getElementById('resultScore').textContent`),'100%','Quiz submission displays correct result');
    }
    if(page==='anatomy'){
        for(let i=0;i<25;i++){if(await evaluate('AnatomyViewer.hasVisibleLayer()'))break;await new Promise(resolve=>setTimeout(resolve,400));}
        assert.equal(await evaluate('AnatomyData.systems[0].description'),'Database description');
        assert.ok(await evaluate('AnatomyViewer.hasVisibleLayer()'),'Real GLB model loaded');
        assert.ok(await evaluate('document.documentElement.scrollHeight<=innerHeight+1'),'Explorer page does not scroll');
        // test-system has no data.js entry, so it has no functions (a clicked bone shows its own).
        assert.equal(await evaluate(`document.getElementById('sysFunctions').hidden`),true,'Empty functions section hides');
        // The viewer ends at the inner edge of the stage frame (minimal-portal.css --mn-d, in rem; no frame on narrow screens).
        assert.ok(await evaluate(`(()=>{const r=document.getElementById('explorer').getBoundingClientRect(),t=document.getElementById('systemsToggle').getBoundingClientRect(),frame=(parseFloat(getComputedStyle(document.body).getPropertyValue('--mn-d'))||0)*parseFloat(getComputedStyle(document.documentElement).fontSize);return Math.abs(r.bottom-(innerHeight-frame))<=1&&document.getElementById('systemsToggle').contains(document.elementFromPoint(t.left+t.width/2,t.top+t.height/2));})()`),'Viewer fills the content area and the top bar covers none of its controls');
        assert.equal(await evaluate(`document.querySelectorAll('.model-tools, #zoomIn, #exportModel, .page-content').length`),0,'No text buttons below the viewer');
        assert.equal(await evaluate(`document.querySelector('[data-action="zoom-in"]').disabled`),false,'Tools enabled with a model');
        const desktop={width:1280,height:800,deviceScaleFactor:1,mobile:false};
        await call('Emulation.setDeviceMetricsOverride',desktop);
        await evaluate(`localStorage.removeItem('anatomy.panelOpen')`);
        await navigate('/student/anatomy.html');
        assert.equal(await evaluate(`document.querySelector('[data-action="info"]').getAttribute('aria-expanded')`),'true','Panel opens by default on desktop');
        const canvasWidth=await evaluate(`document.getElementById('anatomyCanvas').clientWidth`);
        await evaluate(`document.querySelector('[data-action="info"]').click()`);
        assert.equal(await evaluate(`document.querySelector('[data-action="info"]').getAttribute('aria-expanded')`),'false');
        assert.equal(await evaluate(`document.getElementById('anatomyCanvas').clientWidth`),canvasWidth,'Panel does not resize the canvas');
        await navigate('/student/anatomy.html');
        assert.equal(await evaluate(`document.getElementById('infoPanel').classList.contains('is-open')`),false,'Panel state persists after reload');
        await evaluate(`document.querySelector('[data-action="info"]').click()`);
        assert.equal(await evaluate(`localStorage.getItem('anatomy.panelOpen')`),'1');
        for(let i=0;i<25;i++){if(await evaluate('AnatomyViewer.hasVisibleLayer()'))break;await new Promise(resolve=>setTimeout(resolve,400));}
        // Force the fallback path so the check is deterministic; native fullscreen is verified manually.
        await evaluate(`(()=>{const e=document.getElementById('explorer');e.requestFullscreen=undefined;e.webkitRequestFullscreen=undefined;document.querySelector('[data-action="fullscreen"]').click();})()`);
        await new Promise(resolve=>setTimeout(resolve,300));
        assert.ok(await evaluate(`document.getElementById('explorer').classList.contains('is-pseudo-fullscreen')`),'Fullscreen fallback is active');
        assert.ok(await evaluate(`getComputedStyle(document.querySelector('.toolbar')).visibility==='visible'&&getComputedStyle(document.getElementById('infoPanel')).visibility==='visible'`),'Toolbar and panel stay visible in fullscreen');
        await call('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
        await new Promise(resolve=>setTimeout(resolve,300));
        assert.equal(await evaluate(`document.getElementById('explorer').classList.contains('is-pseudo-fullscreen')`),false,'Escape leaves fullscreen');
        await evaluate(`window.__saved=null;window.__click=HTMLAnchorElement.prototype.click;HTMLAnchorElement.prototype.click=function(){if(this.download){window.__saved=this.download;return;}return window.__click.call(this);};document.querySelector('[data-action="save"]').click()`);
        for(let i=0;i<20&&!(await evaluate('window.__saved'));i++)await new Promise(resolve=>setTimeout(resolve,150));
        await evaluate(`HTMLAnchorElement.prototype.click=window.__click`);
        assert.match(await evaluate('window.__saved')||'',/^anatomy-test-system-\d{8}\.png$/,'Save image downloads a PNG named after the system and date');
        await evaluate(`document.querySelector('[data-action="reset"]').focus()`);
        await new Promise(resolve=>setTimeout(resolve,400));
        assert.equal(await evaluate(`getComputedStyle(document.querySelector('[data-action="reset"]'),'::after').opacity`),'1','Tooltip shows on keyboard focus');
        const chip=await evaluate(`document.querySelector('.system-chip[aria-checked="true"]').dataset.system`);
        const before=await evaluate('AnatomyViewer.renderer.info.memory.geometries');
        await evaluate(`document.querySelector('.system-chip[aria-checked="true"]').click()`);
        await new Promise(resolve=>setTimeout(resolve,300));
        assert.equal(await evaluate(`AnatomyViewer.layerState(${JSON.stringify(chip)})`),null,'Switching off disposes the layer');
        assert.ok(await evaluate('AnatomyViewer.renderer.info.memory.geometries')<before,'Geometries are released');
        assert.equal(await evaluate(`document.querySelector('[data-action="zoom-in"]').disabled`),true,'Tools disabled without a visible model');
        assert.equal(await evaluate(`document.querySelector('[data-action="fullscreen"]').disabled`),false,'Fullscreen stays enabled');
        await evaluate(`(()=>{const c=document.querySelector('.system-chip[data-system=${JSON.stringify(chip)}]');c.click();c.click();})()`);
        await new Promise(resolve=>setTimeout(resolve,4000));
        assert.equal(await evaluate('AnatomyViewer.world.children.length'),0,'A model switched off mid-download never joins the scene');
        await evaluate(`document.querySelector('.system-chip[data-system=${JSON.stringify(chip)}]').click()`);
        for(let i=0;i<25;i++){if(await evaluate('AnatomyViewer.hasVisibleLayer()'))break;await new Promise(resolve=>setTimeout(resolve,400));}
        await evaluate(`AnatomyExplorer.selectPart([...AnatomyViewer.layerState(${JSON.stringify(chip)}).parts.values()][0])`);
        for(let i=0;i<40&&!(await evaluate(`!document.getElementById('selectedPart').hidden&&document.getElementById('selectedPartTitle').textContent.trim().length>0`));i++)await new Promise(resolve=>setTimeout(resolve,250));
        assert.ok(await evaluate(`!document.getElementById('selectedPart').hidden&&document.getElementById('selectedPartTitle').textContent.trim().length>0`),'Clicking a part shows its name in the panel');
        assert.equal(await evaluate(`document.getElementById('sysDescription').hidden`),false,'Description shows');
        assert.ok(await evaluate(`[...document.querySelectorAll('#sysSources a')].every(a=>a.target==='_blank'&&a.rel==='noopener noreferrer'&&/^https?:/.test(a.href))`),'Source links are safe');
        assert.ok(await evaluate(`(()=>{const b=document.querySelector('.part-trivia');return !b||b.hidden||b.querySelector('p').textContent.trim().length>0;})()`),'The trivia bubble is never shown empty');
        const shot=await call('Page.captureScreenshot',{format:'png'});fs.writeFileSync('.runtime/student-anatomy.png',Buffer.from(shot.data,'base64'));
        await call('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
        await new Promise(resolve=>setTimeout(resolve,300));
        assert.ok(await evaluate('document.documentElement.scrollWidth <= innerWidth+1'),'Mobile anatomy page fits viewport');
        assert.equal(await evaluate(`document.querySelector('.toolbar').getAttribute('aria-orientation')`),'horizontal','Mobile toolbar is horizontal');
        await call('Emulation.setDeviceMetricsOverride',desktop);
        await new Promise(resolve=>setTimeout(resolve,300));
        assert.equal(await evaluate(`document.querySelector('.toolbar').getAttribute('aria-orientation')`),'vertical','Desktop toolbar is vertical again');
        await call('Emulation.clearDeviceMetricsOverride');
    }
    checked++;
}
// The teacher's Cases tab (Barangay Doc, slice 1, Task 8).
{
    await evaluate(`Auth.logout()`);
    await pause(700);
    await navigate('/login.html');
    await evaluate(`document.getElementById('username').value=${JSON.stringify(credentials.username)};document.getElementById('password').value=${JSON.stringify(credentials.password)};handleLogin();`);
    assert.ok(await waitFor(`location.pathname.startsWith('/teacher/')`),'The teacher signs in again');
    await navigate('/teacher/games.html#cases');
    assert.ok(await waitFor(`document.getElementById('tab-cases').getAttribute('aria-selected')==='true'&&!document.getElementById('casesTableWrap').hidden`),'The Cases tab opens from the address and loads');
    assert.ok(await evaluate(`!!document.getElementById('casesSection').options.length`),'The Cases tab has a section picker');
    assert.ok(await evaluate(`[...document.querySelectorAll('#casesRows tr')].some(r=>r.querySelector('[aria-label="3 of 3 stars"]'))`),"The student's best (90) shows 3 stars");
    const toggle=`document.querySelector('#casesHead [role="switch"]')`;
    assert.equal(await evaluate(`${toggle}.getAttribute('aria-checked')`),'true','The ACL case starts open');
    await evaluate(`${toggle}.click()`);
    assert.ok(await waitFor(`${toggle}.getAttribute('aria-checked')==='false'&&document.body.innerText.includes('Game-day ACL is closed')`),'Closing a case saves and says so');
    await navigate('/teacher/games.html#cases');
    assert.ok(await waitFor(`${toggle}?.getAttribute('aria-checked')==='false'`),'The closed case stays closed after a reload');
    await evaluate(`${toggle}.click()`);
    assert.ok(await waitFor(`${toggle}.getAttribute('aria-checked')==='true'`),'Reopening it saves');
    await evaluate(`document.getElementById('tab-badges').click()`);
    assert.ok(await waitFor(`[...document.getElementById('badgeMetric').options].some(o=>o.textContent==='Cases closed')`),'The badge goal list offers Cases closed');
}
await call('Page.close');socket.close();
assert.deepEqual(errors,[],'No uncaught browser exceptions');
console.log(`Browser pages checked: ${checked}; real GLB load and mobile layout passed.`);
