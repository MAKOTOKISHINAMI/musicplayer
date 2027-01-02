import express from 'express';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';
const SIGNAGE_DIR = path.join(__dirname, 'signage');
const SIGNAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.avif']);

app.get('/api/signage-images', async (req, res) => {
  try {
    const entries = await fs.readdir(SIGNAGE_DIR, { withFileTypes: true });
    const images = entries
      .filter((entry) => {
        if (!entry.isFile() || entry.name.startsWith('.')) return false;
        return SIGNAGE_EXTS.has(path.extname(entry.name).toLowerCase());
      })
      .map((entry) => entry.name)
      .sort((a, b) => a.localeCompare(b))
      .map((name) => `/signage/${encodeURIComponent(name)}`);
    res.setHeader('Cache-Control', 'no-store');
    res.json({ images });
  } catch (err) {
    if (err && err.code === 'ENOENT') {
      res.setHeader('Cache-Control', 'no-store');
      res.json({ images: [] });
      return;
    }
    res.status(500).json({ images: [], error: 'Failed to read signage folder' });
  }
});

// ---- 大王製作所 公式サイト 製作事例 & 商品 ライブサイネージAPI (メモリキャッシュ＋安全プロキシ) ----
const DAIO_ORIGIN = 'https://www.daiomfg.co.jp';
const DAIO_DATA_FILE = path.join(__dirname, 'public', 'assets', 'daio_signage_data.json');
let _staticDaioData = null;
const loadStaticDaioData = async () => {
  if (_staticDaioData) return _staticDaioData;
  try {
    const raw = await fs.readFile(DAIO_DATA_FILE, 'utf8');
    _staticDaioData = JSON.parse(raw);
  } catch {
    _staticDaioData = { works: [], productIds: [1359], products: [] };
  }
  return _staticDaioData;
};
const cleanHtmlText = (s) =>
  String(s || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

let _worksCache = { ts: 0, items: null };
app.get('/api/daio/works', async (req, res) => {
  const now = Date.now();
  if (_worksCache.items && now - _worksCache.ts < 3600_000) {
    res.setHeader('Cache-Control', 'public, max-age=600');
    return res.json({ works: _worksCache.items });
  }
  try {
    const r = await fetch(`${DAIO_ORIGIN}/works/`, {
      headers: { 'User-Agent': 'Mozilla/5.0' },
      signal: AbortSignal.timeout(8000),
    });
    if (r.ok) {
      const html = await r.text();
      const items = [];
      const liRe = /<li[^>]*class="col[^"]*"[^>]*>([\s\S]*?)<\/li>/g;
      let m;
      while ((m = liRe.exec(html)) !== null) {
        const li = m[1];
        const hrefM = li.match(/<dt>\s*<a[^>]+href="([^"]+)"/);
        const imgM = li.match(/<dt>[\s\S]*?<img[^>]+src="([^"]+)"/);
        const badgeM = li.match(/<dd[^>]*class="(interview|example)"[^>]*>([\s\S]*?)<\/dd>/i);
        const clientM = li.match(/<h5>[\s\S]*?>([\s\S]*?)<\/a>\s*<\/h5>/);
        const descM = li.match(/<p>([\s\S]*?)<\/p>/);
        if (!hrefM) continue;
        let url = hrefM[1];
        if (url.startsWith('/')) url = DAIO_ORIGIN + url;
        let img = imgM ? imgM[1] : '';
        if (img.startsWith(DAIO_ORIGIN)) img = img.slice(DAIO_ORIGIN.length);
        items.push({
          url,
          img,
          badge: badgeM ? cleanHtmlText(badgeM[2]) : 'WORKS',
          client: clientM ? cleanHtmlText(clientM[1]) : '',
          title: descM ? cleanHtmlText(descM[1]) : '',
        });
      }
      if (items.length > 0) {
        _worksCache = { ts: now, items };
        res.setHeader('Cache-Control', 'public, max-age=600');
        return res.json({ works: items });
      }
    }
  } catch {}
  const fallback = await loadStaticDaioData();
  res.json({ works: fallback.works || [] });
});

const _productCache = new Map();
const fetchLiveProductById = async (pid) => {
  if (_productCache.has(pid)) return _productCache.get(pid);
  const url = `${DAIO_ORIGIN}/products/detail/view/${pid}`;
  try {
    const r = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0' },
      signal: AbortSignal.timeout(7000),
    });
    if (!r.ok) {
      _productCache.set(pid, null);
      return null;
    }
    const html = await r.text();
    const idx = html.indexOf('id="detail"');
    if (idx < 0) {
      _productCache.set(pid, null);
      return null;
    }
    const sub = html.slice(idx, idx + 4500);
    const h1M = sub.match(/<h1[^>]*>([\s\S]*?)<\/h1>/);
    const imgM = sub.match(/id="mainimglist"[\s\S]*?<img[^>]+src="([^"]+)"/);
    const descM = sub.match(/<div class="text[^"]*">\s*<p>([\s\S]*?)<\/p>/);
    const catM = html.slice(Math.max(0, idx - 500), idx).match(/<h2[^>]*id="h2_category[^"]*"[^>]*>([\s\S]*?)<\/h2>/);
    const title = h1M ? cleanHtmlText(h1M[1]).replace(/◆/g, '').trim() : '';
    if (!title) {
      _productCache.set(pid, null);
      return null;
    }
    let img = imgM ? imgM[1] : '';
    if (img.startsWith(DAIO_ORIGIN)) img = img.slice(DAIO_ORIGIN.length);
    let desc = descM ? cleanHtmlText(descM[1]) : '';
    if (desc.length > 120) desc = desc.slice(0, 118) + '…';
    const category = catM ? cleanHtmlText(catM[1]).replace(/^\d+\s*/, '') : '大王製作所 商品';
    const prod = { id: pid, url, title, category, desc, img };
    if (_productCache.size > 400) _productCache.clear();
    _productCache.set(pid, prod);
    return prod;
  } catch {
    return null;
  }
};

app.get('/api/daio/product/random', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const data = await loadStaticDaioData();
  const reqId = Number(req.query.id);
  if (Number.isInteger(reqId) && reqId > 0 && reqId < 99999) {
    const live = await fetchLiveProductById(reqId);
    if (live) return res.json({ product: live });
    const hit = (data.products || []).find((p) => p.id === reqId);
    if (hit) return res.json({ product: hit });
  }
  const ids = Array.isArray(data.productIds) && data.productIds.length ? data.productIds : [1359];
  // 既存IDプール＋ランダムID(1..1450)から有効な公式商品ページをライブ取得
  for (let attempt = 0; attempt < 4; attempt++) {
    const pid = attempt < 2
      ? ids[Math.floor(Math.random() * ids.length)]
      : 1 + Math.floor(Math.random() * 1450);
    const live = await fetchLiveProductById(pid);
    if (live && live.img) return res.json({ product: live });
  }
  const list = data.products || [];
  const fallbackProd = list[Math.floor(Math.random() * list.length)] || null;
  res.json({ product: fallbackProd });
});

app.get('/api/daio/img', async (req, res) => {
  const rel = typeof req.query.path === 'string' ? req.query.path : '';
  if (
    !rel ||
    rel.includes('..') ||
    rel.includes('\\') ||
    !(rel.startsWith('/material/images/works/') || rel.startsWith('/upload/save_image/'))
  ) {
    return res.status(400).end();
  }
  try {
    const r = await fetch(`${DAIO_ORIGIN}${rel}`, {
      headers: { 'User-Agent': 'Mozilla/5.0', Referer: `${DAIO_ORIGIN}/` },
      signal: AbortSignal.timeout(8000),
    });
    if (!r.ok) return res.status(404).end();
    const ct = r.headers.get('content-type') || 'image/jpeg';
    if (!ct.startsWith('image/')) return res.status(403).end();
    const buf = Buffer.from(await r.arrayBuffer());
    res.setHeader('Content-Type', ct);
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.send(buf);
  } catch {
    res.status(502).end();
  }
});

app.use(express.static(path.join(__dirname, 'public')));

app.use(
  express.static(__dirname, {
    extensions: ['html'],
    setHeaders: (res, filePath) => {
      if (filePath.endsWith('.glb')) {
        res.setHeader('Content-Type', 'model/gltf-binary');
      } else if (filePath.endsWith('.js')) {
        res.setHeader('Content-Type', 'text/javascript; charset=utf-8');
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
        if (filePath.includes(`${path.sep}vendor${path.sep}three${path.sep}`)) {
          res.setHeader('Cache-Control', 'public, max-age=86400');
        } else {
          res.setHeader('Cache-Control', 'no-store');
        }
      } else if (filePath.endsWith('.css') || filePath.endsWith('.html')) {
        res.setHeader('Cache-Control', 'no-store');
      } else if (/\.(png|jpe?g|webp|gif|avif|svg)$/i.test(filePath)) {
        res.setHeader('Cache-Control', 'public, max-age=86400');
      } else if (filePath.endsWith('.json')) {
        res.setHeader('Access-Control-Allow-Origin', '*');
      }
    },
  })
);

app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

app.listen(PORT, HOST, () => {
  console.log(`Server running at http://${HOST}:${PORT}`);
});
