// 구글 시트와 주고받는 기능 (4주차)
const SheetAPI = {
  url() {
    return (window.APP_CONFIG && window.APP_CONFIG.SHEET_API_URL) || "";
  },
  connected() {
    return !!this.url();
  },
  getCode() {
    try { return sessionStorage.getItem("adminCode") || ""; } catch (e) { return ""; }
  },
  setCode(code) {
    try { sessionStorage.setItem("adminCode", code); } catch (e) {}
  },
  async publicPosts() {
    const r = await fetch(this.url() + "?action=public");
    return r.json();
  },
  async stories() {
    const r = await fetch(this.url() + "?action=stories");
    return r.json();
  },
  // 누구나 쓰는 글이라 비밀번호를 보내지 않음
  async addStory(story) {
    const r = await fetch(this.url(), {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(Object.assign({ action: "addStory" }, story))
    });
    return r.json();
  },
  // 글쓴이가 글 비밀번호로 고치기 (관리 비밀번호는 보내지 않음)
  async editStory(story) {
    const r = await fetch(this.url(), {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(Object.assign({ action: "editStory" }, story))
    });
    return r.json();
  },
  async photos() {
    const r = await fetch(this.url() + "?action=photos");
    return r.json();
  },
  // 누구나 올리는 사진이라 관리 비밀번호를 보내지 않음
  async addPhoto(photo) {
    const r = await fetch(this.url(), {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(Object.assign({ action: "addPhoto" }, photo))
    });
    return r.json();
  },
  async readBooks() {
    const r = await fetch(this.url() + "?action=readbooks");
    return r.json();
  },
  // 누구나 등록하는 읽은 책이라 관리 비밀번호를 보내지 않음
  async addReadBook(book) {
    const r = await fetch(this.url(), {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(Object.assign({ action: "addReadBook" }, book))
    });
    return r.json();
  },
  // 올린 사람이 사진 비밀번호로 고치기 (관리 비밀번호는 보내지 않음)
  async editPhoto(photo) {
    const r = await fetch(this.url(), {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(Object.assign({ action: "editPhoto" }, photo))
    });
    return r.json();
  },
  // 드라이브에 저장된 사진 주소 (w = 가로 크기)
  photoSrc(fileId, w = 800) {
    return "https://drive.google.com/thumbnail?id=" + encodeURIComponent(fileId) + "&sz=w" + w;
  },
  async meeting() {
    const r = await fetch(this.url() + "?action=meeting");
    return r.json();
  },
  async call(action, payload = {}) {
    const r = await fetch(this.url(), {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(Object.assign({ action, code: this.getCode() }, payload))
    });
    return r.json();
  }
};
