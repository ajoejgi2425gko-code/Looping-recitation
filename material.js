const SAMPLE_TEXTS = [
  `春はあけぼの。ようよう白くなりゆく山ぎわ、少しあかりて、紫だちたる雲の細くたなびきたる。\n夏はよる。月のころはさらなり、闇もなお、ほたるの多く飛びちがいたる。\nまた、ただ一つ二つなど、ほのかにうち光りて行くもをかし。雨など降るもをかし。\n秋は夕暮れ。夕日のさして山のはいと近うなりたるに、鳥のねぐらへ行くとて、三つ四つ、二つ三つなど飛び急ぐさえあわれなり。\n冬はつとめて。雪の降りたるはいうべきにあらず、霜のいと白きも、またさらでもいと寒きに、火など急ぎおこして、炭持てわたるも、いとつきづきし。`,
  `寿限無、寿限無\n五劫のすりきれ\n海砂利水魚の\n水行末 雲来末 風来末\n食う寝るところに住むところ\nやぶらこうじのぶらこうじ\nパイポパイポ パイポのシューリンガン\nシューリンガンのグーリンダイ\nグーリンダイのポンポコナーのポンポコピーの\n長久命の長助`,
  `Your time is limited, so don't waste it living someone else's life.\nDon't be trapped by dogma — which is living with the results of other people's thinking.\nDon't let the noise of others' opinions drown out your own inner voice.\nAnd most important, have the courage to follow your heart and intuition.\nThey somehow already know what you truly want to become.\nEverything else is secondary.`,
  `平素は大変お世話になっております。\n恐れ入りますが、以下の件についてご確認いただけますでしょうか。\nご多忙のところ誠に恐縮ですが、ご対応のほどよろしくお願い申し上げます。\nご不明な点がございましたら、お気軽にお問い合わせください。\n引き続き、何卒よろしくお願いいたします。`,
];
function playSound(type) {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    if (type === "correct") {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.type = "sine";
      osc.frequency.setValueAtTime(523.25, now); // C5
      osc.frequency.setValueAtTime(659.25, now + 0.08); // E5
      gain.gain.setValueAtTime(0.12, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
      osc.start(now);
      osc.stop(now + 0.3);
    } else if (type === "wrong") {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(200, now);
      osc.frequency.setValueAtTime(150, now + 0.1);
      gain.gain.setValueAtTime(0.12, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
      osc.start(now);
      osc.stop(now + 0.3);
    } else if (type === "complete") {
      [523.25, 659.25, 783.99, 1046.5].forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.frequency.value = freq;
        gain.gain.setValueAtTime(0.1, now + idx * 0.09);
        gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.09 + 0.4);
        osc.start(now + idx * 0.09);
        osc.stop(now + idx * 0.09 + 0.4);
      });
    }
  } catch (e) {
    console.warn("Audio error", e);
  }
}
(() => {
  const input = document.getElementById("input-text");
  const status = document.getElementById("study-import-status");
  const fileInput = document.getElementById("study-import-file");
  if (!input || !status || !fileInput) return;
  const say = (s) => {
    status.textContent = s;
  };
  let originalText;
  const setText = (text, label) => {
    text = String(text || "")
      .replace(/\u0000/g, "")
      .trim();
    if (!text) {
      say("文字を読み取れませんでした。画像を鮮明にするか、テキストを貼り付けてください。");
      return false;
    }
    if(input.value!==originalText && !confirm("読み取り中に入力が変わりました。今の内容を取り込んだ文章で置き換えますか？")){
      say("取り込みを中止しました。入力はそのままです。");return false;
    }
    if(text.includes("\uFFFD") && !confirm("文字化けの可能性があります。UTF-8形式で保存し直すと改善することがあります。このまま取り込みますか？"))return false;
    input.value = text;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
    say(
      label +
        "を取り込みました（" +
        text.length.toLocaleString() +
        "文字）。読み取り間違いがないか確認してください。",
    );
    return true;
  };
  const htmlToText = (html) => {
    const doc = new DOMParser().parseFromString(html, "text/html");
    doc
      .querySelectorAll("script,style,noscript,nav,footer,header,aside,form,svg")
      .forEach((n) => n.remove());
    const main = doc.querySelector('article,main,[role="main"]') || doc.body;
    return (main ? main.innerText || main.textContent : doc.body.innerText || doc.body.textContent)
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  };
  async function loadScript(src, readyCheck, message) {
    if (readyCheck()) return;
    await new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = src;
      s.onload = resolve;
      s.onerror = () => reject(new Error(message));
      document.head.appendChild(s);
    });
    if (!readyCheck()) throw new Error(message);
  }
  async function getOcr() {
    await loadScript(
      "https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js",
      () => !!window.Tesseract,
      "OCRライブラリを読み込めません。インターネット接続を確認してください。",
    );
    return window.Tesseract;
  }
  async function recognizeImage(image, label) {
    say("OCRを準備しています…初回は日本語データの取得に時間がかかります。");
    const Tesseract = await getOcr();
    const result = await Tesseract.recognize(image, "jpn+eng", {
      logger: (m) => {
        if (m.status === "recognizing text")
          say("OCRで文字を読み取り中… " + Math.round((m.progress || 0) * 100) + "%");
        else if (m.status === "loading language traineddata") say("日本語のOCRデータを準備中…");
      },
    });
    setText(result.data && result.data.text, label);
  }
  async function loadPdf(file) {
    say("PDFを解析しています…");
    await loadScript(
      "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js",
      () => !!window.pdfjsLib,
      "PDF解析ライブラリを読み込めません。インターネット接続を確認してください。",
    );
    window.pdfjsLib.GlobalWorkerOptions.workerSrc =
      "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
    const pdf = await window.pdfjsLib.getDocument({
      isEvalSupported: false,
      data: await file.arrayBuffer(),
    }).promise;
    const pages = [];
    for (let p = 1; p <= pdf.numPages; p++) {
      const page = await pdf.getPage(p);
      const content = await page.getTextContent();
      pages.push(content.items.map((x) => x.str).join(" "));
    }
    const text = pages.join("\n\n").trim();
    if (text) {
      setText(text, file.name);
      return;
    }
    say("スキャンPDFのため、OCRで読み取ります…");
    const Tesseract = await getOcr();
    const output = [];
    for (let p = 1; p <= pdf.numPages; p++) {
      say("PDFをOCRで読み取り中… " + p + "/" + pdf.numPages + "ページ");
      const page = await pdf.getPage(p);
      const viewport = page.getViewport({ scale: 1.6 });
      const canvas = document.createElement("canvas");
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      await page.render({ canvasContext: canvas.getContext("2d"), viewport }).promise;
      const result = await Tesseract.recognize(canvas, "jpn+eng");
      output.push((result.data && result.data.text) || "");
    }
    setText(output.join("\n\n"), file.name + "（OCR）");
  }
  fileInput.addEventListener("change", async () => {
    const f = fileInput.files && fileInput.files[0];
    if (!f || fileInput.disabled) return;
    originalText=input.value;
    fileInput.disabled=true;
    const pick=document.getElementById("pick");if(pick)pick.disabled=true;
    try {
      if (!f.size) throw Error("ファイルが空です。内容のあるファイルを選んでください。");
      const ext = f.name.split(".").pop().toLowerCase();
      if (ext === "pdf") await loadPdf(f);
      else if (["txt", "md", "csv"].includes(ext)) setText(await f.text(), f.name);
      else if (["html", "htm"].includes(ext)) setText(htmlToText(await f.text()), f.name);
      else if (
        ["png", "jpg", "jpeg", "webp", "bmp", "tif", "tiff"].includes(ext) ||
        (f.type && f.type.startsWith("image/"))
      )
        await recognizeImage(f, f.name + "（OCR）");
      else if (ext === "epub")
        say("EPUBは直接解析できません。DRMのない本をTXT/HTMLに書き出して取り込んでください。");
      else say("この形式は未対応です。TXT、MD、HTML、PDF、PNG、JPGなどの画像をお使いください。");
    } catch (e) {
      say(e.name==="PasswordException"?"パスワード付きPDFは読み取れません。利用可能な本文を貼り付けてください。":e.name==="InvalidPDFException"?"PDFの内容を確認できません。開けるファイルを選び直してください。":"ファイルを読み込めませんでした：" + e.message);
    }
    fileInput.disabled=false;if(pick)pick.disabled=false;
    fileInput.value = "";
  });
})();
