/* ============================================================
 * app.js — 技服大師之路：遊戲邏輯
 * 依賴 data.js（CASES、RECS、QUIZ）先載入。
 *
 * 題型（每題滿分 10 分）：
 *   case 案例分析：看線索（每條扣 1 分）→ 判斷主因（5 分）→ 開出對策（5 分）
 *   rec  產品推薦：依客戶情境選出報告實際推薦的產品（10 分）
 *   quiz 觀念快答：技術手冊與產品 DM 觀念題（10 分）
 * 綜合挑戰：每回合 3 案例 + 3 推薦 + 4 觀念，共 10 題 100 分。
 * 分類練習：選一種題型（可再選主題），每回合 10 題。
 * 紀錄（最高分、答過的題目）存在這支手機的 localStorage。
 * ============================================================ */

const MIX = { case: 3, rec: 3, quiz: 4 };
const PRACTICE_N = 10;
const CLUE_COST = 1;
const STORE_KEY = "techDetective.v2";
const TYPES = {
  case: { name: "案例分析", pool: CASES, desc: "真實技服案件：看線索、判斷主因、開對策" },
  rec: { name: "產品推薦", pool: RECS, desc: "依客戶需求，選出報告中實際推薦的產品" },
  quiz: { name: "觀念快答", pool: QUIZ, desc: "技術手冊與產品 DM 的原理和應用觀念" },
};

/* ---------- 小工具 ---------- */
const $ = (sel) => document.querySelector(sel);
function el(tag, attrs = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "class") n.className = v;
    else if (k === "onclick") n.addEventListener("click", v);
    else n.setAttribute(k, v);
  }
  kids.flat().forEach((c) => c != null && n.append(c.nodeType ? c : document.createTextNode(c)));
  return n;
}
function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
function toast(msg) {
  const t = $("#toast");
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.remove("show"), 2400);
}

/* ---------- 紀錄（localStorage，讀寫失敗就當沒有紀錄） ---------- */
function loadStore() {
  try { return JSON.parse(localStorage.getItem(STORE_KEY)) || {}; } catch (e) { return {}; }
}
function saveStore() {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(store)); } catch (e) {}
}
const store = Object.assign({ best: 0, rounds: 0, seen: { case: [], rec: [], quiz: [] } }, loadStore());

// 從某題型抽 n 題：優先抽沒答過的；不夠時把該題型的紀錄清掉重新一輪
function draw(type, n, filterCat, proc) {
  let pool = TYPES[type].pool;
  if (proc) pool = pool.filter((q) => (q.proc || "其他") === proc);
  if (filterCat) pool = pool.filter((q) => q.cat === filterCat);
  const seen = new Set(store.seen[type] || []);
  let fresh = pool.filter((q) => !seen.has(q.id));
  if (fresh.length < n) {
    if (!filterCat && !proc) store.seen[type] = [];
    fresh = pool.slice();
  }
  return shuffle(fresh).slice(0, n).map((q) => ({ type, q }));
}

/* ---------- 回報題目有誤：開 Google 表單，題號自動帶入 ---------- */
const REPORT_FORM = "https://docs.google.com/forms/d/e/1FAIpQLSet4l2NWhspNdrfcGw_e5o8jY-wYrT3fBtbg6ShUxlmmKitCA/viewform?usp=pp_url&entry.1418934242=";
function reportLink(q) {
  return el("a", { class: "report", href: REPORT_FORM + encodeURIComponent(q.id), target: "_blank", rel: "noopener" }, "這題好像有誤？回報");
}

/* ---------- 首頁 ---------- */
function renderHome() {
  $("#btnHome").hidden = true;
  const app = $("#app");
  app.innerHTML = "";
  const total = CASES.length + RECS.length + QUIZ.length;
  app.append(
    el("button", { class: "hero", onclick: () => startRound("mix") },
      el("div", { class: "hero-k" }, "綜合挑戰"),
      el("div", { class: "hero-t" }, "開始挑戰"),
      el("div", { class: "hero-d" },
        `每回合 10 題：${MIX.case} 題案例、${MIX.rec} 題產品推薦、${MIX.quiz} 題觀念，滿分 100 分。`),
      el("div", { class: "hero-s" }, `最高 ${store.best} 分 ・ 已玩 ${store.rounds} 回合 ・ 題庫 ${total} 題`)
    ),
    el("div", { class: "section-t" }, "分類練習"),
    ...Object.entries(TYPES).map(([type, t]) =>
      el("button", { class: "mode", onclick: () => renderPractice(type) },
        el("h2", {}, t.name),
        el("p", {}, t.desc),
        el("div", { class: "stat" }, `${t.pool.length} 題 ・ 本輪已玩 ${(store.seen[type] || []).length} 題`)))
  );
}

/* ---------- 分類練習：案例、推薦題依製程分；觀念題依主題分 ---------- */
const PROCS = ["浸染", "連染", "印花", "其他"];
function renderPractice(type) {
  $("#btnHome").hidden = false;
  const t = TYPES[type];
  const hasProc = t.pool.some((q) => q.proc);
  const groups = hasProc ? PROCS : [...new Set(t.pool.map((q) => q.cat))];
  const count = (g) => t.pool.filter((q) => (hasProc ? (q.proc || "其他") : q.cat) === g).length;
  const start = (g) => (hasProc ? startRound(type, null, g) : startRound(type, g));
  const app = $("#app");
  app.innerHTML = "";
  app.append(el("div", { class: "card" },
    el("div", { class: "tags" }, el("span", { class: "tag" }, "分類練習")),
    el("h3", { class: "title" }, t.name),
    el("p", { class: "desc muted" }, `${t.desc}。選一個${hasProc ? "製程" : "主題"}開始，每回合最多 ${PRACTICE_N} 題。`),
    el("div", { class: "chips" },
      el("button", { class: "chip on", onclick: () => startRound(type, null) }, `全部（${t.pool.length}）`),
      ...groups.map((g) => (count(g) ? el("button", { class: "chip", onclick: () => start(g) }, `${g}（${count(g)}）`) : null)))));
}

/* ---------- 回合控制 ---------- */
let round = null;
function startRound(mode, cat, proc) {
  let list;
  if (mode === "mix") {
    list = shuffle([...draw("case", MIX.case), ...draw("rec", MIX.rec), ...draw("quiz", MIX.quiz)]);
  } else {
    list = draw(mode, PRACTICE_N, cat || null, proc || null);
  }
  round = { mode, cat: cat || null, proc: proc || null, list, i: 0, score: 0, wrong: [] };
  $("#btnHome").hidden = false;
  window.scrollTo(0, 0);
  renderQuestion();
}
function nextQuestion() {
  round.i++;
  window.scrollTo(0, 0);
  if (round.i >= round.list.length) renderResult();
  else renderQuestion();
}
function markSeen(type, q) {
  const arr = store.seen[type] || (store.seen[type] = []);
  if (!arr.includes(q.id)) arr.push(q.id);
  saveStore();
}
function progress() {
  const total = round.list.length;
  return [
    el("div", { class: "progress" },
      el("span", {}, `第 ${round.i + 1} / ${total} 題`),
      el("span", {}, `得分 ${round.score}`)),
    el("div", { class: "bar" }, el("i", { style: `width:${(round.i / total) * 100}%` })),
  ];
}
function renderQuestion() {
  const { type, q } = round.list[round.i];
  if (type === "case") renderCase(q);
  else renderSingle(type, q);
}

// 選項按鈕：picked 為 null 時可點；作答後標示對錯（index 0 為正解）
function optionBtn(text, j, picked, onPick) {
  let cls = "opt";
  if (picked !== null) cls += j === 0 ? " ok" : j === picked ? " ng" : " dim";
  const b = el("button", { class: cls }, text);
  if (picked === null) b.addEventListener("click", () => onPick(j));
  else b.disabled = true;
  return b;
}
function afterAnswer(card, q, head, srcText) {
  card.append(
    el("div", { class: "explain" }, el("div", { class: "h" }, head), q.ex,
      el("div", { class: "src" }, `出處：${srcText}（題號 ${q.id}）`)),
    el("div", { class: "row" },
      el("button", { class: "btn primary", onclick: nextQuestion },
        round.i < round.list.length - 1 ? "下一題" : "看結果")),
    reportLink(q)
  );
}
function typeTag(type) {
  return el("span", { class: "tag type-" + type }, TYPES[type].name);
}

/* ---------- 案例題 ---------- */
function renderCase(q) {
  const st = { seen: 0, c: null, a: null, oc: shuffle([0, 1, 2, 3]), oa: shuffle([0, 1, 2, 3]) };
  const draw = () => {
    const app = $("#app");
    app.innerHTML = "";
    const card = el("div", { class: "card" },
      el("div", { class: "tags" }, typeTag("case"), (st.a !== null || round.cat) ? el("span", { class: "tag gray" }, q.cat) : null,
        el("span", { class: "tag gray" }, `${q.src} 技服報告`)),
      el("h3", { class: "title" }, q.t),
      el("p", { class: "desc" }, q.d),
      el("div", { class: "step" }, `1. 調查線索（每看一條扣 ${CLUE_COST} 分，依序開啟）`)
    );
    q.clues.forEach(([k, v], j) => {
      if (j < st.seen) card.append(el("div", { class: "opt clue-open" }, el("b", {}, k), v));
      else {
        const locked = st.c !== null || j !== st.seen;
        card.append(el("button", {
          class: "opt clue-lock" + (locked ? " dim" : ""),
          onclick: () => { if (!locked) { st.seen++; draw(); } },
        }, `🔍 查看「${k}」`));
      }
    });
    card.append(el("div", { class: "step" }, "2. 判斷主因（5 分）"));
    st.oc.forEach((j) => card.append(optionBtn(q.cause[j], j, st.c, (k) => { st.c = k; draw(); })));
    if (st.c !== null) {
      card.append(el("div", { class: "step" }, "3. 開出對策（5 分）"));
      st.oa.forEach((j) => card.append(optionBtn(q.act[j], j, st.a, (k) => {
        st.a = k;
        st.pts = Math.max(0, (st.c === 0 ? 5 : 0) + (k === 0 ? 5 : 0) - st.seen * CLUE_COST);
        round.score += st.pts;
        if (st.c !== 0 || k !== 0) round.wrong.push({ type: "case", q, c: st.c, a: k });
        markSeen("case", q);
        draw();
      })));
    }
    if (st.a !== null) afterAnswer(card, q, `本題得分 ${st.pts}　｜　實際處理`, `${q.src} 技服報告`);
    app.append(...progress(), card);
  };
  draw();
}

/* ---------- 產品推薦題、觀念題（單選） ---------- */
function renderSingle(type, q) {
  const st = { a: null, order: shuffle([0, 1, 2, 3]) };
  const isRec = type === "rec";
  const draw = () => {
    const app = $("#app");
    app.innerHTML = "";
    const card = el("div", { class: "card" },
      el("div", { class: "tags" }, typeTag(type), (st.a !== null || round.cat) ? el("span", { class: "tag gray" }, q.cat) : null,
        (isRec || st.a !== null) ? el("span", { class: "tag gray" }, isRec ? `${q.src} 技服報告` : q.src) : null),
      el("h3", { class: "title" }, isRec ? q.t : q.q)
    );
    if (isRec) {
      card.append(el("p", { class: "desc" }, q.d),
        el("div", { class: "step" }, "你會推薦哪個產品？"));
    }
    st.order.forEach((j) => card.append(optionBtn(q.o[j], j, st.a, (k) => {
      st.a = k;
      if (k === 0) round.score += 10;
      else round.wrong.push({ type, q, a: k });
      markSeen(type, q);
      draw();
    })));
    if (st.a !== null) {
      const head = st.a === 0 ? "答對了！" : "差一點。";
      afterAnswer(card, q, isRec ? `${head}　｜　報告實際推薦` : head, isRec ? `${q.src} 技服報告` : q.src);
    }
    app.append(...progress(), card);
  };
  draw();
}

/* ---------- 結算 ---------- */
function rankOf(p) {
  if (p >= 0.9) return "技服大師";
  if (p >= 0.75) return "資深技服";
  if (p >= 0.55) return "合格技服";
  return "見習技服";
}
function renderResult() {
  const full = round.list.length * 10;
  const p = round.score / full;
  let isBest = false;
  if (round.mode === "mix") {
    store.rounds++;
    if (round.score > store.best) { store.best = round.score; isBest = true; }
    saveStore();
  }
  const title = round.mode === "mix" ? "綜合挑戰" : `${TYPES[round.mode].name}${round.proc ? "・" + round.proc : ""}${round.cat ? "・" + round.cat : ""}`;
  const app = $("#app");
  app.innerHTML = "";
  app.append(el("div", { class: "card", style: "text-align:center" },
    el("div", { class: "muted small" }, `${title} 完成`),
    el("div", { class: "score-big" }, `${round.score}`),
    el("div", { class: "muted small", style: "margin-bottom:10px" }, `滿分 ${full}${isBest ? "　・　新紀錄！" : ""}`),
    el("span", { class: "rank" }, rankOf(p)),
    el("div", { class: "row" },
      el("button", { class: "btn ghost", onclick: renderHome }, "回首頁"),
      el("button", { class: "btn primary", onclick: () => startRound(round.mode, round.cat, round.proc) }, "再玩一回合"))
  ));
  renderReview(app);
}

/* ---------- 錯題回顧：列出這回合答錯的題目、你的答案、正確答案與解析 ---------- */
function renderReview(app) {
  if (!round.wrong.length) {
    app.append(el("div", { class: "card", style: "text-align:center" }, el("div", { class: "muted" }, "這回合全部答對，沒有錯題。")));
    return;
  }
  app.append(el("div", { class: "section-t" }, `錯題回顧（${round.wrong.length} 題）`));
  round.wrong.forEach((w) => {
    const q = w.q;
    const lines = [];
    if (w.type === "case") {
      if (w.c !== 0) lines.push(["主因", q.cause[w.c], q.cause[0]]);
      if (w.a !== 0) lines.push(["對策", q.act[w.a], q.act[0]]);
    } else {
      lines.push(["", q.o[w.a], q.o[0]]);
    }
    const card = el("div", { class: "card review" },
      el("div", { class: "tags" }, typeTag(w.type), el("span", { class: "tag gray" }, q.cat)),
      el("h3", { class: "title" }, q.t || q.q));
    lines.forEach(([label, mine, right]) => {
      card.append(
        el("div", { class: "rv ng" }, el("b", {}, label ? `${label}・你的答案` : "你的答案"), mine),
        el("div", { class: "rv ok" }, el("b", {}, label ? `${label}・正確答案` : "正確答案"), right));
    });
    card.append(el("div", { class: "explain" }, q.ex,
      el("div", { class: "src" }, `出處：${w.type === "quiz" ? q.src : q.src + " 技服報告"}（題號 ${q.id}）`)));
    app.append(card);
  });
}

$("#btnHome").addEventListener("click", renderHome);
renderHome();
