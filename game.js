"use strict";
/* 蛇籠村百怪録 ― 蛇籠村見聞録・人ならざるものと暮らす日々 ― */
const $ = id => document.getElementById(id);
const PHASES = ["朝", "昼", "夕刻", "夜"];
const SAVE_KEY = "hebikago-hyakka-save-v1";

let S = null; // game state
function newState() {
  return {
    day: 1, phase: 0, money: 2400, stamina: 80, humanity: 100,
    place: "自宅",
    affection: { "角目様": 0, "鈴鼠": 0, "白縫様": 0, "赤縄様": 0, "逢魔ヶ刻狂矢": 0 },
    items: {}, flags: {}, chapter: 0, endings: [], log: [],
    started: false
  };
}
function save() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(S)); } catch (e) {} }
function load() {
  try { const d = localStorage.getItem(SAVE_KEY); return d ? JSON.parse(d) : null; }
  catch (e) { return null; }
}
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rand = arr => arr[Math.floor(Math.random() * arr.length)];
function aff(name, d) { S.affection[name] = clamp((S.affection[name] || 0) + d, 0, 100); }
function totalAff() { return Object.values(S.affection).reduce((a, b) => a + b, 0); }
function item(name, d) { S.items[name] = Math.max(0, (S.items[name] || 0) + d); }
function hasItem(name) { return (S.items[name] || 0) > 0; }

/* ---------- 表示（タイプライター式） ---------- */
let typing = null, typeDone = null;
function setScene(img, portrait) {
  $("scene-img").src = IMG[img] || IMG.entrance;
  const p = $("portrait");
  if (portrait) { p.src = IMG[portrait]; p.hidden = false; p.style.objectFit = ["kakume","magatsudori","yuuyake"].includes(portrait) ? "contain" : "cover"; } else { p.hidden = true; }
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

/* ---------- タイトル / プロローグ ---------- */
function title() {
  $("title-box").hidden = false;
  $("status").hidden = true;
  setScene("entrance");
  const saved = load();
  say(null, "民俗ホラー・田舎暮らし・怪異探索アドベンチャー。\n怪異が当たり前に存在する村で、今日も暮らしが始まる。", () => {
    const list = [{ label: "はじめから ― 転入する", fn: () => { S = newState(); prologue(); } }];
    if (saved && saved.started) list.push({ label: `続きから ― 第${saved.day}日 ${PHASES[saved.phase]}`, fn: () => { S = saved; $("title-box").hidden = true; daily(); } });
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
    [null, "物語は強制的に終わらない。エンディングを迎えずに、何百日でも村で暮らすことができる。進行は自動で記録され、「続きから」で再開できる。"]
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
      ["逢魔ヶ刻狂矢", "「多少変わった土地ではございますが、住めば都と申します。どうぞ、末永くお暮らしくださいませ」"],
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
    ["角目様", "「お隣に住んでおります。こちら、つまらないものですが」"],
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
    [null, "ある日、主人公は毎朝挨拶を交わしていた村人が、自分の子供の存在を忘れていることに気づく。村人は穏やかな顔で笑っている。"],
    [null, "その人に記憶を取り戻させるか、それとも幸福な忘却を尊重するかは、プレイヤーの選択に委ねられる。"]
  ], () => choices([
    { label: "記憶を取り戻させる方法を探す", fn: () => { S.flags.memory = "restore"; aff("赤縄様", 5); seq([[null, "祠の赤い縄に、子供の名前を書いた紙を結んだ。翌朝、村人は玄関先で泣いていた。けれど、その手には子供の写真が握られていた。"], [null, "幸せだったかどうかは、分からない。ただ、村人は主人公に深く頭を下げた。"]], () => advance()); } },
    { label: "幸福な忘却を尊重する", fn: () => { S.flags.memory = "respect"; aff("赤縄様", 10); S.humanity -= 4; seq([[null, "村人は今日も穏やかに笑っている。その笑顔を、奪う権利が自分にあるとは思えなかった。"], [null, "祠の赤い縄が、風もないのに揺れた。"]], () => advance()); } }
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
if (S.humanity <= 70) list.push({ label: "蛇籠村深部へ行く", fn: () => actDeep()});
if (S.humanity <= 55) list.push({ label: "禁足地の様子を見る", fn: () => actForbidden()});
} else if (S.phase === 2) {
list.push({ label: "角目様を訪ねる", fn: () => actKakume()});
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
const affText = Object.entries(S.affection).map(([k, v]) => `${k}：${v}`).join("　");
const itemText = Object.entries(S.items).filter(([, v]) => v > 0).map(([k, v]) => `${k}×${v}`).join("、") || "なし";
const endText = S.endings.length? S.endings.map(n => "END 0" + n).join("、"): "まだない";
seq([
[null, `第${S.day}日 ${PHASES[S.phase]}／所持金 ${S.money.toLocaleString()}円／体力 ${S.stamina}／人間性 ${S.humanity}`],
[null, `${affText}`],
[null, `${itemText}\n${endText}`]
], daily);
}
function actFarm() {
S.stamina -= 12; const earn = 300 + Math.floor(Math.random() * 400); S.money += earn;
const ev = Math.random() < 0.35? rand(DAILY_EVENTS.filter(e => e.when === "field")): null;
if (ev) { ev.fn(); return;}
seq([[null, `畑仕事をした。土は黒く、よく肥えている。作物を売って${earn}円になった。`],
[null, "畝の端に、誰かが置いたらしい小さな供物があった。翌朝まで放置することにした。"]], advance);
}
function actGreet() {
aff("角目様", 2);
seq([[null, "村を回って挨拶をした。人間の住民にも、人間以外の住民にも、可能な限り挨拶をする。それがこの村の礼儀だ。"],
["角目様", "「おはようございます。今日も、よい夕暮れになりますように」"]], advance);
}
function actGather() {
S.stamina -= 10; setScene(S.humanity <= 70? "forest_mist": "forest_sun");
const finds = ["珍しい木の実", "赤い木の実", "白い絹糸", "山の幸"];
const f = rand(finds); item(f, 1);
if (Math.random() < 0.4) { rand(DAILY_EVENTS.filter(e => e.when === "forest")).fn(); return;}
seq([[null, `森で${f}を見つけた。霧の向こうで、鳥居の影が見えた気がした。`]], advance);
}
function actWalk() {
setScene("entrance");
if (Math.random() < 0.45) { rand(DAILY_EVENTS.filter(e => e.when === "village")).fn(); return;}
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
choices([
{ label: "話しかける", fn: () => { aff("角目様", 4); seq(lines, advance);}},
{ label: "お茶を振る舞う", fn: () => { aff("角目様", 6); seq([["角目様", "「まあ。……温かいですね。ありがとうございます」"]], advance);}},
{ label: "供物を渡す（赤い木の実）", fn: () => {
if (hasItem("赤い木の実")) { item("赤い木の実", -1); aff("角目様", 8); seq([["角目様", "「私に、ですか。……嬉しいです。大切にいただきます」"]], advance);}
else seq([[null, "渡せるものがなかった。角目様は微笑んで、赤い木の実を分けてくれた。"]], () => { item("赤い木の実", 1); advance();});
}},
{ label: "家の中に戻る", fn: () => advance()}
]);
say(null, "玄関先に、赤い着物の女性が立っている。角目様だ。", () => {});
}
function actInstitution() {
setScene("institution", "kyouya"); S.place = "宗教法人旧人類慰霊機構"; updateStatus(); aff("逢魔ヶ刻狂矢", 3);
seq([
["逢魔ヶ刻狂矢", "「おや、ご来訪ありがとうございます。村の暮らしはいかがですか」"],
["逢魔ヶ刻狂矢", "「注意事項は守っていただけておりますか。……日没後、背後から名前を呼ばれても、振り返ってはいけませんよ」"],
[null, "機構の看板と狐の石像が、夕闇の中で静かにこちらを見ている。"]
], advance);
}
function actShrine() {
setScene("entrance"); S.place = "赤縄様の祠"; updateStatus();
say(null, "赤縄様の祠。忘れたい記憶を奉納できるという。赤い縄が、幾重にも結ばれている。", () => {
choices([
{ label: "お参りだけして帰る", fn: () => { aff("赤縄様", 4); seq([[null, "手を合わせると、心が少し軽くなった。"]], advance);}},
{ label: "過去の記憶をすべて奉納する", fn: () => ending(4)},
{ label: "引き返す", fn: () => advance()}
]);
});
}
function actSuzunezumi() {
setScene("room"); const a = S.affection["鈴鼠"];
if (a >= 50 &&!S.flags.suzuGift) {
S.flags.suzuGift = true; item("失くしたはずの鍵", 1);
seq([[null, "屋根裏から、ちりん、と鈴の音。枕元に、失くしたはずの家の鍵が置かれていた。"],
[null, "鈴鼠が持ってきてくれたらしい。を受け取った。"]], advance); return;
}
aff("鈴鼠", 5);
seq([[null, "屋根裏に向かって声をかけると、ちりん、ちりん、と鈴が鳴った。"],
[null, a >= 25? "最近は、盗むより持ってくることの方が多くなった気がする。": "今夜も何か盗まれるかもしれない。けれど、少し楽しみでもある。"]], advance);
}
function nightEvent() {
setScene("forest");
if (Math.random() < 0.75) { rand(DAILY_EVENTS.filter(e => e.when === "night")).fn(); return;}
seq([[null, "静かな夜だった。遠くで神楽鈴の音がして、すぐに止んだ。"],
[null, "見覚えのない供物が玄関先に置かれていた。注意事項どおり、翌朝まで放置することにした。"]], advance);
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
{ name: "赤い羽根", when: "village", fn: () => { setScene("entrance", "magatsudori"); item("禍津鳥の羽根", 1); seq([[null, "禍津鳥の羽根が庭に落ちている。真紅の羽根は、触れるとほんのり温かい。"], [null, "空を見上げると、赤い鳥の影が夕空を横切っていった。を拾った。"]], advance);}},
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
$("btn-save-note").addEventListener("click", () => {
if (!S) { S = newState();}
howto();
});
title();
