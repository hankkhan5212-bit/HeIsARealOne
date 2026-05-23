import { Router } from 'express';
import { getDb } from '../db/schema.js';

const router = Router();

// Admin dashboard
router.get('/', (req, res) => {
  try {
    const db = getDb();
    const shows = db.prepare('SELECT s.*, (SELECT COUNT(*) FROM characters WHERE show_id = s.id) as character_count FROM shows s ORDER BY s.created_at DESC').all();
    res.render('admin', { title: '管理后台', shows });
  } catch (err) {
    console.error(err);
    res.status(500).send('Server Error');
  }
});

// Admin show editor page
router.get('/shows/:id', (req, res) => {
  try {
    const db = getDb();
    const show = db.prepare('SELECT * FROM shows WHERE id = ?').get(req.params.id);
    if (!show) return res.status(404).send('Show not found');

    const characters = db.prepare('SELECT * FROM characters WHERE show_id = ? ORDER BY sort_order, id').all(show.id);
    const relationships = db.prepare(`
      SELECT cr.*, c1.name as source_name, c2.name as target_name
      FROM character_relationships cr
      JOIN characters c1 ON cr.source_character_id = c1.id
      JOIN characters c2 ON cr.target_character_id = c2.id
      WHERE cr.show_id = ?
    `).all(show.id);
    const questions = db.prepare('SELECT * FROM personality_questions WHERE show_id = ? ORDER BY sort_order').all(show.id);

    // Fetch options for each question
    const questionsWithOptions = questions.map(q => {
      const options = db.prepare('SELECT * FROM personality_options WHERE question_id = ? ORDER BY sort_order').all(q.id);
      return { ...q, options };
    });

    res.render('admin-show', {
      title: `管理 - ${show.title}`,
      show,
      characters,
      relationships: JSON.stringify(relationships),
      questions: questionsWithOptions
    });
  } catch (err) {
    console.error(err);
    res.status(500).send('Server Error');
  }
});

export default router;
