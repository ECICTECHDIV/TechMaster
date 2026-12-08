/* ============================================================
 * app.js — 技服大師之路：遊戲邏輯
 * 依賴 data.js（CASES、RECS、QUIZ、BASIC）先載入。
 *
 * 三大類（依題目來源）：
 *   技服案例（技服報告）：案例分析 case ＋ 產品推薦 rec
 *   產品（技術手冊、DM）：產品觀念 quiz
 *   基礎（染整基礎教材）：基礎觀念 basic
 * 每題滿分 10 分。案例題：看線索（每條扣 1 分）→ 判斷主因（5 分）→ 開出對策（5 分）。
 * 綜合挑戰：每回合 10 題，四種題型混合。分類練習：選一大類，可再選小項，每回合 10 題。
 * 紀錄（最高分、答過的題目）存在這支手機的 localStorage。
 * ============================================================ */

const MIX = { case: 3, rec: 2, quiz: 3, basic: 2 };
const PRACTICE_N = 10;
const CLUE_COST = 1;
const STORE_KEY = "techDetective.v2";
const TYPES = {
  case: { name: "案例分析", pool: CASES },
  rec: { name: "產品推薦", pool: RECS },
  quiz: { name: "產品觀念", pool: QUIZ },
  basic: { name: "基礎觀念", pool: BASIC },
};
// 產品觀念題依出處分產品線
function prodLine(q) {
  const s = q.src;
  if (/冷壓|連續/.test(s)) return "冷壓染／連染";
  if (/Evercion/.test(s)) return "Evercion 反應性";
  if (/Everzol/.test(s)) return "Everzol 反應性";
  if (/Everacid|Everset/.test(s)) return "酸性染料";
  if (/Everdirect/.test(s)) return "直接染料";
  return "助劑";
}
// 分類圖示（線條 SVG）
const ICONS = {
  search: '<svg viewBox="0 0 24 24"><path d="M9 3h6l1 2h3v16H5V5h3z"/><circle cx="11.5" cy="12.5" r="3"/><path d="M13.7 14.7 16.5 17.5"/></svg>',
  flask: '<svg viewBox="0 0 24 24"><path d="M9 3h6M10 3v6L4.8 18.2A2 2 0 0 0 6.5 21h11a2 2 0 0 0 1.7-2.8L14 9V3"/><path d="M7.5 14h9"/></svg>',
  book: '<svg viewBox="0 0 24 24"><path d="M2.5 5.5c3-1.3 6.3-1.1 9.5 1 3.2-2.1 6.5-2.3 9.5-1v13c-3-1.3-6.3-1.1-9.5 1-3.2-2.1-6.5-2.3-9.5-1z"/><path d="M12 6.5v13"/></svg>',
};
function iconEl(name) {
  const sp = el("span", { class: "mode-ic" });
  sp.innerHTML = ICONS[name] || "";
  return sp;
}
const PROCS = ["浸染", "連染", "印花", "其他"];
const GROUPS = {
  report: {
    name: "技服案例", src: "技服報告", types: ["case", "rec"], color: "report", icon: "search",
    desc: "真實技服案件：判斷主因、開對策、推薦產品",
    subName: "製程", subs: PROCS, subOf: (q) => q.proc || "其他",
  },
  product: {
    name: "產品", src: "技術手冊、產品 DM", types: ["quiz"], color: "product", icon: "flask",
    desc: "永光各產品線的特性與應用觀念",
    subName: "產品線", subs: ["Everzol 反應性", "Evercion 反應性", "冷壓染／連染", "酸性染料", "直接染料", "助劑"], subOf: prodLine,
  },
  basic: {
    name: "基礎", src: "染整基礎教材", types: ["basic"], color: "basic", icon: "book",
    desc: "纖維、前處理、水質、色彩，以及各類染料的染色原理",
    subName: "主題", subs: ["纖維與前處理", "水質", "助劑", "染料分類", "色彩與配色", "化驗室作業", "直接染料", "酸性染料", "反應性染料", "分散染料", "連續染色"], subOf: (q) => q.cat,
  },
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
const store = Object.assign({ best: 0, rounds: 0, seen: {} }, loadStore());

// 從某題型抽 n 題：優先抽沒答過的；不夠時把該題型的紀錄清掉重新一輪
function draw(type, n, sub) {
  let pool = TYPES[type].pool;
  if (sub) pool = pool.filter((q) => sub.of(q) === sub.v);
  const seen = new Set(store.seen[type] || []);
  let fresh = pool.filter((q) => !seen.has(q.id));
  if (fresh.length < n) {
    if (!sub) store.seen[type] = [];
    fresh = pool.slice();
  }
  return shuffle(fresh).slice(0, n).map((q) => ({ type, q }));
}
// 從一大類抽 n 題，多種題型時平均分配
function drawGroup(gk, n, subV) {
  const g = GROUPS[gk];
  const sub = subV ? { of: g.subOf, v: subV } : null;
  const per = Math.ceil(n / g.types.length);
  let list = [];
  g.types.forEach((t) => (list = list.concat(draw(t, per, sub))));
  return shuffle(list).slice(0, n);
}
function groupPool(gk) {
  return GROUPS[gk].types.flatMap((t) => TYPES[t].pool);
}

/* ---------- 回報題目有誤：開 Google 表單，題號自動帶入 ---------- */
const REPORT_FORM = "https://docs.google.com/forms/d/e/1FAIpQLSet4l2NWhspNdrfcGw_e5o8jY-wYrT3fBtbg6ShUxlmmKitCA/viewform?usp=pp_url&entry.1418934242=";
function reportLink(q) {
  return el("a", { class: "report", href: REPORT_FORM + encodeURIComponent(q.id), target: "_blank", rel: "noopener" }, "這題好像有誤？回報");
}

/* ---------- 首頁 ---------- */
function renderHome() {
  $("#btnHome").hidden = true;
  showFooter(true);
  const app = $("#app");
  app.innerHTML = "";
  const total = Object.values(TYPES).reduce((n, t) => n + t.pool.length, 0);
  app.append(
    el("button", { class: "hero", onclick: () => startRound("mix") },
      el("div", { class: "hero-k" }, "綜合挑戰"),
      el("div", { class: "hero-t" }, "開始挑戰"),
      el("div", { class: "hero-d" }, "每回合 10 題，技服案例、產品、基礎混合出題，滿分 100 分。"),
      el("div", { class: "hero-s" }, `最高 ${store.best} 分 ・ 已玩 ${store.rounds} 回合 ・ 題庫 ${total} 題`)
    ),
    el("div", { class: "section-t" }, "分類練習"),
    ...Object.entries(GROUPS).map(([gk, g]) => {
      const n = groupPool(gk).length;
      const done = Math.min(n, g.types.reduce((k, t) => k + (store.seen[t] || []).length, 0));
      return el("button", { class: "mode g-" + g.color, onclick: () => renderPractice(gk) },
        iconEl(g.icon),
        el("div", { class: "mode-body" },
          el("h2", {}, g.name),
          el("p", {}, g.desc),
          el("div", { class: "mode-meta" }, el("span", {}, `${g.src}`), el("span", {}, `${done} / ${n} 題`)),
          el("div", { class: "mini-bar" }, el("i", { style: `width:${n ? (done / n) * 100 : 0}%` }))),
        el("span", { class: "mode-go" }, "›"));
    })
  );
}

/* ---------- 分類練習：選一大類，可再選小項 ---------- */
function renderPractice(gk) {
  $("#btnHome").hidden = false;
  showFooter(false);
  const g = GROUPS[gk];
  const pool = groupPool(gk);
  const subs = g.subs || [...new Set(pool.map(g.subOf))];
  const count = (v) => pool.filter((q) => g.subOf(q) === v).length;
  const app = $("#app");
  app.innerHTML = "";
  app.append(
    el("div", { class: "prac-head g-" + g.color },
      iconEl(g.icon),
      el("div", {},
        el("h3", { class: "title" }, g.name),
        el("div", { class: "muted small" }, `來源：${g.src} ・ 每回合最多 ${PRACTICE_N} 題`))),
    el("button", { class: "tile all g-" + g.color, onclick: () => startRound(gk, null) },
      el("b", {}, "全部混合"), el("span", {}, `${pool.length} 題`)),
    el("div", { class: "section-t" }, `依${g.subName}練習`),
    el("div", { class: "tiles" },
      ...subs.map((v) => (count(v) ? el("button", { class: "tile", onclick: () => startRound(gk, v) },
        el("b", {}, v), el("span", {}, `${count(v)} 題`)) : null))));
}
function showFooter(on) {
  const f = document.querySelector("footer");
  if (f) f.hidden = !on;
}

/* ---------- 回合控制 ---------- */
let round = null;
function startRound(mode, sub) {
  let list;
  if (mode === "mix") {
    list = shuffle(Object.entries(MIX).flatMap(([t, n]) => draw(t, n)));
  } else {
    list = drawGroup(mode, PRACTICE_N, sub || null);
  }
  round = { mode, sub: sub || null, list, i: 0, score: 0, wrong: [] };
  $("#btnHome").hidden = false;
  showFooter(false);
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
function optionBtn(text, j, picked, onPick, pos) {
  let cls = "opt choice";
  let mark = "ABCD"[pos] || "";
  if (picked !== null) {
    cls += j === 0 ? " ok" : j === picked ? " ng" : " dim";
    if (j === 0) mark = "✓";
    else if (j === picked) mark = "✗";
  }
  const b = el("button", { class: cls }, el("span", { class: "key" }, mark), el("span", { class: "txt" }, text));
  if (picked === null) b.addEventListener("click", () => onPick(j));
  else b.disabled = true;
  return b;
}
function afterAnswer(card, q, head, srcText, good) {
  card.append(
    el("div", { class: "explain" + (good ? " good" : "") }, el("div", { class: "h" }, head), q.ex,
      el("div", { class: "src" }, `出處：${srcText}（題號 ${q.id}）`),
      reportLink(q)),
    el("div", { class: "nextbar" },
      el("button", { class: "btn primary", onclick: nextQuestion },
        round.i < round.list.length - 1 ? "下一題 →" : "看結果"))
  );
}
function typeTag(type) {
  return el("span", { class: "tag type-" + type }, TYPES[type].name);
}

/* ---------- 案例題 ---------- */
function renderCase(q) {
  const st = { seen: 0, c: null, a: null, oc: shuffle([0, 1, 2, 3]), oa: shuffle([0, 1, 2, 3]) };
  const draw = (answered) => {
    const app = $("#app");
    app.innerHTML = "";
    const card = el("div", { class: "card" },
      el("div", { class: "tags" }, typeTag("case"), (st.a !== null || (round.sub && round.mode === "basic")) ? el("span", { class: "tag gray" }, q.cat) : null,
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
    st.oc.forEach((j, pos) => card.append(optionBtn(q.cause[j], j, st.c, (k) => { st.c = k; draw(); }, pos)));
    if (st.c !== null) {
      card.append(el("div", { class: "step" }, "3. 開出對策（5 分）"));
      st.oa.forEach((j, pos) => card.append(optionBtn(q.act[j], j, st.a, (k) => {
        st.a = k;
        st.pts = Math.max(0, (st.c === 0 ? 5 : 0) + (k === 0 ? 5 : 0) - st.seen * CLUE_COST);
        round.score += st.pts;
        if (st.c !== 0 || k !== 0) round.wrong.push({ type: "case", q, c: st.c, a: k });
        markSeen("case", q);
        draw(true);
      }, pos)));
    }
    if (st.a !== null) afterAnswer(card, q, `本題得分 ${st.pts} / 10　・　實際處理`, `${q.src} 技服報告`, st.pts === 10);
    app.append(...progress(), card);
    if (answered) { const ex = card.querySelector(".explain"); if (ex) ex.scrollIntoView({ behavior: "smooth", block: "center" }); }
  };
  draw();
}

/* ---------- 產品推薦題、觀念題（單選） ---------- */
function renderSingle(type, q) {
  const st = { a: null, order: shuffle([0, 1, 2, 3]) };
  const isRec = type === "rec";
  const draw = (answered) => {
    const app = $("#app");
    app.innerHTML = "";
    const card = el("div", { class: "card" },
      el("div", { class: "tags" }, typeTag(type), (st.a !== null || (round.sub && round.mode === "basic")) ? el("span", { class: "tag gray" }, q.cat) : null,
        (isRec || st.a !== null) ? el("span", { class: "tag gray" }, isRec ? `${q.src} 技服報告` : q.src) : null),
      el("h3", { class: "title" }, isRec ? q.t : q.q)
    );
    if (isRec) {
      card.append(el("p", { class: "desc" }, q.d),
        el("div", { class: "step" }, "你會推薦哪個產品？"));
    }
    st.order.forEach((j, pos) => card.append(optionBtn(q.o[j], j, st.a, (k) => {
      st.a = k;
      if (k === 0) round.score += 10;
      else round.wrong.push({ type, q, a: k });
      markSeen(type, q);
      draw(true);
    }, pos)));
    if (st.a !== null) {
      const head = st.a === 0 ? "答對了！" : "差一點。";
      afterAnswer(card, q, isRec ? `${head}　・　報告實際推薦` : head, isRec ? `${q.src} 技服報告` : q.src, st.a === 0);
    }
    app.append(...progress(), card);
    if (answered) { const ex = card.querySelector(".explain"); if (ex) ex.scrollIntoView({ behavior: "smooth", block: "center" }); }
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
  const title = round.mode === "mix" ? "綜合挑戰" : `${GROUPS[round.mode].name}${round.sub ? "・" + round.sub : ""}`;
  const app = $("#app");
  app.innerHTML = "";
  app.append(el("div", { class: "card", style: "text-align:center" },
    el("div", { class: "muted small" }, `${title} 完成`),
    el("div", { class: "score-big" }, `${round.score}`),
    el("div", { class: "muted small", style: "margin-bottom:10px" }, `滿分 ${full}${isBest ? "　・　新紀錄！" : ""}`),
    el("span", { class: "rank" }, rankOf(p)),
    el("div", { class: "row" },
      el("button", { class: "btn ghost", onclick: renderHome }, "回首頁"),
      el("button", { class: "btn primary", onclick: () => startRound(round.mode, round.sub) }, "再玩一回合"))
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
      el("div", { class: "src" }, `出處：${w.type !== "case" && w.type !== "rec" ? q.src : q.src + " 技服報告"}（題號 ${q.id}）`)));
    app.append(card);
  });
}

$("#btnHome").addEventListener("click", renderHome);
renderHome();
