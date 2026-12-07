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

- `public/` 화면 (HTML, CSS, JS). Cloudflare가 정적 파일로 바로 내보내요. `assets/tripmap.js`가 지도 그리기를 맡고 홈과 관리자가 같이 써요.
- `public/assets/basemaps/` 손그림 지도. 지금은 마쓰야마 하나예요.
- `src/index.js` 서버 (Cloudflare Workers). `/api/*`와 `/media/*`만 처리해요.
  - `/api/trips`, `/api/trips/:slug` 공개 읽기 (촬영 계획은 빠짐)
  - `/api/admin/*` 관리자 전용. Cloudflare Access 로그인을 검증해요
  - `/media/*` R2에 올린 사진·영상 (공개한 여행 것만)
- `src/lib/` DB 읽기·쓰기, 로그인 확인
- `schema.sql` DB 구조: 사용자 → 여행 → 날짜 → 장소 → 촬영 계획·사진

## 내 컴퓨터에서 실행

```bash
npm install
cp .dev.vars.example .dev.vars
npm run db:local
npm run dev
```

http://localhost:8788/admin/ 에서 "마쓰야마 샘플로 시작하기"를 누르면 샘플 동선이 들어가요. localhost에서는 로그인 없이 관리자로 들어가요.

## 배포

GitHub `main`에 올리면 Cloudflare Workers Builds가 `npx wrangler deploy`로 자동 배포해요.
DB(`travel-log`)와 사진 저장소(`travel-log-media`)는 Osh@303factory.com 계정에 만들어져 있어요. DB 구조를 바꿀 때는 `npm run db:remote`.

### 관리자 잠그기 (한 번만)

1. Cloudflare 대시보드 → Workers & Pages → travel-log → Settings → Domains & Routes에서 workers.dev 주소의 **Cloudflare Access**를 켜기 (또는 Zero Trust → Access → Applications에서 Self-hosted 앱으로 `/admin`, `/api/admin` 경로 추가)
2. 정책: Allow, Emails = 내 이메일
3. 앱의 **Application Audience (AUD) Tag**를 복사
4. travel-log → Settings → Variables and Secrets에 추가
   - `ACCESS_TEAM_DOMAIN` = `<팀이름>.cloudflareaccess.com`
   - `ACCESS_AUD` = 3번 값
   - `ADMIN_EMAILS` = 내 이메일 (쉼표로 여러 명)

이 값이 없으면 운영 주소에서는 관리자 API가 전부 막혀요.

## 다음 단계

- 관리자에서 사진 올리기 → GPS로 핀 자동 생성 (R2 저장, `media` 표)
- 여행마다 지도 그림 올리고 기준점 2개로 좌표 맞추기 (플랫폼용)
