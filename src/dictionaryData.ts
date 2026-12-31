import type { Entry } from './types';

export type Row=Entry&{id:string};
export type Policy='skip'|'overwrite'|'replace';
export const languages=['ja','zh','zh_tw','zh_bopomofo','ru_ko','ru_en'];
export const MAX_ENTRIES=1000;
export const MAX_BYTES=15*1024*1024;
export const newRow=(entry:Entry):Row=>({...entry,id:crypto.randomUUID()});
export const clean=(row:Entry):Entry=>{
  const keyword=row.keyword.trim().normalize('NFC');
  return {keyword:row.language==='ru_en'?keyword.toLowerCase().replace(/[’ʼ]/g,"'"):keyword,text:row.text.trim(),language:row.language};
};
export const identity=(row:Entry)=>row.language+'\0'+clean(row).keyword;
export function entryError(entry:Entry){
  const {keyword,text,language}=clean(entry);
  if(!keyword||!text)return '키워드와 대치할 텍스트를 입력하세요.';
  if(language==='ru_en'){
    if(!/^(?=.*[a-z])[a-z'"]{1,64}$/.test(keyword))return '영문 발음을 확인하세요.';
  }else if(!/^(?=.*[가-힣])[가-힣-]{1,64}$/.test(keyword))return '키워드는 한글과 -로 64자 이내로 입력하세요.';
  if(!languages.includes(language)||[...text].length>4096||/[\x00-\x08\x0b\x0c\x0e-\x1f\ud800-\udfff]/u.test(text))return '대치할 텍스트와 언어를 확인하세요.';
  return '';
}
export function errors(rows:Row[]){
  const seen=new Map<string,string>();
  const problems=new Map<string,string>();
  for(const row of rows){
    const error=entryError(row);
    if(error){problems.set(row.id,error);continue}
    const key=identity(row);
    const prior=seen.get(key);
    if(prior){
      problems.set(prior,'같은 언어에 동일한 키워드가 있습니다.');
      problems.set(row.id,'같은 언어에 동일한 키워드가 있습니다.');
    }
    seen.set(key,row.id);
  }
  return problems;
}
const initials='ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
export function contains(entry:Entry,term:string){
  if(!term)return true;
  const needle=term.trim().normalize('NFC').toLowerCase();
  const key=entry.keyword.normalize('NFC').toLowerCase();
  return key.includes(needle)||entry.text.normalize('NFC').toLowerCase().includes(needle)||
    (/^[ㄱ-ㅎ]+$/.test(needle)&&key.replace(/[가-힣]/g,c=>initials[Math.floor((c.charCodeAt(0)-44032)/588)]).includes(needle));
}

function tabular(text:string){
  const delimiter=text.split(/\r?\n/,1)[0].includes('\t')?'\t':',';
  const records:string[][]=[];
  let fields:string[]=[],cell='',quoted=false,closed=false;
  const finish=()=>{
    fields.push(cell);
    cell='';closed=false;
    if(fields.some(x=>x.trim()))records.push(fields);
    fields=[];
    if(records.length>MAX_ENTRIES+1)throw Error('사전은 최대 1,000개까지 저장할 수 있습니다.');
  };
  for(let i=0;i<text.length;i++){
    const ch=text[i];
    if(quoted){
      if(ch!=='"')cell+=ch;
      else if(text[i+1]==='"'){cell+='"';i++}
      else{quoted=false;closed=true}
    }else if(ch===delimiter){fields.push(cell);cell='';closed=false}
    else if(ch==='\r'||ch==='\n'){if(ch==='\r'&&text[i+1]==='\n')i++;finish()}
    else if(closed)throw Error('파일 형식을 확인하세요.');
    else if(ch==='"'&&!cell)quoted=true;
    else cell+=ch;
    if(cell.length>8192||fields.length>3)throw Error('파일 형식을 확인하세요.');
  }
  if(quoted)throw Error('파일 형식을 확인하세요.');
  finish();
  if(records[0]?.[0]?.trim().toLowerCase()==='keyword'&&records[0]?.[1]?.trim().toLowerCase()==='text')records.shift();
  return records.map(fields=>{
    if(fields.length!==2&&fields.length!==3)throw Error('파일 형식을 확인하세요.');
    const [keyword,word,language]=fields;
    return {keyword,text:word,language:language?.trim()};
  });
}

export function parseEntries(input:string,fallback:string):Row[]{
  const text=input.replace(/^\uFEFF/,'').replace(/^[ \r\n]+/,'');
  let entries:unknown;
  if(text.startsWith('[')||text.startsWith('{')){
    try{
      const data=JSON.parse(text);
      if(Array.isArray(data))entries=data;
      else if(data?.format==='Lexift'&&data?.version===1)entries=data.entries;
    }catch{throw Error('파일 형식을 확인하세요.')}
  }else entries=tabular(text);
  if(!Array.isArray(entries)||entries.length===0)throw Error('파일 형식을 확인하세요.');
  if(entries.length>MAX_ENTRIES)throw Error('사전은 최대 1,000개까지 저장할 수 있습니다.');
  const rows=entries.map(entry=>{
    if(typeof entry?.keyword!=='string'||typeof entry?.text!=='string')throw Error('파일 형식을 확인하세요.');
    const language=entry.language===undefined||entry.language===''?fallback:entry.language;
    if(!languages.includes(language))throw Error('파일 형식을 확인하세요.');
    return newRow(clean({...entry,language}));
  });
  const problem=errors(rows).values().next().value;
  if(problem)throw Error(problem);
  return rows;
}

export function merge(rows:Row[],incoming:Row[],policy:Policy){
  const map=new Map(rows.map((row,index)=>[identity(row),index]));
  const result=policy==='replace'?[]:[...rows];
  let conflicts=0;
  for(const row of incoming){
    const index=map.get(identity(row));
    if(index!==undefined)conflicts++;
    if(policy==='replace'||index===undefined)result.push(row);
    else if(policy==='overwrite')result[index]={...row,id:rows[index].id};
  }
  return {result,conflicts};
}
export function jsonBackup(rows:Entry[]){
  return JSON.stringify({format:'Lexift',version:1,entries:rows.map(clean)},null,2);
}
export function csvExport(rows:Entry[]){
  const cell=(value:string)=>{
    // Spreadsheet consumers can interpret a leading operator as a formula.
    const safe=/^[=+\-@\t\r]/.test(value)?"'"+value:value;
    return '"'+safe.replace(/"/g,'""')+'"';
  };
  return '\uFEFFkeyword,text,language\r\n'+rows.map(row=>{
    const {keyword,text,language}=clean(row);
    return [keyword,text,language].map(cell).join(',');
  }).join('\r\n');
}
export function download(rows:Entry[],csv=false){
  const text=csv?csvExport(rows):jsonBackup(rows);
  const blob=new Blob([text],{type:csv?'text/csv;charset=utf-8':'application/json'});
  const a=document.createElement('a');
  const url=URL.createObjectURL(blob);
  a.href=url;
  a.download=`Lexift-${new Date().toISOString().slice(0,10)}.${csv?'csv':'json'}`;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
}
