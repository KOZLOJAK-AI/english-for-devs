import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const contentDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'content');
const cache = new Map();

// loadContent('interview') czyta content/interview.json; nazwa może mieć podkatalog, np. 'flashcards/git'.
export function loadContent(name) {
  if (!/^[\w-]+(\/[\w-]+)*$/.test(name)) throw new Error(`Zła nazwa treści: ${name}`);
  if (!cache.has(name)) cache.set(name, JSON.parse(readFileSync(path.join(contentDir, `${name}.json`), 'utf8')));
  return cache.get(name);
}
