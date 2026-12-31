import { useCallback, useEffect, useRef, useState } from 'react';
import { listen } from '@tauri-apps/api/event';
import { Bell, BookOpen, BookOpenText, Moon, PanelLeft, Sun, Monitor, ChevronRight, Copy, Download, Globe2, House, Info, Keyboard, Languages, LoaderCircle, Minus, Palette, Power, Search, Settings2, Square, X } from 'lucide-react';
import { About, Credits, type Release, type UpdateStatus } from './About';
import { command, host, native, preview } from './bridge';
import { I18n, useT } from './i18n';
import { Slots, Shortcuts } from './Controls';
import { Dictionary } from './Dictionary';
import { Home } from './Home';
import { Tools } from './Tools';
import { Settings, Appearance } from './Settings';
import { Button, Confirm, Dialog, names } from './ui';
import { useAppearance } from './appearance';
import { defaults, type Page, type Run, type Snapshot } from './types';

const navigation=[
  ['dashboard','홈',House],['slots','입력 언어',Globe2],['shortcuts','단축키',Keyboard],
  ['dictionary','사용자 사전',BookOpen],['tools','문자 도구',Languages],
  ['appearance','화면과 입력',Palette],['settings','일반 설정',Settings2],['about','프로그램 정보',Info]
] as const;

function Finder({choose,close}:{choose:(p:Page)=>void;close:()=>void}){
  const t=useT();
  const [query,setQuery]=useState('');
  const [index,setIndex]=useState(0);
  const words:Partial<Record<Page,string[]>>={
    slots:['입력기','입력 모드'],shortcuts:[...Object.values(names)],
    appearance:['후보창','독음 표시','테마','자동 닫기'],settings:['알림','표시 언어','기본값'],
    about:['업데이트 확인','사용설명서'],tools:['가타카나','한글 발음','성조 제거','로마자 → 키릴 문자']
  };
  const routes=[...navigation,['credits','크레딧',Info] as const].filter(([id,label])=>
    [label,...(words[id]||[])].some(word=>t(word).toLowerCase().includes(query.trim().toLowerCase())));
  return <Dialog title={t('메뉴 찾기')} onCancel={close} wide>
    <div className="search-field"><Search size={17}/>
      <input data-autofocus value={query} aria-label={t('메뉴 찾기')} onChange={e=>{setQuery(e.target.value);setIndex(0)}}
        onKeyDown={event=>{
          if(event.nativeEvent.isComposing||!routes.length)return;
          if(event.key==='Enter'){event.preventDefault();choose(routes[index][0])}
          if(event.key==='ArrowDown'||event.key==='ArrowUp'){
            event.preventDefault();
            const next=(index+routes.length+(event.key==='ArrowUp'?-1:1))%routes.length;
            setIndex(next);document.getElementById('find-'+next)?.scrollIntoView({block:'nearest'});
          }
        }}/>
    </div>
    <div className="find-results">{routes.map(([id,label,Icon],n)=>
      <button key={id} id={'find-'+n} className={index===n?'current':''} onClick={()=>choose(id)}>
        <Icon size={16}/><span>{t(label)}</span><ChevronRight size={15}/>
      </button>)}{!routes.length&&<p>{t('검색 결과가 없습니다.')}</p>}</div>
  </Dialog>;
}

export function Splash({message,error,retry}:{message?:string;error?:string;retry?:()=>void}) {
  const t=useT();
  return <div className="splash" data-tauri-drag-region><div className="splash-brand"><img className="splash-mark" src="/lexift-mark.svg" alt="" draggable={false}/><h1 className="splash-wordmark">Lexift</h1></div><div className="splash-status" role="status">{error?<><span className="error-text">{t(error)}</span><div className="splash-error-actions">{retry&&<Button secondary onClick={retry}>{t('다시 연결')}</Button>}{native&&<Button secondary onClick={()=>void host('quit_app')}>{t('종료')}</Button>}</div></>:<><LoaderCircle className="spinning" size={15}/><span>{t(message||'입력 환경 준비 중')}</span></>}</div></div>;
}

export default function App() {
  const [locale,setLocale]=useState('ko');
  return <I18n language={locale}><Desktop changeLocale={setLocale}/></I18n>;
}
function Desktop({changeLocale}:{changeLocale:(value:string)=>void}) {
  const t=useT();
  const [state,setState]=useState<Snapshot|null>(null);const [page,setPage]=useState<Page>('dashboard');
  const content=useRef<HTMLElement>(null);
  const [finder,setFinder]=useState(false);
  const [maximized,setMaximized]=useState(false);
  const [folded,setFolded]=useState(()=>{try{return localStorage.getItem('lexift.sidebar')==='compact'}catch{return false}});
  function foldSidebar(){
    setFolded(!folded);
    try{localStorage.setItem('lexift.sidebar',folded?'full':'compact')}catch{/* private preview */}
  }
  const [visited,setVisited]=useState<Set<Page>>(new Set(['dashboard']));
  const [drafts,setDrafts]=useState<Record<string,boolean>>({});
  const dirty=Object.values(drafts).some(Boolean);
  const dirtySlots=useCallback((value:boolean)=>setDrafts(old=>old.slots===value?old:{...old,slots:value}),[]);
  const dirtyKeys=useCallback((value:boolean)=>setDrafts(old=>old.shortcuts===value?old:{...old,shortcuts:value}),[]);
  const dirtyDictionary=useCallback((value:boolean)=>setDrafts(old=>old.dictionary===value?old:{...old,dictionary:value}),[]);
  const go=useCallback((target:Page)=>{
    setFinder(false);
    setVisited(old=>old.has(target)?old:new Set([...old,target]));
    setPage(target);
  },[]);
  useAppearance(state?.options);
  useEffect(()=>{
    if(state?.options?.reduceMotion===undefined)return;
    try{localStorage.setItem('lexift.reduce-motion',state.options.reduceMotion?'1':'0')}catch{/* Storage unavailable. */}
  },[state?.options?.reduceMotion]);
  useEffect(()=>{
    if(!native)return;
    const check=()=>void host('window_maximized').then(value=>setMaximized(value===true)).catch(()=>{});
    check();window.addEventListener('resize',check);
    return ()=>window.removeEventListener('resize',check);
  },[]);
  useEffect(()=>{
    const key=(event:KeyboardEvent)=>{
      if(!state||event.defaultPrevented||event.isComposing||document.querySelector('dialog[open]'))return;
      if(event.key==='F1'){event.preventDefault();external('manual');return}
      if(event.altKey&&event.key==='ArrowLeft'&&page==='credits'){event.preventDefault();go('about');return}
      if(!event.ctrlKey||event.altKey||event.shiftKey)return;
      if(event.code==='KeyB'){event.preventDefault();foldSidebar()}
      if(event.code==='KeyK'){event.preventDefault();setFinder(true)}
      if(event.code==='KeyS'){event.preventDefault();content.current?.querySelector<HTMLButtonElement>(':scope > :not([hidden]) .save-page:not(:disabled)')?.click()}
      if(event.code==='KeyF'&&page==='dictionary'){
        event.preventDefault();content.current?.querySelector<HTMLInputElement>('.dictionary-bar input')?.focus();
      }
      if(/^Digit[1-8]$/.test(event.code)){event.preventDefault();go(navigation[Number(event.code.at(-1))-1][0])}
    };
    window.addEventListener('keydown',key);
    return ()=>window.removeEventListener('keydown',key);
  },[state,page,go,folded]);
  useEffect(()=>{if(content.current)content.current.scrollTop=0},[page]);
  const [release,setRelease]=useState<Release|null>(null);
  const [updateStatus,setUpdateStatus]=useState<UpdateStatus>('idle');
  const [downloadPercent,setDownloadPercent]=useState(0);
  const [trayUpdate,setTrayUpdate]=useState(0);
  const updateInProgress=useRef(false);
  const updateChecked=useRef(false);
  const inFlight=useRef(false);
  const updateAttempt=useRef(0);
  const [busy,setBusy]=useState(false);const [error,setError]=useState('');const [notice,setNotice]=useState('');
  const [confirmation,setConfirmation]=useState<'quit'|'reset'|'update'|null>(null);const [languageChoice,setLanguageChoice]=useState('');
  const [resetKey,setResetKey]=useState(0);const initialReady=useRef(false);
  const stateUpdates=useRef(0);const bootRequest=useRef(0);
  const boot=useCallback(async(restart=false)=>{
    const request=++bootRequest.current;const observed=stateUpdates.current;
    setError('');
    try {
      if(restart)await host('restart_engine');
      const snapshot=await command('get_state');
      // A newer engine event can overtake an older IPC response in WebView2.
      if(request===bootRequest.current&&observed===stateUpdates.current)setState(snapshot);
    } catch(problem) {
      if(request===bootRequest.current&&observed===stateUpdates.current){setError(String(problem));void host('ui_ready')}
    }
  },[]);
  useEffect(()=>{
    let disposed=false;const cleanup:(()=>void)[]=[];
    void(async()=>{
      if(native){
        const unlisten=await Promise.all([
          listen<Snapshot>('engine-state',event=>{
            if(!disposed){stateUpdates.current++;setState(event.payload);setError(event.payload.error||'')}
          }),
          listen<string>('engine-error',event=>{if(!disposed){stateUpdates.current++;setError(event.payload);void host('ui_ready')}}),
          listen<{language:string}>('engine-mode',event=>{if(!disposed)setState(old=>old?{...old,conversionMode:event.payload.language}:old)}),
          listen<{message:string}>('engine-notice',event=>{if(!disposed)setNotice(event.payload.message)}),
          listen<{page:number;update?:boolean}>('engine-navigate',event=>{
            if(disposed)return;
            go((['dashboard','slots','settings','about','dictionary'] as Page[])[event.payload.page]||'dashboard');
            if(event.payload.update)setTrayUpdate(value=>value+1);
          }),
          listen<{percent:number}>('engine-update-progress',event=>{
            if(disposed || !updateInProgress.current)return;
            setDownloadPercent(event.payload.percent);
            setUpdateStatus(event.payload.percent===100?'installing':'downloading');
          }),
          listen('engine-confirm-quit',()=>{if(!disposed)setConfirmation('quit')}),
        ]);
        if(disposed){unlisten.forEach(fn=>fn());return}cleanup.push(...unlisten);
      }
      if(!disposed)await boot();
    })().catch(problem=>{if(!disposed){setError(String(problem));void host('ui_ready')}});return()=>{disposed=true;cleanup.forEach(fn=>fn())};
  },[boot]);
  useEffect(()=>{if(state){changeLocale(state.language);if(state.error)setError(state.error)}},[state?.language,state?.error,changeLocale]);
  useEffect(()=>{if(state&&!initialReady.current&&(state.status==='ready'||state.status==='error')){initialReady.current=true;void host('ui_ready',{show:state.firstRun||state.general.showDashboard||state.diagnostic})}},[state?.status]);
  useEffect(()=>{if(!notice)return;const timer=setTimeout(()=>setNotice(''),notice==='저장했습니다.'?1800:6000);return()=>clearTimeout(timer)},[notice]);
  useEffect(()=>{
    if(!state?.connected||state.diagnostic||state.options?.autoCheck===false||updateChecked.current)return;
    const started=updateAttempt.current;
    updateChecked.current=true;
    void host('engine_command',{action:'check_update',payload:{startup:true}}).then(result=>{
      if(started===updateAttempt.current&&!updateInProgress.current)setRelease(result as Release);
    }).catch(()=>{});
  },[state?.connected,state?.diagnostic,state?.options?.autoCheck]);
  const installUpdate=useCallback(async()=>{
    if(!native || updateInProgress.current)return;
    updateInProgress.current=true;
    updateAttempt.current++;
    go('about');
    setDownloadPercent(0);
    setUpdateStatus('checking');
    try {
      const result=await host('install_update') as Release;
      if(!result.available) {
        setRelease(result);
        setUpdateStatus('current');
      }
    } catch {
      setUpdateStatus('failed');
    } finally {
      updateInProgress.current=false;
    }
  },[]);
  const requestUpdate=()=>{if(dirty)setConfirmation('update');else void installUpdate()};
  useEffect(()=>{if(trayUpdate>0)requestUpdate()},[trayUpdate]);
  const run:Run=async(action,payload={})=>{
    if(inFlight.current)return false;
    inFlight.current=true;
    const observed=stateUpdates.current;
    setBusy(true);
    try {
      const result=await command(action,payload);
      if(observed===stateUpdates.current)setState(result);
      if(['reset_defaults','save_dictionary','save_shortcuts','set_shortcut','save_slots'].includes(action))setNotice('저장했습니다.');
      return true;
    } catch(problem) {setNotice(String(problem));return false}
    finally {inFlight.current=false;setBusy(false)}
  };
  const external=(destination:string)=>{
    if(destination==='manual'){
      const lang=state?.language||'ko';
      destination=lang==='ko'?'manual':'manual-'+(['ja','zh_CN','zh_TW'].includes(lang)?lang:'en');
    }
    void host('open_external',{destination}).catch(problem=>setNotice(String(problem)));
  };
  if(!state)return <Splash error={error} retry={()=>void boot(true)}/>;
  const snapshot=state.options?state:{...state,options:defaults};
  const props={state:snapshot,run,busy};
  const status=state.diagnostic?'진단 모드':error||state.status==='error'?'연결 오류':!state.enabled?'일시 정지':state.firstRun?'입력 언어 등록 필요':state.running?'사용 준비 완료':state.status==='starting'?'연결 중':'입력 기능 중지';
  const menu=(items:typeof navigation[number][])=>items.map(([target,label,Icon])=>{
    const active=page===target||(target==='about'&&page==='credits');
    return <button key={target} className={active?'active':''} aria-current={active?'page':undefined} aria-label={t(label)} title={t(label)} onClick={()=>go(target)}>
      <Icon size={17}/><span>{t(label)}</span>{drafts[target]&&<i className="dirty-mark" title={t('저장하지 않은 변경사항이 있습니다.')}/>}
    </button>;
  });
  const theme=snapshot.options.theme;
  const ThemeIcon=theme==='dark'?Moon:theme==='light'?Sun:Monitor;
  const themeLabel=t('테마')+' / '+t(theme==='dark'?'어둡게':theme==='light'?'밝게':'시스템');
  return <div className={'app-shell'+(folded?' rail-folded':'')}>
    <aside className="sidebar">
      <div className="sidebar-brand" data-tauri-drag-region><span className="brand-version">v{state.version}</span><img src="/lexift-mark.svg" alt="" draggable={false}/><strong>Lexift</strong></div>
      <nav className="main-nav" aria-label={t('메뉴')}>
        {menu(navigation.slice(0,1))}
        <div className="group-label">{t('입력 설정')}</div>
        {menu(navigation.slice(1,3))}
        <div className="group-label">{t('작업 도구')}</div>
        {menu(navigation.slice(3,5))}
        <div className="group-label">{t('환경 설정')}</div>
        {menu(navigation.slice(5))}
      </nav>
      <div className="sidebar-bottom">
        {release?.available&&<button className="update-available" disabled={updateStatus==='checking'||updateStatus==='downloading'||updateStatus==='installing'} onClick={requestUpdate} title={t('업데이트 확인')}><Download size={15}/>v{release.version}</button>}
        <div className="connection-status"><span className={`connection-dot ${state.running&&!error&&state.enabled?'ready':error?'error':''}`}/>{preview?t('미리보기'):t(status)}</div>
      </div>
    </aside>
    <div className="workspace">
      <header className="titlebar" data-tauri-drag-region>
        <div className="toolbar-start">
        <button className="rail-toggle" onClick={foldSidebar} aria-pressed={folded}
          aria-label={t(folded?'사이드바 펼치기':'사이드바 접기')} title={t(folded?'사이드바 펼치기':'사이드바 접기')+'  Ctrl+B'}>
          <PanelLeft size={17}/></button>
        <button className="search-launcher" onClick={()=>setFinder(true)} aria-label={t('메뉴 찾기')}>
          <Search size={14}/><span>{t('메뉴 찾기')}</span><kbd>Ctrl + K</kbd></button>
        </div>
        {notice==='저장했습니다.'&&<span className="save-ack" role="status">{t(notice)}</span>}
        <div className="window-actions">
          <button className="toolbar-extra" aria-label={themeLabel} title={themeLabel} disabled={busy}
            onClick={()=>void run('set_options',{theme:theme==='system'?'light':theme==='light'?'dark':'system'})}><ThemeIcon size={16}/></button>
          <button className="toolbar-extra" aria-label={t('사용설명서')+' F1'} title={t('사용설명서')+'  F1'} onClick={()=>external('manual')}><BookOpenText size={16}/></button>
          <button className="window-power" aria-label={t('종료')} title={t('종료')} onClick={()=>setConfirmation('quit')}><Power size={16}/></button>
          <button aria-label={t('최소화')} onClick={()=>void host('window_action',{action:'minimize'})}><Minus size={16}/></button>
          <button aria-label={t(maximized?'이전 크기':'최대화')} onClick={()=>void host('window_action',{action:'maximize'})}>{maximized?<Copy size={13}/>:<Square size={12}/>}</button>
          <button aria-label={t('알림 영역으로 닫기')} onClick={()=>void host('window_action',{action:'close'})}><X size={17}/></button>
        </div>
      </header>
      <main className="main-content" ref={content} data-page={page}>
        {preview&&<div className="preview-banner">{t('미리보기에서는 실제 설정을 변경하지 않습니다.')}</div>}
        {error&&<div className="error-banner" role="alert"><span>{t(error)}</span><button onClick={()=>void boot(true)}>{t('다시 연결')}</button></div>}
        <div hidden={page!=='dashboard'}>
          {state.firstRun&&<div className="setup-banner"><Globe2 size={21}/><span>{t('사용할 입력 언어를 먼저 등록하세요.')}</span>
            <Button onClick={()=>go('slots')}>{t('입력기 추가')}</Button></div>}
          <Home {...props} go={go} status={status}/>
        </div>
        {visited.has('slots')&&<div hidden={page!=='slots'}><Slots key={'slots-'+resetKey} {...props} onDirty={dirtySlots}/></div>}
        {visited.has('shortcuts')&&<div hidden={page!=='shortcuts'}><Shortcuts key={'keys-'+resetKey} {...props} onDirty={dirtyKeys}/></div>}
        {visited.has('dictionary')&&<div hidden={page!=='dictionary'}><Dictionary key={'dict-'+resetKey} {...props} onDirty={dirtyDictionary}/></div>}
        {visited.has('tools')&&<div hidden={page!=='tools'}><Tools key={'tools-'+resetKey}/></div>}
        {page==='settings'&&<div><Settings {...props} selectLanguage={setLanguageChoice} reset={()=>setConfirmation('reset')} openAppearance={()=>go('appearance')}/></div>}
        {page==='appearance'&&<div><Appearance {...props}/></div>}
        {page==='about'&&<div><About version={state.version} release={release} status={updateStatus} percent={downloadPercent} start={requestUpdate} external={external} credits={()=>setPage('credits')} disabled={!native||state.diagnostic}/></div>}
        {page==='credits'&&<div><Credits version={state.version} back={()=>setPage('about')} external={external}/></div>}
      </main>
    </div>
    {notice&&notice!=='저장했습니다.'&&<div className="toast" role="status"><Bell size={17} aria-hidden="true"/><span>{t(notice)}</span><button aria-label={t('알림 닫기')} onClick={()=>setNotice('')}><X size={16}/></button></div>}
    {finder&&<Finder choose={go} close={()=>setFinder(false)}/>}
    {confirmation&&<Confirm
      title={t(confirmation==='quit'?'Lexift를 종료할까요?':confirmation==='update'?'업데이트 확인':'기본값으로 되돌릴까요?')}
      description={confirmation==='reset'?t('단축키, 입력 언어와 사전을 초기화합니다.'):dirty?t('저장하지 않은 변경사항이 있습니다.'):''}
      accept={t(confirmation==='quit'?'종료':confirmation==='update'?'업데이트 확인':'기본값')}
      danger={confirmation!=='update'} cancel={()=>setConfirmation(null)} confirm={()=>{
        if(confirmation==='quit')void host('quit_app');
        else if(confirmation==='update')void installUpdate();
        else void run('reset_defaults',{confirmed:true}).then(ok=>{if(ok){setResetKey(value=>value+1);setDrafts({})}});
        setConfirmation(null);
      }}/>}
    {languageChoice&&<Confirm title={t('표시 언어 변경')} description={t('표시 언어를 {language}로 바꿀까요?',{language:displayLanguageName(state,languageChoice)})} accept={t('변경')} cancel={()=>setLanguageChoice('')} confirm={()=>{void run('set_general',{language:languageChoice});setLanguageChoice('')}}/>}
  </div>;
}
function displayLanguageName(state:Snapshot,code:string) {
  const locale=state.language.replace('_','-');
  const target=code==='zh_CN'?'zh-Hans':code==='zh_TW'?'zh-Hant':code;
  const fallback=state.languages.find(item=>item.value===code)?.label||code;
  try{return new Intl.DisplayNames([locale],{type:'language',fallback:'none'}).of(target)||fallback}catch{return fallback}
}
