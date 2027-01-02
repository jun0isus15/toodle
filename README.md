# toodle.page

| 주소 | 내용 | 파일 |
|---|---|---|
| `toodle.page/` | 메인 페이지 | `home/` |
| `toodle.page/karl/` | Karl 소개 | `home/karl/` |
| `toodle.page/games/` | 게임 목록과 게임 | `home/games/` (목록 카드는 `content/games.json`) |
| `toodle.page/history-blog/` | 걷고 보다 — 국가유산 답사기와 전시 관람기 | `site/`, `content/` |
| `toodle.page/en/`, `/ja/`, `/de/` | 메인, 게임, Karl 의 영어·일본어·독일어판 | 빌드할 때 한국어 페이지와 `content/translations.json` 으로 만듦 |

한국어 문장을 고치면 `content/translations.json` 의 같은 문장도 고칩니다. 번역이 없는 문장은 한국어로 나오고 빌드 기록에 표시됩니다.
게임 안의 글자는 `content/game-translations/게임주소.json` 에 있습니다. 이 파일이 있는 게임만 언어별 판이 만들어지고, 게임 HTML 에는 `<!-- 언어 고르기 -->` 자리가 있어야 합니다.
어떤 언어를 보여 줄지는 `home/lang.js` 가 정합니다.

픽셀드로우에 모두에게 보일 그림은 `admin.toodle.page` 의 게임 화면에서만 올립니다. `content/pixel-arts/` 에 그림마다 파일 하나로 쌓이고,
빌드할 때 `games/pixeldraw/arts.json` 으로 모입니다.

방문 횟수는 쿠키 없이 `home/analytics.js` 가 세고 `admin/count/` 가 모읍니다. 게임을 추가할 때는 그 게임의 `<head>` 에
`<script src="/analytics.js" data-game="게임 이름" data-start="#시작버튼" defer></script>` 를 넣습니다.

`main` 에 올리면 GitHub Actions 가 둘을 함께 지어 공개합니다.

- `npm run dev` — 블로그 미리보기 (http://localhost:4321/history-blog/)
- `npm run studio` — 글쓰기 편집기 (이 컴퓨터에서만 열림)
- `admin/` — 같은 편집기의 온라인판 (`writer.toodle.page`, 나만 로그인). 설정은 [admin/README.md](admin/README.md)
- `admin/manage/` — 사이트 관리 화면: 글 목록, 게임 카드, 방문 통계 (`admin.toodle.page`)
- `admin/count/` — 방문 집계 서버 `count.toodle.page`
- `npm run build` — 전체 빌드와 검사
