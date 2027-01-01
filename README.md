# toodle.page

| 주소 | 내용 | 파일 |
|---|---|---|
| `toodle.page/` | 메인 페이지 | `home/` |
| `toodle.page/karl/` | Karl 소개 | `home/karl/` |
| `toodle.page/games/` | 게임 목록과 게임 | `home/games/` (목록 카드는 `content/games.json`) |
| `toodle.page/history-blog/` | 걷고 보다 — 국가유산 답사기와 전시 관람기 | `site/`, `content/` |

방문 통계는 지금 모으지 않습니다. 쿠키 없는 집계를 `home/analytics.js` 에 붙일 예정이라, 게임을 추가할 때는 그 게임의 `<head>` 에
`<script src="/analytics.js" data-game="게임 이름" data-start="#시작버튼" defer></script>` 를 넣습니다.

`main` 에 올리면 GitHub Actions 가 둘을 함께 지어 공개합니다.

- `npm run dev` — 블로그 미리보기 (http://localhost:4321/history-blog/)
- `npm run studio` — 글쓰기 편집기 (이 컴퓨터에서만 열림)
- `admin/` — 같은 편집기의 온라인판 (`writer.toodle.page`, 나만 로그인). 설정은 [admin/README.md](admin/README.md)
- `admin/manage/` — 사이트 관리 화면: 글 목록, 게임 카드 (아직 배포 전)
- `npm run build` — 전체 빌드와 검사
