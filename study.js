"use strict";
const $ = (id) => document.getElementById(id),
  text = $("input-text"),
  KEY = "kotopapa-loop-3";
let db = { version: 3, decks: [], days: {}, sound: true },
  active = null,
  editing = "",
  parts = [],
  auto = true,
  dirty = false,
  timer,
  session;
function tell(msg) {
  clearTimeout(timer);
  $("toast").hidden = false;
  $("toast").textContent = msg;
  timer = setTimeout(() => ($("toast").hidden = true), 4500);
}
// Only an explicitly confirmed restore may replace unreadable or stale data.
let lastStored;
function writeData(next, restore = false) {
  if (!restore && (lastStored === undefined || localStorage.getItem(KEY) !== lastStored)) {
    tell("保存データを読み込めないか、別の画面で変更されています。入力を控えてから再読み込みしてください。");
    return false;
  }
  const encoded = JSON.stringify(next);
  localStorage.setItem(KEY, encoded);
  lastStored = encoded;
  return true;
}
function replaceLibrary(items) {
  const next = { ...db, decks: items };
  if (!store(next)) return false;
  db = next;
  return true;
}
function store(next = db) {
  try {
    return writeData(next);
  } catch {
    tell("端末に保存できませんでした。設定からファイルに保存してください。");
    return false;
  }
}
function validate(x) {
  const str = (v) => typeof v === "string",
    num = (v) => Number.isSafeInteger(v) && v >= 0;
  if (
    x?.version !== 3 ||
    !Array.isArray(x.decks) ||
    !x.days ||
    Array.isArray(x.days) ||
    typeof x.days !== "object" ||
    typeof x.sound !== "boolean"
  )
    throw Error();
  const ids = new Set();
  for (const b of x.decks) {
    if (
      !str(b.id) ||
      !b.id ||
      ids.has(b.id) ||
      !str(b.name) ||
      !str(b.subject) ||
      (b.reviewDate !== undefined && (!str(b.reviewDate) || !/^\d{4}-\d{2}-\d{2}$/.test(b.reviewDate))) ||
      !Array.isArray(b.parts) ||
      !b.parts.every((t) => str(t.s) && t.hide === true && t.s.trim()) ||
      !b.parts.some((t) => t.hide && t.s.trim()) ||
      !Array.isArray(b.weak) ||
      !b.weak.every((i) => num(i) && b.parts[i]?.hide) ||
      !num(b.total) ||
      !num(b.right) ||
      b.right > b.total
    )
      throw Error();
    if (b.run) checkRun(b);
    ids.add(b.id);
  }
  for (const [k, v] of Object.entries(x.days))
    if (!/^\d{4}-\d\d-\d\d$/.test(k) || !num(v.total) || !num(v.right) || v.right > v.total)
      throw Error();
  return x;
}
try {
  const old = localStorage.getItem(KEY);
  lastStored = old;
  if (old) db = validate(JSON.parse(old));
} catch {
  lastStored = undefined;
  tell("保存データを読み込めません。設定でバックアップをご確認ください。");
}
const el = (tag, s = "", cls = "") => {
  const e = document.createElement(tag);
  e.textContent = s;
  e.className = cls;
  return e;
};
function btn(parent, label, action, cls = "") {
  const b = el("button", label, cls);
  b.onclick = action;
  parent.append(b);
  return b;
}
function day(n = 0) {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
}
function streak() {
  let n = 0,
    i = db.days[day()] ? 0 : 1;
  while (db.days[day(i++)]) n++;
  return n;
}
const accuracy = (b) => (b.total ? Math.round((100 * b.right) / b.total) + "%" : "未採点");
const blanks = (b) => b.parts.flatMap((t, i) => (t.hide ? [i] : []));
const saved = () => db.decks.includes(active);
function go(id) {
  stopVoice();
  pauseClock();
  document.querySelectorAll("main>section").forEach((x) => (x.hidden = x.id !== id));
  document
    .querySelectorAll("nav button")
    .forEach((b) =>
      b.setAttribute(
        "aria-current",
        b.dataset.nav ===
          ({ choose: "library", learn: "library", result: "library", samples: "home" }[id] || id)
          ? "page"
          : "false",
      ),
    );
  $("toast").hidden = true;
  if (id === "home") home();
  if (id === "library") library();
  if (id === "stats") stats();
  if (id === "edit") {
    $("editHeading").textContent = editing ? "教材を編集" : "教材を作る";
    subjects();
    $("save").textContent = editing ? "この教材を更新 →" : "保存して学習方法を選ぶ →";
  }
  $("sound").checked = db.sound;
  window.scrollTo(0, 0);
}
document.querySelectorAll("[data-nav]").forEach((b) => (b.onclick = () => go(b.dataset.nav)));
$("about").onclick = () => $("profile").showModal();
$("profile").onclick = (e) => {
  if (e.target === $("profile")) $("profile").close();
};
$("sound").onchange = () => {
  db.sound = $("sound").checked;
  store();
};
function reviewLabel(b) {
  if (!b.reviewDate) return "復習日未設定";
  return (b.reviewDate <= day() ? "復習の時期です " : "次回復習 ") + b.reviewDate;
}
$("reviewDate").onclick = (event) => {
  const offset = event.target.dataset.days;
  if (!saved() || !offset) return;
  const next = { ...active };
  if (+offset) next.reviewDate = day(-Number(offset));
  else delete next.reviewDate;
  if (!replaceLibrary(db.decks.map(b => b === active ? next : b))) return;
  active = next;
  $("reviewStatus").textContent = reviewLabel(active);
};
function card(root, b, action) {
  const e = btn(root, "", action, "book");
  e.append(
    el("b", b.name),
    el(
      "small",
      (b.run ? "途中から再開 ・ " : "") +
        b.subject +
        " ・ " +
        blanks(b).length +
        "行 ・ " +
        accuracy(b) +
        (b.weak.length ? " ・ 苦手 " + b.weak.length + "行" : ""),
    ),
  );
  if (b.reviewDate) e.append(el("small", reviewLabel(b)));
}
function home() {
  $("today").textContent =
    "今日 " +
    (db.days[day()]?.total || 0) +
    "行　｜　連続 " +
    streak() +
    "日　｜　教材 " +
    db.decks.length +
    "件";
  $("demo").hidden = !!db.decks.length;
  const r = $("recent");
  r.replaceChildren();
  if (db.decks.length) {
    r.append(el("h2", "最近の教材"));
    for (const b of db.decks.slice(0, 3)) card(r, b, () => choose(b));
  }
  const count = db.decks.reduce((n, b) => n + b.weak.length, 0);
  $("weak").hidden = !count;
  $("weak").textContent = "苦手な行を復習（" + count + "行）";
}
$("weak").onclick = () => {
  const list = db.decks.filter((b) => b.weak.length);
  if (list.length === 1) {
    active = list[0];
    begin(active.weak);
  } else {
    go("stats");
    $("reviews").scrollIntoView();
  }
};
function subjects() {
  const s = [...new Set(db.decks.map((b) => b.subject))];
  $("subjects").replaceChildren(...s.map((x) => new Option(x, x)));
  return s;
}
function library() {
  const f = $("filter"),
    v = f.value;
  f.replaceChildren(new Option("全科目", ""), ...subjects().map((x) => new Option(x, x)));
  f.value = subjects().includes(v) ? v : "";
  list();
}
function list() {
  const root = $("books");
  root.replaceChildren();
  for (const b of [...db.decks].sort((a,b) => Number(!!b.reviewDate && b.reviewDate <= day()) - Number(!!a.reviewDate && a.reviewDate <= day())))
    if (
      (!$("filter").value || b.subject === $("filter").value) &&
      (b.name + " " + b.subject).toLowerCase().includes($("search").value.toLowerCase())
    )
      card(root, b, () => choose(b));
  if (!root.children.length)
    root.append(
      el("p", db.decks.length ? "一致する教材がありません。" : "作成した教材がここに並びます。"),
    );
}
$("filter").onchange = $("search").oninput = list;
function stats() {
  const days = Object.entries(db.days).sort().reverse(),
    all = { total: 0, right: 0 };
  for (const [, v] of days) {
    all.total += v.total;
    all.right += v.right;
  }
  const week = Array.from({length:7}, (_,i)=>db.days[day(i)]).filter(Boolean);
  const sum = key => week.reduce((n,x)=>n+x[key],0);
  const r = $("numbers");
  r.replaceChildren();
  for (const [title, value] of [
    ["今日の回答", (db.days[day()]?.total || 0) + "行"],
    ["連続学習", streak() + "日"],
    ["直近7日間", sum("total")+"行"],
    ["7日間の成功率", accuracy({total:sum("total"),right:sum("right")})],
    ["累計成功率", accuracy(all)],
    ["苦手な行", db.decks.reduce((n, b) => n + b.weak.length, 0) + "行"],
  ]) {
    const tile = el("div", title);
    tile.append(el("strong", value));
    r.append(tile);
  }
  $("days").replaceChildren(
    ...days
      .slice(0, 14)
      .map(([k, v]) => el("p", k + "　" + v.right + " / " + v.total + " 行成功　" + accuracy(v))),
  );
  if (days.filter(([,v])=>v.total>0).length > 1) {
    const [now, prev] = days.filter(([,v])=>v.total>0).map((x) => x[1]);
    const diff = Math.round((now.right * 100) / now.total) - Math.round((prev.right * 100) / prev.total);
    $("days").prepend(
      el("p", "直近の学習日の成功率　前回比 " + (diff > 0 ? "+" : "") + diff + "ポイント"),
    );
  }
  if (!days.length) $("days").textContent = "採点すると記録が残ります。";
  $("reviews").replaceChildren();
  for (const b of db.decks)
    if (b.weak.length)
      card($("reviews"), b, () => {
        active = b;
        begin(b.weak);
      });
  if (!$("reviews").children.length) $("reviews").textContent = "今は復習する行はありません。";
}
let recorder = null,
  advanceTimer,
  clock = null,
  revealed = false,
  assisted = false,
  selection = [];
const recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2);
function checkRun(b) {
  const r = b.run;
  for (const list of [r.initial, r.queue, r.next, r.missed]) {
    if (
      !Array.isArray(list) ||
      !list.every((i) => Number.isInteger(i) && i >= 0 && i < b.parts.length) ||
      new Set(list).size !== list.length
    )
      throw Error();
  }
  if (
    !r.initial.length ||
    !r.queue.length ||
    !Number.isInteger(r.pos) ||
    r.pos < 0 ||
    r.pos >= r.queue.length ||
    !Number.isInteger(r.round) ||
    r.round < 1 ||
    !Number.isFinite(r.ms) ||
    r.ms < 0
  )
    throw Error();
}
function count() {
  const mode = $("split").value;
  parts = text.value
    .split(
      mode === "line"
        ? /\r?\n/
        : /\n+|(?<=[。！？!?])(?=[^。！？!?」』”])|(?<=\.)\s+|(?<=[。！？][」』”])/u,
    )
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => ({ s, hide: true }));
  $("count").textContent = text.value.length + "文字 ・ " + parts.length + "行";
  $("preview").replaceChildren(...parts.map((t) => el("li", t.s)));
}
for (const id of ["title", "subject", "input-text", "split"])
  $(id).oninput = () => {
    dirty = true;
    count();
  };
function reset(b) {
  if (dirty && !confirm("編集中の文章を置き換えますか？")) return false;
  dirty = false;
  editing = b?.id || "";
  text.value = b?.parts.map((t) => t.s).join("\n") || "";
  $("title").value = b?.name || "";
  $("subject").value = b?.subject || "";
  $("split").value = "line";
  $("study-import-status").textContent = "";
  count();
  go("edit");
  return true;
}
$("clear").onclick = $("create").onclick = $("fresh").onclick = () => reset();
function pick(type) {
  if (!$("home").hidden) {
    if (!reset()) return;
  } else if (text.value && !confirm("取り込んだ文章で入力欄を置き換えますか？")) return;
  const f = $("study-import-file");
  f.accept = type;
  f.click();
}
$("photo").onclick = () => pick("image/*");
$("pdf").onclick = () => pick(".pdf,.txt,.csv,.md,.html,.htm");
$("pick").onclick = () => pick("image/*,.pdf,.txt,.csv,.md,.html,.htm");
function deck(name, subject, rows) {
  return { name, subject, parts: rows, id: "", weak: [], total: 0, right: 0 };
}
function commit(persist) {
  count();
  if (!parts.length) {
    text.focus();
    return tell("暗唱したい文章を入力してください。");
  }
  const b = deck(
    $("title").value.trim() || parts[0].s.slice(0, 22),
    $("subject").value.trim() || "未分類",
    parts,
  );
  if (persist) {
    const prev = db.decks.find((x) => x.id === editing);
    if (prev && JSON.stringify(prev.parts) === JSON.stringify(parts))
      Object.assign(b, { reviewDate: prev.reviewDate, weak: prev.weak, total: prev.total, right: prev.right, run: prev.run });
    else if (
      prev &&
      (prev.total || prev.run) &&
      !confirm(
        "文章の変更により、この教材の練習位置と成績をリセットします。累計記録は残ります。続けますか？",
      )
    )
      return;
    b.id = prev?.id || uid();
    if (!replaceLibrary([b, ...db.decks.filter((x) => x !== prev)])) return;
    editing = b.id;
    dirty = false;
  } else b.trial = true;
  choose(b);
}
$("save").onclick = () => commit(true);
$("trial").onclick = () => commit(false);
function choose(b) {
  go("choose");
  active = b;
  session = null;
  $("bookTitle").textContent = b.name;
  $("info").textContent =
    b.subject +
    " ・ " +
    b.parts.length +
    "行 ・ " +
    (saved() ? "成功率 " + accuracy(b) : "お試し中（記録は残りません）");
  $("from").max = $("to").max = $("to").value = b.parts.length;
  $("from").value = 1;
  const chunk = $("chunk");
  chunk.replaceChildren(new Option("全行",""));
  const headings=b.parts.map((part,i)=>/^(?:#{1,4}\s+|第[0-9０-９一二三四五六七八九十百]+[章節]|【[^】]+】|chapter\s+\d+)/i.test(part.s)?i:-1).filter(i=>i>=0);
  $("chunkLabel").hidden=b.parts.length<=10&&headings.length===0;
  headings.forEach((i,n)=>{
    const option=new Option(b.parts[i].s.slice(0,32)+"（"+(i+1)+"〜"+(headings[n+1]||b.parts.length)+"行）","heading-"+i);
    option.dataset.start=i+1;option.dataset.end=headings[n+1]||b.parts.length;chunk.add(option);
  });
  for(let first=1;first<=b.parts.length;first+=10){
    const last=Math.min(first+9,b.parts.length);
    chunk.add(new Option(first+"〜"+last+"行　"+b.parts[first-1].s.slice(0,16),first));
  }
  chunk.onchange=()=>{
    const part=chunk.selectedOptions[0];if(part?.dataset.start){$("from").value=part.dataset.start;$("to").value=part.dataset.end;return;}
    $("from").value=chunk.value||1;
    $("to").value=chunk.value?Math.min(+chunk.value+9,b.parts.length):b.parts.length;
  };
  $("from").oninput=$("to").oninput=()=>chunk.selectedIndex=-1;
  $("resume").hidden = !b.run;
  if (b.run)
    $("resume").textContent =
      "続きから練習　ラウンド " + b.run.round + " ・ " + (b.run.pos + 1) + " / " + b.run.queue.length;
  $("drill").hidden = !b.weak.length;
  $("drill").textContent = "苦手な" + b.weak.length + "行だけ復習";
  $("revise").textContent = saved() ? "編集" : "編集して保存";
  $("duplicate").hidden = $("remove").hidden = !saved();
  $("choiceNote").textContent =
    "赤シートで読んでから、隠して言ってみよう。言えなかった行だけが次のラウンドに残ります。";
}
$("revise").onclick = () => (active.trial ? go("edit") : reset(active));
$("duplicate").onclick = () => {
  const b = deck(active.name + "（コピー）", active.subject, active.parts);
  b.id = uid();
  if (!replaceLibrary([b, ...db.decks])) return;
  choose(b);
};
$("remove").onclick = () => {
  if (confirm("「" + active.name + "」を削除しますか？")) {
    if (!replaceLibrary(db.decks.filter((x) => x !== active))) return;
    if (editing === active.id) editing = "";
    go("library");
  }
};
function range() {
  const a = +$("from").value,
    b = +$("to").value;
  if (!Number.isInteger(a) || !Number.isInteger(b) || a < 1 || b < a || b > active.parts.length) {
    tell("開始行と終了行を確認してください。");
    return [];
  }
  return Array.from({ length: b - a + 1 }, (_, i) => a + i - 1);
}
const samples = SAMPLE_TEXTS.map((s, i) =>
  deck(
    ["春はあけぼの", "寿限無", "Steve Jobs Speech", "定番お礼メール"][i],
    ["古典", "落語", "英語", "ビジネス"][i],
    s.split("\n").map((s) => ({ s, hide: true })),
  ),
);
samples.forEach((b) =>
  card($("sampleList"), b, () => {
    choose(b);
    sheet();
  }),
);
$("demo").onclick = () => {
  choose(samples[0]);
  sheet();
};
function sheet() {
  selection = range();
  if (!selection.length) return;
  go("learn");
  $("read").hidden = false;
  $("recall").hidden = $("bar").hidden = true;
  $("progress").textContent = "赤シート ・ " + selection.length + "行";
  const root = $("lines");
  root.replaceChildren();
  const toggles = selection.map((i) => {
    const b = btn(root, "", () => toggle(b.getAttribute("aria-pressed") !== "true"), "sheetLine");
    function toggle(mask) {
      b.setAttribute("aria-pressed", String(mask));
      b.textContent = i + 1 + "　" + (mask ? "タップして確認" : active.parts[i].s);
    }
    toggle(false);
    return toggle;
  });
  $("cover").onclick = () => toggles.forEach((fn) => fn(true));
  $("show").onclick = () => toggles.forEach((fn) => fn(false));
}
$("sheet").onclick = sheet;
$("begin").onclick = () => begin(range());
$("drill").onclick = () => begin(active.weak);
$("practice").onclick = () => begin(selection);
$("resume").onclick = () => begin([], true);
$("stop").onclick = $("other").onclick = () => choose(active);
function pauseClock() {
  if (clock !== null && session) {
    session.ms += Math.round(performance.now() - clock);
    clock = null;
    if (saved()) store();
  }
}
function begin(ids, resume = false) {
  if (!resume && !ids.length) return;
  if (!resume && active.run && !confirm("途中の練習を新しいラウンドに置き換えますか？")) return;
  go("learn");
  session = resume
    ? active.run
    : { initial: [...ids], queue: [...ids], next: [], missed: [], pos: 0, round: 1, ms: 0 };
  active.run = session;
  clock = performance.now();
  if (saved()) {
    db.decks = [active, ...db.decks.filter((x) => x !== active)];
    store();
  }
  $("read").hidden = true;
  $("recall").hidden = $("bar").hidden = false;
  draw();
}
function stopVoice() {
  clearTimeout(advanceTimer);
  const rec = recorder;
  recorder = null;
  try {
    rec?.abort();
    window.speechSynthesis?.cancel();
  } catch {}
  $("mic").textContent = recognition ? "マイクで判定する" : "マイク非対応 ・ ボタンで判定できます";
  $("mic").disabled = !recognition;
}
const index = () => session.queue[session.pos];
const line = () => active.parts[index()].s;
const live = () => !$("learn").hidden && !$("recall").hidden && !!session;
function draw() {
  stopVoice();
  revealed = assisted = false;
  $("yes").textContent = "言えた！";
  const i = index();
  $("round").textContent =
    session.round === 1 ? "第1ラウンド" : "復習ラウンド " + session.round + "　言えなかった行だけ";
  $("progress").textContent = session.pos + 1 + " / " + session.queue.length + " 行";
  $("bar").value = session.pos + 1;
  $("bar").max = session.queue.length;
  $("lineNo").textContent = active.name + " ・ " + (i + 1) + "行目";
  $("previous").textContent = i > 0 ? "前の行　" + active.parts[i - 1].s.slice(-30) : "";
  $("previous").hidden = !$("lead").checked || !i;
  $("transcript").textContent = "";
  flip(false);
  window.scrollTo(0, 0);
}
function flip(show) {
  revealed = show;
  $("answer").textContent = show ? line() : "声に出してみよう";
  $("guide").textContent = show ? "タップでもう一度隠す" : "タップで答え合わせ";
  $("card").classList.toggle("open", show);
  $("hint").disabled = show;
}
$("lead").onchange = () => ($("previous").hidden = !$("lead").checked || !index());
$("card").onclick = () => flip(!revealed);
$("hint").onclick = () => {
  assisted = true;
  $("yes").textContent = "言えた・再挑戦";
  $("answer").textContent =
    Array.from(line())
      .slice(0, Math.min(5, Math.ceil(Array.from(line()).length / 4)))
      .join("") + "…";
  $("guide").textContent = "ヒント使用 ・ 後でもう一度練習";
};
const language = () => (/[ぁ-んァ-ヶ一-龠]/.test(line()) ? "ja-JP" : "en-US");
$("listen").onclick = () => {
  if (!window.speechSynthesis || !window.SpeechSynthesisUtterance)
    return tell("読み上げ非対応のため、カードをタップして確認してください。");
  stopVoice();
  assisted = true;
  $("yes").textContent = "言えた・再挑戦";
  const u = new SpeechSynthesisUtterance(line());
  u.lang = language();
  u.onerror = () => {
    if (live() && assisted) tell("読み上げを中断しました。");
  };
  window.speechSynthesis.speak(u);
  $("guide").textContent = "お手本を使用 ・ 後でもう一度練習";
};
function grade(ok) {
  if (!live()) return;
  stopVoice();
  const i = index();
  ok = ok && !assisted;
  if (db.sound) playSound(ok ? "correct" : "wrong");
  active.weak = active.weak.filter((x) => x !== i);
  if (!ok) {
    active.weak.push(i);
    session.next.push(i);
    if (!session.missed.includes(i)) session.missed.push(i);
  }
  active.total++;
  if (ok) active.right++;
  if (saved()) {
    const dayStats = (db.days[day()] ??= { total: 0, right: 0 });
    dayStats.total++;
    if (ok) dayStats.right++;
  }
  if (++session.pos === session.queue.length) {
    if (!session.next.length) return finish();
    session.queue = session.next;
    session.next = [];
    session.pos = 0;
    session.round++;
  }
  if (saved()) store();
  draw();
}
$("yes").onclick = () => grade(true);
$("miss").onclick = () => grade(false);
function finish() {
  $("reviewDate").hidden = !saved();
  $("reviewStatus").textContent = reviewLabel(active);
  stopVoice();
  delete active.run;
  go("result");
  const r = session;
  $("score").textContent = r.initial.length + "行、すべて言えた！";
  $("cheer").textContent = r.missed.length
    ? "くり返した行も最後まで言えたね！"
    : "一度で言えたね。おつかれさま！";
  $("summary").textContent =
    r.round +
    "ラウンド　｜　初回成功 " +
    Math.round((1 - r.missed.length / r.initial.length) * 100) +
    "%　｜　" +
    Math.round(r.ms / 1000) +
    "秒";
  $("mistakes").replaceChildren();
  if (r.missed.length) $("mistakes").append(el("h2", "復習した行"));
  for (const i of r.missed) $("mistakes").append(el("p", i + 1 + "　" + active.parts[i].s));
  $("retry").hidden = !r.missed.length;
  if (saved()) store();
}
$("retry").onclick = () => begin(session.missed);
$("again").onclick = () => begin(session.initial);
document.addEventListener("keydown", (e) => {
  if (
    !live() ||
    e.isComposing ||
    e.altKey ||
    e.ctrlKey ||
    e.metaKey ||
    $("profile").open ||
    e.target.matches?.("input,select,textarea,summary")
  )
    return;
  if (![" ", "1", "2", "ArrowRight", "ArrowLeft"].includes(e.key)) return;
  e.preventDefault();
  if (e.repeat) return;
  if (e.key === " ") flip(!revealed);
  else grade(e.key === "1" || e.key === "ArrowRight");
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    stopVoice();
    pauseClock();
  } else if (live() && clock === null) clock = performance.now();
});
window.addEventListener("pagehide", () => {
  stopVoice();
  pauseClock();
});
function similarity(a, b) {
  const norm = (s) =>
    s
      .normalize("NFKC")
      .toLowerCase()
      .replace(/[\p{P}\p{Z}\s]/gu, "");
  a = norm(a);
  b = norm(b);
  if (!a || !b) return 0;
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 0; i < a.length; i++) {
    const next = [i + 1];
    for (let j = 0; j < b.length; j++)
      next.push(Math.min(row[j] + Number(a[i] !== b[j]), row[j + 1] + 1, next[j] + 1));
    row = next;
  }
  return 1 - row[b.length] / Math.max(a.length, b.length);
}
$("mic").onclick = () => {
  if (recorder) {
    stopVoice();
    return;
  }
  stopVoice();
  if (line().length > 1500) return tell("長い行は改行で分けてから音声判定をお試しください。");
  try {
    const rec = (recorder = new recognition());
    rec.lang = language();
    rec.interimResults = true;
    rec.continuous = false;
    $("mic").textContent = "聞き取り中 ・ 停止";
    $("transcript").textContent = "マイクに向かって話してください。";
    rec.onresult = (e) => {
      if (recorder !== rec || !live()) return;
      const results = Array.from(e.results),
        s = results.map((x) => x[0].transcript).join("");
      const score = similarity(line(), s.slice(0, 3000));
      $("transcript").textContent = "一致率 " + Math.round(score * 100) + "%　「" + s + "」";
      if (results.every((x) => x.isFinal) && score >= 0.75 && $("pass").checked && !assisted) {
        stopVoice();
        flip(true);
        advanceTimer = setTimeout(() => grade(true), 1000);
      }
    };
    rec.onerror = () => {
      if (recorder === rec) {
        stopVoice();
        $("transcript").textContent =
          "聞き取れませんでした。マイクの許可を確認するか、ボタンで判定してください。";
      }
    };
    rec.onend = () => {
      if (recorder === rec) {
        stopVoice();
        if ($("transcript").textContent.startsWith("マイクに"))
          $("transcript").textContent = "音声を確認できませんでした。";
      }
    };
    rec.start();
  } catch {
    stopVoice();
    tell("マイクを開始できません。ボタンで続けられます。");
  }
};
const appId = "loop", notice = tell, validateBackup = validate;
setupTransfer();
$("export").onclick = () => {
  const a = el("a");
  a.href = URL.createObjectURL(new Blob([JSON.stringify({ ...db, appId })], { type: "application/json" }));
  a.download = "recitation-" + day() + ".json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 3000);
};
$("restore").onclick = () => $("backup").click();
$("backup").onchange = async (e) => {
  const f = e.target.files[0];
  if (!f) return;
  try {
    const previousSave = localStorage.getItem(KEY);
    const buffer = await f.arrayBuffer();
    if (localStorage.getItem(KEY) !== previousSave) { return tell("読み込み中に保存内容が変更されました。上書きせず中止しました。最新の内容を確認してからやり直してください。"); }
    const x = restoreData(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(buffer)));
    if (!x) return;
    if (confirm("選択したファイル： " + f.name + "\n\n" + x.decks.length + "件のデータで現在の教材と記録を置き換えます。よろしいですか？")) {
      if (localStorage.getItem(KEY) !== previousSave) { return tell("読み込み中に保存内容が変更されました。上書きせず中止しました。最新の内容を確認してからやり直してください。"); }
      writeData(x, true);
      db = x;
      active = null;
      session = null;
      editing = "";
      $("search").value = "";
      go("library");
      tell("復元しました。");
    }
  } catch {
    tell("復元できません。ファイル形式と保存容量を確認してください。");
  } finally {
    e.target.value = "";
  }
};
count();
go("home");
if (location.protocol.startsWith("http") && "serviceWorker" in navigator) {
  navigator.serviceWorker
    .register("./sw.js", { updateViaCache: "none" })
    .then((reg) => reg.update())
    .catch(() => {});
  (async () => {
    try {
      const url = new URL("./__shared_data__", document.baseURI).href,
        cache = await caches.open("ansho-loop-share-v1"),
        response = await cache.match(url);
      if (!response) return;
      const x = await response.json(),
        s = [x.title, x.text, x.url].filter(Boolean).join("\n").trim();
      if (s && reset()) {
        text.value = s;
        text.oninput();
        await cache.delete(url);
      }
    } catch {}
  })();
}
