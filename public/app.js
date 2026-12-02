const ROUTES = ['home', 'flashcards', 'interview', 'work', 'cv'];
const app = document.getElementById('app');

// api('POST', '/api/x', {..}) -> JSON; przy błędzie rzuca Error z komunikatem serwera.
export async function api(method, path, body) {
  const res = await fetch(path, {
    method,
    headers: body === undefined ? {} : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Błąd ${res.status}`);
  return data;
}

let token = 0; // ignoruje spóźnione ekrany, gdy użytkownik zdążył przejść dalej
async function navigate() {
  const name = location.hash.replace(/^#\//, '');
  if (!ROUTES.includes(name)) {
    location.replace('#/home');
    return;
  }
  const mine = ++token;
  document.querySelectorAll('#nav a').forEach((a) => {
    if (a.dataset.route === name) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
  const container = document.createElement('div');
  try {
    const { default: render } = await import(`/screens/${name}.js`);
    await render(container, { api });
  } catch (e) {
    container.textContent = navigator.onLine ? `Nie udało się wczytać ekranu: ${e.message}` : 'Brak sieci. Spróbuj ponownie, gdy wrócisz online.';
  }
  if (mine !== token) return;
  app.replaceChildren(container);
  app.focus();
}

addEventListener('hashchange', navigate);
navigate();

if ('serviceWorker' in navigator) {
  addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
}
