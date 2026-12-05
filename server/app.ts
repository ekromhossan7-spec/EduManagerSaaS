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
    app.use('/api', async (_req: Request, res: Response, next: NextFunction) => {
      try {
        await ensureDatabaseInitialized();
      } catch (err) {
        console.error('Database initialization failed:', err);
        const detail = err instanceof Error ? err.message : '';
        const isHttp400OrAuth = /HTTP status (400|401|403)/i.test(detail);
        const isGateway502 = /HTTP status (502|503|504)/i.test(detail);
        const msg = detail.includes('TURSO_DATABASE_URL')
          ? detail
          : isHttp400OrAuth
            ? `Turso rejected the connection (${detail.slice(0, 100)}). Verify TURSO_DATABASE_URL is your database's libsql://<db>-<org>.turso.io URL (not app.turso.tech) and TURSO_AUTH_TOKEN is a valid Database Auth Token (not a Platform API token or Bearer-prefixed value).`
            : isGateway502
              ? `Turso returned a gateway error (${detail.slice(0, 100)}). Check app.turso.tech to ensure the database is active and not Archived (click Unarchive if archived), verify TURSO_DATABASE_URL matches "turso db show <db> --url" (libsql://<db>-<org>.turso.io), and redeploy Vercel after updating environment variables.`
              : detail
                ? `Database connection failed (${detail.slice(0, 140)}). Check TURSO_DATABASE_URL and TURSO_AUTH_TOKEN in Vercel Environment Variables.`
                : 'Database service unavailable. Verify TURSO_DATABASE_URL and TURSO_AUTH_TOKEN.';
        res.status(503).json({ error: msg });
        return;
      }
      next();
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
