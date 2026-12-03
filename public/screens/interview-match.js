// Dopasowanie zwrotów do odpowiedzi użytkownika (czysta funkcja, bez DOM - importuje ją ekran i testy w Node).
//
// REGUŁA: zwrot dzielimy na fragmenty w miejscach "...". KAŻDY fragment musi wystąpić w tekście jako KOLEJNE słowa,
// a fragmenty w tej samej kolejności co w zwrocie. Przed porównaniem oba teksty są normalizowane:
//  - wielkość liter i interpunkcja nie mają znaczenia, typograficzny apostrof = zwykły;
//  - skróty się rozwijają (I'm -> I am, don't -> do not, it's -> it is), a formy "be" i "have" są wyrównywane
//    (am/is/are/was/were/been = be, has/had = have), więc "I'm working" = "I was working", ale "I've been working" to już inny zwrot;
//  - proste odmiany sprowadzamy do jednej formy: -s/-es, -ed, -ing (working = worked = works), kilka najczęstszych
//    czasowników nieregularnych (went = go, built = build).
// Samo jedno słowo ze zwrotu (np. "time" z "on time") NIE wystarcza - liczy się cały fragment.
// shortcut: bez synonimów i bez zmiany szyku (parafraza nie zalicza zwrotu), do rozbudowy dopiero gdy będzie to przeszkadzać w nauce.

const IRREGULAR = {
  went: 'go', gone: 'go', goes: 'go', does: 'do', built: 'build', became: 'become', made: 'make', took: 'take', taken: 'take', wrote: 'write', written: 'write',
  found: 'find', told: 'tell', chose: 'choose', chosen: 'choose', gave: 'give', given: 'give', saw: 'see', seen: 'see', thought: 'think',
  led: 'lead', ran: 'run', got: 'get', knew: 'know', known: 'know', felt: 'feel', kept: 'keep', held: 'hold', met: 'meet', sat: 'sit',
  using: 'use', used: 'use', tried: 'try', doing: 'do', going: 'go', // krótkie czasowniki: reguły -ing/-ed działają dopiero dla dłuższych słów
  spent: 'spend', taught: 'teach', caught: 'catch', said: 'say', brought: 'bring', began: 'begin', begun: 'begin', lost: 'lose', won: 'win',
};
const AUX = { am: 'be', is: 'be', are: 'be', was: 'be', were: 'be', been: 'be', being: 'be', has: 'have', had: 'have', having: 'have' };
const CONTRACTIONS = [[/n't$/, ' not'], [/'m$/, ' am'], [/'re$/, ' are'], [/'ve$/, ' have'], [/'ll$/, ' will'], [/'d$/, ' would']];
const IS_BEFORE_S = new Set(['it', 'that', 'there', 'here', 'what', 'who', 'he', 'she', 'where', 'how']);

function expand(word) {
  if (word === "won't") return ['will', 'not'];
  if (word === "can't") return ['can', 'not'];
  for (const [re, add] of CONTRACTIONS) if (re.test(word)) return (word.replace(re, '') + add).trim().split(' ');
  if (word.endsWith("'s")) { const w = word.slice(0, -2); return IS_BEFORE_S.has(w) ? [w, 'is'] : [w]; } // 's dzierżawcze znika
  return [word.replace(/'/g, '')];
}

function base(w) {
  if (IRREGULAR[w]) w = IRREGULAR[w];
  else if (w.length > 4 && w.endsWith('ies')) w = `${w.slice(0, -3)}y`;
  else if (w.length > 5 && w.endsWith('ing')) w = w.slice(0, -3);
  else if (w.length > 4 && w.endsWith('ed')) w = w.slice(0, -2);
  else if (w.length > 4 && /(ss|x|ch|sh)es$/.test(w)) w = w.slice(0, -2);
  else if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) w = w.slice(0, -1);
  if (w.length > 3 && w.endsWith('e')) w = w.slice(0, -1); // make = making = makes = made
  if (w.length > 3 && /([^aeiouylsfz])\1$/.test(w)) w = w.slice(0, -1); // stopped = stop
  return w;
}

export function normalizeWords(text) {
  return text.toLowerCase().replace(/[‘’]/g, "'").replace(/[^a-z0-9'\s]/g, ' ').split(/\s+/)
    .map((w) => w.replace(/^'+|'+$/g, '')).filter(Boolean)
    .flatMap(expand).filter(Boolean).map((w) => AUX[w] ?? base(w));
}

const indexOfRun = (hay, run, from) => {
  for (let i = from; i + run.length <= hay.length; i++) if (run.every((w, j) => hay[i + j] === w)) return i;
  return -1;
};

export function phraseUsed(phrase, text) {
  const runs = phrase.split('...').map(normalizeWords).filter((r) => r.length);
  if (!runs.length) return false;
  const hay = normalizeWords(text);
  let from = 0;
  for (const run of runs) {
    const at = indexOfRun(hay, run, from);
    if (at < 0) return false;
    from = at + run.length;
  }
  return true;
}
