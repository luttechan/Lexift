// Test the production focus callback without opening or activating any window.
#define wWinMain originalLexiftEntry
#include "ime_candidate_host.cpp"
#undef wWinMain
int WINAPI wWinMain(HINSTANCE,HINSTANCE,PWSTR,int) {
 HWND foreground=GetForegroundWindow();if(!foreground){puts("{\"skipped\":\"No foreground desktop\"}");return 2;}
 lastFocusEventWindow=nullptr;typingState.store((uint64_t(10)<<32)|5);
 inlineChanged(nullptr,EVENT_OBJECT_FOCUS,foreground,OBJID_CLIENT,1,0,0);
 bool first=typingBoundary()==11;
 inlineChanged(nullptr,EVENT_OBJECT_FOCUS,foreground,OBJID_CLIENT,1,0,0);
 bool duplicate=typingBoundary()==11;
 inlineChanged(nullptr,EVENT_OBJECT_FOCUS,reinterpret_cast<HWND>(1),OBJID_CLIENT,2,0,0);
 bool background=typingBoundary()==11;
 inlineChanged(nullptr,EVENT_OBJECT_FOCUS,foreground,OBJID_CLIENT,2,0,0);
 bool changed=typingBoundary()==12;
 printf("{\"first_focus\":%s,\"duplicate_ignored\":%s,\"background_ignored\":%s,\"new_field_resets\":%s}\n",first?"true":"false",duplicate?"true":"false",background?"true":"false",changed?"true":"false");
 return first&&duplicate&&background&&changed?0:1;
}
