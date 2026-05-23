import { Router } from 'express';
import { getDb } from '../db/schema.js';

const router = Router();

// API: Get comments for a character
router.get('/api/characters/:id/comments', (req, res) => {
  try {
    const db = getDb();
    const comments = db.prepare(`
      SELECT c.*, u.display_name FROM comments c
      JOIN users u ON c.user_id = u.id
      WHERE c.character_id = ?
      ORDER BY c.created_at DESC
    `).all(req.params.id);
    res.json(comments);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server Error' });
  }
});

// API: Add comment
router.post('/api/characters/:id/comments', (req, res) => {
  try {
    const db = getDb();
    const character = db.prepare('SELECT * FROM characters WHERE id = ?').get(req.params.id);
    if (!character) return res.status(404).json({ error: 'Character not found' });

    const { displayName, content, rating } = req.body;
    if (!displayName || !displayName.trim()) {
      return res.status(400).json({ error: 'Display name is required' });
    }
    if (!content || !content.trim()) {
      return res.status(400).json({ error: 'Comment content is required' });
    }

    // Find or create user
    let user = db.prepare('SELECT * FROM users WHERE display_name = ?').get(displayName.trim());
    if (!user) {
      const result = db.prepare('INSERT INTO users (display_name) VALUES (?)').run(displayName.trim());
      user = db.prepare('SELECT * FROM users WHERE id = ?').get(result.lastInsertRowid);
    }

    const result = db.prepare('INSERT INTO comments (user_id, character_id, content, rating) VALUES (?, ?, ?, ?)')
      .run(user.id, character.id, content.trim(), rating || null);

    const comment = db.prepare(`
      SELECT c.*, u.display_name FROM comments c
      JOIN users u ON c.user_id = u.id
      WHERE c.id = ?
    `).get(result.lastInsertRowid);
    res.status(201).json(comment);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server Error' });
  }
});

export default router;
