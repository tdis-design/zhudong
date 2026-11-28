/**
 * Image.gs — 圖片資料同步：Sheets IMAGE_ → Drive 比對 → GitHub images.json
 *
 *   runSyncImagesWithUI() : 按鈕用，跑同步並顯示結果
 *   syncImagesToGitHub()  : 核心
 *
 * 資料分頁（本試算表自有，不依賴 Graph 的 nodes_）：
 *   分頁名（小寫）開頭為 image_，欄位順序：
 *     A=node_id（輸出用）  B=file_name（圖檔名，不含副檔名）  C=info  D=website_sync_info
 *   讀 B（檔名）、A（node_id 輸出）、C（info）；D 為輸出參考欄，不影響比對。
 *
 * 邏輯：
 *   1. 只處理分頁名（小寫）開頭為 image_ 的資料分頁
 *   2. 每列 B 欄的 file_name 先找「圖檔名（去掉副檔名）完全相同」的圖；
 *      完全找不到才當前綴，配「file_name_…」或「file_name-…」的圖（一列可對應多張）。
 *      所以「陳溪洲-1」不會再配到「陳溪洲-10」，「索道」不會配到「索道運輸」。
 *   3. 遞迴掃 Drive 資料夾（含所有子層，只算圖片檔）；分頁 IMAGE_X 只配資料夾 X 裡的圖，
 *      找不到同名資料夾的分頁才配全部資料夾
 *   4. 沒被任何一列配對到的圖檔 = 孤兒，寫進 missing_img 分頁
 *   5. JSON 內容有變動才推送到 GitHub
 *
 * 選單：開啟試算表自動出現「圖片同步」選單。
 *   本專案綁定「圖片試算表」，與 Graph.gs（圖譜試算表）完全獨立，
 *   各自有自己的簡單觸發器 onOpen，互不相連。
 * Token 設定：見 TOKEN_設定說明.md。操作：見雲端硬碟 For Website 的使用說明 PDF
 */

const SYNC_CONFIG = {
  IMAGE_FOLDER_ID: '1oya0SekgD_GgG7ONzfQ7rd-jcZxoIX66',
  REPO_OWNER: 'tdis-design',
  REPO_NAME: 'zhudong',
  BRANCH: 'master',
  FILE_PATH: 'src/data/images.json',
  MISSING_SHEET: 'missing_img'
};

// ===== 選單：簡單觸發器，開啟試算表自動建立「圖片同步」=====
function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('圖片同步')
    .addItem('01 讀取資料夾圖庫', 'runReadFolderLibraryWithUI')
    .addItem('02 更新至網站資料庫', 'runSyncImagesWithUI')
    .addToUi();
}

// ===== 按鈕：toast + 結果視窗 =====
function runSyncImagesWithUI() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const ui = SpreadsheetApp.getUi();
  try {
    ss.toast('同步中，請稍候…', '圖片同步', 30);
    const result = syncImagesToGitHub();
    ss.toast('完成', '圖片同步', 3);
    ui.alert('同步完成', result, ui.ButtonSet.OK);
  } catch (e) {
    ss.toast('失敗', '圖片同步', 3);
    ui.alert('同步失敗', e.message, ui.ButtonSet.OK);
  }
}

// ===== 按鈕：讀取資料夾圖庫 =====
function runReadFolderLibraryWithUI() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const ui = SpreadsheetApp.getUi();
  try {
    ss.toast('讀取中，請稍候…', '讀取資料夾圖庫', 30);
    const result = readFolderLibrary();
    ss.toast('完成', '讀取資料夾圖庫', 3);
    ui.alert('讀取完成', result, ui.ButtonSet.OK);
  } catch (e) {
    ss.toast('失敗', '讀取資料夾圖庫', 3);
    ui.alert('讀取失敗', e.message, ui.ButtonSet.OK);
  }
}

/**
 * 讀取資料夾圖庫：
 *   1. 掃 IMAGE_FOLDER_ID 下每個第一層資料夾
 *   2. 每個資料夾 → 一個分頁 IMAGE_{folder_name}（不存在則建立）
 *   3. 蒐集該資料夾「直接層」檔名（不含子資料夾），去副檔名後填入 B 欄 file_name
 *      - 該檔名已在分頁中 → 跳過（保留原本 A/C/D 欄）
 *      - 分頁沒有的 → 新增列
 *      - 分頁有 file_name 但資料夾已無此檔 → 刪除該列
 *   每個資料夾（含巢狀各層）都各自對應一個分頁：
 *     IMAGE_FOLDER_ID > subfolder1 > subfolder2
 *     → 分頁 IMAGE_subfolder1、IMAGE_subfolder2
 */
function readFolderLibrary() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const root = DriveApp.getFolderById(SYNC_CONFIG.IMAGE_FOLDER_ID);

  // 蒐集所有資料夾（含各巢狀層）
  const allFolders = [];
  collectFolders(root, allFolders);

  const summary = [];
  let folderCount = 0;
  allFolders.forEach(folder => {
    folderCount++;
    const folderName = folder.getName();
    const sheetName = 'IMAGE_' + folderName;

    // 直接層圖檔名（只算圖片），去副檔名、去重
    const rawNames = [];
    const files = folder.getFiles();
    while (files.hasNext()) {
      const file = files.next();
      if (isImageFile(file)) rawNames.push(stripExt(file.getName()));
    }
    const seen = {};
    const names = [];
    rawNames.forEach(n => { if (!seen[n]) { seen[n] = true; names.push(n); } });
    const folderSet = seen;

    // 取得或建立分頁（資料夾裡沒有圖、也還沒有分頁的，例如 Image 這種只放子資料夾的，不建分頁）
    let sheet = ss.getSheetByName(sheetName);
    if (!sheet && names.length === 0) {
      folderCount--;
      return;
    }
    if (!sheet) {
      sheet = ss.insertSheet(sheetName);
      sheet.getRange(1, 1, 1, 4)
        .setValues([['node_id', 'file_name', 'info', 'website_sync_info']])
        .setFontWeight('bold').setBackground('#EFEFEF');
      sheet.setFrozenRows(1);
    }

    // 既有列（從第 2 列起）
    const lastRow = sheet.getLastRow();
    const data = lastRow > 1 ? sheet.getRange(2, 1, lastRow - 1, 4).getValues() : [];

    // 由下往上刪：file_name 非空且資料夾已無此檔
    const existingSet = {};
    let deleted = 0;
    for (let i = data.length - 1; i >= 0; i--) {
      const fn = data[i][1] ? data[i][1].toString().trim() : '';
      if (fn === '') continue;                 // 空白 file_name 列保留
      if (!folderSet[fn]) {
        sheet.deleteRow(i + 2);
        deleted++;
      } else {
        existingSet[fn] = true;
      }
    }

    // 新增：資料夾有、分頁沒有的檔名
    const toAdd = names.filter(n => !existingSet[n]);
    if (toAdd.length > 0) {
      const startRow = sheet.getLastRow() + 1;
      const rows = toAdd.map(n => [n.split('-')[0], n, '', '']);
      sheet.getRange(startRow, 1, rows.length, 4).setValues(rows);
    }

    summary.push(sheetName + '：+' + toAdd.length + ' / -' + deleted + '（共 ' + names.length + ' 檔）');
  });

  if (folderCount === 0) {
    return '根資料夾下沒有任何子資料夾。';
  }
  return '處理 ' + folderCount + ' 個資料夾：\n' + summary.join('\n');
}

// ===== 遞迴蒐集所有資料夾（含各巢狀層，不含 root 自身；跳過 Archive 整個子樹）=====
const SKIP_FOLDERS = { 'Archive': true };
function collectFolders(folder, out) {
  const subs = folder.getFolders();
  while (subs.hasNext()) {
    const sub = subs.next();
    if (SKIP_FOLDERS[sub.getName()]) continue;   // Archive 不做分頁、不遞迴
    out.push(sub);
    collectFolders(sub, out);
  }
}

// ===== 去副檔名（移除最後一個 .ext）=====
function stripExt(name) {
  return name.replace(/\.[^.\/]+$/, '');
}

// ===== 只算圖片檔（試算表、文件、.md、.json 等不算）=====
function isImageFile(file) {
  return String(file.getMimeType() || '').indexOf('image/') === 0;
}

// ===== 讀 Token，去掉複製貼上時多出的空白、換行或零寬字元（否則 UrlFetchApp 會回「無法開啟網址」）=====
function readToken() {
  const token = (PropertiesService.getScriptProperties().getProperty('GITHUB_TOKEN') || '')
    .replace(/[\s​-‍﻿]/g, '');
  if (!token) {
    throw new Error('找不到 GITHUB_TOKEN。請至「專案設定 → 指令碼屬性」新增。詳見 TOKEN_設定說明.md');
  }
  return token;
}

// ===== 主程式 =====
function syncImagesToGitHub() {
  const GITHUB_TOKEN = readToken();

  const ss = SpreadsheetApp.getActiveSpreadsheet();

  // 1. 掃 Drive 全子層，取所有圖檔 { name, stem, id, path, folder }
  const allImages = [];
  const folderNames = {};  // 掃過的資料夾名稱（含沒有圖的資料夾）
  collectImages(DriveApp.getFolderById(SYNC_CONFIG.IMAGE_FOLDER_ID), '', allImages, folderNames);

  // 2. 走訪 image_ 分頁，B 欄 file_name 先比完整檔名（去副檔名），沒有才當前綴
  const finalJson = [];
  const matchedIds = {};   // 已被任何一列配對到的圖檔 id
  const outputIds = {};    // 已寫進 JSON 的 img_id（同一張圖只輸出一次）
  const problems = [];     // 有問題的項目 { node_id, file_name, info, website_sync_info }
  const nameCount = {};    // 圖檔名出現次數（判重複用）

  allImages.forEach(img => { nameCount[img.name] = (nameCount[img.name] || 0) + 1; });

  // 先收集所有列：{ sheetName, ownFolder, scoped, nodeId, fileName, info }
  const entries = [];
  ss.getSheets().forEach(sheet => {
    const sheetName = sheet.getName();
    const lower = sheetName.toLowerCase();
    if (!lower.startsWith('image_')) return;                  // 只處理 image_ 資料分頁
    if (sheet.getLastRow() <= 1) return;

    // 分頁 IMAGE_X 只配資料夾 X 的圖；沒有同名資料夾（手動建的分頁）才配全部
    const ownFolder = sheetName.slice('image_'.length);
    const scoped = folderNames[ownFolder] === true;

    sheet.getDataRange().getValues().slice(1).forEach(row => {
      const fileName = row[1] ? row[1].toString().trim() : '';  // B 欄 = file_name（圖檔名）
      if (!fileName) return;
      entries.push({
        sheetName: sheetName,
        ownFolder: ownFolder,
        scoped: scoped,
        nodeId: row[0] ? row[0].toString().trim() : '',          // A 欄 = node_id（輸出用）
        fileName: fileName,
        info: row[2] || ''                                        // C 欄 = info
      });
    });
  });

  const inScope = (e, img) => !e.scoped || img.folder === e.ownFolder;
  const output = (e, img) => {
    matchedIds[img.id] = true;
    if (outputIds[img.id]) return;                          // 同一張圖被兩列配到，只輸出一次
    outputIds[img.id] = true;

    // 手動分頁（沒有同名資料夾）配到不同資料夾的同名圖 → 可能不是同一張，提醒改名
    if (!e.scoped && nameCount[img.name] > 1) {
      problems.push({
        node_id: e.nodeId,
        file_name: img.name,
        info: e.info,
        website_sync_info: '重複檔名（位置：' + img.path + '），不同資料夾有同名圖，這一列會配到每一張，請改名'
      });
    }

    finalJson.push({
      img_id: img.id,
      node_id: e.nodeId,
      file_name: img.name,
      info: e.info,
      sheet_source: e.sheetName
    });
  };

  // 第一輪：檔名完全相同（「陳溪洲-1」只配「陳溪洲-1.jpg」，不會配到「陳溪洲-10.jpg」）
  const exactHit = entries.map(e => {
    let hit = 0;
    allImages.forEach(img => {
      if (img.stem === e.fileName && inScope(e, img)) { hit++; output(e, img); }
    });
    return hit;
  });

  // 第二輪：沒有完全相同檔名的列，才當前綴用（「A01」配「A01_1」「A01-封面」，前綴後面要接 _ 或 -）
  entries.forEach((e, i) => {
    if (exactHit[i] > 0) return;
    let hit = 0;
    allImages.forEach(img => {
      const next = img.stem.charAt(e.fileName.length);
      if (img.stem.indexOf(e.fileName) === 0 && (next === '_' || next === '-') && inScope(e, img)) {
        hit++;
        output(e, img);
      }
    });
    if (hit === 0) {
      problems.push({
        node_id: e.nodeId,
        file_name: e.fileName,
        info: e.info,
        website_sync_info: '找不到圖檔：' + (e.scoped ? '資料夾「' + e.ownFolder + '」' : '雲端硬碟') +
          '沒有檔名為「' + e.fileName + '」或「' + e.fileName + '_…」「' + e.fileName + '-…」的圖（這一列網站不會有圖）'
      });
    }
  });

  // 3. 孤兒圖檔（雲端硬碟有、沒被任何一列配對）
  allImages.forEach(img => {
    if (!matchedIds[img.id]) {
      problems.push({
        node_id: '',
        file_name: img.name,
        info: '',
        website_sync_info: '孤兒圖檔（位置：' + img.path + '）：沒有任何一列的 file_name 是這個檔名，不會上網站'
      });
    }
  });

  writeMissingImgSheet(ss, problems);

  if (finalJson.length === 0) {
    return '警告：JSON 為空，停止推送。請檢查 image_ 分頁的 file_name 是否與圖檔名一致。\n問題項目：' + problems.length + ' 筆（已寫入 ' + SYNC_CONFIG.MISSING_SHEET + '）';
  }

  // 4. 推 GitHub（有變動才推）
  const pushMsg = pushImagesToGitHub(GITHUB_TOKEN, finalJson);
  return pushMsg + '\nJSON：' + finalJson.length + ' 筆，問題項目：' + problems.length + ' 筆（已寫入 ' + SYNC_CONFIG.MISSING_SHEET + '）';
}

// ===== 遞迴蒐集圖檔（只算圖片）：名稱 / 去副檔名 / ID / Drive 路徑 / 所在資料夾 =====
function collectImages(folder, path, out, folderNames) {
  const folderName = folder.getName();
  const here = path ? path + '/' + folderName : folderName;
  if (folderNames) folderNames[folderName] = true;
  const files = folder.getFiles();
  while (files.hasNext()) {
    const file = files.next();
    if (!isImageFile(file)) continue;
    const name = file.getName();
    out.push({ name: name, stem: stripExt(name), id: file.getId(), path: here, folder: folderName });
  }
  const subs = folder.getFolders();
  while (subs.hasNext()) {
    const sub = subs.next();
    if (SKIP_FOLDERS[sub.getName()]) continue;   // Archive 不算
    collectImages(sub, here, out, folderNames);
  }
}

// ===== 問題項目寫進 missing_img：node_id / file_name / info / website_sync_info =====
function writeMissingImgSheet(ss, problems) {
  let sheet = ss.getSheetByName(SYNC_CONFIG.MISSING_SHEET);
  if (!sheet) sheet = ss.insertSheet(SYNC_CONFIG.MISSING_SHEET);
  sheet.clear();

  const header = ['node_id', 'file_name', 'info', 'website_sync_info'];
  sheet.getRange(1, 1, 1, 4).setValues([header]).setFontWeight('bold').setBackground('#EFEFEF');
  sheet.setFrozenRows(1);

  if (problems.length > 0) {
    const rows = problems.map(p => [p.node_id, p.file_name, p.info, p.website_sync_info]);
    sheet.getRange(2, 1, rows.length, 4).setValues(rows);
  } else {
    sheet.getRange(2, 1).setValue('目前沒有問題圖片 (All clean)').setFontColor('green');
  }
}

// ===== GitHub：比對舊內容，有變動才 PUT =====
function pushImagesToGitHub(token, jsonArr) {
  const url = `https://api.github.com/repos/${SYNC_CONFIG.REPO_OWNER}/${SYNC_CONFIG.REPO_NAME}/contents/${SYNC_CONFIG.FILE_PATH}`;

  const headers = { 'Authorization': 'token ' + token, 'Accept': 'application/vnd.github+json' };

  let sha = '';
  let oldContent = '';
  const getRes = UrlFetchApp.fetch(url + '?ref=' + SYNC_CONFIG.BRANCH, {
    method: 'get',
    headers: headers,
    muteHttpExceptions: true
  });
  const getCode = getRes.getResponseCode();
  if (getCode === 200) {
    const gitData = JSON.parse(getRes.getContentText());
    sha = gitData.sha;
    oldContent = Utilities.newBlob(Utilities.base64Decode(gitData.content)).getDataAsString();
  } else if (getCode !== 404) {
    throw new Error(explainHttpError(getCode, getRes.getContentText()));
  }

  const newContent = JSON.stringify(jsonArr, null, 2);
  if (oldContent === newContent) {
    return '資料無變動，跳過推送。';
  }

  const payload = {
    message: 'chore: update images.json (' + jsonArr.length + ' images)',
    content: Utilities.base64Encode(newContent, Utilities.Charset.UTF_8),
    branch: SYNC_CONFIG.BRANCH
  };
  if (sha) payload.sha = sha;

  const putRes = UrlFetchApp.fetch(url, {
    method: 'put',
    headers: headers,
    contentType: 'application/json',
    payload: JSON.stringify(payload),
    muteHttpExceptions: true
  });
  const putCode = putRes.getResponseCode();
  if (putCode !== 200 && putCode !== 201) {
    throw new Error(explainHttpError(putCode, putRes.getContentText()));
  }
  return '推送成功（HTTP ' + putCode + '）。約 5 分鐘後網站更新。';
}

function explainHttpError(code, body) {
  const hints = {
    401: 'Token 失效或打錯，請管理者重新產生 Token。',
    403: 'Token 沒有寫入權限（Contents 要設 Read and write），或 GitHub 暫時限制存取。',
    404: '找不到 GitHub 專案，請檢查 SYNC_CONFIG 的 REPO_OWNER / REPO_NAME，或 Token 沒有這個專案的權限。',
    409: '網站資料剛被其他人更新，請再按一次推送。',
    422: 'GitHub 拒絕這次更新，請截圖給管理者。'
  };
  return 'GitHub 回應 HTTP ' + code + '：' + (hints[code] || '未知錯誤，請截圖給管理者。') +
    '\n' + String(body || '').slice(0, 200);
}
