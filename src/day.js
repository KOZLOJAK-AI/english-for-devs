// Jedno miejsce, które liczy "dzień" w aplikacji (postęp i fiszki): YYYY-MM-DD w strefie APP_TZ.
const DEFAULT_TZ = 'Europe/Warsaw';

function pickTimeZone(name) {
  if (!name) return DEFAULT_TZ;
  try {
    new Intl.DateTimeFormat('sv-SE', { timeZone: name });
    return name;
  } catch {
    console.warn(`Niepoprawna strefa czasowa APP_TZ="${name}", używam ${DEFAULT_TZ}.`);
    return DEFAULT_TZ;
  }
}

// Strefa jest sprawdzana raz, przy starcie (zmienna TZ systemu jest celowo ignorowana).
export const APP_TZ = pickTimeZone(process.env.APP_TZ);

export function dayKey(date = new Date(), timeZone = APP_TZ) {
  return new Intl.DateTimeFormat('sv-SE', { timeZone }).format(date);
}

// Dodaje dni do 'YYYY-MM-DD' (arytmetyka w UTC, więc bez kłopotów ze zmianą czasu i końcem miesiąca).
export function addDays(day, n) {
  return new Date(Date.parse(`${day}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
}
