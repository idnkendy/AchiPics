import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import dotenv from 'dotenv';
import workerGateway from './api/index.js';
import legacyApiApp from './server/legacyApi.js';
import { mountCloudflareWorkerBridge } from './server/workerBridge.js';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json({ limit: '25mb' }));
  app.use(express.urlencoded({ extended: true }));

  // 1. Mount Cloudflare Worker API Gateway bridge (/flow-create, /flow-check, /flow-upscale, /proxy-download, POST /api actions)
  mountCloudflareWorkerBridge(app, workerGateway);

  // 2. Mount existing Express API routes (/api/auth/*, /api/history/*, /api/jobs/*, /api/supabase/*, etc.)
  app.use(legacyApiApp);

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
