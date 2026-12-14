# 던전월드 영웅 개편판 웹 가이드

공개용 룰북 Markdown을 읽는 가이드, 브라우저에 저장되는 캐릭터 시트, Supabase 파티 룸으로 구성됩니다. 웹 규칙은 `rules/`에서 편집합니다.

## 로컬에서 열기

Node.js 22 이상에서 다음 명령을 실행합니다. 별도의 패키지 설치는 필요하지 않습니다.

```powershell
npm.cmd run dev
```

터미널에 표시되는 주소에서 룰 가이드와 캐릭터 시트를 사용할 수 있습니다. 캐릭터 편집 후 **시트 저장**을 누르면 같은 브라우저에서 다시 열 수 있습니다. 마우스나 키보드로 성장 액션을 선택하면 레벨 조건과 선행 액션이 적용됩니다. 프로필 이미지는 브라우저에서 작게 변환해 시트와 함께 저장합니다.

## Supabase 연결

1. Supabase 프로젝트를 만들고 Authentication 설정에서 **Anonymous Sign-Ins**를 켭니다. Data API에서 `public` 스키마를 사용합니다.
2. SQL Editor에서 `supabase/migrations/202612140001_party.sql`을 실행합니다. 파일은 빈 Supabase 프로젝트 기준의 최초 마이그레이션입니다.
3. 프로젝트 URL과 `sb_publishable_`로 시작하는 **Publishable key**를 준비합니다. 이 값은 브라우저에 전달됩니다. 서버 전용 키는 사용할 수 없습니다.
4. 로컬에서 실제 룸을 확인할 때는 같은 PowerShell에서 공개 설정 값을 지정한 뒤 다시 빌드합니다.

```powershell
$env:SUPABASE_URL = 'https://실제-프로젝트-주소.supabase.co'
$env:SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_실제키'
npm.cmd run dev
```

룸은 영문 대문자 4자리로 참가하며 생성 후 24시간 동안 열립니다. 룸을 만든 참가자는 GM으로 시작합니다. 현재 GM이 권한을 다른 참가자에게 넘기면 새 GM이 시나리오와 GM 전용 액션 기록에 접근할 수 있습니다. 플레이어 전용 메모는 플레이어들이 함께 편집합니다. 시나리오, 플레이어 전용 메모, GM 전용 액션은 데이터베이스에서 접근 역할을 확인합니다. 캐릭터 시트는 저장만 하면 브라우저에 남고, 룸에서 **공유 적용**을 눌렀을 때 파티원에게 공개됩니다.

채팅에서는 `/roll 2d6`, `/roll 2d6+2`, `/action 근접전`을 사용할 수 있습니다. 제안을 클릭하거나 Tab으로 채운 후 Enter로 보냅니다. 일반 액션에 하나의 능력치가 명시되어 있으면 공유한 캐릭터의 수정치로 기본 판정을 굴립니다. 상황에 따라 능력치나 주사위가 달라지는 경우에는 `/roll`로 필요한 판정을 입력합니다. GM 전용 액션은 `/action GM: 다가오는 위험 예고`처럼 표시되며 GM 채팅 기록에만 남습니다.

## GitHub Pages 배포

1. 이 프로젝트의 소스와 공개용 `rules/` 폴더를 GitHub 저장소에 올립니다. `dist`는 빌드 시 생성됩니다.
2. 저장소의 **Settings → Pages → Build and deployment → Source**를 **GitHub Actions**로 설정합니다.
3. **Settings → Secrets and variables → Actions → Variables**에 `SUPABASE_URL`과 `SUPABASE_PUBLISHABLE_KEY`를 등록합니다. 두 값이 비어 있으면 룰 가이드와 캐릭터 시트만 활성화됩니다.
4. 기본 브랜치에 푸시하거나 **Actions → GitHub Pages → Run workflow**를 실행합니다. 배포된 주소는 워크플로의 배포 결과에서 확인할 수 있습니다.

룰 가이드에 배포되는 자료는 `rules/`에서 생성한 `rules.json`입니다. 캠페인 시나리오는 룸의 GM 전용 공간에 입력하세요. 로컬 원본 폴더와 룰북 PDF는 Git 추적에서 제외합니다.

## 확인 명령

```powershell
npm.cmd test
npm.cmd run build
```
