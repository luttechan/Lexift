#define wWinMain originalLexiftEntry
#include "ime_candidate_host.cpp"
#undef wWinMain
int WINAPI wWinMain(HINSTANCE,HINSTANCE,PWSTR,int) {
 CoInitializeEx(nullptr,COINIT_APARTMENTTHREADED);
 wchar_t title[256]={};GetWindowTextW(GetForegroundWindow(),title,256);
 if(!wcsstr(title,L"Lexift Firefox 122 Fixture")){puts("{\"owned_fixture_focused\":false}");return 2;}
 IUIAutomation* automation=nullptr;CoCreateInstance(CLSID_CUIAutomation,nullptr,CLSCTX_INPROC_SERVER,IID_PPV_ARGS(&automation));
 IAccessible* focus=focusedMsaa(GetForegroundWindow());
 if(focus) {
 VARIANT role,state;VariantInit(&role);VariantInit(&state);focus->get_accRole(ia2Self(),&role);focus->get_accState(ia2Self(),&state);
 KsAccessibleText* text=nullptr;KsEditableText* editable=nullptr;KsAccessible2* ia2=nullptr;
 HRESULT th=ia2Query(focus,ksTextIID,(void**)&text),eh=ia2Query(focus,ksEditableIID,(void**)&editable),ah=ia2Query(focus,ksAccessible2IID,(void**)&ia2);
 LONG chars=-1,caret=-1,sel=-1,flags=-1;
 if(text){text->get_nCharacters(&chars);text->get_caretOffset(&caret);text->get_nSelections(&sel);text->Release();}
 if(ia2){ia2->get_states(&flags);ia2->Release();}if(editable)editable->Release();
 printf("{\"role\":%ld,\"state\":%ld,\"text_hr\":%ld,\"edit_hr\":%ld,\"ia2_hr\":%ld,\"flags\":%ld,\"chars\":%ld,\"caret\":%ld,\"selections\":%ld}\n",role.lVal,state.lVal,th,eh,ah,flags,chars,caret,sel);
 VariantClear(&role);VariantClear(&state);focus->Release();
 } else puts("{\"msaa_focus\":false}");
 inlineObserveEmpty=true;
 InlineSnapshot snapshot;bool valid=inlineSnapshot(automation,snapshot);
 printf("{\"valid\":%s,\"backend\":\"%s\",\"reason\":%d,\"blocked\":%s,\"source\":%s}\n",valid?"true":"false",snapshot.backend,snapshot.reason,snapshot.blocked?"true":"false",json(snapshot.token).c_str());
 clearIa2FocusCache();if(automation)automation->Release();return valid?0:1;
}
