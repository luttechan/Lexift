import { useRef, useState } from 'react';
import { ArrowRightLeft, Check, ClipboardCopy, Eraser, LoaderCircle, Undo2 } from 'lucide-react';
import { host, native } from './bridge';
import { useT } from './i18n';
import { Button, Heading, IconButton } from './ui';

const groups=[
  ['한국어',[['hangul','영문 자판 → 한글'],['keys','한글 → 영문 자판']]],
  ['일본어',[['hira','히라가나'],['kata','가타카나'],['romaji','가나 → 로마자'],['wideKana','전각 가타카나'],['narrowKana','반각 가타카나']]],
  ['중국어',[['s2tw','간체 → 번체'],['t2s','번체 → 간체'],['tones','숫자 → 성조'],['numbers','성조 → 숫자'],['plain','성조 제거'],['bopomofo','병음 → 주음부호']]],
  ['러시아어',[['cyrillic','로마자 → 키릴 문자'],['romanRu','키릴 문자 → 로마자']]],
  ['문자 폭',[['wideAscii','전각 영숫자'],['narrowAscii','반각 영숫자']]],
] as const;
const reverse:Record<string,string>={hangul:'keys',keys:'hangul',hira:'kata',kata:'hira',
  narrowKana:'wideKana',wideKana:'narrowKana',s2tw:'t2s',t2s:'s2tw',tones:'numbers',numbers:'tones',
  romanRu:'cyrillic',cyrillic:'romanRu',wideAscii:'narrowAscii',narrowAscii:'wideAscii'};
const examples:Record<string,string>={
  hangul:'dkssudgktpdy',keys:'안녕하세요',hira:'カタカナ',kata:'ひらがな',romaji:'きょうは サッカー', // i18n-sample
  wideKana:'ｶﾞｯﾂ',narrowKana:'カタカナ',s2tw:'学习汉语',t2s:'學習漢語',
  tones:'ni3 hao3, shi4 jie4',numbers:'nǐ hǎo',plain:'nǐ hǎo',bopomofo:'nǐ hǎo',
  cyrillic:'Privet, mir!',romanRu:'Привет, мир!',wideAscii:'Lexift 1.5',narrowAscii:'Ｌｅｘｉｆｔ　１．５'
};
type DocumentState={input:string;tool:string;group:number};
export function Tools(){
  const t=useT();
  const [doc,setDoc]=useState<DocumentState>({input:'',group:0,tool:'hangul'});
  const [prior,setPrior]=useState<DocumentState[]>([]);
  const [output,setOutput]=useState('');
  const [message,setMessage]=useState('');
  const [busy,setBusy]=useState(false);
  const sequence=useRef(0);
  const {input,tool,group}=doc;
  function choose(next:DocumentState){
    sequence.current++;
    setDoc(next);setMessage('');setOutput('');setBusy(false);
  }
  function push(next:DocumentState){
    setPrior(current=>[...current.slice(-9),doc]);
    choose(next);
  }
  async function transform(){
    if(!input||busy||!native)return;
    const request=++sequence.current;
    setBusy(true);setMessage('');
    try{
      const result=await host('engine_command',{action:'text_tool',payload:{tool,text:input}}) as {text:string};
      if(request===sequence.current)setOutput(result.text);
    }catch(error){
      if(request===sequence.current)setMessage(String(error));
    }finally{if(request===sequence.current)setBusy(false)}
  }
  const copy=async()=>{
    try{await navigator.clipboard.writeText(output);setMessage('복사했습니다.')}
    catch{setMessage('복사하지 못했습니다.')}
  };
  const locale=group===1?'ja':group===2?tool==='s2tw'?'zh-TW':'zh-CN':undefined;
  return <>
    <Heading title={t('문자 도구')}>
      <IconButton label={t('실행 취소')} disabled={!prior.length} onClick={()=>{choose(prior.at(-1)!);setPrior(prior.slice(0,-1))}}><Undo2 size={16}/></IconButton>
      <Button secondary disabled={!input&&!output&&!prior.length} onClick={()=>{setPrior([]);choose({...doc,input:''})}}><Eraser size={15}/>{t('지우기')}</Button>
    </Heading>
    <div className="segments" aria-label={t('언어')} role="group">
      {groups.map(([name,tools],index)=><button key={name} aria-pressed={group===index}
        onClick={()=>{if(group!==index)choose({...doc,group:index,tool:tools[0][0]})}}>{t(name)}</button>)}
    </div>
    <div className="tool-choices" role="group" aria-label={t('입력 방식')}>
      {groups[group][1].map(([key,label])=><button key={key} aria-pressed={key===tool}
        onClick={()=>{if(tool!==key)choose({...doc,tool:key})}}>{key===tool&&<Check size={14}/>}{t(label)}</button>)}
    </div>
    <section className="panel workbench">
      <div className="tool-column">
        <header><label htmlFor="tool-input">{t('원문')}</label>
          <button className="text-action" onClick={()=>push({...doc,input:examples[tool]})}>{t('예시')}</button></header>
        <textarea id="tool-input" autoCapitalize="off" autoCorrect="off" spellCheck={false} lang={locale} maxLength={4096}
          placeholder={examples[tool]} value={input} onChange={e=>choose({...doc,input:e.target.value})}
          onKeyDown={e=>{if(e.ctrlKey&&e.key==='Enter'&&!e.nativeEvent.isComposing){e.preventDefault();void transform()}}}/>
        <footer><small>{input.length.toLocaleString()} / 4,096</small>
          <Button disabled={busy||!input||!native} onClick={()=>void transform()} title="Ctrl + Enter">
            {busy&&<LoaderCircle size={16} className="spinning"/>}{t('변환')}</Button>
        </footer>
      </div>
      <div className="tool-column">
        <header><label htmlFor="tool-output">{t('결과')}</label>
          <IconButton label={t('원문으로 사용')} disabled={!output||output.length>4096} onClick={()=>push({...doc,input:output})}><Undo2 size={15}/></IconButton>
        </header>
        <textarea id="tool-output" lang={locale} readOnly value={output} spellCheck={false}/>
        <footer>
          {reverse[tool]&&<Button secondary disabled={!output||output.length>4096} onClick={()=>push({...doc,input:output,tool:reverse[tool]})}>
            <ArrowRightLeft size={15}/>{t('역방향')}</Button>}
          <Button secondary disabled={!output} onClick={()=>void copy()}><ClipboardCopy size={15}/>{t('복사')}</Button>
        </footer>
      </div>
    </section>
    <div className="tool-message" role="status">{message?t(message):'Ctrl + Enter'}</div>
  </>;
}
