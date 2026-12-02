// Dopasowanie zwrotu z ćwiczenia do tekstu użytkownika (czysta funkcja, importowana też przez testy w Node).
// Reguła: zwrot dzielimy na fragmenty po „...” (lub „…”). Każdy fragment musi wystąpić w tekście jako KOLEJNE słowa,
// a fragmenty - w tej kolejności. Wielkość liter i interpunkcja nie mają znaczenia, skróty są rozwijane („I'm” = „I am”,
// „'s” jako dopełniacz pomijane), a odmiana tolerowana: dwa słowa są równe, gdy ich zbiory form (patrz forms) mają część wspólną.
const CONTRACTIONS = [[/won't/g, 'will not'], [/can't/g, 'can not'], [/n't/g, ' not'], [/'m\b/g, ' am'], [/'re\b/g, ' are'], [/'ve\b/g, ' have'], [/'ll\b/g, ' will'], [/'d\b/g, ' would']];
const IS_WORDS = /\b(it|that|there|here|what|he|she|who|where|how)'s\b/g;

// Możliwe formy podstawowe słowa: pass/passes, time/timing/timed, dependency/dependencies. Odcięcie krótsze niż 3 litery pomijamy.
function forms(w) {
  const out = new Set([w]);
  const cut = (n, add = '') => { if (w.length - n >= 3) out.add(w.slice(0, -n) + add); };
  if (w.endsWith('ies')) cut(3, 'y');
  else if (w.endsWith('y')) cut(1, 'ies');
  if (w.endsWith('ing')) { cut(3); cut(3, 'e'); }
  if (w.endsWith('es')) cut(2);
  if (w.endsWith('ed')) cut(2);
  if (w.endsWith('d')) cut(1);
  if (w.endsWith('s')) cut(1);
  return out;
}

export function tokens(text) {
  let t = text.toLowerCase().replaceAll('’', "'").replace(IS_WORDS, '$1 is').replace(/\blet's\b/g, 'let us').replace(/'s\b/g, '');
  for (const [re, to] of CONTRACTIONS) t = t.replace(re, to);
  return (t.match(/[a-z0-9]+/g) || []).map(forms);
}

const same = (a, b) => [...a].some((f) => b.has(f));

export function usedPhrase(phrase, userText) {
  const have = tokens(userText);
  let from = 0;
  const parts = phrase.split(/\.\.\.|…/).map(tokens).filter((p) => p.length);
  if (!parts.length) return false;
  for (const part of parts) {
    let at = -1;
    for (let i = from; i + part.length <= have.length && at < 0; i++) if (part.every((w, k) => same(w, have[i + k]))) at = i;
    if (at < 0) return false;
    from = at + part.length;
  }
  return true;
}
