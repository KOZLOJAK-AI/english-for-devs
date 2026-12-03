import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { phraseUsed, normalizeWords } from '../public/screens/interview-match.js';
import { countWords } from '../public/screens/interview.js'; // import w Node nie może wywalić się na braku DOM

test('jedno słowo ze zwrotu nie zalicza zwrotu', () => {
  assert.ok(!phraseUsed('on time', 'It was a matter of time.'));
  assert.ok(phraseUsed('on time', 'We shipped on time!'));
  assert.ok(!phraseUsed('now and then', 'I am busy now.'));
  assert.ok(phraseUsed('now and then', 'Now, and then, I cook.'));
  assert.ok(!phraseUsed('In the end, ...', 'The end of the story'));
  assert.ok(!phraseUsed('on my own', 'I have my own team.'));
  assert.ok(!phraseUsed("I'm really into ...", 'I realized it was late.'));
});

test('kolejność słów ma znaczenie', () => {
  assert.ok(phraseUsed('I split my work into small pieces', 'First, I split my work into small pieces.'));
  assert.ok(!phraseUsed('I split my work into small pieces', 'small work pieces split'));
  assert.ok(!phraseUsed('went from ... to ...', 'to the office I went from home'));
});

test('fragmenty między "..." są dopasowywane po kolei', () => {
  const phrase = "I've been working as ... for ... years";
  assert.ok(phraseUsed(phrase, "I've been working as a developer for five years"));
  assert.ok(phraseUsed(phrase, 'i have been working as a developer, for 5 years.'));
  assert.ok(!phraseUsed(phrase, 'for five years I have been working as a developer')); // fragmenty w złej kolejności
  assert.ok(!phraseUsed(phrase, "I've been working as a developer"));
});

test('tolerancja odmiany: -s/-ed/-ing, skróty, be/have, nieregularne', () => {
  assert.ok(phraseUsed("I'm working on ...", 'I was working on a payments platform.')); // be = am/was
  assert.ok(phraseUsed('I worked on ...', 'I work on a payments platform.'));
  assert.ok(!phraseUsed("I've been working on ...", "I'm working on a payments platform.")); // inny czas = inny zwrot
  assert.ok(!phraseUsed('I make sure ...', 'He makes sure it works.'));
  assert.ok(phraseUsed('made sure ...', 'I make sure that it works.'));
  assert.ok(!phraseUsed('my part was ...', 'the team depended on my part'));
  assert.ok(phraseUsed('went from ... to ...', 'It goes from slow to fast.'));
  assert.ok(phraseUsed("it's time for a new challenge", 'It is TIME for a new challenge'));
  assert.ok(phraseUsed("it's time for a new challenge", 'It’s time for a new challenge!')); // typograficzny apostrof
  assert.ok(phraseUsed('built a small test project', 'I build a small test project'));
  assert.ok(phraseUsed("team's result", 'the team result'));
});

test('puste i pozbawione treści wejście nie zalicza zwrotu', () => {
  assert.ok(!phraseUsed('narrow it down', ''));
  assert.ok(!phraseUsed('...', 'anything'));
  assert.deepEqual(normalizeWords("I'm   Working!"), ['i', 'be', 'work']);
});

// Zwrot z jednego pytania może uczciwie wystąpić w odpowiedzi do innego (np. "on time"), ale rzadko. Poprzednie,
// luźne dopasowanie po słowach kluczowych dawało ok. 5% takich trafień; tu pilnujemy, żeby nie wróciło.
test('na treści: zwroty prawie nie zaliczają się w odpowiedziach do innych pytań (< 1% par)', () => {
  const j = JSON.parse(readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'content', 'interview.json'), 'utf8'));
  let pairs = 0;
  let hits = 0;
  for (const a of j.questions) for (const { phrase } of a.useful_phrases) for (const b of j.questions) {
    if (a.id === b.id) continue;
    pairs++;
    if (phraseUsed(phrase, b.model_answer)) hits++;
  }
  assert.ok(pairs > 1000 && hits < pairs * 0.01, `trafień ${hits} z ${pairs}`);
});

test('countWords liczy słowa i ignoruje nadmiar spacji', () => {
  assert.equal(countWords('  one   two\nthree '), 3);
  assert.equal(countWords('   '), 0);
});

test('krótkie czasowniki: use/using/used, try/tried, do/doing, go/going to ta sama forma', () => {
  assert.ok(phraseUsed('I prefer to use well-tested libraries', 'I prefer to use well-tested libraries.'));
  assert.ok(!phraseUsed('I prefer to use well-tested libraries', 'I prefer use well-tested libraries.')); // brak „to” to błąd, nie parafraza
  assert.ok(phraseUsed('use well-tested libraries', 'We are using well-tested libraries.'));
  assert.ok(phraseUsed('we use ...', 'We used a queue.'));
  assert.ok(phraseUsed('I try to keep a good balance', 'I tried to keep a good balance.'));
  assert.ok(phraseUsed('do code reviews', 'We are doing code reviews'));
  assert.ok(phraseUsed('go on longer rides', 'We are going on longer rides'));
  assert.ok(!phraseUsed('I use well-tested libraries', 'I choose well-tested libraries'));
});

test('zwroty z content/interview.json przyjmują poprawne parafrazy (wersja z „...”)', () => {
  assert.ok(phraseUsed('I rolled ... back', 'I rolled back the change'));
  assert.ok(phraseUsed('As soon as I noticed ...', 'As soon as I noticed the problem, I stopped it'));
  assert.ok(phraseUsed('I was one of ...', 'I was one of three developers'));
  assert.ok(phraseUsed('part of a team of ...', 'I was a part of a team of five'));
  assert.ok(phraseUsed('... the access it really needs', 'Each service gets only the access it really needs'));
  assert.ok(phraseUsed('Recently ... started ...', 'Recently I started cooking'));
  assert.ok(phraseUsed('Recently ... started ...', "Recently I've started learning to cook"));
});
