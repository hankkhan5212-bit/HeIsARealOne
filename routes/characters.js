import { Router } from 'express';
import { getDb } from '../db/schema.js';
import { requireAdmin } from '../services/auth.js';

const router = Router();

// API: List characters for a show
router.get('/api/shows/:id/characters', (req, res) => {
  try {
    const db = getDb();
    const characters = db.prepare('SELECT * FROM characters WHERE show_id = ? ORDER BY sort_order, id').all(req.params.id);
    res.json(characters);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server Error' });
  }
});

// API: Get single character with comments
router.get('/api/characters/:id', (req, res) => {
  try {
    const db = getDb();
    const character = db.prepare('SELECT * FROM characters WHERE id = ?').get(req.params.id);
    if (!character) return res.status(404).json({ error: 'Character not found' });

    const comments = db.prepare(`
      SELECT c.*, u.display_name FROM comments c
      JOIN users u ON c.user_id = u.id
      WHERE c.character_id = ?
      ORDER BY c.created_at DESC
    `).all(character.id);

    // Get related characters
    const relations = db.prepare(`
      SELECT c.id, c.name, c.color, cr.relationship_type, cr.label
      FROM character_relationships cr
      JOIN characters c ON (cr.target_character_id = c.id OR cr.source_character_id = c.id) AND c.id != ?
      WHERE (cr.source_character_id = ? OR cr.target_character_id = ?) AND cr.show_id = c.show_id
    `).all(character.id, character.id, character.id);

    res.json({ ...character, comments, relations });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server Error' });
  }
});

// API: Create character (admin)
router.post('/api/shows/:id/characters', requireAdmin, (req, res) => {
  try {
    const db = getDb();
    const show = db.prepare('SELECT * FROM shows WHERE id = ?').get(req.params.id);
    if (!show) return res.status(404).json({ error: 'Show not found' });

    const { name, actor_name, actor_image_url, bio, traits, importance, color, type_title } = req.body;
    if (!name) return res.status(400).json({ error: 'Name is required' });

    const traitJson = JSON.stringify(traits || []);
    const result = db.prepare(
      'INSERT INTO characters (show_id, name, actor_name, actor_image_url, bio, traits, importance, color, type_title) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(show.id, name, actor_name || '', actor_image_url || '', bio || '', traitJson, importance || 3, color || '#6366f1', type_title || '');

    const character = db.prepare('SELECT * FROM characters WHERE id = ?').get(result.lastInsertRowid);
    res.status(201).json(character);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server Error' });
  }
});

// API: Update character (admin)
router.put('/api/characters/:id', requireAdmin, (req, res) => {
  try {
    const db = getDb();
    const character = db.prepare('SELECT * FROM characters WHERE id = ?').get(req.params.id);
    if (!character) return res.status(404).json({ error: 'Character not found' });

    const { name, actor_name, actor_image_url, bio, traits, importance, color, type_title } = req.body;
    const traitJson = traits !== undefined ? JSON.stringify(traits) : undefined;

    db.prepare(`UPDATE characters SET
      name = ?, actor_name = ?, actor_image_url = ?, bio = ?,
      traits = COALESCE(?, traits), importance = ?, color = ?, type_title = ?
      WHERE id = ?`).run(
      name || character.name,
      actor_name ?? character.actor_name,
      actor_image_url ?? character.actor_image_url,
      bio ?? character.bio,
      traitJson,
      importance || character.importance,
      color || character.color,
      type_title ?? character.type_title,
      character.id
    );

    const updated = db.prepare('SELECT * FROM characters WHERE id = ?').get(character.id);
    res.json(updated);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server Error' });
  }
});

// API: Delete character (admin)
router.delete('/api/characters/:id', requireAdmin, (req, res) => {
  try {
    const db = getDb();
    const character = db.prepare('SELECT * FROM characters WHERE id = ?').get(req.params.id);
    if (!character) return res.status(404).json({ error: 'Character not found' });
    db.prepare('DELETE FROM characters WHERE id = ?').run(character.id);
    res.json({ success: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server Error' });
  }
});

export default router;
