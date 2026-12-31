// Visual fixtures from an isolated diagnostic profile with the actual packaged sidecar.
import {mkdir,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import assert from 'node:assert/strict';

export async function captureScreens(page,rpc,state,root){
  const out=join(root,'verification','screens');
  await mkdir(out,{recursive:true});
  const slots=[];
  for(const [family,mode,name] of [['korean','ko_hangul','한국어'],['korean','ko_latin','ABC'],['japanese','ja_hiragana','日本語'],['chinese_simple','ime_native','简体中文']]){
    const layout=state.layouts.find(x=>x.family===family);
    if(layout&&layout.modes.find(m=>m.value===mode))slots.push({hkl:layout.hkl,name,mode});
  }
  if(!slots.length){
    const item=state.layouts[0];
    slots.push({hkl:item.hkl,mode:item.modes[0].value,name:item.name});
  }
  await rpc('save_slots',{slots});
  await rpc('save_dictionary',{entries:[
    {keyword:'도쿄',text:'東京',language:'ja'},
    {keyword:'니하오',text:'你好',language:'zh'},
    {keyword:'셰셰',text:'謝謝',language:'zh_tw'},
    {keyword:'privet',text:'Привет!',language:'ru_en'},
  ]});
  const captures=[],metrics=[],errors=[];
  page.on('pageerror',e=>errors.push(String(e)));
  const settle=()=>page.evaluate(async()=>{
    await document.fonts.ready;
    await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)));
  });
  const open=async index=>{
    const then=performance.now();
    await page.locator('.sidebar nav button').nth(index).click();
    await settle();
    metrics.push({index,ms:Math.round(performance.now()-then)});
  };
  async function capture(name){
    await settle();
    const layout=await page.evaluate(()=>{
      const body=document.querySelector('.main-content');
      return {width:innerWidth,height:innerHeight,overflow:body.scrollWidth-body.clientWidth,lang:document.documentElement.lang,
        visible:body.dataset.page,firstRun:!!document.querySelector('.setup-banner')};
    });
    assert(!layout.firstRun&&layout.overflow<=1,JSON.stringify({name,...layout}));
    await page.screenshot({path:join(out,name+'.png'),animations:'disabled'});
    captures.push({name,...layout});
  }
  page.setDefaultTimeout(6000);
  for(const locale of ['ko','en','ja','zh_CN','zh_TW']){
    console.log('Capturing WebView2',locale);
    await rpc('set_general',{language:locale});
    await rpc('set_options',{theme:'dark',reduceMotion:false});
    await page.reload();
    await page.locator('.dashboard-features').waitFor();
    await page.locator('.setup-banner').waitFor({state:'hidden'});
    await page.waitForFunction(locale=>document.documentElement.lang.toLowerCase().startsWith(locale.slice(0,2)),locale);
    await capture('home-'+locale);
    await open(1);
    await capture('inputs-'+locale);
    await open(2);
    await capture('shortcuts-'+locale);
    await open(3);
    assert.equal(await page.locator('.dictionary-row').count(),4);
    await capture('dictionary-'+locale);
    await open(4);
    await page.locator('.segments:visible button').nth(2).click();
    await page.locator('.tool-choices button').nth(2).click();
    await page.locator('#tool-input').fill('Ni3 hao3, shi4jie4!');
    await page.locator('#tool-input').press('Control+Enter');
    await page.waitForFunction(()=>document.querySelector('#tool-output')?.value==='Nǐ hǎo, shìjiè!');
    assert.equal(await page.locator('#tool-output').inputValue(),'Nǐ hǎo, shìjiè!');
    await capture('tools-'+locale);
    await open(5);
    await page.locator('.segments:visible button').nth(1).click();
    await capture('candidate-'+locale);
    await open(6);
    await capture('settings-'+locale);
    if(locale==='ko'){
      await open(7);
      await page.locator('.grouped-links button').first().click();
      await capture('credits-ko');
      await open(5);
      await page.locator('.theme-picker .light').click();
      await page.locator('html[data-theme=light]').waitFor();
      await open(0);await capture('dawn-ko');
      await open(6);await capture('dawn-settings-ko');
    }
  }
  assert.equal(errors.length,0,errors.join('; '));
  const report={passed:true,captures,metrics,errors,source:'Tauri WebView2, temporary diagnostic profile'};
  await writeFile(join(root,'verification','screens.json'),JSON.stringify(report,null,2));
  console.log('Saved',captures.length,'native screenshots');
}
