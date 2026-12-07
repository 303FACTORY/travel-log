# Travel Log


지도로 남기는 여행 일지.
손그림 지도 위에 여행 동선과 사진을 남기는 서비스예요. **홈페이지**(누구나 보기)와 **관리자 페이지**(나만 편집)로 나뉘어 있어요.

| 주소 | 하는 일 |
|---|---|
| `/` | 공개한 여행 목록 |
| `/trip?t=<주소>` | 여행 하나의 지도, 여정 재생, 장소별 사진·영상 |
| `/admin/` | 내 여행 목록, 새 여행 만들기, 공개/비공개 |
| `/admin/trip?id=<id>` | 지도에서 동선 편집, 촬영 계획 체크리스트 (자동 저장) |

## 구조

- `public/` 화면 (HTML, CSS, JS). `assets/tripmap.js`가 지도 그리기를 맡고 홈과 관리자가 같이 써요.
- `public/assets/basemaps/` 손그림 지도. 지금은 마쓰야마 하나예요.
- `functions/` 서버 API (Cloudflare Pages Functions)
  - `/api/trips`, `/api/trips/:slug` 공개 읽기 (촬영 계획은 빠짐)
  - `/api/admin/*` 관리자 전용. Cloudflare Access 로그인을 검증해요
  - `/media/*` R2에 올린 사진·영상 (공개한 여행 것만)
- `schema.sql` DB 구조: 사용자 → 여행 → 날짜 → 장소 → 촬영 계획·사진

## 내 컴퓨터에서 실행

```bash
npm install
cp .dev.vars.example .dev.vars
npm run db:local
npm run dev
```

http://localhost:8788/admin/ 에서 "마쓰야마 샘플로 시작하기"를 누르면 샘플 동선이 들어가요. localhost에서는 로그인 없이 관리자로 들어가요.

## 인터넷에 올리기 (Cloudflare)

1. `npx wrangler login`
2. DB 만들기: `npx wrangler d1 create travel-log` → 나온 `database_id`를 `wrangler.toml`에 넣기
3. 표 만들기: `npm run db:remote`
4. 사진 저장소 만들기: `npx wrangler r2 bucket create travel-log-media`
5. 올리기: `npm run deploy` (처음이면 프로젝트 이름을 물어봐요. `travel-log`)
6. 관리자 잠그기 (Cloudflare 대시보드 → Zero Trust → Access → Applications → Add → Self-hosted)
   - 도메인: `travel-log.pages.dev`, 경로 `admin` 과 `api/admin` 두 개
   - 정책: Allow, Emails = 내 이메일
   - 만든 앱의 **Application Audience (AUD) Tag**를 복사
7. Pages 프로젝트 → Settings → Variables에 넣고 다시 `npm run deploy`
   - `ACCESS_TEAM_DOMAIN` = `<팀이름>.cloudflareaccess.com`
   - `ACCESS_AUD` = 6번에서 복사한 값
   - `ADMIN_EMAILS` = 내 이메일 (쉼표로 여러 명)

이 값이 없으면 운영 주소에서는 관리자 API가 전부 막혀요.

## 다음 단계

- 관리자에서 사진 올리기 → GPS로 핀 자동 생성 (R2 저장, `media` 표)
- 여행마다 지도 그림 올리고 기준점 2개로 좌표 맞추기 (플랫폼용)
