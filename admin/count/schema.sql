-- 방문 집계. 합친 숫자만 있고 방문자 한 명 한 명의 기록은 없다.
CREATE TABLE IF NOT EXISTS hits (
  day TEXT NOT NULL,      -- 한국 날짜
  hour INTEGER NOT NULL,  -- 한국 시각 0~23
  event TEXT NOT NULL,    -- visit · open · start · done · s30 · s60 · s180 · s600
  path TEXT NOT NULL,     -- 글이나 게임의 주소. visit 은 빈칸
  country TEXT NOT NULL,
  source TEXT NOT NULL,   -- 들어온 곳. visit 에만 있다
  device TEXT NOT NULL,
  n INTEGER NOT NULL,
  PRIMARY KEY (day, hour, event, path, country, source, device)
) WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS pages (path TEXT PRIMARY KEY, title TEXT NOT NULL) WITHOUT ROWID;
