// Dopasowanie zwrotu z ćwiczenia do tekstu użytkownika (czysta funkcja, importowana też przez testy w Node).
// Reguła: zwrot dzielimy na fragmenty po „...” (lub „…”). Każdy fragment musi wystąpić w tekście jako KOLEJNE słowa,
// a fragmenty - w tej kolejności. Wielkość liter i interpunkcja nie mają znaczenia, a odmiana jest tolerowana:
// końcówki -s/-es/-ed/-ing są obcinane po obu stronach, „'s” (dopełniacz) pomijane, skróty rozwijane („I'm” = „I am”).
const CONTRACTIONS = [[/won't/g, 'will not'], [/can't/g, 'can not'], [/n't/g, ' not'], [/'m\b/g, ' am'], [/'re\b/g, ' are'], [/'ve\b/g, ' have'], [/'ll\b/g, ' will'], [/'d\b/g, ' would']];
const IS_WORDS = /\b(it|that|there|here|what|he|she|who|where|how)'s\b/g;

function stem(w) {
  for (const suf of ['ing', 'ed', 'es', 's']) if (w.endsWith(suf) && w.length - suf.length >= 3) return w.slice(0, -suf.length);
  return w;
}

export function tokens(text) {
  let t = text.toLowerCase().replaceAll('’', "'").replace(IS_WORDS, '$1 is').replace(/\blet's\b/g, 'let us').replace(/'s\b/g, '');
  for (const [re, to] of CONTRACTIONS) t = t.replace(re, to);
  return (t.match(/[a-z0-9]+/g) || []).map(stem);
}

export function usedPhrase(phrase, userText) {
  const have = tokens(userText);
  let from = 0;
  const parts = phrase.split(/\.\.\.|…/).map(tokens).filter((p) => p.length);
  if (!parts.length) return false;
  for (const part of parts) {
    let at = -1;
    for (let i = from; i + part.length <= have.length && at < 0; i++) if (part.every((w, k) => have[i + k] === w)) at = i;
    if (at < 0) return false;
    from = at + part.length;
  }
  return true;
}
