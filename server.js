// Запуск: node server.js  (нужен Node 18+, зависимостей нет)
const http = require("http");
const fs = require("fs");
const path = require("path");
const { getStats } = require("./stats");

const PORT = process.env.PORT || 3000;
const EVENTS_URL = "https://api.brawlapi.com/v1/events"; // публичная ротация Brawlify
const TTL = 5 * 60 * 1000; // кеш на 5 минут

let cache = { at: 0, data: null };

async function loadRotation() {
  if (cache.data && Date.now() - cache.at < TTL) return cache.data;
  const res = await fetch(EVENTS_URL);
  if (!res.ok) throw new Error("Rotation API " + res.status);
  const raw = await res.json();
  const list = (raw.active || []).map((e) => ({
    id: e.map && e.map.id,
    mode: (e.map && e.map.gameMode && e.map.gameMode.name) || "?",
    map: (e.map && e.map.name) || "?",
    endTime: e.endTime,
  }));
  const data = await Promise.all(
    list.map(async (ev) => {
      try {
        const s = await getStats({ id: ev.id, name: ev.map, mode: ev.mode });
        const top = [...s.brawlers].sort((a, b) => b.winRate - a.winRate).slice(0, 5);
        return { ...ev, source: s.source, top };
      } catch {
        return { ...ev, source: "error", top: [] };
      }
    })
  );
  cache = { at: Date.now(), data };
  return data;
}

const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css" };

http
  .createServer(async (req, res) => {
    if (req.url === "/api/rotation") {
      try {
        const data = await loadRotation();
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ updated: cache.at, events: data }));
      } catch (e) {
        res.writeHead(502, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: String(e.message) }));
      }
      return;
    }
    const file = req.url === "/" ? "/index.html" : req.url.split("?")[0];
    const full = path.join(__dirname, "public", path.normalize(file));
    if (!full.startsWith(path.join(__dirname, "public"))) { res.writeHead(403); return res.end(); }
    fs.readFile(full, (err, buf) => {
      if (err) { res.writeHead(404); return res.end("Not found"); }
      res.writeHead(200, { "Content-Type": TYPES[path.extname(full)] || "application/octet-stream" });
      res.end(buf);
    });
  })
  .listen(PORT, () => console.log("http://localhost:" + PORT));
