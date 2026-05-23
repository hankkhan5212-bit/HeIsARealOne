import { Router } from 'express';
import { getDb } from '../db/schema.js';
import { generateCharacters, generateRelationships, generateTestQuestions, polishCharacters } from '../services/ai-service.js';
import { fetchBaikeCharacters } from '../services/baike-service.js';

const router = Router();
const LOG = '[AI-ROUTE]';

function log(step, detail = '') {
  const ts = new Date().toISOString().slice(11, 19);
  console.log(`${LOG} ${ts} ${step}`, detail ? detail : '');
}

// Check if AI is available
function checkAI(req, res, next) {
  if (!process.env.ANTHROPIC_API_KEY) {
    log('CHECK', 'NO_API_KEY');
    return res.status(400).json({
      error: 'AI 功能未配置。请在 .env 文件中设置 ANTHROPIC_API_KEY。'
    });
  }
  next();
}

// Auto-generate characters
router.post('/shows/:id/auto-generate/characters', checkAI, async (req, res) => {
  const showId = req.params.id;
  log('CHAR-START', `showId=${showId} prompt=${req.body?.prompt ? 'yes' : 'no'}`);

  try {
    const db = getDb();
    const show = db.prepare('SELECT * FROM shows WHERE id = ?').get(showId);
    if (!show) {
      log('CHAR-ERR', 'show not found');
      return res.status(404).json({ error: 'Show not found' });
    }
    log('CHAR-SHOW', `title="${show.title}"`);

    const customPrompt = req.body?.prompt || '';
    const chars = await generateCharacters(show, customPrompt);

    if (!chars || chars.length === 0) {
      log('CHAR-ERR', 'AI returned empty list');
      return res.status(500).json({ error: 'AI 未能生成角色，请重试。' });
    }

    log('CHAR-INSERT', `inserting ${chars.length} characters`);
    const insert = db.prepare(
      'INSERT INTO characters (show_id, name, actor_name, actor_image_url, bio, traits, importance, color, type_title) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
    );

    const created = [];
    const insertMany = db.transaction(() => {
      for (const c of chars) {
        const traitJson = JSON.stringify(c.traits || []);
        const result = insert.run(
          show.id, c.name, c.actor_name || '', c.actor_image_url || '',
          c.bio || '', traitJson, c.importance || 3, c.color || '#6366f1', c.type_title || ''
        );
        created.push({ id: Number(result.lastInsertRowid), ...c });
      }
    });

    insertMany();
    log('CHAR-DONE', `inserted=${created.length} names=[${created.map(c => c.name).slice(0, 5).join(', ')}...]`);
    res.json({ created, count: created.length });
  } catch (err) {
    console.error(`${LOG} CHAR-FAIL`, err.message || err);
    if (err.stack) console.error(err.stack.slice(0, 500));
    res.status(500).json({ error: err.message || 'AI 生成角色失败' });
  }
});

// Auto-generate relationships
router.post('/shows/:id/auto-generate/relationships', checkAI, async (req, res) => {
  const showId = req.params.id;
  log('REL-START', `showId=${showId}`);

  try {
    const db = getDb();
    const show = db.prepare('SELECT * FROM shows WHERE id = ?').get(showId);
    if (!show) {
      log('REL-ERR', 'show not found');
      return res.status(404).json({ error: 'Show not found' });
    }

    const characters = db.prepare('SELECT * FROM characters WHERE show_id = ?').all(show.id);
    log('REL-CHARS', `loaded ${characters.length} characters`);

    if (characters.length < 2) {
      log('REL-ERR', `only ${characters.length} characters, need >=2`);
      return res.status(400).json({ error: '至少需要2个角色才能生成关系。请先生成角色。' });
    }

    const customPrompt = req.body?.prompt || '';
    const rels = await generateRelationships(show, characters, customPrompt);

    if (!rels || rels.length === 0) {
      log('REL-ERR', 'AI returned empty list');
      return res.status(500).json({ error: 'AI 未能生成关系，请重试。' });
    }

    log('REL-INSERT', `inserting ${rels.length} relationships`);
    // Validate character IDs exist
    const validIds = new Set(characters.map(c => c.id));
    let skipped = 0;
    let badId = 0;

    const insert = db.prepare(
      'INSERT OR IGNORE INTO character_relationships (show_id, source_character_id, target_character_id, relationship_type, label, weight) VALUES (?, ?, ?, ?, ?, ?)'
    );

    let created = 0;
    const insertMany = db.transaction(() => {
      for (const r of rels) {
        // Validate IDs
        if (!validIds.has(r.source_character_id) || !validIds.has(r.target_character_id)) {
          badId++;
          log('REL-BAD-ID', `src=${r.source_character_id} tgt=${r.target_character_id} (valid_ids: ${[...validIds].join(',')})`);
          continue;
        }
        const result = insert.run(
          show.id, r.source_character_id, r.target_character_id,
          r.relationship_type || 'neutral', r.label || '', r.weight || 3
        );
        if (result.changes > 0) {
          created++;
        } else {
          skipped++;
          log('REL-DUP', `src=${r.source_character_id} tgt=${r.target_character_id}`);
        }
      }
    });

    insertMany();
    log('REL-DONE', `inserted=${created} skipped=${skipped} badId=${badId} total=${rels.length}`);
    res.json({ created, skipped, badId, total: rels.length });
  } catch (err) {
    console.error(`${LOG} REL-FAIL`, err.message || err);
    if (err.stack) console.error(err.stack.slice(0, 500));
    res.status(500).json({ error: err.message || 'AI 生成关系失败' });
  }
});

// Auto-generate test questions
router.post('/shows/:id/auto-generate/test', checkAI, async (req, res) => {
  const showId = req.params.id;
  log('TEST-START', `showId=${showId}`);

  try {
    const db = getDb();
    const show = db.prepare('SELECT * FROM shows WHERE id = ?').get(showId);
    if (!show) {
      log('TEST-ERR', 'show not found');
      return res.status(404).json({ error: 'Show not found' });
    }

    const characters = db.prepare('SELECT * FROM characters WHERE show_id = ?').all(show.id);
    log('TEST-CHARS', `loaded ${characters.length} characters`);

    if (characters.length < 2) {
      log('TEST-ERR', `only ${characters.length} characters`);
      return res.status(400).json({ error: '至少需要2个角色才能生成测试题。请先生成角色。' });
    }

    const customPrompt = req.body?.prompt || '';
    const questions = await generateTestQuestions(show, characters, customPrompt);

    if (!questions || questions.length === 0) {
      log('TEST-ERR', 'AI returned empty questions');
      return res.status(500).json({ error: 'AI 未能生成测试题，请重试。' });
    }

    log('TEST-INSERT', `inserting ${questions.length} questions`);

    const nameToId = {};
    for (const c of characters) {
      nameToId[c.name] = c.id;
    }
    log('TEST-NAMEMAP', `mapped ${Object.keys(nameToId).length} names keys=[${Object.keys(nameToId).slice(0, 3).join(', ')}...]`);

    // Check question format
    let fmtErrors = 0;
    let scoreLookupMiss = 0;

    const insertQ = db.prepare('INSERT INTO personality_questions (show_id, question_text, sort_order) VALUES (?, ?, ?)');
    const insertO = db.prepare('INSERT INTO personality_options (question_id, option_text, sort_order) VALUES (?, ?, ?)');
    const insertM = db.prepare('INSERT OR IGNORE INTO personality_option_mappings (option_id, character_id, score) VALUES (?, ?, ?)');

    let qCount = 0;
    let oCount = 0;
    let mCount = 0;

    const insertAll = db.transaction(() => {
      for (let i = 0; i < questions.length; i++) {
        const q = questions[i];
        if (!q.text || !q.options) {
          fmtErrors++;
          log('TEST-FMT', `question ${i} missing text or options keys=${Object.keys(q).join(',')}`);
          continue;
        }
        const qResult = insertQ.run(show.id, q.text, i);
        const questionId = Number(qResult.lastInsertRowid);
        qCount++;

        for (let j = 0; j < q.options.length; j++) {
          const opt = q.options[j];
          if (!opt.text || !opt.scores) {
            log('TEST-OPT-FMT', `q${i} opt${j} missing text or scores keys=${Object.keys(opt).join(',')}`);
            continue;
          }
          const oResult = insertO.run(questionId, opt.text, j);
          const optionId = Number(oResult.lastInsertRowid);
          oCount++;

          for (const [charName, score] of Object.entries(opt.scores)) {
            const charId = nameToId[charName];
            if (charId) {
              insertM.run(optionId, charId, score);
              mCount++;
            } else {
              scoreLookupMiss++;
              log('TEST-BAD-NAME', `"${charName}" not found in name map`);
            }
          }
        }
      }
    });

    insertAll();
    log('TEST-DONE', `q=${qCount} o=${oCount} m=${mCount} fmtErrors=${fmtErrors} nameMiss=${scoreLookupMiss}`);
    res.json({
      created: qCount,
      totalOptions: qCount > 0 ? questions.reduce((sum, q) => sum + (q.options?.length || 0), 0) : 0,
      scoreMappings: mCount,
      warnings: { fmtErrors, nameMiss: scoreLookupMiss }
    });
  } catch (err) {
    console.error(`${LOG} TEST-FAIL`, err.message || err);
    if (err.stack) console.error(err.stack.slice(0, 500));
    res.status(500).json({ error: err.message || 'AI 生成测试题失败' });
  }
});

// Import characters from Baidu Baike Star Map
router.post('/shows/:id/import/baike', async (req, res) => {
  const showId = req.params.id;
  const { lemmaId, encodeRelId } = req.body;
  log('BAIKE-START', `showId=${showId} lemmaId=${lemmaId} encodeRelId=${encodeRelId}`);

  if (!lemmaId || !encodeRelId) {
    return res.status(400).json({ error: '请输入完整的百科星图 URL（需包含 lemmaId 和 nodeId）' });
  }

  try {
    const db = getDb();
    const show = db.prepare('SELECT * FROM shows WHERE id = ?').get(showId);
    if (!show) return res.status(404).json({ error: 'Show not found' });

    // Fetch from Baidu Baike
    const chars = await fetchBaikeCharacters(parseInt(lemmaId), encodeRelId, 60);

    if (!chars || chars.length === 0) {
      return res.status(500).json({ error: '未能从百度百科获取角色数据，请检查词条 ID 是否正确' });
    }

    // Insert characters
    const insert = db.prepare(
      'INSERT INTO characters (show_id, name, actor_name, actor_image_url, bio, traits, importance, color, type_title) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
    );

    const created = [];
    const insertMany = db.transaction(() => {
      for (const c of chars) {
        const traitJson = JSON.stringify(c.traits || []);
        const result = insert.run(
          show.id, c.name, c.actor_name, c.actor_image_url,
          c.bio, traitJson, c.importance, c.color, c.type_title
        );
        created.push({ id: Number(result.lastInsertRowid), ...c });
      }
    });

    insertMany();
    log('BAIKE-DONE', `imported ${created.length} characters`);

    // Also save lemmaId to show record for future use
    db.prepare('UPDATE shows SET description = COALESCE(description, \'\') WHERE id = ?').run(show.id);

    res.json({
      source: 'baike',
      created: created.slice(0, 5).map(c => ({ name: c.name, actor: c.actor_name, hasImage: !!c.actor_image_url })),
      count: created.length
    });
  } catch (err) {
    console.error(`${LOG} BAIKE-FAIL`, err.message);
    if (err.stack) console.error(err.stack.slice(0, 500));
    res.status(500).json({ error: err.message || '百度百科导入失败' });
  }
});

// Clear all characters for a show
router.post('/shows/:id/clear/characters', async (req, res) => {
  const showId = req.params.id;
  log('CLEAR-CHAR', `showId=${showId}`);
  try {
    const db = getDb();
    const result = db.prepare('DELETE FROM characters WHERE show_id = ?').run(showId);
    log('CLEAR-CHAR-DONE', `deleted=${result.changes}`);
    res.json({ deleted: result.changes });
  } catch (err) {
    console.error(`${LOG} CLEAR-CHAR-FAIL`, err.message);
    res.status(500).json({ error: '清空角色失败' });
  }
});

// Clear all relationships for a show
router.post('/shows/:id/clear/relationships', async (req, res) => {
  const showId = req.params.id;
  log('CLEAR-REL', `showId=${showId}`);
  try {
    const db = getDb();
    const result = db.prepare('DELETE FROM character_relationships WHERE show_id = ?').run(showId);
    log('CLEAR-REL-DONE', `deleted=${result.changes}`);
    res.json({ deleted: result.changes });
  } catch (err) {
    console.error(`${LOG} CLEAR-REL-FAIL`, err.message);
    res.status(500).json({ error: '清空关系失败' });
  }
});

// Clear all test questions for a show
router.post('/shows/:id/clear/test', async (req, res) => {
  const showId = req.params.id;
  log('CLEAR-TEST', `showId=${showId}`);
  try {
    const db = getDb();
    const result = db.prepare('DELETE FROM personality_questions WHERE show_id = ?').run(showId);
    log('CLEAR-TEST-DONE', `deleted=${result.changes} questions`);
    res.json({ deleted: result.changes });
  } catch (err) {
    console.error(`${LOG} CLEAR-TEST-FAIL`, err.message);
    res.status(500).json({ error: '清空测试题失败' });
  }
});

// One-click full import: baike import → AI polish → write characters → generate relationships → generate test questions
router.post('/shows/:id/import-full', async (req, res) => {
  const showId = req.params.id;
  const { lemmaId, encodeRelId } = req.body;
  log('FULL-START', `showId=${showId} lemmaId=${lemmaId} encodeRelId=${encodeRelId}`);

  if (!lemmaId || !encodeRelId) {
    return res.status(400).json({ error: '请输入完整的百科星图 URL（需包含 lemmaId 和 nodeId）' });
  }

  const result = {
    characters: null,
    relationships: null,
    testQuestions: null,
    errors: []
  };

  let polishedChars = [];
  let dbCharIds = [];

  try {
    const db = getDb();
    const show = db.prepare('SELECT * FROM shows WHERE id = ?').get(showId);
    if (!show) {
      log('FULL-ERR', 'show not found');
      return res.status(404).json({ error: 'Show not found' });
    }
    log('FULL-SHOW', `title="${show.title}"`);

    // Step 1: Fetch from Baidu Baike
    log('FULL-STEP1', 'importing from baike');
    try {
      const chars = await fetchBaikeCharacters(parseInt(lemmaId), encodeRelId, 60);
      if (!chars || chars.length === 0) {
        result.errors.push({ step: 'import', message: '未能从百度百科获取角色数据' });
      } else {
        log('FULL-STEP1-DONE', `imported ${chars.length} characters`);

        // Step 2: AI polish
        log('FULL-STEP2', 'polishing characters with AI');
        try {
          polishedChars = await polishCharacters(show, chars);
          log('FULL-STEP2-DONE', `polished ${polishedChars.length} characters`);
        } catch (err) {
          log('FULL-STEP2-FAIL', err.message);
          result.errors.push({ step: 'polish', message: 'AI 润色失败: ' + err.message });
          polishedChars = chars; // Use unpolished chars
        }

        // Step 3: Clear old characters and insert polished ones
        log('FULL-STEP3', 'clearing old data and inserting characters');
        try {
          db.prepare('DELETE FROM characters WHERE show_id = ?').run(show.id);

          const insert = db.prepare(
            'INSERT INTO characters (show_id, name, actor_name, actor_image_url, bio, traits, importance, color, type_title) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
          );

          const insertMany = db.transaction(() => {
            for (const c of polishedChars) {
              const traitJson = JSON.stringify(c.traits || []);
              const r = insert.run(
                show.id, c.name, c.actor_name || '', c.actor_image_url || '',
                c.bio || '', traitJson, c.importance || 3, c.color || '#6366f1', c.type_title || ''
              );
              dbCharIds.push(Number(r.lastInsertRowid));
            }
          });

          insertMany();
          result.characters = { count: polishedChars.length };
          log('FULL-STEP3-DONE', `inserted ${polishedChars.length} characters`);
        } catch (err) {
          log('FULL-STEP3-FAIL', err.message);
          result.errors.push({ step: 'save', message: '写入角色失败: ' + err.message });
        }
      }
    } catch (err) {
      log('FULL-STEP1-FAIL', err.message);
      result.errors.push({ step: 'import', message: '百科导入失败: ' + err.message });
    }

    // Step 4: Generate relationships (requires characters in DB)
    if (polishedChars.length >= 2) {
      log('FULL-STEP4', 'generating relationships');
      try {
        const characters = db.prepare('SELECT * FROM characters WHERE show_id = ?').all(show.id);
        log('FULL-STEP4-CHARS', `loaded ${characters.length} characters from DB`);

        const rels = await generateRelationships(show, characters);

        if (rels && rels.length > 0) {
          // Clear old relationships
          db.prepare('DELETE FROM character_relationships WHERE show_id = ?').run(show.id);

          const validIds = new Set(characters.map(c => c.id));
          const insert = db.prepare(
            'INSERT OR IGNORE INTO character_relationships (show_id, source_character_id, target_character_id, relationship_type, label, weight) VALUES (?, ?, ?, ?, ?, ?)'
          );

          let created = 0;
          const insertMany = db.transaction(() => {
            for (const r of rels) {
              if (!validIds.has(r.source_character_id) || !validIds.has(r.target_character_id)) continue;
              const rr = insert.run(
                show.id, r.source_character_id, r.target_character_id,
                r.relationship_type || 'neutral', r.label || '', r.weight || 3
              );
              if (rr.changes > 0) created++;
            }
          });

          insertMany();
          result.relationships = { created, total: rels.length };
          log('FULL-STEP4-DONE', `relationships created=${created}/${rels.length}`);
        } else {
          result.errors.push({ step: 'relationships', message: 'AI 未返回关系数据' });
        }
      } catch (err) {
        log('FULL-STEP4-FAIL', err.message);
        result.errors.push({ step: 'relationships', message: 'AI 生成关系失败: ' + err.message });
      }
    } else {
      log('FULL-STEP4-SKIP', 'not enough characters for relationships');
    }

    // Step 5: Generate test questions
    if (polishedChars.length >= 2) {
      log('FULL-STEP5', 'generating test questions');
      try {
        const characters = db.prepare('SELECT * FROM characters WHERE show_id = ?').all(show.id);
        const questions = await generateTestQuestions(show, characters);

        if (questions && questions.length > 0) {
          // Clear old test data
          db.prepare('DELETE FROM personality_questions WHERE show_id = ?').run(show.id);

          const nameToId = {};
          for (const c of characters) {
            nameToId[c.name] = c.id;
          }

          const insertQ = db.prepare('INSERT INTO personality_questions (show_id, question_text, sort_order) VALUES (?, ?, ?)');
          const insertO = db.prepare('INSERT INTO personality_options (question_id, option_text, sort_order) VALUES (?, ?, ?)');
          const insertM = db.prepare('INSERT OR IGNORE INTO personality_option_mappings (option_id, character_id, score) VALUES (?, ?, ?)');

          let qCount = 0, oCount = 0, mCount = 0;

          const insertAll = db.transaction(() => {
            for (let i = 0; i < questions.length; i++) {
              const q = questions[i];
              if (!q.text || !q.options) continue;
              const qResult = insertQ.run(show.id, q.text, i);
              const questionId = Number(qResult.lastInsertRowid);
              qCount++;

              for (let j = 0; j < q.options.length; j++) {
                const opt = q.options[j];
                if (!opt.text || !opt.scores) continue;
                const oResult = insertO.run(questionId, opt.text, j);
                const optionId = Number(oResult.lastInsertRowid);
                oCount++;

                for (const [charName, score] of Object.entries(opt.scores)) {
                  const charId = nameToId[charName];
                  if (charId) {
                    insertM.run(optionId, charId, score);
                    mCount++;
                  }
                }
              }
            }
          });

          insertAll();
          result.testQuestions = { questions: qCount, options: oCount, scoreMappings: mCount };
          log('FULL-STEP5-DONE', `q=${qCount} o=${oCount} m=${mCount}`);
        } else {
          result.errors.push({ step: 'test', message: 'AI 未返回测试题数据' });
        }
      } catch (err) {
        log('FULL-STEP5-FAIL', err.message);
        result.errors.push({ step: 'test', message: 'AI 生成测试题失败: ' + err.message });
      }
    } else {
      log('FULL-STEP5-SKIP', 'not enough characters for test questions');
    }

    log('FULL-DONE', `chars=${result.characters?.count || 0} rels=${result.relationships?.created || 0} testQ=${result.testQuestions?.questions || 0} errors=${result.errors.length}`);
    res.json(result);
  } catch (err) {
    log('FULL-FATAL', err.message);
    if (err.stack) console.error(err.stack.slice(0, 500));
    res.status(500).json({ error: err.message || '一键导入失败', ...result });
  }
});

export default router;
