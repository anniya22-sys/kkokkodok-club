/**
 * 콘텐츠 비서 — 기록 저장용 Apps Script (4주차)
 * 구글 시트에 붙어서 동작합니다. 수정하지 않고 그대로 사용하세요.
 * (꼬꼬독 추가: '일정' 시트 — 관리 페이지에서 다음 모임 등록, 첫 화면에 표시)
 * (꼬꼬독 추가: '이야기' 시트 — 공개 페이지에서 누구나 글쓰기, 관리 페이지에서 삭제)
 *
 * 시트 메뉴 '콘텐츠 비서'
 *   ① 처음 설정          : '콘텐츠' 시트 만들기 + 관리 비밀번호 정하기
 *   ② 관리 비밀번호 바꾸기
 *   Gemini 키 넣기 (선택)
 */

const SHEET_NAME = '콘텐츠';
const HEADERS = ['ID', '제안일', '주제', '독자 질문', '선정 이유', '상태', '초안', '출처', '쓰레드 글',
  '작성 승인일', '공개 승인일', '원문 주소', '발행 완료일'];
const KEYS = ['id', 'proposedAt', 'topic', 'question', 'reason', 'status', 'draft', 'sources', 'threads',
  'writeApprovedAt', 'publishApprovedAt', 'url', 'publishedAt'];
const S = { PROPOSED: '제안', WRITE_OK: '작성 승인', DRAFT: '초안', PUBLISH_OK: '공개 승인', DONE: '발행 완료', HOLD: '보류' };
const GEMINI_MODEL_DEFAULT = 'gemini-2.5-flash';
const LINK_MARK = '[원문 링크]';
const MEETING_SHEET = '일정';
const MEETING_HEADERS = ['등록일', '날짜', '시간', '장소', '책 제목', '지은이', '발제자', '안내'];
const MEETING_KEYS = ['savedAt', 'date', 'time', 'place', 'book', 'author', 'presenter', 'note'];
const STORY_SHEET = '이야기';
const STORY_HEADERS = ['ID', '작성일', '이름', '제목', '내용', '상태', '글 비밀번호(암호화)', '수정일'];
const STORY_KEYS = ['id', 'createdAt', 'name', 'title', 'body', 'status', 'pinHash', 'updatedAt'];
const STORY_PIN = { min: 4, max: 20 };
const STORY_PIN_TRIES = 5; // 글 비밀번호를 10분 동안 틀릴 수 있는 횟수
const STORY_LIMIT = { name: 20, title: 60, body: 2000 };
const STORY_PER_MINUTE = 5; // 1분에 올릴 수 있는 글 수 (도배 막기)
const PHOTO_SHEET = '사진';
const PHOTO_HEADERS = ['ID', '등록일', '이름', '설명', '파일 ID', '상태', '사진 비밀번호(암호화)', '수정일'];
const PHOTO_KEYS = ['id', 'createdAt', 'name', 'caption', 'fileId', 'status', 'pinHash', 'updatedAt'];
const PHOTO_LIMIT = { name: 20, caption: 100, bytes: 4 * 1024 * 1024 };
const PHOTO_PER_10MIN = 20; // 10분에 올릴 수 있는 사진 수 (도배 막기)
const PHOTO_FOLDER_NAME = '꼬꼬독 모임 사진';
const READ_SHEET = '읽은 책';
const READ_HEADERS = ['ID', '등록일', '책 제목', '지은이', '출판사', '읽은 달', '등록한 사람', '상태', '수정일'];
const READ_KEYS = ['id', 'createdAt', 'title', 'author', 'publisher', 'readMonth', 'by', 'status', 'updatedAt'];
const READ_LIMIT = { title: 80, author: 60, publisher: 40, by: 20 };
const READ_PER_MINUTE = 10; // 1분에 등록할 수 있는 책 수 (도배 막기)

/* ---------- 시트 메뉴 ---------- */
function onOpen() {
  SpreadsheetApp.getUi().createMenu('콘텐츠 비서')
    .addItem('① 처음 설정', 'setup')
    .addItem('② 관리 비밀번호 바꾸기', 'setPassword')
    .addItem('③ 사진 기능 켜기', 'setupPhotos')
    .addSeparator()
    .addItem('Gemini 키 넣기 (선택)', 'setGeminiKey')
    .addToUi();
}

function setup() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(SHEET_NAME);
  if (!sh) sh = ss.insertSheet(SHEET_NAME, 0);
  if (sh.getLastRow() === 0) {
    sh.appendRow(HEADERS);
    sh.setFrozenRows(1);
    sh.getRange(1, 1, 1, HEADERS.length).setFontWeight('bold');
  }
  PropertiesService.getScriptProperties().setProperty('SHEET_ID', ss.getId());
  setPassword();
}

function setPassword() {
  const ui = SpreadsheetApp.getUi();
  const res = ui.prompt('관리 비밀번호', '관리 페이지에서 쓸 새 비밀번호를 입력하세요. (4자 이상, 다른 곳에서 쓰지 않는 것)', ui.ButtonSet.OK_CANCEL);
  if (res.getSelectedButton() !== ui.Button.OK) return;
  const code = res.getResponseText().trim();
  if (code.length < 4) { ui.alert('4자 이상으로 다시 입력해 주세요.'); return; }
  PropertiesService.getScriptProperties().setProperty('ADMIN_CODE', code);
  ui.alert('저장했습니다. 이제 [배포 → 새 배포 → 웹 앱]으로 배포하세요.');
}

function setGeminiKey() {
  const ui = SpreadsheetApp.getUi();
  const res = ui.prompt('Gemini 키', 'Google AI Studio에서 받은 키를 붙여 넣으세요.', ui.ButtonSet.OK_CANCEL);
  if (res.getSelectedButton() !== ui.Button.OK) return;
  const key = res.getResponseText().trim();
  if (!key) return;
  PropertiesService.getScriptProperties().setProperty('GEMINI_KEY', key);
  ui.alert('Gemini 키를 저장했습니다.');
}

/* ---------- 웹 요청 ---------- */
function doGet(e) {
  const action = (e && e.parameter && e.parameter.action) || 'ping';
  try {
    if (action === 'ping') return out({ ok: true, message: '연결 성공' });
    if (action === 'public') {
      const posts = readAll()
        .filter(r => r.status === S.DONE && r.url)
        .map(r => ({ id: r.id, topic: r.topic, url: r.url, publishedAt: r.publishedAt }))
        .reverse();
      return out({ ok: true, posts: posts });
    }
    if (action === 'meeting') return out({ ok: true, meeting: nextMeeting() });
    if (action === 'stories') return out({ ok: true, stories: readStories(false) });
    if (action === 'photos') return out({ ok: true, photos: readPhotos(false) });
    if (action === 'readbooks') return out({ ok: true, books: readReadBooks(false) });
    return out({ ok: false, error: '알 수 없는 요청' });
  } catch (err) {
    return out({ ok: false, error: String(err) });
  }
}

function doPost(e) {
  let body = {};
  try { body = JSON.parse(e.postData.contents || '{}'); } catch (err) { return out({ ok: false, error: '요청 형식 오류' }); }

  // 누구나 쓸 수 있는 요청: 모임 이야기 글쓰기 (비밀번호 필요 없음)
  if (body.action === 'addStory' || body.action === 'editStory') {
    const lock = LockService.getScriptLock();
    lock.waitLock(20000);
    try { return out(body.action === 'addStory' ? addStory(body) : editStory(body, false)); }
    catch (err) { return out({ ok: false, error: String(err) }); }
    finally { lock.releaseLock(); }
  }
  // 누구나 쓸 수 있는 요청: 모임 사진 올리기
  // 누구나 쓸 수 있는 요청: 읽은 책 등록
  if (body.action === 'addReadBook') {
    const lock = LockService.getScriptLock();
    lock.waitLock(20000);
    try { return out(addReadBook(body)); }
    catch (err) { return out({ ok: false, error: String(err) }); }
    finally { lock.releaseLock(); }
  }
  if (body.action === 'addPhoto' || body.action === 'editPhoto') {
    const lock = LockService.getScriptLock();
    lock.waitLock(30000);
    try { return out(body.action === 'addPhoto' ? addPhoto(body) : editPhoto(body, false)); }
    catch (err) { return out({ ok: false, error: String(err) }); }
    finally { lock.releaseLock(); }
  }

  const saved = PropertiesService.getScriptProperties().getProperty('ADMIN_CODE');
  if (!saved || body.code !== saved) return out({ ok: false, error: '비밀번호가 맞지 않습니다' });

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    switch (body.action) {
      case 'check': return out({ ok: true });
      case 'list': return out({ ok: true, items: readAll() });
      case 'setStatus': return out(setStatus(body.id, body.status));
      case 'addProposals': return out(addProposals(body.items || []));
      case 'saveDraft': return out(saveDraft(body));
      case 'markPublished': return out(markPublished(body.id, body.url));
      case 'geminiThreads': return out(geminiThreads(body.id));
      case 'saveMeeting': return out(saveMeeting(body.meeting || {}));
      case 'getMeeting': return out({ ok: true, meeting: nextMeeting() });
      case 'listStories': return out({ ok: true, stories: readStories(true) });
      case 'deleteStory': return out(deleteStory(body.id));
      case 'editStoryAdmin': return out(editStory(body, true));
      case 'listPhotos': return out({ ok: true, photos: readPhotos(true) });
      case 'deletePhoto': return out(deletePhoto(body.id));
      case 'editPhotoAdmin': return out(editPhoto(body, true));
      case 'listReadBooks': return out({ ok: true, books: readReadBooks(true) });
      case 'editReadBook': return out(editReadBook(body));
      case 'deleteReadBook': return out(deleteReadBook(body.id));
      default: return out({ ok: false, error: '알 수 없는 요청' });
    }
  } catch (err) {
    return out({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}

/* ---------- 기능 ---------- */
function setStatus(id, status) {
  const row = findRow(id);
  if (!row) return { ok: false, error: '해당 ID 없음' };
  const cur = row.data.status;
  const allowed =
    (status === S.WRITE_OK && cur === S.PROPOSED) ||
    (status === S.PUBLISH_OK && cur === S.DRAFT) ||
    (status === S.HOLD && cur !== S.DONE);
  if (!allowed) return { ok: false, error: `'${cur}' 상태에서는 '${status}'로 바꿀 수 없습니다` };
  setCell(row.index, 'status', status);
  if (status === S.WRITE_OK) setCell(row.index, 'writeApprovedAt', today());
  if (status === S.PUBLISH_OK) setCell(row.index, 'publishApprovedAt', today());
  return { ok: true };
}

function addProposals(items) {
  const sh = sheet();
  const existing = readAll().map(r => String(r.topic).trim());
  let n = sh.getLastRow(); // 머리줄 포함
  const added = [];
  items.forEach(it => {
    const topic = String(it.topic || '').trim();
    if (!topic || existing.indexOf(topic) >= 0) return;
    const id = 'C' + Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyMMdd') + '-' + String(n).padStart(3, '0');
    n++;
    const rec = { id: id, proposedAt: today(), topic: topic, question: it.question || '', reason: it.reason || '', status: S.PROPOSED };
    sh.appendRow(KEYS.map(k => rec[k] || ''));
    existing.push(topic);
    added.push(id);
  });
  return { ok: true, added: added };
}

function saveDraft(b) {
  const row = findRow(b.id);
  if (!row) return { ok: false, error: '해당 ID 없음' };
  if (row.data.status !== S.WRITE_OK && row.data.status !== S.DRAFT) return { ok: false, error: `'작성 승인' 또는 '초안' 상태에서만 초안을 저장합니다 (현재: ${row.data.status})` };
  setCell(row.index, 'draft', b.draft || '');
  setCell(row.index, 'sources', JSON.stringify(b.sources || []));
  setCell(row.index, 'threads', b.threads || '');
  setCell(row.index, 'status', S.DRAFT);
  return { ok: true };
}

function markPublished(id, url) {
  const row = findRow(id);
  if (!row) return { ok: false, error: '해당 ID 없음' };
  if (row.data.status !== S.PUBLISH_OK) return { ok: false, error: `'공개 승인' 상태에서만 발행 완료로 바꿉니다 (현재: ${row.data.status})` };
  if (!url) return { ok: false, error: '원문 주소가 필요합니다' };
  setCell(row.index, 'url', url);
  const threads = String(row.data.threads || '');
  if (threads.indexOf(LINK_MARK) >= 0) setCell(row.index, 'threads', threads.split(LINK_MARK).join(url));
  setCell(row.index, 'publishedAt', today());
  setCell(row.index, 'status', S.DONE);
  return { ok: true };
}

function geminiThreads(id) {
  const props = PropertiesService.getScriptProperties();
  const key = props.getProperty('GEMINI_KEY');
  if (!key) return { ok: false, error: 'Gemini 키가 없습니다. 시트 메뉴에서 넣어 주세요' };
  const row = findRow(id);
  if (!row) return { ok: false, error: '해당 ID 없음' };
  const model = props.getProperty('GEMINI_MODEL') || GEMINI_MODEL_DEFAULT;
  const prompt = '다음 글을 쓰레드(Threads)용 글로 바꿔 줘. 500자 이내, 핵심 1가지, 첫 줄은 질문이나 숫자로 시작, 마지막 줄에 원문 링크 자리 [원문 링크]. 과장 표현 없이.\n\n' + row.data.draft;
  const res = UrlFetchApp.fetch('https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent', {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { 'x-goog-api-key': key },
    payload: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] })
  });
  if (res.getResponseCode() !== 200) return { ok: false, error: 'Gemini 오류 ' + res.getResponseCode() + ': ' + res.getContentText().slice(0, 300) };
  const data = JSON.parse(res.getContentText());
  const text = (((data.candidates || [])[0] || {}).content || {}).parts ? data.candidates[0].content.parts.map(p => p.text || '').join('') : '';
  if (!text) return { ok: false, error: 'Gemini 응답이 비어 있습니다' };
  return { ok: true, text: (row.data.url ? text.split(LINK_MARK).join(row.data.url) : text).trim() };
}

/* ---------- 다음 모임 일정 ---------- */
function meetingSheet() {
  const id = PropertiesService.getScriptProperties().getProperty('SHEET_ID');
  if (!id) throw new Error('시트 메뉴에서 [① 처음 설정]을 먼저 실행하세요');
  const ss = SpreadsheetApp.openById(id);
  let sh = ss.getSheetByName(MEETING_SHEET);
  if (!sh) {
    sh = ss.insertSheet(MEETING_SHEET);
    sh.appendRow(MEETING_HEADERS);
    sh.setFrozenRows(1);
    sh.getRange(1, 1, 1, MEETING_HEADERS.length).setFontWeight('bold');
  }
  return sh;
}

function saveMeeting(m) {
  const date = String(m.date || '').trim();
  const book = String(m.book || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { ok: false, error: '날짜를 골라 주세요' };
  if (!book) return { ok: false, error: '책 제목을 적어 주세요' };
  const rec = {
    savedAt: today(), date: "'" + date, time: "'" + String(m.time || '').trim(),
    place: m.place, book: book, author: m.author, presenter: m.presenter, note: m.note
  };
  meetingSheet().appendRow(MEETING_KEYS.map(k => String(rec[k] || '').slice(0, 300)));
  return { ok: true, meeting: nextMeeting() };
}

// 오늘 이후 가장 가까운 모임 (같은 날짜를 여러 번 등록하면 마지막 것)
function nextMeeting() {
  const sh = meetingSheet();
  const last = sh.getLastRow();
  if (last < 2) return null;
  const now = Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd');
  let best = null;
  sh.getRange(2, 1, last - 1, MEETING_KEYS.length).getDisplayValues().forEach(r => {
    const o = {};
    MEETING_KEYS.forEach((k, i) => (o[k] = r[i]));
    if (o.date < now) return;
    if (!best || o.date <= best.date) best = o;
  });
  if (best) delete best.savedAt;
  return best;
}

/* ---------- 모임 이야기 게시판 ---------- */
function storySheet() {
  const id = PropertiesService.getScriptProperties().getProperty('SHEET_ID');
  if (!id) throw new Error('시트 메뉴에서 [① 처음 설정]을 먼저 실행하세요');
  const ss = SpreadsheetApp.openById(id);
  let sh = ss.getSheetByName(STORY_SHEET);
  if (!sh) {
    sh = ss.insertSheet(STORY_SHEET);
    sh.appendRow(STORY_HEADERS);
    sh.setFrozenRows(1);
    sh.getRange(1, 1, 1, STORY_HEADERS.length).setFontWeight('bold');
  } else if (sh.getLastColumn() < STORY_HEADERS.length) {
    // 예전에 만든 '이야기' 시트에 새 칸(글 비밀번호, 수정일) 제목 붙이기
    sh.getRange(1, 1, 1, STORY_HEADERS.length).setValues([STORY_HEADERS]).setFontWeight('bold');
  }
  return sh;
}

// 글 비밀번호는 그대로 저장하지 않고, 되돌릴 수 없게 섞어서(암호화) 저장
function hashPin(pin, salt) {
  const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, salt + ':' + pin, Utilities.Charset.UTF_8);
  return salt + ':' + Utilities.base64Encode(bytes);
}

function checkPin(pin, saved) {
  if (!saved || saved.indexOf(':') < 0) return false;
  return hashPin(pin, saved.split(':')[0]) === saved;
}

// 시트가 수식(=, +, -, @ 로 시작)으로 읽지 않도록 글자 그대로 저장
function plainText(v) {
  const s = String(v || '').replace(/\r\n/g, '\n').trim();
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}

function addStory(b) {
  if (b.website) return { ok: true }; // 사람 눈에 안 보이는 칸을 채운 건 스팸 로봇이라 조용히 무시
  const name = String(b.name || '').trim();
  const title = String(b.title || '').trim();
  const text = String(b.body || '').trim();
  if (!name || !title || !text) return { ok: false, error: '이름, 제목, 내용을 모두 적어 주세요' };
  if (name.length > STORY_LIMIT.name) return { ok: false, error: `이름은 ${STORY_LIMIT.name}자까지 적을 수 있어요` };
  if (title.length > STORY_LIMIT.title) return { ok: false, error: `제목은 ${STORY_LIMIT.title}자까지 적을 수 있어요` };
  if (text.length > STORY_LIMIT.body) return { ok: false, error: `내용은 ${STORY_LIMIT.body}자까지 적을 수 있어요` };
  const pin = String(b.pin || '');
  if (pin.length < STORY_PIN.min || pin.length > STORY_PIN.max) return { ok: false, error: `글 비밀번호는 ${STORY_PIN.min}~${STORY_PIN.max}자로 정해 주세요` };

  const cache = CacheService.getScriptCache();
  const count = Number(cache.get('story-count') || 0);
  if (count >= STORY_PER_MINUTE) return { ok: false, error: '글이 한꺼번에 많이 올라오고 있어요. 1분 뒤에 다시 올려 주세요' };
  cache.put('story-count', String(count + 1), 60);

  const sh = storySheet();
  const id = 'S' + Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyMMddHHmmss') + '-' + Math.floor(Math.random() * 900 + 100);
  sh.appendRow([id, today(), plainText(name), plainText(title), plainText(text), '공개', hashPin(pin, Utilities.getUuid()), '']);
  return { ok: true, id: id };
}

// 글 고치기: 글쓴이는 글 비밀번호로, 운영자는 관리 비밀번호로 (asAdmin)
function editStory(b, asAdmin) {
  const title = String(b.title || '').trim();
  const text = String(b.body || '').trim();
  if (!title || !text) return { ok: false, error: '제목과 내용을 모두 적어 주세요' };
  if (title.length > STORY_LIMIT.title) return { ok: false, error: `제목은 ${STORY_LIMIT.title}자까지 적을 수 있어요` };
  if (text.length > STORY_LIMIT.body) return { ok: false, error: `내용은 ${STORY_LIMIT.body}자까지 적을 수 있어요` };

  const sh = storySheet();
  const last = sh.getLastRow();
  if (last < 2) return { ok: false, error: '해당 글이 없습니다' };
  const rows = sh.getRange(2, 1, last - 1, STORY_KEYS.length).getValues();
  const col = (k) => STORY_KEYS.indexOf(k);
  for (let i = 0; i < rows.length; i++) {
    if (String(rows[i][col('id')]) !== String(b.id)) continue;
    if (rows[i][col('status')] !== '공개') return { ok: false, error: '지워진 글은 고칠 수 없어요' };
    if (!asAdmin) {
      const cache = CacheService.getScriptCache();
      const key = 'pin-fail-' + b.id;
      const fails = Number(cache.get(key) || 0);
      if (fails >= STORY_PIN_TRIES) return { ok: false, error: '글 비밀번호를 여러 번 틀렸어요. 10분 뒤에 다시 해 주세요' };
      if (!rows[i][col('pinHash')]) return { ok: false, error: '이 글은 글 비밀번호가 없어서 운영자만 고칠 수 있어요' };
      if (!checkPin(String(b.pin || ''), String(rows[i][col('pinHash')]))) {
        cache.put(key, String(fails + 1), 600);
        return { ok: false, error: '글 비밀번호가 맞지 않아요' };
      }
      cache.remove(key);
    }
    const r = i + 2;
    sh.getRange(r, col('title') + 1).setValue(plainText(title));
    sh.getRange(r, col('body') + 1).setValue(plainText(text));
    sh.getRange(r, col('updatedAt') + 1).setValue(today());
    return { ok: true };
  }
  return { ok: false, error: '해당 글이 없습니다' };
}

function readStories(includeDeleted) {
  const sh = storySheet();
  const last = sh.getLastRow();
  if (last < 2) return [];
  return sh.getRange(2, 1, last - 1, STORY_KEYS.length).getDisplayValues()
    .map(r => {
      const o = {};
      STORY_KEYS.forEach((k, i) => (o[k] = r[i]));
      o.hasPin = !!o.pinHash;
      delete o.pinHash; // 암호화된 글 비밀번호도 밖으로 보내지 않음
      return o;
    })
    .filter(o => includeDeleted || o.status === '공개')
    .reverse()
    .slice(0, includeDeleted ? 500 : 50);
}

function deleteStory(id) {
  const sh = storySheet();
  const last = sh.getLastRow();
  if (last < 2) return { ok: false, error: '해당 글이 없습니다' };
  const ids = sh.getRange(2, 1, last - 1, 1).getDisplayValues();
  for (let i = 0; i < ids.length; i++) {
    if (ids[i][0] === id) { sh.getRange(i + 2, STORY_KEYS.indexOf('status') + 1).setValue('삭제'); return { ok: true }; }
  }
  return { ok: false, error: '해당 글이 없습니다' };
}

/* ---------- 모임 사진 ---------- */
// 시트 메뉴 [③ 사진 기능 켜기]: 구글 드라이브에 사진 폴더를 만들고 권한을 허락받음
function setupPhotos() {
  const folder = photoFolder();
  photoSheet();
  SpreadsheetApp.getUi().alert('사진 기능을 켰어요. 사진은 내 드라이브의 "' + folder.getName() + '" 폴더에 모여요.\n이제 [배포 → 배포 관리 → 연필 → 새 버전]으로 다시 배포해 주세요.');
}

function photoFolder() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('PHOTO_FOLDER_ID');
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) {} }
  const folder = DriveApp.createFolder(PHOTO_FOLDER_NAME);
  props.setProperty('PHOTO_FOLDER_ID', folder.getId());
  return folder;
}

function photoSheet() {
  const id = PropertiesService.getScriptProperties().getProperty('SHEET_ID');
  if (!id) throw new Error('시트 메뉴에서 [① 처음 설정]을 먼저 실행하세요');
  const ss = SpreadsheetApp.openById(id);
  let sh = ss.getSheetByName(PHOTO_SHEET);
  if (!sh) {
    sh = ss.insertSheet(PHOTO_SHEET);
    sh.appendRow(PHOTO_HEADERS);
    sh.setFrozenRows(1);
    sh.getRange(1, 1, 1, PHOTO_HEADERS.length).setFontWeight('bold');
  } else if (sh.getLastColumn() < PHOTO_HEADERS.length) {
    // 예전에 만든 '사진' 시트에 새 칸(사진 비밀번호, 수정일) 제목 붙이기
    sh.getRange(1, 1, 1, PHOTO_HEADERS.length).setValues([PHOTO_HEADERS]).setFontWeight('bold');
  }
  return sh;
}

// 보낸 사진(data:image/...;base64,...)을 확인해서 드라이브에 저장하고 파일 ID를 돌려줌
function savePhotoFile(image, id) {
  const m = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(image || ''));
  if (!m) return { error: '사진 파일만 올릴 수 있어요' };
  const bytes = Utilities.base64Decode(m[2]);
  if (bytes.length > PHOTO_LIMIT.bytes) return { error: '사진이 너무 커요' };
  const ext = m[1] === 'jpeg' ? 'jpg' : m[1];
  const file = photoFolder().createFile(Utilities.newBlob(bytes, 'image/' + m[1], id + '.' + ext));
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); // 사진 페이지에서 보이게
  return { fileId: file.getId() };
}

function photoRateOk() {
  const cache = CacheService.getScriptCache();
  const count = Number(cache.get('photo-count') || 0);
  if (count >= PHOTO_PER_10MIN) return false;
  cache.put('photo-count', String(count + 1), 600);
  return true;
}

// 사진 고치기(설명 바꾸기·사진 교체): 올린 사람은 사진 비밀번호로, 운영자는 관리 비밀번호로 (asAdmin)
function editPhoto(b, asAdmin) {
  const caption = String(b.caption || '').trim();
  if (caption.length > PHOTO_LIMIT.caption) return { ok: false, error: `설명은 ${PHOTO_LIMIT.caption}자까지 적을 수 있어요` };
  const sh = photoSheet();
  const last = sh.getLastRow();
  if (last < 2) return { ok: false, error: '해당 사진이 없습니다' };
  const rows = sh.getRange(2, 1, last - 1, PHOTO_KEYS.length).getValues();
  const col = (k) => PHOTO_KEYS.indexOf(k);
  for (let i = 0; i < rows.length; i++) {
    if (String(rows[i][col('id')]) !== String(b.id)) continue;
    if (rows[i][col('status')] !== '공개') return { ok: false, error: '지워진 사진은 고칠 수 없어요' };
    if (!asAdmin) {
      const cache = CacheService.getScriptCache();
      const key = 'photo-pin-fail-' + b.id;
      const fails = Number(cache.get(key) || 0);
      if (fails >= STORY_PIN_TRIES) return { ok: false, error: '사진 비밀번호를 여러 번 틀렸어요. 10분 뒤에 다시 해 주세요' };
      if (!rows[i][col('pinHash')]) return { ok: false, error: '이 사진은 사진 비밀번호가 없어서 운영자만 고칠 수 있어요' };
      if (!checkPin(String(b.pin || ''), String(rows[i][col('pinHash')]))) {
        cache.put(key, String(fails + 1), 600);
        return { ok: false, error: '사진 비밀번호가 맞지 않아요' };
      }
      cache.remove(key);
    }
    const r = i + 2;
    if (b.image) {
      if (!asAdmin && !photoRateOk()) return { ok: false, error: '사진이 한꺼번에 많이 올라오고 있어요. 10분 뒤에 다시 해 주세요' };
      const saved = savePhotoFile(b.image, String(b.id) + '-' + Utilities.formatDate(new Date(), 'Asia/Seoul', 'HHmmss'));
      if (saved.error) return { ok: false, error: saved.error };
      const oldId = String(rows[i][col('fileId')]);
      sh.getRange(r, col('fileId') + 1).setValue(saved.fileId);
      try { DriveApp.getFileById(oldId).setTrashed(true); } catch (e) {} // 예전 사진은 드라이브 휴지통으로
    }
    sh.getRange(r, col('caption') + 1).setValue(plainText(caption));
    sh.getRange(r, col('updatedAt') + 1).setValue(today());
    return { ok: true };
  }
  return { ok: false, error: '해당 사진이 없습니다' };
}

function addPhoto(b) {
  if (b.website) return { ok: true }; // 스팸 로봇은 조용히 무시
  const name = String(b.name || '').trim();
  const caption = String(b.caption || '').trim();
  if (!name) return { ok: false, error: '이름을 적어 주세요' };
  if (name.length > PHOTO_LIMIT.name) return { ok: false, error: `이름은 ${PHOTO_LIMIT.name}자까지 적을 수 있어요` };
  if (caption.length > PHOTO_LIMIT.caption) return { ok: false, error: `설명은 ${PHOTO_LIMIT.caption}자까지 적을 수 있어요` };
  const pin = String(b.pin || '');
  if (pin.length < STORY_PIN.min || pin.length > STORY_PIN.max) return { ok: false, error: `사진 비밀번호는 ${STORY_PIN.min}~${STORY_PIN.max}자로 정해 주세요` };
  if (!photoRateOk()) return { ok: false, error: '사진이 한꺼번에 많이 올라오고 있어요. 10분 뒤에 다시 올려 주세요' };

  const id = 'P' + Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyMMddHHmmss') + '-' + Math.floor(Math.random() * 900 + 100);
  const saved = savePhotoFile(b.image, id);
  if (saved.error) return { ok: false, error: saved.error };
  photoSheet().appendRow([id, today(), plainText(name), plainText(caption), saved.fileId, '공개', hashPin(pin, Utilities.getUuid()), '']);
  return { ok: true, id: id };
}

function readPhotos(includeDeleted) {
  const sh = photoSheet();
  const last = sh.getLastRow();
  if (last < 2) return [];
  return sh.getRange(2, 1, last - 1, PHOTO_KEYS.length).getDisplayValues()
    .map(r => {
      const o = {};
      PHOTO_KEYS.forEach((k, i) => (o[k] = r[i]));
      o.hasPin = !!o.pinHash;
      delete o.pinHash; // 암호화된 사진 비밀번호도 밖으로 보내지 않음
      return o;
    })
    .filter(o => includeDeleted || o.status === '공개')
    .reverse()
    .slice(0, includeDeleted ? 500 : 200);
}

function deletePhoto(id) {
  const sh = photoSheet();
  const last = sh.getLastRow();
  if (last < 2) return { ok: false, error: '해당 사진이 없습니다' };
  const rows = sh.getRange(2, 1, last - 1, PHOTO_KEYS.length).getDisplayValues();
  for (let i = 0; i < rows.length; i++) {
    if (rows[i][0] !== id) continue;
    sh.getRange(i + 2, PHOTO_KEYS.indexOf('status') + 1).setValue('삭제');
    try { DriveApp.getFileById(rows[i][PHOTO_KEYS.indexOf('fileId')]).setTrashed(true); } catch (e) {} // 드라이브 휴지통으로
    return { ok: true };
  }
  return { ok: false, error: '해당 사진이 없습니다' };
}

/* ---------- 읽은 책 목록 ---------- */
function readSheet() {
  const id = PropertiesService.getScriptProperties().getProperty('SHEET_ID');
  if (!id) throw new Error('시트 메뉴에서 [① 처음 설정]을 먼저 실행하세요');
  const ss = SpreadsheetApp.openById(id);
  let sh = ss.getSheetByName(READ_SHEET);
  if (!sh) {
    sh = ss.insertSheet(READ_SHEET);
    sh.appendRow(READ_HEADERS);
    sh.setFrozenRows(1);
    sh.getRange(1, 1, 1, READ_HEADERS.length).setFontWeight('bold');
  }
  return sh;
}

// 책 정보 확인 (제목은 꼭, 나머지는 선택 / 읽은 달은 2026-11 모양)
function readBookFields(b) {
  const f = {
    title: String(b.title || '').trim(), author: String(b.author || '').trim(),
    publisher: String(b.publisher || '').trim(), readMonth: String(b.readMonth || '').trim()
  };
  if (!f.title) return { error: '책 제목을 적어 주세요' };
  if (f.title.length > READ_LIMIT.title) return { error: `책 제목은 ${READ_LIMIT.title}자까지 적을 수 있어요` };
  if (f.author.length > READ_LIMIT.author) return { error: `지은이는 ${READ_LIMIT.author}자까지 적을 수 있어요` };
  if (f.publisher.length > READ_LIMIT.publisher) return { error: `출판사는 ${READ_LIMIT.publisher}자까지 적을 수 있어요` };
  if (f.readMonth && !/^\d{4}-\d{2}$/.test(f.readMonth)) return { error: '읽은 달을 다시 골라 주세요' };
  return f;
}

function addReadBook(b) {
  if (b.website) return { ok: true }; // 스팸 로봇은 조용히 무시
  const f = readBookFields(b);
  if (f.error) return { ok: false, error: f.error };
  const by = String(b.by || '').trim();
  if (by.length > READ_LIMIT.by) return { ok: false, error: `이름은 ${READ_LIMIT.by}자까지 적을 수 있어요` };
  const same = (s) => String(s).replace(/\s/g, '').toLowerCase();
  if (readReadBooks(false).some(x => same(x.title) === same(f.title) && same(x.author) === same(f.author))) {
    return { ok: false, error: '이미 목록에 있는 책이에요' };
  }
  const cache = CacheService.getScriptCache();
  const count = Number(cache.get('read-count') || 0);
  if (count >= READ_PER_MINUTE) return { ok: false, error: '책이 한꺼번에 많이 등록되고 있어요. 1분 뒤에 다시 해 주세요' };
  cache.put('read-count', String(count + 1), 60);

  const id = 'B' + Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyMMddHHmmss') + '-' + Math.floor(Math.random() * 900 + 100);
  readSheet().appendRow([id, today(), plainText(f.title), plainText(f.author), plainText(f.publisher),
    f.readMonth ? "'" + f.readMonth : '', plainText(by), '공개', '']);
  return { ok: true, id: id };
}

// 읽은 달이 최근인 책부터 (읽은 달이 없으면 맨 뒤)
function readReadBooks(includeDeleted) {
  const sh = readSheet();
  const last = sh.getLastRow();
  if (last < 2) return [];
  return sh.getRange(2, 1, last - 1, READ_KEYS.length).getDisplayValues()
    .map(r => { const o = {}; READ_KEYS.forEach((k, i) => (o[k] = r[i])); return o; })
    .filter(o => includeDeleted || o.status === '공개')
    .reverse()
    .sort((a, b) => (b.readMonth || '').localeCompare(a.readMonth || ''))
    .slice(0, 500);
}

function findReadRow(id) {
  const sh = readSheet();
  const last = sh.getLastRow();
  if (last < 2) return 0;
  const ids = sh.getRange(2, 1, last - 1, 1).getDisplayValues();
  for (let i = 0; i < ids.length; i++) if (ids[i][0] === String(id)) return i + 2;
  return 0;
}

function editReadBook(b) {
  const f = readBookFields(b);
  if (f.error) return { ok: false, error: f.error };
  const r = findReadRow(b.id);
  if (!r) return { ok: false, error: '해당 책이 없습니다' };
  const sh = readSheet(), col = (k) => READ_KEYS.indexOf(k) + 1;
  sh.getRange(r, col('title')).setValue(plainText(f.title));
  sh.getRange(r, col('author')).setValue(plainText(f.author));
  sh.getRange(r, col('publisher')).setValue(plainText(f.publisher));
  sh.getRange(r, col('readMonth')).setValue(f.readMonth ? "'" + f.readMonth : '');
  sh.getRange(r, col('updatedAt')).setValue(today());
  return { ok: true };
}

function deleteReadBook(id) {
  const r = findReadRow(id);
  if (!r) return { ok: false, error: '해당 책이 없습니다' };
  readSheet().getRange(r, READ_KEYS.indexOf('status') + 1).setValue('삭제');
  return { ok: true };
}

/* ---------- 도구 ---------- */
function sheet() {
  const id = PropertiesService.getScriptProperties().getProperty('SHEET_ID');
  if (!id) throw new Error('시트 메뉴에서 [① 처음 설정]을 먼저 실행하세요');
  return SpreadsheetApp.openById(id).getSheetByName(SHEET_NAME);
}

function readAll() {
  const sh = sheet();
  const last = sh.getLastRow();
  if (last < 2) return [];
  return sh.getRange(2, 1, last - 1, KEYS.length).getDisplayValues().map(r => {
    const o = {};
    KEYS.forEach((k, i) => (o[k] = r[i]));
    return o;
  });
}

function findRow(id) {
  const all = readAll();
  for (let i = 0; i < all.length; i++) if (all[i].id === id) return { index: i + 2, data: all[i] };
  return null;
}

function setCell(rowIndex, key, value) {
  sheet().getRange(rowIndex, KEYS.indexOf(key) + 1).setValue(value);
}

function today() {
  // 앞의 ' 는 시트가 날짜를 자동 변환하지 않고 글자 그대로 저장하게 함
  return "'" + Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd');
}

function out(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
