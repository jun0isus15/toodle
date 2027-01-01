-- 아직 공개하지 않은 글. 공개하면 GitHub 로 옮겨지고 여기서는 지워진다.
CREATE TABLE IF NOT EXISTS drafts (
  slug TEXT PRIMARY KEY,
  frontmatter TEXT NOT NULL,
  body TEXT NOT NULL,
  rev TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- 내린 글. 되살리면 초안으로 돌아간다.
CREATE TABLE IF NOT EXISTS trash (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL,
  frontmatter TEXT NOT NULL,
  body TEXT NOT NULL,
  deleted_at TEXT NOT NULL
);

-- 올렸지만 아직 공개하지 않은 사진 (base64). blob_sha 는 공개 직전에만 채운다.
CREATE TABLE IF NOT EXISTS photos (
  path TEXT PRIMARY KEY,
  slug TEXT NOT NULL,
  type TEXT NOT NULL,
  data TEXT NOT NULL,
  blob_sha TEXT
);
CREATE INDEX IF NOT EXISTS photos_slug ON photos (slug);
