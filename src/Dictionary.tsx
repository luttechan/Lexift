import { useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, ChevronLeft, ChevronRight, CopyPlus, Download, FileUp, Plus, Redo2, Search, Trash2, Undo2, Upload, X } from 'lucide-react';
import { useT } from './i18n';
import { Button, Confirm, Dialog, Heading, IconButton, SaveBar, Select, languageLabels } from './ui';
import type { Entry, PanelProps } from './types';
import { clean, contains, download, errors, languages, MAX_BYTES, MAX_ENTRIES, merge, newRow, parseEntries, type Policy, type Row } from './dictionaryData';

function LanguageOptions(){
  const t=useT();
  return languages.map(value=><option key={value} value={value}>{t(languageLabels[value])}</option>);
}
function Importer({rows,language,cancel,apply}:{
  rows:Row[];language:string;cancel:()=>void;apply:(incoming:Row[])=>void
}){
  const t=useT();
  const file=useRef<HTMLInputElement>(null);
  const [raw,setRaw]=useState('');
  const [error,setError]=useState('');
  const [policy,setPolicy]=useState<Policy>('skip');
  const [fallback,setFallback]=useState(language);
  const [fileName,setFileName]=useState('');
  const reading=useRef(0);
  const parsed=useMemo(()=>{
    if(!raw)return null;
    try{
      const incoming=parseEntries(raw,fallback);
      const {result,conflicts}=merge(rows,incoming,policy);
      if(result.length>MAX_ENTRIES)throw Error('사전은 최대 1,000개까지 저장할 수 있습니다.');
      if(new TextEncoder().encode(JSON.stringify(result.map(clean))).length>MAX_BYTES)throw Error('설정 데이터가 너무 큽니다.');
      return {result,conflicts,added:incoming.length-conflicts,error:''};
    }catch(reason){return {result:[],error:(reason as Error).message,conflicts:0,added:0}}
  },[rows,raw,fallback,policy]);
  async function loadFile(blob?:File){
    if(!blob)return;
    const seq=++reading.current;
    setError('');setFileName(blob.name);setRaw('');
    try{
      if(blob.size>MAX_BYTES+256*1024)throw Error('size');
      const text=new TextDecoder('utf-8',{fatal:true}).decode(await blob.arrayBuffer());
      if(!text.trim())throw Error('empty');
      if(seq===reading.current)setRaw(text);
    }catch{
      if(seq===reading.current)setError(blob.size>MAX_BYTES+256*1024?'설정 데이터가 너무 큽니다.':'파일 형식을 확인하세요.');
    }
  }
  return <Dialog title={t('가져오기')} wide onCancel={cancel}>
    <div className="import-tools">
      <input hidden ref={file} type="file" accept=".json,.csv,.tsv,.txt" onChange={e=>{
        void loadFile(e.target.files?.[0]);e.target.value='';
      }}/>
      <Button secondary onClick={()=>file.current?.click()}><FileUp size={16}/>{t('파일 선택')}</Button>
      <span>{fileName||'JSON / CSV / TSV'}</span>
    </div>
    {!fileName&&<textarea aria-label={t('표 붙여넣기')} placeholder={t('표 붙여넣기')+'   '+t('키워드')+' ⇥ '+t('대치할 텍스트')+' ⇥ ja'}
      spellCheck={false} value={raw} onChange={e=>{setRaw(e.target.value);setError('')}}/>}
    <div className="setting-row"><span>{t('언어')}</span>
      <Select label={t('언어')} value={fallback} onChange={setFallback}><LanguageOptions/></Select></div>
    <div className="setting-row"><span>{t('중복 처리')}</span>
      <Select label={t('중복 처리')} value={policy} onChange={value=>setPolicy(value as Policy)}>
        <option value="skip">{t('건너뛰기')}</option><option value="overwrite">{t('덮어쓰기')}</option>
        <option value="replace">{t('사전 전체 교체')}</option>
      </Select>
    </div>
    {(error||parsed?.error)?<p className="field-error" role="alert">{t(error||parsed?.error||'')}</p>:
      parsed&&<p role="status">{t('추가')} {parsed.added} / {t('중복')} {parsed.conflicts} / {t('전체')} {parsed.result.length}</p>}
    <footer><Button secondary onClick={cancel}>{t('취소')}</Button>
      <Button danger={policy==='replace'} disabled={!parsed||!!parsed.error||!!error} onClick={()=>parsed&&apply(parsed.result)}>
        {t(policy==='replace'?'사전 전체 교체':'가져오기')}</Button></footer>
  </Dialog>;
}
const PAGE=20;
type Props=PanelProps&{onDirty:(value:boolean)=>void};
export function Dictionary({state,run,busy,onDirty}:Props){
  const t=useT();
  const [draft,setDraft]=useState<Row[]>(()=>state.dictionary.map(newRow));
  const [dirty,setDirty]=useState(false);
  const [selected,setSelected]=useState<Set<string>>(new Set());
  const [query,setQuery]=useState('');
  const [language,setLanguage]=useState('');
  const [order,setOrder]=useState('entry');
  const [view,setView]=useState('all');
  const [page,setPage]=useState(0);
  const [editor,setEditor]=useState<{id:string;index:number}|null>(null);
  const [dialog,setDialog]=useState<'import'|'export'|'delete'|'repair'|null>(null);
  const [focus,setFocus]=useState('');
  const [hasExternalChange,setHasExternalChange]=useState(false);
  const history=useRef<{past:Row[][];future:Row[][];typing:string;at:number}>({past:[],future:[],typing:'',at:0});
  const source=useRef(state.dictionary);
  const saving=useRef(false);
  const input=useRef<HTMLInputElement>(null);
  useEffect(()=>onDirty(dirty),[dirty,onDirty]);
  useEffect(()=>{
    if(source.current===state.dictionary)return;
    if(JSON.stringify(source.current)===JSON.stringify(state.dictionary))return;
    source.current=state.dictionary;
    if(!dirty||saving.current)reset(state.dictionary);
    else setHasExternalChange(true);
  },[state.dictionary]);
  useEffect(()=>{
    if(!focus)return;
    const element=document.getElementById('word-'+focus);
    element?.focus();(element as HTMLInputElement)?.select();
    setFocus('');
  },[focus]);
  const problems=useMemo(()=>errors(draft),[draft]);
  const filtered=useMemo(()=>{
    const result=draft.filter(row=>(!language||row.language===language)&&contains(row,query)&&
      (view==='all'||(view==='errors'?problems.has(row.id):selected.has(row.id))));
    if(order==='latest')result.reverse();
    if(order==='name')result.sort((a,b)=>a.keyword.localeCompare(b.keyword,'ko'));
    if(order==='output')result.sort((a,b)=>a.text.localeCompare(b.text,state.language.replace('_','-')));
    return result;
  },[draft,language,query,order,view,problems,selected,state.language]);
  // Re-sorting or filtering on each keystroke can unmount an IME composition.
  // Keep the edited row in place until a new edit, navigation, save or filter.
  // Export and select-all still use the actual search results.
  useEffect(()=>setEditor(null),[query,language,order,view,page,selected]);
  const displayed=useMemo(()=>{
    if(!editor)return filtered;
    const row=draft.find(item=>item.id===editor.id);
    if(!row||filtered[editor.index]===row)return filtered;
    const result=filtered.filter(item=>item.id!==editor.id);
    result.splice(editor.index,0,row);
    return result;
  },[draft,editor,filtered]);
  const pages=Math.max(1,Math.ceil(displayed.length/PAGE));
  const current=Math.min(page,pages-1);
  const visible=displayed.slice(current*PAGE,(current+1)*PAGE);
  const all=filtered.length>0&&filtered.every(row=>selected.has(row.id));
  const edit=history.current;
  function clearFilters(){
    setQuery('');setLanguage('');setOrder('entry');setView('all');setPage(0);
  }
  function reset(entries:Entry[]){
    setDraft(entries.map(newRow));setDirty(false);setSelected(new Set());setHasExternalChange(false);
    history.current={past:[],future:[],typing:'',at:0};
    clearFilters();
  }
  function record(next:Row[],typing=''){
    const now=Date.now();
    if(!typing||typing!==edit.typing||now-edit.at>850){
      edit.past.push(draft);if(edit.past.length>40)edit.past.shift();
    }
    edit.at=now;edit.typing=typing;edit.future=[];
    setDraft(next);setDirty(true);
    if(!typing){setEditor(null);setSelected(new Set())}
  }
  function undo(redo:boolean){
    const next=(redo?edit.future:edit.past).pop();
    if(!next)return;
    (redo?edit.past:edit.future).push(draft);
    edit.typing='';
    setDraft(next);setDirty(edit.past.length>0||JSON.stringify(next.map(clean))!==JSON.stringify(state.dictionary.map(clean)));
    setSelected(new Set());clearFilters();
  }
  function modify(id:string,patch:Partial<Entry>){
    record(draft.map(row=>row.id===id?{...row,...patch}:row),id+Object.keys(patch)[0]);
    if(editor?.id!==id)setEditor({id,index:displayed.findIndex(item=>item.id===id)});
  }
  function add(original?:Row){
    const row=newRow(original||{keyword:'',text:'',language:language||'ja'});
    record([...draft,row]);clearFilters();setPage(Math.floor(draft.length/PAGE));setFocus(row.id);
  }
  function select(rows:Row[],checked:boolean){
    setSelected(previous=>{
      const next=new Set(previous);
      for(const row of rows)if(checked)next.add(row.id);else next.delete(row.id);
      return next;
    });
  }
  async function save(confirmed=false){
    if(state.dictionaryError&&!confirmed){setDialog('repair');return}
    saving.current=true;
    const entries=draft.map(clean);
    try{
      if(await run('save_dictionary',{entries,confirmed})){
        source.current=entries;
        reset(entries);
      }
    }finally{saving.current=false}
  }
  const exported=selected.size?draft.filter(row=>selected.has(row.id)):filtered;
  const title=selected.size?t('선택')+' '+selected.size:t('전체')+' '+filtered.length;
  return <>
    <Heading title={t('사용자 사전')}>
      <IconButton label={t('실행 취소')} disabled={busy||!edit.past.length} onClick={()=>undo(false)}><Undo2 size={16}/></IconButton>
      <IconButton label={t('다시 실행')} disabled={busy||!edit.future.length} onClick={()=>undo(true)}><Redo2 size={16}/></IconButton>
      <Button secondary disabled={busy} onClick={()=>setDialog('import')}><Upload size={15}/>{t('가져오기')}</Button>
      <IconButton label={t('내보내기')} disabled={busy||!exported.length||exported.some(x=>problems.has(x.id))} onClick={()=>setDialog('export')}><Download size={16}/></IconButton>
      <Button disabled={busy||draft.length>=MAX_ENTRIES} onClick={()=>add()}><Plus size={16}/>{t('단어 추가')}</Button>
    </Heading>
    {state.dictionaryError&&<div className="error-banner" role="alert">{t('기존 사전을 읽지 못했습니다.')}</div>}
    {hasExternalChange&&<div className="error-banner" role="alert">{t('다른 곳에서 사전이 변경되었습니다.')}<Button secondary onClick={()=>reset(state.dictionary)}>{t('새로 고침')}</Button></div>}
    <div className="dictionary-bar">
      <div className="search-field"><Search size={16}/>
        <input ref={input} type="search" value={query} placeholder={t('단어 검색')} aria-label={t('단어 검색')}
          onChange={e=>{setQuery(e.target.value);setPage(0)}}/>
        {query&&<IconButton label={t('지우기')} onClick={()=>{setQuery('');setPage(0);input.current?.focus()}}><X size={15}/></IconButton>}
      </div>
      <Select label={t('언어 필터')} value={language} onChange={value=>{setLanguage(value);setPage(0)}}>
        <option value="">{t('모든 언어')}</option><LanguageOptions/>
      </Select>
      <Select label={t('정렬')} value={order} onChange={value=>{setOrder(value);setPage(0)}}>
        <option value="entry">{t('등록순')}</option><option value="latest">{t('최신순')}</option>
        <option value="name">{t('키워드순')}</option><option value="output">{t('대치어순')}</option>
      </Select>
    </div>
    <div className="section-title dict-meta">
      <span>{draft.length.toLocaleString()} / 1,000</span>
      {view!=='all'&&<button onClick={clearFilters}>{t('전체')}<X size={13}/></button>}
      {problems.size>0&&<button className="field-error" onClick={()=>{clearFilters();setView('errors')}}>{t('오류')} {problems.size}</button>}
      {selected.size>0&&<>
        <button onClick={()=>{clearFilters();setView('selected')}}>{t('선택')} {selected.size}</button>
        <Select label={t('언어 일괄 변경')} value="" disabled={busy} onChange={value=>{
          record(draft.map(row=>selected.has(row.id)?{...row,language:value}:row));clearFilters();
        }}><option disabled value="">{t('언어 일괄 변경')}</option><LanguageOptions/></Select>
        <IconButton className="remove" label={t('선택 삭제')} disabled={busy} onClick={()=>setDialog('delete')}><Trash2 size={16}/></IconButton>
        <IconButton label={t('선택 해제')} onClick={()=>{setSelected(new Set());setView('all')}}><X size={16}/></IconButton>
      </>}
    </div>
    {displayed.length?<div className="dictionary-table panel">
      <div className="dictionary-labels">
        <input type="checkbox" aria-label={t('검색 결과 전체 선택')} checked={all} disabled={!filtered.length} onChange={e=>select(filtered,e.target.checked)}/>
        <span>{t('키워드')}</span><span>{t('대치할 텍스트')}</span><span>{t('언어')}</span><span/>
      </div>
      {visible.map((row,i)=>{
        const index=current*PAGE+i+1;
        const issue=problems.get(row.id);
        return <div className={`dictionary-row ${selected.has(row.id)?'selected':''}`} key={row.id}>
          <input type="checkbox" aria-label={`${t('선택')} ${index}`} checked={selected.has(row.id)} onChange={e=>select([row],e.target.checked)}/>
          <input id={'word-'+row.id} aria-label={`${t('키워드')} ${index}`} placeholder={t(row.language==='ru_en'?'영문 발음':'한글 발음')}
            maxLength={64} disabled={busy} value={row.keyword} aria-invalid={!!issue} onChange={e=>modify(row.id,{keyword:e.target.value})}/>
          <textarea rows={1} lang={row.language==='ja'?'ja':undefined} aria-label={`${t('대치할 텍스트')} ${index}`}
            placeholder={t('대치할 텍스트')} disabled={busy} maxLength={8192} value={row.text} onChange={e=>modify(row.id,{text:e.target.value})}/>
          <Select label={`${t('언어')} ${index}`} value={row.language} disabled={busy} onChange={language=>modify(row.id,{language})}><LanguageOptions/></Select>
          <div className="row-tools">
            <IconButton label={`${t('복제')} ${index}`} disabled={busy||draft.length>=MAX_ENTRIES} onClick={()=>add(row)}><CopyPlus size={15}/></IconButton>
            <IconButton className="remove" label={`${t('단어 삭제')} ${index}`} disabled={busy} onClick={()=>record(draft.filter(x=>x.id!==row.id))}><Trash2 size={15}/></IconButton>
          </div>
          {issue&&<span className="field-error row-issue">{t(issue)}</span>}
        </div>;
      })}
    </div>:<div className="empty-state panel">
      <BookOpen size={28}/><h2>{t(draft.length?'검색 결과가 없습니다.':'아직 등록된 단어가 없습니다.')}</h2>
      {draft.length?<Button secondary onClick={clearFilters}>{t('전체')}</Button>:
        <div className="dictionary-example"><span>{t('예시')}</span><strong>도쿄</strong><span>→</span><strong lang="ja">東京</strong><small>{t('한일 변환')}</small></div>}
    </div>}
    {pages>1&&<div className="pagination">
      <IconButton disabled={current===0} label={t('이전')} onClick={()=>setPage(current-1)}><ChevronLeft size={17}/></IconButton>
      <Select label={t('페이지')} value={current} onChange={x=>setPage(Number(x))}>
        {Array.from({length:pages},(_,i)=><option key={i} value={i}>{i+1} / {pages}</option>)}
      </Select>
      <IconButton disabled={current>=pages-1} label={t('다음')} onClick={()=>setPage(current+1)}><ChevronRight size={17}/></IconButton>
    </div>}
    <SaveBar dirty={dirty} busy={busy} invalid={!!problems.size||hasExternalChange} save={()=>void save()} discard={()=>reset(state.dictionary)}/>
    {dialog==='import'&&<Importer rows={draft} language={language||'ja'} cancel={()=>setDialog(null)}
      apply={next=>{record(next);clearFilters();setDialog(null)}}/>}
    {dialog==='export'&&<Dialog title={t('내보내기')} onCancel={()=>setDialog(null)}>
      <p>{title}</p><footer>{['CSV','JSON'].map(format=><Button secondary={format==='CSV'} key={format}
        onClick={()=>{download(exported,format==='CSV');setDialog(null)}}>{format}</Button>)}</footer>
    </Dialog>}
    {dialog==='delete'&&<Confirm danger title={t('선택 삭제')+' ('+selected.size+')'} cancel={()=>setDialog(null)} accept={t('삭제')}
      confirm={()=>{record(draft.filter(row=>!selected.has(row.id)));setDialog(null);setView('all')}}/>}
    {dialog==='repair'&&<Confirm danger title={t('사전 전체 교체')} description={t('기존 사전을 읽지 못했습니다.')}
      cancel={()=>setDialog(null)} accept={t('덮어쓰기')} confirm={()=>{setDialog(null);void save(true)}}/>}
  </>;
}
