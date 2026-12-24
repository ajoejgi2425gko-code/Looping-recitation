"use strict";
const appNames = {
  audio: "音声暗記プレイヤー",
  loop: "ループ暗唱",
  quiz: "穴埋め暗記クイズ",
};

function restoreData(data) {
  if (Object.hasOwn(data, "appId")) {
    if (data.appId !== appId) {
      notice(
        "別アプリのバックアップは復元できません。教材の移行をご利用ください。",
      );
      return;
    }
  } else if (appId !== "audio" && data.version === 3) {
    if (appId === "quiz" && data.decks?.some((b) => b.run)) throw Error();
    if (
      !confirm(
        "旧形式のため作成元を自動判別できません。これは「" +
          appNames[appId] +
          "」で保存したバックアップですか？ 不明な場合はキャンセルしてください。",
      )
    )
      return;
  }
  return validateBackup(data);
}

function materialText(item, source) {
  if (typeof item.name !== "string" || typeof item.subject !== "string")
    throw Error();
  if (source === "audio") {
    if (typeof item.text !== "string") throw Error();
    return item.text;
  }
  if (
    !Array.isArray(item.parts) ||
    !item.parts.every(
      (p) =>
        typeof p.s === "string" &&
        typeof p.hide === "boolean" &&
        (source !== "loop" || (p.hide && p.s.trim())),
    )
  )
    throw Error();
  return item.parts.map((p) => p.s).join(source === "loop" ? "\n" : "");
}

function setupTransfer() {
  const picker = $("transferFile"),
    panel = $("transferPanel"),
    list = $("transferList");
  let pending,
    generation = 0;
  function clear() {
    generation++;
    pending = null;
    panel.hidden = true;
    list.replaceChildren();
    $("transferPreview").textContent = "";
  }
  function preview() {
    const item = pending[list.selectedIndex];
    $("transferPreview").textContent =
      item.name + "（" + item.subject + "）\n\n" + item.body;
  }
  list.onchange = preview;
  $("transferCancel").onclick = clear;
  $("restore").addEventListener("click", clear);
  $("transferOpen").onclick = () => {
    clear();
    picker.click();
  };
  picker.onchange = async () => {
    clear();
    const token = generation,
      file = picker.files[0];
    picker.value = "";
    if (!file) return;
    try {
      const data = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer()));
      if (token !== generation) return;
      const source = data.appId;
      if (
        typeof source !== "string" ||
        !Object.hasOwn(appNames, source) ||
        source === appId ||
        data.version !== (source === "audio" ? 8 : 3)
      )
        throw Error();
      const items = source === "audio" ? data.books : data.decks;
      if (!Array.isArray(items) || !items.length) throw Error();
      pending = items.map((item) => {
        const body = materialText(item, source);
        if (!body.trim()) throw Error();
        return { name: item.name, subject: item.subject, body };
      });
      pending.forEach((item, i) =>
        list.add(new Option(i + 1 + ". " + item.name, i)),
      );
      $("transferSource").textContent =
        appNames[source] + "から移行する教材を選び、内容を確認してください。";
      preview();
      panel.hidden = false;
    } catch {
      clear();
      notice(
        "教材を読み込めません。別の学習アプリで新しく保存した教材入りのバックアップを選んでください。",
      );
    }
  };
  $("transferAdd").onclick = () => {
    if (!pending) return;
    const { name, subject, body } = pending[list.selectedIndex];
    try {
      const raw = localStorage.getItem(KEY);
      if (
        raw !== null &&
        JSON.stringify(JSON.parse(raw)) !== JSON.stringify(db)
      )
        return notice(
          "保存内容が変わっています。再読み込みしてからやり直してください。",
        );
      const rows = body
        .split(/\r\n?|\n/)
        .map((s) => s.trim())
        .filter(Boolean);
      const entry =
        appId === "audio"
          ? make(name, subject, body)
          : {
              id: uid(),
              name,
              subject,
              total: 0,
              right: 0,
              weak: [],
              parts: rows.flatMap((s, i) =>
                appId === "quiz" && i
                  ? [
                      { s: "\n", hide: false },
                      { s, hide: true },
                    ]
                  : [{ s, hide: true }],
              ),
            };
      const field = appId === "audio" ? "books" : "decks";
      const next = validateBackup({ ...db, [field]: [entry, ...db[field]] });
      if (!writeData(next)) return;
      db = next;
    } catch {
      return notice("追加できません。保存容量と教材の形式を確認してください。");
    }
    clear();
    notice("教材を1件追加しました。");
  };
}
