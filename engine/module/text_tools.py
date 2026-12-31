"""Explicit text transformations. No keyboard hooks, files, clipboard or input history."""
import functools
import re
import unicodedata as ud

LEADS='ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ'
VOWELS='ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ'
TAILS=' ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ'
KEYS=dict(zip('rRseEfaqQtTdwWczxvgkoiOjpuPhybnml',LEADS+'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅛㅜㅠㅡㅣ'))
JOIN=dict(zip(('ㅗㅏ','ㅗㅐ','ㅗㅣ','ㅜㅓ','ㅜㅔ','ㅜㅣ','ㅡㅣ',
               'ㄱㅅ','ㄴㅈ','ㄴㅎ','ㄹㄱ','ㄹㅁ','ㄹㅂ','ㄹㅅ','ㄹㅌ','ㄹㅍ','ㄹㅎ','ㅂㅅ'),
              'ㅘㅙㅚㅝㅞㅟㅢㄳㄵㄶㄺㄻㄼㄽㄾㄿㅀㅄ'))
INVERSE={c:k for k,c in KEYS.items()}
INVERSE.update({c:INVERSE[a]+INVERSE[b] for (a,b),c in JOIN.items()})

def to_keys(text):
    out=[]
    for c in ud.normalize('NFC',text):
        if '가'<=c<='힣':
            n=ord(c)-0xac00
            out.extend([INVERSE[LEADS[n//588]], INVERSE[VOWELS[n%588//28]], INVERSE.get(TAILS[n%28],'')])
        else:
            out.append(INVERSE.get(c,c))
    return ''.join(out)

def from_keys(text):
    def run(match):
        chars=[KEYS.get(c,KEYS[c.lower()]) for c in match.group()]+[' ']*5
        output=[];i=0
        while i<len(chars)-5:
            first=chars[i];i+=1
            if first not in LEADS or chars[i] not in VOWELS:
                pair=JOIN.get(first+chars[i])
                if pair and (first in VOWELS or chars[i+1] not in VOWELS):
                    first=pair;i+=1
                output.append(first);continue
            vowel=chars[i];i+=1
            if vowel+chars[i] in JOIN:
                vowel=JOIN[vowel+chars[i]];i+=1
            tail=' '
            if chars[i] in TAILS[1:] and chars[i+1] not in VOWELS:
                tail=chars[i];i+=1
                if tail+chars[i] in JOIN and chars[i+1] not in VOWELS:
                    tail=JOIN[tail+chars[i]];i+=1
            output.append(chr(0xac00+(LEADS.index(first)*21+VOWELS.index(vowel))*28+TAILS.index(tail)))
        return ''.join(output)
    return re.sub('[A-Za-z]+',run,text)

def wide_kana(text):
    return re.sub('[\uff61-\uff9f]+',lambda m:ud.normalize('NFKC',m[0]),text)

def kana(text,script):
    text=wide_kana(ud.normalize('NFC',text))
    if script=='hira':
        return ''.join(chr(ord(c)-96) if 'ァ'<=c<='ヶ' or c in 'ヽヾ' else c for c in text)
    return ''.join(chr(ord(c)+96) if 'ぁ'<=c<='ゖ' or c in 'ゝゞ' else c for c in text)

def narrow_kana(text):
    reverse={ud.normalize('NFKC',chr(code)):chr(code) for code in range(0xff61,0xffa0)}
    def narrow(c):
        parts=ud.normalize('NFD',c)
        if all(x in reverse for x in parts):return ''.join(reverse[x] for x in parts)
        return c
    return ''.join(narrow(c) for c in text)

KANA_ROMAN={}
for row,letters in [
    ('あいうえお','a i u e o'),('かきくけこ','ka ki ku ke ko'),('さしすせそ','sa shi su se so'),
    ('たちつてと','ta chi tsu te to'),('なにぬねの','na ni nu ne no'),('はひふへほ','ha hi fu he ho'),
    ('まみむめも','ma mi mu me mo'),('やゆよ','ya yu yo'),('らりるれろ','ra ri ru re ro'),
    ('わゐゑをん','wa i e o n'),('がぎぐげご','ga gi gu ge go'),('ざじずぜぞ','za ji zu ze zo'),
    ('だぢづでど','da ji zu de do'),('ばびぶべぼ','ba bi bu be bo'),('ぱぴぷぺぽ','pa pi pu pe po'),
    ('ぁぃぅぇぉゃゅょゎゔ','a i u e o ya yu yo wa vu')]:
    KANA_ROMAN.update(zip(row,letters.split()))
for first in 'きぎしじちぢにひびぴみり':
    stem=KANA_ROMAN[first][:-1]
    for small,end in zip('ゃゅょ','auo'):
        KANA_ROMAN[first+small]=stem+('' if stem in ('sh','ch','j') else 'y')+end
KANA_ROMAN.update({'ふぁ':'fa','ふぃ':'fi','ふぇ':'fe','ふぉ':'fo','しぇ':'she','じぇ':'je','ちぇ':'che',
                   'てぃ':'ti','でぃ':'di','とぅ':'tu','どぅ':'du','うぃ':'wi','うぇ':'we','うぉ':'wo',
                   'ゔぁ':'va','ゔぃ':'vi','ゔぇ':'ve','ゔぉ':'vo','つぁ':'tsa','つぇ':'tse','つぉ':'tso'})

def roman_kana(text):
    source=kana(text,'hira')
    parts=[];i=0
    while i<len(source):
        char=source[i];i+=1
        if i<len(source) and char+source[i] in KANA_ROMAN:
            char+=source[i];i+=1
        out=KANA_ROMAN.get(char,char)
        if char=='っ' and i<len(source):
            following=KANA_ROMAN.get(source[i],'')
            if following.startswith('ch'):out='t'
            elif following and following[0] not in 'aeioun':out=following[0]
        if char=='ん' and i<len(source) and source[i] in 'あいうえおやゆよ':out="n'"
        if char=='ー' and parts and parts[-1][-1] in 'aeiou':out=parts[-1][-1]
        parts.append(out)
    return ''.join(parts)

RU_ROMAN=dict(zip('абвгдеёжзийклмнопрстуфхцчшщъыьэюя',
                  'a b v g d e yo zh z i y k l m n o p r s t u f kh ts ch sh shch " y \' e yu ya'.split()))

def roman_ru(text):
    def spell(match):
        word=match.group()
        parts=[RU_ROMAN[c.lower()] for c in word]
        if word.isupper() and len(word)>1:return ''.join(parts).upper()
        return ''.join(x.capitalize() if c.isupper() else x for c,x in zip(word,parts))
    return re.sub('[а-яА-ЯёЁ]+',spell,text)

@functools.lru_cache(maxsize=2)
def _converter(key):
    from opencc import OpenCC
    return OpenCC(key)

def transform(tool,text):
    if not isinstance(text,str) or len(text)>4096 or '\0' in text:
        raise ValueError('입력 내용을 확인하세요.')
    if tool in ('hira','kata'):return kana(text,tool)
    if tool=='romaji':return roman_kana(text)
    if tool=='narrowKana':return narrow_kana(text)
    if tool=='wideKana':return wide_kana(text)
    if tool=='wideAscii':return ''.join(chr(ord(c)+0xfee0) if '!'<=c<='~' else '　' if c==' ' else c for c in text)
    if tool=='narrowAscii':return ''.join(chr(ord(c)-0xfee0) if '！'<=c<='～' else ' ' if c=='　' else c for c in text)
    if tool=='keys':return to_keys(text)
    if tool=='hangul':return from_keys(text)
    if tool in ('s2tw','t2s'):return _converter(tool).convert(text)
    if tool in ('tones','numbers','plain','bopomofo'):
        from pinyin_tones import convert_line
        return convert_line(text,tool)
    if tool=='romanRu':return roman_ru(text)
    if tool=='cyrillic':
        from russian_reading import first_spelling
        return first_spelling(text)
    raise ValueError('지원하지 않는 요청입니다.')
