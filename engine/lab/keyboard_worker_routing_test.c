// Test the shipped C worker parser and event routing without installing hooks.
#define WIN32_LEAN_AND_MEAN
#include <winsock2.h>
#include <windows.h>
#include <assert.h>
#include <stdio.h>
#include <string.h>
#define LEXIFT_KEYBOARD_TEST
#define KS_COMMAND (WM_APP+0x51)
static DWORD configured[5],registered_key,registered_mod;
static BOOL ks_start(int kind,DWORD receiver,DWORD trigger){configured[0]=trigger;return TRUE;}
static BOOL ks_stop(int kind){return TRUE;}
static void ks_set_secondary(DWORD key){configured[1]=key;}
static void ks_set_tertiary(DWORD key){configured[2]=key;}
static void ks_set_quaternary(DWORD key){configured[3]=key;}
static void ks_set_fifth(DWORD key){configured[4]=key;}
static void ks_set_cycle_key(DWORD key){}
static void ks_set_tones(BOOL enabled){}
static void ks_set_ime_guard_key(DWORD key){}
static void ks_set_nav_target(HWND target){}
static void ks_set_active(int mode){}
static BOOL WINAPI fakeRegister(HWND window,int id,UINT mod,UINT key){registered_key=key;registered_mod=mod;return TRUE;}
static BOOL WINAPI fakeUnregister(HWND window,int id){return TRUE;}
#define RegisterHotKey fakeRegister
#define UnregisterHotKey fakeUnregister
#define wWinMain originalEntry
#include "../module/keyboard_worker.c"
#undef wWinMain
int main(void) {
 const char *keys="QJCTR";
 const char *codes[]={"hotkey","ime","chinese","traditional","russian"};
 for(unsigned mask=1;mask<32;mask++) {
  char json[400];snprintf(json,sizeof json,"{\"selector\":%s,\"ime\":%s,\"chinese\":%s,\"traditional\":%s,\"russian\":%s}",mask&1?"true":"false",mask&2?"true":"false",mask&4?"true":"false",mask&8?"true":"false",mask&16?"true":"false");
  assert(configure(json)==0);unsigned slot=0;
  for(unsigned feature=0;feature<5;feature++)if(mask&(1<<feature)) {
   assert(configured[slot]==(DWORD)keys[feature]);
   assert(!strcmp(caps_command_event(slot==4?9:slot),codes[feature]));slot++;
  }
 }
 assert(configure("{\"russian\":true,\"russian_mode\":\"ctrl_alt\",\"russian_key\":\"F8\"}")==0);
 assert(registered_key==VK_F8 && registered_mod==(MOD_CONTROL|MOD_ALT|MOD_NOREPEAT));
 assert(configure("{\"ime\":true,\"russian\":true,\"russian_key\":\"J\"}")==ERROR_HOTKEY_ALREADY_REGISTERED);
 assert(configure("{\"russian\":true,\"russian_key\":\"1\",\"tones\":true}")==ERROR_HOTKEY_ALREADY_REGISTERED);
 assert(caps_command_event(4)==NULL && caps_command_event(8)==NULL && caps_command_event(10)==NULL);
 puts("PASS native worker: 31 feature subsets, Caps R command 9, alternate binding, duplicate and tone rejection");
 return 0;
}
