import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { getDb } from './db/schema.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = process.env.PORT || 3000;

// Initialize database
getDb();

// Middleware
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));

// View engine
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

// Admin auth middleware
function adminAuth(req, res, next) {
  const adminPassword = process.env.ADMIN_PASSWORD || 'admin123';
  const auth = req.headers.cookie?.match(/admin_token=([^;]+)/)?.[1];
  if (auth === adminPassword) return next();
  if (req.path.startsWith('/api/')) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  // For admin pages, show login
  if (req.method === 'POST' && req.body?.password === adminPassword) {
    res.cookie('admin_token', adminPassword, { httpOnly: true, maxAge: 86400000 });
    return res.redirect(req.originalUrl);
  }
  res.send(`
    <!DOCTYPE html>
    <html><head><title>Admin Login</title>
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <style>
      * { margin: 0; padding: 0; box-sizing: border-box; }
      body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; background: #f3f4f6; display: flex; justify-content: center; align-items: center; min-height: 100vh; }
      .login-box { background: white; padding: 2rem; border-radius: 12px; box-shadow: 0 4px 24px rgba(0,0,0,0.1); width: 100%; max-width: 360px; }
      h1 { text-align: center; margin-bottom: 1.5rem; color: #111827; font-size: 1.5rem; }
      input { width: 100%; padding: 0.75rem; border: 1px solid #d1d5db; border-radius: 8px; font-size: 1rem; margin-bottom: 1rem; }
      button { width: 100%; padding: 0.75rem; background: #6366f1; color: white; border: none; border-radius: 8px; font-size: 1rem; cursor: pointer; }
      button:hover { background: #4f46e5; }
    </style></head>
    <body>
      <div class="login-box">
        <h1>Admin Login</h1>
        <form method="POST">
          <input type="password" name="password" placeholder="Enter admin password" required autofocus>
          <button type="submit">Login</button>
        </form>
      </div>
    </body></html>
  `);
}

// Image proxy — Baidu CDN blocks requests with non-Baidu Referer
app.get('/api/proxy-image', async (req, res) => {
  const url = req.query.url;
  if (!url) return res.status(400).send('missing url');

  // Only allow baidu image domains
  try {
    const host = new URL(url).hostname;
    if (!host.endsWith('bcebos.com') && !host.endsWith('baidu.com') && !host.endsWith('bdimg.com')) {
      return res.status(403).send('domain not allowed');
    }
  } catch (e) {
    return res.status(400).send('invalid url');
  }

  try {
    const imgRes = await fetch(url, {
      headers: {
        'Referer': 'https://baike.baidu.com/',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
      }
    });

    if (!imgRes.ok) return res.status(imgRes.status).send('upstream error');

    const contentType = imgRes.headers.get('content-type');
    const buffer = await imgRes.arrayBuffer();

    res.set('Content-Type', contentType || 'image/jpeg');
    res.set('Cache-Control', 'public, max-age=86400');
    res.set('Access-Control-Allow-Origin', '*');
    res.send(Buffer.from(buffer));
  } catch (err) {
    res.status(502).send('proxy error: ' + err.message);
  }
});

// Import routes
import showsRouter from './routes/shows.js';
import adminRouter from './routes/admin.js';
import charactersRouter from './routes/characters.js';
import relationshipsRouter from './routes/relationships.js';
import commentsRouter from './routes/comments.js';
import personalityRouter from './routes/personality.js';
import aiRouter from './routes/ai.js';

// Mount routes
app.use('/', showsRouter);
app.use('/admin', adminAuth, adminRouter);
app.use('/api/admin', adminAuth, aiRouter);
app.use('/', charactersRouter);
app.use('/', relationshipsRouter);
app.use('/', commentsRouter);
app.use('/', personalityRouter);

// Start server
app.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
});
