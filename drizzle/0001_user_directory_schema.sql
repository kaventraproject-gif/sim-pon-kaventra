CREATE TABLE simpon_users (
  id TEXT PRIMARY KEY NOT NULL,
  username TEXT COLLATE NOCASE UNIQUE,
  role TEXT NOT NULL CHECK (role IN ('Admin','Pengajar','Orang Tua','PIC Keamanan','Santri','Wali Kelas','Ketua Kamar')),
  active INTEGER NOT NULL CHECK (active IN (0,1)),
  created_at TEXT,
  archived_at TEXT
);
--> statement-breakpoint
CREATE TABLE simpon_people (
  kind TEXT NOT NULL CHECK (kind IN ('student','teacher')),
  id TEXT NOT NULL,
  PRIMARY KEY (kind,id)
);
--> statement-breakpoint
CREATE TABLE simpon_user_links (
  user_id TEXT NOT NULL REFERENCES simpon_users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  person_id TEXT NOT NULL,
  PRIMARY KEY (user_id,kind,person_id),
  FOREIGN KEY (kind,person_id) REFERENCES simpon_people(kind,id) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX simpon_user_links_person ON simpon_user_links(kind,person_id);
--> statement-breakpoint
CREATE VIEW simpon_user_source AS
SELECT json_extract(payload,'$.owner') AS id, 'Admin' AS role, 1 AS enabled, NULL AS created_at, NULL AS archived_at, payload
FROM pondok_state WHERE id=1
UNION ALL
SELECT json_extract(a.value,'$.userId'), json_extract(a.value,'$.role'),
       COALESCE(json_extract(a.value,'$.active'),1), json_extract(a.value,'$.createdAt'), json_extract(a.value,'$.deletedAt'), s.payload
FROM pondok_state s, json_each(s.payload,'$.accounts') a
WHERE s.id=1 AND json_extract(a.value,'$.userId') <> json_extract(s.payload,'$.owner');
--> statement-breakpoint
CREATE VIEW simpon_people_source AS
SELECT 'student' AS kind,json_extract(j.value,'$.id') AS id FROM pondok_state s,json_each(s.payload,'$.students') j WHERE s.id=1
UNION ALL
SELECT 'teacher',json_extract(j.value,'$.id') FROM pondok_state s,json_each(s.payload,'$.teachers') j WHERE s.id=1;
--> statement-breakpoint
CREATE VIEW simpon_link_source AS
SELECT json_extract(a.value,'$.userId') AS user_id, 'student' AS kind, j.value AS person_id
FROM pondok_state s, json_each(s.payload,'$.accounts') a, json_each(a.value,'$.studentIds') j
WHERE s.id=1 AND json_extract(a.value,'$.role') IN ('Orang Tua','Santri')
UNION ALL
SELECT json_extract(a.value,'$.userId'), 'teacher', json_extract(a.value,'$.teacherId')
FROM pondok_state s, json_each(s.payload,'$.accounts') a
WHERE s.id=1 AND json_extract(a.value,'$.role')='Pengajar';
--> statement-breakpoint
CREATE TRIGGER simpon_directory_insert AFTER INSERT ON pondok_state WHEN NEW.id=1
BEGIN
  DELETE FROM simpon_user_links;
  DELETE FROM simpon_users;
  DELETE FROM simpon_people;
  INSERT INTO simpon_people(kind,id) SELECT DISTINCT kind,id FROM simpon_people_source;
  INSERT INTO simpon_users(id,username,role,active,created_at,archived_at)
  SELECT u.id,
    (SELECT json_extract(c.value,'$.username') FROM json_each(u.payload,'$.credentials') c WHERE json_extract(c.value,'$.uid')=u.id LIMIT 1),
    u.role, CASE WHEN u.archived_at IS NOT NULL OR u.enabled=0 OR EXISTS
    (SELECT 1 FROM json_each(u.payload,'$.credentials') c WHERE json_extract(c.value,'$.uid')=u.id AND json_extract(c.value,'$.disabled')=1)
    THEN 0 ELSE 1 END, u.created_at, u.archived_at FROM simpon_user_source u;
  INSERT INTO simpon_user_links(user_id,kind,person_id)
  SELECT DISTINCT l.user_id,l.kind,l.person_id FROM simpon_link_source l
  JOIN simpon_users u ON u.id=l.user_id
  JOIN simpon_people p ON p.id=l.person_id AND p.kind=l.kind;
END;
--> statement-breakpoint
CREATE TRIGGER simpon_directory_update AFTER UPDATE OF payload ON pondok_state WHEN NEW.id=1 AND (
  json_extract(OLD.payload,'$.accounts') IS NOT json_extract(NEW.payload,'$.accounts') OR
  json_extract(OLD.payload,'$.credentials') IS NOT json_extract(NEW.payload,'$.credentials') OR
  json_extract(OLD.payload,'$.students') IS NOT json_extract(NEW.payload,'$.students') OR
  json_extract(OLD.payload,'$.teachers') IS NOT json_extract(NEW.payload,'$.teachers') OR
  json_extract(OLD.payload,'$.owner') IS NOT json_extract(NEW.payload,'$.owner')
)
BEGIN
  DELETE FROM simpon_user_links;
  DELETE FROM simpon_users;
  DELETE FROM simpon_people;
  INSERT INTO simpon_people(kind,id) SELECT DISTINCT kind,id FROM simpon_people_source;
  INSERT INTO simpon_users(id,username,role,active,created_at,archived_at)
  SELECT u.id,
    (SELECT json_extract(c.value,'$.username') FROM json_each(u.payload,'$.credentials') c WHERE json_extract(c.value,'$.uid')=u.id LIMIT 1),
    u.role, CASE WHEN u.archived_at IS NOT NULL OR u.enabled=0 OR EXISTS
    (SELECT 1 FROM json_each(u.payload,'$.credentials') c WHERE json_extract(c.value,'$.uid')=u.id AND json_extract(c.value,'$.disabled')=1)
    THEN 0 ELSE 1 END, u.created_at, u.archived_at FROM simpon_user_source u;
  INSERT INTO simpon_user_links(user_id,kind,person_id)
  SELECT DISTINCT l.user_id,l.kind,l.person_id FROM simpon_link_source l
  JOIN simpon_users u ON u.id=l.user_id
  JOIN simpon_people p ON p.id=l.person_id AND p.kind=l.kind;
END;
--> statement-breakpoint
DELETE FROM simpon_user_links;
--> statement-breakpoint
DELETE FROM simpon_users;
--> statement-breakpoint
DELETE FROM simpon_people;
--> statement-breakpoint
INSERT INTO simpon_people(kind,id) SELECT DISTINCT kind,id FROM simpon_people_source;
--> statement-breakpoint
INSERT INTO simpon_users(id,username,role,active,created_at,archived_at)
  SELECT u.id,
    (SELECT json_extract(c.value,'$.username') FROM json_each(u.payload,'$.credentials') c WHERE json_extract(c.value,'$.uid')=u.id LIMIT 1),
    u.role, CASE WHEN u.archived_at IS NOT NULL OR u.enabled=0 OR EXISTS
    (SELECT 1 FROM json_each(u.payload,'$.credentials') c WHERE json_extract(c.value,'$.uid')=u.id AND json_extract(c.value,'$.disabled')=1)
    THEN 0 ELSE 1 END, u.created_at, u.archived_at FROM simpon_user_source u;
--> statement-breakpoint
INSERT INTO simpon_user_links(user_id,kind,person_id)
  SELECT DISTINCT l.user_id,l.kind,l.person_id FROM simpon_link_source l
  JOIN simpon_users u ON u.id=l.user_id
  JOIN simpon_people p ON p.id=l.person_id AND p.kind=l.kind;

