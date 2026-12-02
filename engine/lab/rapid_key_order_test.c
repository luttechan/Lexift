// Run production hook logic with a fake input queue. Never installs a hook.
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <assert.h>
#include <stdio.h>
static MSG queue[128];static int queued,at,used;static DWORD output[128];static BOOL failPost;
static BOOL WINAPI fakePost(DWORD,UINT,WPARAM,LPARAM);
static UINT WINAPI fakeSend(UINT,LPINPUT,int);
static LRESULT WINAPI fakeNext(HHOOK,int,WPARAM,LPARAM);
#define PostThreadMessageW fakePost
#define SendInput fakeSend
#define CallNextHookEx fakeNext
#include "../module/native_hooks.c"
#undef PostThreadMessageW
#undef SendInput
#undef CallNextHookEx
static BOOL WINAPI fakePost(DWORD thread,UINT message,WPARAM key,LPARAM flags) {
 if(failPost)return FALSE;
 queue[queued++]=(MSG){.message=message,.wParam=key,.lParam=flags};return TRUE;
}
static UINT WINAPI fakeSend(UINT count,LPINPUT events,int size) {
 for(UINT i=0;i<count;i++)if(events[i].ki.wVk!=VK_CAPITAL)output[used++]=events[i].ki.wVk|((events[i].ki.dwFlags&KEYEVENTF_KEYUP)?0x10000:0);
 return count;
}
static LRESULT WINAPI fakeNext(HHOOK h,int code,WPARAM message,LPARAM data) {
 KBDLLHOOKSTRUCT *key=(KBDLLHOOKSTRUCT*)data;
 if(key->vkCode!=VK_CAPITAL)output[used++]=key->vkCode|((message==WM_KEYUP)?0x10000:0);
 return 0;
}
static void key(DWORD vk,BOOL down,DWORD tick) {
 KBDLLHOOKSTRUCT event={0};event.vkCode=vk;event.time=tick;
 caps_proc(HC_ACTION,down?WM_KEYDOWN:WM_KEYUP,(LPARAM)&event);
}
static void configure(void) {
 ZeroMemory(&hooks[0],sizeof(Hook));hooks[0].caps.trigger='Q';hooks[0].secondary='A';hooks[0].ime_guard_key='A';queued=at=used=0;failPost=FALSE;
}
int main(void) {
 configure();key(VK_CAPITAL,TRUE,100);key('A',TRUE,110);key('A',FALSE,111);
 key('B',TRUE,112);key('B',FALSE,113);key('C',TRUE,114);key('C',FALSE,115);key(VK_CAPITAL,FALSE,116);
 while(at<queued)deliver_replay(&hooks[0],&queue[at++]);
 DWORD expected[]={'A','A'|0x10000,'B','B'|0x10000,'C','C'|0x10000};
 assert(used==6);for(int i=0;i<6;i++)assert(output[i]==expected[i]);assert(hooks[0].replay_pending==0);
 configure();failPost=TRUE;key(VK_CAPITAL,TRUE,100);key('A',TRUE,110);assert(used==1&&output[0]=='A');
 configure();hooks[0].fifth='R';
 key(VK_CAPITAL,TRUE,100);key('R',TRUE,150);key('R',TRUE,160);
 key('R',FALSE,170);key(VK_CAPITAL,FALSE,180);
 assert(queued==1&&queue[0].message==KS_COMMAND&&queue[0].wParam==9);
 assert(used==0&&hooks[0].fifth_suppressed==0);
 // R without physically held Caps stays ordinary typing.
 configure();hooks[0].fifth='R';key(VK_CAPITAL,TRUE,100);key(VK_CAPITAL,FALSE,110);
 key('R',TRUE,150);assert(used==1&&output[0]=='R');
 puts("PASS rapid Caps rollover keeps A/B/C down-up order; failed queue preserves original letter");return 0;
}
