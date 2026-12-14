CREATE TABLE `simpon_position_events` (
	`id` text PRIMARY KEY NOT NULL,
	`student_kind` text DEFAULT 'student' NOT NULL CHECK (student_kind='student'),
	`student_id` text NOT NULL,
	`actor_id` text NOT NULL,
	`kind` text NOT NULL,
	`trip_id` text,
	`occurred_at` text NOT NULL,
	`payload` text NOT NULL,
	CHECK ((kind='Keluar' AND trip_id IS NULL) OR (kind='Kembali' AND trip_id IS NOT NULL)),
	FOREIGN KEY (`actor_id`) REFERENCES `simpon_users`(`id`) DEFERRABLE INITIALLY DEFERRED,
	FOREIGN KEY (`student_kind`,`student_id`) REFERENCES `simpon_people`(`kind`,`id`) DEFERRABLE INITIALLY DEFERRED,
	FOREIGN KEY (`trip_id`) REFERENCES `simpon_position_events`(`id`) DEFERRABLE INITIALLY DEFERRED
);
--> statement-breakpoint
CREATE UNIQUE INDEX `simpon_position_events_trip_id_unique` ON `simpon_position_events` (`trip_id`);--> statement-breakpoint
CREATE INDEX `simpon_position_events_student` ON `simpon_position_events` (`student_id`,`occurred_at`);
--> statement-breakpoint
DROP VIEW simpon_people_source;
--> statement-breakpoint
CREATE VIEW simpon_people_source AS
SELECT 'student' AS kind,json_extract(j.value,'$.id') AS id FROM pondok_state s,json_each(s.payload,'$.students') j WHERE s.id=1
UNION SELECT 'teacher',json_extract(j.value,'$.id') FROM pondok_state s,json_each(s.payload,'$.teachers') j WHERE s.id=1
UNION SELECT 'student',student_id FROM simpon_position_events;
--> statement-breakpoint
CREATE TRIGGER simpon_position_events_validate BEFORE INSERT ON simpon_position_events
BEGIN
  SELECT RAISE(ABORT,'open trip exists') WHERE NEW.kind='Keluar' AND EXISTS (
    SELECT 1 FROM simpon_position_events e WHERE e.student_id=NEW.student_id AND e.kind='Keluar'
    AND NOT EXISTS (SELECT 1 FROM simpon_position_events r WHERE r.trip_id=e.id)
  );
  SELECT RAISE(ABORT,'invalid return') WHERE NEW.kind='Kembali' AND NOT EXISTS (
    SELECT 1 FROM simpon_position_events e WHERE e.id=NEW.trip_id AND e.kind='Keluar'
      AND e.student_id=NEW.student_id AND e.occurred_at<=NEW.occurred_at
  );
END;
--> statement-breakpoint
CREATE TRIGGER simpon_position_events_update AFTER UPDATE OF payload ON pondok_state
WHEN NEW.id=1 AND json_extract(OLD.payload,'$.positionEvents') IS NOT json_extract(NEW.payload,'$.positionEvents')
BEGIN
  INSERT INTO simpon_position_events(id,student_id,actor_id,kind,trip_id,occurred_at,payload)
  SELECT json_extract(j.value,'$.id'),json_extract(j.value,'$.studentId'),json_extract(j.value,'$.actorId'),
    json_extract(j.value,'$.kind'),json_extract(j.value,'$.tripId'),json_extract(j.value,'$.at'),j.value
  FROM json_each(NEW.payload,'$.positionEvents') j
  WHERE NOT EXISTS (SELECT 1 FROM simpon_position_events e WHERE e.id=json_extract(j.value,'$.id'))
  ORDER BY CAST(j.key AS INTEGER);
END;
