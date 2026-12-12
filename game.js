"use strict";
/* 蛇籠村百怪録 ― 蛇籠村見聞録・人ならざるものと暮らす日々 ― */
const $ = id => document.getElementById(id);
const PHASES = ["朝", "昼", "夕刻", "夜"];
const SAVE_KEY = "hebikago-hyakka-save-v1";
const BGM_KEY = "hebikago-hyakka-bgm";
const BGM_VOLUME_KEY = "hebikago-hyakka-bgm-volume";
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
/* 音量はプレイヤーがスライダーで調整できる（0〜100%）。
   スライダー100%でも大きすぎないよう上限を0.32とし、
   初期値25%が従来の0.08に相当する。0%で実質無音。
   iOS SafariはAudio要素のvolumeを無視するため、音量はWeb Audio APIの
   GainNodeで制御する（PCのChrome/Edge/Firefox/Safariでも同じ経路で効く）。
   Web Audioが使えない環境では従来のaudio.volume方式にフォールバックする */
const BGM_VOLUME_MAX = 0.32;
const BGM_VOLUME_DEFAULT = 0.08;
let bgmVolume = BGM_VOLUME_DEFAULT;
try {
  const savedVolume = parseFloat(localStorage.getItem(BGM_VOLUME_KEY));
  if (isFinite(savedVolume)) bgmVolume = Math.max(0, Math.min(BGM_VOLUME_MAX, savedVolume));
} catch (e) {}
const BGM_DEFAULT = "default_bgm"; // BGM割り当てのない場面・画面のみこの曲（既存場面には適用しない）
let bgmAudios = {}, bgmScene = null, bgmOverride = null, bgmInteracted = false;
let bgmCurrent = null;   // 今鳴らすべき曲（nullなら無音）
let bgmGeneration = 0;   // 世代番号。古い再生・フェード処理を無効化する
let bgmFadeTimer = null; // フェードイン用タイマー（常に最大1つ）
let bgmStarting = null;  // play()の完了待ちの曲キー（再開判定用）
let bgmEnabled = true;
try { bgmEnabled = localStorage.getItem(BGM_KEY) !== "off"; } catch (e) {}
let bgmCtx = null;            // AudioContext（初回タップ時に生成）
let bgmWebAudioFailed = false; // Web Audioが使えない環境（volume方式で制御）
let bgmGains = {};            // 曲キー -> GainNode（接続済みの曲のみ）
let bgmGainFailed = {};       // 曲キー -> true（接続失敗。その曲はvolume方式）
function bgmWantedTrack() {
  if (!bgmEnabled || !bgmInteracted) return null;
  const key = bgmOverride || BGM_TRACKS[bgmScene] || BGM_DEFAULT;
  if (typeof AUDIO === "undefined" || !AUDIO[key]) return null;
  return key;
}
/* AudioContextを生成・再開する。必ずユーザー操作（タップ等）の流れで呼ぶ。
   iOSの自動再生制限のため、生成もresumeも操作直後に行う。
   既に作られたAudio要素があればGainNodeへ接続し直す */
function bgmUnlock() {
  if (bgmWebAudioFailed) return;
  try {
    if (!bgmCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) { bgmWebAudioFailed = true; return; }
      bgmCtx = new AC();
      for (const key of Object.keys(bgmAudios)) bgmConnect(key);
    }
    if (bgmCtx.state === "suspended" && bgmCtx.resume) {
      const p = bgmCtx.resume();
      if (p && p.catch) p.catch(() => {});
    }
  } catch (e) {
    /* 生成に失敗したらvolume方式のままにする（接続済みの曲はGainNodeで制御） */
    if (!bgmCtx) bgmWebAudioFailed = true;
  }
}
/* Audio要素をGainNode経由で出力へ接続する（要素ごとに一度だけ）。
   接続後は要素側のvolumeを1にし、音量はGainNodeだけで制御する */
function bgmConnect(key) {
  const a = bgmAudios[key];
  if (!a || !bgmCtx || bgmGains[key] || bgmGainFailed[key]) return;
  try {
    const gain = bgmCtx.createGain();
    gain.gain.value = a.volume; // 現在の音量を引き継いでから接続する
    gain.connect(bgmCtx.destination);
    const source = bgmCtx.createMediaElementSource(a);
    source.connect(gain);
    bgmGains[key] = gain;
    a.volume = 1;
  } catch (e) {
    bgmGainFailed[key] = true; // この曲はaudio.volume方式で制御する
  }
}
function bgmEnsure(key) {
  if (!bgmAudios[key]) {
    const a = new Audio(AUDIO[key]);
    a.loop = true;
    a.volume = 0;
    bgmAudios[key] = a;
    bgmConnect(key); // AudioContextがあればGainNodeへ（なければvolume方式）
  }
  return bgmAudios[key];
}
/* 曲の現在の出力レベル（GainNode接続時はgain値、未接続時はvolume） */
function bgmGetLevel(key) {
  const gain = bgmGains[key];
  if (gain) return gain.gain.value;
  const a = bgmAudios[key];
  return a ? a.volume : 0;
}
function bgmSetLevel(key, value) {
  const gain = bgmGains[key];
  if (gain) { try { gain.gain.value = value; } catch (e) {} return; }
  const a = bgmAudios[key];
  if (a) { try { a.volume = value; } catch (e) {} }
}
/* 曲を確実に止める。再生開始待ち（play()のPromise未解決）の曲も対象にする。
   止めた後に遅れて再生が始まった場合は、play()側の世代チェックで止め直す */
function bgmStop(key) {
  const a = bgmAudios[key];
  if (!a) return;
  try { a.pause(); } catch (e) {}
  try { a.currentTime = 0; } catch (e) {}
  bgmSetLevel(key, 0);
}
function bgmFadeIn(key, generation) {
  bgmEnsure(key);
  clearInterval(bgmFadeTimer);
  bgmFadeTimer = setInterval(() => {
    if (generation !== bgmGeneration || bgmCurrent !== key) {
      clearInterval(bgmFadeTimer); bgmFadeTimer = null; return;
    }
    const level = bgmGetLevel(key);
    const step = Math.max(0.003, bgmVolume * 0.18);
    if (level >= bgmVolume - step) {
      bgmSetLevel(key, bgmVolume);
      clearInterval(bgmFadeTimer); bgmFadeTimer = null;
    } else {
      bgmSetLevel(key, Math.min(level + step, bgmVolume));
    }
  }, 50);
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
  bgmUnlock(); // AudioContextの生成・再開（操作の流れで呼ばれる）
  const a = bgmEnsure(key);
  bgmSetLevel(key, 0);
  bgmStarting = key;
  const p = a.play();
  if (p && p.then) {
    p.then(() => {
      if (bgmStarting === key) bgmStarting = null;
      /* 再生開始が遅れた間に場面が変わっていたら、鳴り始めた曲を止める。
         同じ曲に戻ってきている場合は止めない（今鳴らすべき曲のため） */
      if (bgmCurrent !== key) bgmStop(key);
    }).catch(() => { if (bgmStarting === key) bgmStarting = null; });
  } else {
    bgmStarting = null;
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
/* 音量スライダー（0〜100%）と現在の設定値を同期する */
function bgmVolumeUi() {
  const percent = Math.round(bgmVolume / BGM_VOLUME_MAX * 100);
  const slider = $("bgm-volume"), label = $("bgm-volume-value");
  if (slider) slider.value = String(percent);
  if (label) label.textContent = percent + "%";
}
/* 音量を設定し、保存して、今鳴っている曲へ即座に反映する。
   触るのは現在の曲だけなので、調整で曲が重なることはない */
function setBgmVolume(volume) {
  bgmVolume = clamp(Number(volume) || 0, 0, BGM_VOLUME_MAX);
  try { localStorage.setItem(BGM_VOLUME_KEY, String(bgmVolume)); } catch (e) {}
  bgmVolumeUi();
  if (bgmCurrent && bgmAudios[bgmCurrent]) {
    clearInterval(bgmFadeTimer); bgmFadeTimer = null;
    bgmSetLevel(bgmCurrent, bgmVolume); // GainNode（またはvolume）へ即反映
  }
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
    knowledge: {}, booksRead: [], pending: [], clues: {},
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
  if (!out.knowledge || typeof out.knowledge !== "object" || Array.isArray(out.knowledge)) out.knowledge = {};
  if (!Array.isArray(out.booksRead)) out.booksRead = [];
  out.booksRead = out.booksRead.filter(x => typeof x === "string");
   if (!out.clues || typeof out.clues!== "object" || Array.isArray(out.clues)) out.clues = {};
if (!Array.isArray(out.pending)) out.pending = [];
  out.pending = out.pending.filter(x => x && typeof x === "object" && typeof x.type === "string");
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
    desc: "角目様が持ってくる赤い木の実が、夕闇の中で熟しきったもの。透き通るほど赤く、触れるとほんのり温かい。食べると夕焼けの味が濃く広がり、身体の芯から力が湧く。ただし、少しだけ人間から遠ざかる気がする。" },
  "赤い木の実": { desc: "蛇籠村のあちこちで実る、夕焼け色の木の実。甘くて、少しだけ鉄の匂いがする。村人も怪異も好んで食べる、この村の味。",
    use: { label: "食べる（体力回復）", stamina: 10, text: "赤い木の実を食べた。夕焼けの味がして、少し元気が出た。" } },
  "山の木の実": { desc: "森で採れる素朴な木の実。酸味が強く、目が覚める。売店ではそこそこの値で買い取ってくれる。",
    use: { label: "食べる（体力回復）", stamina: 8, text: "山の木の実を齧った。酸っぱくて、目が覚めた。" } },
  "夕暮れ柿": { desc: "秋の夕暮れにだけ色づくという柿。実の表面に、夕日のような模様が浮かぶ。甘く、食べると懐かしい気持ちになる。",
    use: { label: "食べる（体力回復・人間性回復）", stamina: 14, humanity: 2, text: "夕暮れ柿を食べた。甘くて、子供の頃の夕方を思い出した。人間らしい気持ちが戻ってくる。" } },
  "青い実": { desc: "まだ熟していない青い実。そのままでは渋くて食べられないが、売店のトメさんは漬物にすると言う。怪異の中には、この渋さを好む者もいるらしい。" }
};
function showItem(name) {
  const info = ITEM_INFO[name];
  setScene("room", info.img);
  setBgmOverride(BGM_DEFAULT);
  const list = [];
  if (info.use) list.push({ label: info.use.label, fn: () => {
    item(name, -1);
    if (info.use.stamina) S.stamina = clamp(S.stamina + info.use.stamina, 0, 100);
    if (info.use.humanity) S.humanity = clamp(S.humanity + info.use.humanity, 0, 100);
    seq([[null, info.use.text]], () => showRecord());
  }});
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
  $("st-day").textContent = `第${S.day}日　${seasonOf(S.day)}　${PHASES[S.phase]}`;
  $("st-money").textContent = `所持金 ${S.money.toLocaleString()}円`;
  $("st-stamina").style.width = clamp(S.stamina, 0, 100) + "%";
  $("st-humanity").style.width = clamp(S.humanity, 0, 100) + "%";
   $("st-place").textContent = `現在地：${S.place}`;
const objEl = $("st-objective");
if (objEl) objEl.textContent = objectiveText();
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
    [null, "転入のときに主人公の名前と、村での呼ばれ方を決められる。記録はこの端末に保存され、タイトルの「記録の管理」からJSONファイルとして書き出してバックアップしたり、読み込んで復元したりできる。名前の変更もそこからできる。"],
    [null, "「行く場所を選ぶ」で自宅・村の通り・売店・機構・祠・森・禍津鳥の巣の湖などへ移動でき、場所ごとにできる行動が変わる。森や村では実の採取ができ、季節や場所で採れる実が変わる。採れた実は食べたり、売店で売ったりできる。"],
    [null, "自宅の本棚や機構の資料室では本が読める。記録や言い伝え、怪異図鑑を読むと知識が増え、採取や会話、危険な場所での振る舞いが変わることがある。"],
     [null, "物語は、自分の行動で進められる。画面上部に「目的」と手がかりの数が表示されるので、「調べものをする」で聞き込み・跡を追う・記録と照合するなどして手がかりを集めよう。手がかりが揃うと「物語を進める」選択肢が現れる。急がず日常を暮らしていても、やがて物語は訪れる。"],
[null, "禍津鳥は災いを運ぶ恐ろしい存在である。巣のある湖や羽根には、軽い気持ちで近づかないこと。"]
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
  S.flags.festivalDeferred = false;
  S.chapter = Math.max(S.chapter, 6); updateStatus(); setScene("forbidden", "yuuyake"); S.place = "夕闇神楽の広場"; updateStatus();
  seq([
    [null, "第六章　夕闇神楽"],
    [null, "年に一度、蛇籠村では夕闇神楽が執り行われる。村人も怪異も祭事の準備に追われ、主人公も供物の採取を手伝うことになる。"],
    [null, "祭事当日、空は真紅に染まり、夕焼鴉が姿を現すという言い伝えがある。――もっとも、夕焼鴉は都市伝説であり、機構の公式記録には存在しない。"],
    [null, "しかし、その日を境に村の外へ続く道が消失する。主人公は、この村に留まるか、人間の世界へ帰る方法を探すか、決断することになる。"]
  ], () => choices([
    { label: "この村に留まる", fn: () => ending(totalAff() >= 120 ? 5 : 1) },
    { label: "人間の世界へ帰る方法を探す", fn: () => ending(2) },
    ...((S.flags.festivalHelp || know("kagura")) ? [{ label: "供物を捧げて神楽を支え、村に留まる", fn: () => ending(totalAff() >= 100 ? 5 : 1) }] : []),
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
const pendingTexts = processPending(); save();
seq([[null, `第${S.day}日の朝。障子の向こうで、誰かが挨拶をする声がした。人間かどうかは、もう気にしない。`], ...pendingTexts], daily);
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
const inter = interludeGate();
if (inter) { inter(); return;}
const scenes = [
["room", "自宅", "朝の光が障子を透かす。畑の土の匂いと、どこかで鈴の音がする。"],
[S.humanity <= 70? "forest_mist": "forest_sun", "森", "昼の森は静かだ。木漏れ日の向こうで、何かがこちらを見ている気がする。"],
["entrance", "村の通り", "夕刻。家々の灯りが点り始め、人ならざる住民たちも家路につく時間だ。"],
["forest", "自宅", "夜。月明かりの森の入り口で、石灯籠の火が揺れている。今夜はどんな客が来るだろう。"]
];
const [img, place, desc] = scenes[S.phase];
S.place = place; updateStatus(); setScene(img);
say(null, `第${S.day}日　${seasonOf(S.day)}　${PHASES[S.phase]}。${desc}`, () => choices(dailyChoices()));
}
function dailyChoices() {
const list = [];
if (S.phase === 0) {
list.push({ label: "畑仕事をする", fn: () => actFarm()});
list.push({ label: "朝の挨拶回りをする", fn: () => actGreet()});
list.push({ label: "実の採取をする", fn: () => gatherMenu()});
if (hasItem("源蔵じいさんの種") && !S.flags.seedPlanted) list.push({ label: "源蔵じいさんの種を蒔く", fn: () => {
  item("源蔵じいさんの種", -1); S.flags.seedPlanted = true; schedule(3, "harvest"); S.stamina -= 8;
  seq([[null, "畑の隅に、源蔵じいさんの種を蒔いた。夕暮れ色の花が咲くという。実るのが楽しみだ。"]], advance);
}});
} else if (S.phase === 1) {
list.push({ label: "森で採取する", fn: () => actGather()});
list.push({ label: "実の採取をする", fn: () => gatherMenu()});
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
const obj = currentObjective();
if (obj && obj.ready) list.unshift({ label: "【物語を進める】" + obj.readyLabel, fn: () => startNextChapter() });
if (S.chapter >= 6 && S.flags.festivalDeferred) list.unshift({ label: "【夕闇神楽】留まるか帰るか、決断する", fn: () => chapter6() });
list.push({ label: "調べものをする（手がかりを探す）", fn: () => investigateMenu()});
list.push({ label: "行く場所を選ぶ", fn: () => travelMenu()});
list.push({ label: "本を読む", fn: () => readBookMenu("home", () => choices(dailyChoices())) });
list.push({ label: "家で休む", fn: () => { S.stamina = clamp(S.stamina + 18, 0, 100); setScene("room"); seq([[null, "座布団に座り、温かいお茶を飲んだ。彼岸花の灯りが、静かに揺れている。"]], advance);}});
list.push({ label: "記録を見る（好感度・持ち物）", fn: () => showRecord()});
return list;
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
[null, `${itemText}\n${endText}`],
[null, `季節：${seasonOf(S.day)}／読んだ本：${S.booksRead.length}冊${know("magatsu") ? "／禍津鳥の警告を知っている" : ""}${know("fruit") ? "／実の目利きができる" : ""}`],
[null, objectiveText()],
[null, clueListText()],
[null, yuuyakeTruthText()]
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
say(null, "森で何を探そうか。", () => choices([
{ label: "実の採取をする", fn: () => { S.stamina += 10; gatherMenu(); } },
{ label: "花や珍しいものを探す", fn: () => {
  if (Math.random() < 0.25 + (know("fruit") ? 0.1 : 0)) { item("徒花", 1); setScene(S.humanity <= 70? "forest_mist": "forest_sun", "adabana");
    seq([[null, "森の奥で、夕暮れ色の花が咲いていた。咲いても実を結ばない、徒花だ。"],
         [null, "花びらは散る気配もなく、静かにこちらを見ている。を摘んだ。"]], advance); return; }
  const finds = ["珍しい木の実", "赤い木の実", "白い絹糸", "山の幸"];
  const f = rand(finds); item(f, 1);
  if (Math.random() < 0.4) { rand(DAILY_EVENTS.filter(e => e.when === "forest")).fn(); return;}
  seq([[null, `森で${f}を見つけた。霧の向こうで、鳥居の影が見えた気がした。`]], advance);
} },
{ label: "やめておく", fn: () => { S.stamina += 10; choices(dailyChoices()); } }
]));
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
...(know("zukan") ? [{ label: "図鑑で読んだ話をする", fn: () => { aff("角目様", 7);
  seq([["角目様", "「怪異図鑑を、読んでくださったのですね。……私のことも、書いてありましたか。少し、恥ずかしいです」"]], advance); }}] : []),
...(hasItem("血潮の実") ? [{ label: "血潮の実を一緒に食べる", fn: () => { item("血潮の実", -1); aff("角目様", 12); S.humanity -= 3; schedule(2, "kakumeVisit");
  seq([[null, "血潮の実を半分に分けて、二人で食べた。夕焼けの味が、口いっぱいに広がる。"],
       ["角目様", "「……同じものを食べると、同じ夕暮れを見られる気がしますね」"]], advance); }}] : []),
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
    ...(["山の木の実", "青い実", "夕暮れ柿", "赤い木の実"].some(n => hasItem(n)) ? [{ label: "採れた実を売る", fn: () => {
        const prices = { "山の木の実": 120, "青い実": 80, "夕暮れ柿": 300, "赤い木の実": 150 };
        let total = 0; const sold = [];
        for (const n of Object.keys(prices)) {
          const c = S.items[n] || 0;
          if (c > 0) { total += prices[n] * c; sold.push(`${n}×${c}`); item(n, -c); }
        }
        S.money += total; aff("佐伯トメ", 3);
        seq([["佐伯トメ", `「${sold.join("、")}だね。合わせて${total}円で買い取るよ。青い実は漬物にすると美味いんだ」`]], advance);
      } }] : []),
    { label: "帰る", fn: () => advance() }
  ]));
});
}
function actNest() {
setScene("magatsudori_nest", Math.random() < 0.5 ? "magatsudori" : null);
S.place = "禍津鳥の巣のある湖"; updateStatus();
seq([
[null, "真紅の空を映す湖のほとり。小さな祠の向こうに、禍津鳥の巣がある。"],
[null, "禍津鳥は災いを運ぶ鳥。村人は誰も近づかない。その羽根は不吉の前触れであり、巣に近づく者は災いを家に持ち帰るという。"],
[null, "水面は夕焼け色に染まり、時折、赤い羽根が風に舞って落ちてくる。空気が、張り詰めている。"]
], () => choices([
{ label: "落ちている羽根を探す", fn: () => {
    const danger = know("magatsu") ? 0.2 : 0.45;
    if (Math.random() < danger) {
      S.stamina -= 15; S.humanity -= 5; item("禍津鳥の羽根", 1);
      setScene("magatsudori_nest", "magatsudori");
      seq([[null, "羽根に手を伸ばした瞬間、真紅の翼が空を覆った。禍津鳥の叫びが湖面を震わせ、災いの風が吹き荒れる。"],
           [null, "羽根を掴んで逃げ帰った。けれど、その不吉さは手に残っている。"]], advance);
    } else if (Math.random() < 0.7) { item("禍津鳥の羽根", 1);
      seq([[null, "真紅の羽根を見つけた。触れるとほんのり温かい。……不吉な温かさだ。を拾った。"]], advance); }
    else seq([[null, "今日は羽根は見つからなかった。湖面に、自分の影だけが長く伸びている。早く帰ろう。"]], advance);
  } },
{ label: "巣に近づいてみる", fn: () => {
    S.stamina -= 20; S.humanity -= 6;
    setScene("magatsudori_nest", "magatsudori");
    if (Math.random() < 0.5) { item("血潮の実", 1);
      seq([[null, "巣に近づくと、真紅の翼が大きく広がった。禍津鳥が、災いそのものの姿でこちらを見下ろしている。"],
           [null, "命からがら逃げ帰った。足元に血潮の実が転がっていたが、二度と近づくまい。"]], advance); }
    else seq([[null, "巣に近づくと、真紅の翼が大きく広がった。禍津鳥の叫びに、身体の芯まで震えた。"],
              [null, "何も得られず、ただ恐ろしさだけを持ち帰った。禍津鳥は、恐ろしい存在だ。"]], advance);
  } },
{ label: "祠に手を合わせる", fn: () => { S.humanity -= 1;
    seq([[null, "手を合わせると、遠くで鳥の声がした。巣の主が見ている。災いが、少しだけ遠のいた気がした。"]], advance); } },
{ label: "帰る", fn: () => advance() }
]));
}
function actInstitution() {
grantClue("askKyouya");
setScene("institution", "kyouya"); S.place = "宗教法人旧人類慰霊機構"; updateStatus(); aff("逢魔ヶ刻狂矢", 3);
seq([
["逢魔ヶ刻狂矢", "「おや、ご来訪ありがとうございます。村の暮らしはいかがですか」"],
["逢魔ヶ刻狂矢", "「注意事項は守っていただけておりますか。……日没後、背後から名前を呼ばれても、振り返ってはいけませんよ」"],
[null, "機構の看板と狐の石像が、夕闇の中で静かにこちらを見ている。"]
], () => {
  const list = [];
  if (hasItem("月華")) list.push({ label: "月華を渡す", fn: () => { item("月華", -1); aff("逢魔ヶ刻狂矢", 10); setScene("institution", "gekka");
      seq([["逢魔ヶ刻狂矢", "「月華……。朝には消えてしまう花を、よくぞ摘んでこられましたね。ありがたく、記録に残させていただきます」"],
           [null, "狂矢は花を両手で受け取り、紫のアイシャドウの目を細めて微笑んだ。"]], advance); } });
  if (hasItem("禍津鳥の羽根") || know("magatsu")) list.push({ label: "禍津鳥について尋ねる", fn: () => { aff("逢魔ヶ刻狂矢", 5);
      seq([["逢魔ヶ刻狂矢", "「禍津鳥は災いを運ぶ鳥です。巣のある湖には、決して近づかないでください。羽根を拾うのも、本来は避けるべきことです」"],
           ["逢魔ヶ刻狂矢", "「……それでも近づくなら、祠に手を合わせ、帰り道を振り返らないこと。記録にも、そうあります」"]], advance); } });
  list.push({ label: "資料室で本を読む", fn: () => readBookMenu("institution", () => placeMenu("institution")) });
  list.push({ label: "帰る", fn: advance });
  choices(list);
});
}
function actShrine() {
grantClue("shrineRope");
setScene("entrance"); S.place = "赤縄様の祠"; updateStatus();
const shrineChoices = () => {
choices([
{ label: "お参りだけして帰る", fn: () => { aff("赤縄様", 4); seq([[null, "手を合わせると、心が少し軽くなった。"]], advance);}},
...(hasItem("死花") ? [{ label: "死花を供える", fn: () => {
  item("死花", -1); aff("赤縄様", 10); S.humanity -= 2; setScene("entrance", "shibana");
  seq([[null, "死花を祠に供えた。赤い縄が、そっと花を絡め取る。"],
       [null, "忘れたい記憶が、ほんの少しだけ遠のいた気がした。"]], advance);
}}] : []),
...(know("zukan") ? [{ label: "赤い縄の結び目を読む", fn: () => { aff("赤縄様", 6); S.humanity -= 2;
  seq([[null, "図鑑で読んだとおり、縄の結び目を辿った。誰かの忘れたい記憶が、静かに結ばれている。田村さんのことも、思い出した。"]], advance); }}] : []),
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
grantClue("suzuBell");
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

/* ---------- 季節・知識・後日への影響 ---------- */
const SEASONS = ["春", "夏", "秋", "冬"];
function seasonOf(day) { return SEASONS[Math.floor(((day || 1) - 1) / 15) % 4]; }
function know(k) { return !!(S.knowledge && S.knowledge[k]); }
function learn(k) { if (!S.knowledge) S.knowledge = {}; S.knowledge[k] = true; }
function schedule(daysLater, type) {
  if (!Array.isArray(S.pending)) S.pending = [];
  S.pending.push({ day: S.day + daysLater, type });
}
function processPending() {
  // 朝に、過去の選択の結果が届く（後日への影響）
  const texts = [];
  if (!Array.isArray(S.pending)) S.pending = [];
  const due = S.pending.filter(x => x.day <= S.day);
  S.pending = S.pending.filter(x => x.day > S.day);
  for (const ev of due) {
    if (ev.type === "harvest") {
      item("夕暮れ柿", 2); item("赤い木の実", 2);
      texts.push([null, "畑の隅に蒔いた源蔵じいさんの種が実っていた。夕暮れ色の実が、朝露に濡れて光っている。夕暮れ柿と赤い木の実を収穫した。"]);
    } else if (ev.type === "letterReply") {
      S.money += 1000; S.humanity = clamp(S.humanity + 3, 0, 100);
      texts.push([null, "青山さんが都会からの返事を届けてくれた。懐かしい字と、少しのお金が同封されていた。人間の世界との繋がりが、まだ細く残っている。"]);
    } else if (ev.type === "suzuReturn") {
      item("眠り花", 1);
      texts.push([null, "枕元に眠り花が置かれていた。屋根裏で、ちりん、と鈴が鳴る。鈴鼠のお礼らしい。"]);
    } else if (ev.type === "kakumeVisit") {
      aff("角目様", 6); item("血潮の実", 1);
      texts.push([null, "玄関先に血潮の実が置かれていた。角目様の置き手紙が添えられている。「先日はありがとうございました」"]);
    } else if (ev.type === "saltConsequence") {
      S.humanity -= 5;
      texts.push([null, "崩れたままの赤い盛り塩の向こうから、昨夜、何かが家を覗いていた気がする。障子に、細長い影の跡が残っていた。"]);
    } else if (ev.type === "tomeThanks") {
      item("赤い木の実", 2); aff("佐伯トメ", 4);
      texts.push([null, "売店のトメさんが、赤い木の実を分けてくれた。「この間のお礼だよ、{nick}」"]);
    }
  }
  return texts;
}

/* ---------- 本（読み物） ---------- */
const BOOKS = [
{ id: "record", title: "怪異管理記録 抄", where: "institution", knowledge: "record",
  pages: [
    [null, "宗教法人旧人類慰霊機構の記録の一部。行政文書のような冷静な文体で、村の怪異との付き合い方が記されている。"],
    [null, "「人間以外の住民にも、可能な限り挨拶をすること。挨拶は結界であり、礼儀であり、生存戦略である」"],
    [null, "「供物は翌朝まで放置すること。受け取る側の都合を、人間が勝手に決めてはならない」"],
    [null, "読み終えると、村の決まりの意味が少し分かった気がした。"]
  ] },
{ id: "legend", title: "蛇籠村の言い伝え集", where: "home", knowledge: "legend",
  pages: [
    [null, "村に伝わる言い伝えを集めた古い本。表紙は色褪せ、ページの端が赤く染まっている。"],
    [null, "「夕暮れが終わらない日は、夕闇が村を数え直している日である。外に出る者は、数え間違えられる」"],
    [null, "「北東の赤い盛り塩は、村と禁足地の境。崩れたら、すぐに直すか機構へ知らせること」"],
    [null, "言い伝えは、ただの迷信ではなさそうだ。"]
  ] },
{ id: "zukan", title: "怪異図鑑 ― 隣人たち ―", where: "home", knowledge: "zukan",
  pages: [
    [null, "角目様：両目から真紅の角が伸びる女性。お隣に住む。赤い木の実を好み、結ばれなかった願い＝徒花を贈られると喜ぶという。"],
    [null, "鈴鼠：尻尾に神楽鈴をつけた小さな鼠。盗み癖があるが、仲良くなると失くした物や眠り花を持ってくる。"],
    [null, "白縫様：顔を白い糸で覆う女性。雨の日に衣服を繕う。縫い目の数は数えないのが礼儀。"],
    [null, "赤縄様：忘れたい記憶を奉納できる祠の主。死花を供えると、記憶が少し遠のくという。"]
  ] },
{ id: "magatsu", title: "禍津鳥に関する警告記録", where: "institution", knowledge: "magatsu",
  pages: [
    [null, "機構の警告記録。冒頭に赤字で「禍津鳥に近づくな」とある。"],
    [null, "「禍津鳥は災いを運ぶ鳥である。その羽根は不吉の前触れであり、巣のある湖は村人ですら近づかない。羽根を拾う者は、災いを家に持ち帰る」"],
    [null, "「巣に近づきすぎれば、真紅の翼に襲われる。生きて帰れても、人間性の一部を湖に置いてくることになる」"],
    [null, "「ただし、羽根を拾う前に祠へ手を合わせ、帰り道を振り返らなければ、災いは薄れるという」"],
    [null, "……禍津鳥は、恐ろしい存在だ。軽い気持ちで湖へ行ってはいけない。"]
  ] },
{ id: "yuuyake", title: "夕焼鴉の都市伝説集", where: "home", knowledge: "yuuyake",
  pages: [
    [null, "夕焼鴉に関する噂話を集めた本。ただし、これは都市伝説であり、機構の公式記録には夕焼鴉は存在しない。"],
    [null, "「夕暮れが終わらない日に、赤く発光する鴉が村を見つめているという。見た者は、村の外へ出られなくなるらしい」"],
    [null, "「夕闇神楽の日に姿を現すとも言われるが、確かな記録はない。言い伝えと事実は、分けて考えるべきである」"],
    [null, "都市伝説として読む分には、興味深い本だった。"]
  ] },
{ id: "fruit", title: "果実と花の手帖", where: "home", knowledge: "fruit",
  pages: [
    [null, "村の実と花について書かれた手帖。採取のコツが細かく記されている。"],
    [null, "「実の採取は、熟したものだけを選ぶこと。青い実は漬物に、山の木の実は売店で売れる。秋には夕暮れ柿が色づく」"],
    [null, "「血潮の実は、赤い木の実が夕闇で熟しきったもの。人間性が薄れた者や、角目様に好かれた者の前に現れやすい」"],
    [null, "採取の目利きが、少し上達した気がする。"]
  ] },
{ id: "kagura", title: "夕闇神楽の手引き", where: "institution", knowledge: "kagura",
  cond: () => S.chapter >= 4 || S.affection["榊原さん"] >= 20 || S.day >= 12,
  pages: [
    [null, "年に一度の夕闇神楽についての手引き。供物の採取と、神楽の作法が記されている。"],
    [null, "「神楽の日、空は真紅に染まる。供物を捧げ、鈴の音に合わせて祈る者は、村に受け入れられる」"],
    [null, "「村に留まるか帰るかは、本人の決断である。ただし、供物を捧げた者の決断は、怪異たちにも重く受け止められる」"],
    [null, "神楽の日が近づいたら、思い出そう。"]
  ] }
];
function readBookMenu(where, back) {
  const list = BOOKS.filter(b => b.where === where && (!b.cond || b.cond()));
  const titleText = where === "institution"
    ? "機構の資料室。記録や手引きが、整然と並んでいる。管理者の許可のもと、読むことができる。"
    : "自宅の本棚。村で手に入れた本や、言い伝えの本が並んでいる。";
  say(null, titleText, () => {
    const choicesList = list.map(b => ({
      label: `『${b.title}』を読む${S.booksRead.includes(b.id) ? "（既読）" : ""}`,
      fn: () => readBook(b, back)
    }));
    choicesList.push({ label: "戻る", fn: back });
    choices(choicesList);
  });
}
function readBook(book, back) {
  const first = !S.booksRead.includes(book.id);
   if (first) { S.booksRead.push(book.id); learn(book.knowledge); if (book.id === "yuuyake") grantClue("yuuyakeBook"); }
   grantClue("recordCheck" + Math.max(1, Math.min(5, S.chapter)));
   if (book.id === "zukan") grantClue("bookZukan" + Math.max(1, Math.min(5, S.chapter)));
  const steps = [[null, `『${book.title}』を開いた。`], ...book.pages];
  if (!first) steps.push([null, "読み返してみると、前とは違うところが目に留まった。"]);
  seq(steps, () => {
    save();
    if (first) advance(); else if (back) back(); else choices(dailyChoices());
  });
}

/* ---------- 実の採取 ---------- */
function gatherMenu() {
  setScene(S.humanity <= 70 ? "forest_mist" : "forest_sun");
  S.place = "森"; updateStatus();
  say(null, `${seasonOf(S.day)}の森。実の成る木々が、夕暮れ色の光を受けている。どこで採取しようか。`, () => choices([
    { label: "村外れの果樹で実を採る", fn: () => actGatherFruit("villageTree") },
    { label: "森の奥で実と花を探す", fn: () => actGatherFruit("deepForest") },
    { label: "畑の隅の木で実を採る", fn: () => actGatherFruit("fieldTree") },
    { label: "湖畔の木で実を採る（禍津鳥の気配）", fn: () => actGatherFruit("lakeside") },
    { label: "やめておく", fn: () => choices(dailyChoices()) }
  ]));
}
function actGatherFruit(spot) {
  S.stamina -= 10;
  const season = seasonOf(S.day);
  const skill = know("fruit") ? 0.2 : 0;
  if (spot === "lakeside") {
    // 禍津鳥の巣に近い湖畔。実は豊かだが、恐ろしい存在の気配がある
    setScene("magatsudori_nest");
    seq([[null, "湖畔の木には、真紅の実が鈴なりになっている。けれど空気が張り詰めている。禍津鳥の巣が、すぐそこにあるのだ。"],
         [null, "村人は誰も、ここでは実を採らない。災いを家に持ち帰るからだという。"]], () => choices([
      { label: "それでも実を採る", fn: () => {
          const danger = know("magatsu") ? 0.25 : 0.5;
          if (Math.random() < danger) {
            S.stamina -= 18; S.humanity -= 5; item("血潮の実", 1);
            setScene("magatsudori_nest", "magatsudori");
            seq([[null, "枝に手を伸ばした瞬間、真紅の翼が空を覆った。禍津鳥だ。災いを運ぶ鳥の叫びが、湖面を震わせる。"],
                 [null, "命からがら逃げ帰った。手の中には、血潮の実が一つ。……代償は、小さくなかった。"]], advance);
          } else {
            item("血潮の実", 1); item("赤い木の実", 2);
            seq([[null, "息を殺して実を採った。血潮の実と赤い木の実を手に入れた。背後で、羽ばたきの音が遠ざかっていく。"]], advance);
          }
        } },
      { label: "祠に手を合わせてから採る", fn: () => {
          if (know("magatsu")) {
            item("赤い木の実", 2);
            seq([[null, "警告記録のとおり、祠に手を合わせ、帰り道を振り返らずに実を採った。災いは、薄れたようだ。赤い木の実を手に入れた。"]], advance);
          } else {
            S.humanity -= 3; item("赤い木の実", 1);
            seq([[null, "手を合わせて実を採ったが、遠くで鳥の声がした。不吉な気配が、背中に張り付いている。"]], advance);
          }
        } },
      { label: "引き返す", fn: () => seq([[null, "禍津鳥の気配に圧されて、引き返した。賢明な判断だったと思う。"]], advance) }
    ]));
    return;
  }
  say(null, "どの実を狙おうか。", () => choices([
    { label: "高い枝の熟した実を採る", fn: () => {
        if (Math.random() < 0.3 - skill) {
          S.stamina -= 8;
          seq([[null, "枝から足を滑らせて、尻餅をついた。実は採れなかった。森のどこかで、鈴の音が笑った気がした。"]], advance);
        } else {
          const got = season === "秋" ? "夕暮れ柿" : "赤い木の実";
          item(got, 2);
          seq([[null, `高い枝の${got}を採った。よく熟れていて、夕日の匂いがする。`]], advance);
        }
      } },
    { label: "落ちた実を拾う", fn: () => {
        const got = Math.random() < 0.5 ? "山の木の実" : "赤い木の実";
        item(got, 1);
        if (Math.random() < 0.3) item("青い実", 1);
        seq([[null, `落ちた${got}を拾った。傷はあるが、食べられそうだ。`]], advance);
      } },
    { label: "青い実も含めてたくさん採る", fn: () => {
        item("青い実", 2); item("山の木の実", 1);
        seq([[null, "青い実と山の木の実をたくさん採った。青い実は渋いが、売店では漬物用に買い取ってくれるという。"]], advance);
      } },
    ...(spot === "deepForest" ? [{ label: "花も探す", fn: () => {
        if (Math.random() < 0.35 + skill) { item("徒花", 1); setScene(S.humanity <= 70 ? "forest_mist" : "forest_sun", "adabana");
          seq([[null, "森の奥で、夕暮れ色の花が咲いていた。咲いても実を結ばない、徒花だ。を摘んだ。"]], advance); }
        else if ((S.humanity <= 60 || S.affection["角目様"] >= 40) && Math.random() < 0.4) { item("血潮の実", 1); setScene(S.humanity <= 70 ? "forest_mist" : "forest_sun", "chishio");
          seq([[null, "夕闇の中で、透き通るほど赤い実が光っていた。血潮の実だ。触れると、ほんのり温かい。"]], advance); }
        else seq([[null, "花は見つからなかった。霧の向こうで、鳥居の影が見えた気がした。"]], advance);
      } }] : []),
    ...(S.affection["鈴鼠"] >= 25 ? [{ label: "鈴鼠に手伝ってもらう", fn: () => {
        aff("鈴鼠", 4); item("山の木の実", 2);
        seq([[null, "屋根裏の鈴鼠が、枝の上を駆け回って実を落としてくれた。ちりん、ちりん、と得意げに鈴が鳴る。"]], advance);
      } }] : [])
  ]));
}

/* ---------- 行く場所を選ぶ ---------- */
const PLACES = [
{ id: "home", label: "自宅", scene: "room", place: "自宅",
  desc: "自宅。彼岸花の灯りと、屋根裏の鈴の音。本棚には村の本が並んでいる。",
  actions: () => [
    { label: "本を読む", fn: () => readBookMenu("home", () => placeMenu("home")) },
    { label: "家で休む", fn: () => { S.stamina = clamp(S.stamina + 18, 0, 100); seq([[null, "座布団に座り、温かいお茶を飲んだ。彼岸花の灯りが、静かに揺れている。"]], advance); } },
    ...(S.phase === 3 ? [{ label: "屋根裏の鈴鼠に話しかける", fn: actSuzunezumi }] : [])
  ] },
{ id: "street", label: "村の通り", scene: "entrance", place: "村の通り",
  desc: "村の通り。石畳に彼岸花が咲き、人間も人ならざる者も行き交っている。",
  actions: () => [
    { label: "村を散策する", fn: actWalk },
    { label: "朝の挨拶回りをする", fn: actGreet },
    { label: "角目様を訪ねる", fn: actKakume }
  ] },
{ id: "shop", label: "村営売店", scene: "entrance", place: "村営売店",
  desc: "村営売店。トメさんの笑い声と、赤い木の実の瓶詰めの匂いがする。",
  actions: () => [{ label: "店に入る", fn: actShop }] },
{ id: "institution", label: "宗教法人旧人類慰霊機構", scene: "institution", place: "宗教法人旧人類慰霊機構",
  desc: "宗教法人旧人類慰霊機構。看板と狐の石像が、静かにこちらを見ている。",
  actions: () => [
    { label: "機構を訪ねる", fn: actInstitution },
    { label: "資料室で本を読む", fn: () => readBookMenu("institution", () => placeMenu("institution")) }
  ] },
{ id: "shrine", label: "赤縄様の祠", scene: "entrance", place: "赤縄様の祠",
  desc: "赤縄様の祠。忘れたい記憶を奉納できるという。赤い縄が幾重にも結ばれている。",
  actions: () => [{ label: "祠へ行く", fn: actShrine }] },
{ id: "forest", label: "森", scene: null, place: "森",
  desc: "森。木漏れ日と霧と、実の成る木々。怪異の気配も濃い。",
  actions: () => [
    { label: "実の採取をする", fn: gatherMenu },
    { label: "森で採取する", fn: actGather }
  ] },
{ id: "nest", label: "禍津鳥の巣のある湖", scene: "magatsudori_nest", place: "禍津鳥の巣のある湖",
  desc: "真紅の空を映す湖。禍津鳥の巣がある。村人は近づかない、恐ろしい場所だ。",
  actions: () => [{ label: "湖へ行く", fn: actNest }] },
{ id: "deep", label: "蛇籠村深部", scene: "deep", place: "蛇籠村深部",
  cond: () => S.humanity <= 70,
  desc: "地図にない集落。怪異たちが商店を営み、洗濯物を干している。",
  actions: () => [{ label: "深部を歩く", fn: actDeep }] },
{ id: "forbidden", label: "禁足地", scene: "forbidden", place: "禁足地",
  cond: () => S.humanity <= 55,
  desc: "禁足地。真紅の夕日が差し、夕暮れが終わらない。入ってはいけない場所だ。",
  actions: () => [{ label: "禁足地の様子を見る", fn: actForbidden }] }
];
function placeScene(pl) {
  if (pl.id === "forest") return S.phase === 3 ? "forest" : (S.humanity <= 70 ? "forest_mist" : "forest_sun");
  return pl.scene;
}
function travelMenu() {
  say(null, "どこへ行こうか。", () => {
    const list = PLACES.filter(pl => !pl.cond || pl.cond())
      .map(pl => ({ label: pl.label, fn: () => placeMenu(pl.id) }));
    list.push({ label: "やめておく", fn: () => choices(dailyChoices()) });
    choices(list);
  });
}
function placeMenu(id) {
  const pl = PLACES.find(x => x.id === id);
  if (!pl) { choices(dailyChoices()); return; }
  S.place = pl.place; updateStatus();
  setScene(placeScene(pl), id === "institution" ? "kyouya" : null);
  say(null, pl.desc, () => {
     const list = pl.actions();
list.push({ label: "この場所を調べる（手がかり）", fn: () => investigatePlace(id)});
list.push({ label: "他の場所へ行く", fn: travelMenu});
    list.push({ label: "戻る", fn: () => choices(dailyChoices()) });
    choices(list);
  });
}

/* ---------- 章の合間の出来事（伏線・分岐・関係の変化） ---------- */
const INTERLUDES = [
{ id: "salt", cond: () => S.day >= 3 && S.phase === 2,
  fn: () => { setScene("entrance"); S.place = "村の北東"; updateStatus();
    seq([[null, "村の北東を通りかかると、赤い盛り塩が崩れているのを見つけた。注意事項の紙にあった、あの盛り塩だ。"],
         [null, "崩れた塩の向こう側から、冷たい風が吹いてくる。"]], () => choices([
      { label: "自分で直す", fn: () => { S.flags.saltFixed = true; aff("榊原さん", 8);
          seq([[null, "見よう見まねで盛り塩を直した。翌日、榊原さんからお礼の手紙が届いた。「結界を守ってくださって、ありがとうございます」"]], advance); } },
      { label: "機構に知らせる", fn: () => { S.flags.saltReported = true; aff("逢魔ヶ刻狂矢", 8);
          seq([["逢魔ヶ刻狂矢", "「ご報告ありがとうございます。すぐに対処いたします。……{name}様は、よく村を見ておられますね」"]], advance); } },
      { label: "見なかったことにする", fn: () => { S.flags.saltLeft = true; schedule(1, "saltConsequence");
          seq([[null, "見なかったことにして、足早に通り過ぎた。背後で、塩が崩れる音がした気がした。"]], advance); } }
    ])); } },
{ id: "letter", cond: () => S.day >= 6 && S.phase === 0,
  fn: () => { setScene("entrance");
    seq([[null, "青山さんが手紙を届けてくれた。都会の知人からの、久しぶりの便りだ。"],
         ["青山さん", "「{nick}宛ですよ。……返事を書くなら、預かります」"]], () => choices([
      { label: "返事を書く", fn: () => { S.flags.letterReplied = true; schedule(3, "letterReply"); aff("青山さん", 5);
          seq([[null, "村の暮らしのことを、少しだけ書いた。怪異のことは、書かなかった。"]], advance); } },
      { label: "書かない", fn: () => { S.humanity -= 3;
          seq([[null, "手紙をしまい込んだ。人間の世界が、少し遠くなった気がした。"]], advance); } }
    ])); } },
{ id: "tomeKakume", cond: () => S.day >= 8 && S.phase === 2 && S.affection["佐伯トメ"] >= 20 && S.affection["角目様"] >= 20,
  fn: () => { setScene("entrance", "kakume"); S.place = "村営売店"; updateStatus();
    seq([[null, "売店で、トメさんと角目様が話している。赤い木の実の瓶詰めの、味付けの相談らしい。"],
         ["佐伯トメ", "「角目様の木の実は甘いけど、少し塩を足すとね、夕暮れの味が引き立つんだよ」"],
         ["角目様", "「まあ。……人間の味付けは、奥が深いですね」"]], () => choices([
      { label: "試食を手伝う", fn: () => { S.flags.relTomeKakume = true; aff("佐伯トメ", 6); aff("角目様", 6); schedule(2, "tomeThanks");
          seq([[null, "三人で瓶詰めを味見した。人間と怪異の味付けが、夕暮れ色に溶け合っていく。"]], advance); } },
      { label: "そっと見守る", fn: () => { S.flags.relTomeKakume = true; aff("佐伯トメ", 3); aff("角目様", 3);
          seq([[null, "二人の笑い声が、夕方の村に溶けていった。こういう日常が、この村の宝物なのだと思う。"]], advance); } }
    ])); } },
{ id: "mioSearch", cond: () => S.day >= 9 && S.phase === 2,
  fn: () => { setScene("entrance");
    seq([[null, "村が少し騒がしい。ミオちゃんが、夕方になっても帰ってこないという。"],
         ["佐伯トメ", "「{nick}、ミオを見なかったかい？　逆足猫と森の方へ行ったきりでねえ」"]], () => choices([
      { label: "森を探す", fn: () => { S.stamina -= 12;
          if (know("legend") || know("zukan")) { aff("ミオちゃん", 12); aff("佐伯トメ", 8); item("眠り花", 1);
            seq([[null, "言い伝えのとおり、鳥居の影の裏を探すと、ミオちゃんが逆足猫と眠っていた。手には眠り花が握られている。"],
                 ["ミオちゃん", "「{nick}、見つけてくれたの？　この花、あげる」"]], advance); }
          else { aff("ミオちゃん", 6);
            seq([[null, "森を歩き回って、ようやくミオちゃんを見つけた。逆足猫と一緒に、木の根で眠っていた。"]], advance); } } },
      ...(S.affection["鈴鼠"] >= 25 ? [{ label: "鈴鼠に探してもらう", fn: () => { aff("鈴鼠", 8); aff("ミオちゃん", 10); schedule(1, "suzuReturn");
          seq([[null, "屋根裏の鈴鼠に頼むと、ちりん、と鈴を鳴らして飛び出していった。しばらくして、ミオちゃんの笑い声が聞こえてきた。"]], advance); } }] : []),
      { label: "機構に知らせる", fn: () => { aff("逢魔ヶ刻狂矢", 6); aff("ミオちゃん", 6);
          seq([["逢魔ヶ刻狂矢", "「ご安心ください。村の怪異たちにも、探すよう伝えてあります」"],
               [null, "ほどなく、角目様に手を引かれたミオちゃんが帰ってきた。"]], advance); } }
    ])); } },
{ id: "longDusk", cond: () => S.day >= 12 && S.phase === 2,
  fn: () => { setScene("forbidden"); S.place = "村の通り"; updateStatus();
    seq([[null, "今日は、夕暮れが終わらない。空は真紅のまま、時が止まったように静かだ。"],
         [null, "注意事項の紙を思い出す。「夕暮れが終わらない日は、外出を控えること」"]], () => choices([
      { label: "家に籠って本を読む", fn: () => { S.flags.longDuskHome = true; setScene("room");
          seq([[null, "家に籠って本を読んだ。窓の外では、終わらない夕暮れが静かに燃えている。"]], () => readBookMenu("home", advance)); } },
      { label: "それでも外出する", fn: () => { S.humanity -= 6; S.flags.longDuskOut = true;
          if (Math.random() < 0.5) { item("月華", 1); setScene("forbidden", "gekka");
            seq([[null, "終わらない夕暮れの中を歩いた。月華が、夕闇の中で光っていた。遠くに赤い影が見えた気がしたが、夕焼鴉は都市伝説のはずだ。"]], advance); }
          else { item("死花", 1); setScene("forbidden", "shibana");
            seq([[null, "終わらない夕暮れの中を歩いた。足元に死花が咲いている。背後から名前を呼ぶ声がしたが、振り返らなかった。"]], advance); } } },
      { label: "機構へ行く", fn: () => { aff("逢魔ヶ刻狂矢", 8); S.flags.longDuskInstitution = true; setScene("institution", "kyouya");
          seq([["逢魔ヶ刻狂矢", "「夕暮れが終わらない日は、夕闇が村を数え直しているのです。……{name}様は、もう数えられている側ですね」"]], advance); } }
    ])); } },
{ id: "festivalPrep", cond: () => S.day >= 13 && S.phase === 1 && S.chapter >= 5,
  fn: () => { setScene("entrance"); S.place = "赤縄様の祠"; updateStatus();
    seq([[null, "祠の前で、榊原さんが夕闇神楽の準備をしている。供物の籠が、まだ半分しか満ちていない。"],
         ["榊原さん", "「{nick}、よければ供物の採取を手伝ってくださいませんか」"]], () => choices([
      { label: "供物の実を採取して手伝う", fn: () => { S.flags.festivalHelp = true; aff("榊原さん", 10); aff("赤縄様", 8); S.stamina -= 10;
          seq([[null, "森と畑を回って、供物の実を集めた。籠が夕暮れ色に満ちていく。"],
               ["榊原さん", "「ありがとうございます。これで神楽が、無事に迎えられます」"]], advance); } },
      ...(hasItem("血潮の実") ? [{ label: "血潮の実を供物として捧げる", fn: () => { item("血潮の実", -1); S.flags.festivalHelp = true; S.flags.festivalBlood = true; aff("榊原さん", 8); aff("赤縄様", 12); S.humanity -= 2;
          seq([[null, "血潮の実を供物の籠に捧げた。真紅の実が、夕闇の中でほんのり光っている。"]], advance); } }] : []),
      { label: "今日は手伝えない", fn: () => { aff("榊原さん", 2);
          seq([["榊原さん", "「分かりました。無理はなさらないでくださいね」"]], advance); } }
    ])); } }
];
function interludeGate() {
  for (const ev of INTERLUDES) {
    if (!S.flags["inter_" + ev.id] && ev.cond()) {
      S.flags["inter_" + ev.id] = true;
      return ev.fn;
    }
  }
  return null;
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
    ["佐伯トメ", "「鈴鼠がまた飴玉を盗んでいってね。代わりに綺麗な石を置いていくから、まあ、商売成立だよ」"],
    ["佐伯トメ", "「禍津鳥の羽根が庭に落ちてたら、拾っちゃだめだよ。災いを家に持ち帰るからね。あの鳥は恐ろしいんだ」"]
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
    ["青山さん", "「禍津鳥の羽根が落ちていたら、拾わずに機構へ知らせてください。あれは災いの前触れで、巣の湖には村人も近づきません」"],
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
    ["ミオちゃん", "「{nick}は、もう村の人だね。夕暮れの色が似合うようになったもん」"],
    ["ミオちゃん", "「禍津鳥の湖には行っちゃだめだよ。お母さんが、あの鳥は災いを運ぶ恐ろしい鳥だって言ってた」"]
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
if (nb.name === "田村さん") grantClue("tamuraTalk");
const flag = "met_" + nb.key;
  if (!S.flags[flag]) {
    S.flags[flag] = true; aff(nb.name, 6);
    seq(nb.intro, done);
  } else {
    aff(nb.name, 3);
    seq([rand(nb.lines)], done);
  }
}


/* ---------- 物語の目的と手がかり（自ら進めるゲーム性） ---------- */
// 章は日数経過でも訪れるが、手がかりを集めれば自分の行動で早めに進められる。
function grantClue(id) {
if (!S) return false;
if (!S.clues || typeof S.clues!== "object") S.clues = {};
if (S.clues[id]) return false;
S.clues[id] = true; save(); updateStatus();
return true;
}
function hasClue(id) { return!!(S && S.clues && S.clues[id]);}
function fruitCount() {
return ["赤い木の実", "山の木の実", "夕暮れ柿", "青い実", "血潮の実"]
.reduce((a, n) => a + (S.items[n] || 0), 0);
}
const OBJECTIVES = [
{ chapter: 1, next: 2, need: 2, phase: 3, readyLabel: "夜、屋根裏の鈴の音を調べに行く",
title: "屋根裏の鈴の音の正体を調べる",
clues: [
{ id: "suzuBell", label: "屋根裏の鈴の音を確かめた", how: "夜に屋根裏の鈴鼠へ話しかける／自宅を調べる"},
{ id: "suzuRumor", label: "鈴鼠の噂を聞いた", how: "調べもので聞き込みをする"},
{ id: "suzuTrace", label: "小さな足跡を追った", how: "調べもので跡を追う／森を調べる"},
{ id: "bookZukan1", label: "怪異図鑑で鈴鼠を読んだ", how: "自宅の本棚で怪異図鑑を読む"},
{ id: "recordCheck1", label: "記録と照合した", how: "調べもので記録と照合する／本を読む"}
]},
{ chapter: 2, next: 3, need: 2, phase: 3, readyLabel: "雨の夜、玄関先で訪問者を待つ",
title: "雨の日の訪問者の噂を追う",
clues: [
{ id: "shiraRumor", label: "白縫様の噂を聞いた", how: "調べもので聞き込みをする"},
{ id: "whiteThread", label: "白い絹糸を手に入れた", how: "森で採取する", check: () => hasItem("白い絹糸")},
{ id: "rainSign", label: "濡れた足跡と雨の気配を見つけた", how: "調べもので跡を追う／森や通りを調べる"},
{ id: "bookZukan2", label: "怪異図鑑で白縫様を読んだ", how: "自宅の本棚で怪異図鑑を読む"},
{ id: "recordCheck2", label: "記録と照合した", how: "調べもので記録と照合する／本を読む"}
]},
{ chapter: 3, next: 4, need: 2, phase: 1, readyLabel: "田村さんの様子を見に行く",
title: "赤縄様の祠と、田村さんのことを調べる",
clues: [
{ id: "shrineRope", label: "祠の赤い縄を調べた", how: "赤縄様の祠へ行く／祠を調べる"},
{ id: "tamuraTalk", label: "田村さんと話した", how: "挨拶回りや散策で田村さんに会う"},
{ id: "tomeRumor", label: "トメさんに祠の話を聞いた", how: "調べもので聞き込みをする"},
{ id: "bookZukan3", label: "怪異図鑑で赤縄様を読んだ", how: "自宅の本棚で怪異図鑑を読む"},
{ id: "recordCheck3", label: "記録と照合した", how: "調べもので記録と照合する／本を読む"}
]},
{ chapter: 4, next: 5, need: 2, phase: 1, readyLabel: "村の奥、深部へ進む",
title: "村の奥、地図にない集落への道を探す",
clues: [
{ id: "deepPath", label: "深部へ続く跡を見つけた", how: "調べもので跡を追う／森を調べる"},
{ id: "askKyouya", label: "狂矢に村の奥を尋ねた", how: "機構を訪ねる／機構を調べる"},
{ id: "deepRumor", label: "深部の噂を聞いた", how: "調べもので聞き込みをする"},
{ id: "humanityLow", label: "人間性が薄れ、見えるものが増えた", how: "怪異と深く関わる（人間性82以下）", check: () => S.humanity <= 82},
{ id: "recordCheck4", label: "記録と照合した", how: "調べもので記録と照合する／本を読む"}
]},
{ chapter: 5, next: 6, need: 2, phase: 2, readyLabel: "夕闇神楽の日を迎える",
title: "夕闇神楽の準備を進める",
clues: [
{ id: "bookKagura", label: "夕闇神楽の手引きを読んだ", how: "機構の資料室で手引きを読む", check: () => know("kagura")},
{ id: "festivalHelp", label: "神楽の準備を手伝った", how: "祠で榊原さんの準備を手伝う", check: () =>!!S.flags.festivalHelp},
{ id: "offering", label: "供物になる実を3つ集めた", how: "実の採取をする", check: () => fruitCount() >= 3},
{ id: "sakakibaraRumor", label: "榊原さんに神楽の話を聞いた", how: "調べもので聞き込みをする／祠を調べる"},
{ id: "recordCheck5", label: "記録と照合した", how: "調べもので記録と照合する／本を読む"}
]}
];
function clueGot(c) { return hasClue(c.id) || (c.check?!!c.check(): false);}
function currentObjective() {
if (!S ||!S.started) return null;
const def = OBJECTIVES.find(o => o.chapter === Math.max(1, S.chapter) && S.chapter < o.next);
if (!def) return null;
const got = def.clues.filter(clueGot);
return Object.assign({}, def, {
got: got.length, ready: got.length >= def.need,
remaining: def.clues.filter(c =>!clueGot(c))
});
}
function objectiveText() {
if (!S ||!S.started) return "";
const obj = currentObjective();
if (!obj) return "目的：村で暮らし続ける（急がず、日常を楽しもう）";
if (obj.ready) return `目的：${obj.title} ― 手がかりが揃った。「物語を進める」を選ぼう`;
const hint = obj.remaining.length? obj.remaining[0].how: "";
return `目的：${obj.title}（手がかり ${obj.got}/${obj.need}）次の一手：${hint}`;
}
function clueListText() {
const obj = currentObjective();
if (!obj) return "手がかり：今は集めるものはない。村の暮らしを続けよう。";
const lines = obj.clues.map(c => `${clueGot(c)? "○": "・"}${c.label}${clueGot(c)? "": `（${c.how}）`}`);
return `手がかり（${obj.got}/${obj.need}で物語が進む）：\n${lines.join("\n")}`;
}
function startNextChapter() {
const obj = currentObjective();
if (!obj ||!obj.ready) { choices(dailyChoices()); return;}
S.phase = obj.phase; save(); updateStatus();
const fns = { 2: chapter2, 3: chapter3, 4: chapter4, 5: chapter5, 6: chapter6};
if (obj.next === 6 && S.flags.yuuyakeTruth && !S.flags.yuuyakeTruthShown) {
S.flags.yuuyakeTruthShown = true;
seq([[null, "夕闇神楽の日。真紅の空の向こうに、あの赤い影がいる。夕焼鴉――いや、血雨神社の神様、ユーヤケコヤケ。機構の公式記録には存在しないその姿を、自分だけが知っている。"]], () => fns[6]());
return;
}
fns[obj.next]();
}
// 調べものの結果テキスト（章ごと・方法ごと）
const INVESTIGATE = {
1: { rumor: ["suzuRumor", "売店で聞き込みをした。トメさんが笑う。「屋根裏の鈴？　鈴鼠だよ。盗み癖はあるけど、仲良くなると失くし物を持ってきてくれるんだ」"],
trace: ["suzuTrace", "家の周りで小さな足跡を追った。足跡は屋根裏へ続き、ところどころに鈴の音の余韻が残っている。"],
record: ["recordCheck1", "記録と照合した。屋根裏の鈴の音は、鈴鼠の神楽鈴で間違いなさそうだ。"],
place: ["suzuBell", "自宅を調べた。屋根裏から、ちりん、と小さく鈴が鳴る。確かに何か住んでいる。"]},
2: { rumor: ["shiraRumor", "聞き込みをした。「雨の日は白縫様が来るよ。破れた服を繕ってくれるけど、縫い目は数えちゃいけない」"],
trace: ["rainSign", "濡れた足跡を追った。足跡は途中で消え、白い糸が一本、石畳に残されていた。"],
record: ["recordCheck2", "記録と照合した。雨の日の訪問者は白縫様。糸で顔を覆い、衣服を繕うという。"],
place: ["rainSign", "辺りを調べると、雨の匂いと一緒に、白い糸の切れ端が風に揺れていた。"]},
3: { rumor: ["tomeRumor", "トメさんに聞いた。「赤縄様の祠はね、忘れたい記憶を奉納できるんだ。田村さんは……最近、少し様子がおかしいねえ」"],
trace: ["tamuraTalk", "田村さんの家を訪ねた。穏やかに笑っているが、子供部屋の扉だけが、ずっと閉まったままだ。"],
record: ["recordCheck3", "記録と照合した。赤縄様への記憶の奉納は、村の正式な風習として記されている。"],
place: ["shrineRope", "祠を調べた。赤い縄の結び目の一つひとつに、誰かの忘れたい記憶が結ばれている。"]},
4: { rumor: ["deepRumor", "聞き込みをした。「村の奥には、地図にない集落があるって話だよ。人間より怪異の方が多いらしい」"],
trace: ["deepPath", "森の奥で跡を追った。洗濯物の干された集落へ続く、細い道を見つけた。"],
record: ["recordCheck4", "記録と照合した。深部の集落は、機構の記録にも「日常の場」として記されている。"],
place: ["askKyouya", "機構で尋ねた。狂矢が微笑む。「村の奥へは、見えるようになった者だけが辿り着けます。……{name}様は、もう見えているのでは」"]},
5: { rumor: ["sakakibaraRumor", "榊原さんに聞いた。「夕闇神楽は、村人も怪異も一緒に迎える祭りです。供物と、決断の準備をなさってください」"],
trace: ["offeringHint", "供物の実が成る木々を確かめた。実の採取で、神楽の供物を集められそうだ。"],
record: ["recordCheck5", "記録と照合した。神楽の日、村に留まるか帰るかの決断が訪れるという。"],
place: ["sakakibaraRumor", "祠を調べた。神楽の準備が進み、供物の籠と鈴が並んでいる。榊原さんが作法を教えてくれた。"]}
};
function investigateResult(kind) {
const ch = Math.max(1, Math.min(5, S.chapter));
const entry = (INVESTIGATE[ch] || {})[kind];
S.stamina -= 6;
if (!entry) { seq([[null, "辺りを調べたが、目新しいものはなかった。村の日常が、静かに続いている。"]], advance); return;}
const [clueId, text] = entry;
const isNew = grantClue(clueId);
const obj = currentObjective();
const tail = isNew
? (obj && obj.ready? "手がかりが揃った。「物語を進める」ことができる。": `手がかりを得た（${obj? obj.got: 0}/${obj? obj.need: 0}）。`)
: "既に知っていることだった。けれど、確かめることは無駄ではない。";
seq([[null, text], [null, tail]], advance);
}
function investigateMenu() {
const obj = currentObjective();
const head = obj
? `目的：${obj.title}（手がかり ${obj.got}/${obj.need}）。どう調べようか。`
: "今は追うべき物語はない。村のことを、自由に調べよう。";
say(null, head, () => choices([
{ label: "聞き込みをする（村の人・怪異に話を聞く）", fn: () => { setScene("entrance"); investigateResult("rumor");}},
{ label: "跡を追う（足跡や気配を辿る）", fn: () => { setScene(S.humanity <= 70? "forest_mist": "forest_sun"); investigateResult("trace");}},
{ label: "記録と照合する（本や記録を当たる）", fn: () => { setScene("room"); investigateResult("record");}},
{ label: "気になる場所を調べる", fn: () => investigateResult("place")},
...(obj && obj.next === 6? [{ label: "供物の実を集めに行く", fn: () => gatherMenu()}]: []),
...yuuyakeChoices(),
{ label: "やめておく", fn: () => choices(dailyChoices())}
]));
}
function investigatePlace(id) {
// 場所ごとの調査。目的に合う場所なら手がかりが得られる
const ch = Math.max(1, Math.min(5, S.chapter));
const map = {
home: "place", street: "rumor", shop: "rumor", institution: ch === 4? "place": "record",
shrine: "place", forest: "trace", nest: null, deep: "trace", forbidden: "trace"
};
if (id === "nest") {
seq([[null, "湖のほとりを調べようとしたが、真紅の翼の気配に圧された。禍津鳥は災いを運ぶ恐ろしい存在だ。ここで調べものはできない。"]], advance);
return;
}
investigateResult(map[id] || "place");
}


/* 夕焼鴉の真相: 公式記録では未確認・都市伝説のまま、調査でプレイヤーだけが知る */
function yuuyakeStage() {
if (S.flags.yuuyakeTruth) return 3;
if (hasClue("yuuyakeName")) return 2;
if (hasClue("yuuyakeRumor")) return 1;
if (hasClue("yuuyakeBook") || know("yuuyake")) return 0;
return -1;
}
function yuuyakeTruthText() {
const st = yuuyakeStage();
if (st === 3) return "夕焼鴉の真相：その正体は血雨神社の神様ユーヤケコヤケ。機構の公式記録では未確認・都市伝説のままだが、自分だけが知っている。";
if (st === 2) return "夕焼鴉の手がかり：血雨神社の御祭神ユーヤケコヤケの名に辿り着いた。夕暮れに赤い影を追えば、確かめられるかもしれない（調べもの）。";
if (st === 1) return "夕焼鴉の手がかり：血雨神社の名を聞いた。記録と照合すれば、神様の名が分かるかもしれない（調べもの）。";
if (st === 0) return "夕焼鴉の手がかり：都市伝説集を読んだ。噂を聞き込めば、真相に近づけるかもしれない（調べもの）。";
return "夕焼鴉：都市伝説として語られる存在。機構の公式記録には存在しない。";
}
function yuuyakeChoices() {
const st = yuuyakeStage();
if (st === 0) return [{ label: "【夕焼鴉】噂を聞き込む", fn: () => yuuyakeInvestigate(0) }];
if (st === 1) return [{ label: "【夕焼鴉】血雨神社について記録と照合する", fn: () => yuuyakeInvestigate(1) }];
if (st === 2) return [{ label: "【夕焼鴉】夕暮れに赤い影を追う", fn: () => yuuyakeInvestigate(2) }];
return [];
}
function yuuyakeInvestigate(stage) {
S.stamina -= 6;
if (stage === 0) {
grantClue("yuuyakeRumor"); setScene("entrance");
seq([[null, "夕焼鴉の噂を聞き込んだ。古い村人が、声を潜めて教えてくれた。"],
[null, "「夕焼けの鴉を見たら、血雨神社へ参るといい。あそこの神様は、夕暮れそのものみたいなお方でねえ」"],
[null, "血雨神社。聞いたことのない名だ。けれど、夕焼鴉の噂と確かに繋がっている。"]], advance);
} else if (stage === 1) {
grantClue("yuuyakeName"); setScene("institution");
seq([[null, "機構の資料室で血雨神社について記録と照合した。公式記録に夕焼鴉の名はない。都市伝説として、未確認のまま扱われている。"],
[null, "しかし古い神社の記録の片隅に、一行だけ記されていた。血雨神社の御祭神――ユーヤケコヤケ。"],
[null, "夕焼けを司るような、その名。夕焼鴉と、無関係とは思えなかった。"]], advance);
} else {
S.flags.yuuyakeTruth = true; grantClue("yuuyakeTruth"); S.humanity -= 3;
setScene("forbidden", "yuuyake");
seq([[null, "夕暮れの空に、赤く発光する鴉の影を追った。影は村の外れで大きく広がり、真紅の翼が夕闇を覆う。"],
[null, "それは怪異の気配ではなかった。もっと古く、もっと大きなもの――神様の気配だ。"],
[null, "夕焼鴉の正体は、血雨神社の神様ユーヤケコヤケ。機構の公式記録では未確認・都市伝説のままだが、自分だけがその真相を知った。"],
[null, "赤い影は静かに頷いた気がして、夕闇の中へ溶けていった。"]], advance);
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
{ name: "赤い羽根", when: "village", fn: () => { setScene("magatsudori_nest", "magatsudori");
  seq([[null, "禍津鳥の羽根が庭に落ちている。真紅の羽根は不吉の前触れ。村人は、拾うなと口を揃える。"],
       [null, "空を見上げると、赤い鳥の影が夕空を横切っていった。災いを運ぶ鳥が、村の上を回っている。"]], () => choices([
    { label: "羽根を拾う", fn: () => { item("禍津鳥の羽根", 1); S.humanity -= 3;
        seq([[null, "羽根を拾った。ほんのり温かい。その不吉さが、手のひらに残っている。"]], advance); } },
    { label: "拾わずに、その場を離れる", fn: () => seq([[null, "羽根に触れず、家の中へ戻った。災いは、持ち帰らないに限る。"]], advance) },
    { label: "機構に知らせる", fn: () => { aff("逢魔ヶ刻狂矢", 6);
        seq([["逢魔ヶ刻狂矢", "「禍津鳥の羽根ですか。……ご報告ありがとうございます。対処いたします。くれぐれも、巣には近づかないでくださいね」"]], advance); } }
  ])); }},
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
  const first = !bgmInteracted;
  bgmInteracted = true;
  bgmUnlock(); // 初回タップでAudioContextを生成し、割り込み後は再開する
  /* 初回タップで再生開始。OSの割り込み等で止まっていた場合もタップで再開する */
  if (first || (bgmCurrent && bgmAudios[bgmCurrent] && bgmAudios[bgmCurrent].paused && bgmStarting !== bgmCurrent)) updateBgm();
});
bgmButtonLabel();
bgmVolumeUi();
const bgmVolumeInput = e => {
  bgmInteracted = true;
  bgmUnlock();
  setBgmVolume(Number(e.target.value) / 100 * BGM_VOLUME_MAX);
  updateBgm();
};
$("bgm-volume").addEventListener("input", bgmVolumeInput);
$("bgm-volume").addEventListener("change", bgmVolumeInput);
$("btn-bgm").addEventListener("click", () => {
  bgmInteracted = true;
  bgmUnlock();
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
