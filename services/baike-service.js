const LOG_PREFIX = '[BAIKE]';

function log(step, detail = '') {
  const ts = new Date().toISOString().slice(11, 19);
  console.log(`${LOG_PREFIX} ${ts} ${step}`, detail ? detail : '');
}

/**
 * Fetch characters from Baidu Baike Star Map API
 * @param {number} lemmaId - The Baidu Baike lemma ID for the show
 * @param {number} maxCount - Max characters to fetch (default 50)
 */
export async function fetchBaikeCharacters(lemmaId, encodeRelId, maxCount = 50) {
  // First call to get total count and initial data
  log('FETCH', `lemmaId=${lemmaId} encodeRelId=${encodeRelId}`);

  const firstPage = await callBaikeAPI(lemmaId, encodeRelId, 1, Math.min(maxCount, 50));
  if (!firstPage || firstPage.errno !== 0) {
    log('ERROR', `API error: ${JSON.stringify(firstPage).slice(0, 200)}`);
    throw new Error('百度百科接口返回异常: ' + (firstPage?.errmsg || '未知错误'));
  }

  const total = firstPage.data?.total || 0;
  const list = firstPage.data?.list || [];
  log('PAGE1', `got ${list.length} items, total=${total}`);

  // If more pages needed, fetch them
  if (total > 50 && maxCount > 50) {
    const totalPages = Math.ceil(Math.min(total, maxCount) / 50);
    for (let pn = 2; pn <= totalPages; pn++) {
      log('FETCH', `page ${pn}/${totalPages}`);
      const page = await callBaikeAPI(lemmaId, encodeRelId, pn, 50);
      if (page && page.errno === 0 && page.data?.list) {
        list.push(...page.data.list);
        log('PAGE', `page ${pn} got ${page.data.list.length} items, cumulative=${list.length}`);
      }
    }
  }

  // Parse characters
  const characters = list.map(item => {
    // desc format: "演员名饰" or just "演员名"
    const actorName = (item.desc || '').replace(/饰$/, '').trim();

    return {
      name: item.lemmaTitle || '',
      actor_name: actorName,
      actor_image_url: item.coverPic || '',
      bio: extractShortBio(item.summary || ''),
      traits: extractTraits(item.summary || ''),
      importance: 3, // Will be adjusted by AI later
      color: randomColor(),
      type_title: '',
      _fullSummary: item.summary || '' // Preserved for AI polish context, not written to DB
    };
  }).filter(c => c.name);

  // Sort: characters with actor names first (likely more important)
  characters.sort((a, b) => {
    if (a.actor_name && !b.actor_name) return -1;
    if (!a.actor_name && b.actor_name) return 1;
    return 0;
  });

  // Assign importance based on position
  characters.forEach((c, i) => {
    if (i < 5) c.importance = 5;
    else if (i < 10) c.importance = 4;
    else if (i < 20) c.importance = 3;
    else c.importance = 2;
  });

  log('DONE', `parsed ${characters.length} characters`);
  return characters;
}

async function callBaikeAPI(lemmaId, encodeRelId, pn = 1, rn = 50) {
  const url = `https://baike.baidu.com/starmap/api/collectinfo?lemmaId=${lemmaId}&encodeRelId=${encodeRelId}&productId=1&pn=${pn}&rn=${rn}`;

  try {
    const res = await fetch(url, {
      headers: {
        'Accept': 'application/json',
        'Referer': 'https://baike.baidu.com/',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
      }
    });

    if (!res.ok) {
      log('HTTP-ERROR', `${res.status} ${res.statusText}`);
      return null;
    }

    return await res.json();
  } catch (err) {
    log('NET-ERROR', err.message);
    return null;
  }
}

function extractShortBio(summary) {
  if (!summary) return '';
  // Remove actor info prefix
  let text = summary.replace(/^.{0,5}?(是|在).{0,10}?(电视剧|电影|剧中|中)/, '');
  // Take first 2-3 sentences
  const sentences = text.split(/[。！]/).filter(s => s.trim().length > 5);
  return sentences.slice(0, 2).join('。') + (sentences.length > 0 ? '。' : '');
}

function extractTraits(summary) {
  if (!summary) return [];
  // Extract common trait keywords
  const traitKeywords = ['勇敢', '善良', '坚强', '聪明', '智慧', '忠诚', '正直', '温柔',
    '冷酷', '残忍', '狡猾', '阴险', '野心', '执着', '坚韧', '懦弱', '自私', '无私',
    '幽默', '沉稳', '冲动', '内向', '开朗', '孤傲', '谦逊', '骄傲', '痴情', '花心',
    '腹黑', '正直', '善良', '隐忍', '豪爽', '洒脱', '固执', '机敏', '单纯', '成熟',
    '深沉', '淡泊', '热情', '冷静', '细腻', '大胆', '谨慎', '倔强', '霸道', '温柔',
    '活泼', '认真', '随性', '叛逆', '保守', '激进', '毒舌', '护短', '多疑', '信任'];
  const found = [];
  for (const kw of traitKeywords) {
    if (summary.includes(kw)) found.push(kw);
  }
  return found.slice(0, 4);
}

const COLORS = [
  '#ef4444', '#f59e0b', '#10b981', '#3b82f6', '#8b5cf6',
  '#ec4899', '#f97316', '#14b8a6', '#6366f1', '#84cc16',
  '#06b6d4', '#d946ef', '#f43f5e', '#0ea5e9', '#a855f7'
];
let colorIdx = 0;
function randomColor() {
  return COLORS[colorIdx++ % COLORS.length];
}
