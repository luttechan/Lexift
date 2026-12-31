"""One syllable at a time for hotkeys, full lines for the offline text tools."""
import functools
import json
from pathlib import Path
import re
import unicodedata as ud

TONES = {'a':'āáǎà','e':'ēéěè','i':'īíǐì','o':'ōóǒò','u':'ūúǔù','ü':'ǖǘǚǜ'}
MARKS = '\u0304\u0301\u030c\u0300'
WORD = r'[A-Za-z\u00c0-\u024f\u1e00-\u1eff\u0300-\u036f:]+'

def plain(text):
    return ud.normalize('NFC',''.join(c for c in ud.normalize('NFD',text) if c not in MARKS))

def umlaut(text):
    return ud.normalize('NFC',text).replace('u:','ü').replace('U:','Ü').replace('v','ü').replace('V','Ü')

@functools.lru_cache(maxsize=1)
def syllables():
    """Use the same spellings as the local Mandarin dictionary."""
    import sqlite3
    root=Path(__file__).resolve().parent/'chinese_data'
    try:
        db=sqlite3.connect((root/'pinyin_simp.dict.sqlite3').as_uri()+'?mode=ro&immutable=1',uri=True)
        try:
            raw=json.loads(db.execute("SELECT value FROM metadata WHERE key='syllables'").fetchone()[0])
        finally:
            db.close()
    except (sqlite3.Error, ValueError, TypeError, OSError):
        try:
            with (root/'pinyin_simp.dict.yaml').open(encoding='utf-8') as stream:
                raw={s for line in stream if line.count('\t')>=2 for s in line.split('\t')[1].split()}
        except OSError:
            raw=()
    result={umlaut(s) for s in raw}
    result.update(('m','n','ng','hm','hng','ê','nü','lü','nüe','lüe','nue','lue','er','yo'))
    return frozenset(result)

def split_syllables(word):
    """Fewest legal syllables. Prefer longer initial segments on a tie."""
    if len(word)>512:
        return []
    text=plain(word).lower()
    if len(text)!=len(word):
        return []
    valid=syllables()
    best=[None]*(len(text)+1)
    best[-1]=()
    for i in range(len(text)-1,-1,-1):
        for j in range(min(len(text),i+7),i,-1):
            if best[j] is None:
                continue
            token=text[i:j]
            if token not in valid and not (token.endswith('r') and token[:-1] in valid):
                continue
            if best[i] is None or 1+len(best[j])<len(best[i]):
                best[i]=(word[i:j],*best[j])
    return best[0] or ()

def marked(syllable,tone):
    word=plain(syllable)
    if not tone:
        return word
    low=word.lower()
    if low in ('m','n','ng','hm','hng','ê'):
        at=int(low.startswith('h'))
        return ud.normalize('NFC',word[:at+1]+MARKS[tone-1]+word[at+1:])
    if 'a' in low: at=low.index('a')
    elif 'e' in low: at=low.index('e')
    elif 'ou' in low: at=low.index('ou')
    else:
        at=max((i for i,c in enumerate(low) if c in TONES),default=-1)
    if at<0:
        return syllable
    vowel=TONES[low[at]][tone-1]
    return word[:at]+(vowel.upper() if word[at].isupper() else vowel)+word[at+1:]

def apply_tone(text,tone):
    if type(tone) is not int or tone not in range(5):
        raise ValueError('Tone must be 0 through 4')
    match=re.search(WORD+r'\Z',text)
    if not match:
        return text
    original=umlaut(match.group())
    # Syllabic nasals can take a combining mark without a precomposed glyph.
    if plain(original).lower() in ('m','n','ng','hm','hng','ê'):
        return text[:match.start()]+marked(original,tone)
    parts=split_syllables(original)
    if not parts:
        return text
    return text[:match.start()]+''.join(parts[:-1])+marked(parts[-1],tone)

def tone_number(text):
    return next((MARKS.index(c)+1 for c in ud.normalize('NFD',text) if c in MARKS),0)

def convert_line(text,mode):
    """Preserve non-pinyin runs, punctuation, spacing and case."""
    def convert(match):
        original=match.group()
        raw=umlaut(match[1])
        number=match[2]
        base=plain(raw).lower()
        parts=[raw] if base in syllables() else split_syllables(raw)
        if not parts:
            return original
        if mode=='tones':
            return ''.join(parts[:-1])+marked(parts[-1],int(number)%5) if number else original
        if mode=='numbers':
            if number: return original
            return ''.join(plain(s)+(str(tone_number(s)) if tone_number(s) else '') for s in parts)
        if mode=='plain':
            return plain(raw)
        if mode=='bopomofo':
            from chinese_variants import zhuyin_syllable
            result=[]
            for i,part in enumerate(parts):
                n=int(number) if number and i==len(parts)-1 else tone_number(part)
                try:
                    syllable=zhuyin_syllable(plain(part).lower())
                except ValueError:
                    return original
                if n==5 or (number=='0' and i==len(parts)-1): syllable='˙'+syllable
                elif n in (2,3,4): syllable+='ˊˇˋ'[n-2]
                result.append(syllable)
            return ' '.join(result)
        raise ValueError('Unknown pinyin tool')
    return re.sub('('+WORD+')([0-5]?)',convert,text)
