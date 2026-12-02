import { test } from 'node:test';
import assert from 'node:assert/strict';
import { phraseUsed, phraseKeys, countWords } from '../public/screens/interview.js';

test('phraseKeys: pomija małe słówka i "...", skraca do 4 liter', () => {
  assert.deepEqual(phraseKeys(`I've been working on ... for the last ... years`), ['work', 'last', 'year']);
  assert.deepEqual(phraseKeys('on time'), ['time']);
  assert.deepEqual(phraseKeys('I am the one'), ['one']); // gdyby wszystkie były małymi słówkami, bierzemy je wszystkie
});

test('phraseUsed: wielkość liter, interpunkcja i prosta odmiana nie mają znaczenia', () => {
  assert.ok(phraseUsed('I mainly build ...', 'Mainly, I BUILD APIs.'));
  assert.ok(phraseUsed('I worked closely with ...', `I'm working closely with the team.`));
  assert.ok(phraseUsed(`it's time for a new challenge`, `It’s TIME for a new challenge!`)); // typograficzny apostrof
});

test('phraseUsed: wymaga 2/3 słów kluczowych', () => {
  // klucze: real(ly), bottleneck, goal -> trzeba 2 z 3
  assert.ok(phraseUsed('the real bottleneck goal', 'The real bottleneck was slow.'));
  assert.ok(!phraseUsed('the real bottleneck goal', 'It was slow.'));
  assert.ok(!phraseUsed('narrow it down', 'I like cycling.'));
  assert.ok(!phraseUsed('narrow it down', ''));
});

test('countWords liczy słowa i ignoruje nadmiar spacji', () => {
  assert.equal(countWords('  one   two\nthree '), 3);
  assert.equal(countWords('   '), 0);
});
