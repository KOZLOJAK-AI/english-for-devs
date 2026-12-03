const TILES = [
  ['flashcards', '🗂️', 'Fiszki', 'Słówka z IT, powtórki w odstępach.'],
  ['interview', '🎤', 'Rozmowy', 'Pytania z rozmów kwalifikacyjnych.'],
  ['work', '💬', 'Praca', 'Daily, code review i maile po angielsku.'],
  ['cv', '📄', 'CV', 'Zwroty do CV i profilu LinkedIn.'],
];

const plural = (n, one, few, many) => (n === 1 ? one : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? few : many);
const days = (n) => `${n} ${n === 1 ? 'dzień' : 'dni'}`;

function message({ units, goal, reached }) {
  if (reached) return units >= goal * 2 ? '🎉 Cel osiągnięty z nawiązką! Świetna robota!' : '🎉 Cel na dziś osiągnięty! Brawo!';
  const left = goal - units;
  const word = plural(left, 'powtórzenie', 'powtórzenia', 'powtórzeń');
  if (units === 0) return `Zacznij od jednego ćwiczenia - do celu ${left} ${word}.`;
  return `Jeszcze ${left} ${word} do celu. Dasz radę!`;
}

function chart(last7, goal) {
  const max = Math.max(goal, ...last7.map((d) => d.units));
  const items = last7.map((d) => {
    const name = new Date(`${d.day}T12:00:00Z`).toLocaleDateString('pl-PL', { weekday: 'short', timeZone: 'UTC' });
    const desc = `${name}: ${d.units} ${d.reached ? '(cel zaliczony)' : '(cel niezaliczony)'}`;
    return `<li aria-label="${desc}">
      <span class="track" aria-hidden="true"><span class="bar${d.reached ? ' ok' : ''}" style="height:${Math.round((d.units / max) * 100)}%"></span></span>
      <span class="val" aria-hidden="true">${d.units}</span><span class="day" aria-hidden="true">${name}</span></li>`;
  });
  return `<ol class="chart" aria-label="Ostatnie 7 dni - liczba powtórzeń na dzień">${items.join('')}</ol>`;
}

export default async function render(container, { api }) {
  async function draw(focusGoal) {
    const { today, goal, streak, best, last7 } = await api('GET', '/api/progress');
    const pct = Math.min(100, Math.round((today.units / today.goal) * 100));
    container.innerHTML = `
      <h1>Start</h1>
      <section class="card today ${today.reached ? 'done' : ''}" aria-labelledby="today-h">
        <div class="ring" role="progressbar" aria-valuemin="0" aria-valuemax="${today.goal}" aria-valuenow="${Math.min(today.units, today.goal)}" aria-label="Postęp dzisiejszego celu" style="--pct:${pct}">
          <div><strong>${today.units}</strong> / ${today.goal}</div>
        </div>
        <div>
          <h2 id="today-h">Dziś</h2>
          <p class="msg">${message(today)}</p>
          <p class="streak"><span aria-hidden="true">🔥</span> <strong>${days(streak)}</strong> z rzędu <span class="muted">· rekord: ${days(best)}</span></p>
        </div>
      </section>
      <section class="card" aria-labelledby="week-h"><h2 id="week-h">Ostatnie 7 dni</h2>${chart(last7, today.goal)}</section>
      <form class="card goal" id="goal-form">
        <label for="goal-input">Cel dzienny (powtórzeń)</label>
        <input id="goal-input" type="number" inputmode="numeric" min="1" max="200" step="1" required value="${goal}">
        <button type="submit">Zapisz cel</button>
        ${goal !== today.goal && today.reached ? `<p class="note muted">Dzisiejszy cel (${today.goal}) jest już zaliczony i zostaje, nowy cel ${goal} zacznie działać od jutra.</p>` : ''}
        <p class="err" role="alert"></p>
      </form>
      <h2>Co dziś ćwiczysz?</h2>
      <div class="tiles">${TILES.map(([r, icon, t, d]) => `<a class="card tile" href="#/${r}"><span aria-hidden="true">${icon}</span><strong>${t}</strong><span class="muted">${d}</span></a>`).join('')}</div>`;

    container.querySelector('#goal-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const err = container.querySelector('.err');
      try {
        await api('PUT', '/api/settings/goal', { goal: Number(container.querySelector('#goal-input').value) });
        await draw(true);
      } catch (ex) {
        err.textContent = ex.message;
      }
    });
    if (focusGoal) container.querySelector('#goal-input').focus();
  }
  await draw(false);
}
