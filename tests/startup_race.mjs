import {createServer} from 'node:http';
import {readFile,writeFile} from 'node:fs/promises';
import {dirname,join,resolve,sep,extname} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..'),dist=join(root,'dist');
const {chromium}=await import(pathToFileURL(join(process.env.USERPROFILE,'.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs')).href);
const server=createServer(async(req,res)=>{try{const p=resolve(dist,'.'+new URL(req.url,'http://localhost').pathname.replace(/\/$/,'/index.html'));if(!p.startsWith(dist+sep))throw Error();const data=await readFile(p);res.writeHead(200,{'Content-Type':({'.js':'text/javascript','.css':'text/css','.html':'text/html','.svg':'image/svg+xml'})[extname(p)]||'application/octet-stream'});res.end(data)}catch{res.writeHead(404);res.end()}});
await new Promise(done=>server.listen(0,'127.0.0.1',done));
const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'});
const checks=[];
try {
 for(const outcome of ['resolve','reject']) {
  const page=await browser.newPage();
  await page.addInitScript(()=>{
   window.isTauri=true;window.callbacks={};window.handlers={};window.pending=[];
   window.readyState={version:'1.4.0',connected:true,diagnostic:false,status:'ready',error:'',enabled:true,running:true,firstRun:false,language:'ko',features:{selector:true,ja:true,zh:true,zh_tw:true,ru:true,tone:false},shortcuts:Object.fromEntries(['selector','ja','zh','zh_tw','ru'].map((key,index)=>[key,{mode:'caps',key:['Q','J','C','T','R'][index]}])),slots:[],layouts:[],dictionary:[],general:{showDashboard:true,startNotice:false,sound:false,autoStart:false,capsNotice:false},languages:[{value:'ko',label:'한국어'}],translations:{}};
   window.__TAURI_INTERNALS__={
    transformCallback(callback){const id=Object.keys(window.callbacks).length+1;window.callbacks[id]=callback;return id},unregisterCallback(){},
    async invoke(command,args){
     if(command==='plugin:event|listen'){(window.handlers[args.event]??=[]).push(window.callbacks[args.handler]);return args.handler}
     if(command==='plugin:event|unlisten'||command==='ui_ready')return;
     if(command==='engine_command'&&args.action==='get_state')return new Promise((resolve,reject)=>window.pending.push({resolve,reject}));
     if(command==='engine_command'&&args.action==='check_update')return {version:'1.4.0',available:false,installable:false};
     throw Error(command);
    }
   };
  });
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForFunction(()=>window.pending.length>0);
  await page.evaluate(()=>{for(const handler of window.handlers['engine-state'])handler({payload:window.readyState})});
  await page.getByText('사용 준비 완료',{exact:true}).first().waitFor();
  await page.evaluate(outcome=>{for(const pending of window.pending.splice(0)){if(outcome==='reject')pending.reject('old startup failure');else pending.resolve({...window.readyState,status:'starting',running:false})}},outcome);
  await page.waitForTimeout(150);
  assert(await page.getByText('사용 준비 완료',{exact:true}).first().isVisible());
  assert.equal(await page.getByText('연결 중',{exact:true}).count(),0);
  assert.equal(await page.getByText('old startup failure',{exact:true}).count(),0);
  checks.push(`Ready event survives late startup ${outcome}`);await page.close();
 }
 await writeFile(join(root,'verification/startup-race.json'),JSON.stringify({passed:true,checks},null,2));console.log(JSON.stringify({passed:true,checks}));
} finally {await browser.close();server.close()}
