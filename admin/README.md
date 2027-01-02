# 🔐 admin/ — 온라인 admin (나만 들어감)

`writer.toodle.page` 에서 로그인해 **history 블로그(걷고 보다)** 글을 쓰고 고칩니다.
게임 카드와 방문 통계는 `admin.toodle.page` 에서 다룹니다. 편집기 화면은 로컬 편집기(`studio/`)와 같은 것을 씁니다.

| | 어디에 저장되나 | 누가 보나 |
|---|---|---|
| 초고 · 휴지통 · 공개 전 사진 | Cloudflare D1 | 나만 |
| 공개 글 | GitHub `main` 커밋 → 자동 배포 | 모두 |

## 문은 두 겹

1. **Cloudflare Access** 가 로그인을 시키고, 허용한 이메일이 아니면 돌려보냅니다.
2. **admin 서버**(`worker/auth.mjs`)가 서명·대상·이메일을 다시 확인합니다.
   설정이 하나라도 비어 있으면 아무에게도 열리지 않습니다.

## 이 컴퓨터에서 해 보기

```bash
cd admin
npm install
npm test         # 차단·저장·사진 시험
npm run local    # http://127.0.0.1:4330 — 가짜 GitHub 라서 진짜 글은 바뀌지 않음
```

## 관리 화면 (`manage/`, `admin.toodle.page`)

글 목록을 보고 내리거나, 게임 카드(`content/games.json`)를 고치고, 픽셀드로우 그림(`content/pixel-arts/`)을 올리고, 방문 통계를 봅니다.
편집기와 **같은 서버**입니다. `worker/index.mjs` 가 주소를 보고 화면을 고르며, 로그인 잠금과 비밀 값도 함께 씁니다.
그래서 `npm run deploy` 한 번에 편집기와 관리 화면이 같이 올라갑니다.
관리 화면의 `편집`·`새 글 쓰기`는 `admin.toodle.page/edit` 에서 같은 편집기를 엽니다.
`npm run local:manage` → http://127.0.0.1:4331 (가짜 GitHub, 지어낸 통계)

## 방문 집계 (`count/`)

공개 사이트가 부르는 작은 서버입니다. 합친 숫자만 `toodle-stats` D1 에 쌓고, 관리 화면의 통계가 그것을 읽습니다.
고친 뒤에는 `npm run deploy:count` 로 올립니다. 처음 만들 때는 이렇게 했습니다.

1. `npx wrangler d1 create toodle-stats` → `database_id` 를 `count/wrangler.jsonc` 와 `wrangler.jsonc` 에 넣기
2. `npx wrangler d1 execute toodle-stats --remote --config count/wrangler.jsonc --file count/schema.sql`
3. `npm run deploy:count`

## 처음 한 번 설정하기

`admin/` 안에서, 순서대로 합니다. 3번까지 마쳐도 비밀 값이 없어서 문은 잠겨 있습니다.

1. Cloudflare 로그인: `npx wrangler login`
2. 저장소 만들기: `npx wrangler d1 create toodle-admin` → 나온 `database_id` 를 `wrangler.jsonc` 에 넣고
   `npx wrangler d1 execute toodle-admin --remote --file schema.sql`
3. 올리기: `npm run deploy`
4. 로그인 켜기: Cloudflare → Workers & Pages → `toodle-admin` → **Security** → Enable access
   → **All traffic** → 정책은 **Cloudflare account** (Email domain 은 도메인 전체를 여니 쓰지 않습니다)
5. GitHub 토큰 만들기: GitHub → Settings → Developer settings → Fine-grained tokens
   → Repository access 는 **toodle 하나만**, Permissions 는 **Contents: Read and write** 하나만
6. 비밀 값 넣기 (명령을 실행하면 값을 물어봅니다. 저장소나 채팅에는 적지 않습니다)
   - `npx wrangler secret put TEAM_DOMAIN` — `https://<팀 이름>.cloudflareaccess.com`
   - `npx wrangler secret put POLICY_AUD` — Zero Trust → Access controls → Applications → 이 앱 → AUD 태그
   - `npx wrangler secret put ALLOWED_EMAIL` — 들어올 수 있는 이메일 하나. Cloudflare 계정의 이메일
   - `npx wrangler secret put GITHUB_TOKEN` — 5번의 토큰

토큰에는 만료일이 있습니다. 저장할 때 "토큰이 만료됐거나" 라고 나오면 5번과 6번의 `GITHUB_TOKEN` 만 다시 하면 됩니다.
