# Lexift 1.5.0

**와타시 → 私　니하오 → 你好　privet → привет**

한글로 일본어, 중국어, 러시아어를 입력하고 Windows 입력기를 단축키로 전환합니다.

[Windows x64 다운로드](https://github.com/luttechan/Lexift/releases/download/v1.5.0/Lexift-1.5.0-Setup-x64.exe) / [공식 사이트](https://lutein-studio.org/lexift/) / [사용 설명서](https://lutein-studio.org/lexift/guide/)

| 단축키 | 기능 |
| --- | --- |
| Caps + Q | 입력기 전환 |
| Caps + J | 일본어 |
| Caps + C | 중국어 간체 |
| Caps + T | 번체 → 주음부호 → 끄기 |
| Caps + R | 한글 → 로마자 → 끄기 (러시아어 입력) |
| Caps + 1~4 / 0 | 병음 성조 지정 / 해제 |

방향키로 후보를 고른 뒤 **Space**나 **Enter**를 누르세요. 후보 번호로도 확정할 수 있습니다.

## 1.5.0

- 문자 도구에서 한영 자판 복원, 가나, 병음 등 17가지 변환을 지원합니다.
- 사용자 사전을 검색하고 CSV나 JSON 파일로 옮길 수 있습니다.
- 후보창과 알림 위치, 단축키, 테마를 설정할 수 있습니다.

**프로그램 정보 → 업데이트 확인**에서 설치하세요. 확인에 실패하면 위 설치 파일을 직접 실행하세요. 초기화 설치를 선택하면 설정과 사용자 사전이 삭제됩니다.

Windows 10/11 x64와 WebView2 Runtime이 필요합니다. 일본어 한자 후보는 Microsoft 일본어 IME를 사용합니다.

## 빌드

Node.js 22.12 이상, pnpm, Rust MSVC, Visual Studio C++ 빌드 도구, Python 3.12, PyInstaller, Zig 0.14.1이 필요합니다. `engine/module/requirements.txt`의 의존성을 설치한 뒤 실행합니다.

```powershell
pnpm install --frozen-lockfile
.\build.ps1 -RebuildEngine -Installer
```

[MIT](LICENSE) / Translation (JP) & QA — 루노
