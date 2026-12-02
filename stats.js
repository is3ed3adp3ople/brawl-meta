// Винрейты героев по картам с brawltime.ninja.
// Страница карты вида /ru/tier-list/mode/<режим>/map/<Карта> отдаёт таблицу
// «Процент побед и частота использования»: герой, винрейт %, частота выбора %.
// Парсер ниже написан по тексту страницы и может сломаться, если сайт изменит вёрстку.

const BASE = "https://brawltime.ninja/ru/tier-list/mode/";
const TTL = 30 * 60 * 1000; // статистика меняется медленно, кешируем на 30 минут
const MIN_USE = 1; // игнорируем героев с частотой выбора меньше 1 %: у них шумный винрейт

// Название режима из ротации (англ.) -> слаг на brawltime.ninja
const MODE_SLUGS = {
  "duo showdown": "duo-showdown",
  "solo showdown": "solo-showdown",
  "trio showdown": "trio-showdown",
  "brawl ball": "brawl-ball",
  "gem grab": "gem-grab",
  "hot zone": "hot-zone",
  "bounty": "bounty",
  "knockout": "knockout",
  "brawl arena": "brawl-arena",
  "air hockey": "air-hockey",
  "wipeout": "deathmatch",
  "wipeout 5v5": "deathmatch5v5",
};

const cache = new Map();

const slugify = (s) => s.trim().toLowerCase().replace(/\s+/g, "-");
const mapSlug = (s) => s.trim().replace(/\s+/g, "-"); // регистр карты сохраняем: Cavern-Churn

function parse(html) {
  // Берём кусок после заголовка таблицы винрейтов, чтобы не захватить другие таблицы
  const start = html.search(/Процент побед и частота использования/);
  const part = start >= 0 ? html.slice(start) : html;
  const text = part
    .replace(/<script[\s\S]*?<\/script>/g, " ")
    .replace(/<[^>]+>/g, "|")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ");
  const out = [];
  // ...| Громожабы | 65.6% | 2.28% |...
  const re = /\|\s*([^|\d%][^|%]{1,40}?)\s*\|+\s*(\d{1,2}(?:[.,]\d+)?)\s*%\s*\|+\s*(\d{1,2}(?:[.,]\d+)?)\s*%/g;
  let m;
  while ((m = re.exec(text))) {
    out.push({
      name: m[1].trim(),
      winRate: parseFloat(m[2].replace(",", ".")),
      pickRate: parseFloat(m[3].replace(",", ".")),
    });
  }
  return out;
}

async function getStats(map) {
  // map = { id, name, mode } из текущей ротации
  const modeSlug = MODE_SLUGS[map.mode.toLowerCase()] || slugify(map.mode);
  const url = BASE + modeSlug + "/map/" + encodeURIComponent(mapSlug(map.name)).replace(/%27/g, "'");

  const hit = cache.get(url);
  if (hit && Date.now() - hit.at < TTL) return hit.data;

  const res = await fetch(url, { headers: { "User-Agent": "brawl-meta-personal/1.0" } });
  if (!res.ok) throw new Error("brawltime " + res.status + " for " + url);
  const all = parse(await res.text());
  const brawlers = all.filter((b) => b.pickRate >= MIN_USE);

  const data = { source: "brawltime.ninja", brawlers };
  cache.set(url, { at: Date.now(), data });
  return data;
}

module.exports = { getStats, parse };
