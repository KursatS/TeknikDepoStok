'use strict';
// Teknisyen diliyle arama: "q8 max anakart var mı", "q8 max firca", "s7 lidar".
// Eş anlamlı sözler tools/arama-esleri.txt dosyasındadır. app.js'deki S, idx, norm gibi ortak şeyleri kullanır.

// Türkçe karakter yazılmadan da bulunsun: "fırça" ve "firca" aynı
const FOLD = { ç: 'c', ğ: 'g', ö: 'o', ş: 's', ü: 'u' };
const fold = (s) => norm(s).replace(/[çğöşü]/g, (c) => FOLD[c]);
const foldWords = (s) => String(s || '').split(/[^\p{L}\p{N}+]+/u).map(fold).filter(Boolean);

// Aramada anlamı olmayan sözler
const FILLERS = new Set(['var', 'varmi', 'mi', 'mu', 'roborock', 'icin', 'lazim', 'nerede', 'nerde', 'nin', 'nun']);
function cleanQuery(qs) {
  const words = String(qs || '').replace(/(\p{L}|\p{N})['’]\p{L}{1,4}(?!\p{L})/gu, '$1') // "Q8 Max'ın" -> "Q8 Max"
    .split(/[\s,;?!]+/).filter((w) => norm(w));
  const kept = words.filter((w) => !FILLERS.has(fold(w)));
  return (kept.length ? kept : words).join(' ');
}

// Parçanın aranan metinleri; veri yüklenince bir kez hazırlanır
function indexPart(p, aliases) {
  p._all = fold(p._hay);
  p._words = ' ' + foldWords([p.name, p.en, p.models, ...aliases].join(' ')).join(' ');
  p._trAll = fold(p.name);
  p._trWords = ' ' + foldWords(p.name).join(' ');
  p._short = fold(shortName(p).replace(/\([^)]*\)/g, ' '));
}

// "anakartı" -> anakart, "fırçası" -> fırça, "kapak" <-> "kapağı"
function wordForms(w) {
  const forms = new Set([w]);
  if (/^[a-z]+$/.test(w)) {
    const stem = w.match(/^(.{4,}?)(?:lari|leri|lar|ler|si|su|i|u)$/)?.[1];
    if (stem) forms.add(stem);
    for (const f of [...forms]) if (f.length >= 4 && f.endsWith('k')) forms.add(f.slice(0, -1) + 'g');
  }
  return [...forms];
}

function readTerms(lines) {
  const terms = new Map();
  for (const line of lines || []) {
    const [from, to] = line.split('=');
    const targets = (to || '').split('|').map(fold).filter(Boolean);
    if (!targets.length) continue;
    for (const phrase of from.split(',')) {
      const k = foldWords(phrase).join(' ');
      if (k) terms.set(k, [...(terms.get(k) || []), ...targets]);
    }
  }
  return terms;
}
const MAX_TERM_WORDS = 3;

// Üç harften kısa sözler kelime başında aranır ("su" sözü "sürüm"e, "pil" "compile"a uymasın)
const hasWord = (all, words, w) => (w.length > 3 || /\d/.test(w) ? all.includes(w) : words.includes(' ' + w));

// Yazılan parça adını, parçalara uygulanacak bir ölçüte çevirir: { empty, test(p), rank(p) }
function partMatcher(text) {
  const words = cleanQuery(text).split(/[\s/]+/).map(fold).filter(Boolean);
  const needs = [];
  for (let i = 0; i < words.length;) {
    let n = Math.min(MAX_TERM_WORDS, words.length - i), targets = null;
    for (; n > 0 && !targets; n--) {
      const head = words.slice(i, i + n - 1);
      for (const last of wordForms(words[i + n - 1])) targets ||= idx.terms.get([...head, last].join(' '));
      if (targets) break;
    }
    n = targets ? n : 1;
    needs.push({ forms: words.slice(i, i + n).map(wordForms), targets: targets || [] });
    i += n;
  }
  const test = (p) => needs.every(({ forms, targets }) =>
    // eş anlamlısı olan sözün kendisi yalnız Türkçe adda aranır (İngilizce "pile" pil değildir)
    forms.every((fs) => fs.some((f) => (targets.length ? hasWord(p._trAll, p._trWords, f) : hasWord(p._all, p._words, f))))
    || targets.some((t) => hasWord(p._trAll, p._trWords, t)));
  // 0: parçanın adı tam bu, 1: adı bununla başlıyor, 2: adında geçiyor, 3: başka yerde geçiyor
  const wanted = [...new Set([words.join(''), ...(words.length === 1 ? wordForms(words[0]) : []), ...(needs.length === 1 ? needs[0].targets : [])])].filter(Boolean);
  const rank = (p) => (wanted.includes(p._short) ? 0 : wanted.some((w) => p._short.startsWith(w)) ? 1 : wanted.some((w) => p._short.includes(w)) ? 2 : 3);
  return { empty: !needs.length, test, rank };
}
