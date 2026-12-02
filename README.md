# Lexift 1.4

**Shift the Way You Learn.**

Windows 입력기를 단축키로 전환하고, 발음으로 일본어·중국어·러시아어를 입력합니다.

[Windows 설치기](https://github.com/luttechan/Lexift/releases/latest) / [공식 사이트](https://luttechan.github.io/lexift/) / [사용 설명서](https://luttechan.github.io/lexift/guide/1.4.0/ko.html)

| 기능 | 기본 단축키 |
| --- | --- |
| 입력 언어 전환 | Caps + Q |
| 일본어 | Caps + J |
| 중국어 간체 | Caps + C |
| 번체 / 주음부호 | Caps + T |
| 러시아어 한글 / 로마자 | Caps + R |

러시아어 로마자에 복수 표기 후보를 추가했습니다. `vse`를 입력하면 `все`, `всё`가 나옵니다. 1.4에서는 로고와 설정 화면을 정리하고 긴 입력, 후보창과 알림창 표시, 시작 상태 오류를 수정했습니다.

## 빌드

Node.js 22.12 이상, pnpm, Rust MSVC, Visual Studio C++ 빌드 도구, Python 3.12, PyInstaller, Zig 0.14.1이 필요합니다. `engine/module/requirements.txt`의 의존성을 설치한 뒤 실행합니다.

```powershell
pnpm install --frozen-lockfile
.\build.ps1 -RebuildEngine -Installer
```

일반 실행에는 Windows 10/11 x64와 WebView2 Runtime이 필요합니다.

MIT. Translation (JP) & QA: 루노.
