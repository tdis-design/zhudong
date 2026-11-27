// appscript/Image.gs 的離線測試：用模擬的試算表與雲端硬碟執行，不會連到 Google 或 GitHub。
// 資料夾結構照竹東 For Website：根目錄放試算表與文件，Image/ 底下每個主題一個資料夾，Archive/ 不算。
// 用法（在 repo 根目錄執行）：node appscript/test/test_image.mjs
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const REPO = process.argv[2] || fileURLToPath(new URL('../..', import.meta.url));
const gsCode = fs.readFileSync(`${REPO}/appscript/Image.gs`, 'utf8');

let passed = 0;
const results = [];
function test(name, fn) {
  try { fn(); passed++; results.push(`PASS  ${name}`); }
  catch (e) { results.push(`FAIL  ${name}\n      ${e.message}`); }
}

// ---------- mock spreadsheet（列存在 rows，range 讀寫直接改 rows）----------
class Range {
  constructor(sheet, r, c, nr, nc) { Object.assign(this, { sheet, r, c, nr, nc }); }
  getValues() {
    const out = [];
    for (let i = 0; i < this.nr; i++) {
      const row = this.sheet.rows[this.r - 1 + i] || [];
      out.push(Array.from({ length: this.nc }, (_, j) => (row[this.c - 1 + j] ?? '')));
    }
    return out;
  }
  setValues(v) {
    v.forEach((vals, i) => {
      const idx = this.r - 1 + i;
      while (this.sheet.rows.length <= idx) this.sheet.rows.push([]);
      vals.forEach((x, j) => { this.sheet.rows[idx][this.c - 1 + j] = x; });
    });
    return this;
  }
  setValue(x) { return this.setValues([[x]]); }
  setFontWeight() { return this; } setBackground() { return this; } setFontColor() { return this; }
}
class Sheet {
  constructor(name, rows = []) { this.name = name; this.rows = rows; }
  getName() { return this.name; }
  getLastRow() { return this.rows.length; }
  getDataRange() { return { getValues: () => this.rows.map((r) => r.slice()) }; }
  getRange(r, c, nr = 1, nc = 1) { return new Range(this, r, c, nr, nc); }
  deleteRow(i) { this.rows.splice(i - 1, 1); }
  clear() { this.rows = []; }
  setFrozenRows() {}
}
class SS {
  constructor(sheets) { this.sheets = sheets; }
  getSheets() { return this.sheets; }
  getSheetByName(n) { return this.sheets.find((s) => s.name === n) || null; }
  insertSheet(n) { const s = new Sheet(n); this.sheets.push(s); return s; }
  toast() {}
}

// ---------- mock Drive ----------
let nextId = 1;
const iter = (arr) => { let i = 0; return { hasNext: () => i < arr.length, next: () => arr[i++] }; };
const F = (name, mime = name.endsWith('.png') ? 'image/png' : 'image/jpeg') => {
  const id = `id${nextId++}`;
  return { getName: () => name, getId: () => id, getMimeType: () => mime };
};
const D = (name, files = [], folders = []) => ({ name, getName: () => name, getFiles: () => iter(files), getFolders: () => iter(folders) });

const HEADER = ['node_id', 'file_name', 'info', 'website_sync_info'];

function makeDrive() {
  nextId = 1;
  const upper = D('人森事上', [
    F('陳溪洲-1.jpg'), F('陳溪洲-10.jpg'), F('索道.jpeg'), F('索道運輸.jpeg'), F('集材機-1.jpg'),
  ]);
  const lower = D('人森事下', [
    F('集材機-1.jpeg'), F('陳溪洲-11.jpg'), F('A01_1.jpg'), F('A01-封面.png'), F('孤兒.jpg'), F('索道.jpeg'),
    F('說明.md', 'text/markdown'),
  ]);
  const empty = D('原林業文化展示館文物');
  const image = D('Image', [], [upper, lower, empty]);
  const archive = D('Archive', [F('images.json', 'application/json'), F('舊圖.jpg')]);
  return D('For Website', [
    F('graphdata', 'application/vnd.google-apps.spreadsheet'), F('Media', 'application/vnd.google-apps.spreadsheet'),
    F('網址.txt', 'text/plain'), F('使用者操作手冊.md', 'text/markdown'),
  ], [archive, image]);
}

function makeMedia() {
  return new SS([
    new Sheet('missing_img', [HEADER]),
    new Sheet('IMAGE_人森事上', [
      HEADER,
      ['陳溪洲', '陳溪洲-1', '舊照片', ''],
      ['陳溪洲', '陳溪洲-10', '', ''],
      ['索道', '索道', '大湖山上集材索道', ''],
      ['索道運輸', '索道運輸', '', ''],
      ['集材機', '集材機-1', '', ''],
      ['錯字', '陳溪州-1', '', ''],                 // 找不到
    ]),
    new Sheet('IMAGE_人森事下', [
      HEADER,
      ['集材機', '集材機-1', '', ''],
      ['陳溪洲', '陳溪洲-11', '', ''],
      ['A01', 'A01', '前綴用法：一列對多張', ''],
      ['已刪除', '已刪除-1', '', ''],               // 資料夾裡沒有這張
    ]),
    new Sheet('IMAGE_原林業文化展示館文物', [HEADER, ['索道', '索道', '資料夾是空的', '']]),  // 空資料夾的分頁不能去配別的資料夾
    new Sheet('IMAGE_精選', [HEADER, ['索道', '索道', '手動分頁', '']]),  // 沒有同名資料夾
  ]);
}

function makeContext({ token = 'test-token', getCode = 404, getBody = '', putCode = 201 } = {}) {
  const calls = [];
  const alerts = [];
  const root = makeDrive();
  const ss = makeMedia();
  const ui = { alert: (t, msg) => alerts.push([t, msg]), ButtonSet: { OK: 'OK' }, createMenu: () => ({ addItem() { return this; }, addToUi() {} }) };
  const ctx = {
    console: { log() {} },
    SpreadsheetApp: { getActiveSpreadsheet: () => ss, getUi: () => ui },
    DriveApp: { getFolderById: (id) => { assert.equal(id, '1oya0SekgD_GgG7ONzfQ7rd-jcZxoIX66'); return root; } },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => (k === 'GITHUB_TOKEN' ? token : null) }) },
    UrlFetchApp: {
      fetch(url, opt) {
        calls.push({ url, opt });
        if (opt.method === 'get') return { getResponseCode: () => getCode, getContentText: () => getBody };
        return { getResponseCode: () => putCode, getContentText: () => '{"message":"x"}' };
      },
    },
    Utilities: {
      base64Encode: (s) => Buffer.from(s, 'utf8').toString('base64'),
      base64Decode: (s) => Buffer.from(s, 'base64'),
      newBlob: (b) => ({ getDataAsString: () => Buffer.from(b).toString('utf8') }),
      Charset: { UTF_8: 'UTF-8' },
    },
  };
  vm.createContext(ctx);
  vm.runInContext(gsCode, ctx);
  return { ctx, calls, alerts, ss };
}

function pushedJson(m) {
  const put = m.calls.find((c) => c.opt.method === 'put');
  return JSON.parse(Buffer.from(JSON.parse(put.opt.payload).content, 'base64').toString('utf8'));
}

// ---------- tests ----------
const m0 = makeContext();
m0.ctx.runSyncImagesWithUI();
const json = pushedJson(m0);
const problems = m0.ss.getSheetByName('missing_img').rows.slice(1).map((r) => r.join(' | '));
const files = (sheet) => json.filter((j) => j.sheet_source === sheet).map((j) => j.file_name).sort();

test('同步成功並推送', () => {
  assert.equal(m0.alerts[0][0], '同步完成', m0.alerts[0][1]);
});

test('完整檔名優先：「陳溪洲-1」只配到 陳溪洲-1.jpg，不會吃到 陳溪洲-10；「索道」不會吃到「索道運輸」', () => {
  assert.deepEqual(files('IMAGE_人森事上'), ['索道.jpeg', '索道運輸.jpeg', '陳溪洲-1.jpg', '陳溪洲-10.jpg', '集材機-1.jpg'].sort());
  assert.equal(json.find((j) => j.file_name === '陳溪洲-1.jpg').info, '舊照片');
  assert.equal(json.find((j) => j.file_name === '索道運輸.jpeg').node_id, '索道運輸');
});

test('分頁 IMAGE_X 只配資料夾 X：兩個資料夾都有 集材機-1，各歸各的分頁', () => {
  assert.deepEqual(files('IMAGE_人森事下'), ['A01-封面.png', 'A01_1.jpg', '集材機-1.jpeg', '陳溪洲-11.jpg'].sort());
});

test('沒有完整檔名的列才當前綴：「A01」配到 A01_1 與 A01-封面', () => {
  const a = json.filter((j) => j.node_id === 'A01');
  assert.equal(a.length, 2);
  assert.ok(a.every((j) => j.info === '前綴用法：一列對多張'));
});

test('每張圖只輸出一次（舊版有 40 組重複）', () => {
  const ids = json.map((j) => j.img_id);
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(json.length, 10);
});

test('手動分頁（沒有同名資料夾）配全部資料夾；同名圖已被配過的不重複輸出，另一張提醒改名', () => {
  assert.deepEqual(files('IMAGE_精選'), ['索道.jpeg']);
  assert.ok(problems.some((p) => p.includes('重複檔名（位置：For Website/Image/人森事下）')));
});

test('只算圖片：試算表、.md、.txt、.json 不會變成孤兒；Archive 裡的圖也不算', () => {
  for (const n of ['graphdata', 'Media', '網址.txt', '使用者操作手冊.md', '說明.md', 'images.json', '舊圖.jpg']) {
    assert.ok(!problems.some((p) => p.includes(n)), n);
  }
});

test('missing_img：找不到的列與孤兒圖都有列出', () => {
  assert.ok(problems.some((p) => p.startsWith('錯字 | 陳溪州-1 |') && p.includes('找不到圖檔：資料夾「人森事上」')));
  assert.ok(problems.some((p) => p.startsWith('已刪除 | 已刪除-1 |')));
  assert.ok(problems.some((p) => p.includes('孤兒.jpg') && p.includes('孤兒圖檔（位置：For Website/Image/人森事下）')));
  assert.ok(problems.some((p) => p.startsWith('索道 | 索道 | 資料夾是空的') && p.includes('資料夾「原林業文化展示館文物」')));
  assert.equal(problems.length, 5, problems.join('\n'));
});

test('JSON 欄位與 repo 現有 src/data/images.json 相同', () => {
  const old = JSON.parse(fs.readFileSync(`${REPO}/src/data/images.json`, 'utf8'));
  assert.deepEqual(Object.keys(json[0]).sort(), Object.keys(old[0]).sort());
});

test('推送：GET 帶 ref=master，PUT 到 master、沒有舊檔不帶 sha', () => {
  assert.equal(m0.calls[0].url, 'https://api.github.com/repos/tdis-design/zhudong/contents/src/data/images.json?ref=master');
  const body = JSON.parse(m0.calls[1].opt.payload);
  assert.equal(body.branch, 'master');
  assert.equal(body.sha, undefined);
  assert.equal(body.message, 'chore: update images.json (10 images)');
});

test('Token 前後的空白、換行、零寬字元會被去掉', () => {
  const m = makeContext({ token: '﻿ test-token ‍\n' });
  m.ctx.runSyncImagesWithUI();
  assert.equal(m.calls[0].opt.headers.Authorization, 'token test-token');
});

test('內容相同就不推送；內容不同 PUT 帶 sha', () => {
  const content = JSON.stringify(json, null, 2);
  const same = makeContext({ getCode: 200, getBody: JSON.stringify({ sha: 'abc', content: Buffer.from(content).toString('base64') }) });
  same.ctx.runSyncImagesWithUI();
  assert.equal(same.calls.length, 1);
  assert.ok(same.alerts[0][1].startsWith('資料無變動'));
  const diff = makeContext({ getCode: 200, getBody: JSON.stringify({ sha: 'abc', content: Buffer.from('[]').toString('base64') }), putCode: 200 });
  diff.ctx.runSyncImagesWithUI();
  assert.equal(JSON.parse(diff.calls[1].opt.payload).sha, 'abc');
});

test('推送錯誤：沒有 Token、401、PUT 403/409 都顯示「同步失敗」與中文說明', () => {
  for (const [opts, expect] of [
    [{ token: null }, '找不到 GITHUB_TOKEN'],
    [{ getCode: 401 }, 'HTTP 401：Token 失效'],
    [{ putCode: 403 }, 'HTTP 403：Token 沒有寫入權限'],
    [{ putCode: 409 }, 'HTTP 409'],
  ]) {
    const m = makeContext(opts);
    m.ctx.runSyncImagesWithUI();
    assert.equal(m.alerts[0][0], '同步失敗', JSON.stringify(opts));
    assert.ok(m.alerts[0][1].includes(expect), m.alerts[0][1]);
  }
});

test('讀取資料夾圖庫：新圖加列、已刪除的圖刪列、只放子資料夾的 Image 與 Archive 不建分頁', () => {
  const m = makeContext();
  m.ctx.runReadFolderLibraryWithUI();
  assert.equal(m.alerts[0][0], '讀取完成', m.alerts[0][1]);
  const names = m.ss.getSheets().map((s) => s.getName());
  assert.ok(!names.includes('IMAGE_Image') && !names.includes('IMAGE_Archive'), names.join(','));
  const lower = m.ss.getSheetByName('IMAGE_人森事下').rows.slice(1);
  assert.ok(!lower.some((r) => r[1] === '已刪除-1'));
  assert.ok(lower.some((r) => r[0] === '孤兒' && r[1] === '孤兒'));
  assert.ok(!lower.some((r) => r[1] === '說明'));                 // .md 不加列
  assert.ok(lower.some((r) => r[0] === 'A01-封面'.split('-')[0] && r[1] === 'A01-封面'));
  assert.ok(m.alerts[0][1].includes('處理 3 個資料夾'), m.alerts[0][1]);
});

console.log(results.join('\n'));
console.log(`\n${passed}/${results.length} passed`);
process.exit(passed === results.length ? 0 : 1);
