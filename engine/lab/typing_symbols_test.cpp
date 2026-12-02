#include "native_edit_adapter.h"
#include <cassert>
#include <cstdio>
int main(){
 inlineRoman=true;inlineProtectTyping=true;
 for(auto c:std::wstring(L"zhizn’ʹʺʼＺＨＩＺＮ＇＂"))assert(nativeHangul(c));
 assert(!nativeHangul(L'私')&&!nativeHangul(L'한'));
 inlineProtectTyping=false;
 for(auto c:std::wstring(L"’ʹʺʼＺＨＩＺＮ＇＂"))assert(!nativeHangul(c));
 puts("PASS Russian normalized spellings remain in the input token; legacy tone parsing stays separate");
}
