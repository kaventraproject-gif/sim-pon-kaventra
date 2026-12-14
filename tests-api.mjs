import { build } from "esbuild";
import { DatabaseSync } from "node:sqlite";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const sqlite = new DatabaseSync(":memory:");
sqlite.exec(readFileSync("drizzle/0000_silent_apocalypse.sql", "utf8"));
const migration = readFileSync(
  "drizzle/0001_user_directory_schema.sql",
  "utf8",
);
const DB = {
  prepare(sql) {
    let args = [];
    return {
      bind(...a) {
        args = a;
        return this;
      },
      async first() {
        return sqlite.prepare(sql).get(...args);
      },
      async run() {
        const r = sqlite.prepare(sql).run(...args);
        return { meta: { changes: Number(r.changes) } };
      },
    };
  },
};
globalThis.__testEnv = { DB };
const compiled = await build({
  entryPoints: ["app/api/data/route.ts"],
  bundle: true,
  platform: "node",
  format: "esm",
  write: false,
  plugins: [
    {
      name: "d1-test",
      setup(b) {
        b.onResolve({ filter: /^cloudflare:workers$/ }, () => ({
          path: "env",
          namespace: "mock",
        }));
        b.onLoad({ filter: /.*/, namespace: "mock" }, () => ({
          contents: "export const env=globalThis.__testEnv;",
        }));
      },
    },
  ],
});
const api = await import(
  "data:text/javascript;base64," +
    Buffer.from(compiled.outputFiles[0].text).toString("base64")
);
let count = 0;
async function request(user, body, token) {
  const headers = {
    "oai-authenticated-user-id": user,
    origin: "https://test.pondok",
  };
  if (!user) delete headers["oai-authenticated-user-id"];
  const req = new Request(
    "https://test.pondok/api/data" + (token ? "?token=" + token : ""),
    {
      method: body ? "POST" : "GET",
      headers,
      body: body ? JSON.stringify(body) : undefined,
    },
  );
  const r = await (body ? api.POST(req) : api.GET(req));
  return { status: r.status, ...(await r.json()) };
}
function ok(v, msg) {
  assert.ok(v, msg);
  console.log("PASS " + msg);
  count++;
}
const admin = await request("owner");
ok(
  admin.role === "Admin" && admin.data.students.length === 12,
  "Admin bootstrap and demo data",
);
ok((await request("")).status === 401, "Anonymous denied");
await request("owner", {
  revision: admin.revision,
  collection: "accounts",
  item: {
    id: "parent-account",
    userId: "parent",
    name: "Test wali",
    role: "Orang Tua",
    studentIds: ["2024001"],
    classIds: [],
  },
});
const legacyState = sqlite
  .prepare("SELECT payload FROM pondok_state WHERE id=1")
  .get().payload;
sqlite.exec(migration);
ok(
  sqlite.prepare("SELECT payload FROM pondok_state WHERE id=1").get()
    .payload === legacyState &&
    sqlite
      .prepare("SELECT person_id FROM simpon_user_links WHERE user_id=?")
      .get("parent").person_id === "2024001",
  "Migration preserves data and backfills foreign-key links",
);
let parent = await request("parent");
ok(
  parent.data.students.length === 1 && parent.data.students[0].id === "2024001",
  "Parent sees only verified child",
);
ok(
  parent.data.payments.every((x) => x.studentId === "2024001"),
  "Parent payment data scoped to child",
);
ok(
  (
    await request("parent", {
      revision: parent.revision,
      collection: "payments",
      item: { id: "bad", studentId: "2024001", amount: 1, paid: 1 },
    })
  ).status === 403,
  "Parent payment mutation denied",
);
ok(
  (await request("stranger")).data.students.length === 0,
  "Unlinked account cannot see students",
);
let a = await request("owner");
let payment = { ...a.data.payments[0], paid: 100000 };
ok(
  (
    await request("owner", {
      revision: a.revision,
      collection: "payments",
      item: payment,
    })
  ).ok,
  "Admin can update syahriah",
);
parent = await request("parent");
ok(
  parent.data.payments[0].paid === 100000,
  "Parent immediately sees admin payment update",
);
ok(
  (
    await request("owner", {
      revision: a.revision,
      collection: "payments",
      item: payment,
    })
  ).status === 409,
  "Stale writes rejected",
);
a = await request("owner");
ok(
  (
    await request("owner", {
      revision: a.revision,
      collection: "subjects",
      item: {
        id: "m3",
        name: "Test",
        kkm: 70,
        components: [{ name: "Tes", weight: 50 }],
      },
    })
  ).status === 400,
  "Invalid assessment weights rejected",
);
const l = await request("owner", {
    revision: a.revision,
    action: "link",
    assignmentId: "a1",
  }),
  token = new URL(l.url).searchParams.get("absen");
let t = await request("teacher", undefined, token);
ok(
  t.data.students.every((s) => s.classId === "k1") && !t.data.payments,
  "Attendance link returns only assigned class data",
);
ok(
  (
    await request(
      "teacher",
      {
        revision: t.revision,
        collection: "attendance",
        item: {
          id: "test",
          studentId: "2024002",
          assignmentId: "a1",
          date: "2026-11-10",
          status: "Hadir",
        },
      },
      token,
    )
  ).status === 403,
  "Link rejects student from another class",
);
ok(
  (
    await request(
      "teacher",
      {
        revision: t.revision,
        collection: "attendance",
        item: {
          id: "test",
          studentId: "2024001",
          assignmentId: "a1",
          date: "2026-11-10",
          status: "Hadir",
        },
      },
      token,
    )
  ).ok,
  "Shared attendance link can save assigned class",
);
a = await request("owner");
ok(
  (
    await request("owner", {
      revision: a.revision,
      collection: "grades",
      item: {
        id: "grade",
        studentId: "2024001",
        subjectId: "m1",
        year: "2026/2027",
        semester: "Ganjil",
        scores: { Harian: 80, UTS: 90, UAS: 100 },
      },
    })
  ).ok,
  "Custom subject components accepted",
);
a = await request("parent");
ok(a.data.grades[0].final === 91, "Weighted report grade calculated on server");
ok(
  (await request("teacher", undefined, "invalid")).status === 403,
  "Invalid attendance token denied",
);
console.log(`${count} integration checks passed`);
a = await request("owner");
ok(
  (
    await request("owner", {
      revision: a.revision,
      collection: "attendance",
      item: {
        id: "bad-day",
        studentId: "2024001",
        assignmentId: "a1",
        date: "2026-11-11",
        status: "Hadir",
      },
    })
  ).status === 400,
  "Attendance rejected outside scheduled day",
);
ok(
  (
    await request("owner", {
      revision: a.revision,
      collection: "students",
      item: { ...a.data.students[0], _new: true },
    })
  ).status === 400,
  "Duplicate NIM creation rejected",
);
await request("owner", {
  revision: a.revision,
  collection: "accounts",
  item: {
    id: "teacher-account",
    userId: "operational-teacher",
    name: "Pengajar uji",
    role: "Pengajar",
    studentIds: [],
    classIds: ["k1"],
    teacherId: "t1",
  },
});
let teacher = await request("operational-teacher");
ok(teacher.data.payments.length === 0, "Teacher cannot read syahriah records");
ok(
  teacher.data.assignments.length === 1 &&
    teacher.data.assignments[0].id === "a1",
  "Teacher sees only own assignment",
);
ok(
  (
    await request("operational-teacher", {
      revision: teacher.revision,
      collection: "grades",
      item: {
        id: "other-subject",
        studentId: "2024001",
        subjectId: "m2",
        year: "2026/2027",
        semester: "Ganjil",
        scores: { Hafalan: 90, Praktik: 90 },
      },
    })
  ).status === 403,
  "Teacher cannot grade another teachers subject",
);
ok(
  (
    await request("operational-teacher", {
      revision: teacher.revision,
      collection: "grades",
      item: {
        id: "own-subject",
        studentId: "2024001",
        subjectId: "m1",
        year: "2026/2027",
        semester: "Ganjil",
        scores: { Harian: 80, UTS: 90, UAS: 100 },
      },
    })
  ).ok,
  "Teacher can enter own subject grades",
);
a = await request("owner");
ok(
  a.data.grades[0].kkm === 75 && a.data.grades[0].components.length === 3,
  "Report retains assessment snapshot",
);
ok(
  a.data.audit[0].change.after.final === 91,
  "Audit captures actual before and after data",
);
await request("owner", {
  revision: a.revision,
  action: "revoke",
  item: { id: "revoke" },
});
ok(
  (await request("teacher", undefined, token)).status === 403,
  "Revoked links immediately stop working",
);
console.log(`TOTAL: ${count} integration checks passed`);
const objects = new Map();
globalThis.__testEnv.BUCKET = {
  async put(key, body, options) {
    objects.set(key, { body, httpMetadata: options.httpMetadata });
  },
  async get(key) {
    return objects.get(key);
  },
};
const photoBuild = await build({
  entryPoints: ["app/api/photo/route.ts"],
  bundle: true,
  platform: "node",
  format: "esm",
  write: false,
  plugins: [
    {
      name: "photo-env",
      setup(b) {
        b.onResolve({ filter: /^cloudflare:workers$/ }, () => ({
          path: "env",
          namespace: "mock",
        }));
        b.onLoad({ filter: /.*/, namespace: "mock" }, () => ({
          contents: "export const env=globalThis.__testEnv;",
        }));
      },
    },
  ],
});
const photos = await import(
  "data:text/javascript;base64," +
    Buffer.from(photoBuild.outputFiles[0].text).toString("base64")
);
async function photoRequest(user, file) {
  const fd = new FormData();
  fd.set("file", file);
  return photos.POST(
    new Request("https://test.pondok/api/photo", {
      method: "POST",
      headers: {
        "oai-authenticated-user-id": user,
        origin: "https://test.pondok",
      },
      body: fd,
    }),
  );
}
const png = new File(
  [
    Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aX1sAAAAASUVORK5CYII=",
      "base64",
    ),
  ],
  "avatar.png",
  { type: "image/png" },
);
ok(
  (await photoRequest("parent", png)).status === 403,
  "Parent photo upload denied",
);
const uploadResult = await photoRequest("owner", png);
ok(uploadResult.status === 200, "Admin photo stored in object storage");
const image = await uploadResult.json();
a = await request("owner");
await request("owner", {
  revision: a.revision,
  collection: "students",
  item: { ...a.data.students[0], photo: image.url },
});
ok(
  (
    await photos.GET(
      new Request("https://test.pondok" + image.url, {
        headers: { "oai-authenticated-user-id": "parent" },
      }),
    )
  ).status === 200,
  "Parent can view own childs photo",
);
ok(
  (
    await photos.GET(
      new Request("https://test.pondok" + image.url, {
        headers: { "oai-authenticated-user-id": "stranger" },
      }),
    )
  ).status === 403,
  "Other accounts cannot view childs photo",
);
ok(
  (
    await photoRequest(
      "owner",
      new File(["bad file"], "bad.png", { type: "image/png" }),
    )
  ).status === 400,
  "Invalid image signature rejected",
);
console.log(`FINAL: ${count} integration checks passed`);
const authBuild = await build({
  entryPoints: ["app/api/auth/route.ts"],
  bundle: true,
  platform: "node",
  format: "esm",
  write: false,
  plugins: [
    {
      name: "auth-env",
      setup(b) {
        b.onResolve({ filter: /^cloudflare:workers$/ }, () => ({
          path: "env",
          namespace: "mock",
        }));
        b.onLoad({ filter: /.*/, namespace: "mock" }, () => ({
          contents: "export const env=globalThis.__testEnv;",
        }));
      },
    },
  ],
});
const auth = await import(
  "data:text/javascript;base64," +
    Buffer.from(authBuild.outputFiles[0].text).toString("base64")
);
async function loginRequest(body, publicMode = false) {
  const r = await auth.POST(
    new Request("https://test.pondok/api/auth", {
      method: "POST",
      headers: {
        origin: "https://test.pondok",
        "content-type": "application/json",
        ...(publicMode ? { "x-simpon-public": "1" } : {}),
      },
      body: JSON.stringify(body),
    }),
  );
  return {
    status: r.status,
    cookie: r.headers.get("set-cookie")?.split(";")[0],
    ...(await r.json()),
  };
}
async function sessionRequest(cookie, body) {
  const req = new Request("https://test.pondok/api/data", {
    method: body ? "POST" : "GET",
    headers: { cookie, origin: "https://test.pondok" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const r = await (body ? api.POST(req) : api.GET(req));
  return { status: r.status, ...(await r.json()) };
}
a = await request("owner");
ok(
  (
    await request("owner", {
      revision: a.revision,
      collection: "students",
      item: {
        ...a.data.students[0],
        username: "santri_fauzi",
        password: "Synthetic-Password-42",
      },
    })
  ).ok,
  "Student credentials saved with student data",
);
let logged = await loginRequest({
  username: "santri_fauzi",
  password: "Synthetic-Password-42",
});
ok(
  logged.status === 200 && !!logged.cookie,
  "Student username and password login succeeds",
);
let st = await sessionRequest(logged.cookie);
ok(
  st.role === "Santri" &&
    st.data.students.length === 1 &&
    st.data.students[0].id === "2024001",
  "Student session only sees own data",
);
ok(
  !st.data.credentials &&
    !st.data.sessions &&
    !JSON.stringify(st.data).includes("Synthetic-Password-42"),
  "Passwords and sessions never returned to browser",
);
ok(
  (await loginRequest({ username: "santri_fauzi", password: "wrong" }))
    .status === 401,
  "Wrong password rejected",
);
ok(
  (
    await sessionRequest(logged.cookie, {
      revision: st.revision,
      collection: "payments",
      item: { id: "hack", studentId: "2024001", amount: 1, paid: 1 },
    })
  ).status === 409,
  "Stale student write rejected",
);
a = await request("owner");
ok(
  (
    await request("owner", {
      revision: a.revision,
      action: "profile",
      item: {
        name: "Admin Satu",
        photo: "",
        fontScale: 125,
        reduceMotion: true,
        highContrast: false,
      },
    })
  ).ok,
  "Per-user profile and reading preferences saved",
);
a = await request("parent");
ok(
  a.data.profile.name !== "Admin Satu",
  "Admin profile does not overwrite other profiles",
);
a = await request("owner");
const inv = await request("owner", {
  revision: a.revision,
  action: "admin_invite",
  username: "admin-test@example.com",
});
const setup = new URL(inv.url).searchParams.get("setup");
ok(
  (
    await loginRequest({
      action: "setup",
      token: setup,
      password: "Other-Synthetic-Password-42",
    })
  ).ok,
  "Individual admin can activate password via one-time setup",
);
const ad = await loginRequest({
  username: "admin-test@example.com",
  password: "Other-Synthetic-Password-42",
});
let adData = await sessionRequest(ad.cookie);
ok(
  adData.role === "Admin" && adData.userId !== "owner",
  "Each admin has distinct identity",
);
ok(
  (
    await loginRequest(
      {
        username: "admin-test@example.com",
        password: "Other-Synthetic-Password-42",
      },
      true,
    )
  ).status === 403,
  "Public student portal cannot log in as admin",
);
a = await request("owner");
const linkResult = await request("owner", {
  revision: a.revision,
  action: "link",
  assignmentId: "a1",
});
const noLoginToken = new URL(linkResult.url).searchParams.get("absen");
let noLogin = await request("", undefined, noLoginToken);
ok(
  noLogin.status === 200 && !noLogin.data.students[0].guardian,
  "Teacher link works anonymously with minimal student data",
);
const batch = await request(
  "",
  {
    revision: noLogin.revision,
    action: "attendance_batch",
    items: [
      {
        collection: "teacherAttendance",
        item: {
          teacherId: "t1",
          assignmentId: "a1",
          date: "2026-11-10",
          status: "Hadir",
        },
      },
      {
        collection: "attendance",
        item: {
          studentId: "2024001",
          assignmentId: "a1",
          date: "2026-11-10",
          status: "Hadir",
        },
      },
    ],
  },
  noLoginToken,
);
ok(batch.ok, "Teacher and student attendance saved atomically without login");
a = await request("owner");
ok(
  (
    await request("owner", {
      revision: a.revision,
      action: "delete",
      collection: "students",
      ids: ["2024001", "2024003"],
    })
  ).ok,
  "Bulk delete archives selected students and related data",
);
a = await request("owner");
ok(
  !a.data.students.some((s) => ["2024001", "2024003"].includes(s.id)) &&
    !a.data.payments.some((p) => p.studentId === "2024001"),
  "Related payments removed with student",
);
ok(
  (await sessionRequest(logged.cookie)).status === 401,
  "Deleted students sessions are revoked",
);
const archive = a.data.trash.at(-1);
ok(
  (
    await request("owner", {
      revision: a.revision,
      action: "restore",
      ids: [archive.id],
    })
  ).ok,
  "Bulk delete can be restored",
);
a = await request("owner");
ok(
  a.data.students.some((s) => s.id === "2024001") &&
    a.data.payments.some((p) => p.studentId === "2024001"),
  "Restore reinstates related data",
);
console.log(`ALL: ${count} integration checks passed`);
const originalFetch = globalThis.fetch;
let pushed;
const secret = "Synthetic-Sheets-Secret-32-Characters-Only";
let stored = JSON.parse(
  sqlite.prepare("SELECT payload FROM pondok_state WHERE id=1").get().payload,
);
stored.integrations = {
  googleSheets: {
    endpoint: "https://script.google.com/macros/s/SYNTHETIC/exec",
    secret,
  },
};
sqlite
  .prepare("UPDATE pondok_state SET payload=? WHERE id=1")
  .run(JSON.stringify(stored));
globalThis.fetch = async (url, options) => {
  pushed = { url, body: JSON.parse(options.body) };
  return Response.json({ ok: true });
};
a = await request("owner");
ok(
  (
    await request("owner", {
      revision: a.revision,
      collection: "students",
      item: { ...a.data.students[0], address: "Alamat uji sinkronisasi" },
    })
  ).ok,
  "Saving a record triggers automatic spreadsheet push",
);
const { createHmac } = await import("node:crypto");
const expected = createHmac("sha256", secret)
  .update(pushed.body.payload + "\n" + pushed.body.timestamp)
  .digest("base64url");
ok(
  expected === pushed.body.signature,
  "Spreadsheet payload carries valid HMAC signature",
);
ok(
  !pushed.body.payload.includes("Synthetic-Password-42") &&
    !pushed.body.payload.includes(secret),
  "Spreadsheet payload excludes passwords and shared secret",
);
a = await request("owner");
ok(
  a.data.sync.state === "synced" && !a.data.integrations,
  "Sync status exposed while connection secrets stay private",
);
globalThis.fetch = async () =>
  Response.json({ ok: false, error: "Synthetic Google outage" });
ok(
  (
    await request("owner", {
      revision: a.revision,
      collection: "students",
      item: { ...a.data.students[0], address: "Data tetap tersimpan" },
    })
  ).ok,
  "Spreadsheet outage does not lose saved student data",
);
a = await request("owner");
ok(
  a.data.sync.state === "retrying" &&
    a.data.students[0].address === "Data tetap tersimpan",
  "Sync outage remains visible and queued for retry",
);
globalThis.fetch = originalFetch;
console.log(`COMPLETE: ${count} integration checks passed`);
const selectionBuild = await build({
  entryPoints: ["lib/selection.ts"],
  bundle: true,
  platform: "node",
  format: "esm",
  write: false,
});
const { bulkVisible } = await import(
  "data:text/javascript;base64," +
    Buffer.from(selectionBuild.outputFiles[0].text).toString("base64")
);
const selectionData = {
  students: [
    { id: "1", name: "A", classId: "k1" },
    { id: "2", name: "B", classId: "k2" },
  ],
  classes: [
    { id: "k1", name: "Kelas Satu" },
    { id: "k2", name: "Kelas Dua" },
  ],
  settings: { year: "2026/2027", semester: "Ganjil" },
  grades: [
    { id: "g1", studentId: "1", year: "2026/2027", semester: "Ganjil" },
    { id: "g2", studentId: "2", year: "2026/2027", semester: "Ganjil" },
    { id: "g3", studentId: "1", year: "2026/2027", semester: "Genap" },
  ],
};
ok(
  bulkVisible("students", selectionData, "Kelas Satu")
    .map((x) => x.id)
    .join() === "1",
  "Bulk selection respects visible class search",
);
ok(
  bulkVisible("grades", selectionData, "", "1")
    .map((x) => x.id)
    .join() === "g1",
  "Bulk report selection cannot include another student or semester",
);
console.log(`VERIFIED: ${count} integration checks passed`);
