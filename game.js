"use strict";
/* 蛇籠村百怪録 ― 蛇籠村見聞録・人ならざるものと暮らす日々 ― */
const $ = id => document.getElementById(id);
const PHASES = ["朝", "昼", "夕刻", "夜"];
const SAVE_KEY = "hebikago-hyakka-save-v1";
const BGM_KEY = "hebikago-hyakka-bgm";
/* 場面ごとのBGM（中井さん提供）。村の日常はvillage_bgm、自宅はhome_bgm、
   森はforest_bgm、禍津鳥の巣の湖はnest_bgm。割り当てのない場面・画面
   （エンディング、記録の管理・記録を見る、名前入力など）はdefault_bgm。
   既にBGMがある場面の割り当ては変えない。曲が変わるときは、前の曲を
   確実に止めてから次の曲を始める（同時に鳴るのは常に1曲だけ） */
const BGM_TRACKS = {
  entrance: "village_bgm", room: "home_bgm", institution: "village_bgm",
  deep: "village_bgm",
  forest: "forest_bgm", forest_sun: "forest_bgm", forest_mist: "forest_bgm",
  forbidden: "forest_bgm", magatsudori_nest: "nest_bgm"
};
const BGM_VOLUME = 0.15; // 全曲共通、大きすぎない控えめな音量
const BGM_DEFAULT = "default_bgm"; // BGM割り当てのない場面・画面のみこの曲（既存場面には適用しない）
let bgmAudios = {}, bgmScene = null, bgmOverride = null, bgmInteracted = false;
let bgmCurrent = null;   // 今鳴らすべき曲（nullなら無音）
let bgmGeneration = 0;   // 世代番号。古い再生・フェード処理を無効化する
let bgmFadeTimer = null; // フェードイン用タイマー（常に最大1つ）
let bgmEnabled = true;
try { bgmEnabled = localStorage.getItem(BGM_KEY) !== "off"; } catch (e) {}
function bgmWantedTrack() {
  if (!bgmEnabled || !bgmInteracted) return null;
  const key = bgmOverride || BGM_TRACKS[bgmScene] || BGM_DEFAULT;
  if (typeof AUDIO === "undefined" || !AUDIO[key]) return null;
  return key;
}
function bgmEnsure(key) {
  if (!bgmAudios[key]) {
    const a = new Audio(AUDIO[key]);
    a.loop = true;
    a.volume = 0;
    bgmAudios[key] = a;
  }
  return bgmAudios[key];
}
/* 曲を確実に止める。再生開始待ち（play()のPromise未解決）の曲も対象にする。
   止めた後に遅れて再生が始まった場合は、play()側の世代チェックで止め直す */
function bgmStop(key) {
  const a = bgmAudios[key];
  if (!a) return;
  try { a.pause(); } catch (e) {}
  try { a.currentTime = 0; } catch (e) {}
  a.volume = 0;
}
function bgmFadeIn(key, generation) {
  const a = bgmEnsure(key);
  clearInterval(bgmFadeTimer);
  bgmFadeTimer = setInterval(() => {
    if (generation !== bgmGeneration || bgmCurrent !== key) {
      clearInterval(bgmFadeTimer); bgmFadeTimer = null; return;
    }
    if (a.volume >= BGM_VOLUME - 0.01) {
      a.volume = BGM_VOLUME;
      clearInterval(bgmFadeTimer); bgmFadeTimer = null;
    } else {
      a.volume = clamp(a.volume + 0.015, 0, BGM_VOLUME);
    }
  }, 60);
}
function updateBgm() {
  const want = bgmWantedTrack();
  if (want === bgmCurrent) {
    /* 同じ曲のまま。止まっていたら（初回タップ直後など）鳴らし直す */
    if (want && bgmAudios[want] && bgmAudios[want].paused) bgmStart(want, bgmGeneration);
    return;
  }
  /* 曲が変わる（または無音になる）: 世代を進めて古い処理を無効化し、
     鳴らすべき曲以外は全て即座に停止してから次の曲を始める */
  bgmGeneration++;
  bgmCurrent = want;
  clearInterval(bgmFadeTimer); bgmFadeTimer = null;
  for (const key of Object.keys(bgmAudios)) {
    if (key !== want) bgmStop(key);
  }
  if (want) bgmStart(want, bgmGeneration);
}
function bgmStart(key, generation) {
  const a = bgmEnsure(key);
  a.volume = 0;
  const p = a.play();
  if (p && p.then) {
    p.then(() => {
      /* 再生開始が遅れた間に場面が変わっていたら、鳴り始めた曲を止める。
         同じ曲に戻ってきている場合は止めない（今鳴らすべき曲のため） */
      if (bgmCurrent !== key) bgmStop(key);
    }).catch(() => {});
  }
  bgmFadeIn(key, generation);
}
function setBgmOverride(key) { bgmOverride = key; updateBgm(); }
function bgmButtonLabel() {
  const b = $("btn-bgm");
  if (!b) return;
  b.textContent = bgmEnabled ? "BGM：入" : "BGM：切";
  b.setAttribute("aria-pressed", bgmEnabled ? "true" : "false");
}

let S = null; // game state
function newState() {
  return {
    day: 1, phase: 0, money: 2400, stamina: 80, humanity: 100,
    place: "自宅",
    playerName: "主人公", nickname: "隣人さん",
    affection: { "角目様": 0, "鈴鼠": 0, "白縫様": 0, "赤縄様": 0, "逢魔ヶ刻狂矢": 0,
      "佐伯トメ": 0, "源蔵じいさん": 0, "青山さん": 0, "ミオちゃん": 0, "榊原さん": 0, "田村さん": 0 },
    items: {}, flags: {}, chapter: 0, endings: [], log: [],
    started: false
  };
}
function save() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(S)); } catch (e) {} }
function load() {
  try { const d = localStorage.getItem(SAVE_KEY); return d ? normalizeState(JSON.parse(d)) : null; }
  catch (e) { return null; }
}
function cleanName(v, fallback) {
  const s = String(v == null ? "" : v).replace(/[<>&"'\\]/g, "").trim().slice(0, 12);
  return s || fallback;
}
function normalizeState(d) {
  // 旧セーブや読み込んだバックアップを、不足項目を補って安全な形にする
  if (!d || typeof d !== "object" || Array.isArray(d)) return null;
  const base = newState(), out = Object.assign(base, d);
  out.day = clamp(Math.floor(Number(out.day)) || 1, 1, 99999);
  out.phase = clamp(Math.floor(Number(out.phase)) || 0, 0, 3);
  out.money = Math.max(0, Math.floor(Number(out.money)) || 0);
  out.stamina = clamp(Number(out.stamina) || 0, 0, 100);
  out.humanity = clamp(Number(out.humanity) == null || isNaN(Number(out.humanity)) ? 100 : Number(out.humanity), 0, 100);
  out.chapter = clamp(Math.floor(Number(out.chapter)) || 0, 0, 6);
  out.playerName = cleanName(out.playerName, "主人公");
  out.nickname = cleanName(out.nickname, out.playerName === "主人公" ? "隣人さん" : out.playerName + "さん");
  if (typeof out.place !== "string" || !out.place) out.place = "自宅";
  if (!out.affection || typeof out.affection !== "object") out.affection = base.affection;
  for (const k of Object.keys(base.affection)) out.affection[k] = clamp(Number(out.affection[k]) || 0, 0, 100);
  if (!out.items || typeof out.items !== "object" || Array.isArray(out.items)) out.items = {};
  if (!out.flags || typeof out.flags !== "object" || Array.isArray(out.flags)) out.flags = {};
  if (!Array.isArray(out.endings)) out.endings = [];
  out.endings = out.endings.filter(n => [1,2,3,4,5].includes(n));
  if (!Array.isArray(out.log)) out.log = [];
  out.started = !!out.started;
  return out;
}
function playerName() { return (S && S.playerName) || "主人公"; }
function nickname() { return (S && S.nickname) || "隣人さん"; }
function fillNames(text) {
  // 地の文・セリフ中の「主人公」「{name}」「{nick}」を入力した名前に置き換える
  return String(text)
    .replace(/\{name\}/g, playerName())
    .replace(/\{nick\}/g, nickname())
    .replace(/主人公/g, playerName());
}
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rand = arr => arr[Math.floor(Math.random() * arr.length)];
function aff(name, d) { S.affection[name] = clamp((S.affection[name] || 0) + d, 0, 100); }
function totalAff() { return Object.values(S.affection).reduce((a, b) => a + b, 0); }
function item(name, d) { S.items[name] = Math.max(0, (S.items[name] || 0) + d); }
function hasItem(name) { return (S.items[name] || 0) > 0; }
/* 画像付きアイテム（中井さん提供素材）。持ち物はS.itemsに個数で保存され、
   セーブ・バックアップにもそのまま含まれる */
const ITEM_INFO = {
  "徒花": { img: "adabana",
    desc: "咲いても実を結ばない花。森の奥で、夕暮れ色の花びらを散らさずに咲いている。村では「結ばれなかった願いが花になったもの」と言われ、怪異への贈り物に喜ばれるという。" },
  "死花": { img: "shibana",
    desc: "禁足地にだけ咲く、死の匂いのする花。花びらは薄く透けて、血管のような赤い筋が走っている。摘むとき、遠くで誰かが名前を呼んだ気がした。赤縄様の祠に供えると、忘れたい記憶が少しだけ遠のくという。" },
  "眠り花": { img: "nemuribana",
    desc: "夜にだけ開く、白く透き通った花。甘い香りを嗅ぐと、まぶたが重くなる。屋根裏の鈴鼠が時々持ってきてくれる。枕元に置いて眠ると、夢の中で誰かが子守唄を歌ってくれるらしい。" },
  "月華": { img: "gekka",
    desc: "月夜の森で、月の光を集めて咲く花。花びらの先で小さな光が瞬いている。朝には消えてしまうため、村でも滅多に見られない。機構の管理者は、こういう珍しいものを好むという噂がある。" },
  "血潮の実": { img: "chishio",
    desc: "角目様が持ってくる赤い木の実が、夕闇の中で熟しきったもの。透き通るほど赤く、触れるとほんのり温かい。食べると夕焼けの味が濃く広がり、身体の芯から力が湧く。ただし、少しだけ人間から遠ざかる気がする。" }
};
function showItem(name) {
  const info = ITEM_INFO[name];
  setScene("room", info.img);
  setBgmOverride(BGM_DEFAULT);
  const list = [];
  if (name === "眠り花") list.push({ label: "枕元に置いて眠る（体力回復）", fn: () => {
    item("眠り花", -1); S.stamina = clamp(S.stamina + 30, 0, 100);
    seq([[null, "眠り花を枕元に置いた。甘い香りに包まれて、深く眠った。夢の中で、誰かが子守唄を歌っていた。"]], () => showRecord());
  }});
  if (name === "血潮の実") list.push({ label: "食べてみる（体力回復・人間性低下）", fn: () => {
    item("血潮の実", -1); S.stamina = clamp(S.stamina + 25, 0, 100); S.humanity -= 3;
    seq([[null, "血潮の実を口に含むと、夕焼けの味が濃く広がった。身体の芯から力が湧いてくる。……少しだけ、人間から遠ざかった気がした。"]], () => showRecord());
  }});
  list.push({ label: "持ち物に戻る", fn: () => showRecord() });
  seq([[null, `${name}×${S.items[name] || 0}`], [null, info.desc]], () => choices(list));
}

/* ---------- 表示（タイプライター式） ---------- */
let typing = null, typeDone = null;
function setScene(img, portrait) {
  bgmScene = img; bgmOverride = null; updateBgm();
  $("scene-img").src = IMG[img] || IMG.entrance;
  const p = $("portrait");
  if (portrait) { p.src = IMG[portrait]; p.hidden = false; p.style.objectFit = ["kakume","magatsudori","yuuyake","kyouya","adabana","shibana","nemuribana","gekka","chishio"].includes(portrait) ? "contain" : "cover"; } else { p.hidden = true; }
}
function updateStatus() {
  $("status").hidden = false;
  $("st-day").textContent = `第${S.day}日　${PHASES[S.phase]}`;
  $("st-money").textContent = `所持金 ${S.money.toLocaleString()}円`;
  $("st-stamina").style.width = clamp(S.stamina, 0, 100) + "%";
  $("st-humanity").style.width = clamp(S.humanity, 0, 100) + "%";
  $("st-place").textContent = `現在地：${S.place}`;
}
function say(name, text, next) {
  // name: 名前プレート（nullなら地の文）。一文字ずつ表示、クリックで全文→次へ
  text = fillNames(text);
  if (name) name = fillNames(name);
  const plate = $("nameplate"), box = $("text"), mark = $("next-mark");
  $("choices").innerHTML = "";
  if (name) { plate.textContent = name; plate.hidden = false; } else { plate.hidden = true; }
  box.textContent = ""; mark.hidden = true;
  let i = 0, finished = false;
  clearInterval(typing);
  const finish = () => {
    if (finished) return; finished = true;
    clearInterval(typing); box.textContent = text; mark.hidden = false;
    typeDone = () => { mark.hidden = true; typeDone = null; if (next) next(); };
  };
  typing = setInterval(() => {
    i++;
    box.textContent = text.slice(0, i);
    if (i >= text.length) finish();
  }, 34);
  typeDone = finish; // 打っている途中のクリックで全文表示
}
$("window").addEventListener("click", e => {
  if (e.target.tagName === "BUTTON") return;
  if (typeDone) { const f = typeDone; typeDone = null; f(); }
});
function choices(list) {
  const box = $("choices"); box.innerHTML = "";
  list.forEach(c => {
    const b = document.createElement("button");
    b.type = "button"; b.textContent = c.label;
    b.addEventListener("click", () => { box.innerHTML = ""; c.fn(); });
    box.appendChild(b);
  });
}
function seq(steps, done) {
  // steps: [[name, text], ...] を順に表示
  let i = 0;
  const step = () => {
    if (i >= steps.length) { if (done) done(); return; }
    const [name, text] = steps[i++];
    say(name, text, step);
  };
  step();
}
function note(text, next) { say(null, text, next); }

/* ---------- 名前入力 ---------- */
let nameCallback = null;
function openNameBox(titleText, current, onOk, onCancel) {
  setBgmOverride(BGM_DEFAULT);
  $("name-title").textContent = titleText;
  $("input-player-name").value = current && current.playerName !== "主人公" ? current.playerName : "";
  $("input-nickname").value = current && current.nickname !== "隣人さん" ? current.nickname : "";
  $("name-box").hidden = false;
  nameCallback = { onOk, onCancel };
  try { $("input-player-name").focus(); } catch (e) {}
}
function closeNameBox() { $("name-box").hidden = true; nameCallback = null; }
$("btn-name-ok").addEventListener("click", () => {
  const name = cleanName($("input-player-name").value, "主人公");
  const nick = cleanName($("input-nickname").value, name === "主人公" ? "隣人さん" : name + "さん");
  const cb = nameCallback; closeNameBox();
  if (cb && cb.onOk) cb.onOk(name, nick);
});
$("btn-name-cancel").addEventListener("click", () => {
  const cb = nameCallback; closeNameBox();
  if (cb && cb.onCancel) cb.onCancel();
});

/* ---------- バックアップ（書き出し / 読み込み） ---------- */
function backupText(state) {
  return JSON.stringify({
    app: "hebikago-hyakka", kind: "save-backup", version: 1,
    exportedAt: new Date().toISOString(), save: state
  }, null, 2);
}
function parseBackup(text) {
  // 不正なファイルは null を返し、既存データを壊さない
  let data;
  try { data = JSON.parse(text); } catch (e) { return null; }
  if (!data || typeof data !== "object") return null;
  const raw = data.app === "hebikago-hyakka" && data.save ? data.save
    : (typeof data.day === "number" && data.affection ? data : null);
  if (!raw) return null;
  const state = normalizeState(raw);
  if (!state || !state.started) return null;
  return state;
}
function exportBackup(state, done) {
  const text = backupText(state);
  const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, "");
  const filename = `hebikago-hyakka-backup-${stamp}.json`;
  const blob = new Blob([text], { type: "application/json" });
  const file = typeof File !== "undefined" ? new File([blob], filename, { type: "application/json" }) : null;
  const finish = () => { if (done) done(filename); };
  // スマホでは共有シート、使えなければダウンロード
  if (file && navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
    navigator.share({ files: [file], title: "蛇籠村百怪録 セーブデータ" }).then(finish, () => downloadBlob(blob, filename, finish));
  } else {
    downloadBlob(blob, filename, finish);
  }
}
function downloadBlob(blob, filename, done) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  if (done) done();
}
let importCallback = null;
$("input-backup-file").addEventListener("change", e => {
  const file = e.target.files && e.target.files[0];
  e.target.value = "";
  if (!file) { if (importCallback) importCallback(null); return; }
  const read = file.text ? file.text() : new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result); r.onerror = rej; r.readAsText(file);
  });
  Promise.resolve(read).then(
    text => { if (importCallback) importCallback(parseBackup(text)); },
    () => { if (importCallback) importCallback(null); }
  );
});
function importBackup(cb) {
  importCallback = cb;
  $("input-backup-file").click();
}

/* ---------- 記録の管理（名前変更・バックアップ） ---------- */
function manageRecord(back) {
  setBgmOverride(BGM_DEFAULT);
  // back: 戻り先の関数。対象は進行中のデータ、なければ保存済みデータ
  const target = (S && S.started) ? S : load();
  $("title-box").hidden = true;
  if (!target) {
    seq([[null, "まだ記録がない。村へ転入すると、ここから名前の変更やバックアップができるようになる。"]], back);
    return;
  }
  seq([[null, `現在の記録：第${target.day}日 ${PHASES[target.phase]}／名前「${target.playerName}」／村での呼ばれ方「${target.nickname}」
記録はこの端末（ブラウザ）に保存されている。バックアップを書き出しておくと、機種変更やデータ消失のときに復元できる。`]], () => {
    choices([
      { label: "名前を変える", fn: () => openNameBox("名前の変更", target, (name, nick) => {
          target.playerName = name; target.nickname = nick;
          if (S && S.started) { S.playerName = name; S.nickname = nick; save(); }
          else { try { localStorage.setItem(SAVE_KEY, JSON.stringify(target)); } catch (e) {} }
          seq([[null, `名前を「${name}」、村での呼ばれ方を「${nick}」に変更した。`]], () => manageRecord(back));
        }, () => manageRecord(back)) },
      { label: "バックアップを書き出す（JSONファイル）", fn: () => exportBackup(target, filename => {
          seq([[null, `バックアップ「${filename}」を書き出した。大切に保管してほしい。`]], () => manageRecord(back));
        }) },
      { label: "バックアップを読み込む（復元）", fn: () => importBackup(state => {
          if (!state) {
            seq([[null, "読み込めなかった。ファイルが壊れているか、蛇籠村百怪録のバックアップではないようだ。現在の記録はそのまま残っている。"]], () => manageRecord(back));
            return;
          }
          seq([[null, `バックアップの内容：第${state.day}日 ${PHASES[state.phase]}／名前「${state.playerName}」／村での呼ばれ方「${state.nickname}」
現在の記録をこの内容で置き換えてよいだろうか。`]], () => {
            choices([
              { label: "置き換えて復元する", fn: () => {
                  S = state; save();
                  seq([[null, `復元した。第${S.day}日 ${PHASES[S.phase]}、${S.nickname}の暮らしが戻ってきた。`]], () => { $("title-box").hidden = true; daily(); });
                } },
              { label: "やめておく", fn: () => manageRecord(back) }
            ]);
          });
        }) },
      { label: "戻る", fn: back }
    ]);
  });
}

/* ---------- タイトル / プロローグ ---------- */
function title() {
  $("title-box").hidden = false;
  $("status").hidden = true;
  setScene("entrance");
  const saved = load();
  say(null, "民俗ホラー・田舎暮らし・怪異探索アドベンチャー。\n怪異が当たり前に存在する村で、今日も暮らしが始まる。", () => {
    const list = [{ label: "はじめから ― 転入する", fn: () => openNameBox("転入届", null, (name, nick) => {
      S = newState(); S.playerName = name; S.nickname = nick; prologue();
    }, title) }];
    if (saved && saved.started) list.push({ label: `続きから ― 第${saved.day}日 ${PHASES[saved.phase]}（${saved.nickname}）`, fn: () => { S = saved; $("title-box").hidden = true; daily(); } });
    list.push({ label: "記録の管理（名前・バックアップ）", fn: () => manageRecord(title) });
    list.push({ label: "遊び方・記録について", fn: howto });
    choices(list);
  });
}
function howto() {
  $("title-box").hidden = true;
  setScene("room");
  seq([
    [null, "毎日、朝・昼・夕刻・夜の四つの時間に自由に行動できる。朝は畑仕事、昼は森での採取や村の散策、夕方は住民との交流、夜は怪異の気配が濃くなる。"],
    [null, "怪異ごとに好感度があり、仲良くなると専用の会話や贈り物が解放される。人間性が低下するにつれて、今まで見えなかった怪異や建物が見えるようになる。"],
    [null, "物語は強制的に終わらない。エンディングを迎えずに、何百日でも村で暮らすことができる。進行は自動で記録され、「続きから」で再開できる。"],
    [null, "転入のときに主人公の名前と、村での呼ばれ方を決められる。記録はこの端末に保存され、タイトルの「記録の管理」からJSONファイルとして書き出してバックアップしたり、読み込んで復元したりできる。名前の変更もそこからできる。"]
  ], title);
}
function prologue() {
  $("title-box").hidden = true;
  S.started = true; S.place = "蛇籠村入り口"; updateStatus();
  setScene("entrance");
  seq([
    [null, "プロローグ「転入」"],
    [null, "都会での生活に疲れた主人公は、格安で借りられる古民家を見つけ、山間部にある蛇籠村へ引っ越すことにした。"],
    [null, "村にはコンビニもなく、携帯電話の電波もほとんど届かない。しかし、自然は豊かで、住民たちも親切だった。"]
  ], () => {
    setScene("institution", "kyouya"); S.place = "宗教法人旧人類慰霊機構"; updateStatus();
    seq([
      [null, "転入手続きのために宗教法人旧人類慰霊機構を訪れると、管理者である逢魔ヶ刻狂矢から一枚の紙を渡される。"],
      [null, "そこには、村で生活する上での注意事項が記載されていた。"],
      ["注意事項の紙", "・日没後、背後から名前を呼ばれても振り返らないこと。\n・北東に置かれた赤い盛り塩には触れないこと。\n・人間以外の住民にも、可能な限り挨拶をすること。\n・自宅に見覚えのない供物が置かれていた場合は、翌朝まで放置すること。\n・夕暮れが終わらない日は、外出を控えること。"],
      ["逢魔ヶ刻狂矢", "「{name}様、ですね。多少変わった土地ではございますが、住めば都と申します。どうぞ、末永くお暮らしくださいませ」"],
      [null, "こうして主人公の奇妙な田舎暮らしが始まる。"]
    ], () => { S.phase = 2; S.place = "自宅"; save(); chapter1(); });
  });
}

/* ---------- 章イベント ---------- */
function chapter1() {
  S.chapter = Math.max(S.chapter, 1); S.place = "自宅"; updateStatus();
  setScene("room", "kakume");
  seq([
    [null, "第一章　隣人"],
    [null, "引っ越し初日の夕方。荷解きをしていると、玄関の戸を叩く音がする。"],
    [null, "戸を開けると、赤い着物を身にまとった女性が立っていた。両目からは、真紅の角が伸びている。角目様である。"],
    ["角目様", "「お隣に住んでおります。{nick}、こちら、つまらないものですが」"],
    [null, "彼女は風呂敷に包まれた赤い木の実を差し出した。"],
    ["角目様", "「……人間の方は、こういったものをお召し上がりにならないのでしょうか」"]
  ], () => choices([
    { label: "ありがたく受け取り、一粒食べてみる", fn: () => { aff("角目様", 12); item("赤い木の実", 3); S.humanity -= 2; seq([[null, "木の実は、夕焼けの味がした。甘くて、少しだけ鉄の匂いがする。"], ["角目様", "「まあ。……よかった。お口に合えば、また持ってまいりますね」"], [null, "角目様は嬉しそうに微笑んだ。この日から、角目様との交流が始まる。"]], () => advance()); } },
    { label: "お茶を振る舞い、上がってもらう", fn: () => { aff("角目様", 10); seq([[null, "ちゃぶ台を挟んで向かい合う。角目様は湯呑みを両手で包み、大切そうに飲んだ。"], ["角目様", "「人間のお茶は、温かいですね。……この村では、あまり温かいものがありませんから」"], [null, "この日から、角目様との交流が始まる。"]], () => advance()); } },
    { label: "驚いて、少し距離を取る", fn: () => { aff("角目様", 2); seq([[null, "角目様は少し困ったように首を傾げ、風呂敷を置いて静かに帰っていった。"], [null, "玄関先に残された赤い木の実が、夕闇の中でほんのり光っている。"]], () => advance()); } }
  ]));
}
function chapter2() {
  S.chapter = Math.max(S.chapter, 2); updateStatus(); setScene("room");
  seq([
    [null, "第二章　屋根裏の鈴"],
    [null, "夜になると、屋根裏から小さな鈴の音が聞こえる。"],
    [null, "調べてみると、そこには尻尾に神楽鈴をつけた小さな鼠が住み着いていた。鈴鼠である。"],
    [null, "鈴鼠は主人公の家から食べ物や小物を盗んでいく。しかし、仲良くなると森で拾った珍しい木の実や、失くしたはずの物を持ってきてくれるようになるという。"]
  ], () => choices([
    { label: "おにぎりを屋根裏の入り口に置く", fn: () => { aff("鈴鼠", 12); seq([[null, "翌朝、おにぎりは消え、代わりに綺麗な小石が三つ並んでいた。お礼のつもりらしい。"], [null, "ちりん、と鈴の音がした。"]], () => advance()); } },
    { label: "「盗むなら、挨拶くらいしなさい」と声をかける", fn: () => { aff("鈴鼠", 8); seq([[null, "屋根裏で、ちりん、と小さく鈴が鳴った。返事のつもりかもしれない。"]], () => advance()); } },
    { label: "罠を仕掛ける", fn: () => { aff("鈴鼠", -5); seq([[null, "罠は空っぽで、代わりに罠の上に鈴鼠の足跡で「ばか」と書かれていた。……読めるのが、少し怖い。"]], () => advance()); } }
  ]));
}
function chapter3() {
  S.chapter = Math.max(S.chapter, 3); updateStatus(); setScene("room");
  seq([
    [null, "第三章　雨の日の訪問者"],
    [null, "雨の降る夜、玄関先に顔を白い糸で覆った女性が立っている。白縫様である。"],
    ["白縫様", "「……破れた衣服、繕いましょうか」"],
    [null, "彼女に衣服を預けると、翌朝には新品同様になって戻ってくるという。ただし、縫い目の数が主人公の残りの寿命を示しているという噂がある。"]
  ], () => choices([
    { label: "破れたシャツを預ける", fn: () => { aff("白縫様", 12); S.humanity -= 3; seq([[null, "翌朝、シャツは新品同様になって玄関先に置かれていた。縫い目は、数えなかった。数える勇気がなかった。"]], () => advance()); } },
    { label: "お茶を出して、少し話す", fn: () => { aff("白縫様", 10); seq([["白縫様", "「……雨の日は、糸がよく通るのです。人の縁も、ほつれも、よく見えます」"], [null, "白縫様は静かに帰っていった。雨音だけが残った。"]], () => advance()); } },
    { label: "丁重にお断りする", fn: () => { aff("白縫様", 3); seq([[null, "白縫様は小さく頷き、雨の中へ消えた。濡れた足跡は、途中から無くなっていた。"]], () => advance()); } }
  ]));
}
function chapter4() {
  S.chapter = Math.max(S.chapter, 4); updateStatus(); setScene("entrance");
  seq([
    [null, "第四章　忘れ物"],
    [null, "村の住民から、赤縄様の祠について教えられる。その祠では、忘れたい記憶を奉納することができるという。"],
    [null, "ある日、主人公は毎朝挨拶を交わしていた田村さんが、自分の子供の存在を忘れていることに気づく。田村さんは穏やかな顔で笑っている。"],
    ["田村さん", "「おはよう、{nick}。今日もいい夕暮れになりそうだねえ」"],
    [null, "その人に記憶を取り戻させるか、それとも幸福な忘却を尊重するかは、プレイヤーの選択に委ねられる。"]
  ], () => choices([
    { label: "記憶を取り戻させる方法を探す", fn: () => { S.flags.memory = "restore"; aff("赤縄様", 5); aff("田村さん", 10); seq([[null, "祠の赤い縄に、子供の名前を書いた紙を結んだ。翌朝、田村さんは玄関先で泣いていた。けれど、その手には子供の写真が握られていた。"], [null, "幸せだったかどうかは、分からない。ただ、田村さんは主人公に深く頭を下げた。"]], () => advance()); } },
    { label: "幸福な忘却を尊重する", fn: () => { S.flags.memory = "respect"; aff("赤縄様", 10); aff("田村さん", 6); S.humanity -= 4; seq([[null, "田村さんは今日も穏やかに笑っている。その笑顔を、奪う権利が自分にあるとは思えなかった。"], [null, "祠の赤い縄が、風もないのに揺れた。"]], () => advance()); } }
  ]));
}
function chapter5() {
  S.chapter = Math.max(S.chapter, 5); updateStatus(); setScene("deep"); S.place = "蛇籠村深部"; updateStatus();
  seq([
    [null, "第五章　蛇籠村深部"],
    [null, "村の奥へ進むと、地図に記載されていない集落が存在する。そこでは人間よりも怪異の方が多く暮らしている。"],
    [null, "怪異たちは商店を営み、食事を作り、洗濯物を干し、それぞれの生活を送っている。"],
    [null, "主人公は、彼らが決して人間を驚かせるために存在しているわけではないことを知る。"]
  ], () => choices([
    { label: "怪異の商店で買い物をする", fn: () => { S.money = Math.max(0, S.money - 300); item("深部の干し柿", 1); S.humanity -= 3; seq([[null, "店主は顔のない老人だった。干し柿を買うと、お釣りと一緒に「またおいで」と書かれた紙をくれた。"]], () => advance()); } },
    { label: "洗濯物を干す怪異に挨拶する", fn: () => { aff("角目様", 4); S.humanity -= 2; seq([[null, "「あら、人間の方。いいお天気ですね」と、洗濯物の中から声がした。日常は、ここにもあった。"]], () => advance()); } },
    { label: "そっと引き返す", fn: () => { seq([[null, "集落の灯りが、背中を温かく照らしていた。"]], () => advance()); } }
  ]));
}
function chapter6() {
  S.chapter = Math.max(S.chapter, 6); updateStatus(); setScene("forbidden", "yuuyake"); S.place = "夕闇神楽の広場"; updateStatus();
  seq([
    [null, "第六章　夕闇神楽"],
    [null, "年に一度、蛇籠村では夕闇神楽が執り行われる。村人も怪異も祭事の準備に追われ、主人公も供物の採取を手伝うことになる。"],
    [null, "祭事当日、空は真紅に染まり、夕焼鴉が姿を現すという言い伝えがある。――もっとも、夕焼鴉は都市伝説であり、機構の公式記録には存在しない。"],
    [null, "しかし、その日を境に村の外へ続く道が消失する。主人公は、この村に留まるか、人間の世界へ帰る方法を探すか、決断することになる。"]
  ], () => choices([
    { label: "この村に留まる", fn: () => ending(totalAff() >= 120 ? 5 : 1) },
    { label: "人間の世界へ帰る方法を探す", fn: () => ending(2) },
    { label: "まだ決められない ― 暮らしを続ける", fn: () => { S.flags.festivalDeferred = true; seq([[null, "神楽の鈴の音が、夕闇に溶けていく。決断は、また来年に持ち越された。"]], () => advance()); } }
  ]));
}

/* ---------- 日常 ---------- */
function advance() {
S.stamina = clamp(S.stamina, 0, 100); S.humanity = clamp(S.humanity, 0, 100);
if (S.humanity <= 0) { ending(3); return;}
S.phase++;
if (S.phase > 3) {
S.phase = 0; S.day++;
S.stamina = clamp(S.stamina + 45, 0, 100);
save();
setScene("room"); S.place = "自宅"; updateStatus();
seq([[null, `第${S.day}日の朝。障子の向こうで、誰かが挨拶をする声がした。人間かどうかは、もう気にしない。`]], daily);
return;
}
save(); daily();
}
function chapterGate() {
// 章イベントの発生条件（順番に体験できる）
if (S.chapter < 2 && S.day >= 2 && S.phase === 3) return chapter2;
if (S.chapter < 3 && S.day >= 4 && S.phase === 3) return chapter3;
if (S.chapter < 4 && S.day >= 7 && S.phase === 1) return chapter4;
if (S.chapter < 5 && S.day >= 10 && (S.humanity <= 82 || S.day >= 13) && S.phase === 1) return chapter5;
if (S.chapter < 6 && S.day >= 15 && S.phase === 2) return chapter6;
return null;
}
function daily() {
$("title-box").hidden = true;
updateStatus(); save();
const gate = chapterGate();
if (gate) { gate(); return;}
const scenes = [
["room", "自宅", "朝の光が障子を透かす。畑の土の匂いと、どこかで鈴の音がする。"],
[S.humanity <= 70? "forest_mist": "forest_sun", "森", "昼の森は静かだ。木漏れ日の向こうで、何かがこちらを見ている気がする。"],
["entrance", "村の通り", "夕刻。家々の灯りが点り始め、人ならざる住民たちも家路につく時間だ。"],
["forest", "自宅", "夜。月明かりの森の入り口で、石灯籠の火が揺れている。今夜はどんな客が来るだろう。"]
];
const [img, place, desc] = scenes[S.phase];
S.place = place; updateStatus(); setScene(img);
say(null, `第${S.day}日　${PHASES[S.phase]}。${desc}`, () => {
const list = [];
if (S.phase === 0) {
list.push({ label: "畑仕事をする", fn: () => actFarm()});
list.push({ label: "朝の挨拶回りをする", fn: () => actGreet()});
} else if (S.phase === 1) {
list.push({ label: "森で採取する", fn: () => actGather()});
list.push({ label: "村を散策する", fn: () => actWalk()});
list.push({ label: "禍津鳥の巣のある湖へ行く", fn: () => actNest()});
if (S.humanity <= 70) list.push({ label: "蛇籠村深部へ行く", fn: () => actDeep()});
if (S.humanity <= 55) list.push({ label: "禁足地の様子を見る", fn: () => actForbidden()});
} else if (S.phase === 2) {
list.push({ label: "角目様を訪ねる", fn: () => actKakume()});
list.push({ label: "村営売店へ行く", fn: () => actShop()});
list.push({ label: "機構を訪ねる", fn: () => actInstitution()});
list.push({ label: "赤縄様の祠へ行く", fn: () => actShrine()});
} else {
list.push({ label: "夜の来客を待つ", fn: () => nightEvent()});
list.push({ label: "屋根裏の鈴鼠に話しかける", fn: () => actSuzunezumi()});
}
list.push({ label: "家で休む", fn: () => { S.stamina = clamp(S.stamina + 18, 0, 100); setScene("room"); seq([[null, "座布団に座り、温かいお茶を飲んだ。彼岸花の灯りが、静かに揺れている。"]], advance);}});
list.push({ label: "記録を見る（好感度・持ち物）", fn: () => showRecord()});
choices(list);
});
}
function showRecord() {
setBgmOverride(BGM_DEFAULT);
const affText = Object.entries(S.affection).map(([k, v]) => `${k}：${v}`).join("　");
const itemText = Object.entries(S.items).filter(([, v]) => v > 0).map(([k, v]) => `${k}×${v}`).join("、") || "なし";
const endText = S.endings.length? S.endings.map(n => "END 0" + n).join("、"): "まだない";
const recordChoices = Object.keys(ITEM_INFO).filter(n => hasItem(n))
  .map(n => ({ label: `${n}を見る（×${S.items[n]}）`, fn: () => showItem(n) }));
recordChoices.push({ label: "記録の管理（名前・バックアップ）", fn: () => manageRecord(daily) });
recordChoices.push({ label: "戻る", fn: daily });
seq([
[null, `名前「${S.playerName}」／村での呼ばれ方「${S.nickname}」`],
[null, `第${S.day}日 ${PHASES[S.phase]}／所持金 ${S.money.toLocaleString()}円／体力 ${S.stamina}／人間性 ${S.humanity}`],
[null, `${affText}`],
[null, `${itemText}\n${endText}`]
], () => choices(recordChoices));
}
function actFarm() {
S.stamina -= 12; const earn = 300 + Math.floor(Math.random() * 400); S.money += earn;
const ev = Math.random() < 0.35? rand(DAILY_EVENTS.filter(e => e.when === "field")): null;
if (ev) { ev.fn(); return;}
if (Math.random() < 0.55) {
seq([[null, `畑仕事をした。土は黒く、よく肥えている。作物を売って${earn}円になった。`]],
  () => meetNeighbor(NEIGHBORS[1], () => {
    if (S.affection["源蔵じいさん"] >= 40 && !S.flags.genzoGift) {
      S.flags.genzoGift = true; item("源蔵じいさんの種", 1);
      seq([["源蔵じいさん", "「{nick}、これを持っていけ。夕暮れ色の花が咲く種じゃ。……怪異も人間も、喜ぶ花じゃよ」"],
           [null, "を受け取った。"]], advance);
    } else advance();
  }));
return;
}
seq([[null, `畑仕事をした。土は黒く、よく肥えている。作物を売って${earn}円になった。`],
[null, "畝の端に、誰かが置いたらしい小さな供物があった。翌朝まで放置することにした。"]], advance);
}
function actGreet() {
setScene("entrance");
const nb = NEIGHBORS[(S.day + S.phase) % NEIGHBORS.length];
seq([[null, "村を回って挨拶をした。人間の住民にも、人間以外の住民にも、可能な限り挨拶をする。それがこの村の礼儀だ。"]],
  () => meetNeighbor(nb, () => {
    if (Math.random() < 0.5) seq([["角目様", "「おはようございます、{nick}。今日も、よい夕暮れになりますように」"]], advance);
    else advance();
  }));
}
function actGather() {
S.stamina -= 10; setScene(S.humanity <= 70? "forest_mist": "forest_sun");
if (Math.random() < 0.25) { item("徒花", 1); setScene(S.humanity <= 70? "forest_mist": "forest_sun", "adabana");
  seq([[null, "森の奥で、夕暮れ色の花が咲いていた。咲いても実を結ばない、徒花だ。"],
       [null, "花びらは散る気配もなく、静かにこちらを見ている。を摘んだ。"]], advance); return; }
const finds = ["珍しい木の実", "赤い木の実", "白い絹糸", "山の幸"];
const f = rand(finds); item(f, 1);
if (Math.random() < 0.4) { rand(DAILY_EVENTS.filter(e => e.when === "forest")).fn(); return;}
seq([[null, `森で${f}を見つけた。霧の向こうで、鳥居の影が見えた気がした。`]], advance);
}
function actWalk() {
setScene("entrance");
const r = Math.random();
if (r < 0.35) { meetNeighbor(rand(NEIGHBORS), advance); return;}
if (r < 0.75) { rand(DAILY_EVENTS.filter(e => e.when === "village")).fn(); return;}
seq([[null, "村を散策した。石畳の道に彼岸花が咲き、赤い垂れ幕が風に揺れている。"],
[null, "すれ違う住民たちは、姿形は様々でも、皆穏やかに会釈をしてくれる。"]], advance);
}
function actDeep() {
setScene("deep"); S.place = "蛇籠村深部"; updateStatus(); S.humanity -= 2;
seq([[null, "深部の集落では、怪異たちが商店を営み、洗濯物を干している。"],
[null, "「人間にとっての非日常は、彼らにとっての日常である。」その言葉が、少しずつ身体に馴染んでいく。"]], advance);
}
function actForbidden() {
setScene("forbidden"); S.place = "禁足地"; updateStatus(); S.humanity -= 4;
if (Math.random() < 0.45) { item("死花", 1); S.humanity -= 2; setScene("forbidden", "shibana");
  seq([[null, "禁足地。真紅の夕日が、暗い森に差し込んでいる。夕暮れが、終わらない。"],
       [null, "足元に、透き通る花びらの花が咲いていた。死花だ。摘んだ瞬間、遠くで誰かが名前を呼んだ気がした。振り返ってはいけない。"]], advance); return; }
seq([[null, "禁足地。真紅の夕日が、暗い森に差し込んでいる。夕暮れが、終わらない。"],
[null, "遠くで鴉の声がした。夕焼鴉の言い伝えを思い出す。――都市伝説のはずなのに、背筋が冷えた。"]], advance);
}
function actKakume() {
setScene("room", "kakume"); const a = S.affection["角目様"];
if (a >= 60 &&!S.flags.kakumeGift) {
S.flags.kakumeGift = true; item("角目様の赤い簪", 1);
seq([["角目様", "「いつもありがとうございます。……こちら、私の簪です。よければ、持っていてください」"],
[null, "を受け取った。ほんのり温かい。"]], advance); return;
}
const lines = a >= 40
? [["角目様", "「今日はどんな一日でしたか。……あなたの話を聞くのが、私は好きです」"]]
: a >= 20
? [["角目様", "「お茶を淹れました。人間の方のお口に合うか、分かりませんが」"]]
: [["角目様", "「こんばんは。……村の暮らしには、慣れましたか」"]];
say(null, "玄関先に、赤い着物の女性が立っている。角目様だ。", () => choices([
{ label: "話しかける", fn: () => { aff("角目様", 4);
  if (a >= 20 && Math.random() < 0.35) { item("血潮の実", 1); setScene("room", "chishio");
    seq([...lines, ["角目様", "「そうそう、{nick}。今日は特別なものを持ってまいりました。赤い木の実が熟しきった、血潮の実です」"],
         [null, "透き通るほど赤い実を受け取った。ほんのり温かい。"]], advance); }
  else seq(lines, advance); }},
...(hasItem("徒花") ? [{ label: "徒花を渡す", fn: () => {
  item("徒花", -1); aff("角目様", 10); setScene("room", "adabana");
  seq([["角目様", "「徒花……。私に、ですか。結ばれなかった願いを、こうして手渡してくださるなんて」"],
       [null, "角目様は花を両手で包み、目元の角を震わせて微笑んだ。"]], advance);
}}] : []),
{ label: "お茶を振る舞う", fn: () => { aff("角目様", 6); seq([["角目様", "「まあ。……温かいですね。ありがとうございます」"]], advance);}},
{ label: "供物を渡す（赤い木の実）", fn: () => {
if (hasItem("赤い木の実")) { item("赤い木の実", -1); aff("角目様", 8); seq([["角目様", "「私に、ですか。……嬉しいです。大切にいただきます」"]], advance);}
else seq([[null, "渡せるものがなかった。角目様は微笑んで、赤い木の実を分けてくれた。"]], () => { item("赤い木の実", 1); advance();});
}},
{ label: "家の中に戻る", fn: () => advance()}
]));
}
function actShop() {
setScene("entrance"); S.place = "村営売店"; updateStatus();
meetNeighbor(NEIGHBORS[0], () => {
  say(null, "村営売店。棚には日用品と一緒に、赤い木の実の瓶詰めや白い絹糸も並んでいる。", () => choices([
    { label: "おにぎりとお茶を買う（300円）", fn: () => {
        if (S.money >= 300) { S.money -= 300; S.stamina = clamp(S.stamina + 20, 0, 100);
          seq([["佐伯トメ", "「はいよ。……おまけに赤い木の実も付けとくね」"], [null, "お腹も心も温まった。"]],
            () => { item("赤い木の実", 1); advance(); }); }
        else seq([["佐伯トメ", "「お金が足りないねえ。……今日はツケでいいよ、{nick}」"], [null, "おにぎりを分けてもらった。村の温かさが身に染みる。"]],
            () => { S.stamina = clamp(S.stamina + 12, 0, 100); advance(); });
      } },
    { label: "村の噂話を聞く", fn: () => { aff("佐伯トメ", 4); seq([rand(NEIGHBORS[0].lines)], advance); } },
    { label: "帰る", fn: () => advance() }
  ]));
});
}
function actNest() {
setScene("magatsudori_nest", Math.random() < 0.5 ? "magatsudori" : null);
S.place = "禍津鳥の巣のある湖"; updateStatus();
seq([
[null, "真紅の空を映す湖のほとり。小さな祠の向こうに、禍津鳥の巣があるという。"],
[null, "水面は夕焼け色に染まり、時折、赤い羽根が風に舞って落ちてくる。"]
], () => choices([
{ label: "落ちている羽根を探す", fn: () => {
    if (Math.random() < 0.6) { item("禍津鳥の羽根", 1);
      seq([[null, "真紅の羽根を見つけた。触れるとほんのり温かい。を拾った。"]], advance); }
    else seq([[null, "今日は羽根は見つからなかった。湖面に、自分の影だけが長く伸びている。"]], advance);
  } },
{ label: "祠に手を合わせる", fn: () => { S.humanity -= 1;
    seq([[null, "手を合わせると、遠くで鳥の声がした。巣の主が見ているのかもしれない。"]], advance); } },
{ label: "帰る", fn: () => advance() }
]));
}
function actInstitution() {
setScene("institution", "kyouya"); S.place = "宗教法人旧人類慰霊機構"; updateStatus(); aff("逢魔ヶ刻狂矢", 3);
seq([
["逢魔ヶ刻狂矢", "「おや、ご来訪ありがとうございます。村の暮らしはいかがですか」"],
["逢魔ヶ刻狂矢", "「注意事項は守っていただけておりますか。……日没後、背後から名前を呼ばれても、振り返ってはいけませんよ」"],
[null, "機構の看板と狐の石像が、夕闇の中で静かにこちらを見ている。"]
], () => {
  if (!hasItem("月華")) { advance(); return; }
  choices([
    { label: "月華を渡す", fn: () => { item("月華", -1); aff("逢魔ヶ刻狂矢", 10); setScene("institution", "gekka");
      seq([["逢魔ヶ刻狂矢", "「月華……。朝には消えてしまう花を、よくぞ摘んでこられましたね。ありがたく、記録に残させていただきます」"],
           [null, "狂矢は花を両手で受け取り、紫のアイシャドウの目を細めて微笑んだ。"]], advance); } },
    { label: "帰る", fn: advance }
  ]);
});
}
function actShrine() {
setScene("entrance"); S.place = "赤縄様の祠"; updateStatus();
const shrineChoices = () => {
choices([
{ label: "お参りだけして帰る", fn: () => { aff("赤縄様", 4); seq([[null, "手を合わせると、心が少し軽くなった。"]], advance);}},
...(hasItem("死花") ? [{ label: "死花を供える", fn: () => {
  item("死花", -1); aff("赤縄様", 10); S.humanity -= 2; setScene("entrance", "shibana");
  seq([[null, "死花を祠に供えた。赤い縄が、そっと花を絡め取る。"],
       [null, "忘れたい記憶が、ほんの少しだけ遠のいた気がした。"]], advance);
}}] : []),
{ label: "過去の記憶をすべて奉納する", fn: () => ending(4)},
{ label: "引き返す", fn: () => advance()}
]);
};
if (Math.random() < 0.6 || !S.flags.met_sakakibara) {
  meetNeighbor(NEIGHBORS[4], () => say(null, "赤縄様の祠。忘れたい記憶を奉納できるという。赤い縄が、幾重にも結ばれている。", shrineChoices));
} else {
  say(null, "赤縄様の祠。忘れたい記憶を奉納できるという。赤い縄が、幾重にも結ばれている。", shrineChoices);
}
}
function actSuzunezumi() {
setScene("room"); const a = S.affection["鈴鼠"];
if (a >= 50 &&!S.flags.suzuGift) {
S.flags.suzuGift = true; item("失くしたはずの鍵", 1);
seq([[null, "屋根裏から、ちりん、と鈴の音。枕元に、失くしたはずの家の鍵が置かれていた。"],
[null, "鈴鼠が持ってきてくれたらしい。を受け取った。"]], advance); return;
}
aff("鈴鼠", 5);
if (Math.random() < 0.35) { item("眠り花", 1); setScene("room", "nemuribana");
  seq([[null, "屋根裏に向かって声をかけると、ちりん、ちりん、と鈴が鳴った。"],
       [null, "天井の隙間から、白く透き通った花が落ちてきた。眠り花だ。鈴鼠が持ってきてくれたらしい。甘い香りがする。"]], advance); return; }
seq([[null, "屋根裏に向かって声をかけると、ちりん、ちりん、と鈴が鳴った。"],
[null, a >= 25? "最近は、盗むより持ってくることの方が多くなった気がする。": "今夜も何か盗まれるかもしれない。けれど、少し楽しみでもある。"]], advance);
}
function nightEvent() {
setScene("forest");
const nightRoll = Math.random();
if (nightRoll < 0.3) { item("月華", 1); setScene("forest", "gekka");
  seq([[null, "月夜の森を歩いていると、木々の間で小さな光が瞬いていた。"],
       [null, "月の光を集めて咲く、月華だ。朝には消えてしまうという。そっと摘んだ。"]], advance); return; }
if (nightRoll < 0.85) { rand(DAILY_EVENTS.filter(e => e.when === "night")).fn(); return;}
seq([[null, "静かな夜だった。遠くで神楽鈴の音がして、すぐに止んだ。"],
[null, "見覚えのない供物が玄関先に置かれていた。注意事項どおり、翌朝まで放置することにした。"]], advance);
}

/* ---------- 人間の隣人たち ---------- */
// 怪異と当たり前に共存する村の人間住民。初対面では紹介場面、以後は日常の会話が回る
const NEIGHBORS = [
{ key: "tome", name: "佐伯トメ", role: "村営売店の店主",
  intro: [[null, "村営売店の前で、割烹着のおばちゃんが店先を掃いている。"],
    ["佐伯トメ", "「あら、{nick}。あたしは佐伯トメ、この売店の店主だよ。コンビニはないけど、たいていの物はあるからね」"],
    ["佐伯トメ", "「角目様のとこの赤い木の実、もう食べたかい？　あれ、焼くと甘くなるんだよ。……あんたもだいぶ村に馴染んできたねえ」"]],
  lines: [
    ["佐伯トメ", "「今日の夕方、灯蛾が店の明かりに集まってねえ。電気代が浮いて助かるよ」"],
    ["佐伯トメ", "「白縫様に繕ってもらったエプロン、もう十年も着てるよ。縫い目は数えないのが礼儀だね」"],
    ["佐伯トメ", "「夕暮れが終わらない日は、店も早じまいさ。あんたも無理しないでお帰り」"],
    ["佐伯トメ", "「鈴鼠がまた飴玉を盗んでいってね。代わりに綺麗な石を置いていくから、まあ、商売成立だよ」"]
  ] },
{ key: "genzo", name: "源蔵じいさん", role: "畑仕事を教える老人",
  intro: [[null, "畑の畝の向こうから、腰の曲がった老人が声をかけてきた。"],
    ["源蔵じいさん", "「おう、{nick}。わしは源蔵。ここの土はな、人間の畑と怪異の畑が半分ずつじゃ」"],
    ["源蔵じいさん", "「墨兎が通った跡は肥えとる。赤い盛り塩の向こうは掘るな。……それだけ守れば、野菜は裏切らん」"]],
  lines: [
    ["源蔵じいさん", "「今日は土が柔らかい。骨金魚の池の水を撒くと、芽がよく出るんじゃ」"],
    ["源蔵じいさん", "「黒陽妃様がお出ましの日は、影がなくて仕事が捗る。ありがたいこっちゃ」"],
    ["源蔵じいさん", "「供物が置いてあったら、翌朝まで触るな。畑の神様への挨拶じゃ」"],
    ["源蔵じいさん", "「わしが若い頃はな、夕焼鴉を見たもんじゃ。……公式には、おらんことになっとるがな」"]
  ] },
{ key: "aoyama", name: "青山さん", role: "郵便配達",
  intro: [[null, "自転車のベルの音。郵便配達の青山さんが、坂道を上がってきた。"],
    ["青山さん", "「こんにちは、{nick}。郵便の青山です。電波の届かない村では、手紙が一番確実なんですよ」"],
    ["青山さん", "「怪異の皆さんへの手紙も配ります。宛名が『屋根裏の鈴の主へ』とか、慣れました」"]],
  lines: [
    ["青山さん", "「今日は深部の集落への配達でした。洗濯物の間を抜けるのが、なかなか大変で」"],
    ["青山さん", "「日没後は配達しません。背後から名前を呼ばれても、振り返らないのが決まりですから」"],
    ["青山さん", "「禍津鳥の羽根が落ちていたら、拾っておくといいですよ。お守りになるそうです」"],
    ["青山さん", "「都会への手紙、いつでも預かります。……返事が届く頃には、季節が変わっていますけどね」"]
  ] },
{ key: "mio", name: "ミオちゃん", role: "村の子供",
  intro: [[null, "石畳の道で、小学生くらいの女の子が逆足猫と遊んでいる。"],
    ["ミオちゃん", "「{nick}！　あたしミオ。この子はね、二本の尻尾があるから、かくれんぼが強いんだよ」"],
    ["ミオちゃん", "「角目様のおうち、行ったことある？　赤い木の実のジュース、すっごく甘いんだから」"]],
  lines: [
    ["ミオちゃん", "「今日、学校で百眼鹿の絵を描いたの。目が多すぎて、先生が数えるのを諦めたよ」"],
    ["ミオちゃん", "「鈴鼠に飴をあげたら、失くした消しゴムを持ってきてくれた！　すごいでしょ」"],
    ["ミオちゃん", "「夜喰蝶が来ると、宿題の明かりが消えるの。……それは、ちょっと嬉しい」"],
    ["ミオちゃん", "「{nick}は、もう村の人だね。夕暮れの色が似合うようになったもん」"]
  ] },
{ key: "sakakibara", name: "榊原さん", role: "神社の世話人",
  intro: [[null, "赤縄様の祠の前で、箒を持った女性が掃除をしている。"],
    ["榊原さん", "「{nick}ですね。榊原と申します。こちらの祠と、北東の赤い盛り塩の世話をしております」"],
    ["榊原さん", "「盛り塩には触れないでくださいね。あれは結界ですから。……祠へのお参りは、いつでもどうぞ」"]],
  lines: [
    ["榊原さん", "「今日は無貌観音様が庭にお立ちでした。お茶をお供えしておきましたよ」"],
    ["榊原さん", "「忘れたい記憶を奉納する方も、取り戻しに来る方も、どちらも静かに見守るのが私の仕事です」"],
    ["榊原さん", "「夕闇神楽の準備が始まると、村中が忙しくなります。供物の採取、手伝ってくださいね」"],
    ["榊原さん", "「機構の狂矢様は、見た目によらず丁寧な方です。注意事項の紙、私も若い頃にいただきました」"]
  ] },
{ key: "tamura", name: "田村さん", role: "毎朝挨拶を交わす村人",
  intro: [[null, "道端の畑で、中年の男性が穏やかに手を振っている。"],
    ["田村さん", "「おはよう、{nick}。田村です。毎朝ここで畑を見てるんですよ」"],
    ["田村さん", "「この村はね、人間も人ならざる者も、みんなで夕暮れを待つんです。いいところでしょう」"]],
  lines: [
    ["田村さん", "「今日もいい夕暮れになりそうだねえ。角目様のとこの木の実も、色づいてきた」"],
    ["田村さん", "「薄明姫様に会いましたか。早朝だけの、綺麗な方ですよ」"],
    ["田村さん", "「供物が置いてあったら、翌朝までそのままに。村の決まりは、村を守ってくれますから」"],
    ["田村さん", "「{nick}が来てから、村が少し明るくなった気がしますよ」"]
  ] }
];
function meetNeighbor(nb, done) {
  const flag = "met_" + nb.key;
  if (!S.flags[flag]) {
    S.flags[flag] = true; aff(nb.name, 6);
    seq(nb.intro, done);
  } else {
    aff(nb.name, 3);
    seq([rand(nb.lines)], done);
  }
}

/* ---------- 日常怪異イベント14種 ---------- */
const DAILY_EVENTS = [
{ name: "二本の尻尾", when: "night", fn: () => seq([[null, "逆足猫が自宅に入り込んでいた。二本の尻尾を揺らして、座布団の上で丸くなっている。"], [null, "追い出す気にはなれなかった。今夜は一緒に寝ることにする。"]], advance)},
{ name: "墨色の畑", when: "field", fn: () => { item("墨色の野菜", 1); seq([[null, "畑に墨兎が現れた。通った跡の土が、墨のように黒く染まっている。"], [null, "墨色の野菜が一本、立派に育っていた。"]], advance);}},
{ name: "骨だけの金魚", when: "village", fn: () => seq([[null, "池に骨金魚が泳いでいる。骨だけなのに、尾びれの動きは優雅だ。"], [null, "餌をやると、水面に小さな波紋が広がった。"]], advance)},
{ name: "灯火の来客", when: "night", fn: () => { S.stamina = clamp(S.stamina + 8, 0, 100); seq([[null, "灯蛾が室内を照らしてくれる。停電したわけでもないのに、優しい光だ。"], [null, "その光の中で本を読むと、不思議と心が落ち着いた。"]], advance);}},
{ name: "煙の商人", when: "village", fn: () => { say(null, "煙狐が奇妙な品物を売りに来た。「思い出の匂いがする線香、如何ですかな」", () => choices([
{ label: "買う（500円）", fn: () => { if (S.money >= 500) { S.money -= 500; item("思い出の線香", 1); S.humanity -= 2; seq([[null, "線香を焚くと、都会の夕方の匂いがした。少しだけ、泣きそうになった。"]], advance);} else seq([[null, "お金が足りなかった。煙狐は笑って、煙の中へ消えた。"]], advance);}},
{ label: "断る", fn: () => seq([[null, "「また今度」と言うと、煙狐は「ええ、また今度」と頷いて消えた。"]], advance)}
]));}},
{ name: "見つめる森", when: "forest", fn: () => { S.humanity -= 3; seq([[null, "百眼鹿と森の中で遭遇した。体の至る所にある目が、すべてこちらを見ている。"], [null, "挨拶をすると、百の目が一斉に瞬きをして、鹿は霧の中へ消えた。"]], advance);}},
{ name: "繭の贈り物", when: "night", fn: () => { item("白い絹糸", 1); seq([[null, "繭姫から白い絹糸が届いた。玄関先に、綺麗に束ねられて置かれている。"], [null, "お礼の手紙を書いて、同じ場所に置いておいた。"]], advance);}},
{ name: "千の手", when: "night", fn: () => { S.stamina = clamp(S.stamina + 15, 0, 100); seq([[null, "千手繭が家事を手伝いに来た。千の手で掃除も洗濯もあっという間だ。"], [null, "お礼にお茶を出すと、千の手が一斉に湯呑みへ伸びて、少し困った。"]], advance);}},
{ name: "顔のない参拝者", when: "village", fn: () => seq([[null, "無貌観音が庭に立っている。顔はないのに、慈悲深い気配がする。"], [null, "手を合わせると、観音様は静かに頷いた……気がした。"]], advance)},
{ name: "黒い日差し", when: "field", fn: () => { S.humanity -= 4; setScene("forbidden"); seq([[null, "黒陽妃の出現によって太陽が黒くなった。昼なのに、夕暮れのような暗さだ。"], [null, "村人たちは何事もないように畑仕事を続けている。ここでは、これが日常なのだ。"]], advance);}},
{ name: "夜を食べる蝶", when: "night", fn: () => seq([[null, "夜喰蝶によって室内の光が消えた。蝶が、灯りの「夜の部分」だけを食べていく。"], [null, "真っ暗な部屋で、蝶の羽ばたきだけが聞こえた。不思議と、怖くはなかった。"]], advance)},
{ name: "夜明けの女性", when: "field", fn: () => seq([[null, "早朝にだけ薄明姫と会話できる。彼女は薄明の色の着物を着ている。"], ["薄明姫", "「おはよう。今日も、いい夕暮れになるといいね」"], [null, "朝なのに夕暮れの話をするのが、この村の挨拶らしい。"]], advance)},
{ name: "赤い羽根", when: "village", fn: () => { setScene("magatsudori_nest", "magatsudori"); item("禍津鳥の羽根", 1); seq([[null, "禍津鳥の羽根が庭に落ちている。真紅の羽根は、触れるとほんのり温かい。"], [null, "空を見上げると、赤い鳥の影が夕空を横切っていった。を拾った。"]], advance);}},
{ name: "夕暮れの影", when: "village", fn: () => { setScene("forbidden", "yuuyake"); S.humanity -= 3; seq([[null, "夕焼鴉が遠くから主人公を見つめている……という言い伝えがある。"], [null, "夕闇の中に、赤く発光する影が見えた気がした。けれど夕焼鴉は都市伝説であり、機構の公式記録には存在しない。見間違いかもしれない。"]], advance);}}
];

/* ---------- エンディング ---------- */
const ENDINGS = {
1: ["END 01「蛇籠村の住民」", "怪異たちと共存し、村で穏やかな生活を続ける。", "朝は畑に出て、夕方は角目様とお茶を飲む。人間にとっての非日常は、いつの間にか主人公にとっても日常になっていた。"],
2: ["END 02「帰郷」", "人間界へ帰還する。数年後、自宅に角目様からの手紙が届く。", "都会の夕空は、蛇籠村ほど赤くない。けれど時々、背後から名前を呼ぶ声がする。振り返ってはいけないと、知っているのに。"],
3: ["END 03「神隠し」", "人間性を完全に失い、主人公自身が怪異となる。", "村の住民たちは、新しい隣人を温かく迎えた。夕闇の中、主人公の影だけが、少し長く伸びている。"],
4: ["END 04「忘却」", "赤縄様によって過去の記憶をすべて失い、村で新しい人生を始める。", "目覚めた主人公は、自分の名前も思い出せない。けれど玄関先には赤い木の実が置かれていて、それが何故か懐かしかった。"],
5: ["END 05「新たな隣人」", "怪異との深い信頼関係を築いた場合に解放される隠しエンディング。", "数年後、蛇籠村に新しい人間が引っ越してくる。主人公は手土産を持って、その家の玄関を叩く。"]
};
function ending(n) {
if (!S.endings.includes(n)) S.endings.push(n);
save();
setScene(n === 2? "entrance": n === 3? "forbidden": "room", n === 5? "kakume": null);
setBgmOverride(BGM_DEFAULT);
const [titleText, summary, body] = ENDINGS[n];
const steps = [[null, titleText], [null, summary], [null, body]];
if (n === 5) steps.push(["主人公", "「お隣に住んでおります。こちら、つまらないものですが」"]);
steps.push([null, "― 蛇籠村見聞録 ―"]);
seq(steps, () => choices([
{ label: "このまま村で暮らし続ける", fn: () => { if (n === 3) S.humanity = 15; if (n === 4) { S.humanity = 70;} advance();}},
{ label: "最初からやり直す", fn: () => { localStorage.removeItem(SAVE_KEY); S = newState(); title();}},
{ label: "タイトルに戻る", fn: title}
]));
}

/* ---------- 起動 ---------- */
// ブラウザの仕様上、初回はタップ等の操作後に再生を始める
document.addEventListener("pointerdown", () => {
  if (!bgmInteracted) { bgmInteracted = true; updateBgm(); }
});
bgmButtonLabel();
$("btn-bgm").addEventListener("click", () => {
  bgmInteracted = true;
  bgmEnabled = !bgmEnabled;
  try { localStorage.setItem(BGM_KEY, bgmEnabled ? "on" : "off"); } catch (e) {}
  bgmButtonLabel();
  updateBgm();
});
$("btn-save-note").addEventListener("click", () => {
if (!S) { S = newState();}
howto();
});
title();
