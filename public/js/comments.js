async function submitComment() {
  const name = document.getElementById('comment-name').value.trim();
  const content = document.getElementById('comment-content').value.trim();
  const rating = document.getElementById('comment-rating').value;

  if (!name) { alert('请输入昵称'); return; }
  if (!content) { alert('请输入评论内容'); return; }
  if (!currentCharId) { alert('请先选择一个角色'); return; }

  const btn = document.querySelector('.comment-form .btn');
  btn.disabled = true;
  btn.textContent = '提交中...';

  try {
    const res = await fetch('/api/characters/' + currentCharId + '/comments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        displayName: name,
        content: content,
        rating: rating ? parseInt(rating) : null
      })
    });

    if (!res.ok) {
      const err = await res.json();
      alert('评论失败: ' + err.error);
      return;
    }

    // Reload comments
    const chRes = await fetch('/api/characters/' + currentCharId);
    const ch = await chRes.json();
    renderComments(ch.comments || []);

    // Clear form
    document.getElementById('comment-content').value = '';
    document.getElementById('comment-rating').value = '';
  } catch (err) {
    alert('网络错误，请重试');
  } finally {
    btn.disabled = false;
    btn.textContent = '提交评论';
  }
}
