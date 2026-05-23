import { Router } from 'express';
import { getDb } from '../db/schema.js';

const router = Router();

// Test page
router.get('/shows/:id/test', (req, res) => {
  try {
    const db = getDb();
    const show = db.prepare('SELECT * FROM shows WHERE id = ?').get(req.params.id);
    if (!show) return res.status(404).send('Show not found');

    const questions = db.prepare('SELECT * FROM personality_questions WHERE show_id = ? ORDER BY sort_order').all(show.id);
    const questionsWithOptions = questions.map(q => {
      const options = db.prepare('SELECT * FROM personality_options WHERE question_id = ? ORDER BY sort_order').all(q.id);
      return { ...q, options };
    });

    res.render('test', { title: `${show.title} - 性格测试`, show, questions: JSON.stringify(questionsWithOptions) });
  } catch (err) {
    console.error(err);
    res.status(500).send('Server Error');
  }
});

// Result page
router.get('/shows/:id/result/:sessionId', (req, res) => {
  try {
    const db = getDb();
    const show = db.prepare('SELECT * FROM shows WHERE id = ?').get(req.params.id);
    if (!show) return res.status(404).send('Show not found');

    const session = db.prepare('SELECT * FROM test_sessions WHERE id = ? AND show_id = ?').get(req.params.sessionId, show.id);
    if (!session) return res.status(404).send('Test session not found');

    const resultCharacter = session.result_character_id
      ? db.prepare('SELECT * FROM characters WHERE id = ?').get(session.result_character_id)
      : null;

    const scores = JSON.parse(session.scores_json || '{}');
    const characterScores = [];
    for (const [charId, score] of Object.entries(scores)) {
      const character = db.prepare('SELECT * FROM characters WHERE id = ?').get(charId);
      if (character) {
        characterScores.push({ ...character, score });
      }
    }
    characterScores.sort((a, b) => b.score - a.score);

    res.render('result', {
      title: `${show.title} - 测试结果`,
      show,
      resultCharacter,
      scores: JSON.stringify(characterScores),
      sessionId: session.id
    });
  } catch (err) {
    console.error(err);
    res.status(500).send('Server Error');
  }
});

// API: Get test questions (without score mappings)
router.get('/api/shows/:id/test/questions', (req, res) => {
  try {
    const db = getDb();
    const show = db.prepare('SELECT * FROM shows WHERE id = ?').get(req.params.id);
    if (!show) return res.status(404).json({ error: 'Show not found' });

    const questions = db.prepare('SELECT * FROM personality_questions WHERE show_id = ? ORDER BY sort_order').all(show.id);
    const questionsWithOptions = questions.map(q => {
      const options = db.prepare('SELECT * FROM personality_options WHERE question_id = ? ORDER BY sort_order').all(q.id);
      return { ...q, options };
    });

    res.json(questionsWithOptions);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server Error' });
  }
});

// API: Submit test answers
router.post('/api/shows/:id/test/submit', (req, res) => {
  try {
    const db = getDb();
    const show = db.prepare('SELECT * FROM shows WHERE id = ?').get(req.params.id);
    if (!show) return res.status(404).json({ error: 'Show not found' });

    const { sessionId, answers } = req.body;
    if (!sessionId || !answers || !answers.length) {
      return res.status(400).json({ error: 'Session ID and answers are required' });
    }

    // Calculate scores
    const scores = {};
    for (const answer of answers) {
      const option = db.prepare('SELECT * FROM personality_options WHERE id = ? AND question_id = ?').get(answer.optionId, answer.questionId);
      if (!option) continue;

      const mappings = db.prepare('SELECT * FROM personality_option_mappings WHERE option_id = ?').all(option.id);
      for (const mapping of mappings) {
        scores[mapping.character_id] = (scores[mapping.character_id] || 0) + mapping.score;
      }
    }

    // Find top character
    let topCharacterId = null;
    let topScore = 0;
    let totalScore = 0;
    for (const [charId, score] of Object.entries(scores)) {
      totalScore += score;
      if (score > topScore) {
        topScore = score;
        topCharacterId = charId;
      }
    }

    const matchPercent = totalScore > 0 ? Math.round((topScore / totalScore) * 100) : 0;

    // Store session
    db.prepare(`INSERT INTO test_sessions (id, show_id, answers_json, scores_json, result_character_id)
      VALUES (?, ?, ?, ?, ?)`).run(sessionId, show.id, JSON.stringify(answers), JSON.stringify(scores), topCharacterId);

    const resultCharacter = topCharacterId ? db.prepare('SELECT * FROM characters WHERE id = ?').get(topCharacterId) : null;

    // Build detailed scores
    const characterScores = [];
    for (const [charId, score] of Object.entries(scores)) {
      const character = db.prepare('SELECT * FROM characters WHERE id = ?').get(charId);
      if (character) {
        characterScores.push({ ...character, score, percent: Math.round((score / totalScore) * 100) });
      }
    }
    characterScores.sort((a, b) => b.score - a.score);

    res.json({
      sessionId,
      resultCharacter,
      matchPercent,
      scores: characterScores
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server Error' });
  }
});

// API: Get test result
router.get('/api/shows/:id/test/result/:sessionId', (req, res) => {
  try {
    const db = getDb();
    const session = db.prepare('SELECT * FROM test_sessions WHERE id = ?').get(req.params.sessionId);
    if (!session) return res.status(404).json({ error: 'Session not found' });

    const resultCharacter = session.result_character_id
      ? db.prepare('SELECT * FROM characters WHERE id = ?').get(session.result_character_id)
      : null;

    const scores = JSON.parse(session.scores_json || '{}');
    const characterScores = [];
    let totalScore = 0;
    for (const [charId, score] of Object.entries(scores)) {
      totalScore += score;
    }
    for (const [charId, score] of Object.entries(scores)) {
      const character = db.prepare('SELECT * FROM characters WHERE id = ?').get(charId);
      if (character) {
        characterScores.push({ ...character, score, percent: totalScore > 0 ? Math.round((score / totalScore) * 100) : 0 });
      }
    }
    characterScores.sort((a, b) => b.score - a.score);

    res.json({ sessionId: session.id, resultCharacter, scores: characterScores });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server Error' });
  }
});

export default router;
