// IAccessible2 fallback for Gecko and other MSAA/IA2 text providers.
// ABI: LinuxA11y/IAccessible2 api/Accessible{Text,EditableText}.idl.
#pragma once
#include <servprov.h>
struct KsTextSegment {BSTR text;LONG start,end;};
struct KsAccessibleText : IUnknown {
    virtual HRESULT STDMETHODCALLTYPE addSelection(LONG,LONG)=0;
    virtual HRESULT STDMETHODCALLTYPE get_attributes(LONG,LONG*,LONG*,BSTR*)=0;
    virtual HRESULT STDMETHODCALLTYPE get_caretOffset(LONG*)=0;
    virtual HRESULT STDMETHODCALLTYPE get_characterExtents(LONG,int,LONG*,LONG*,LONG*,LONG*)=0;
    virtual HRESULT STDMETHODCALLTYPE get_nSelections(LONG*)=0;
    virtual HRESULT STDMETHODCALLTYPE get_offsetAtPoint(LONG,LONG,int,LONG*)=0;
    virtual HRESULT STDMETHODCALLTYPE get_selection(LONG,LONG*,LONG*)=0;
    virtual HRESULT STDMETHODCALLTYPE get_text(LONG,LONG,BSTR*)=0;
    virtual HRESULT STDMETHODCALLTYPE get_textBeforeOffset(LONG,int,LONG*,LONG*,BSTR*)=0;
    virtual HRESULT STDMETHODCALLTYPE get_textAfterOffset(LONG,int,LONG*,LONG*,BSTR*)=0;
    virtual HRESULT STDMETHODCALLTYPE get_textAtOffset(LONG,int,LONG*,LONG*,BSTR*)=0;
    virtual HRESULT STDMETHODCALLTYPE removeSelection(LONG)=0;
    virtual HRESULT STDMETHODCALLTYPE setCaretOffset(LONG)=0;
    virtual HRESULT STDMETHODCALLTYPE setSelection(LONG,LONG,LONG)=0;
    virtual HRESULT STDMETHODCALLTYPE get_nCharacters(LONG*)=0;
    virtual HRESULT STDMETHODCALLTYPE scrollSubstringTo(LONG,LONG,int)=0;
    virtual HRESULT STDMETHODCALLTYPE scrollSubstringToPoint(LONG,LONG,int,LONG,LONG)=0;
    virtual HRESULT STDMETHODCALLTYPE get_newText(KsTextSegment*)=0;
    virtual HRESULT STDMETHODCALLTYPE get_oldText(KsTextSegment*)=0;
};
struct KsEditableText : IUnknown {
    virtual HRESULT STDMETHODCALLTYPE copyText(LONG,LONG)=0;
    virtual HRESULT STDMETHODCALLTYPE deleteText(LONG,LONG)=0;
    virtual HRESULT STDMETHODCALLTYPE insertText(LONG,BSTR*)=0;
    virtual HRESULT STDMETHODCALLTYPE cutText(LONG,LONG)=0;
    virtual HRESULT STDMETHODCALLTYPE pasteText(LONG)=0;
    virtual HRESULT STDMETHODCALLTYPE replaceText(LONG,LONG,BSTR*)=0;
    virtual HRESULT STDMETHODCALLTYPE setAttributes(LONG,LONG,BSTR*)=0;
};
// Prefix through windowHandle; method order follows the Linux Foundation IDL.
struct KsAccessible2 : IAccessible {
    virtual HRESULT STDMETHODCALLTYPE get_nRelations(LONG*)=0;
    virtual HRESULT STDMETHODCALLTYPE get_relation(LONG,IUnknown**)=0;
    virtual HRESULT STDMETHODCALLTYPE get_relations(LONG,IUnknown**,LONG*)=0;
    virtual HRESULT STDMETHODCALLTYPE role(LONG*)=0;
    virtual HRESULT STDMETHODCALLTYPE scrollTo(int)=0;
    virtual HRESULT STDMETHODCALLTYPE scrollToPoint(int,LONG,LONG)=0;
    virtual HRESULT STDMETHODCALLTYPE get_groupPosition(LONG*,LONG*,LONG*)=0;
    virtual HRESULT STDMETHODCALLTYPE get_states(LONG*)=0;
    virtual HRESULT STDMETHODCALLTYPE get_extendedRole(BSTR*)=0;
    virtual HRESULT STDMETHODCALLTYPE get_localizedExtendedRole(BSTR*)=0;
    virtual HRESULT STDMETHODCALLTYPE get_nExtendedStates(LONG*)=0;
    virtual HRESULT STDMETHODCALLTYPE get_extendedStates(LONG,BSTR**,LONG*)=0;
    virtual HRESULT STDMETHODCALLTYPE get_localizedExtendedStates(LONG,BSTR**,LONG*)=0;
    virtual HRESULT STDMETHODCALLTYPE get_uniqueID(LONG*)=0;
    virtual HRESULT STDMETHODCALLTYPE get_windowHandle(HWND*)=0;
};
static const IID ksAccessible2IID={0xe89f726e,0xc4f4,0x4c19,{0xbb,0x19,0xb6,0x47,0xd7,0xfa,0x84,0x78}};
static const IID ksTextIID={0x24fd2ffb,0x3aad,0x4a08,{0x83,0x35,0xa3,0xad,0x89,0xc0,0xfb,0x4b}};
static const IID ksEditableIID={0xa59aa09a,0x7011,0x4b65,{0x93,0x9d,0x32,0xb1,0xfb,0x55,0x47,0xe3}};
static HRESULT ia2Query(IUnknown* object,REFIID iid,void** result) {
    *result=nullptr;
    HRESULT hr=object->QueryInterface(iid,result);
    if(SUCCEEDED(hr) && *result)return hr;
    IServiceProvider* services=nullptr;
    if(SUCCEEDED(object->QueryInterface(IID_IServiceProvider,(void**)&services)) && services) {
        hr=services->QueryService(IID_IAccessible,iid,result);services->Release();
    }
    return hr;
}
struct Ia2Snapshot {
    IAccessible* accessible=nullptr;
    KsAccessibleText* text=nullptr;
    KsEditableText* editable=nullptr;
    IUnknown* identity=nullptr;
    LONG uniqueID=0;
    HWND providerWindow=nullptr;
    bool stableIdentity=false,stale=false;
    LONG start=0,end=0,length=0;
    std::wstring token,before,after;
    RECT caret={};
    bool blocked=false,positioned=false,selected=false;
    ~Ia2Snapshot() {
        if(accessible)accessible->Release();if(text)text->Release();
        if(editable)editable->Release();if(identity)identity->Release();
    }
};
static VARIANT ia2Self() {VARIANT v;VariantInit(&v);v.vt=VT_I4;v.lVal=CHILDID_SELF;return v;}
static IAccessible* ia2FocusedCache=nullptr;
static HWND ia2CacheTarget=nullptr,ia2CacheFocus=nullptr;
static bool ia2FocusDirty=false;
static void clearIa2FocusCache() {
    if(ia2FocusedCache)ia2FocusedCache->Release();
    ia2FocusedCache=nullptr;ia2CacheTarget=ia2CacheFocus=nullptr;ia2FocusDirty=false;
}
static IAccessible* focusedMsaa(HWND target) {
    if(ia2FocusDirty)clearIa2FocusCache();
    GUITHREADINFO focus={sizeof focus};
    HWND window=target;
    if(GetGUIThreadInfo(0,&focus) && focus.hwndFocus && GetAncestor(focus.hwndFocus,GA_ROOT)==target)window=focus.hwndFocus;
    if(ia2FocusedCache && ia2CacheTarget==target && ia2CacheFocus==window) {
        VARIANT state;VariantInit(&state);
        bool focused=SUCCEEDED(ia2FocusedCache->get_accState(ia2Self(),&state)) &&
            state.vt==VT_I4 && (state.lVal&STATE_SYSTEM_FOCUSED);
        VariantClear(&state);
        if(focused){ia2FocusedCache->AddRef();return ia2FocusedCache;}
    }
    clearIa2FocusCache();
    IAccessible* object=nullptr;
    if(FAILED(AccessibleObjectFromWindow(window,OBJID_CLIENT,IID_IAccessible,(void**)&object)) || !object)return nullptr;
    for(int depth=0;depth<32;depth++) {
        VARIANT child;VariantInit(&child);HRESULT hr=object->get_accFocus(&child);
        IAccessible* next=nullptr;
        if(SUCCEEDED(hr) && child.vt==VT_DISPATCH && child.pdispVal)
            child.pdispVal->QueryInterface(IID_IAccessible,(void**)&next);
        else if(SUCCEEDED(hr) && child.vt==VT_I4 && child.lVal>0) {
            IDispatch* dispatch=nullptr;
            if(SUCCEEDED(object->get_accChild(child,&dispatch)) && dispatch) {
                dispatch->QueryInterface(IID_IAccessible,(void**)&next);dispatch->Release();
            }
        }
        VariantClear(&child);
        if(!next)break;
        IUnknown *a=nullptr,*b=nullptr;
        object->QueryInterface(IID_IUnknown,(void**)&a);next->QueryInterface(IID_IUnknown,(void**)&b);
        bool same=a==b;if(a)a->Release();if(b)b->Release();
        if(same){next->Release();break;}
        object->Release();object=next;
    }
    if(object){ia2FocusedCache=object;object->AddRef();ia2CacheTarget=target;ia2CacheFocus=window;}
    return object;
}
static bool ia2Substring(KsAccessibleText* text,LONG start,LONG end,std::wstring& value) {
    if(start==end && start>=0){value.clear();return true;}
    BSTR content=nullptr;HRESULT hr=text->get_text(start,end,&content);
    if(FAILED(hr)){if(content)SysFreeString(content);return false;}
    value=content?std::wstring(content,SysStringLen(content)):L"";
    SysFreeString(content);return value.size()==(size_t)(end-start);
}
// Gecko may report no caret (-1/S_FALSE) for an empty focused search box.
// An empty baseline is safe only while the field is still confirmed empty.
static bool ia2Caret(KsAccessibleText* text,LONG length,LONG& caret) {
    HRESULT hr=text->get_caretOffset(&caret);
    if(FAILED(hr))return false;
    if(caret==-1 && length==0 && inlineObserveEmpty) {
        LONG confirmed=-1;
        if(FAILED(text->get_nCharacters(&confirmed)) || confirmed!=0)return false;
        caret=0;
    }
    return caret>=0 && caret<=length;
}
static bool readIa2Object(IAccessible* object,Ia2Snapshot& result) {
    auto self=ia2Self();VARIANT state,role;VariantInit(&state);VariantInit(&role);
    HRESULT stateHR=object->get_accState(self,&state),roleHR=object->get_accRole(self,&role);
    bool valid=SUCCEEDED(stateHR) && state.vt==VT_I4 && (state.lVal&STATE_SYSTEM_FOCUSED);
    result.blocked=valid && (state.lVal&(STATE_SYSTEM_PROTECTED|STATE_SYSTEM_READONLY|STATE_SYSTEM_UNAVAILABLE));
    bool textRole=SUCCEEDED(roleHR) && role.vt==VT_I4 &&
        (role.lVal==ROLE_SYSTEM_TEXT || role.lVal==ROLE_SYSTEM_DOCUMENT);
    VariantClear(&state);VariantClear(&role);
    if(!valid || result.blocked)return false;
    KsAccessible2* core=nullptr;
    if(SUCCEEDED(ia2Query(object,ksAccessible2IID,(void**)&core)) && core) {
        LONG flags=0;HRESULT hr=core->get_states(&flags);
        if(hr==S_OK && (flags&(0x4|0x4000))) {result.stale=true;core->Release();return false;}
        result.stableIdentity=core->get_uniqueID(&result.uniqueID)==S_OK &&
            core->get_windowHandle(&result.providerWindow)==S_OK && result.providerWindow;
        core->Release();
        if(hr==S_OK)textRole=(flags&0x8)!=0; // IA2_STATE_EDITABLE, including contenteditable.
    }
    if(!textRole)return false;
    if(FAILED(ia2Query(object,ksTextIID,(void**)&result.text)) || !result.text)return false;
    ia2Query(object,ksEditableIID,(void**)&result.editable);
    // A document without an editing interface is a reading/caret-browsing view.
    if(!result.editable)return false;
    object->AddRef();result.accessible=object;
    object->QueryInterface(IID_IUnknown,(void**)&result.identity);
    LONG count=0,caret=-1,length=0,selectionStart=-1,selectionEnd=-1;
    if(FAILED(result.text->get_nSelections(&count)) || count<0 || count>1)return false;
    if(count==1) {
        if(FAILED(result.text->get_selection(0,&selectionStart,&selectionEnd)) ||
           (selectionStart!=selectionEnd && !inlineObserveEmpty))return false;
    }
    if(FAILED(result.text->get_nCharacters(&length)) || length<0 ||
       !ia2Caret(result.text,length,caret) || (!caret && !inlineObserveEmpty))return false;
    const LONG observedCaret=caret;
    LONG right=caret;
    if(selectionStart!=selectionEnd) {
        if(selectionStart<0 || selectionStart>selectionEnd || selectionEnd>length)return false;
        result.selected=true;caret=selectionStart;right=selectionEnd;
    }
    result.end=caret;result.length=length-(right-caret);
    LONG begin=std::max<LONG>(0,caret-256);
    if(!ia2Substring(result.text,begin,caret,result.before) ||
       !ia2Substring(result.text,right,std::min<LONG>(length,right+256),result.after))return false;
    size_t at=result.before.size();
    if(inlineCommitSpace && at && result.before[at-1]==L' ')--at;
    while(at && nativeHangul(result.before[at-1]))at--;
    result.token=result.before.substr(at);result.start=caret-(LONG)result.token.size();
    if((result.token.empty() && !inlineObserveEmpty) || result.token.size()>200+(inlineCommitSpace?1:0))return false;
    LONG x=0,y=0,width=0,height=0;
    if(SUCCEEDED(result.text->get_characterExtents(caret,0,&x,&y,&width,&height)) && height>0) {
        result.caret={x,y,x,y+height};result.positioned=true;
    } else if(caret>0 && SUCCEEDED(result.text->get_characterExtents(caret-1,0,&x,&y,&width,&height)) && height>0) {
        result.caret={x+width,y,x+width,y+height};result.positioned=true;
    }
    if(!result.positioned && SUCCEEDED(object->accLocation(&x,&y,&width,&height,self)) && width>0 && height>0) {
        result.caret={x,y,x,y+height};result.positioned=true;
    }
    LONG after=-1;
    if(!result.positioned || !ia2Caret(result.text,length,after) || after!=observedCaret)return false;
    if(result.selected) {
        LONG start=-1,end=-1;
        return SUCCEEDED(result.text->get_selection(0,&start,&end)) && start==selectionStart && end==selectionEnd;
    }
    return true;
}
static bool sameIa2Identity(const Ia2Snapshot& a,const Ia2Snapshot& b) {
    if(a.stableIdentity && b.stableIdentity)
        return a.providerWindow==b.providerWindow && a.uniqueID==b.uniqueID;
    return a.identity && a.identity==b.identity;
}
static std::wstring ia2IdentityKey(const Ia2Snapshot& snapshot) {
    return snapshot.stableIdentity?L"u:"+std::to_wstring((ULONG_PTR)snapshot.providerWindow)+L":"+std::to_wstring(snapshot.uniqueID):
        L"p:"+std::to_wstring((ULONG_PTR)snapshot.identity);
}
static bool sameIa2(const Ia2Snapshot& a,const Ia2Snapshot& b) {
    return sameIa2Identity(a,b) && a.start==b.start && a.end==b.end &&
        a.length==b.length && a.token==b.token && a.before==b.before && a.after==b.after;
}
static bool sameIa2AfterCommitSpace(const Ia2Snapshot& a,const Ia2Snapshot& b) {
    auto before=a.before+L" ";if(before.size()>256)before.erase(0,before.size()-256);
    return sameIa2Identity(a,b) && a.start==b.start && b.end==a.end+1 && b.length==a.length+1 &&
        b.token==a.token+L" " && b.before==before && a.after==b.after;
}
static bool restrictIa2(Ia2Snapshot& snapshot,const std::wstring& prefix) {
    if(snapshot.selected)return false;
    if(prefix.empty())return true;
    if(snapshot.token.size()<=prefix.size() || snapshot.token.compare(0,prefix.size(),prefix)!=0)return false;
    snapshot.start+=(LONG)prefix.size();
    snapshot.token.erase(0,prefix.size());
    return true;
}
static bool prepareIa2Replacement(IAccessible* focused,const Ia2Snapshot& snapshot,const std::wstring& prefix=L"") {
    // replaceText takes explicit offsets; selecting first is unnecessary.
    // Gecko can acknowledge a selection before its accessibility cache updates.
    // Reading that cache immediately incorrectly aborts an otherwise valid edit.
    Ia2Snapshot fresh;
    return focused && readIa2Object(focused,fresh) && restrictIa2(fresh,prefix) && sameIa2(snapshot,fresh);
}
static bool replaceIa2(const Ia2Snapshot& snapshot,const std::wstring& replacement,ULONGLONG deadline=0) {
    if(deadline && GetTickCount64()>=deadline)return false;
    BSTR text=SysAllocStringLen(replacement.data(),(UINT)replacement.size());
    if(!text)return false;
    HRESULT hr=snapshot.editable->replaceText(snapshot.start,snapshot.end,&text);
    SysFreeString(text);if(FAILED(hr))return false;
    // IA2 can acknowledge queued edits before text/caret caches are updated.
    // Confirm the actual bounded context, and never submit replacement twice.
    LONG caret=snapshot.start+(LONG)replacement.size();
    LONG length=snapshot.length-(snapshot.end-snapshot.start)+(LONG)replacement.size();
    auto prefix=snapshot.before.substr(0,snapshot.before.size()-snapshot.token.size());
    auto expected=prefix+replacement+snapshot.after;
    LONG begin=snapshot.start-(LONG)prefix.size();bool caretRequested=false;
    if(!deadline)deadline=GetTickCount64()+180;
    HWND foreground=GetForegroundWindow();
    do {
        if(GetForegroundWindow()!=foreground)return false;
        VARIANT state;VariantInit(&state);
        bool focused=SUCCEEDED(snapshot.accessible->get_accState(ia2Self(),&state)) && state.vt==VT_I4 &&
            (state.lVal&STATE_SYSTEM_FOCUSED) && !(state.lVal&(STATE_SYSTEM_PROTECTED|STATE_SYSTEM_READONLY|STATE_SYSTEM_UNAVAILABLE));
        VariantClear(&state);if(!focused)return false;
        LONG count=-1,position=-1;std::wstring actual;
        if(SUCCEEDED(snapshot.text->get_nCharacters(&count)) && count==length &&
           ia2Substring(snapshot.text,begin,begin+(LONG)expected.size(),actual) && actual==expected) {
            if(!caretRequested) {
                if(FAILED(snapshot.text->setCaretOffset(caret)))return false;
                caretRequested=true;
            }
            if(snapshot.text->get_caretOffset(&position)==S_OK && position==caret)return true;
        }
        if(GetTickCount64()>=deadline)break;
        Sleep(5);
    } while(true);
    return false;
}
