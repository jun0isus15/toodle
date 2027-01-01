# toodle.page

| 주소 | 내용 | 파일 |
|---|---|---|
| `toodle.page/` | 메인 페이지 | `home/` |
| `toodle.page/karl/` | Karl 소개 | `home/karl/` |
| `toodle.page/games/` | 게임 목록과 게임 | `home/games/` |
| `toodle.page/history-blog/` | 걷고 보다 — 국가유산 답사기와 전시 관람기 | `site/`, `content/` |

`main` 에 올리면 GitHub Actions 가 둘을 함께 지어 공개합니다.

- `npm run dev` — 블로그 미리보기 (http://localhost:4321/history-blog/)
- `npm run studio` — 글쓰기 편집기 (이 컴퓨터에서만 열림)
- `admin/` — 같은 편집기의 온라인판 (`admin.toodle.page`, 나만 로그인). 설정은 [admin/README.md](admin/README.md)
- `npm run build` — 전체 빌드와 검사
