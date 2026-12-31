export type Feature = 'selector' | 'ja' | 'zh' | 'zh_tw' | 'ru' | 'tone';
export type BindingName = Exclude<Feature, 'tone'>;
export type Binding = { mode: string; key: string };
export type Slot = { hkl: string; mode: string; name: string };
export type Entry = { keyword: string; text: string; language: string };
export type Layout = { hkl: string; name: string; tag: string; family: string; modes: {value: string; label: string}[] };
export type Snapshot = {
  options: Options; dictionaryError?: boolean;
  conversionMode?: string; version: string; connected: boolean; diagnostic: boolean; status: 'starting' | 'ready' | 'error'; error: string;
  enabled: boolean; running: boolean; firstRun: boolean; language: string;
  features: Record<Feature, boolean>; shortcuts: Record<BindingName, Binding>;
  slots: Slot[]; layouts: Layout[]; dictionary: Entry[];
  general: {showDashboard: boolean; startNotice: boolean; sound: boolean; autoStart: boolean; capsNotice:boolean};
  languages: {value: string; label: string}[]; translations: Record<string,string>;
};
export type Page = 'dashboard' | 'slots' | 'shortcuts' | 'dictionary' | 'settings' | 'about' | 'credits' | 'tools' | 'appearance';

export type Run = (action:string,payload?:Record<string,unknown>)=>Promise<boolean>;
export type PanelProps = {state:Snapshot;run:Run;busy:boolean};
export type Options = {
  theme:string; preloadJapanese:boolean; reduceMotion:boolean; compact:boolean; autoCheck:boolean;
  selectorColumns:number; rememberSlot:boolean; selectorTimeout:number;
  noticeDuration:number; noticePosition:string; conversionNotice:boolean; cursorNotice:boolean;
  candidateRows:number; candidateWidth:number; candidateSize:number; showReading:boolean;
  showHint:boolean; wrap:boolean; candidatePosition:string; japaneseFirst:string;
  pinyinCandidate:boolean; russianSource:string; traditionalSource:string; cache:boolean;
};
export const defaults:Options={
  theme:'system', preloadJapanese:true, reduceMotion:false, compact:false, autoCheck:true,
  selectorColumns:3, rememberSlot:false, selectorTimeout:0, noticeDuration:0,
  noticePosition:'bottom', conversionNotice:true, cursorNotice:true, candidateRows:6,
  candidateWidth:350, candidateSize:16, showReading:true, showHint:true, wrap:true,
  candidatePosition:'auto', japaneseFirst:'ime', pinyinCandidate:false,
  russianSource:'cycle', traditionalSource:'cycle', cache:true,
};
export const shortcuts:BindingName[]=['selector','ja','zh','zh_tw','ru'];
export const defaultKeys={selector:'Q',ja:'J',zh:'C',zh_tw:'T',ru:'R'};
export const slotKeys='1234567890ABCDE';
