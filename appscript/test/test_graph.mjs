// appscript/Graph.gs 的離線測試：用模擬的 Apps Script 環境執行，不會連到 Google 或 GitHub。
// 測試資料取自竹東 graphdata 的真實列，另外加上各種錯誤情況。
// 用法（在 repo 根目錄執行）：node appscript/test/test_graph.mjs
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const REPO = process.argv[2] || fileURLToPath(new URL('../..', import.meta.url));
const gsCode = fs.readFileSync(`${REPO}/appscript/Graph.gs`, 'utf8');

let passed = 0;
const results = [];
function test(name, fn) {
  try { fn(); passed++; results.push(`PASS  ${name}`); }
  catch (e) { results.push(`FAIL  ${name}\n      ${e.message}`); }
}

// ---------- mock spreadsheet ----------
class Range {
  constructor(sheet, a1) { this.sheet = sheet; this.a1 = a1; }
  setBackground(c) { this.sheet.log.push(['bg', this.a1, c]); return this; }
  setValues(v) { this.sheet.written.push(...v); return this; }
  setValue(v) { this.sheet.written.push([v]); return this; }
  setFontWeight() { return this; } setFontColor() { return this; }
}
class Sheet {
  constructor(name, rows, maxCols = 26) { this.name = name; this.rows = rows; this.log = []; this.written = []; this.maxCols = maxCols; }
  getName() { return this.name; }
  getMaxColumns() { return this.maxCols; }
  getLastRow() { return this.rows.length; }
  getDataRange() { return { getValues: () => this.rows.map((r) => r.slice()) }; }
  getRange(a, b, c, d) { return new Range(this, typeof a === 'string' ? a : `${a},${b},${c},${d}`); }
  getRangeList(list) {
    for (const a1 of list) {  // 和 Apps Script 一樣：欄超出工作表就丟錯
      for (const m of a1.matchAll(/[A-Z]+/g)) {
        if (m[0].charCodeAt(0) - 64 > this.maxCols) throw new Error(`範圍座標超出工作表大小：${this.name}!${a1}`);
      }
    }
    return { setBackground: (c) => { list.forEach((a1) => this.log.push(['bg', a1, c])); } };
  }
  clear() { this.written = []; }
  setFrozenRows() {}
  bg(color) { return this.log.filter((l) => l[2] === color).map((l) => l[1]); }
}
class SS {
  constructor(sheets) { this.sheets = sheets; }
  getSheets() { return this.sheets; }
  getSheetByName(n) { return this.sheets.find((s) => s.name === n) || null; }
  insertSheet(n) { const s = new Sheet(n, []); this.sheets.push(s); return s; }
  toast() {}
}

const N = (id, g, info, sy = '', ey = '', lon = '', lat = '') => [id, g, info, sy, ey, lon, lat];
const L = (a, b, group, label, info = '') => [a, b, group, label, info];

function makeFixture() {
  return new SS([
    new Sheet('nodes_color', [
      ['node_Group', 'color'], ['核心人物', '#E63946'], ['地點', '#2A9D8F'], ['事件', '#E9C46A'],
      ['物/技術', '#83C5BE'], ['組織/社群', '#4CC9F0'], ['壞色碼', 'red'],
    ]),
    new Sheet('links_color', [
      ['link_group', 'color'], ['地點', '#E63946'], ['夫妻/人際', '#F4A261'], ['工具/技術/制度', '#F4A261'],
      ['事件', '#E63946'], ['權力/人際', '#457B9D'], ['組織/社群', '#2A9D8F'],
    ]),
    new Sheet('missing_node', [['來源表單', '行號', 'id', 'node_Group', 'info', 'start_year', 'end_year', 'Lon', 'Lat']]),
    new Sheet('nodes_人森事上', [
      ['id', 'node_Group', 'info', 'start_year', 'end_year', 'Lon', 'Lat'],
      N('陳鏡隆', '核心人物', '臺車工、集材工', 1929),
      N('鍾綢妹', '核心人物', '陳鏡隆妻子'),
      N('臺車', '物/技術', '運材工具'),
      N('觀霧', '地點', '工作居住林場', '', '', 121.12, 24.51),
      N('竹東林業展示館\r', '地點', '展示館', '', '', 24.73, 121.09),          // &#13; 殘留、經緯度填反
      N('葛樂禮颱風', '事件', '1963 年颱風', '民國52年'),                     // 年份是文字
      N('', '', ''),                                                         // 空白列
      N('唐振緒', '核心人物', '林產管理局首任局長', 1947, 1948),
    ]),
    // 部分主題分頁只有 A–E 欄、標題用空格（node group）
    new Sheet('nodes_保林重於造林', [
      ['id', 'node group', 'info', 'start year', 'end year'],
      ['唐振緒', '核心人物', '康乃爾大學水利工程學博士', 1911, 2003],         // 重複 id，年份不同
      ['魏道明', '行政', '戰後臺灣省政府主席', 1899, 1978],                    // 分類沒有顏色
      ['陳鏡隆', '地點', '分類衝突測試', '', ''],                              // 分類衝突
      ['沒有分類', '', '測試', '', ''],
    ], 5),                                                                  // 工作表只有 A～E 欄
    new Sheet('link_人森事上', [
      ['Node_A', 'Node_B', 'link_group', 'label', 'info'],
      L('陳鏡隆', '鍾綢妹', '夫妻/人際', '妻子負責伙食', '妻子，曾隨同在山區工作並負責伙食'),
      L('陳鏡隆', '臺車', '工具/技術/制度', '推臺車運木材', '早期擔任臺車工'),
      L('陳鏡隆', '臺車', '工具/技術/制度', '推臺車運木材', '早期擔任臺車工'),   // 重複
      L('陳鏡隆', '臺車', '工具/技術/制度', '另一個標籤', '早期擔任臺車工'),     // label 不同，不算重複
      L('陳鏡隆', '集材機', '工具/技術/ 制度', '操作集材機械', '將木材拉上林道'), // 分類有空格、缺節點
      L('陳鏡隆', '觀霧', '地點', '工作居住林場', '環境惡劣且寒冷'),
      L('', '', '', ''),
      L('只有一端', '', '事件', 'x'),
      L('竹東林業展示館', '觀霧', '未知分類', '位於', '測試換行殘留'),
      L('葛樂禮颱風', '腦寮', '事件', '', ''),                                  // 缺節點
    ]),
    new Sheet('link_保林重於造林', [
      ['node a', 'node b', 'link group', 'label', 'info'],
      L('魏道明', '唐振緒', '權力/人際', '委派接收', '魏道明派唐振緒接收前林務局'),
      L('唐振緒', '林產管理局', '', '首任局長', ''),                            // 沒有分類、缺節點
    ]),
    new Sheet('文獻資料庫', [['李久先、許秉翔（2010）'], ['史育禎（2006）']]),
    new Sheet('_nodes_停用', [['id'], ['不該被讀到']]),
  ]);
}

// ---------- mock services ----------
function makeContext({ token = 'test-token', getCode = 404, getBody = '', putCode = 201 } = {}) {
  const calls = [];
  const menu = [];
  const alerts = [];
  const ctx = {
    console: { log() {} },
    SpreadsheetApp: null,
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
      formatDate: () => '2026-11-27 12:00',
      Charset: { UTF_8: 'UTF-8' },
    },
  };
  const ui = {
    createMenu: (t) => { const m = { title: t, items: [], addItem(l, f) { this.items.push([l, f]); return this; }, addToUi() { menu.push(this); } }; return m; },
    alert: (t, msg) => alerts.push([t, msg]),
    ButtonSet: { OK: 'OK' },
  };
  vm.createContext(ctx);
  vm.runInContext(gsCode, ctx);
  return { ctx, calls, menu, alerts, ui };
}

function runButton(fnName, opts) {
  const m = makeContext(opts);
  const s2 = makeFixture();
  m.ctx.SpreadsheetApp = { getUi: () => m.ui, getActiveSpreadsheet: () => s2 };
  m.ctx[fnName]();
  return m;
}

// 照網站 GraphProvider.jsx 的清洗：id 轉字串、濾掉兩端不存在的連線
function websiteClean(data) {
  const nodes = data.nodes.map((n) => ({ ...n, id: String(n.id) }));
  const ids = new Set(nodes.map((n) => n.id));
  const links = data.links.filter((l) => ids.has(String(l.source)) && ids.has(String(l.target)));
  return { nodes, links, legend: Array.isArray(data.legend) ? data.legend : [] };
}

// ---------- tests ----------
const { ctx } = makeContext();
const ss = makeFixture();
const out = JSON.parse(JSON.stringify(ctx.processGraphData(ss)));  // 轉成本 realm 的物件
const nodes = out.result.nodes;
const links = out.result.links;
const byId = Object.fromEntries(nodes.map((n) => [n.id, n]));
const report = ss.getSheetByName('檢查報告').written.map((r) => r.join(' | '));

test('分頁分類：只讀 nodes_/node_/link_，略過顏色、missing、檢查報告、文獻、_ 開頭', () => {
  const k = (n) => ctx.sheetKind(n);
  assert.equal(k('nodes_人森事上'), 'node'); assert.equal(k('node_測試'), 'node');
  assert.equal(k('link_人森事上'), 'link'); assert.equal(k('Link_大寫'), 'link');
  for (const n of ['nodes_color', 'links_color', 'missing_node', '文獻資料庫', '_nodes_停用', '檢查報告', 'IMAGE_人森事上']) assert.equal(k(n), null, n);
});

test('links_color 不會被當成連線分頁、文獻資料庫與停用分頁不進輸出', () => {
  assert.ok(!nodes.some((n) => /^#/.test(n.id)));
  assert.ok(!byId['不該被讀到']); assert.ok(!byId['李久先、許秉翔（2010）']);
});

test('連線欄位：C=group、D=label、E=info 原樣輸出（竹東版欄位）', () => {
  const l = links.find((x) => x.target === '鍾綢妹');
  assert.deepEqual(l, {
    source: '陳鏡隆', target: '鍾綢妹', group: '夫妻/人際', label: '妻子負責伙食',
    info: '妻子，曾隨同在山區工作並負責伙食', color: '#F4A261',
  });
});

test('節點數：9 個實際節點 + 3 個缺漏（自動增加）', () => {
  assert.equal(out.summary.nodeCount, 9);
  assert.equal(out.summary.missingCount, 3);
  assert.deepEqual(nodes.filter((n) => n.group === '自動增加').map((n) => n.id).sort(), ['集材機', '腦寮', '林產管理局'].sort());
});

test('重複連線只保留一條（label 不同不算重複）；空白列與缺一端的列不輸出', () => {
  assert.equal(out.summary.duplicateLinkCount, 1);
  assert.equal(out.summary.linkCount, 9);
  assert.equal(links.filter((l) => l.source === '陳鏡隆' && l.target === '臺車').length, 2);
  assert.ok(!links.some((l) => l.source === '只有一端'));
  assert.ok(report.some((r) => r.includes('link_人森事上 | B9 | 連線少了一端')));
});

test('分類名稱去空白：「工具/技術/ 制度」=「工具/技術/制度」，且拿得到顏色', () => {
  const l = links.find((x) => x.target === '集材機');
  assert.equal(l.group, '工具/技術/制度'); assert.equal(l.color, '#F4A261');
});

test('連線分類沒有顏色或沒填 → 灰色並回報', () => {
  assert.equal(links.find((x) => x.source === '竹東林業展示館').color, '#999999');
  assert.ok(report.some((r) => r.includes('link_人森事上 | C10 | 連線分類「未知分類」在 links_color 沒有顏色')));
  assert.ok(report.some((r) => r.includes('link_保林重於造林 | C3 | 沒有填 link_group')));
});

test('年份：數字保留；文字 → 空並回報', () => {
  assert.equal(byId['陳鏡隆'].start_year, 1929);
  assert.equal(byId['葛樂禮颱風'].start_year, null);
  assert.ok(report.some((r) => r.includes('nodes_人森事上 | D7 | 年份不是數字：民國52年')));
});

test('經緯度：正常保留；填反自動對調並回報；沒填是 null', () => {
  assert.equal(byId['觀霧'].lon, 121.12); assert.equal(byId['觀霧'].lat, 24.51);
  assert.equal(byId['竹東林業展示館'].lon, 121.09); assert.equal(byId['竹東林業展示館'].lat, 24.73);
  assert.ok(report.some((r) => r.includes('nodes_人森事上 | F6 | 經緯度疑似填反')));
  assert.equal(byId['臺車'].lon, null);
});

test('id 尾端的 \\r（&#13;）會被清掉，連線能對上', () => {
  assert.ok(byId['竹東林業展示館']);
  assert.ok(links.some((l) => l.source === '竹東林業展示館' && l.target === '觀霧'));
});

test('同一個 id 出現在兩個主題：保留第一次的年份，說明合併', () => {
  assert.equal(byId['唐振緒'].start_year, 1947); assert.equal(byId['唐振緒'].end_year, 1948);
  assert.ok(byId['唐振緒'].info.includes('林產管理局首任局長') && byId['唐振緒'].info.includes('康乃爾'));
  assert.equal(byId['唐振緒'].sourceSheet, 'nodes_人森事上');
});

test('分類衝突：陳鏡隆兩列都標紅，保留第一次的分類', () => {
  assert.deepEqual(ss.getSheetByName('nodes_人森事上').bg('#ffcdd2'), ['B2']);
  assert.deepEqual(ss.getSheetByName('nodes_保林重於造林').bg('#ffcdd2'), ['B4']);
  assert.equal(byId['陳鏡隆'].group, '核心人物');
  assert.equal(out.summary.conflictCount, 2);
});

test('缺漏節點：連線分頁對應儲存格標黃，missing_node 有清單', () => {
  const y = ss.getSheetByName('link_人森事上').bg('#fff59d');
  for (const c of ['B6', 'B11']) assert.ok(y.includes(c), c);
  assert.ok(ss.getSheetByName('link_保林重於造林').bg('#fff59d').includes('B3'));
  const ms = ss.getSheetByName('missing_node').written.map((r) => r[2]);
  for (const id of ['集材機', '腦寮', '林產管理局']) assert.ok(ms.includes(id), id);
});

test('節點分類沒有顏色、沒填 → 標橘並回報；色碼格式錯只回報、不改顏色表底色', () => {
  assert.ok(report.some((r) => r.includes('nodes_保林重於造林 | B3 | 節點分類「行政」在 nodes_color 沒有顏色')));
  assert.ok(report.some((r) => r.includes('nodes_保林重於造林 | B5 | 沒有填 node_Group')));
  assert.ok(report.some((r) => r.includes('nodes_color | B7 | 色碼格式不對')));
  assert.equal(ss.getSheetByName('nodes_color').log.length, 0);
  assert.equal(out.summary.warningCount, 8, report.join('\n'));
});

test('圖例：nodes_color 每一列都在，色碼錯的顯示灰色', () => {
  assert.equal(out.result.legend.length, 6);
  assert.deepEqual(out.result.legend.at(-1), { label: '壞色碼', color: '#CCCCCC' });
});

test('只清程式會標記的欄（不動使用者自己在其他欄的顏色）', () => {
  const cleared = ss.getSheetByName('nodes_人森事上').log.filter((l) => l[2] === null).map((l) => l[1]);
  assert.deepEqual(cleared, ['B2:B', 'D2:F']);
  const clearedL = ss.getSheetByName('link_人森事上').log.filter((l) => l[2] === null).map((l) => l[1]);
  assert.deepEqual(clearedL, ['A2:C']);
  const narrow = ss.getSheetByName('nodes_保林重於造林').log.filter((l) => l[2] === null).map((l) => l[1]);
  assert.deepEqual(narrow, ['B2:B', 'D2:E']);  // 只有 A～E 欄的分頁不會因為清 F 欄而出錯
});

test('重跑一次結果相同（不會因為上次輸出的 missing_node / 檢查報告而改變）', () => {
  const again = JSON.parse(JSON.stringify(ctx.processGraphData(ss)));
  assert.deepEqual(again.summary, out.summary);
  assert.equal(JSON.stringify(again.result), JSON.stringify(out.result));
});

test('網站清洗（GraphProvider.jsx）：所有連線兩端都存在，一條都不會被濾掉', () => {
  const g = websiteClean(JSON.parse(JSON.stringify(out.result)));
  assert.equal(g.links.length, links.length);
  assert.equal(g.nodes.length, 12);
});

test('與 repo 現有 src/data/graph.json 欄位相容', () => {
  const old = JSON.parse(fs.readFileSync(`${REPO}/src/data/graph.json`, 'utf8'));
  assert.deepEqual(Object.keys(out.result).sort(), Object.keys(old).sort());
  assert.deepEqual(Object.keys(links[0]).sort(), Object.keys(old.links[0]).sort());
  const oldNodeKeys = new Set(old.nodes.flatMap((n) => Object.keys(n)));
  for (const n of nodes) for (const k of Object.keys(n)) assert.ok(oldNodeKeys.has(k), k);
  for (const k of ['id', 'group', 'info', 'start_year', 'end_year', 'lon', 'lat', 'col']) assert.ok(k in nodes[0], k);
  assert.deepEqual(Object.keys(out.result.legend[0]).sort(), Object.keys(old.legend[0]).sort());
});

test('選單：onOpen 建立「圖譜工具」兩個按鈕，對應的函式存在', () => {
  const m = makeContext();
  m.ctx.SpreadsheetApp = { getUi: () => m.ui };
  m.ctx.onOpen();
  assert.equal(m.menu[0].title, '圖譜工具');
  assert.deepEqual(m.menu[0].items.map((i) => i[1]), ['runGraphCheckWithUI', 'runGraphSyncWithUI']);
  for (const [, fn] of m.menu[0].items) assert.equal(typeof m.ctx[fn], 'function');
});

test('「檢查資料」按鈕：不呼叫 GitHub，跳出摘要', () => {
  const m = runButton('runGraphCheckWithUI');
  assert.equal(m.calls.length, 0);
  assert.equal(m.alerts[0][0], '檢查完成');
  assert.ok(m.alerts[0][1].includes('節點：9，連線：9'));
});

test('推送（第一次，檔案不存在）：GET 帶 ref=master，PUT 到 master，訊息含數量，內容正確', () => {
  const m = runButton('runGraphSyncWithUI', { getCode: 404 });
  assert.equal(m.alerts[0][0], '同步完成', m.alerts[0][1]);
  assert.equal(m.calls[0].url, 'https://api.github.com/repos/tdis-design/zhudong/contents/src/data/graph.json?ref=master');
  const put = m.calls[1];
  assert.equal(put.opt.method, 'put');
  assert.equal(put.url, 'https://api.github.com/repos/tdis-design/zhudong/contents/src/data/graph.json');
  const body = JSON.parse(put.opt.payload);
  assert.equal(body.branch, 'master');
  assert.equal(body.sha, undefined);
  assert.equal(body.message, 'chore: update graph.json [2026-11-27 12:00] (9 nodes, 9 links)');
  const pushed = JSON.parse(Buffer.from(body.content, 'base64').toString('utf8'));
  assert.equal(pushed.nodes.length, 12);
  assert.equal(put.opt.headers.Authorization, 'token test-token');
});

test('Token 前後的空白、換行、零寬字元會被去掉', () => {
  const m = runButton('runGraphSyncWithUI', { token: ' ​test-token\r\n﻿' });
  assert.equal(m.calls[0].opt.headers.Authorization, 'token test-token');
});

test('推送（檔案已存在且內容相同）：跳過，不呼叫 PUT', () => {
  const probe = makeContext();
  const content = JSON.stringify(probe.ctx.processGraphData(makeFixture()).result, null, 2);
  const m = runButton('runGraphSyncWithUI', { getCode: 200, getBody: JSON.stringify({ sha: 'abc', content: Buffer.from(content).toString('base64') }) });
  assert.equal(m.calls.length, 1);
  assert.ok(m.alerts[0][1].startsWith('資料無變動'));
});

test('推送（檔案已存在、內容不同）：PUT 帶 sha', () => {
  const m = runButton('runGraphSyncWithUI', { getCode: 200, getBody: JSON.stringify({ sha: 'abc', content: Buffer.from('{}').toString('base64') }), putCode: 200 });
  assert.equal(JSON.parse(m.calls[1].opt.payload).sha, 'abc');
  assert.ok(m.alerts[0][1].includes('推送成功（HTTP 200）'));
});

test('推送錯誤：沒有 Token、401、PUT 403/409 都顯示「同步失敗」與中文說明', () => {
  for (const [opts, expect] of [
    [{ token: null }, '找不到 GITHUB_TOKEN'],
    [{ token: '  \n' }, '找不到 GITHUB_TOKEN'],
    [{ getCode: 401 }, 'HTTP 401：Token 失效'],
    [{ getCode: 404, putCode: 403 }, 'HTTP 403：Token 沒有寫入權限'],
    [{ getCode: 404, putCode: 409 }, 'HTTP 409'],
  ]) {
    const m = runButton('runGraphSyncWithUI', opts);
    assert.equal(m.alerts[0][0], '同步失敗', JSON.stringify(opts));
    assert.ok(m.alerts[0][1].includes(expect), m.alerts[0][1]);
  }
});

console.log(results.join('\n'));
console.log(`\n${passed}/${results.length} passed`);
process.exit(passed === results.length ? 0 : 1);
