// 화면 그리기 (4주차: 구글 시트 연결 / 주소가 비어 있으면 data.js 예시 데이터)
const $ = (sel) => document.querySelector(sel);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const LIVE = typeof SheetAPI !== "undefined" && SheetAPI.connected();
let ITEMS = typeof CONTENTS !== "undefined" ? CONTENTS : [];

// ---------- 공개 페이지 ----------
async function renderPublic() {
  document.title = BRAND.name;
  $("#brand-name").textContent = BRAND.name;
  typeHangul($("#brand-definition"), BRAND.definition);
  $("#brand-audience").textContent = BRAND.audience;
  ["#contact-top", "#contact-hero"].forEach((id) => { const el = $(id); if (el) el.href = BRAND.contactUrl; });
  $("#footer-text").textContent = `© ${new Date().getFullYear()} ${BRAND.name}`;
  $("#services").innerHTML = BRAND.services
    .map((s, i) => {
      const inner = `<span class="svc-icon svc-icon-${i % 3}" aria-hidden="true">${SVC_ICONS[i % 3]}</span><h3>${esc(s.title)}</h3><p>${esc(s.desc)}</p>`;
      return s.link
        ? `<a class="card card-link" href="${esc(s.link)}">${inner}<span class="card-more">${esc(s.linkText || "자세히 보기")} <span aria-hidden="true">→</span></span></a>`
        : `<div class="card">${inner}</div>`;
    })
    .join("");

  renderMeeting();
  renderFirstVisit();

  // 3주차 기능 유지: 책 추천(화면에만 추가, 새로고침하면 사라짐)
  renderBooks();
  $("#book-form").addEventListener("submit", (e) => {
    e.preventDefault();
    BOOKS.unshift({
      title: $("#book-title").value.trim(),
      author: $("#book-author").value.trim(),
      by: $("#book-by").value.trim(),
      reason: $("#book-reason").value.trim()
    });
    e.target.reset();
    renderBooks();
  });

  // 3주차 기능 유지: 문의하기(화면 안내만 표시)
  $("#inquiry-form").addEventListener("submit", (e) => {
    e.preventDefault();
    e.target.reset();
    $("#inquiry-done").classList.remove("hidden");
  });

  initStoryForm();
  await renderBoard();
}

// ---------- 소개 제목: 한 글자씩 타자 치듯 나타나기 ----------
// 예) 꼬 → 꼬꼬 → 꼬꼬독 → 꼬꼬독은 …
function typeHangul(el, text, speed = 110) {
  if (!el) return;
  // 화면 읽기 프로그램·검색엔진에는 문장 전체를 그대로, 눈에는 타자 효과로
  el.innerHTML = `<span class="sr-only">${esc(text)}</span><span class="type-ghost" aria-hidden="true">${esc(text)}</span><span class="type-live" aria-hidden="true"></span>`;
  const live = el.querySelector(".type-live");
  const chars = Array.from(text);
  let i = 0;
  const tick = () => {
    if (i >= chars.length) { live.classList.add("type-done"); return; }
    i++;
    live.textContent = chars.slice(0, i).join("");
    // 띄어쓰기·마침표 뒤에서는 잠깐 쉬었다가
    setTimeout(tick, /[\s.,!?]/.test(chars[i - 1]) ? speed * 2.5 : speed);
  };
  setTimeout(tick, 400);
}

// ---------- 모임 이야기와 읽을거리 게시판 ----------
// 발행한 글(읽을거리)과 회원이 쓴 글(모임 이야기)을 날짜순으로 함께 보여 줌
async function renderBoard() {
  let posts = ITEMS.filter((c) => c.status === "발행 완료").map((c) => ({ topic: c.topic, url: c.postUrl, publishedAt: c.publishedAt }));
  let stories = [];
  if (LIVE) {
    const [p, s] = await Promise.allSettled([SheetAPI.publicPosts(), SheetAPI.stories()]);
    if (p.status === "fulfilled" && p.value.ok) posts = p.value.posts;
    if (s.status === "fulfilled" && s.value.ok) stories = s.value.stories || [];
  }
  const items = [
    ...posts.map((p) => ({ type: "post", date: String(p.publishedAt || ""), p })),
    ...stories.map((s) => ({ type: "story", date: String(s.createdAt || ""), s }))
  ].sort((a, b) => b.date.localeCompare(a.date));

  $("#posts").innerHTML = items.length
    ? items.map((it) => it.type === "post"
      ? `<li><span class="badge">읽을거리</span><a href="${esc(it.p.url)}">${esc(it.p.topic)}</a><div class="meta">${esc(it.p.publishedAt)}</div></li>`
      : `<li class="story"><details>
          <summary><span class="badge badge-warm">모임 이야기</span><strong>${esc(it.s.title)}</strong><div class="meta">${esc(it.s.name)} · ${esc(it.s.createdAt)}</div></summary>
          <p class="story-body">${esc(it.s.body)}</p>
          ${it.s.updatedAt ? `<div class="meta">수정됨 · ${esc(it.s.updatedAt)}</div>` : ""}
          ${LIVE && it.s.hasPin ? `<div class="actions"><button class="btn small ghost" type="button" data-edit="${esc(it.s.id)}">수정</button></div>` : ""}
        </details></li>`).join("")
    : `<li class="empty">아직 글이 없어요. 첫 번째 모임 이야기를 남겨 주세요!</li>`;

  // [수정] 버튼: 그 글 안에 고치기 양식 열기
  const byId = Object.fromEntries(stories.map((s) => [String(s.id), s]));
  document.querySelectorAll("#posts [data-edit]").forEach((btn) =>
    btn.addEventListener("click", () => openStoryEdit(btn, byId[btn.dataset.edit]))
  );

  // 최신 글 3개만 먼저 보여 주고, 더 있으면 [전체 보기] 버튼
  const more = $("#posts-more");
  const extra = Array.from(document.querySelectorAll("#posts > li")).slice(BOARD_PREVIEW);
  extra.forEach((li) => li.classList.add("hidden"));
  if (!more) return;
  more.classList.toggle("hidden", extra.length === 0);
  let open = false;
  more.textContent = `전체 보기 (${items.length}개)`;
  more.onclick = () => {
    open = !open;
    extra.forEach((li) => li.classList.toggle("hidden", !open));
    more.textContent = open ? "접기" : `전체 보기 (${items.length}개)`;
    more.setAttribute("aria-expanded", String(open));
    if (!open) $("#post-section").scrollIntoView({ block: "start" });
  };
}
const BOARD_PREVIEW = 3; // 처음에 보여 줄 글 수

// 글쓴이가 글 비밀번호를 넣고 자기 글 고치기
function openStoryEdit(btn, s) {
  if (!s) return;
  const box = btn.closest(".actions");
  if (box.nextElementSibling && box.nextElementSibling.classList.contains("story-edit")) return; // 이미 열림
  const f = document.createElement("form");
  f.className = "inquiry-form story-edit";
  f.innerHTML = `
    <label>제목</label><input type="text" name="title" maxlength="60" required>
    <label>내용</label><textarea name="body" rows="6" maxlength="2000" required></textarea>
    <label>글 비밀번호</label><input type="password" name="pin" maxlength="20" autocomplete="current-password" required>
    <div class="actions"><button class="btn small" type="submit">고친 내용 저장</button><button class="btn small ghost" type="button" data-cancel>취소</button></div>
    <p class="form-done hidden" role="status"></p>`;
  const fld = (n) => f.querySelector(`[name="${n}"]`);
  fld("title").value = s.title;
  fld("body").value = s.body;
  box.after(f);
  box.classList.add("hidden");
  const msg = f.querySelector("[role=status]");
  f.querySelector("[data-cancel]").addEventListener("click", () => { f.remove(); box.classList.remove("hidden"); });
  f.addEventListener("submit", async (e) => {
    e.preventDefault();
    const save = f.querySelector("[type=submit]");
    save.disabled = true; save.textContent = "저장하는 중…";
    try {
      const r = await SheetAPI.editStory({ id: s.id, pin: fld("pin").value, title: fld("title").value.trim(), body: fld("body").value.trim() });
      if (!r.ok) { msg.textContent = r.error || "저장하지 못했어요."; msg.classList.remove("hidden"); return; }
      msg.textContent = "고친 내용을 저장했어요.";
      msg.classList.remove("hidden");
      setTimeout(renderBoard, 900);
    } catch (err) {
      msg.textContent = "저장하지 못했어요. 인터넷 연결을 확인하고 다시 눌러 주세요.";
      msg.classList.remove("hidden");
    } finally {
      save.disabled = false; save.textContent = "고친 내용 저장";
    }
  });
}

function initStoryForm() {
  const form = $("#story-form"), open = $("#story-open");
  if (!form || !open) return;
  if (!LIVE) { open.classList.add("hidden"); return; } // 시트에 연결되어 있을 때만 글쓰기
  const msg = $("#story-msg");
  const show = (on) => {
    form.classList.toggle("hidden", !on);
    open.setAttribute("aria-expanded", String(on));
    if (on) { msg.classList.add("hidden"); $("#story-name").focus(); }
  };
  open.addEventListener("click", () => show(form.classList.contains("hidden")));
  $("#story-cancel").addEventListener("click", () => show(false));
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = $("#story-submit");
    btn.disabled = true; btn.textContent = "올리는 중…";
    try {
      const r = await SheetAPI.addStory({
        name: $("#story-name").value.trim(),
        title: $("#story-title").value.trim(),
        body: $("#story-body").value.trim(),
        pin: $("#story-pin").value,
        website: $("#story-website").value
      });
      if (!r.ok) { msg.textContent = r.error || "올리지 못했어요. 잠시 뒤 다시 눌러 주세요."; msg.classList.remove("hidden"); return; }
      form.reset();
      msg.textContent = "글을 올렸어요. 고맙습니다!";
      msg.classList.remove("hidden");
      await renderBoard();
      setTimeout(() => show(false), 1500);
    } catch (err) {
      msg.textContent = "올리지 못했어요. 인터넷 연결을 확인하고 다시 눌러 주세요.";
      msg.classList.remove("hidden");
    } finally {
      btn.disabled = false; btn.textContent = "올리기";
    }
  });
}

// 핵심 서비스 아이콘 (책 · 자료 · 사진)
const SVC_ICONS = [
  '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 5.5C5.5 4 8.5 4 12 6c3.5-2 6.5-2 9-.5V19c-2.5-1.5-5.5-1.5-9 .5-3.5-2-6.5-2-9-.5z"/><path d="M12 6v13.5"/></svg>',
  '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h4"/></svg>',
  '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="15" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="M21 16l-5-5-9 9"/></svg>'
];

// ---------- 처음 오시는 선생님께 ----------
function renderFirstVisit() {
  const box = $("#first-visit-box");
  if (!box || typeof FIRST_VISIT === "undefined") return;
  const f = FIRST_VISIT;
  box.innerHTML = `
    <div class="fv-guide">
      <img src="assets/avatar.jpg" alt="" width="56" height="56">
      <p>${esc(f.intro)}</p>
    </div>
    <ol class="fv-steps">
      ${f.steps.map((s, i) => `<li><span class="fv-num" aria-hidden="true">${i + 1}</span><h3>${esc(s.title)}</h3><p>${esc(s.desc)}</p></li>`).join("")}
    </ol>
    <div class="fv-more">
      ${f.link ? `<a href="${esc(f.link.url)}">📖 ${esc(f.link.text)} <span aria-hidden="true">→</span></a>` : ""}
      <a class="btn" href="${esc(BRAND.contactUrl)}">궁금한 점 물어보기</a>
    </div>`;
}

// ---------- 다음 모임 일정 ----------
function dday(d) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d || "");
  if (!m) return "";
  const t = new Date(); t.setHours(0, 0, 0, 0);
  const n = Math.round((new Date(+m[1], m[2] - 1, +m[3]) - t) / 86400000);
  return n === 0 ? "오늘" : n > 0 ? `D-${n}` : "";
}
function meetingDate(d) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d || "");
  if (!m) return d || "";
  const day = "일월화수목금토"[new Date(+m[1], m[2] - 1, +m[3]).getDay()];
  return `${+m[2]}월 ${+m[3]}일 (${day})`;
}

function meetingTime(t) {
  const m = /^(\d{1,2}):(\d{2})/.exec(t || "");
  if (!m) return t || "";
  const h = +m[1], min = +m[2];
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h < 12 ? "오전" : "오후"} ${h12}시${min ? ` ${min}분` : ""}`;
}

async function renderMeeting() {
  const box = $("#meeting");
  if (!box) return;
  let m = null;
  if (LIVE) {
    try { const r = await SheetAPI.meeting(); if (r.ok) m = r.meeting; } catch (e) { /* 연결 실패 시 안내 문구 */ }
  }
  if (!m) { box.innerHTML = `<p class="empty">다음 모임 일정은 곧 안내해 드릴게요.</p>`; return; }
  const dm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(m.date || "");
  const day = dm ? "일월화수목금토"[new Date(+dm[1], dm[2] - 1, +dm[3]).getDay()] : "";
  const rows = [
    ["시간", meetingTime(m.time)],
    ["장소", m.place],
    ["발제", m.presenter]
  ].filter((r) => r[1]);
  const dd = dday(m.date);
  box.innerHTML = `
    <div class="ticket">
      <div class="ticket-date">${dm ? `<span>${+dm[2]}월</span><strong>${+dm[3]}</strong><span>${day}요일</span>` : esc(m.date)}</div>
      <div class="ticket-body">
        <div class="ticket-top">
          <h3 class="meeting-book">『${esc(m.book)}』${m.author ? `<span class="meta"> ${esc(m.author)}</span>` : ""}</h3>
          ${dd ? `<span class="dday">${dd}</span>` : ""}
        </div>
        <dl class="meeting-info">${rows.map((r) => `<dt>${r[0]}</dt><dd>${esc(r[1])}</dd>`).join("")}</dl>
        ${m.note ? `<p class="meeting-note">${esc(m.note)}</p>` : ""}
      </div>
    </div>`;
}

function fillMeetingForm(m) {
  if (!m) return;
  const map = { "m-date": m.date, "m-time": m.time, "m-place": m.place, "m-book": m.book, "m-author": m.author, "m-presenter": m.presenter, "m-note": m.note };
  Object.keys(map).forEach((id) => { const el = $("#" + id); if (el) el.value = map[id] || ""; });
}

async function loadMeetingForm() {
  if (!LIVE) return;
  try { const r = await SheetAPI.call("getMeeting"); if (r.ok) fillMeetingForm(r.meeting); } catch (e) {}
}

async function saveMeeting(e) {
  e.preventDefault();
  if (!LIVE) { notice("구글 시트와 연결되어 있어야 저장할 수 있습니다."); return; }
  const v = (id) => $("#" + id).value.trim();
  const meeting = { date: v("m-date"), time: v("m-time"), place: v("m-place"), book: v("m-book"), author: v("m-author"), presenter: v("m-presenter"), note: v("m-note") };
  notice("저장하는 중입니다…");
  try {
    const r = await SheetAPI.call("saveMeeting", { meeting });
    if (!r.ok) { notice("저장하지 못했습니다: " + r.error); return; }
    notice("다음 모임을 저장했습니다. 첫 화면에서 확인해 보세요.");
  } catch (err) { notice("저장하지 못했습니다. 잠시 뒤 다시 눌러 주세요."); }
}

// 관리 페이지: 모임 이야기 목록과 삭제
async function loadAdminStories() {
  const box = $("#tab-stories");
  if (!box || !LIVE) return;
  box.innerHTML = `<p class="empty">불러오는 중…</p>`;
  try {
    const r = await SheetAPI.call("listStories");
    if (!r.ok) { box.innerHTML = `<p class="empty">불러오지 못했습니다: ${esc(r.error)}</p>`; return; }
    const list = r.stories || [];
    ADMIN_STORIES = Object.fromEntries(list.map((s) => [String(s.id), s]));
    box.innerHTML = list.length
      ? list.map((s) => `<div class="card" style="margin-bottom:12px" id="as-${esc(s.id)}">
          <span class="badge">${esc(s.status)}</span>
          <h3 style="margin-top:8px">${esc(s.title)}</h3>
          <div class="meta" style="color:var(--muted);font-size:14px">${esc(s.name)} · ${esc(s.createdAt)}${s.updatedAt ? ` · 수정 ${esc(s.updatedAt)}` : ""}</div>
          <div class="draft">${esc(s.body)}</div>
          ${s.status === "공개" ? `<div class="actions"><button class="btn small" onclick="adminEditStory('${esc(s.id)}')">수정</button><button class="btn small ghost" onclick="deleteStory('${esc(s.id)}')">삭제</button></div>` : ""}
        </div>`).join("")
      : `<p class="empty">아직 올라온 모임 이야기가 없습니다.</p>`;
  } catch (e) { box.innerHTML = `<p class="empty">불러오지 못했습니다. 잠시 뒤 다시 열어 주세요.</p>`; }
}

let ADMIN_STORIES = {};

// 관리 페이지에서 글 고치기 (관리 비밀번호로 확인하므로 글 비밀번호 필요 없음)
function adminEditStory(id) {
  const s = ADMIN_STORIES[id], card = document.getElementById("as-" + id);
  if (!s || !card || card.querySelector(".story-edit")) return;
  const f = document.createElement("form");
  f.className = "inquiry-form story-edit";
  f.innerHTML = `
    <label>제목</label><input type="text" name="title" maxlength="60" required>
    <label>내용</label><textarea name="body" rows="8" maxlength="2000" required></textarea>
    <div class="actions"><button class="btn small" type="submit">고친 내용 저장</button><button class="btn small ghost" type="button" data-cancel>취소</button></div>`;
  const fld = (n) => f.querySelector(`[name="${n}"]`);
  fld("title").value = s.title;
  fld("body").value = s.body;
  card.appendChild(f);
  f.querySelector("[data-cancel]").addEventListener("click", () => f.remove());
  f.addEventListener("submit", async (e) => {
    e.preventDefault();
    const r = await SheetAPI.call("editStoryAdmin", { id, title: fld("title").value.trim(), body: fld("body").value.trim() });
    if (!r.ok) { notice("저장하지 못했습니다: " + r.error); return; }
    notice("고친 내용을 저장했습니다. 공개 페이지에도 바로 반영돼요.");
    loadAdminStories();
  });
}

async function deleteStory(id) {
  if (!confirm("이 글을 게시판에서 지울까요? 시트에는 '삭제'로 남아요.")) return;
  const r = await SheetAPI.call("deleteStory", { id });
  if (!r.ok) { notice("지우지 못했습니다: " + r.error); return; }
  notice("글을 지웠습니다. 공개 페이지에서 더 이상 보이지 않아요.");
  loadAdminStories();
}

// ---------- 모임 사진 페이지 (gallery.html) ----------
async function renderGallery() {
  document.title = "모임 사진 · " + BRAND.name;
  $("#brand-name").textContent = BRAND.name;
  $("#footer-text").textContent = `© ${new Date().getFullYear()} ${BRAND.name}`;
  initPhotoForm();
  initPhotoView();
  await loadPhotos();
}

async function loadPhotos() {
  const box = $("#photos");
  if (!LIVE) { box.innerHTML = `<li class="empty">구글 시트와 연결되면 사진이 여기에 모여요.</li>`; return; }
  try {
    const r = await SheetAPI.photos();
    if (!r.ok) throw new Error(r.error);
    const list = r.photos || [];
    PHOTOS = Object.fromEntries(list.map((p) => [String(p.id), p]));
    box.innerHTML = list.length
      ? list.map((p) => `<li><figure class="photo-item">
          <button type="button" data-id="${esc(p.id)}" aria-label="사진 크게 보기">
            <img src="${esc(SheetAPI.photoSrc(p.fileId, 800))}" alt="${esc(p.caption || "모임 사진")}" loading="lazy">
          </button>
          <figcaption>${p.caption ? `${esc(p.caption)}<br>` : ""}<span class="meta">${esc(p.name)} · ${esc(p.createdAt)}</span></figcaption>
        </figure></li>`).join("")
      : `<li class="empty">아직 올라온 사진이 없어요. 첫 사진을 올려 주세요 📷</li>`;
  } catch (e) {
    box.innerHTML = `<li class="empty">사진을 불러오지 못했어요. 잠시 뒤 새로고침해 주세요.</li>`;
  }
}

let PHOTOS = {};
let PHOTO_OPEN = null; // 지금 크게 보고 있는 사진

function initPhotoView() {
  const dlg = $("#photo-view"), form = $("#photo-edit-form"), msg = $("#pe-msg");
  const say = (t) => { msg.textContent = t; msg.classList.toggle("hidden", !t); };
  const closeEdit = () => { form.reset(); say(""); form.classList.add("hidden"); $("#photo-edit-open").classList.remove("hidden"); };
  $("#photos").addEventListener("click", (e) => {
    const b = e.target.closest("[data-id]");
    const p = b && PHOTOS[b.dataset.id];
    if (!p) return;
    PHOTO_OPEN = p;
    $("#photo-view-img").src = SheetAPI.photoSrc(p.fileId, 1600);
    $("#photo-view-img").alt = p.caption || "모임 사진";
    $("#photo-view-cap").textContent = p.caption || "";
    closeEdit();
    dlg.showModal();
  });
  $("#photo-view-close").addEventListener("click", () => dlg.close());
  dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); });

  // [수정]: 사진 교체 + 설명 고치기 (사진 비밀번호 확인)
  $("#photo-edit-open").addEventListener("click", () => {
    if (!PHOTO_OPEN) return;
    form.classList.remove("hidden");
    $("#photo-edit-open").classList.add("hidden");
    $("#pe-caption").value = PHOTO_OPEN.caption || "";
    if (!PHOTO_OPEN.hasPin) say("이 사진은 사진 비밀번호 없이 올라와서, 운영자가 관리 페이지 [모임 사진] 탭에서 고칠 수 있어요.");
    $("#pe-file").focus();
  });
  $("#pe-cancel").addEventListener("click", closeEdit);
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = $("#pe-submit");
    btn.disabled = true;
    try {
      const f = $("#pe-file").files[0];
      say(f ? "새 사진을 올리는 중이에요…" : "저장하는 중이에요…");
      const payload = { id: PHOTO_OPEN.id, caption: $("#pe-caption").value.trim(), pin: $("#pe-pin").value };
      if (f) payload.image = await shrinkImage(f);
      const r = await SheetAPI.editPhoto(payload);
      if (!r.ok) throw new Error(r.error);
      say("");
      dlg.close();
      await loadPhotos();
    } catch (err) {
      say("고치지 못했어요: " + err.message);
    } finally {
      btn.disabled = false;
    }
  });
}

// 휴대폰 사진은 크기가 커서, 올리기 전에 가로·세로 1600px 안으로 줄여 JPG로 바꿈
function shrinkImage(file, max = 1600) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * k);
      c.height = Math.round(img.height * k);
      const ctx = c.getContext("2d");
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL("image/jpeg", 0.85));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("이 사진은 열 수 없어요")); };
    img.src = url;
  });
}

function initPhotoForm() {
  const form = $("#photo-form"), open = $("#photo-open"), msg = $("#photo-msg"), file = $("#photo-file");
  if (!LIVE) { open.classList.add("hidden"); return; }
  const show = (on) => {
    form.classList.toggle("hidden", !on);
    open.setAttribute("aria-expanded", String(on));
    if (on) file.focus();
  };
  const say = (t) => { msg.textContent = t; msg.classList.remove("hidden"); };
  open.addEventListener("click", () => show(form.classList.contains("hidden")));
  $("#photo-cancel").addEventListener("click", () => { form.reset(); $("#photo-preview").innerHTML = ""; msg.classList.add("hidden"); show(false); });
  file.addEventListener("change", () => {
    const files = [...file.files].slice(0, 5);
    $("#photo-preview").innerHTML = "";
    files.forEach((f) => { const im = document.createElement("img"); im.src = URL.createObjectURL(f); im.alt = ""; $("#photo-preview").appendChild(im); });
    if (file.files.length > 5) say("한 번에 5장까지 올릴 수 있어요. 앞의 5장만 올라가요.");
    else msg.classList.add("hidden");
  });
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const files = [...file.files].slice(0, 5);
    if (!files.length) return say("사진을 골라 주세요.");
    const btn = $("#photo-submit");
    btn.disabled = true;
    let done = 0;
    try {
      for (const f of files) {
        say(`사진을 올리는 중이에요… (${done + 1}/${files.length})`);
        const image = await shrinkImage(f);
        const r = await SheetAPI.addPhoto({ name: $("#photo-name").value.trim(), caption: $("#photo-caption").value.trim(), pin: $("#photo-pin").value, image, website: $("#photo-website").value });
        if (!r.ok) throw new Error(r.error);
        done++;
      }
      form.reset();
      $("#photo-preview").innerHTML = "";
      say(`사진 ${done}장을 올렸어요. 고맙습니다!`);
      await loadPhotos();
    } catch (err) {
      say((done ? `${done}장은 올렸지만, ` : "") + "올리지 못했어요: " + err.message);
      if (done) loadPhotos();
    } finally {
      btn.disabled = false;
    }
  });
}

// ---------- 함께 읽은 책 페이지 (readbooks.html) ----------
function readMonthText(m) {
  const x = /^(\d{4})-(\d{2})$/.exec(m || "");
  return x ? `${x[1]}년 ${Number(x[2])}월` : "";
}

function readBookLine(b) {
  return [b.author, b.publisher].filter(Boolean).map(esc).join(" · ");
}

async function renderReadBooks() {
  document.title = "함께 읽은 책 · " + BRAND.name;
  $("#brand-name").textContent = BRAND.name;
  $("#footer-text").textContent = `© ${new Date().getFullYear()} ${BRAND.name}`;
  initReadBookForm();
  await loadReadBooks();
}

async function loadReadBooks() {
  const box = $("#rb-list");
  if (!LIVE) { box.innerHTML = `<li class="empty">구글 시트와 연결되면 책 목록이 여기에 모여요.</li>`; return; }
  try {
    const r = await SheetAPI.readBooks();
    if (!r.ok) throw new Error(r.error);
    const list = r.books || [];
    $("#rb-count").textContent = list.length ? `지금까지 ${list.length}권을 함께 읽었어요.` : "";
    box.innerHTML = list.length
      ? list.map((b) => `<li class="read-item">
          <div class="read-main"><strong class="read-title">${esc(b.title)}</strong>${readBookLine(b) ? `<span class="read-sub">${readBookLine(b)}</span>` : ""}</div>
          ${b.readMonth ? `<span class="read-month">${esc(readMonthText(b.readMonth))}</span>` : ""}
        </li>`).join("")
      : `<li class="empty">아직 등록된 책이 없어요. 함께 읽은 첫 책을 등록해 주세요 📚</li>`;
  } catch (e) {
    box.innerHTML = `<li class="empty">책 목록을 불러오지 못했어요. 잠시 뒤 새로고침해 주세요.</li>`;
  }
}

function initReadBookForm() {
  const form = $("#rb-form"), open = $("#rb-open"), msg = $("#rb-msg");
  if (!LIVE) { open.classList.add("hidden"); return; }
  const show = (on) => {
    form.classList.toggle("hidden", !on);
    open.setAttribute("aria-expanded", String(on));
    if (on) $("#rb-title").focus();
  };
  const say = (t) => { msg.textContent = t; msg.classList.toggle("hidden", !t); };
  open.addEventListener("click", () => show(form.classList.contains("hidden")));
  $("#rb-cancel").addEventListener("click", () => { form.reset(); say(""); show(false); });
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = $("#rb-submit");
    btn.disabled = true;
    say("등록하는 중이에요…");
    try {
      const r = await SheetAPI.addReadBook({
        title: $("#rb-title").value.trim(), author: $("#rb-author").value.trim(),
        publisher: $("#rb-publisher").value.trim(), readMonth: $("#rb-month").value.trim(),
        by: $("#rb-by").value.trim(), website: $("#rb-website").value
      });
      if (!r.ok) throw new Error(r.error);
      const by = $("#rb-by").value;
      form.reset();
      $("#rb-by").value = by; // 여러 권 등록할 때 이름은 남겨 두기
      say("등록했어요. 고맙습니다! 다른 책도 이어서 등록할 수 있어요.");
      $("#rb-title").focus();
      await loadReadBooks();
    } catch (err) {
      say("등록하지 못했어요: " + err.message);
    } finally {
      btn.disabled = false;
    }
  });
}

// 관리 페이지: 읽은 책 목록, 고치기, 지우기
let ADMIN_READ = {};

async function loadAdminReadBooks() {
  const box = $("#tab-readbooks");
  if (!box || !LIVE) return;
  box.innerHTML = `<p class="empty">불러오는 중…</p>`;
  try {
    const r = await SheetAPI.call("listReadBooks");
    if (!r.ok) { box.innerHTML = `<p class="empty">불러오지 못했습니다: ${esc(r.error)}</p>`; return; }
    const list = (r.books || []).filter((b) => b.status === "공개");
    ADMIN_READ = Object.fromEntries(list.map((b) => [String(b.id), b]));
    box.innerHTML = list.length
      ? list.map((b) => `<div class="card" style="margin-bottom:12px" id="ar-${esc(b.id)}">
          <h3 style="margin:0">${esc(b.title)}</h3>
          <div style="color:var(--muted);font-size:14px">${readBookLine(b) || "지은이·출판사 없음"}${b.readMonth ? ` · ${esc(readMonthText(b.readMonth))}` : ""}${b.by ? ` · 등록 ${esc(b.by)}` : ""}</div>
          <div class="actions"><button class="btn small" onclick="adminEditReadBook('${esc(b.id)}')">수정</button><button class="btn small ghost" onclick="deleteReadBook('${esc(b.id)}')">삭제</button></div>
        </div>`).join("")
      : `<p class="empty">아직 등록된 책이 없습니다.</p>`;
  } catch (e) { box.innerHTML = `<p class="empty">불러오지 못했습니다. 잠시 뒤 다시 열어 주세요.</p>`; }
}

function adminEditReadBook(id) {
  const b = ADMIN_READ[id], card = document.getElementById("ar-" + id);
  if (!b || !card || card.querySelector(".story-edit")) return;
  const f = document.createElement("form");
  f.className = "inquiry-form story-edit";
  f.innerHTML = `
    <label>책 제목</label><input type="text" name="title" maxlength="80" required>
    <label>지은이</label><input type="text" name="author" maxlength="60">
    <label>출판사</label><input type="text" name="publisher" maxlength="40">
    <label>읽은 달</label><input type="month" name="readMonth" placeholder="예: 2026-11">
    <div class="actions"><button class="btn small" type="submit">저장</button><button class="btn small ghost" type="button" data-cancel>취소</button></div>`;
  const fld = (n) => f.querySelector(`[name="${n}"]`);
  ["title", "author", "publisher", "readMonth"].forEach((k) => (fld(k).value = b[k] || ""));
  card.appendChild(f);
  f.querySelector("[data-cancel]").addEventListener("click", () => f.remove());
  f.addEventListener("submit", async (e) => {
    e.preventDefault();
    const payload = { id };
    ["title", "author", "publisher", "readMonth"].forEach((k) => (payload[k] = fld(k).value.trim()));
    const r = await SheetAPI.call("editReadBook", payload);
    if (!r.ok) { notice("저장하지 못했습니다: " + r.error); return; }
    notice("책 정보를 고쳤습니다. 읽은 책 페이지에도 바로 반영돼요.");
    loadAdminReadBooks();
  });
}

async function deleteReadBook(id) {
  if (!confirm("이 책을 목록에서 지울까요? 시트에는 '삭제'로 남아요.")) return;
  const r = await SheetAPI.call("deleteReadBook", { id });
  if (!r.ok) { notice("지우지 못했습니다: " + r.error); return; }
  notice("책을 목록에서 지웠습니다.");
  loadAdminReadBooks();
}

// 관리 페이지: 모임 사진 목록과 삭제
async function loadAdminPhotos() {
  const box = $("#tab-photos");
  if (!box || !LIVE) return;
  box.innerHTML = `<p class="empty">불러오는 중…</p>`;
  try {
    const r = await SheetAPI.call("listPhotos");
    if (!r.ok) { box.innerHTML = `<p class="empty">불러오지 못했습니다: ${esc(r.error)}</p>`; return; }
    const list = (r.photos || []).filter((p) => p.status === "공개");
    ADMIN_PHOTOS = Object.fromEntries(list.map((p) => [String(p.id), p]));
    box.innerHTML = list.length
      ? `<div class="admin-photos">${list.map((p) => `<div class="card" id="ap-${esc(p.id)}">
          <img src="${esc(SheetAPI.photoSrc(p.fileId, 400))}" alt="${esc(p.caption || "모임 사진")}" loading="lazy">
          <div style="font-size:14px;margin:8px 0">${esc(p.caption)}<div style="color:var(--muted);font-size:13px">${esc(p.name)} · ${esc(p.createdAt)}${p.updatedAt ? ` · 수정 ${esc(p.updatedAt)}` : ""}</div></div>
          <div class="actions"><button class="btn small" onclick="adminEditPhoto('${esc(p.id)}')">수정</button><button class="btn small ghost" onclick="deletePhoto('${esc(p.id)}')">삭제</button></div>
        </div>`).join("")}</div>`
      : `<p class="empty">아직 올라온 사진이 없습니다.</p>`;
  } catch (e) { box.innerHTML = `<p class="empty">불러오지 못했습니다. 잠시 뒤 다시 열어 주세요.</p>`; }
}

let ADMIN_PHOTOS = {};

// 관리 페이지에서 사진 고치기 (관리 비밀번호로 확인하므로 사진 비밀번호 필요 없음)
function adminEditPhoto(id) {
  const p = ADMIN_PHOTOS[id], card = document.getElementById("ap-" + id);
  if (!p || !card || card.querySelector(".story-edit")) return;
  const f = document.createElement("form");
  f.className = "inquiry-form story-edit";
  f.innerHTML = `
    <label>새 사진으로 바꾸기 <span class="label-note">(비워 두면 그대로)</span></label><input type="file" name="file" accept="image/*">
    <label>한 줄 설명</label><input type="text" name="caption" maxlength="100">
    <div class="actions"><button class="btn small" type="submit">저장</button><button class="btn small ghost" type="button" data-cancel>취소</button></div>`;
  const fld = (n) => f.querySelector(`[name="${n}"]`);
  fld("caption").value = p.caption || "";
  card.appendChild(f);
  f.querySelector("[data-cancel]").addEventListener("click", () => f.remove());
  f.addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = f.querySelector('[type="submit"]');
    btn.disabled = true;
    try {
      const payload = { id, caption: fld("caption").value.trim() };
      if (fld("file").files[0]) { notice("새 사진을 올리는 중…"); payload.image = await shrinkImage(fld("file").files[0]); }
      const r = await SheetAPI.call("editPhotoAdmin", payload);
      if (!r.ok) throw new Error(r.error);
      notice("사진을 고쳤습니다. 사진 페이지에도 바로 반영돼요.");
      loadAdminPhotos();
    } catch (err) { notice("고치지 못했습니다: " + err.message); btn.disabled = false; }
  });
}

async function deletePhoto(id) {
  if (!confirm("이 사진을 지울까요? 사진 파일은 구글 드라이브 휴지통으로 옮겨져요.")) return;
  const r = await SheetAPI.call("deletePhoto", { id });
  if (!r.ok) { notice("지우지 못했습니다: " + r.error); return; }
  notice("사진을 지웠습니다. 사진 페이지에서 더 이상 보이지 않아요.");
  loadAdminPhotos();
}

function renderBooks() {
  $("#book-list").innerHTML = BOOKS.length
    ? BOOKS.map((b) => `<div class="card book-card">
        <h3>${esc(b.title)}</h3>
        ${b.author ? `<div class="meta">${esc(b.author)}</div>` : ""}
        <p>${esc(b.reason)}</p>
        ${b.by ? `<div class="meta">추천: ${esc(b.by)}</div>` : ""}
      </div>`).join("")
    : `<p class="empty">아직 추천된 책이 없어요. 첫 번째 책을 추천해 주세요!</p>`;
}

// ---------- 관리 페이지 ----------
function notice(msg) {
  const el = $("#notice");
  if (el) el.textContent = msg;
}

async function loadItems() {
  if (!LIVE) return;
  const r = await SheetAPI.call("list");
  if (!r.ok) { notice("불러오기 실패: " + r.error); return; }
  ITEMS = r.items;
}

async function setStatus(id, status) {
  if (LIVE) {
    const r = await SheetAPI.call("setStatus", { id, status });
    if (!r.ok) { alert(r.error); return; }
    await loadItems();
  } else {
    const item = ITEMS.find((c) => c.id === id);
    if (item) item.status = status;
  }
  renderAdmin();
  const done = { "작성 승인": "좋아요! Claude 대화창에 '눌렀어'라고 알려 주세요.", "공개 승인": "좋아요! Claude 대화창에 '눌렀어'라고 알려 주세요.", "보류": "보류했습니다." };
  notice(done[status] || "저장했습니다.");
}

function sourcesOf(c) {
  if (Array.isArray(c.sources)) return c.sources;
  try { return JSON.parse(c.sources || "[]"); } catch (e) { return []; }
}

function proposalCard(c) {
  return `<div class="card" style="margin-bottom:12px">
    <span class="badge">${esc(c.status)}</span>
    <h3 style="margin-top:8px">${esc(c.topic)}</h3>
    <p>독자 질문: ${esc(c.question)}</p>
    <p>선정 이유: ${esc(c.reason)}</p>
    <div class="actions">
      <button class="btn small" onclick="setStatus('${esc(c.id)}','작성 승인')">이 주제로 써 줘</button>
      <button class="btn small ghost" onclick="setStatus('${esc(c.id)}','보류')">보류</button>
    </div>
  </div>`;
}

function draftCard(c) {
  const src = sourcesOf(c);
  const list = src.map((s) => `<li><a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.title)}</a> · ${esc(s.date)}</li>`).join("");
  return `<div class="card" style="margin-bottom:12px">
    <span class="badge">${esc(c.status)}</span>
    <h3 style="margin-top:8px">${esc(c.topic)}</h3>
    <div class="draft">${esc(c.draft)}</div>
    <strong>출처 (${src.length}곳)</strong>
    <ul>${list}</ul>
    <div class="checklist">
      <strong>읽어 보고 확인하기</strong>
      <label><input type="checkbox"> 첫 문단이 질문에 바로 답함</label>
      <label><input type="checkbox"> 소제목이 질문 형태</label>
      <label><input type="checkbox"> 출처 3곳 이상, 링크·날짜 있음</label>
      <label><input type="checkbox"> 사실·숫자 확인, 과장 표현 없음</label>
    </div>
    <div class="actions">
      <button class="btn small" onclick="setStatus('${esc(c.id)}','공개 승인')">이 글 올려 줘</button>
      <button class="btn small ghost" onclick="setStatus('${esc(c.id)}','보류')">보류</button>
    </div>
  </div>`;
}

function threadCard(c) {
  return `<div class="card" style="margin-bottom:12px">
    <span class="badge">${esc(c.status)}</span>
    <h3 style="margin-top:8px">${esc(c.topic)}</h3>
    <div class="draft" id="th-${esc(c.id)}">${esc(c.threads || "쓰레드 글이 아직 없습니다.")}</div>
    <div class="actions">
      <button class="btn small" onclick="copyThreads('${esc(c.id)}')">복사</button>
      ${LIVE ? `<button class="btn small ghost" onclick="geminiRewrite('${esc(c.id)}')">Gemini로 다시 쓰기</button>` : ""}
    </div>
  </div>`;
}

async function copyThreads(id) {
  const text = $(`#th-${id}`).textContent;
  try { await navigator.clipboard.writeText(text); notice("복사했습니다. 쓰레드에 붙여 넣으세요."); }
  catch (e) { notice("복사가 막혔습니다. 글을 직접 드래그해 복사하세요."); }
}

async function geminiRewrite(id) {
  notice("Gemini가 다시 쓰는 중입니다…");
  const r = await SheetAPI.call("geminiThreads", { id });
  if (!r.ok) { notice(r.error); return; }
  $(`#th-${id}`).textContent = r.text;
  notice("Gemini 버전입니다. 마음에 들면 복사하세요.");
}

function renderAdmin() {
  const by = (...s) => ITEMS.filter((c) => s.includes(c.status));

  const proposals = by("제안");
  $("#tab-proposals").innerHTML = proposals.length
    ? proposals.map(proposalCard).join("")
    : `<p class="empty">새 제안이 없습니다. Claude에게 주제 제안을 요청하세요.</p>`;

  const drafts = by("초안");
  $("#tab-drafts").innerHTML = drafts.length
    ? drafts.map(draftCard).join("")
    : `<p class="empty">읽어 볼 초안이 없습니다.</p>`;

  const threads = by("공개 승인", "발행 완료").filter((c) => c.threads);
  $("#tab-threads").innerHTML = threads.length
    ? threads.map(threadCard).join("")
    : `<p class="empty">발행한 글이 생기면 쓰레드용 글이 여기에 나타납니다.</p>`;

  $("#tab-records").innerHTML = `<div class="table-wrap"><table>
    <thead><tr><th>ID</th><th>주제</th><th>상태</th><th>제안일</th><th>원문</th></tr></thead>
    <tbody>${ITEMS.map((c) => `<tr><td>${esc(c.id)}</td><td>${esc(c.topic)}</td><td>${esc(c.status)}</td><td>${esc(c.proposedAt)}</td><td>${c.url ? `<a href="${esc(c.url)}" target="_blank" rel="noopener">보기</a>` : ""}</td></tr>`).join("")}</tbody>
  </table></div>`;
}

async function enterAdmin() {
  const code = $("#code").value.trim();
  if (!code) return alert("관리 비밀번호를 입력하세요.");
  if (LIVE) {
    SheetAPI.setCode(code);
    const r = await SheetAPI.call("check");
    if (!r.ok) return alert(r.error || "비밀번호가 맞지 않습니다.");
    await loadItems();
    loadMeetingForm();
    loadAdminStories();
    loadAdminPhotos();
    loadAdminReadBooks();
  }
  $("#gate").classList.add("hidden");
  $("#console").classList.remove("hidden");
  notice(LIVE ? "구글 시트와 연결되어 있습니다." : "연습 모드: 예시 데이터입니다. 새로고침하면 처음 상태로 돌아갑니다.");
  renderAdmin();
}

function initAdmin() {
  $("#enter").addEventListener("click", enterAdmin);
  $("#code").addEventListener("keydown", (e) => { if (e.key === "Enter") enterAdmin(); });
  const refresh = $("#refresh");
  if (refresh) refresh.addEventListener("click", async () => { await loadItems(); renderAdmin(); loadAdminStories(); loadAdminPhotos(); loadAdminReadBooks(); notice("새로 불러왔습니다."); });
  const meetingForm = $("#meeting-form");
  if (meetingForm) meetingForm.addEventListener("submit", saveMeeting);
  const sheetUrl = window.APP_CONFIG && window.APP_CONFIG.SHEET_URL;
  const openSheet = $("#open-sheet");
  if (openSheet && sheetUrl) { openSheet.href = sheetUrl; openSheet.classList.remove("hidden"); }
  document.querySelectorAll(".tab").forEach((btn) =>
    btn.addEventListener("click", () => {
      document.querySelectorAll(".tab").forEach((b) => b.classList.toggle("active", b === btn));
      ["proposals", "drafts", "threads", "records", "meeting", "stories", "photos", "readbooks"].forEach((t) =>
        $(`#tab-${t}`).classList.toggle("hidden", t !== btn.dataset.tab)
      );
    })
  );
}

// ---------- 오른쪽 아래 안내원 ----------
function initGuide() {
  const guide = $("#guide"), pop = $("#guide-pop"), toggle = $("#guide-toggle");
  if (!guide || !pop || !toggle) return;
  const setOpen = (open) => {
    pop.classList.toggle("hidden", !open);
    guide.classList.toggle("open", open);
    toggle.setAttribute("aria-expanded", String(open));
    toggle.setAttribute("aria-label", open ? "안내 메뉴 닫기" : "안내 메뉴 열기");
  };
  toggle.addEventListener("click", () => setOpen(pop.classList.contains("hidden")));
  $("#guide-close").addEventListener("click", () => { setOpen(false); toggle.focus(); });
  // 메뉴를 누르면 해당 부분으로 부드럽게 이동하고 말풍선은 닫기
  pop.querySelectorAll(".guide-menu a").forEach((a) => a.addEventListener("click", () => setOpen(false)));
  // 바깥을 누르거나 Esc 키를 누르면 닫기
  document.addEventListener("click", (e) => { if (!guide.contains(e.target)) setOpen(false); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !pop.classList.contains("hidden")) { setOpen(false); toggle.focus(); } });
}

if (document.body.dataset.page === "public") { renderPublic(); initGuide(); }
if (document.body.dataset.page === "gallery") renderGallery();
if (document.body.dataset.page === "readbooks") renderReadBooks();
if (document.body.dataset.page === "admin") initAdmin();
