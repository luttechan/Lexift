"""Validated desktop preferences shared by the controller and non-focusable windows."""
import json

DEFAULTS = dict(theme='system', preloadJapanese=True, reduceMotion=False, compact=False, autoCheck=True,
                selectorColumns=3, rememberSlot=False, selectorTimeout=0,
                noticeDuration=0, noticePosition='bottom', conversionNotice=True,
                cursorNotice=True, candidateRows=6, candidateWidth=350,
                candidateSize=16, showReading=True, showHint=True, wrap=True,
                candidatePosition='auto', japaneseFirst='ime', pinyinCandidate=False,
                russianSource='cycle', traditionalSource='cycle', cache=True)
CHOICES = dict(theme=('system','light','dark'), selectorColumns=(2,3,4,5),
               selectorTimeout=(0,3,5,10,15), noticeDuration=(0,800,1500,2500,4000),
               noticePosition=('bottom','center','cursor','corner'),
               candidateRows=tuple(range(3,11)), candidateWidth=(300,350,400,460,520),
               candidateSize=(14,16,18,20,22), candidatePosition=('auto','above'),
               japaneseFirst=('ime','hira','kata'), russianSource=('cycle','ru_ko','ru_en'),
               traditionalSource=('cycle','zh_tw','zh_bopomofo'))
KEY='desktop/options_v1'

def update_options(original, patch):
    if not isinstance(patch,dict):
        raise ValueError('지원하지 않는 설정입니다.')
    for key,value in patch.items():
        if key not in DEFAULTS or type(value)!=type(DEFAULTS[key]) or (key in CHOICES and value not in CHOICES[key]):
            raise ValueError('설정 값을 확인하세요.')
    return {**original,**patch}

def load_options(store):
    current=DEFAULTS.copy()
    try:
        saved=json.loads(store.value(KEY,'{}',str))
        if isinstance(saved,dict):
            for key,value in saved.items():
                try:current=update_options(current,{key:value})
                except ValueError:pass
    except (TypeError,ValueError):
        pass
    return current

def persist(store, options):
    previous=store.value(KEY,'{}',str)
    store.setValue(KEY,json.dumps(options,separators=(',',':')))
    store.sync()
    status=store.status()
    if getattr(status,'value',status)!=0:
        store.setValue(KEY,previous)
        store.sync()
        raise OSError('저장하지 못했습니다.')

def appearance(options):
    return {k:options[k] for k in ('theme','reduceMotion') if k in options}

def prefer_reading(language, data, options):
    """Keep the IME payload immutable so switching preference never poisons the cache."""
    if language=='ja' and options.get('japaneseFirst','ime')!='ime' and data.get('kana'):
        from text_tools import kana
        value=kana(data['kana'],options['japaneseFirst'])
        pairs=[(value,data['kana'])]
    elif language in ('zh','zh_tw') and options.get('pinyinCandidate') and data.get('kana'):
        pairs=[]
        for form in data.get('readings',[]):
            if form and (form,form) not in pairs:pairs.append((form,form))
            if len(pairs)>=3:break
        if not pairs:return data
    else:
        return data
    readings=data.get('readings',[])
    previous=[(v,readings[i] if i<len(readings) else data.get('kana',v)) for i,v in enumerate(data.get('candidates',[]))]
    values={v for v,_ in pairs}
    remaining=[row for row in previous if row[0] not in values]
    if language=='ja':rows=pairs+remaining
    else:rows=remaining[:1]+pairs+remaining[1:]
    return dict(data,candidates=[value for value,_ in rows],readings=[reading for _,reading in rows])
