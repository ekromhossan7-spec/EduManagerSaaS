import 'dotenv/config';
import { createApiApp } from '../server/app.ts';

const app = createApiApp({ ensureDbOnRequest: true });

export default app;
