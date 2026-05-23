import { Router } from 'express';
import { getDb } from '../db/schema.js';
import { requireAdmin } from '../services/auth.js';

const router = Router();

// API: List relationships for a show
router.get('/api/shows/:id/relationships', (req, res) => {
  try {
    const db = getDb();
    const relationships = db.prepare(`
      SELECT cr.*, c1.name as source_name, c2.name as target_name
      FROM character_relationships cr
      JOIN characters c1 ON cr.source_character_id = c1.id
      JOIN characters c2 ON cr.target_character_id = c2.id
      WHERE cr.show_id = ?
    `).all(req.params.id);
    res.json(relationships);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server Error' });
  }
});

// API: Create relationship (admin)
router.post('/api/shows/:id/relationships', requireAdmin, (req, res) => {
  try {
    const db = getDb();
    const show = db.prepare('SELECT * FROM shows WHERE id = ?').get(req.params.id);
    if (!show) return res.status(404).json({ error: 'Show not found' });

    const { source_character_id, target_character_id, relationship_type, label, weight } = req.body;
    if (!source_character_id || !target_character_id) {
      return res.status(400).json({ error: 'Source and target character IDs are required' });
    }
    if (source_character_id === target_character_id) {
      return res.status(400).json({ error: 'Cannot create relationship with self' });
    }

    // Check unique constraint
    const existing = db.prepare(
      'SELECT id FROM character_relationships WHERE (source_character_id = ? AND target_character_id = ?) OR (source_character_id = ? AND target_character_id = ?)'
    ).get(source_character_id, target_character_id, target_character_id, source_character_id);
    if (existing) {
      return res.status(409).json({ error: 'Relationship already exists' });
    }

    const result = db.prepare(
      'INSERT INTO character_relationships (show_id, source_character_id, target_character_id, relationship_type, label, weight) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(show.id, source_character_id, target_character_id, relationship_type || 'neutral', label || '', weight || 3);

    const rel = db.prepare(`
      SELECT cr.*, c1.name as source_name, c2.name as target_name
      FROM character_relationships cr
      JOIN characters c1 ON cr.source_character_id = c1.id
      JOIN characters c2 ON cr.target_character_id = c2.id
      WHERE cr.id = ?
    `).get(result.lastInsertRowid);
    res.status(201).json(rel);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server Error' });
  }
});

// API: Delete relationship (admin)
router.delete('/api/relationships/:id', requireAdmin, (req, res) => {
  try {
    const db = getDb();
    const rel = db.prepare('SELECT * FROM character_relationships WHERE id = ?').get(req.params.id);
    if (!rel) return res.status(404).json({ error: 'Relationship not found' });
    db.prepare('DELETE FROM character_relationships WHERE id = ?').run(rel.id);
    res.json({ success: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server Error' });
  }
});

export default router;
