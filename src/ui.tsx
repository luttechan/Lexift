import { useEffect, useRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { Check, ChevronDown, X } from 'lucide-react';
import { bindingLabel } from './bridge';
import { useT } from './i18n';
import type { Binding, Feature } from './types';

export const names:Record<Feature,string>={
  selector:'언어 전환', ja:'한일 변환', zh:'한중 변환', zh_tw:'번체 / 주음부호', ru:'러시아어 변환', tone:'병음 성조'
};
export const languageLabels:Record<string,string>={
  ja:'일본어',zh:'중국어 간체',zh_tw:'중국어 번체',zh_bopomofo:'주음부호',ru_ko:'한러 변환',ru_en:'영러 변환'
};
export function Toggle({checked,label,onChange,disabled=false}:{
  checked:boolean;label:string;onChange:(value:boolean)=>void;disabled?:boolean
}){
  return <button type="button" className={`toggle ${checked?'on':''}`} role="switch"
    aria-checked={checked} aria-label={label} disabled={disabled} onClick={()=>onChange(!checked)}><span/></button>;
}
export function Button({secondary=false,danger=false,className='',...props}:
  ButtonHTMLAttributes<HTMLButtonElement>&{secondary?:boolean;danger?:boolean}){
  return <button type="button" className={`button ${secondary?'secondary':''} ${danger?'danger':''} ${className}`} {...props}/>;
}
export function IconButton({label,className='',...props}:ButtonHTMLAttributes<HTMLButtonElement>&{label:string}){
  return <button type="button" className={'icon-button '+className} aria-label={label} title={label} {...props}/>;
}
export function Select({label,value,onChange,children,disabled=false}:{
  label:string;value:string|number;onChange:(value:string)=>void;children:ReactNode;disabled?:boolean
}) {
  return <div className="select-wrap"><select className="field-select" aria-label={label} value={value}
    disabled={disabled} onChange={event=>onChange(event.target.value)}
    onWheel={event=>{if(event.target===document.activeElement)event.currentTarget.blur()}}>{children}</select>
    <ChevronDown size={15} aria-hidden="true"/></div>;
}
export function Shortcut({binding}:{binding:Binding}){
  return <span className="shortcut">{[...bindingLabel(binding.mode).split(' + '),binding.key]
    .map((key,i)=><kbd key={i}>{key}</kbd>)}</span>;
}
export function SymbolTile({index}:{index:number}){
  return <span className={`feature-symbol symbol-${index}`} aria-hidden="true"
    lang={['en','ja','zh-CN','zh-TW','ru','zh-CN'][index]}>{['Aa','あ','简','繁','Я','ǎ'][index]}</span>;
}
export function Heading({title,children}:{title:string;children?:ReactNode}) {
  return <div className="page-heading"><h1>{title}</h1>{children&&<div className="heading-actions">{children}</div>}</div>;
}
export function Dialog({title,children,onCancel,wide=false}:{
  title:string;children:ReactNode;onCancel:()=>void;wide?:boolean
}){
  const t=useT();
  const ref=useRef<HTMLDialogElement>(null);
  useEffect(()=>{
    const element=ref.current!;
    element.showModal();
    const target=element.querySelector<HTMLElement>('[data-autofocus]');
    target?.focus();
    return ()=>element.close();
  },[]);
  return <dialog className={'dialog'+(wide?' wide':'')} ref={ref} onCancel={event=>{event.preventDefault();onCancel()}} aria-label={title}>
    <header><h2>{title}</h2><IconButton label={t('닫기')} onClick={onCancel}><X size={18}/></IconButton></header>
    {children}
  </dialog>;
}
export function Confirm({title,description,accept,cancel,confirm,danger=false}:{
  title:string;description?:string;accept:string;cancel:()=>void;confirm:()=>void;danger?:boolean
}){
  const t=useT();
  return <Dialog title={title} onCancel={cancel}>
    {description&&<p>{description}</p>}
    <footer><Button secondary onClick={cancel} data-autofocus>{t('취소')}</Button>
      <Button danger={danger} onClick={confirm}>{accept}</Button></footer>
  </Dialog>;
}
export function Setting({label,checked,disabled,change}:{
  label:string;checked:boolean;disabled:boolean;change:(value:boolean)=>void
}) {
  return <div className="setting-row"><span>{label}</span>
    <Toggle label={label} checked={checked} disabled={disabled} onChange={change}/></div>;
}
export function SaveBar({dirty,busy,invalid,save,discard,message}:{
  dirty:boolean;busy:boolean;invalid?:boolean;save:()=>void;discard?:()=>void;message?:string
}) {
  const t=useT();
  return <div className="save-row">
    <span aria-live="polite" className={invalid?'field-error':''}>{message||(dirty?t('저장하지 않은 변경사항이 있습니다.'):'')}</span>
    {discard&&dirty&&<Button secondary disabled={busy} onClick={discard}>{t('되돌리기')}</Button>}
    <Button className="save-page" disabled={!dirty||busy||invalid} onClick={save}><Check size={16}/>{t('저장')}</Button>
  </div>;
}
