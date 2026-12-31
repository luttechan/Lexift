"""Russian phonetic candidates for Hangul and Latin spelling."""
import re,unicodedata as u

KO_WORDS={
'프리벳':'привет','프리베트':'привет','쁘리벳':'привет','스파시바':'спасибо','스빠시바':'спасибо',
'즈드라스트부이테':'здравствуйте','즈드라브스트부이테':'здравствуйте','즈드라스뜨부이쩨':'здравствуйте',
'하라쇼':'хорошо','하로쇼':'хорошо','네트':'нет','녜트':'нет','다':'да','야':'я',
'류블류':'люблю','리우블리우':'люблю','러시아':'россия','로시야':'россия','로씨야':'россия',
'모스크바':'москва','푸시킨':'пушкин','뿌슈낀':'пушкин','보드카':'водка',
'드루지야':'друзья','드루쟈':'друзья','아진':'один','아딘':'один',
}
EN_WORDS={'harasho':'хорошо','horosho':'хорошо','spasiba':'спасибо','druzya':'друзья','schastye':'счастье','zdravstvuyte':'здравствуйте','zdravstvuite':'здравствуйте'}
EN_VARIANTS={
    'tchaikovsky':('чайковский',), 'chaikovsky':('чайковский',), 'dmitry':('дмитрий',),
    'alexey':('алексей',), 'alexander':('александр',), 'moscow':('москва',),
    'podyezd':('подъезд',), 'obyekt':('объект',), 'obyavlenie':('объявление',),
    'obyyom':('объём',), 'obyom':('объём','объем'), 'semya':('семья',),
    'pyat':('пять',), 'sem':('семь',), 'vosem':('восемь',), 'desyat':('десять',),
    'schastie':('счастье',), 'rossia':('россия',), 'yunost':('юность',),
    'zhizn':('жизнь',), 'lyubov':('любовь',), 'noch':('ночь',),
    'dozhd':('дождь',), 'malchik':('мальчик',), 'bolshoy':('большой',),
    'vse':('все','всё'), 'ves':('вес','весь'), 'vsyo':('всё','все'),
    'elka':('ёлка','елка'), 'ezh':('ёж','еж'), 'eshche':('ещё','еще'),
    'teply':('тёплый','теплый'), 'moe':('моё','мое'), 'tvoe':('твоё','твое'),
    'mel':('мел','мёл'), 'sel':('сел','съел','сёл'), 'nebo':('небо','нёбо'),
    'mat':('мат','мать'), 'brat':('брат','брать'), 'ugol':('угол','уголь'),
    'den':('день',), 'sol':('соль',),
    'sergey':('сергей',), 'yuri':('юрий','юри'), 'mariya':('мария',),
}
ON=[('г','к'),('к',),('н',),('д','т'),('т',),('р','л'),('м',),('б','в','п'),('п',),('с',),('с',),('',),('ж','з'),('ц',),('ч',),('к',),('т',),('п','ф'),('х',)]
VO=['а','э','я','е','о','е','ё','е','о','ва','вэ','ве','ё','у','во','ве','ви','ю','ы','и','и']
FI=['','к','к','кс','н','н','н','т','л','лк','лм','лп','лс','лт','лп','лх','м','п','пс','т','т','нг','т','т','к','т','п','х']
CLUSTERS={'пр','бр','тр','др','кр','гр','фр','вр','сп','ст','ск','зд','пл','бл','кл','гл','фл','вл','стр'}
DIGRAPHS=[('shch','щ'),('sch','щ'),('sh','ш'),('ch','ч'),('zh','ж'),('kh','х'),('ts','ц'),('yo','ё'),('jo','ё'),('yu','ю'),('ju','ю'),('ya','я'),('ja','я'),('ye','е')]
SINGLE=dict(zip('abvgdezijklmnoprstufhcy', 'абвгдезийклмноп рстуфхцы'.replace(' ','')))
SINGLE.update({'w':'в','q':'к','x':'кс','é':'э','ė':'э','ë':'ё','ĭ':'й','č':'ч','š':'ш','ž':'ж',"'":'ь','"':'ъ'})

def normalized(text):
    if not isinstance(text,str) or len(text)>256:raise ValueError('Use at most 256 characters')
    return u.normalize('NFKC',text).replace('ʹ',"'").replace('ʺ','\"').replace('’',"'").replace('ʼ',"'").replace('I\u0361U','YU').replace('I\u0361u','Yu').replace('I\u0361A','YA').replace('I\u0361a','Ya').replace('i\u0361u','yu').replace('i\u0361a','ya')

def english(word):
    source=word.casefold();out='';i=0
    # Quoted phrases retain punctuation. Inside a spelling, apostrophes and
    # double quotes are still explicit soft and hard signs.
    if len(word)>2 and word[0]==word[-1] and word[0] in (chr(34),chr(39)):
        return [word[0]+v+word[-1] for v in english(word[1:-1])]

    while i<len(source):
        if source.startswith('iy',i) and i+2==len(source):out+='ий';i+=2;continue
        match=next(((key,value) for key,value in DIGRAPHS if source.startswith(key,i)),None)
        if match:out+=match[1];i+=len(match[0]);continue
        c=source[i]
        out+=('й' if c=='y' and i>0 and source[i-1] in 'aeiou' else SINGLE.get(c,c));i+=1
    canonical=EN_WORDS.get(source,out)
    forms=[*EN_VARIANTS.get(source,()),canonical]
    # Explicit ё spellings can also be written without its dots. Keep the
    # precise spelling first and avoid combinations of speculative letters.
    if 'ё' in canonical:
        forms.append(canonical.replace('ё','е'))
    if 'é' in source:
        forms.insert(0,english(source.replace('é','е\u0301'))[0])
    if source.endswith('yy') and len(source)>2:
        forms.insert(0,out[:-2]+'ый')
    if word.isupper():
        forms=[form.upper() for form in forms]
    elif word[:1].isupper():
        forms=[form[:1].upper()+form[1:] for form in forms]
    return list(dict.fromkeys(forms))[:12]

def korean(word):
    paths=[('',0)]
    for i,c in enumerate(word):
        if not '가'<=c<='힣':parts=[(c,0)]
        else:
            code=ord(c)-0xac00;on=code//588;v=code%588//28;tail=code%28
            next_on=(ord(word[i+1])-0xac00)//588 if i+1<len(word) and '가'<=word[i+1]<='힣' else None
            previous=ord(word[i-1])-0xac00 if i and '가'<=word[i-1]<='힣' else -1
            onsets=('',)+ON[on] if on==5 and previous>=0 and previous%588//28==18 and previous%28==8 else ON[on]
            parts=[]
            for index,consonant in enumerate(onsets):
                cost=min(index,1);vowel=VO[v];preferred=False
                if on in (9,10,12,13,14) and v in (2,6,12,17):
                    parts.append((('ш' if on in (9,10) else 'ж' if on==12 else 'ч')+{2:'а',6:'о',12:'о',17:'у'}[v]+FI[tail],cost));preferred=True
                if v==18 and tail==8 and next_on==5:
                    parts.append((consonant+'л',cost));preferred=True
                if v==18 and tail==0 and consonant and ((next_on is not None and any(consonant+n in CLUSTERS for n in ON[next_on])) or (i+1==len(word) and consonant in 'птдкгфвсзбрл')):
                    parts.append((consonant,cost));preferred=True
                parts.append((consonant+vowel+FI[tail],cost+(2 if preferred else 0)))
        expanded=[(prefix+part,cost+extra) for prefix,cost in paths for part,extra in parts]
        paths=[];seen=set()
        for value,cost in sorted(expanded,key=lambda x:x[1]):
            if value not in seen:paths.append((value,cost));seen.add(value)
            if len(paths)==12:break
    values=[value for value,_ in paths]
    if word in KO_WORDS:values=[KO_WORDS[word]]+[v for v in values if v!=KO_WORDS[word]]
    return values[:12]

def _tokens(text,source):
    # Preserve punctuation around multiword quotations too. A standalone
    # trailing apostrophe (zhizn') remains a literal soft sign.
    quoted={}
    if source=='en':
        def protect(match):
            left,right=match.span()
            quoted[left]=quoted[right-1]=match.group()[0]
            return match.group()
        re.sub(r'''(?<!\w)(["'])(?:[^\n]*?)\1(?!\w)''',protect,text)
    tokens=re.findall(r"[가-힣]+|[A-Za-zÀ-ž\u0361'\"]+|[^가-힣A-Za-zÀ-ž\u0361'\"]+",text)
    if quoted:
        # Split only at paired marks, without adding hidden sentinel characters.
        chunks=[];last=0
        for pos in sorted(quoted):
            chunks.extend(re.findall(r"[가-힣]+|[A-Za-zÀ-ž\u0361'\"]+|[^가-힣A-Za-zÀ-ž\u0361'\"]+",text[last:pos]))
            chunks.append(text[pos]);last=pos+1
        chunks.extend(re.findall(r"[가-힣]+|[A-Za-zÀ-ž\u0361'\"]+|[^가-힣A-Za-zÀ-ž\u0361'\"]+",text[last:]))
        tokens=chunks
    return tokens

def first_spelling(text):
    """Convert a text field without multiplying candidate paths across words."""
    # Keep original whitespace and symbols, including paired quotation marks.
    text=text.replace('ʹ',"'").replace('ʺ','"').replace('ʼ',"'").replace('’',"'")
    parts=[]
    for word in _tokens(text,'en'):
        if not re.search(r'[A-Za-zÀ-ž]',word):
            parts.append(word)
            continue
        for offset in range(0,len(word),256):
            parts.append(english(normalized(word[offset:offset+256]))[0])
    return ''.join(parts)

def candidates(text,source='ko'):
    text=normalized(text)
    if source not in ('ko','en'):raise ValueError('Unsupported Russian input source')
    paths=['']
    for token in _tokens(text,source):
        forms=korean(token) if source=='ko' and any('가'<=c<='힣' for c in token) else english(token) if source=='en' and re.search(r'[A-Za-zÀ-ž]',token) else [token]
        paths=list(dict.fromkeys(prefix+form for form in forms for prefix in paths))[:12]
    return paths if text.strip() else []
