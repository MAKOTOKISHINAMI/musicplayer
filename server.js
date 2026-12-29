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

app.use(express.static(path.join(__dirname, 'public')));

app.use(
  express.static(__dirname, {
    extensions: ['html'],
    setHeaders: (res, filePath) => {
      if (filePath.endsWith('.glb')) {
        res.setHeader('Content-Type', 'model/gltf-binary');
      } else if (filePath.endsWith('.js')) {
        res.setHeader('Content-Type', 'text/javascript; charset=utf-8');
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
