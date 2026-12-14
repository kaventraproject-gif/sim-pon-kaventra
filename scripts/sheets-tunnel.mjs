import { createServer } from 'node:http';
import { createHmac, createSign, timingSafeEqual } from 'node:crypto';
import { readFile, writeFile, rename } from 'node:fs/promises';

const stateDir = new URL('../.tunnel/', import.meta.url);
const configFile = new URL('sheets-bridge.json', stateDir);
const checkpointFile = new URL('sheets-bridge-revision.json', stateDir);
const spreadsheetId = 'REPLACE_WITH_SPREADSHEET_ID';
const managed = new Set('Santri Pengajar Kelas Kitab Jadwal Absen_Santri Absen_Pengajar Nilai Syahriah Prestasi Pelanggaran Posisi Kamar Libur Audit Arsip'.split(' ').map(name => 'SIMPON_' + name));
const movementSheet = 'Riwayat Keluar dan Kembali Santri';
const tokenUrl = 'https://oauth2.googleapis.com/token';
const sheetUrl = 'https://sheets.googleapis.com/v4/spreadsheets/' + spreadsheetId;
const config = JSON.parse(await readFile(configFile, 'utf8'));
if (typeof config.secret !== 'string' || config.secret.length < 32) throw Error('Secret HMAC minimal 32 karakter.');
let checkpoint = -1;
try {
  checkpoint = JSON.parse(await readFile(checkpointFile, 'utf8')).revision;
  if (!Number.isSafeInteger(checkpoint) || checkpoint < 0) throw Error('Checkpoint tidak valid.');
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}
let token;
let busy = false;

async function getToken() {
  const now = Math.floor(Date.now() / 1000);
  if (token?.expires > now + 60) return token.value;
  if (!config.serviceAccountFile) throw Error('Service account Google Sheets belum dikonfigurasi.');
  let account;
  try {
    account = JSON.parse(await readFile(config.serviceAccountFile, 'utf8'));
  } catch {
    throw Error('File service account tidak dapat dibaca.');
  }
  if (account.type !== 'service_account' || !account.client_email || !account.private_key) {
    throw Error('File service account Google tidak valid.');
  }
  const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
  const claims = encode({ iss: account.client_email, scope: 'https://www.googleapis.com/auth/spreadsheets', aud: tokenUrl, iat: now, exp: now + 3600 });
  const unsigned = encode({ alg: 'RS256', typ: 'JWT' }) + '.' + claims;
  const signature = createSign('RSA-SHA256').update(unsigned).sign(account.private_key, 'base64url');
  const response = await fetch(tokenUrl, {
    method: 'POST',
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: unsigned + '.' + signature }),
    signal: AbortSignal.timeout(5000),
  });
  const data = await response.json();
  if (!response.ok || !data.access_token) throw Error('Google menolak kredensial service account.');
  token = { value: data.access_token, expires: now + Number(data.expires_in || 3600) };
  return token.value;
}

function verify(body) {
  if (typeof body.payload !== 'string' || !Number.isFinite(body.timestamp) ||
      Math.abs(Date.now() - body.timestamp) > 300000 || !/^[A-Za-z0-9_-]{43}$/.test(body.signature)) return false;
  const expected = createHmac('sha256', config.secret).update(body.payload + '\n' + body.timestamp).digest('base64url');
  return timingSafeEqual(Buffer.from(expected), Buffer.from(body.signature));
}

function cell(value) {
  if (typeof value === 'number') return { userEnteredValue: { numberValue: value } };
  if (typeof value === 'boolean') return { userEnteredValue: { boolValue: value } };
  return { userEnteredValue: { stringValue: value } };
}

async function saveSnapshot(tables) {
  const headers = { Authorization: 'Bearer ' + await getToken(), 'Content-Type': 'application/json' };
  const metadata = await fetch(sheetUrl + '?fields=sheets(properties(sheetId,title,gridProperties))', {
    headers, signal: AbortSignal.timeout(5000),
  });
  if (!metadata.ok) throw Error('Google Sheets tidak dapat dibaca. Periksa API dan akses Editor (' + metadata.status + ').');
  const { sheets } = await metadata.json();
  const ids = new Set(sheets.map(sheet => sheet.properties.sheetId));
  const requests = [];
  for (const { title, values } of tables) {
    const existing = sheets.find(sheet => sheet.properties.title === title)?.properties;
    let sheetId = existing?.sheetId ?? 170100;
    if (!existing) {
      while (ids.has(sheetId)) sheetId++;
      ids.add(sheetId);
    }
    const rowCount = Math.max(values.length, existing?.gridProperties.rowCount ?? 100);
    const columnCount = Math.max(values[0].length, existing?.gridProperties.columnCount ?? 26);
    const properties = { sheetId, gridProperties: { rowCount, columnCount, frozenRowCount: 1 } };
    if (existing) requests.push({ updateSheetProperties: { properties, fields: 'gridProperties(rowCount,columnCount,frozenRowCount)' } });
    else requests.push({ addSheet: { properties: { ...properties, title } } });
    requests.push({ updateCells: {
      range: { sheetId, startRowIndex: 0, startColumnIndex: 0, endRowIndex: rowCount, endColumnIndex: columnCount },
      rows: values.map(row => ({ values: row.map(cell) })),
      fields: 'userEnteredValue',
    } });
  }
  const response = await fetch(sheetUrl + ':batchUpdate', {
    method: 'POST', headers, body: JSON.stringify({ requests }), signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw Error('Google Sheets menolak pembaruan (' + response.status + '). Periksa izin Editor dan kuota.');
}

function validTables(tables) {
  if (!Array.isArray(tables) || !tables.every(table => table && typeof table === 'object')) return false;
  const names = new Set(tables.map(table => table.title));
  return names.size === tables.length && [...managed].every(title => names.has(title)) &&
    tables.every(({ title, values }) => (managed.has(title) || title === movementSheet) && Array.isArray(values) && values.length &&
      Array.isArray(values[0]) && values[0].length && values.every(row => Array.isArray(row) &&
        row.length === values[0].length && row.every(value => typeof value === 'boolean' ||
          Number.isFinite(value) || (typeof value === 'string' && value.length <= 45000))));
}

createServer(async (req, res) => {
  const reply = (status, value) => {
    res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(value));
  };
  if (req.method === 'GET' && req.url === '/health') return reply(200, { ok: true, service: 'Si PESAT Sheets Bridge' });
  if (req.method !== 'POST' || req.url !== '/sync') return reply(404, { ok: false });
  try {
    const chunks = [];
    let length = 0;
    for await (const chunk of req) {
      length += chunk.length;
      if (length > 2 * 1024 * 1024) return reply(413, { ok: false, error: 'Data sinkronisasi terlalu besar.' });
      chunks.push(chunk);
    }
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (!verify(body)) return reply(401, { ok: false, error: 'Tanda tangan tidak valid.' });
    const snapshot = JSON.parse(body.payload);
    if (snapshot.spreadsheetId !== spreadsheetId || !Number.isSafeInteger(snapshot.revision) ||
        snapshot.revision < 0 || !validTables(snapshot.tables)) return reply(400, { ok: false, error: 'Snapshot tidak valid.' });
    if (busy) return reply(429, { ok: false, error: 'Pembaruan sebelumnya masih berjalan.' });
    if (snapshot.revision <= checkpoint) return reply(200, { ok: true, revision: checkpoint });
    busy = true;
    try {
      await saveSnapshot(snapshot.tables);
      const temp = new URL('sheets-bridge-revision.tmp', stateDir);
      await writeFile(temp, JSON.stringify({ revision: snapshot.revision }));
      await rename(temp, checkpointFile);
      checkpoint = snapshot.revision;
      return reply(200, { ok: true, revision: checkpoint });
    } finally {
      busy = false;
    }
  } catch (error) {
    const message = error.message?.startsWith('Google') || error.message?.startsWith('Service account') ||
      error.message?.startsWith('File service account') ? error.message : 'Penghubung gagal memproses pembaruan.';
    return reply(502, { ok: false, error: message });
  }
}).listen(8792, '127.0.0.1', () => console.log('Si PESAT Sheets Bridge: http://127.0.0.1:8792'));
