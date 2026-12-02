import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fillParts, fillText, templateKeys } from '../public/screens/cv-fill.js';

test('templateKeys: unikalne klucze w kolejności wystąpienia', () => {
  assert.deepEqual(templateKeys('{{a}} and {{b_2}} and {{a}}'), ['a', 'b_2']);
  assert.deepEqual(templateKeys('bez pól, {{ZŁE}} i {x}'), []);
});

test('fillText: wstawia wartości (przycięte), puste i brakujące zostają jako [klucz]', () => {
  assert.equal(fillText('Hi {{name}}, {{role}}!', { name: '  Ann ' }), 'Hi Ann, [role]!');
  assert.equal(fillText('{{a}}{{a}}', { a: 'x' }), 'xx');
  assert.equal(fillText('{{a}}', { a: '   ' }), '[a]');
  assert.equal(fillText('{{a}}', { a: 5 }), '[a]'); // nie-tekst traktujemy jak brak
});

test('fillParts: oznacza puste pola i nie wykonuje niczego z wartości', () => {
  assert.deepEqual(fillParts('A {{x}} B {{y}}', { x: '<b>$&{{y}}</b>' }), [
    { text: 'A ' }, { text: '<b>$&{{y}}</b>', key: 'x' }, { text: ' B ' }, { text: '[y]', key: 'y', empty: true },
  ]);
});

test('fillParts: klucz z prototypu (constructor) nie jest wartością, a {{__proto__}} nie jest polem', () => {
  assert.equal(fillText('{{constructor}} {{__proto__}}', {}), '[constructor] {{__proto__}}');
});
