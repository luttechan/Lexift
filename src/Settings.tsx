import { useState } from 'react';
import { Bell, Check, ChevronRight, Globe2, Languages, Monitor, Palette, PanelsTopLeft, Play, Power, RotateCcw, Volume2 } from 'lucide-react';
import { useT } from './i18n';
import { Button, Heading, IconButton, Select, Setting } from './ui';
import { defaults, type Options, type PanelProps } from './types';

export function Settings({state,busy,run,selectLanguage,reset,openAppearance}:PanelProps&{
  selectLanguage:(language:string)=>void;reset:()=>void;openAppearance:()=>void
}){
  const t=useT();
  const options=state.options;
  return <>
    <Heading title={t('일반 설정')}>
      <Button secondary onClick={openAppearance} aria-label={t('화면과 입력')+' ›'}><Palette size={16}/>{t('화면과 입력')}<ChevronRight size={14}/></Button>
    </Heading>
    <section className="panel settings-panel language-setting">
      <div className="setting-row"><h2 className="group-heading"><Languages size={17}/>{t('표시 언어')}</h2>
        <Select value={state.language} label={t('표시 언어')} disabled={busy} onChange={selectLanguage}>
          {state.languages.map(item=><option key={item.value} value={item.value}>{item.label}</option>)}
        </Select>
      </div>
    </section>
    <div className="general-grid">
    <section className="panel settings-panel">
      <h2 className="group-heading"><Power size={17}/>{t('실행')}</h2>
      {([['showDashboard','실행할 때 메인 창 표시'],['autoStart','Windows 로그인 시 자동 실행']] as const)
        .map(([key,label])=><Setting key={key} label={t(label)} checked={state.general[key]} disabled={busy}
          change={value=>void run('set_general',{[key]:value})}/>)}
      <Setting label={t('시작할 때 업데이트 확인')} checked={options.autoCheck} disabled={busy}
        change={value=>void run('set_options',{autoCheck:value})}/>
    </section>
    <section className="panel settings-panel">
      <h2 className="group-heading"><Bell size={17}/>{t('알림')}</h2>
      {([['startNotice','시작 알림 표시'],['capsNotice','Caps Lock 상태 알림'],['sound','알림음 재생']] as const)
        .map(([key,label])=><div className="sample-row" key={key}>
          <Setting label={t(label)} checked={state.general[key]} disabled={busy}
            change={value=>void run('set_general',{[key]:value})}/>
          {key==='sound'&&<IconButton label={t('미리 듣기')} disabled={busy||!state.general.sound}
            onClick={()=>void run('sample_sound')}><Volume2 size={16}/></IconButton>}
        </div>)}
    </section>
    </div>
    <section className="panel settings-panel reset-panel">
      <div className="setting-row"><h2 className="group-heading"><RotateCcw size={17}/>{t('설정 초기화')}</h2>
        <Button secondary disabled={busy} onClick={reset}>{t('기본값')}</Button>
      </div>
    </section>
  </>;
}

const tabs=['화면','후보창','언어 전환','발음 변환','알림'];
const tabIcons=[Monitor,PanelsTopLeft,Globe2,Languages,Bell];
export function Appearance({state,busy,run}:PanelProps){
  const t=useT();
  const o=state.options;
  const [tab,setTab]=useState(0);
  const [cleared,setCleared]=useState(false);
  const set=(key:keyof Options,value:string|number|boolean)=>void run('set_options',{[key]:value});
  function toggle(key:keyof Options,label:string){
    return <Setting label={t(label)} checked={!!o[key]} change={v=>set(key,v)} disabled={busy}/>;
  }
  function select(key:keyof Options,label:string,values:(string|number)[],labels?:string[],suffix=''){
    return <div className="setting-row"><span>{t(label)}</span>
      <Select label={t(label)} value={String(o[key])} disabled={busy} onChange={value=>set(key,typeof o[key]==='number'?Number(value):value)}>
        {values.map((v,index)=><option key={v} value={v}>{labels?.[index]?t(labels[index]):String(v)+suffix}</option>)}
      </Select>
    </div>;
  }
  const resetFields:(keyof Options)[][]=[
    ['theme','compact','reduceMotion'],['candidateRows','candidateWidth','candidateSize','showReading','showHint','wrap','candidatePosition'],
    ['selectorColumns','rememberSlot','selectorTimeout','cursorNotice'],['preloadJapanese','japaneseFirst','pinyinCandidate','russianSource','traditionalSource','cache'],
    ['conversionNotice','noticeDuration','noticePosition']
  ];
  const restore=()=>void run('set_options',Object.fromEntries(resetFields[tab].map(key=>[key,defaults[key]])));
  return <>
    <Heading title={t('화면과 입력')}>
      <IconButton label={t('기본값')} onClick={restore} disabled={busy||resetFields[tab].every(key=>defaults[key]===o[key])}><RotateCcw size={16}/></IconButton>
    </Heading>
    <div className="segments" role="group" aria-label={t('화면과 입력')}>
      {tabs.map((label,index)=>{
        const Icon=tabIcons[index];
        return <button key={label} aria-pressed={index===tab} onClick={()=>setTab(index)}><Icon size={16}/>{t(label)}</button>;
      })}
    </div>
    {tab===0&&<section className="panel settings-panel">
      <h2 className="group-heading"><Monitor size={17}/>{t('테마')}</h2>
      <div className="theme-picker">
        {['system','light','dark'].map((theme,index)=><button className={theme} key={theme} aria-pressed={theme===o.theme}
          disabled={busy} onClick={()=>set('theme',theme)}>
          <div aria-hidden="true" className="theme-example"><div/><span/><span/><span/></div>
          <div>{theme===o.theme&&<Check size={15}/>}{t(['시스템','밝게','어둡게'][index])}</div>
        </button>)}
      </div>
      {toggle('compact','좁은 간격')}{toggle('reduceMotion','동작 줄이기')}
    </section>}
    {tab===1&&<>
      <div className="candidate-example" style={{maxWidth:o.candidateWidth}}>
        {o.showReading&&<header>와타시 <span>→</span> <span lang="ja">わたし</span></header>}
        <div lang="ja" style={{fontSize:o.candidateSize}}><kbd>1</kbd>私</div>
        {o.showHint&&<small>{t('1–9 / 0 확정 / ↑↓ 이동 / Space / Enter')}</small>}
      </div>
      <section className="panel settings-panel">
        {select('candidateRows','표시 행 수',[3,4,5,6,7,8,9,10])}
        {select('candidateWidth','너비',[300,350,400,460,520],undefined,' px')}
        {select('candidateSize','글자 크기',[14,16,18,20,22],undefined,' px')}
        {select('candidatePosition','표시 위치',['auto','above'],['커서 아래','커서 위'])}
        {toggle('showReading','독음 표시')}{toggle('showHint','단축키 안내')}{toggle('wrap','끝에서 처음으로 이동')}
      </section>
    </>}
    {tab===2&&<section className="panel settings-panel">
      <h2 className="group-heading"><Globe2 size={17}/>{t('언어 전환')}</h2>
      {select('selectorColumns','한 줄에 표시할 언어',[2,3,4,5])}
      {select('selectorTimeout','자동 닫기',[0,3,5,10,15],['사용 안 함'],' s')}
      {toggle('rememberSlot','마지막 선택 기억')}{toggle('cursorNotice','커서 옆에 언어 표시')}
    </section>}
    {tab===3&&<section className="panel settings-panel">
      {toggle('preloadJapanese','시작할 때 일본어 사전 미리 열기')}
      {select('japaneseFirst','일본어 첫 후보',['ime','hira','kata'],['입력기 순서','히라가나','가타카나'])}
      {toggle('pinyinCandidate','병음을 후보에 추가')}
      {select('traditionalSource','중국어 번체',['cycle','zh_tw','zh_bopomofo'],['순서대로 전환','중국어 번체','주음부호'])}
      {select('russianSource','러시아어 변환',['cycle','ru_ko','ru_en'],['순서대로 전환','한러 변환','영러 변환'])}
      {toggle('cache','후보 임시 저장')}
      <div className="setting-row"><span>{t('후보 캐시')}</span>
        <Button secondary disabled={busy} onClick={()=>void run('clear_cache').then(ok=>{if(ok){setCleared(true);setTimeout(()=>setCleared(false),1800)}})}>
          {cleared&&<Check size={15}/>}{t('지우기')}</Button>
      </div>
    </section>}
    {tab===4&&<section className="panel settings-panel">
      {toggle('conversionNotice','변환 상태 알림')}
      {select('noticePosition','표시 위치',['bottom','center','cursor','corner'],['화면 하단','가운데','마우스 옆','오른쪽 아래'])}
      {select('noticeDuration','표시 시간',[0,800,1500,2500,4000],['기본값','0.8 s','1.5 s','2.5 s','4 s'])}
      <div className="setting-row"><span>{t('알림')}</span>
        <Button secondary disabled={busy||!o.conversionNotice} onClick={()=>void run('sample_notice')}><Play size={14}/>{t('미리보기')}</Button>
      </div>
    </section>}
  </>;
}
