// Tab switching
document.querySelectorAll('.tab-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
    btn.classList.add('active');
    document.getElementById(btn.dataset.tab).classList.add('active');
  });
});

// ---- Characters ----
function showCharForm() {
  document.getElementById('char-form-card').style.display = '';
  document.getElementById('char-form-title').textContent = '添加角色';
  document.getElementById('char-form').reset();
  document.getElementById('char-form').char_id.value = '';
}

function hideCharForm() {
  document.getElementById('char-form-card').style.display = 'none';
}

function editChar(id) {
  const row = document.querySelector(`tr[data-char]`);
  let charData = null;
  // Find row with matching id
  document.querySelectorAll('#char-table-body tr[data-char]').forEach(row => {
    const data = JSON.parse(row.dataset.char);
    if (data.id == id) charData = data;
  });

  if (!charData) return;

  document.getElementById('char-form-card').style.display = '';
  document.getElementById('char-form-title').textContent = '编辑角色';
  const form = document.getElementById('char-form');
  form.char_id.value = charData.id;
  form.name.value = charData.name;
  form.actor_name.value = charData.actor_name || '';
  form.actor_image_url.value = charData.actor_image_url || '';
  form.type_title.value = charData.type_title || '';
  form.bio.value = charData.bio || '';
  let traits = [];
  try { traits = JSON.parse(charData.traits || '[]'); } catch(e) {}
  form.traits.value = traits.join(', ');
  form.importance.value = charData.importance;
  form.color.value = charData.color;

  form.scrollIntoView({ behavior: 'smooth' });
}

async function deleteChar(id, name) {
  if (!confirm(`确定删除角色 "${name}" 吗？`)) return;
  try {
    const res = await fetch('/api/characters/' + id, { method: 'DELETE' });
    if (res.ok) window.location.reload();
    else alert('删除失败');
  } catch(err) { alert('网络错误'); }
}

document.getElementById('char-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.target;
  const charId = form.char_id.value;
  const traits = form.traits.value.split(',').map(t => t.trim()).filter(Boolean);

  const data = {
    name: form.name.value,
    actor_name: form.actor_name.value,
    actor_image_url: form.actor_image_url.value,
    bio: form.bio.value,
    traits: traits,
    importance: parseInt(form.importance.value),
    color: form.color.value,
    type_title: form.type_title.value
  };

  try {
    let res;
    if (charId) {
      res = await fetch('/api/characters/' + charId, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data)
      });
    } else {
      res = await fetch('/api/shows/' + window.SHOW_ID + '/characters', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data)
      });
    }

    if (res.ok) {
      window.location.reload();
    } else {
      const err = await res.json();
      alert('保存失败: ' + err.error);
    }
  } catch(err) { alert('网络错误'); }
});

// ---- Relationships ----
function showRelForm() {
  document.getElementById('rel-form-card').style.display = '';
  document.getElementById('rel-form').reset();
}

function hideRelForm() {
  document.getElementById('rel-form-card').style.display = 'none';
}

document.getElementById('rel-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.target;
  const data = {
    source_character_id: parseInt(form.source_character_id.value),
    target_character_id: parseInt(form.target_character_id.value),
    relationship_type: form.relationship_type.value,
    label: form.label.value,
    weight: parseInt(form.weight.value)
  };

  try {
    const res = await fetch('/api/shows/' + window.SHOW_ID + '/relationships', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    if (res.ok) {
      window.location.reload();
    } else {
      const err = await res.json();
      alert('保存失败: ' + err.error);
    }
  } catch(err) { alert('网络错误'); }
});

async function deleteRel(id) {
  if (!confirm('确定删除此关系？')) return;
  try {
    const res = await fetch('/api/relationships/' + id, { method: 'DELETE' });
    if (res.ok) window.location.reload();
    else alert('删除失败');
  } catch(err) { alert('网络错误'); }
}

// Render relationships table
(function() {
  if (typeof relData === 'undefined') return;
  const tbody = document.getElementById('rel-table-body');
  if (!tbody) return;
  if (relData.length === 0) {
    tbody.innerHTML = '<tr><td colspan="6" class="text-center text-muted">还没有关系，手动添加或用 AI 生成</td></tr>';
  } else {
    tbody.innerHTML = relData.map(r => `
      <tr>
        <td><strong>${escapeHtml(r.source_name)}</strong></td>
        <td><span class="badge" style="background:#f1f5f9">${relTypeLabel(r.relationship_type)}</span></td>
        <td><strong>${escapeHtml(r.target_name)}</strong></td>
        <td>${escapeHtml(r.label || '')}</td>
        <td>${r.weight}</td>
        <td><button class="btn btn-sm btn-danger" onclick="deleteRel(${r.id})">删除</button></td>
      </tr>
    `).join('');
  }
})();

function relTypeLabel(type) {
  const map = { friend: '朋友', enemy: '敌人', family: '家人', romantic: '爱情', rival: '对手', mentor: '导师', neutral: '其他' };
  return map[type] || type;
}

// ---- Show Info Update ----
document.getElementById('update-show-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.target;
  try {
    const res = await fetch('/api/shows/' + window.SHOW_ID, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: form.title.value,
        type: form.type.value,
        description: form.description.value,
        image_url: form.image_url.value
      })
    });
    if (res.ok) alert('保存成功');
    else alert('保存失败');
  } catch(err) { alert('网络错误'); }
});

// ---- AI Auto Generation ----
let aiGenType = null;

function autoGenerate(type) {
  aiGenType = type;
  const titles = { characters: 'AI 生成角色', relationships: 'AI 生成关系', test: 'AI 生成测试题' };
  const descs = {
    characters: '输入额外的提示词来指导 AI 生成角色，比如指定角色数量、强调某些类型的人物等。',
    relationships: '输入额外的提示词来指导 AI 生成关系，比如指定关系类型、连接密度等。',
    test: '输入额外的提示词来指导 AI 生成测试题，比如指定题目风格、幽默程度等。'
  };
  document.getElementById('ai-prompt-title').textContent = titles[type];
  document.getElementById('ai-prompt-desc').textContent = descs[type];
  document.getElementById('ai-prompt-input').value = '';
  document.getElementById('ai-prompt-overlay').classList.add('active');
  document.getElementById('ai-prompt-input').focus();
}

function closeAiPrompt() {
  document.getElementById('ai-prompt-overlay').classList.remove('active');
  aiGenType = null;
}

document.getElementById('ai-prompt-confirm').addEventListener('click', async () => {
  const prompt = document.getElementById('ai-prompt-input').value.trim();
  const genType = aiGenType; // capture before closeAiPrompt sets it to null
  closeAiPrompt();
  await doGenerate(genType, prompt);
});

// Close AI prompt on backdrop click
document.getElementById('ai-prompt-overlay').addEventListener('click', function(e) {
  if (e.target === this) closeAiPrompt();
});

async function doGenerate(type, customPrompt) {
  const labels = { characters: '角色', relationships: '关系', test: '测试题' };
  const btn = document.getElementById('btn-gen-' + (type === 'test' ? 'test' : type === 'characters' ? 'chars' : 'rels'));
  const spinner = btn.querySelector('.spinner');
  btn.disabled = true;
  spinner.style.display = '';
  btn.textContent = ' 生成中...（可能需要30-60秒）';

  // 120 second timeout for AI generation
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 120000);

  try {
    const res = await fetch(`/api/admin/shows/${window.SHOW_ID}/auto-generate/${type}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: customPrompt || '' }),
      signal: controller.signal
    });
    clearTimeout(timeoutId);

    if (res.ok) {
      window.location.reload();
    } else {
      const err = await res.json();
      alert('生成失败: ' + (err.error || '未知错误'));
    }
  } catch(err) {
    clearTimeout(timeoutId);
    if (err.name === 'AbortError') {
      alert('AI 生成超时（120秒），请减少提示词要求后重试');
    } else {
      alert('网络错误: ' + (err.message || 'AI 服务响应异常，请检查网络后重试'));
    }
  } finally {
    btn.disabled = false;
    spinner.style.display = 'none';
    const labelText = { characters: 'AI 生成角色', relationships: 'AI 生成关系', test: 'AI 生成测试题' };
    btn.childNodes.forEach(node => {
      if (node.nodeType === 3) node.textContent = ' ' + labelText[type];
    });
  }
}

async function importFromBaike() {
  const rawUrl = document.getElementById('baike-url').value.trim();
  if (!rawUrl) {
    alert('请粘贴百度百科星图页面的完整URL\n\n在百度百科搜索影视剧 → 点击"星图"标签 → 复制浏览器地址栏URL');
    return;
  }

  // Parse lemmaId and nodeId (encodeRelId) from URL
  const urlObj = new URL(rawUrl);
  const lemmaId = urlObj.searchParams.get('lemmaId');
  const nodeId = urlObj.searchParams.get('nodeId') || urlObj.searchParams.get('encodeRelId');

  if (!lemmaId) {
    alert('URL 中未找到 lemmaId 参数，请确认复制的是星图页面的完整URL\n\n示例: https://baike.baidu.com/starmap/view?lemmaId=55468282&nodeId=ab7fe126055b28ec10029306');
    return;
  }
  if (!nodeId) {
    alert('URL 中未找到 nodeId 参数，请确认复制的是星图页面的完整URL');
    return;
  }

  if (!confirm(`确认从百度百科导入角色数据？\n\n词条ID: ${lemmaId}\n这将获取百度百科官方整理的准确角色信息。`)) return;

  const btn = document.getElementById('btn-import-baike');
  btn.disabled = true;
  btn.textContent = '导入中...';

  try {
    const res = await fetch(`/api/admin/shows/${window.SHOW_ID}/import/baike`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ lemmaId: parseInt(lemmaId), encodeRelId: nodeId })
    });
    if (res.ok) {
      const data = await res.json();
      alert(`导入成功！共导入 ${data.count} 个角色\n\n前5个：\n${data.created.map(c => `- ${c.name} (${c.actor}) ${c.hasImage ? '有图' : ''}`).join('\n')}`);
      window.location.reload();
    } else {
      const err = await res.json();
      alert('导入失败: ' + err.error);
    }
  } catch(err) {
    alert('网络错误: ' + err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = '从百度百科导入角色';
  }
}

async function clearData(type) {
  const labels = { characters: '角色', relationships: '关系', test: '测试题' };
  if (!confirm(`确定清空所有${labels[type]}？此操作不可恢复。`)) return;

  try {
    const res = await fetch(`/api/admin/shows/${window.SHOW_ID}/clear/${type}`, { method: 'POST' });
    if (res.ok) {
      window.location.reload();
    } else {
      const err = await res.json();
      alert('清空失败: ' + err.error);
    }
  } catch(err) { alert('网络错误'); }
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

// ============ One-click Full Import Flow ============

async function importFullFlow() {
  const rawUrl = document.getElementById('baike-url').value.trim();
  if (!rawUrl) {
    alert('请粘贴百度百科星图页面的完整URL\n\n在百度百科搜索影视剧 → 点击"星图"标签 → 复制浏览器地址栏URL');
    return;
  }

  // Parse lemmaId and nodeId from URL
  let lemmaId, nodeId;
  try {
    const urlObj = new URL(rawUrl);
    lemmaId = urlObj.searchParams.get('lemmaId');
    nodeId = urlObj.searchParams.get('nodeId') || urlObj.searchParams.get('encodeRelId');
  } catch (e) {
    alert('URL 格式不正确，请检查后重试');
    return;
  }

  if (!lemmaId) {
    alert('URL 中未找到 lemmaId 参数。\n\n示例: https://baike.baidu.com/starmap/view?lemmaId=55468282&nodeId=ab7fe126055b28ec10029306');
    return;
  }
  if (!nodeId) {
    alert('URL 中未找到 nodeId 参数。');
    return;
  }

  if (!confirm('一键导入全部流程（约需 2-5 分钟）：\n\n1. 从百度百科导入角色\n2. AI 润色角色标签/称号/简介\n3. AI 生成角色关系网\n4. AI 生成性格测试题\n\n当前角色、关系和测试题将被覆盖。确认开始？')) return;

  // Show progress dialog
  showImportProgress();

  // Disable the button
  const btn = document.getElementById('btn-import-full');
  btn.disabled = true;
  btn.textContent = '导入中...';

  // Reset all steps
  ['import', 'polish', 'relationships', 'test'].forEach(id => {
    const step = document.getElementById('step-' + id);
    step.classList.remove('active', 'done', 'failed');
    step.querySelector('.step-icon').textContent = step.querySelector('.step-icon').textContent; // keep number
  });

  // Reset errors and result
  document.getElementById('import-errors').classList.remove('has-errors');
  document.getElementById('import-errors-list').innerHTML = '';
  document.getElementById('import-result').classList.remove('has-result');
  document.getElementById('import-result-stats').innerHTML = '';

  // Step 1: import
  setStepActive('import');

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 300000); // 5 min timeout

  try {
    const res = await fetch(`/api/admin/shows/${window.SHOW_ID}/import-full`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ lemmaId: parseInt(lemmaId), encodeRelId: nodeId }),
      signal: controller.signal
    });
    clearTimeout(timeoutId);

    if (!res.ok) {
      const err = await res.json();
      setStepFailed('import');
      showImportErrors(['请求失败: ' + (err.error || '未知错误')]);
      enableImportButton();
      return;
    }

    const result = await res.json();

    // Update step statuses based on result
    // Step 1: import
    const importErr = result.errors.find(e => e.step === 'import');
    if (result.characters && result.characters.count > 0) {
      setStepDone('import', `已导入 ${result.characters.count} 个角色`);
    } else if (importErr) {
      setStepFailed('import');
    }

    // Step 2: polish — done if import succeeded (polish runs inline)
    const polishErr = result.errors.find(e => e.step === 'polish');
    if (polishErr) {
      setStepFailed('polish');
    } else if (result.characters && result.characters.count > 0) {
      setStepDone('polish', '已润色');
    } else {
      setStepDone('polish', '跳过');
    }

    // Step 3: relationships
    const relErr = result.errors.find(e => e.step === 'relationships');
    if (result.relationships && result.relationships.created > 0) {
      setStepDone('relationships', `已生成 ${result.relationships.created} 条关系`);
    } else if (relErr) {
      setStepFailed('relationships');
    } else if (result.characters && result.characters.count < 2) {
      setStepDone('relationships', '角色不足，跳过');
    }

    // Step 4: test questions
    const testErr = result.errors.find(e => e.step === 'test');
    if (result.testQuestions && result.testQuestions.questions > 0) {
      setStepDone('test', `已生成 ${result.testQuestions.questions} 道测试题`);
    } else if (testErr) {
      setStepFailed('test');
    } else if (result.characters && result.characters.count < 2) {
      setStepDone('test', '角色不足，跳过');
    }

    // Show errors if any
    if (result.errors.length > 0) {
      showImportErrors(result.errors.map(e => `[${e.step}] ${e.message}`));
    }

    // Show result summary
    showImportResult(result);

    // Auto-refresh after 2 seconds if success
    const hasFailures = result.errors.some(e => e.step === 'import');
    if (!hasFailures && result.characters && result.characters.count > 0) {
      setTimeout(() => {
        window.location.reload();
      }, 2000);
    } else {
      enableImportButton();
    }

  } catch (err) {
    clearTimeout(timeoutId);
    if (err.name === 'AbortError') {
      setStepFailed('import');
      showImportErrors(['请求超时（5分钟），请检查网络后重试']);
    } else {
      setStepFailed('import');
      showImportErrors(['网络错误: ' + (err.message || '未知错误')]);
    }
    enableImportButton();
  }
}

function showImportProgress() {
  document.getElementById('import-progress-overlay').classList.add('active');
  // Close button handler
  document.getElementById('import-progress-close').onclick = function() {
    document.getElementById('import-progress-overlay').classList.remove('active');
    window.location.reload();
  };
}

function setStepActive(stepId) {
  const step = document.getElementById('step-' + stepId);
  step.classList.remove('done', 'failed');
  step.classList.add('active');
  // Set icon to spinner-like animation
  const icon = step.querySelector('.step-icon');
  icon.textContent = '↻';
}

function setStepDone(stepId, desc) {
  const step = document.getElementById('step-' + stepId);
  step.classList.remove('active', 'failed');
  step.classList.add('done');
  step.querySelector('.step-icon').textContent = '✓';
  if (desc) {
    step.querySelector('.step-desc').textContent = desc;
  }
}

function setStepFailed(stepId) {
  const step = document.getElementById('step-' + stepId);
  step.classList.remove('active', 'done');
  step.classList.add('failed');
  step.querySelector('.step-icon').textContent = '✗';
  step.querySelector('.step-desc').textContent = '失败';
}

function showImportErrors(messages) {
  const container = document.getElementById('import-errors');
  const list = document.getElementById('import-errors-list');
  list.innerHTML = messages.map(m => `<li>${m}</li>`).join('');
  container.classList.add('has-errors');
}

function showImportResult(result) {
  const container = document.getElementById('import-result');
  const stats = document.getElementById('import-result-stats');
  const parts = [];
  if (result.characters && result.characters.count > 0) {
    parts.push(`<span class="result-stat">角色: ${result.characters.count}</span>`);
  }
  if (result.relationships && result.relationships.created > 0) {
    parts.push(`<span class="result-stat">关系: ${result.relationships.created}</span>`);
  }
  if (result.testQuestions && result.testQuestions.questions > 0) {
    parts.push(`<span class="result-stat">测试题: ${result.testQuestions.questions}</span>`);
  }
  if (parts.length > 0) {
    stats.innerHTML = parts.join('');
    container.classList.add('has-result');
  }
}

function enableImportButton() {
  const btn = document.getElementById('btn-import-full');
  btn.disabled = false;
  btn.textContent = '⚡ 一键导入全部';
}
