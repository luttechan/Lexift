Var LexiftClearData

LangString LexiftResetPrompt 1033 "Delete existing Lexift settings, shortcuts, dictionary and cache before first launch?$\r$\n$\r$\nYes: clean install. No: keep your data and update."
LangString LexiftResetPrompt 1042 "기존 Lexift 설정, 단축키, 사용자 사전, 캐시를 삭제할까요?$\r$\n$\r$\n예: 초기화 설치. 아니요: 데이터를 유지하고 업데이트."
LangString LexiftResetError 1033 "Lexift was installed, but its data could not be cleared. Close Lexift and run setup again."
LangString LexiftResetError 1042 "Lexift를 설치했으나 기존 데이터를 지우지 못했습니다. Lexift를 종료하고 설치기를 다시 실행하세요."
LangString LexiftWaitError 1033 "Lexift did not exit. Close Lexift and run setup again."
LangString LexiftWaitError 1042 "Lexift가 종료되지 않았습니다. Lexift를 닫고 설치기를 다시 실행하세요."

Function LexiftWaitForExit
  ClearErrors
  ${GetOptions} $CMDLINE "/LEXIFTPID=" $0
  ${IfThen} ${Errors} ${|} Return ${|}
  ${IfThen} $0 <= 0 ${|} Return ${|}
  System::Call 'kernel32::OpenProcess(i 0x00100000, i 0, i r0) p.r1'
  ${IfThen} $1 P= 0 ${|} Return ${|}
  System::Call 'kernel32::WaitForSingleObject(p r1, i 15000) i.r0'
  System::Call 'kernel32::CloseHandle(p r1)'
  ${If} $0 != 0
    SetErrorLevel 1
    Abort "$(LexiftWaitError)"
  ${EndIf}
FunctionEnd

!macro NSIS_HOOK_PREINSTALL
  Call LexiftWaitForExit
  StrCpy $LexiftClearData 0
  ${IfNot} ${Silent}
  ${AndIf} $PassiveMode != 1
  ${AndIf} $UpdateMode != 1
    EnumRegKey $0 HKCU "Software\LuteTools\Lexift" 0
    ${If} $0 != ""
    ${OrIf} ${FileExists} "$INSTDIR\${MAINBINARYNAME}.exe"
    ${OrIf} ${FileExists} "$LOCALAPPDATA\${BUNDLEID}\*"
    ${OrIf} ${FileExists} "$LOCALAPPDATA\Lexift\lexift.log"
      MessageBox MB_ICONQUESTION|MB_YESNOCANCEL|MB_DEFBUTTON2 "$(LexiftResetPrompt)" IDYES lexift_reset_selected IDNO lexift_keep_data
      SetErrorLevel 1
      Abort
      lexift_reset_selected:
        StrCpy $LexiftClearData 1
      lexift_keep_data:
    ${EndIf}
  ${EndIf}
!macroend

!macro NSIS_HOOK_POSTINSTALL
  ${If} $LexiftClearData = 1
    ClearErrors
    ExecWait '"$INSTDIR\${MAINBINARYNAME}.exe" --installer-reset-data' $0
    ${If} ${Errors}
    ${OrIf} $0 != 0
      SetErrorLevel 1
      Abort "$(LexiftResetError)"
    ${EndIf}
  ${EndIf}
!macroend
