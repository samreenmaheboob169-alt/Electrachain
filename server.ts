import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);

  // Health check endpoint responds immediately for readiness/liveness probes
  let bootError: unknown = null;
  let isReady = false;

  app.get('/healthz', (_req, res) => {
    if (bootError) {
      res.status(500).json({ ok: false, error: 'Server initialization failed' });
      return;
    }
    res.status(200).json({ ok: true, ready: isReady });
  });

  const bootPromise = (async () => {
    const [{ initializeDatabase }, { createApiRouter }] = await Promise.all([
      import('./server/db.ts'),
      import('./server/routes.ts')
    ]);

    initializeDatabase();

    // Mount real backend API routes
    app.use('/api', createApiRouter());

    const isDev = process.env.NODE_ENV === 'development';
    const distDir = path.resolve(process.cwd(), 'dist');
    const distIndexPath = path.join(distDir, 'index.html');
    const useProdStatic =
      !isDev &&
      (process.env.NODE_ENV === 'production' || Boolean(process.env.K_SERVICE)) &&
      fs.existsSync(distIndexPath);

    if (!useProdStatic) {
      const { createServer: createViteServer } = await import('vite');
      const vite = await createViteServer({
        server: { middlewareMode: true },
        appType: 'spa'
      });
      app.use(vite.middlewares);
    } else {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        if (!fs.existsSync(distIndexPath)) {
          res.status(503).send('Application bundle is building. Please refresh shortly.');
          return;
        }
        res.sendFile(distIndexPath);
      });
    }

    isReady = true;
  })().catch(err => {
    bootError = err;
    console.error('Failed to initialize ElectraChain server:', err);
  });

  // Gate incoming non-healthz requests until DB, API routes, and Vite/static middleware finish mounting
  app.use(async (req, res, next) => {
    if (isReady) {
      next();
      return;
    }
    await bootPromise;
    if (bootError) {
      res.status(503).json({
        success: false,
        message: 'Server failed to initialize. Check server logs.'
      });
      return;
    }
    next();
  });

  const PORT = Number(process.env.PORT || 3000);
  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`ElectraChain full-stack server running on http://0.0.0.0:${PORT}`);
  });

  await bootPromise;
  if (bootError) {
    process.exit(1);
  }

  process.on('SIGTERM', () => {
    server.close(() => process.exit(0));
  });
}

startServer().catch(err => {
  console.error('Failed to start ElectraChain server:', err);
  process.exit(1);
});
