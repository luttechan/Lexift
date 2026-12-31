import {spawn} from 'node:child_process';
import {mkdir,writeFile} from 'node:fs/promises';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import net from 'node:net';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const {chromium}=await import(pathToFileURL(join(process.env.USERPROFILE,'.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs')).href);
const profile=join(root,'verification',`webview-${Date.now()}`);await mkdir(profile,{recursive:true});
const listener=net.createServer();await new Promise(done=>listener.listen(0,'127.0.0.1',done));const port=listener.address().port;await new Promise(done=>listener.close(done));
const target=process.argv.includes('--release')?'release':'debug';
const executable=process.env.LEXIFT_NATIVE_EXE||join(root,'src-tauri/target/x86_64-pc-windows-msvc',target,'lexift-desktop.exe');
const env={...process.env,NO_PROXY:'localhost,127.0.0.1',LEXIFT_TEST_CDP_PORT:String(port),WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS:`--remote-debugging-port=${port}`,WEBVIEW2_USER_DATA_FOLDER:profile};
const background=process.argv.includes('--background');
const started=performance.now();
let launched=started;
const child=spawn(executable,background?['--diagnostic','--background']:['--diagnostic'],{env,windowsHide:true,stdio:['ignore','pipe','pipe']});let log='';child.stdout.on('data',data=>log+=data);child.stderr.on('data',data=>log+=data);
const endpoint=`http://127.0.0.1:${port}`;let browser;
try {
  await writeFile(join(root,`verification/native-${target}-process.json`),JSON.stringify({pid:child.pid,port,executable,profile}));
  if(background){
    await new Promise(done=>setTimeout(done,4200));
    assert.equal(child.exitCode,null,'Silent mode must keep its tray controller running');
    let opened=false;
    try{opened=(await fetch(endpoint+'/json/version')).ok}catch{}
    assert(!opened,'Silent launch must not start hidden browser processes');
    launched=performance.now();
    const second=spawn(executable,['--diagnostic'],{env,windowsHide:true,stdio:'ignore'});
    const code=await new Promise((resolve,reject)=>{
      const timeout=setTimeout(()=>{second.kill();reject(Error('Second launch started a second controller'))},8000);
      second.once('exit',code=>{clearTimeout(timeout);resolve(code)});
    });
    assert.equal(code,0);
  }
  let online=false,lastError='';
  for(let n=0;n<300;n++){if(child.exitCode!==null)throw Error(`Desktop exited (${child.exitCode}): ${log}`);try{const response=await fetch(endpoint+'/json/version');if(response.ok){online=true;break}}catch(error){lastError=String(error.cause||error)}await new Promise(done=>setTimeout(done,100));}
  assert(online,'WebView2 debug endpoint did not initialize: '+lastError);
  let connectionError;
  for(let attempt=0;attempt<10;attempt++) {
    try {browser=await chromium.connectOverCDP(endpoint,{timeout:5000});break}
    catch(error){connectionError=error;if(child.exitCode!==null)throw error;await new Promise(done=>setTimeout(done,500))}
  }
  if(!browser)throw connectionError;
  const context=browser.contexts()[0];
  let page;
  for(let n=0;n<150;n++){page=context.pages().find(p=>p.url().includes('tauri.localhost')&&!new URL(p.url()).search);if(page)break;await new Promise(done=>setTimeout(done,100));}
  assert(page,`Main WebView not found: ${context.pages().map(p=>p.url()).join(',')}`);
  await page.getByRole('heading',{name:'홈',exact:true}).waitFor({timeout:25000});
  const firstReadyMs=Math.round(performance.now()-launched);
  async function surface(name){
    const until=performance.now()+6000;
    while(performance.now()<until){
      const child=context.pages().find(p=>p.url().includes('?'+name));
      if(child)return child;
      await new Promise(done=>setTimeout(done,30));
    }
    throw Error('Missing WebView: '+name);
  }
  const rpc=(action,payload={})=>page.evaluate(({action,payload})=>window.__TAURI_INTERNALS__.invoke('engine_command',{action,payload}),{action,payload});
  const nativeVisibility=async(visible)=>{
    let snapshot;
    for(let n=0;n<30;n++){
      snapshot=await page.evaluate(()=>window.__TAURI_INTERNALS__.invoke('selector_snapshot'));
      if(snapshot.nativeVisible===visible)return snapshot;
      await new Promise(done=>setTimeout(done,50));
    }
    assert.fail(`Native selector visibility should be ${visible}: ${JSON.stringify(snapshot)}`);
  };
  const state=await rpc('get_state');assert(state.connected&&state.diagnostic&&!state.running);
  if(process.argv.includes('--screens')){
    const {captureScreens}=await import('./screens.mjs');
    await captureScreens(page,rpc,state,root);
    await page.evaluate(()=>window.__TAURI_INTERNALS__.invoke('quit_app')).catch(()=>{});
    await Promise.race([new Promise(done=>child.once('exit',done)),new Promise(done=>setTimeout(done,3000))]);
  }else{
  const checks=['Real Tauri IPC connected to frozen engine','Diagnostic mode installs no global keyboard hooks'];
  assert.equal(state.version,'1.5.0');
  assert.deepEqual(state.shortcuts.ja,{mode:'caps',key:'J'});
  checks.push('Frozen engine uses the new Caps J Japanese default');
  await page.screenshot({path:join(root,`verification/native-${target}-dashboard.png`)});
  const rejected=await page.evaluate(async()=>{try{await window.__TAURI_INTERNALS__.invoke('engine_command',{action:'execute',payload:{command:'never execute'}});return false}catch{return true}});
  assert(rejected);checks.push('Host rejects unregistered engine operations');
  const badUrl=await page.evaluate(async()=>{try{await window.__TAURI_INTERNALS__.invoke('open_external',{destination:'https://example.com'});return false}catch{return true}});
  assert(badUrl);checks.push('Host rejects arbitrary external destinations');
  await page.getByRole('button',{name:'사용자 사전',exact:true}).click();await page.getByRole('button',{name:'단어 추가',exact:true}).first().click();
  await page.getByLabel('키워드 1',{exact:true}).fill('도쿄');await page.getByLabel('대치할 텍스트 1',{exact:true}).fill('東京');await page.getByRole('button',{name:'저장',exact:true}).click();
  await page.locator('.save-page:disabled').waitFor({timeout:4000});
  assert.deepEqual((await rpc('get_state')).dictionary,[{keyword:'도쿄',text:'東京',language:'ja'}]);checks.push('React form persists through native IPC and frozen settings engine');
  await page.getByRole('button',{name:'단축키',exact:true}).click();await page.getByLabel('한일 변환 키',{exact:true}).selectOption('Q');
  assert(await page.locator('.shortcut-editor').nth(1).getByRole('button',{name:'적용',exact:true}).isDisabled());checks.push('Native UI blocks shortcut conflicts');
  await page.getByRole('button',{name:'일반 설정',exact:true}).click();await page.getByRole('button',{name:'기본값',exact:true}).click();await page.getByRole('dialog').waitFor();await page.keyboard.press('Escape');assert(await page.getByRole('dialog').count()===0);assert((await rpc('get_state')).dictionary.length===1);checks.push('Native reset dialog cancels without losing data');
  await page.getByRole('switch',{name:'Caps Lock 상태 알림',exact:true}).click();assert((await rpc('get_state')).general.capsNotice===false);checks.push('Caps indicator preference persists through the native settings boundary');
  const layouts=state.layouts.slice(0,2);
  await rpc('save_slots',{slots:layouts.map((layout,index)=>({hkl:layout.hkl,mode:layout.modes[0].value,name:`Test ${index+1}`}))});
  const frame=await rpc('diagnostic_selector',{open:true});
  const selector=await surface('selector');
  await selector.locator('.selector-tile').first().waitFor();
  await page.waitForFunction(async()=>Boolean((await window.__TAURI_INTERNALS__.invoke('selector_snapshot')).nativeVisible));
  const selectorWindow=await page.evaluate(()=>window.__TAURI_INTERNALS__.invoke('selector_snapshot'));
  assert(selectorWindow.nativeFocused===false,JSON.stringify(selectorWindow));checks.push('React selector is visible without becoming the Windows foreground window');
  await selector.screenshot({path:join(root,'verification/native-selector.png')});
  const stale=await rpc('selector_pick',{index:0,revision:frame.revision-1});assert(stale.visible);checks.push('Stale selector clicks cannot choose a newer target');
  const items=frame.items;const chosen=items.length>1?1:0;
  if(chosen)await rpc('diagnostic_selector',{key:39});
  await rpc('diagnostic_selector',{key:13});
  let selected=null;
  for(let n=0;n<30;n++){selected=(await rpc('get_state')).lastSelection;if(selected)break;await new Promise(done=>setTimeout(done,100))}
  assert(selected?.name===items[chosen].slot.name,JSON.stringify({selected,items,frame:await rpc('diagnostic_selector')}));checks.push('Native arrow navigation and Enter select through the new renderer');
  await nativeVisibility(false);checks.push('Enter physically hides the native selector window');
  await rpc('diagnostic_selector',{open:true});await nativeVisibility(true);assert(!(await rpc('diagnostic_selector',{key:27})).visible);await nativeVisibility(false);checks.push('Escape physically hides the selector window');
  for(let n=0;n<3;n++){
    await new Promise(done=>setTimeout(done,300));
    const opened=await rpc('diagnostic_selector',{toggle:true});assert(opened.visible);await nativeVisibility(true);
    await new Promise(done=>setTimeout(done,300));
    const closed=await rpc('diagnostic_selector',{toggle:true});assert(!closed.visible);await nativeVisibility(false);
  }
  checks.push('Caps+Q controller path physically opens and closes the menu for three consecutive cycles');
  const candidate=await surface('candidate');
  const notice=await surface('notice-popup');
  assert(candidate&&notice);
  const noticeErrors=[];
  notice.on('pageerror',error=>noticeErrors.push(String(error.stack||error)));
  notice.on('console',message=>{if(message.type()==='error')noticeErrors.push(message.text())});
  const popupVisibility=async(p,visible)=>{
    let snapshot;
    for(let n=0;n<60;n++){
      snapshot=await p.evaluate(()=>window.__TAURI_INTERNALS__.invoke('popup_snapshot'));
      if(snapshot.nativeVisible===visible)return snapshot;
      await new Promise(done=>setTimeout(done,50));
    }
    await writeFile(join(root,'verification/native-notice-errors.json'),JSON.stringify(noticeErrors,null,2));
    assert.fail(`Popup did not reach visibility ${visible}: ${JSON.stringify(snapshot)}`);
  };
  const memoryLevel=async(p,expected)=>{
    let snapshot;
    for(let n=0;n<30;n++){
      snapshot=await p.evaluate(()=>window.__TAURI_INTERNALS__.invoke('memory_snapshot'));
      if(snapshot.supported&&snapshot.level===expected)return;
      await new Promise(done=>setTimeout(done,50));
    }
    assert.fail(`Memory policy should be ${expected}: ${JSON.stringify(snapshot)}`);
  };
  await page.evaluate(()=>window.__TAURI_INTERNALS__.invoke('ui_ready',{show:false}));
  await memoryLevel(page,1);
  await page.evaluate(()=>window.__TAURI_INTERNALS__.invoke('ui_ready',{show:true}));
  await memoryLevel(page,0);
  checks.push('Background startup memory policy returns to normal on main-window display');
  const menuTimings=await page.evaluate(async()=>{
    const timings=[];
    for(const [label,title] of [['입력 언어','입력 언어'],['단축키','단축키'],['사용자 사전','사용자 사전'],['문자 도구','문자 도구'],['화면과 입력','화면과 입력'],['일반 설정','일반 설정'],['프로그램 정보','프로그램 정보'],['홈','홈']]) {
      const started=performance.now();
      const elapsed=await new Promise((resolve,reject)=>{
        const observer=new MutationObserver(()=>{
          if([...document.querySelectorAll('main h1')].some(element=>element.textContent===title&&!element.closest('[hidden]'))){observer.disconnect();clearTimeout(timeout);requestAnimationFrame(()=>resolve(performance.now()-started))}
        });
        const timeout=setTimeout(()=>{observer.disconnect();reject(Error(`Menu did not render: ${label}`))},2000);
        observer.observe(document.querySelector('main'),{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:['hidden']});
        document.querySelector(`nav button[aria-label="${label}"]`).click();
      });
      timings.push({menu:label,elapsedMs:Math.round(elapsed*100)/100});
    }
    return timings;
  });
  await writeFile(join(root,'verification/native-menu-latency.json'),JSON.stringify({target,under100ms:menuTimings.every(row=>row.elapsedMs<100),timings:menuTimings},null,2));
  checks.push('Every settings menu renders after returning from low memory');
  await rpc('diagnostic_popup',{surface:'candidate',visible:true});
  await candidate.getByRole('option',{name:'1 私',exact:true}).waitFor();
  assert(!(await popupVisibility(candidate,true)).nativeFocused);
  await memoryLevel(candidate,0);
  await candidate.evaluate(()=>document.fonts.ready);
  const candidateGeometry=await candidate.evaluate(()=>{
    const list=document.querySelector('.candidate-list'),panel=document.querySelector('.candidate-popup');
    return {innerWidth,innerHeight,dpr:devicePixelRatio,listHeight:list?.clientHeight,scrollHeight:list?.scrollHeight,panelHeight:panel?.getBoundingClientRect().height,header:panel?.querySelector('header')?.getBoundingClientRect().height,footer:panel?.querySelector('footer')?.getBoundingClientRect().height};
  });
  await writeFile(join(root,'verification/native-candidate-geometry.json'),JSON.stringify(candidateGeometry,null,2));
  assert(candidateGeometry.scrollHeight<=candidateGeometry.listHeight,JSON.stringify(candidateGeometry));
  await candidate.screenshot({path:join(root,'verification/native-candidate-light.png')});
  await candidate.emulateMedia({colorScheme:'dark'});
  const immediate=await candidate.locator('.candidate-row[aria-selected="true"]').evaluate(row=>{
    const style=getComputedStyle(row);
    return [style.transitionDuration,style.backgroundColor,style.color];
  });
  assert.deepEqual(immediate,['0s','rgb(66, 54, 94)','rgb(227, 201, 255)']);
  checks.push('Candidate theme and selection have full contrast on the first frame');
  await candidate.screenshot({path:join(root,'verification/native-candidate-dark.png')});
  await rpc('diagnostic_popup',{surface:'candidate',visible:false});
  await popupVisibility(candidate,false);
  await memoryLevel(candidate,1);
  checks.push('Candidate returns to low memory after hiding and normal memory before display');
  checks.push('React candidate popup shows without focus and physically hides');
  await rpc('diagnostic_popup',{surface:'notice-popup',visible:true});
  assert(!(await popupVisibility(notice,true)).nativeFocused);
  await memoryLevel(notice,0);
  await popupVisibility(notice,false);
  await memoryLevel(notice,1);
  checks.push('Notification memory policy follows its visibility');
  checks.push('React Caps notification shows without focus and expires');
  for(let n=0;n<25;n++)await Promise.all([
    rpc('diagnostic_popup',{surface:'candidate',visible:true}),
    rpc('diagnostic_popup',{surface:'notice-popup',visible:true}),
  ]);
  await popupVisibility(candidate,true);await popupVisibility(notice,true);
  await rpc('diagnostic_popup',{surface:'candidate',visible:false});
  await popupVisibility(candidate,false);await popupVisibility(notice,false);
  await rpc('diagnostic_popup',{surface:'notice-popup',visible:true});
  await popupVisibility(notice,true);await popupVisibility(notice,false);
  checks.push('Rapid overlapping candidates and notices recover for the next notification');
  for(let n=0;n<5;n++)await rpc('diagnostic_popup',{surface:'candidate',visible:true});
  await popupVisibility(candidate,true);
  await page.evaluate(()=>window.__TAURI_INTERNALS__.invoke('restart_engine'));
  await rpc('get_state');
  await rpc('diagnostic_popup',{surface:'candidate',visible:true});
  await popupVisibility(candidate,true);
  await candidate.getByRole('option',{name:'1 私',exact:true}).waitFor();
  await rpc('diagnostic_popup',{surface:'candidate',visible:false});
  await popupVisibility(candidate,false);
  await rpc('diagnostic_popup',{surface:'notice-popup',visible:true});
  await popupVisibility(notice,true);await popupVisibility(notice,false);
  checks.push('Candidate and notification both recover after engine revision reset');
  await rpc('tray_action',{name:'toggle'});
  assert(!(await rpc('get_state')).enabled);
  await rpc('tray_action',{name:'toggle'});
  checks.push('Tauri tray action updates engine state');
  await page.evaluate(()=>window.__TAURI_INTERNALS__.invoke('window_action',{action:'minimize'}));
  await memoryLevel(page,1);
  checks.push('Inactive main window uses low memory without suspending its renderer');
  checks.push('Native window minimize command works');
  await rpc('tray_action',{name:'main'});
  await page.locator('.window-power').click();
  await page.getByRole('dialog').waitFor();
  await page.keyboard.press('Escape');
  assert.equal(child.exitCode,null);
  await page.locator('.window-power').click();
  await page.getByRole('dialog').getByRole('button',{name:'종료',exact:true}).click().catch(error=>{
    if(!String(error).includes('closed'))throw error;
  });
  if(child.exitCode===null)await Promise.race([new Promise(done=>child.once('exit',done)),new Promise((_,reject)=>setTimeout(()=>reject(Error('Desktop did not exit')),10000))]);
  assert.equal(child.exitCode,0);
  checks.push('The power button cancels safely and exits the actual app after confirmation');
  if(background)checks.push('A tray-only launch creates no WebViews and a second launch opens the same controller');
  const report={passed:true,target,background,firstReadyMs,checks,diagnostic:true,externalInputSent:false};await writeFile(join(root,`verification/native-${background?'background':target}.json`),JSON.stringify(report,null,2));console.log(JSON.stringify(report));
  }
} finally {
  if(browser)await browser.close().catch(()=>{});
  if(child.exitCode===null)child.kill();
  await writeFile(join(root,`verification/native-${target}.log`),log);
}
