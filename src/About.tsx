import { ArrowLeft, ArrowUpRight, BookOpen, ChevronRight, Code2, Download, Globe2, HeartHandshake, LoaderCircle, Users } from 'lucide-react';
import { useT } from './i18n';

export type Release = {version: string; available: boolean; installable: boolean};
export type UpdateStatus = 'idle' | 'checking' | 'downloading' | 'installing' | 'current' | 'failed';

export function About({version, release, status, percent, start, external, credits, disabled}: {
  version: string;
  release: Release | null;
  status: UpdateStatus;
  percent: number;
  start: () => void;
  external: (destination: string) => void;
  credits: () => void;
  disabled: boolean;
}) {
  const t = useT();
  const working = status==='checking' || status==='downloading' || status==='installing';
  const descriptions: Record<UpdateStatus,string> = {
    idle: '', checking: '업데이트를 확인하는 중...', downloading: '업데이트를 다운로드하고 있습니다.',
    installing: '설치기 실행 중', current: '최신 버전입니다.', failed: '업데이트 실패',
  };
  return <>
    <div className="page-heading"><h1>{t('프로그램 정보')}</h1></div>
    <section className="panel product-summary">
      <img src="/lexift-mark.svg" width="56" height="56" alt=""/>
      <div><h2>Lexift</h2><span className="muted">v{version}</span></div>
      <button className="button secondary" onClick={start} disabled={disabled || working}>
        {working ? <LoaderCircle className="spinning" size={16}/> : <Download size={16}/>}
        {t('업데이트 확인')}
      </button>
      {(status!=='idle'||release?.available)&&<div className="update-status" role="status">
        <span>{t(descriptions[status]) || `v${release?.version}`}</span>
        {status==='downloading'&&<><progress max="100" value={percent} aria-label={t('업데이트를 다운로드하고 있습니다.')}/><span>{percent}%</span></>}
        {status==='failed'&&<button className="inline-link" disabled={disabled} onClick={()=>external('releases')}>{t('다운로드')}<ArrowUpRight size={14}/></button>}
      </div>}
    </section>
    <section className="panel grouped-links">
      <button className="detail-link" onClick={credits}>
        <Users size={18}/><span>{t('크레딧')}</span><ChevronRight size={17}/>
      </button>
      {([['website','홈페이지',Globe2],['manual','사용설명서',BookOpen],['github','GitHub',Code2],['paypal','개발 후원',HeartHandshake]] as const).map(([destination,label,Icon])=>
        <button className="detail-link" key={destination} onClick={()=>external(destination)}>
          <Icon size={18}/><span>{t(label)}</span><ArrowUpRight size={16}/>
        </button>)}
    </section>
  </>;
}

export function Credits({version, back, external}: {version: string; back: () => void; external: (destination: string) => void}) {
  const t = useT();
  return <>
    <div className="page-heading">
      <button className="back-link" onClick={back}><ArrowLeft size={16}/>{t('프로그램 정보')}</button>
      <h1>{t('크레딧')}</h1>
    </div>
    <section className="panel credits">
      <div className="credit-profile">
        <img src="/lutein-studio.png" width="80" height="66" alt=""/>
        <h2>Lutein Studio</h2><p className="muted">Lexift {version}</p>
      </div>
      <dl className="credit-people">
        <div><dt>{t('개발 및 디자인')}</dt><dd>Lutté Laurent</dd></div>
        <div><dt>{t('일본어 번역 및 QA')}</dt><dd>루노</dd></div>
      </dl>
      <div className="credit-footer">
        <span className="muted">© 2026 Lutté Laurent</span>
        <button className="inline-link" onClick={()=>external('github')}>GitHub<ArrowUpRight size={15}/></button>
      </div>
    </section>
  </>;
}
