import {createServer} from 'node:http';
import {readFile,writeFile} from 'node:fs/promises';
import {dirname,join,resolve,sep,extname} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const {chromium}=await import(pathToFileURL(join(process.env.USERPROFILE,'.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs')).href);
const dist=join(root,'dist');const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml'};
const server=createServer(async(req,res)=>{try{const url=new URL(req.url,'http://localhost');const path=resolve(dist,'.'+decodeURIComponent(url.pathname==='/'?'/index.html':url.pathname));if(!path.startsWith(dist+sep))throw Error();const data=await readFile(path);res.writeHead(200,{'Content-Type':mime[extname(path)]||'application/octet-stream'});res.end(data)}catch{res.writeHead(404);res.end()}});
await new Promise(done=>server.listen(0,'127.0.0.1',done));
const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'});
const checks=[];
try {
 for(const surface of ['candidate','notice-popup']) {
  const page=await browser.newPage();
  await page.addInitScript(()=>{
   window.isTauri=true;window.testCallbacks={};window.testListeners={};window.testPresentations=[];window.testReject=1;window.testSnapshot={visible:false,revision:0,generation:1};window.testNativeVisible=true;
   window.__TAURI_INTERNALS__={
    transformCallback(callback){const id=Object.keys(window.testCallbacks).length+1;window.testCallbacks[id]=callback;return id},
    unregisterCallback(){},
    async invoke(command,args){
     if(command==='plugin:event|listen'){window.testListener=window.testCallbacks[args.handler];window.testListeners[args.event]=window.testListener;return 1}
     if(command==='plugin:event|unlisten')return;
     if(command==='popup_snapshot')return {...window.testSnapshot,nativeVisible:window.testNativeVisible};
     if(command==='popup_present'){window.testPresentations.push(args);if(window.testReject>0){window.testReject--;throw Error('temporarily unavailable')}window.testNativeVisible=true;return}
     throw Error(command);
    }
   };
  });
  await page.goto(`http://127.0.0.1:${server.address().port}/surfaces.html?${surface}`);
  await page.waitForFunction(()=>!!window.testListener);
  const emit=frame=>page.evaluate(({frame,surface})=>{if(frame.generation>window.testSnapshot.generation||(frame.generation===window.testSnapshot.generation&&frame.revision>=window.testSnapshot.revision))window.testSnapshot=frame;window.testListeners[`engine-${surface}`]({event:`engine-${surface}`,id:1,payload:frame})},{frame,surface});
  assert.deepEqual(await page.evaluate(()=>Object.keys(window.testListeners)),[`engine-${surface}`]);
  checks.push(`${surface}: subscribes only to its own surface`);
  const frame={visible:true,revision:9,generation:1,source:'new',values:['私'],readings:['わたし'],row:0,text:'new',kind:'conversion'};
  await emit(frame);await page.waitForFunction(()=>window.testPresentations.length===2);
  assert.equal(await page.evaluate(()=>window.testPresentations[1].generation),1);checks.push(`${surface}: failed native display retried`);
  await emit(frame);await page.waitForFunction(()=>window.testPresentations.length===3);checks.push(`${surface}: identical frame reissues native display`);
  await emit({visible:false,revision:1,generation:2});
  await emit({...frame,revision:1,generation:2});await page.waitForFunction(()=>window.testPresentations.length===4);
  checks.push(`${surface}: engine restart accepts reset revision`);
  await emit({...frame,revision:100,generation:1,text:'stale',source:'stale'});
  await page.waitForTimeout(150);assert.equal(await page.evaluate(()=>window.testPresentations.length),4);assert.equal(await page.getByText('stale',{exact:true}).count(),0);
  checks.push(`${surface}: late previous-engine frames ignored`);
  await page.evaluate(()=>window.testReject=10);await emit({...frame,revision:2,generation:2});
  await page.waitForFunction(()=>window.testPresentations.length===5);
  await emit({visible:false,revision:3,generation:2});await page.waitForTimeout(350);
  assert.equal(await page.evaluate(()=>window.testPresentations.length),5);checks.push(`${surface}: hide cancels pending retry`);
  await page.evaluate(frame=>{window.testReject=0;window.testSnapshot={...frame,generation:2,revision:4}},frame);
  await page.waitForFunction(()=>window.testPresentations.length===6);
  checks.push(`${surface}: missed show event recovered from host state`);
  await page.evaluate(()=>window.testNativeVisible=false);
  await page.waitForFunction(()=>window.testPresentations.length===7);
  checks.push(`${surface}: OS-hidden native window redisplayed`);
  await page.evaluate(()=>window.testSnapshot={visible:false,revision:5,generation:2});
  await page.waitForFunction(()=>!document.querySelector('.candidate-popup,.notice-popup'));
  checks.push(`${surface}: missed hide event recovered`);
  await page.close();
 }
 await writeFile(join(root,'verification/popup-recovery.json'),JSON.stringify({passed:true,checks},null,2));console.log(JSON.stringify({passed:true,checks}));
} finally {await browser.close();server.close()}
