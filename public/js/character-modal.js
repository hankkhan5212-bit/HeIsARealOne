var currentCharId = null;

async function openCharacterModal(charId) {
  currentCharId = charId;
  const overlay = document.getElementById('char-modal-overlay');
  overlay.classList.add('active');

  // Show loading state
  document.getElementById('modal-char-name').textContent = '加载中...';
  document.getElementById('modal-actor-name').textContent = '';
  document.getElementById('modal-bio').textContent = '';
  document.getElementById('modal-traits').innerHTML = '';
  document.getElementById('modal-conn-list').innerHTML = '';
  document.getElementById('comments-list').innerHTML = '<div class="spinner"></div>';

  try {
    const res = await fetch('/api/characters/' + charId);
    if (!res.ok) throw new Error('Failed to load');
    const ch = await res.json();

    document.getElementById('modal-char-name').textContent = ch.name;
    document.getElementById('modal-actor-name').textContent = ch.actor_name || '未知';

    // Avatar with click-to-enlarge
    const avatarContainer = document.getElementById('modal-avatar');
    const img = document.getElementById('modal-actor-img');
    const fallback = document.getElementById('modal-avatar-fallback');
    if (ch.actor_image_url) {
      img.src = '/api/proxy-image?url=' + encodeURIComponent(ch.actor_image_url);
      img.style.display = '';
      fallback.style.display = 'none';
      avatarContainer.style.cursor = 'pointer';
      avatarContainer.title = '点击查看大图';
      avatarContainer.onclick = () => {
        window.open('/api/proxy-image?url=' + encodeURIComponent(ch.actor_image_url), '_blank');
      };
    } else {
      img.style.display = 'none';
      fallback.style.display = '';
      fallback.className = 'avatar-fallback';
      fallback.textContent = ch.name.charAt(0);
      avatarContainer.style.cursor = 'default';
      avatarContainer.title = '';
      avatarContainer.onclick = null;
    }

    // Bio
    document.getElementById('modal-bio').textContent = ch.bio || '暂无简介';

    // Traits
    const traitsContainer = document.getElementById('modal-traits');
    traitsContainer.innerHTML = '';
    let traits = [];
    try { traits = JSON.parse(ch.traits || '[]'); } catch(e) {}
    if (traits.length > 0) {
      traits.forEach(t => {
        const span = document.createElement('span');
        span.className = 'tag';
        span.textContent = t;
        traitsContainer.appendChild(span);
      });
    }

    // Connections
    const connList = document.getElementById('modal-conn-list');
    connList.innerHTML = '';
    if (ch.relations && ch.relations.length > 0) {
      ch.relations.forEach(r => {
        const span = document.createElement('span');
        span.className = 'conn-tag';
        span.textContent = r.name + (r.label ? ' (' + r.label + ')' : '');
        span.style.cursor = 'pointer';
        span.addEventListener('click', () => openCharacterModal(r.id));
        connList.appendChild(span);
      });
    } else {
      connList.innerHTML = '<span class="text-muted" style="font-size:0.85rem;">暂无关系</span>';
    }

    // Render comments
    renderComments(ch.comments || []);
  } catch (err) {
    document.getElementById('modal-char-name').textContent = '加载失败';
    document.getElementById('comments-list').innerHTML = '<div class="empty-state"><p>加载失败，请重试</p></div>';
  }
}

function closeModal() {
  document.getElementById('char-modal-overlay').classList.remove('active');
  currentCharId = null;
}

function renderComments(comments) {
  const list = document.getElementById('comments-list');
  document.getElementById('comment-count').textContent = comments.length;

  if (comments.length === 0) {
    list.innerHTML = '<div class="comment-empty">暂无评论，来发表第一条吧</div>';
    return;
  }

  list.innerHTML = comments.map(c => `
    <div class="comment-card">
      <div class="comment-header">
        <span class="comment-author">${escapeHtml(c.display_name)}</span>
        <span class="comment-date">${formatDate(c.created_at)}</span>
      </div>
      ${c.rating ? '<div class="comment-rating">' + '★'.repeat(c.rating) + '☆'.repeat(5-c.rating) + '</div>' : ''}
      <div class="comment-content">${escapeHtml(c.content)}</div>
    </div>
  `).join('');
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

function formatDate(dateStr) {
  if (!dateStr) return '';
  const d = new Date(dateStr);
  return d.toLocaleDateString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit' });
}

// Close modal on backdrop click
document.getElementById('char-modal-overlay').addEventListener('click', function(e) {
  if (e.target === this) closeModal();
});

// Close on escape key
document.addEventListener('keydown', function(e) {
  if (e.key === 'Escape') closeModal();
});
