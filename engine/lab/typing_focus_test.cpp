// Exercise production focus and anchor policy without touching the desktop.
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
static HWND WINAPI fakeForeground(){return reinterpret_cast<HWND>(10);}
static HWND WINAPI fakeAncestor(HWND window,UINT){return window;}
#define GetForegroundWindow fakeForeground
#define GetAncestor fakeAncestor
#define wWinMain originalLexiftEntry
#include "ime_candidate_host.cpp"
#undef wWinMain
#undef GetForegroundWindow
#undef GetAncestor
int WINAPI wWinMain(HINSTANCE,HINSTANCE,PWSTR,int) {
 HWND foreground=fakeForeground();if(!foreground){puts("{\"skipped\":\"No foreground desktop\"}");return 2;}
 lastFocusEventWindow=nullptr;typingState.store((uint64_t(10)<<32)|5);
 inlineChanged(nullptr,EVENT_OBJECT_FOCUS,foreground,OBJID_CLIENT,1,0,0);
 bool first=typingBoundary()==10;
 inlineChanged(nullptr,EVENT_OBJECT_FOCUS,foreground,OBJID_CLIENT,1,0,0);
 bool duplicate=typingBoundary()==10;
 inlineChanged(nullptr,EVENT_OBJECT_FOCUS,reinterpret_cast<HWND>(1),OBJID_CLIENT,2,0,0);
 bool background=typingBoundary()==10;
 inlineChanged(nullptr,EVENT_OBJECT_FOCUS,foreground,OBJID_CLIENT,2,0,0);
 bool changed=typingBoundary()==10;
 printf("{\"first_focus\":%s,\"duplicate_ignored\":%s,\"background_ignored\":%s,\"focus_keeps_keys_identity_checked_by_snapshot\":%s}\n",first?"true":"false",duplicate?"true":"false",background?"true":"false",changed?"true":"false");
 InlineSnapshot base,next;base.target=next.target=foreground;base.native=next.native=true;
 base.edit.control=next.edit.control=reinterpret_cast<HWND>(20);
 base.edit.fullText=L"이전";base.edit.end=2;base.edit.start=0;
 next.edit.fullText=L"이전와";next.edit.end=3;next.edit.start=0;
 bool sameField=sameTypingAnchor(nullptr,base,next);
 next.edit.control=reinterpret_cast<HWND>(21);
 bool newFieldRejected=!sameTypingAnchor(nullptr,base,next);
 resetTyping();bool physicalBoundary=typingBoundary()==11;
 HWND search=reinterpret_cast<HWND>(30),unrelated=reinterpret_cast<HWND>(40);
 bool searchFocus=inlineFocusBelongs(search,foreground,search);
 bool backgroundRejected=!inlineFocusBelongs(unrelated,foreground,search);
 bool missingFocusRejected=!inlineFocusBelongs(search,foreground,nullptr);
 printf("anchor_valid=%d new_field_rejected=%d physical_boundary=%d\n",sameField,newFieldRejected,physicalBoundary);
 printf("search_focus=%d background_rejected=%d missing_focus_rejected=%d\n",searchFocus,backgroundRejected,missingFocusRejected);
 return first&&duplicate&&background&&changed&&sameField&&newFieldRejected&&physicalBoundary&&searchFocus&&backgroundRejected&&missingFocusRejected?0:1;
}
