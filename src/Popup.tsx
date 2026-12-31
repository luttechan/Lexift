import { useLayoutEffect, useRef, useState } from 'react';
import { listen } from '@tauri-apps/api/event';
import { ArrowRightLeft, Bell, CaseUpper } from 'lucide-react';
import { useAppearance } from './appearance';
import type { Options } from './types';
import { host, native, preview } from './runtime';

type PopupFrame = {
  visible: boolean;
  revision: number;
  generation?: number;
  nativeVisible?: boolean;
  options?:Partial<Options>;
  language?: string;
  uiLanguage?: string;
  source?: string;
  values?: string[];
  readings?: string[];
  row?: number;
  hint?: string;
  title?: string;
  text?: string;
  kind?: string;
};

const sample: PopupFrame = {
  visible: true, revision: 1, language: 'ja', source: '와타시', values: ['私','わたし','ワタシ','わたくし'], // i18n-sample
  readings: ['わたし','わたし','ワタシ','わたくし'], row: 0, hint: '1–9 / 0 확정 / ↑↓ 이동 / Space / Enter',
};
const noticeSample: PopupFrame = {
  visible: true, revision: 1, kind: 'caps', text: 'Caps Lock  ON',
};

export function Popup({candidate}:{candidate:boolean}) {
  const [presentation,setPresentation]=useState<{frame:PopupFrame|null;request:number}>({frame:preview?(candidate?sample:noticeSample):null,request:0});
  const frame=presentation.frame;
  useAppearance(frame?.options);
  useLayoutEffect(()=>{
    if(frame?.uiLanguage)document.documentElement.lang=frame.uiLanguage.replace('_','-');
  },[frame?.uiLanguage]);
  const setFrame=(incoming:PopupFrame,repeated=true)=>setPresentation(current=>{
    const previous=current.frame;
    const previousGeneration=previous?.generation??0;
    const incomingGeneration=incoming.generation??0;
    if(previous&&(incomingGeneration<previousGeneration||(incomingGeneration===previousGeneration&&previous.revision>incoming.revision)))return current;
    if(!repeated&&previous&&incoming.row===previous.row&&incomingGeneration===previousGeneration&&previous.revision===incoming.revision&&previous.visible===incoming.visible&&(!incoming.visible||incoming.nativeVisible!==false))return current;
    // Equal revisions are deliberate display retries, not duplicate renders.
    return {frame:incoming,request:current.request+1};
  });
  const selected=useRef<HTMLButtonElement>(null);
  useLayoutEffect(()=>{
    let disposed=false;
    let cleanup:(()=>void)|undefined;
    let recoveryPending=false;
    // A missed event or an OS-hidden tool window must not leave either popup
    // permanently detached from the host's current state. No text/IME query is
    // performed here; the host returns its cached frame and native visibility.
    const recovery=native?setInterval(()=>{
      if(recoveryPending)return;
      recoveryPending=true;
      void host('popup_snapshot').then(snapshot=>{if(!disposed)setFrame(snapshot as PopupFrame,false)}).catch(()=>{}).finally(()=>{recoveryPending=false});
    },500):undefined;
    if(native)void(async()=>{
      const unlisten=await listen<PopupFrame>(candidate?'engine-candidate':'engine-notice-popup',event=>{if(!disposed)setFrame(event.payload)});
      if(disposed){unlisten();return;}
      cleanup=unlisten;
      const snapshot=await host('popup_snapshot') as PopupFrame;
      if(!disposed)setFrame(snapshot);
    })().catch(()=>{});
    return()=>{disposed=true;cleanup?.();if(recovery)clearInterval(recovery)};
  },[]);

  useLayoutEffect(()=>{
    let cancelled=false;
    let timer:ReturnType<typeof setTimeout>|undefined;
    const present=async(attempt=0)=>{
      try {await host('popup_present',{revision:frame!.revision,generation:frame!.generation??0})}
      catch {if(!cancelled&&attempt<2)timer=setTimeout(()=>void present(attempt+1),100)}
    };
    if(frame?.visible&&native)void present();
    return()=>{cancelled=true;if(timer)clearTimeout(timer)};
  },[presentation.request]);
  useLayoutEffect(()=>{
    const element=selected.current;
    if(!element||!frame?.visible)return;
    const list=element.parentElement;
    const show=()=>{
      if(frame.row===0&&list)list.scrollTop=0;
      else element.scrollIntoView({block:'nearest'});
    };
    show();
    if(!list)return;
    const observer=new ResizeObserver(show);
    observer.observe(list);return()=>observer.disconnect();
  },[frame?.row,frame?.revision,frame?.visible]);

  if(!frame?.visible)return null;
  if(!candidate){
    const Icon=frame.kind==='caps'?CaseUpper:frame.kind==='cursor'?ArrowRightLeft:Bell;
    const content=<><span className="notice-icon" aria-hidden="true"><Icon size={19}/></span><span className="notice-copy">{frame.title&&<strong>{frame.title}</strong>}<span>{frame.text}</span></span></>;
    return frame.kind==='notification'?
      <button key={frame.revision} className="notice-popup" onClick={()=>void host('engine_command',{action:'tray_action',payload:{name:'main'}}).catch(()=>{})}>{content}</button>:
      <div key={frame.revision} className="notice-popup" role="status">{content}</div>;
  }

  const candidateLanguage=frame.language==='ja'?'ja':frame.language==='zh'?'zh-CN':
    frame.language?.startsWith('zh_')?'zh-TW':frame.language?.startsWith('ru_')?'ru':undefined;
  return <section className="candidate-popup" aria-label="Lexift" style={{fontSize:frame.options?.candidateSize??16}}>
    {frame.options?.showReading!==false&&<header>
      <span className="candidate-brand"><img src="/lexift-mark.svg" width="18" height="18" alt="Lexift"/></span>
      <div className="candidate-reading" title={frame.source}>{frame.source} <span className="reading-arrow">→</span> <span lang={candidateLanguage}>{frame.readings?.[frame.row??0]}</span></div>
    </header>}
    <div aria-label="Lexift" className="candidate-list" role="listbox">
      {frame.values?.map((value,index)=><button
        className="candidate-row"
        key={index}
        role="option"
        aria-selected={index===frame.row}
        ref={index===frame.row?selected:undefined}
        title={value}
        onMouseDown={event=>event.preventDefault()}
        onClick={()=>{
          if(native)void host('engine_command',{action:'candidate_pick',payload:{row:index,revision:frame.revision,generation:frame.generation}}).catch(()=>{});
          else setFrame({...frame,row:index});
        }}>
        {index<10?<kbd>{index===9?'0':index+1}</kbd>:<span className="candidate-key-spacer" aria-hidden="true"/>}<span lang={candidateLanguage}>{value}</span>
      </button>)}
    </div>
    {frame.options?.showHint!==false&&<footer title={frame.hint}>{frame.hint}</footer>}
  </section>;
}
