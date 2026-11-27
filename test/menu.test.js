// Меню столовой: проверка файла, чередования недель и выбора дня (запуск: node test/menu.test.js)
process.env.DATA_DIR = require('path').join(require('os').tmpdir(), 'sb-menu-test-' + process.pid);
const assert = require('assert');
const MN = require('../lib/menu');

const day = (name, meals) => ({ day: name, meals });
const meal = (m, items) => ({ meal: m, items: items.map(n => ({ name: n, output_g: 100 })) });
const file = {
  meta: { title: 'Меню на 2 недели', source_file: 'меню.pdf' },
  weeks: [
    { week: 1, days: [day('Понедельник', [meal('Завтрак', ['Каша'])]), day('Суббота', [meal('Обед', ['Суп'])])] },
    { week: 2, days: [day('Понедельник', [meal('Завтрак', ['Сырники']), meal('Ужин 1', ['Гуляш'])]), day('Пятница', [meal('Обед', ['Рассольник'])])] }
  ]
};
const ANCHOR = '2026-11-23'; // понедельник, с которого начинается неделя 2

// разбор файла
const menu = MN.parseMenu(file);
assert.strictEqual(menu.cycle, 2);
assert.strictEqual(menu.title, 'Меню на 2 недели');
assert.strictEqual(menu.weeks[1].days[0].wd, 0);

assert.throws(() => MN.parseMenu({ weeks: [] }), /не похож на меню/);
assert.throws(() => MN.parseMenu({ weeks: [{ days: [day('Funday', [])] }] }), /Неизвестный день/);
assert.throws(() => MN.parseMenu({ weeks: [{ days: [day('Понедельник', [meal('Завтрак', [])])] }] }), /ни одного блюда/);

// неделя: 27.11.2026 — пятница второй недели (неделя с 23.11)
assert.strictEqual(MN.weekNumberFor('2026-11-27', ANCHOR, 2), 2);
assert.strictEqual(MN.weekNumberFor('2026-11-23', ANCHOR, 2), 2);
assert.strictEqual(MN.weekNumberFor('2026-11-30', ANCHOR, 2), 1); // следующая неделя — первая
assert.strictEqual(MN.weekNumberFor('2026-12-07', ANCHOR, 2), 2);
assert.strictEqual(MN.weekNumberFor('2026-11-29', ANCHOR, 2), 2); // воскресенье той же недели, что и 23.11

// день: пятница второй недели
const fri = MN.menuForDate(menu, '2026-11-27', ANCHOR);
assert.deepStrictEqual(fri, { week: 2, weekday: 'Пятница', date: '2026-11-27', meals: [{ meal: 'Обед', items: ['Рассольник'] }] });

// понедельник: первая неделя — 30.11
const mon1 = MN.menuForDate(menu, '2026-11-30', ANCHOR);
assert.strictEqual(mon1.week, 1);
assert.deepStrictEqual(mon1.meals, [{ meal: 'Завтрак', items: ['Каша'] }]);

// суббота без ужина: в файле только то, что есть; воскресенье — меню нет
assert.strictEqual(MN.menuForDate(menu, '2026-11-29', ANCHOR), null);
assert.strictEqual(MN.menuForDate(menu, '2026-12-05', ANCHOR).meals.length, 1);
assert.strictEqual(MN.menuForDate(null, '2026-11-27', ANCHOR), null);

// сохранение и чтение из базы
MN.saveMenu({ menu, sourceName: 'x.json', user: { name: 'Тест' } });
const row = MN.getMenu();
assert.strictEqual(row.data.cycle, 2);
assert.strictEqual(row.source_name, 'x.json');
MN.deleteMenu();
assert.strictEqual(MN.getMenu(), null);

console.log('menu tests: ok');
