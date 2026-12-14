import { foreignKey, index, integer, primaryKey, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { accountRoles } from '../lib/roles';

export const state = sqliteTable('pondok_state', {
  id: integer('id').primaryKey(),
  revision: integer('revision').notNull().default(0),
  payload: text('payload').notNull(),
});

export const users = sqliteTable('simpon_users', {
  id: text('id').primaryKey(),
  username: text('username').unique(),
  role: text('role', { enum: accountRoles }).notNull(),
  active: integer('active', { mode: 'boolean' }).notNull(),
  createdAt: text('created_at'),
  archivedAt: text('archived_at'),
});

export const people = sqliteTable('simpon_people', {
  kind: text('kind', { enum: ['student', 'teacher'] }).notNull(),
  id: text('id').notNull(),
}, t => [primaryKey({ columns: [t.kind, t.id] })]);

export const userLinks = sqliteTable('simpon_user_links', {
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  kind: text('kind', { enum: ['student', 'teacher'] }).notNull(),
  personId: text('person_id').notNull(),
}, t => [
  primaryKey({ columns: [t.userId, t.kind, t.personId] }),
  foreignKey({ columns: [t.kind, t.personId], foreignColumns: [people.kind, people.id] }).onDelete('cascade'),
  index('simpon_user_links_person').on(t.kind, t.personId),
]);

export const positionEvents = sqliteTable('simpon_position_events', {
  id: text('id').primaryKey(),
  studentKind: text('student_kind').notNull().default('student'),
  studentId: text('student_id').notNull(),
  actorId: text('actor_id').notNull().references(() => users.id),
  kind: text('kind', { enum: ['Keluar', 'Kembali'] }).notNull(),
  tripId: text('trip_id').unique(),
  occurredAt: text('occurred_at').notNull(),
  payload: text('payload').notNull(),
}, t => [
  foreignKey({ columns: [t.studentKind, t.studentId], foreignColumns: [people.kind, people.id] }),
  foreignKey({ columns: [t.tripId], foreignColumns: [t.id] }),
  index('simpon_position_events_student').on(t.studentId, t.occurredAt),
]);
