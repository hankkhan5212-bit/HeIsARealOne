import { Router } from 'express';
import { getDb } from '../db/schema.js';
import { requireAdmin } from '../services/auth.js';

const router = Router();

// Home page - list all shows
router.get('/', (req, res) => {
  try {
    const db = getDb();
    const shows = db.prepare('SELECT s.*, (SELECT COUNT(*) FROM characters WHERE show_id = s.id) as character_count FROM shows s ORDER BY s.created_at DESC').all();
    res.render('index', { title: '', shows });
  } catch (err) {
    console.error(err);
    res.status(500).send('Server Error');
  }
});

// Show detail page
router.get('/shows/:id', (req, res) => {
  try {
    const db = getDb();
    const show = db.prepare('SELECT * FROM shows WHERE id = ?').get(req.params.id);
    if (!show) return res.status(404).send('Show not found');

    const characters = db.prepare('SELECT * FROM characters WHERE show_id = ? ORDER BY sort_order, id').all(show.id);
    const relationships = db.prepare('SELECT * FROM character_relationships WHERE show_id = ?').all(show.id);

    res.render('show', {
      title: show.title,
      show,
      characters: JSON.stringify(characters),
      relationships: JSON.stringify(relationships)
    });
  } catch (err) {
    console.error(err);
    res.status(500).send('Server Error');
  }
});

// API: List all shows
router.get('/api/shows', (req, res) => {
  try {
    const db = getDb();
    const shows = db.prepare('SELECT s.*, (SELECT COUNT(*) FROM characters WHERE show_id = s.id) as character_count FROM shows s ORDER BY s.created_at DESC').all();
    res.json(shows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server Error' });
  }
});

// API: Get single show with characters and relationships
router.get('/api/shows/:id', (req, res) => {
  try {
    const db = getDb();
    const show = db.prepare('SELECT * FROM shows WHERE id = ?').get(req.params.id);
    if (!show) return res.status(404).json({ error: 'Show not found' });

    const characters = db.prepare('SELECT * FROM characters WHERE show_id = ? ORDER BY sort_order, id').all(show.id);
    const relationships = db.prepare('SELECT * FROM character_relationships WHERE show_id = ?').all(show.id);

    res.json({ ...show, characters, relationships });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server Error' });
  }
});

// API: Create show (admin)
router.post('/api/shows', requireAdmin, (req, res) => {
  try {
    const db = getDb();
    const { title, type, description, image_url } = req.body;
    if (!title) return res.status(400).json({ error: 'Title is required' });

    const result = db.prepare('INSERT INTO shows (title, type, description, image_url) VALUES (?, ?, ?, ?)').run(title, type || 'tv', description || '', image_url || '');
    const show = db.prepare('SELECT * FROM shows WHERE id = ?').get(result.lastInsertRowid);
    res.status(201).json(show);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server Error' });
  }
});

// API: Update show (admin)
router.put('/api/shows/:id', requireAdmin, (req, res) => {
  try {
    const db = getDb();
    const show = db.prepare('SELECT * FROM shows WHERE id = ?').get(req.params.id);
    if (!show) return res.status(404).json({ error: 'Show not found' });

    const { title, type, description, image_url } = req.body;
    db.prepare('UPDATE shows SET title = ?, type = ?, description = ?, image_url = ?, updated_at = datetime(\'now\') WHERE id = ?')
      .run(title || show.title, type || show.type, description ?? show.description, image_url ?? show.image_url, show.id);

    const updated = db.prepare('SELECT * FROM shows WHERE id = ?').get(show.id);
    res.json(updated);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server Error' });
  }
});

// API: Delete show (admin)
router.delete('/api/shows/:id', requireAdmin, (req, res) => {
  try {
    const db = getDb();
    const show = db.prepare('SELECT * FROM shows WHERE id = ?').get(req.params.id);
    if (!show) return res.status(404).json({ error: 'Show not found' });

    db.prepare('DELETE FROM shows WHERE id = ?').run(show.id);
    res.json({ success: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server Error' });
  }
});

export default router;
