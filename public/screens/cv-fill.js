// Wypełnianie szablonów CV: {{klucz}} -> wartość. Bez dostępu do DOM, więc działa też w testach Node.
export const FIELD_RE = /\{\{([a-z][a-z0-9_]*)\}\}/g; // używane z matchAll/replace (obie operacje nie zmieniają stanu wyrażenia)

export const templateKeys = (text) => [...new Set([...text.matchAll(FIELD_RE)].map((m) => m[1]))];

const valueOf = (values, key) => (values && Object.hasOwn(values, key) && typeof values[key] === 'string' ? values[key].trim() : '');

// Zwraca kawałki [{text, key?, empty?}]; puste pole daje `[klucz]` z empty:true (ekran wyróżnia je bez innerHTML).
export function fillParts(text, values = {}) {
  const parts = [];
  let last = 0;
  for (const m of text.matchAll(FIELD_RE)) {
    if (m.index > last) parts.push({ text: text.slice(last, m.index) });
    const v = valueOf(values, m[1]);
    parts.push(v ? { text: v, key: m[1] } : { text: `[${m[1]}]`, key: m[1], empty: true });
    last = m.index + m[0].length;
  }
  if (last < text.length) parts.push({ text: text.slice(last) });
  return parts;
}

export const fillText = (text, values = {}) => fillParts(text, values).map((p) => p.text).join('');
