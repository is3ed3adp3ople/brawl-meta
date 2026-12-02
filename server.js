
const http = require("http");
const fs = require("fs");
const path = require("path");
const { getStats } = require("./stats");

const PORT = process.env.PORT || 3000;
const EVENTS_URL = "https://api.brawlstars.com/v1/events/rotation";
const TTL = 5 * 60 * 1000;

let cache = { at: 0, data: null };

const MODE_NAMES = {
  soloShowdown: "Solo Showdown",
  duoShowdown: "Duo Showdown",
  gemGrab: "Gem Grab",
  brawlBall: "Brawl Ball",
  hotZone: "Hot Zone",
  knockout: "Knockout",
  bounty: "Bounty",
  heist: "Heist",
  wipeout: "Wipeout",
  wipeout5V5: "Wipeout 5v5",
  brawlBall5V5: "Brawl Ball 5v5",
  gemGrab5V5: "Gem Grab 5v5",
  knockout5V5: "Knockout 5v5",
  duels: "Duels",
  basketBrawl: "Basket Brawl",
  volleyBrawl: "Volley Brawl",
  payload: "Payload",
  botDrop: "Bot Drop",
};

async function loadRotation() {
  if (cache.data && Date.now() - cache.at < TTL) {
    return cache.data;
  }

  const token = process.env.BRAWL_API_TOKEN;
  if (!token) {
    throw new Error("BRAWL_API_TOKEN is missing in Render");
  }

  const res = await fetch(EVENTS_URL, {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/json",
    },
  });

  if (!res.ok) {
    throw new Error("Brawl Stars API " + res.status);
  }

  const raw = await res.json();

  if (!Array.isArray(raw)) {
    throw new Error("Unexpected events API response");
  }

  const list = raw.map((e) => ({
    id: e.slotId ?? e.event?.id,
    mode: MODE_NAMES[e.event?.mode] || e.event?.mode || "?",
    map:
      typeof e.event?.map === "string"
        ? e.event.map
        : e.event?.map?.name || "?",
    endTime: e.endTime,
  }));

  const data = await Promise.all(
    list.map(async (ev) => {
      try {
        const s = await getStats({
          id: ev.id,
          name: ev.map,
          mode: ev.mode,
        });
        const top = [...s.brawlers]
          .sort((a, b) => b.winRate - a.winRate)
          .slice(0, 5);

        return { ...ev, source: s.source, top };
      } catch {
        return { ...ev, source: "error", top: [] };
      }
    })
  );

  cache = { at: Date.now(), data };
  return data;
}

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
};

http
  .createServer(async (req, res) => {
    if (req.url === "/api/rotation") {
      try {
        const data = await loadRotation();
        res.writeHead(200, {
          "Content-Type": "application/json",
        });
        res.end(JSON.stringify({ updated: cache.at, events: data }));
      } catch (e) {
        res.writeHead(502, {
          "Content-Type": "application/json",
        });
        res.end(JSON.stringify({ error: String(e.message) }));
      }
      return;
    }

    const file = req.url === "/" ? "/index.html" : req.url.split("?")[0];
    const full = path.join(__dirname, "public", path.normalize(file));

    if (!full.startsWith(path.join(__dirname, "public"))) {
      res.writeHead(403);
      return res.end();
    }

    fs.readFile(full, (err, buf) => {
      if (err) {
        res.writeHead(404);
        return res.end("Not found");
      }

      res.writeHead(200, {
        "Content-Type":
          TYPES[path.extname(full)] || "application/octet-stream",
      });
      res.end(buf);
    });
  })
  .listen(PORT, () => console.log("http://localhost:" + PORT));
