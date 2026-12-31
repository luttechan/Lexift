import { useEffect, useState } from 'react';
import { ArrowRight, BookOpen, ChevronRight, Globe2, Keyboard, Languages, RefreshCw } from 'lucide-react';
import { useT } from './i18n';
import { Heading, Shortcut, SymbolTile, Toggle, languageLabels, names } from './ui';
import { shortcuts, slotKeys, type Page, type PanelProps, type Snapshot } from './types';

const examples=[
  ['ja','와타시','私','ja'], // i18n-sample
  ['zh','니하오','你好','zh-CN'], // i18n-sample
  ['zh_tw','셰셰','謝謝','zh-TW'], // i18n-sample
  ['ru','privet','привет','ru'],
  ['tone','ke','kè','zh-Latn']
] as const;

function Specimen({state}:{state:Snapshot}){
  const t=useT();
  const mode=state.conversionMode;
  const [active,choose]=useState(0);
  useEffect(()=>{
    if(!mode)return;
    const key=mode==='zh_bopomofo'?'zh_tw':mode.startsWith('ru_')?'ru':mode;
    const index=examples.findIndex(([id])=>id===key);
    if(index>=0)choose(index);
  },[mode]);
  const [key,from,to,lang]=examples[active];
  const koreanRussian=key==='ru'&&(mode==='ru_ko'||(mode!=='ru_en'&&state.options.russianSource!=='ru_en'));
  const phonetic=key==='zh_tw'&&(mode==='zh_bopomofo'||state.options.traditionalSource==='zh_bopomofo');
  const source=koreanRussian?'프리벳':from; // i18n-sample
  const result=phonetic?'ㄒㄧㄝ ㄒㄧㄝ':to;
  return <section className="specimen" aria-label={t('입력 예시')}>
    <svg viewBox="0 0 600 215" preserveAspectRatio="none" aria-hidden="true" className="ribbons">
      <path d="M-60 224C110 136 250 240 422 82S679 25 719 33V248H-60Z" fill="#f5cfef" opacity=".12"/>
      <path d="M-18 196C170 99 214 259 453 131S598 70 700 46V245H-18Z" fill="#cecaff" opacity=".14"/>
      <path d="M-40 126C145 246 281 84 434 152S582 182 676 72V254H-33Z" fill="#29256f" opacity=".24"/>
      <g fill="none" stroke="currentColor" strokeWidth=".7" opacity=".42">
        <path d="M-60 224C110 136 250 240 422 82S679 25 719 33"/>
        <path d="M-18 196C170 99 214 259 453 131S598 70 700 46"/>
        <path d="M-40 126C145 246 281 84 434 152S582 182 676 72"/>
      </g>
    </svg>
    <header><span>{t('입력 예시')}</span>
      <button aria-label={t('예시 바꾸기')} title={t('예시 바꾸기')} onClick={()=>choose((active+1)%examples.length)}><RefreshCw size={15}/></button>
    </header>
    <div className="specimen-word" key={key} aria-live="polite">
      <span lang={key==='ru'&&!koreanRussian||key==='tone'?'en':'ko'}>{source}</span>
      <ArrowRight aria-hidden="true" size={32}/>
      <strong lang={lang} className={phonetic?'bopomofo':''}>{result}</strong>
    </div>
    <footer>
      <div className="specimen-choices">
        {examples.map(([name,,,locale],index)=>
          <button key={name} lang={locale} aria-pressed={index===active} aria-label={t(names[name])+' '+t('예시')}
            title={t(names[name])} onClick={()=>choose(index)}>{['あ','简','繁','Я','ǎ'][index]}</button>)}
      </div>
      {key==='tone'?<span className="shortcut"><kbd>Caps Lock</kbd><kbd>4</kbd></span>:<Shortcut binding={state.shortcuts[key]}/>}
    </footer>
  </section>;
}

export function Home({state,run,busy,go,status}:PanelProps&{go:(to:Page)=>void;status:string}){
  const t=useT();
  const mode=state.conversionMode||'';
  const reserved=shortcuts.some(id=>state.shortcuts[id].mode==='caps'&&/^[0-4]$/.test(state.shortcuts[id].key));
  return <>
    <Heading title={t('홈')}>
      <div className="runtime-card">
        <span aria-live="polite">{mode?t(languageLabels[mode]||mode)+' ON':t('Lexift 사용')}</span>
        <Toggle checked={state.enabled} label={t('Lexift 사용')} disabled={busy} onChange={enabled=>void run('set_enabled',{enabled})}/>
      </div>
    </Heading>
    <div className="dashboard-grid">
      <Specimen state={state}/>
      <section className="slot-overview panel">
        <div className="section-title"><h2><Globe2 size={17}/>{t('입력 언어')}</h2>
          <button onClick={()=>go('slots')} aria-label={t('입력 언어')+' '+t('편집')}>{t('편집')}<ChevronRight size={14}/></button>
        </div>
        <div className="slot-chips">
          {state.slots.map((slot,index)=>{
            const layout=state.layouts.find(row=>row.hkl===slot.hkl);
            return <div key={index} title={slot.name}>
              <kbd>{slotKeys[index]}</kbd>
              <strong lang={slot.mode.startsWith('ja_')?'ja':undefined}>{slot.name}</strong>
              <span className="muted">{layout?.tag||''}</span>
            </div>;
          })}
          {!state.slots.length&&<button className="inline-link" onClick={()=>go('slots')}>{t('입력 언어')} +</button>}
        </div>
      </section>
    </div>
    <section className="dashboard-features panel" aria-description={t(status)}>
      <div className="section-title"><h2><Keyboard size={18}/>{t('기능')}</h2>
        <button onClick={()=>go('shortcuts')} aria-label={t('단축키')+' '+t('편집')}>{t('단축키')}<ChevronRight size={14}/></button>
      </div>
      <div className="feature-grid">
        {([...shortcuts,'tone'] as const).map((name,index)=>{
          const conflict=name==='tone'&&!state.features.tone&&reserved;
          return <section className={`feature-card symbol-${index}${state.features[name]?'':' disabled'}`} key={name} title={conflict?t('이미 사용 중인 단축키입니다.'):undefined}>
            <SymbolTile index={index}/>
            <h3>{t(names[name])}</h3>
            <Toggle checked={state.features[name]} label={t(names[name])} disabled={busy||conflict}
              onChange={enabled=>void run('set_feature',{name,enabled})}/>
            {name==='tone'?<span className="shortcut"><kbd>Caps Lock</kbd><kbd>0–4</kbd></span>:<Shortcut binding={state.shortcuts[name]}/>}
          </section>;
        })}
      </div>
    </section>
    <div className="dashboard-links">
      <button className="panel detail-link" aria-label={t('사용자 사전')+' '+state.dictionary.length} onClick={()=>go('dictionary')}>
        <BookOpen size={17}/><span>{t('사용자 사전')}</span>
        <b>{state.dictionary.length.toLocaleString()}</b><ChevronRight size={15}/></button>
      <button className="panel detail-link" aria-label={t('문자 도구')+' ↗'} onClick={()=>go('tools')}><Languages size={17}/>
        <span>{t('문자 도구')}</span><ChevronRight size={15}/></button>
    </div>
  </>;
}
