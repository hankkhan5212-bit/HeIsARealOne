export function requireAdmin(req, res, next) {
  const adminPassword = process.env.ADMIN_PASSWORD || 'admin123';
  const auth = req.headers.cookie?.match(/admin_token=([^;]+)/)?.[1];
  if (auth === adminPassword) return next();
  return res.status(401).json({ error: 'Unauthorized' });
}
