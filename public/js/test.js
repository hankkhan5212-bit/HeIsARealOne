(function() {
  const questions = window.TEST_QUESTIONS || [];
  const showId = window.SHOW_DATA?.id;
  const sessionId = crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2);

  let currentIndex = 0;
  let answers = []; // [{questionId, optionId}]

  // Elements
  const loadingEl = document.getElementById('test-loading');
  const errorEl = document.getElementById('test-error');
  const emptyEl = document.getElementById('test-empty');
  const contentEl = document.getElementById('test-content');
  const submittingEl = document.getElementById('test-submitting');

  if (questions.length === 0) {
    loadingEl.style.display = 'none';
    emptyEl.style.display = '';
    return;
  }

  // Init
  loadingEl.style.display = 'none';
  contentEl.style.display = '';
  document.getElementById('total-q').textContent = questions.length;
  renderQuestion();

  // Event: option click
  document.getElementById('options-list').addEventListener('click', (e) => {
    const opt = e.target.closest('.option-item');
    if (!opt) return;
    const optionId = parseInt(opt.dataset.optionId);

    // Update selection
    document.querySelectorAll('.option-item').forEach(o => o.classList.remove('selected'));
    opt.classList.add('selected');
    document.getElementById('btn-next').disabled = false;

    // Store answer
    const qId = questions[currentIndex].id;
    const existing = answers.findIndex(a => a.questionId === qId);
    if (existing >= 0) {
      answers[existing].optionId = optionId;
    } else {
      answers.push({ questionId: qId, optionId: optionId });
    }
  });

  // Event: prev
  document.getElementById('btn-prev').addEventListener('click', () => {
    if (currentIndex > 0) {
      currentIndex--;
      renderQuestion();
    }
  });

  // Event: next / submit
  document.getElementById('btn-next').addEventListener('click', async () => {
    if (currentIndex < questions.length - 1) {
      currentIndex++;
      renderQuestion();
    } else {
      // Submit
      await submitAnswers();
    }
  });

  function renderQuestion() {
    const q = questions[currentIndex];
    document.getElementById('current-q').textContent = currentIndex + 1;
    document.getElementById('question-text').textContent = q.question_text;

    const progress = ((currentIndex) / questions.length) * 100;
    document.getElementById('progress-fill').style.width = progress + '%';

    // Update prev button
    document.getElementById('btn-prev').style.visibility = currentIndex === 0 ? 'hidden' : '';

    // Update next button
    const btnNext = document.getElementById('btn-next');
    if (currentIndex === questions.length - 1) {
      btnNext.textContent = '查看结果';
    } else {
      btnNext.textContent = '下一题';
    }

    // Render options
    const letters = ['A', 'B', 'C', 'D'];
    const optionsList = document.getElementById('options-list');
    optionsList.innerHTML = q.options.map((opt, i) => {
      const selected = answers.find(a => a.questionId === q.id && a.optionId === opt.id);
      return `
        <div class="option-item ${selected ? 'selected' : ''}" data-option-id="${opt.id}">
          <div class="option-radio"></div>
          <span class="option-letter">${letters[i] || ''}</span>
          <span class="option-text">${escapeHtml(opt.option_text)}</span>
        </div>
      `;
    }).join('');

    // Enable/disable next
    const hasSelection = answers.find(a => a.questionId === q.id);
    btnNext.disabled = !hasSelection;

    // Scroll to top of card
    document.getElementById('question-card').scrollIntoView({ behavior: 'smooth' });
  }

  async function submitAnswers() {
    contentEl.style.display = 'none';
    submittingEl.style.display = '';

    try {
      const res = await fetch(`/api/shows/${showId}/test/submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId, answers })
      });

      if (!res.ok) {
        const err = await res.json();
        alert('提交失败: ' + err.error);
        submittingEl.style.display = 'none';
        contentEl.style.display = '';
        return;
      }

      // Redirect to result page
      window.location.href = `/shows/${showId}/result/${sessionId}`;
    } catch (err) {
      alert('网络错误，请重试');
      submittingEl.style.display = 'none';
      contentEl.style.display = '';
    }
  }

  function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }
})();
