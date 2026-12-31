import { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Check, CopyPlus, GripVertical, Plus, RefreshCw, RotateCcw, Trash2, Wand2 } from 'lucide-react';
import { useT } from './i18n';
import { Button, Heading, IconButton, SaveBar, Select, Setting, SymbolTile, Toggle, names } from './ui';
import { defaultKeys, shortcuts, slotKeys, type BindingName, type Layout, type PanelProps, type Slot, type Snapshot } from './types';
import { bindingLabel } from './bridge';

type Props=PanelProps&{onDirty:(value:boolean)=>void};
function equal(a:unknown,b:unknown):boolean{
  if(a===b)return true;
  if(!a||!b||typeof a!=='object'||typeof b!=='object')return false;
  const keys=Object.keys(a);
  return keys.length===Object.keys(b).length&&keys.every(key=>equal(Reflect.get(a,key),Reflect.get(b,key)));
}
const slotFrom=(layout:Layout,mode=layout.modes[0].value):Slot=>({
  hkl:layout.hkl,mode,name:(mode===layout.modes[0].value?layout.name:
    (layout.modes.find(option=>option.value===mode)?.label||layout.name)).slice(0,32)
});

export function Slots({state,run,busy,onDirty}:Props){
  const t=useT();
  const [draft,setDraft]=useState<Slot[]>(state.slots);
  const source=JSON.stringify(state.slots);
  const [drag,setDrag]=useState<number|null>(null);
  const list=useRef<HTMLDivElement>(null);
  const layouts=state.layouts.filter(layout=>layout.modes.length);
  const normalized=draft.map(row=>({...row,name:row.name.trim()}));
  const dirty=!equal(normalized,state.slots);
  useEffect(()=>setDraft(state.slots),[source]);
  useEffect(()=>onDirty(dirty),[dirty,onDirty]);
  const invalid=draft.length===0||draft.some(slot=>!slot.name.trim()||!layouts.some(item=>
    item.hkl===slot.hkl&&item.modes.some(mode=>mode.value===slot.mode)));
  function change(index:number,patch:Partial<Slot>){
    setDraft(rows=>rows.map((item,i)=>i===index?{...item,...patch}:item));
  }
  function move(from:number,to:number){
    if(busy||from===to||from<0||to<0||Math.max(from,to)>=draft.length)return;
    setDraft(rows=>{
      const next=[...rows];
      next.splice(to,0,...next.splice(from,1));
      return next;
    });
  }
  function add(index?:number){
    if(draft.length>=15||busy||!layouts.length)return;
    const rows=[...draft];
    const layout=layouts.find(x=>!rows.some(row=>row.hkl===x.hkl))||layouts[0];
    const n=index===undefined?rows.length:index+1;
    rows.splice(n,0,index===undefined?slotFrom(layout):{...rows[index]});
    setDraft(rows);
    requestAnimationFrame(()=>{
      const input=list.current?.querySelectorAll('input')[n];
      input?.focus();input?.select();
    });
  }
  const missing=layouts.filter(x=>!draft.some(row=>row.hkl===x.hkl));
  return <>
    <Heading title={t('입력 언어')}>
      <IconButton disabled={busy} label={t('새로 고침')} onClick={()=>void run('get_state')}><RefreshCw size={16}/></IconButton>
      <Button secondary disabled={busy||draft.length>=15||!missing.length}
        onClick={()=>setDraft([...draft,...missing.map(item=>slotFrom(item))].slice(0,15))}><Wand2 size={15}/>{t('모두 추가')}</Button>
      <Button disabled={busy||draft.length>=15||!layouts.length} onClick={()=>add()}><Plus size={16}/>{t('입력기 추가')}</Button>
    </Heading>
    <div className="section-title">
      <h2>{t('언어 전환')} <span className="muted">{draft.length} / 15</span></h2>
      <span className="muted">{bindingLabel(state.shortcuts.selector.mode)} + {state.shortcuts.selector.key}</span>
    </div>
    <div className="slot-editor panel" ref={list}>
      {draft.map((row,index)=>{
        const layout=layouts.find(x=>x.hkl===row.hkl);
        const valid=layout?.modes.some(mode=>mode.value===row.mode);
        return <section key={index} className={`slot-row ${drag===index?'moving':''}`}
          onDragOver={event=>{if(drag!==null)event.preventDefault()}} onDrop={event=>{
            if(drag===null)return;
            event.preventDefault();move(drag,index);setDrag(null);
          }}>
          <div className="slot-handle" draggable={!busy} title={t('순서 변경')}
            onDragStart={event=>{event.dataTransfer.effectAllowed='move';event.dataTransfer.setData('text/plain',String(index));setDrag(index)}}
            onDragEnd={()=>setDrag(null)}>
            <GripVertical size={15}/><kbd className="row-number">{slotKeys[index]}</kbd>
          </div>
          <div className="slot-fields">
            <Select label={`${t('입력기')} ${index+1}`} value={row.hkl} disabled={busy} onChange={hkl=>{
              const next=layouts.find(item=>item.hkl===hkl);
              if(next)change(index,slotFrom(next));
            }}>
              {!layout&&<option value={row.hkl}>{t('사용할 수 없는 입력기')}</option>}
              {layouts.map(item=><option key={item.hkl} value={item.hkl}>{item.name} ({item.tag})</option>)}
            </Select>
            <Select label={`${t('입력 모드')} ${index+1}`} value={row.mode} disabled={busy||!layout}
              onChange={mode=>change(index,layout&&row.name===slotFrom(layout,row.mode).name?slotFrom(layout,mode):{mode})}>
              {!valid&&<option value={row.mode}>{t('사용할 수 없는 입력기')}</option>}
              {layout?.modes.map(item=><option key={item.value} value={item.value}>{item.label}</option>)}
            </Select>
            <div className="name-field"><input aria-label={`${t('표시 이름')} ${index+1}`} maxLength={32}
              disabled={busy} value={row.name} aria-invalid={!row.name.trim()} onChange={e=>change(index,{name:e.target.value})}/>
              <IconButton label={`${t('기본 이름')} ${index+1}`} disabled={!layout||busy}
                onClick={()=>layout&&change(index,{name:slotFrom(layout,row.mode).name})}><RotateCcw size={13}/></IconButton>
            </div>
          </div>
          <div className="row-tools">
            <IconButton label={`${t('위로')} ${index+1}`} disabled={busy||index===0} onClick={()=>move(index,index-1)}><ArrowUp size={15}/></IconButton>
            <IconButton label={`${t('아래로')} ${index+1}`} disabled={busy||index===draft.length-1} onClick={()=>move(index,index+1)}><ArrowDown size={15}/></IconButton>
            <IconButton label={`${t('복제')} ${index+1}`} disabled={busy||draft.length>=15} onClick={()=>add(index)}><CopyPlus size={15}/></IconButton>
            <IconButton label={`${t('삭제')} ${index+1}`} disabled={busy||draft.length===1} className="remove"
              onClick={()=>setDraft(rows=>rows.filter((_,n)=>n!==index))}><Trash2 size={15}/></IconButton>
          </div>
        </section>;
      })}
    </div>
    <SaveBar dirty={dirty||state.firstRun} busy={busy} invalid={invalid}
      message={invalid?t('입력기 정보를 확인하세요.'):state.firstRun?t('입력 언어 등록 필요'):undefined}
      save={()=>void run('save_slots',{slots:normalized})}
      discard={dirty?()=>setDraft(state.slots):undefined}/>
  </>;
}

const keys=[...'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789',...Array.from({length:12},(_,n)=>`F${n+1}`)];
export function Shortcuts({state,run,busy,onDirty}:Props){
  const t=useT();
  const [draft,setDraft]=useState(state.shortcuts);
  const committed=useRef(state.shortcuts);
  const dirty=!equal(draft,state.shortcuts);
  useEffect(()=>onDirty(dirty),[dirty,onDirty]);
  useEffect(()=>{
    const previous=committed.current;
    committed.current=state.shortcuts;
    setDraft(current=>{
      const next={...current};
      for(const name of shortcuts)if(!equal(previous[name],state.shortcuts[name]))next[name]=state.shortcuts[name];
      return next;
    });
  },[state.shortcuts]);
  const reserved=(key:BindingName)=>draft[key].mode==='caps'&&['0','1','2','3','4'].includes(draft[key].key);
  const collision=(key:BindingName,values:Snapshot['shortcuts'])=>
    shortcuts.some(other=>other!==key&&equal(values[other],draft[key]))||(state.features.tone&&reserved(key));
  const invalid=shortcuts.some(name=>collision(name,draft));
  const defaults=(name:BindingName)=>({mode:'caps',key:defaultKeys[name]});
  return <>
    <Heading title={t('단축키')}>
      <Button secondary disabled={busy} onClick={()=>setDraft(Object.fromEntries(shortcuts.map(n=>[n,defaults(n)])) as Snapshot['shortcuts'])}>
        <RotateCcw size={15}/>{t('기본 단축키')}</Button>
    </Heading>
    <div className="panel shortcut-list">{shortcuts.map((name,index)=>{
      const duplicate=collision(name,draft);
      const unchanged=equal(draft[name],state.shortcuts[name]);
      return <section className="shortcut-editor" key={name}>
        <div className="shortcut-title">
          <SymbolTile index={index}/><h2>{t(names[name])}</h2>
          <Toggle label={t(names[name])} checked={state.features[name]} disabled={busy}
            onChange={enabled=>void run('set_feature',{name,enabled})}/>
        </div>
        <div className="binding-fields">
          <Select label={`${t(names[name])} ${t('조합')}`} value={draft[name].mode} disabled={busy}
            onChange={mode=>setDraft({...draft,[name]:{...draft[name],mode}})}>
            {['caps','ctrl_shift','ctrl_alt'].map(mode=><option key={mode} value={mode}>{bindingLabel(mode)}</option>)}
          </Select><span>+</span>
          <Select label={`${t(names[name])} ${t('키')}`} value={draft[name].key} disabled={busy}
            onChange={key=>setDraft({...draft,[name]:{...draft[name],key}})}>
            {keys.map(key=><option key={key} value={key}>{key}</option>)}
          </Select>
          <IconButton label={`${t(names[name])} ${t('기본값')}`} disabled={busy||equal(defaults(name),draft[name])}
            onClick={()=>setDraft({...draft,[name]:defaults(name)})}><RotateCcw size={15}/></IconButton>
          <Button secondary disabled={busy||duplicate||unchanged||collision(name,state.shortcuts)}
            onClick={()=>void run('set_shortcut',{name,...draft[name]})}>{t('적용')}</Button>
        </div>
        {duplicate&&<p className="field-error" role="alert">{t('이미 사용 중인 단축키입니다.')}</p>}
      </section>;
    })}</div>
    <section className="panel tone-row">
      <Setting label={t('병음 성조')} checked={state.features.tone} disabled={busy||(!state.features.tone&&shortcuts.some(reserved))}
        change={enabled=>void run('set_feature',{name:'tone',enabled})}/>
      <p className="muted">{t('병음 입력 후 Caps + 1~4로 성조 지정, Caps + 0으로 해제.')}</p>
      {!state.features.tone&&shortcuts.some(reserved)&&<p className="field-error">{t('이미 사용 중인 단축키입니다.')}</p>}
    </section>
    {dirty&&<div className="save-row">
      <span>{t('저장하지 않은 변경사항이 있습니다.')}</span>
      <Button secondary disabled={busy} onClick={()=>setDraft(state.shortcuts)}>{t('되돌리기')}</Button>
      <Button className="save-page" disabled={busy||invalid} onClick={()=>void run('save_shortcuts',{shortcuts:draft})}>
        <Check size={16}/>{t('모두 적용')}</Button>
    </div>}
  </>;
}
