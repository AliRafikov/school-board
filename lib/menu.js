// Меню столовой: файл JSON загружается в админке, хранится в базе и показывается на экране в боковой полосе.
// Меню рассчитано на несколько недель (обычно 2) и повторяется по кругу. Неделя 2 начинается с понедельника,
// который задан в настройках (menu_week2_monday), остальные недели чередуются от него.
const { db } = require('./db');

const DAY_NAMES = ['Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота', 'Воскресенье'];

class MenuError extends Error { constructor(message, code = 400) { super(message); this.code = code; } }

db.exec(`CREATE TABLE IF NOT EXISTS menu_file (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  json TEXT NOT NULL,
  source_name TEXT NOT NULL DEFAULT '',
  uploaded_by TEXT NOT NULL DEFAULT '',
  uploaded_at INTEGER NOT NULL
)`);

const str = (v, max) => String(v == null ? '' : v).trim().slice(0, max);

// Проверяет разобранный JSON и приводит его к единому виду. Ошибку показываем понятными словами.
function parseMenu(raw) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.weeks) || !raw.weeks.length) {
    throw new MenuError('Файл не похож на меню: нет списка weeks');
  }
  if (raw.weeks.length > 4) throw new MenuError('Слишком много недель в меню (больше 4)');
  const meta = raw.meta || {};
  const weeks = raw.weeks.map((w, i) => {
    if (!w || !Array.isArray(w.days)) throw new MenuError(`Неделя ${i + 1}: нет списка days`);
    const days = w.days.map(d => {
      const name = str(d && d.day, 30);
      const wd = DAY_NAMES.findIndex(x => x.toLowerCase() === name.toLowerCase());
      if (wd < 0) throw new MenuError(`Неизвестный день недели: «${name}»`);
      if (!Array.isArray(d.meals)) throw new MenuError(`${name}: нет списка meals`);
      const meals = d.meals.map(ml => {
        const items = (Array.isArray(ml.items) ? ml.items : [])
          .map(it => ({ name: str(it && it.name, 200), output_g: Number(it && it.output_g) || null }))
          .filter(it => it.name);
        return { meal: str(ml.meal, 40), items };
      }).filter(ml => ml.meal && ml.items.length);
      return { wd, meals };
    });
    return { week: Number(w.week) || i + 1, days };
  });
  if (!weeks.some(w => w.days.some(d => d.meals.length))) throw new MenuError('В меню нет ни одного блюда');
  return {
    title: str(meta.title, 120) || 'Меню',
    source: str(meta.source_file, 200),
    cycle: weeks.length,
    weeks
  };
}

// Дата YYYY-MM-DD → день недели Пн=0 … Вс=6
const weekdayOf = iso => (new Date(iso + 'T12:00:00Z').getUTCDay() + 6) % 7;
const shiftISO = (iso, days) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + days); return d.toISOString().slice(0, 10); };

// Номер недели меню (1…cycle) для даты. Неделя 2 — та, что начинается с понедельника anchorMonday.
function weekNumberFor(iso, anchorMonday, cycle) {
  const monday = shiftISO(iso, -weekdayOf(iso));
  const weeks = Math.round((Date.parse(monday + 'T12:00:00Z') - Date.parse(anchorMonday + 'T12:00:00Z')) / (7 * 864e5));
  const idx = ((weeks % cycle) + cycle) % cycle;
  return ((idx + 1) % cycle) + 1;
}

// Меню на конкретный день: { week, weekday, date, meals } или null, если на этот день меню нет
function menuForDate(menu, iso, anchorMonday) {
  if (!menu || !iso) return null;
  const wd = weekdayOf(iso);
  const cycle = menu.cycle || menu.weeks.length;
  const n = weekNumberFor(iso, anchorMonday || iso, cycle);
  const week = menu.weeks.find(w => w.week === n) || menu.weeks[(n - 1) % menu.weeks.length];
  const day = week && week.days.find(d => d.wd === wd);
  if (!day || !day.meals.length) return null;
  return {
    week: n,
    weekday: DAY_NAMES[wd],
    date: iso,
    meals: day.meals.map(ml => ({ meal: ml.meal, items: ml.items.map(it => it.name) }))
  };
}

function getMenu() {
  const row = db.prepare('SELECT * FROM menu_file WHERE id = 1').get();
  if (!row) return null;
  return { data: JSON.parse(row.json), source_name: row.source_name, uploaded_by: row.uploaded_by, uploaded_at: row.uploaded_at };
}

function saveMenu({ menu, sourceName, user }) {
  db.prepare(`INSERT INTO menu_file(id, json, source_name, uploaded_by, uploaded_at) VALUES(1, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET json = excluded.json, source_name = excluded.source_name, uploaded_by = excluded.uploaded_by, uploaded_at = excluded.uploaded_at`)
    .run(JSON.stringify(menu), str(sourceName, 200), user ? user.name : '', Date.now());
}

function deleteMenu() { db.prepare('DELETE FROM menu_file WHERE id = 1').run(); }

module.exports = { MenuError, DAY_NAMES, parseMenu, weekNumberFor, menuForDate, getMenu, saveMenu, deleteMenu };
