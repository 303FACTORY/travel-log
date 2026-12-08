-- 여행 기록 서비스 DB 구조 (Cloudflare D1)
-- 사용자 → 여행 → 날짜 → 장소 → (촬영 계획, 사진·영상)
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS trips (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  subtitle TEXT NOT NULL DEFAULT '',
  map_key TEXT NOT NULL DEFAULT 'matsuyama',
  published INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS trips_user ON trips(user_id);

CREATE TABLE IF NOT EXISTS days (
  id TEXT PRIMARY KEY,
  trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  idx INTEGER NOT NULL,
  date TEXT NOT NULL DEFAULT '',
  color TEXT NOT NULL DEFAULT '#ef6c00'
);
CREATE INDEX IF NOT EXISTS days_trip ON days(trip_id, idx);

CREATE TABLE IF NOT EXISTS stops (
  id TEXT PRIMARY KEY,
  trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  day_id TEXT NOT NULL REFERENCES days(id) ON DELETE CASCADE,
  idx INTEGER NOT NULL,
  time TEXT NOT NULL DEFAULT '',
  name TEXT NOT NULL,
  name_local TEXT NOT NULL DEFAULT '',
  lat REAL NOT NULL,
  lng REAL NOT NULL,
  label_side TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS stops_day ON stops(day_id, idx);
CREATE INDEX IF NOT EXISTS stops_trip ON stops(trip_id);

-- 촬영 계획: 관리자만 봄
CREATE TABLE IF NOT EXISTS shots (
  id TEXT PRIMARY KEY,
  stop_id TEXT NOT NULL REFERENCES stops(id) ON DELETE CASCADE,
  idx INTEGER NOT NULL,
  text TEXT NOT NULL,
  done INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS shots_stop ON shots(stop_id, idx);

-- 사진·영상: 원본은 R2(r2_key) 또는 외부 링크(url, 유튜브 등). 장소가 지워져도 사진은 남김
CREATE TABLE IF NOT EXISTS media (
  id TEXT PRIMARY KEY,
  trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  stop_id TEXT REFERENCES stops(id) ON DELETE SET NULL,
  idx INTEGER NOT NULL DEFAULT 0,
  kind TEXT NOT NULL DEFAULT 'photo',
  r2_key TEXT,
  url TEXT,
  scene TEXT,
  caption TEXT NOT NULL DEFAULT '',
  duration TEXT NOT NULL DEFAULT '',
  taken_at TEXT,
  lat REAL,
  lng REAL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS media_stop ON media(stop_id, idx);
CREATE INDEX IF NOT EXISTS media_trip ON media(trip_id);

-- 여행 전 준비 리스트: 관리자만 봄
CREATE TABLE IF NOT EXISTS prep_items (
  id TEXT PRIMARY KEY,
  trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  idx INTEGER NOT NULL,
  category TEXT NOT NULL DEFAULT '',
  text TEXT NOT NULL,
  done INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS prep_trip ON prep_items(trip_id, idx);
