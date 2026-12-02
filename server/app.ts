import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import { initializeDatabase } from './db.ts';
import { registerRoutes } from './routes.ts';

let dbInitPromise: Promise<void> | null = null;

export function ensureDatabaseInitialized(): Promise<void> {
  if (!dbInitPromise) {
    dbInitPromise = initializeDatabase().catch((err) => {
      dbInitPromise = null;
      throw err;
    });
  }
  return dbInitPromise;
}

export function createApiApp(options: { ensureDbOnRequest?: boolean } = {}): Express {
  const app = express();
  app.set('trust proxy', 1);

  app.use(express.json({ limit: '5mb' }));

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  if (options.ensureDbOnRequest) {
    app.use('/api', async (_req: Request, _res: Response, next: NextFunction) => {
      try {
        await ensureDatabaseInitialized();
        next();
      } catch (err) {
        next(err);
      }
    });
  }

  registerRoutes(app);

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found' });
  });

  app.use('/api', (err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    console.error('Unhandled API error:', err);
    if (!res.headersSent) {
      res.status(500).json({ error: 'Internal server error.' });
    }
  });

  return app;
}
