const LOCALE = 'de-CH';
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const dateTime = new Intl.DateTimeFormat(LOCALE, { dateStyle: 'medium', timeStyle: 'short' });

export const formatDateTime = (value) => dateTime.format(new Date(value));

const count = (amount, one, many) => `${amount} ${amount === 1 ? one : many}`;

/** Dauer in der grössten passenden Einheit, zum Beispiel «3 Stunden». */
export function formatAge(value, now = Date.now()) {
  const age = Math.max(0, now - new Date(value).getTime());
  if (age < MINUTE) return 'wenigen Sekunden';
  if (age < HOUR) return count(Math.floor(age / MINUTE), 'Minute', 'Minuten');
  if (age < DAY) return count(Math.floor(age / HOUR), 'Stunde', 'Stunden');
  return count(Math.floor(age / DAY), 'Tag', 'Tagen');
}

export function formatHelped({ helped, notHelped }) {
  const total = helped + notHelped;
  return total === 0 ? 'Noch keine Rückmeldung' : `Hat ${helped} von ${total} Mal geholfen`;
}

export const formatVersion = ({ version, revision }) => `${version} (${revision.slice(0, 7)})`;
