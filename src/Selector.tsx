import { useEffect, useLayoutEffect, useState } from 'react';
import { listen } from '@tauri-apps/api/event';
import { Check } from 'lucide-react';
import { host, native, preview } from './runtime';
import { useAppearance } from './appearance';
import type { Options, Slot } from './types';
type Frame={labels?:Record<string,string>;retry?:boolean;nativeVisible?:boolean;options?:Partial<Options>;generation?:number;visible:boolean;revision:number;language:string;index:number;columns:number;page:string;shortcut:string;items:{slot:Slot;usable:boolean;key:string;label?:string}[]};
const modeLabels: Record<string,string> = {
  ko_hangul: '한국어',
  ko_latin: '영어',
  ime_latin: '영어',
  ime_native: '중국어',
  ja_hiragana: '일본어 / 히라가나',
  ja_katakana_full: '가타카나 / 전각',
  ja_katakana_half: '가타카나 / 반각',
  ja_katakana_ask: '가타카나 / 매번 선택',
};
const demo:Frame={visible:true,revision:1,language:'ko',index:0,columns:3,page:'slots',shortcut:'Caps Lock + Q',items:[{slot:{hkl:'ko',mode:'ko_hangul',name:'한국어'},key:'1',usable:true},{slot:{hkl:'en',mode:'default',name:'English'},key:'2',usable:true},{slot:{hkl:'ja',mode:'ja_hiragana',name:'日本語'},key:'3',usable:true}]};
export function Selector() {
  const [frame,setFrame]=useState<Frame|null>(preview?demo:null);
  const [showAttempt,setShowAttempt]=useState(0);
  useAppearance(frame?.options);
  useLayoutEffect(()=>{
    let disposed=false;
    let received=false;let unsubscribe:(()=>void)|undefined;
    if(native)void(async()=>{
      const cleanup=await listen<Frame>('engine-selector',event=>{
        if(disposed)return;
        received=true;
        const next=event.payload;
        if(next.visible&&next.retry)setShowAttempt(attempt=>attempt+1);
        setFrame(old=>old&&((old.generation??0)>(next.generation??0)||
          (old.generation===next.generation&&old.revision>next.revision))?old:next);
      });
      if(disposed){cleanup();return}
      unsubscribe=cleanup;
      const current=await host('selector_snapshot') as Frame;
      if(!disposed&&!received)setFrame(current);
    })().catch(()=>{});
    return()=>{disposed=true;unsubscribe?.()};
  },[]);
  useEffect(()=>{
    if(!native||!frame?.visible)return;
    let disposed=false,pending=false;
    const timer=setInterval(()=>{
      if(pending)return;
      pending=true;
      void host('selector_snapshot').then(value=>{
        if(disposed)return;
        const next=value as Frame;
        if((next.generation??0)>(frame.generation??0)||(next.generation===frame.generation&&next.revision>frame.revision)){
          setFrame(current=>current&&current.generation===frame.generation&&current.revision===frame.revision?next:current);
        }else if(next.generation===frame.generation&&next.revision===frame.revision&&next.visible&&next.nativeVisible===false){
          setShowAttempt(n=>n+1);
        }
      }).catch(()=>{}).finally(()=>{pending=false});
    },600);
    return()=>{disposed=true;clearInterval(timer)};
  },[frame?.visible,frame?.generation,frame?.revision]);
  useEffect(()=>{if(frame?.language)document.documentElement.lang=frame.language.replace('_','-')},[frame?.language]);
  useLayoutEffect(()=>{
    if(!frame?.visible||!native)return;
    let disposed=false;
    let timer:number|undefined;
    const present=(n:number)=>void host('selector_present',{revision:frame.revision,generation:frame.generation}).catch(()=>{
      if(!disposed&&n<2)timer=window.setTimeout(()=>present(n+1),100);
    });
    present(0);return()=>{disposed=true;clearTimeout(timer)};
  },[frame?.generation,frame?.revision,frame?.visible,showAttempt]);
  useLayoutEffect(()=>{
    if(frame?.visible)document.querySelector('.selector-tile.selected')?.scrollIntoView({block:'nearest'});
  },[frame?.index,frame?.visible,frame?.revision]);
  if(!frame?.visible)return <div className="selector-shell selector-empty"/>;
  const t=(key:string)=>frame.labels?.[key]??key;
  const choose=(index:number)=>{if(native)void host('engine_command',{action:'selector_pick',payload:{index,revision:frame.revision,generation:frame.generation}}).catch(()=>{});else setFrame({...frame,index})};
  return <div className="selector-shell">
    <header>
      <div className="selector-mark"><img src="/lexift-mark.svg" width="32" height="32" alt="Lexift"/></div>
      <div><h1>{t(frame.page==='width'?'가타카나 문자 폭':'언어 전환')}</h1><p>{t('숫자키 또는 방향키로 선택')}</p></div>
      <kbd>{frame.shortcut}</kbd>
    </header>
    <div className="selector-grid" style={{gridTemplateColumns:`repeat(${frame.columns},minmax(0,1fr))`}}>
      {frame.items.map((item,index)=><button key={index} className={`selector-tile ${index===frame.index?'selected':''}`}
        disabled={!item.usable} aria-pressed={index===frame.index} onClick={()=>choose(index)}>
        <div><kbd>{item.key}</kbd>{index===frame.index&&<Check size={17}/>}</div>
        <strong lang={item.slot.mode.startsWith('ja_')?'ja':undefined}>{item.slot.name}</strong>
        <small>{!item.usable?t('사용할 수 없는 입력기'):item.label||t(modeLabels[item.slot.mode]||'현재 설정 유지')}</small>
      </button>)}
    </div>
    <footer><span><kbd>↵</kbd>{t('선택')}</span><span><kbd>Esc</kbd>{t(frame.page==='width'?'이전':'닫기')}</span><span>Lexift</span></footer>
  </div>;
}
