import OpenAI from 'openai';

const LOG_PREFIX = '[AI]';

function log(step, detail = '') {
  const ts = new Date().toISOString().slice(11, 19);
  console.log(`${LOG_PREFIX} ${ts} ${step}`, detail ? detail : '');
}

function logError(step, err) {
  const ts = new Date().toISOString().slice(11, 19);
  console.error(`${LOG_PREFIX} ${ts} ERROR:${step}`, err.message || err);
  if (err.status) console.error(`${LOG_PREFIX} ${ts}   status:`, err.status);
  if (err.stack) console.error(`${LOG_PREFIX} ${ts}   stack:`, err.stack.slice(0, 500));
}

const openai = process.env.ANTHROPIC_API_KEY
  ? new OpenAI({
      baseURL: 'https://api.deepseek.com/v1',
      apiKey: process.env.ANTHROPIC_API_KEY,
      timeout: 120000,
      maxRetries: 2,
    })
  : null;

function getClient() {
  if (!openai) {
    throw new Error('ANTHROPIC_API_KEY not configured. Set it in .env file.');
  }
  return openai;
}

async function callDeepSeek(systemPrompt, userMessage, temperature = 0.8, maxTokens = 16384) {
  log('API-CALL', `model=deepseek-v4-pro temp=${temperature} maxTokens=${maxTokens}`);
  log('API-PROMPT', `system(${systemPrompt.length}chars) user(${userMessage.length}chars)`);

  const client = getClient();
  const startTime = Date.now();
  const completion = await client.chat.completions.create({
    model: 'deepseek-v4-pro',
    max_tokens: maxTokens,
    temperature,
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userMessage }
    ],
  });

  const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
  log('API-RESP', `elapsed=${elapsed}s tokens_in=${completion.usage?.prompt_tokens || '?'} tokens_out=${completion.usage?.completion_tokens || '?'}`);

  const text = completion.choices[0]?.message?.content || '';
  log('API-TEXT', `content_length=${text.length} first_100chars=[${text.slice(0, 100)}]`);

  if (!text) {
    logError('EMPTY_RESPONSE', new Error(JSON.stringify(completion).slice(0, 500)));
    throw new Error('AI 返回了空内容，请重试');
  }

  // Try to extract JSON from response (handle markdown code blocks)
  const jsonMatch = text.match(/```(?:json)?\s*([\s\S]*?)\s*```/);
  const jsonStr = jsonMatch ? jsonMatch[1] : text;

  try {
    const parsed = JSON.parse(jsonStr.trim());
    log('JSON-PARSE', `OK, keys=[${Object.keys(parsed).join(',')}]`);
    return parsed;
  } catch (e) {
    // Try to find JSON object in text
    const objMatch = text.match(/\{[\s\S]*\}/);
    if (objMatch) {
      try {
        const parsed = JSON.parse(objMatch[0]);
        log('JSON-PARSE', `OK (via regex), keys=[${Object.keys(parsed).join(',')}]`);
        return parsed;
      } catch (e2) {
        logError('JSON-PARSE2', e2);
      }
    }
    logError('JSON-PARSE', e);
    log('JSON-FAIL', `raw_text_start=[${text.slice(0, 300)}]`);
    log('JSON-FAIL', `raw_text_end=[${text.slice(-200)}]`);
    throw new Error('AI 返回格式异常，JSON解析失败。原始响应: ' + text.slice(0, 100));
  }
}

// ============ Built-in system prompts ============

const CHARACTER_SYSTEM_PROMPT = `你是一位资深的影视剧研究专家和人物分析师。你的任务是为影视剧生成完整、准确的角色列表。

## 核心要求
1. **全面覆盖**：必须列出剧中所有重要人物，包括主角团、反派、重要配角、关键NPC。不要遗漏任何有名有姓的角色。
2. **数量要求**：至少15-25个角色。如果是长篇剧集（如《甄嬛传》、《权力的游戏》），至少25-35个角色。
3. **人物分组**：按照阵营/家族/派系来梳理，确保每个群体的代表人物都被覆盖。
4. **精确描述**：每个角色的bio要写出其核心定位、命运走向和标志性特点。
5. **真实演员**：actor_name要尽可能填写真实演员姓名，不知道就留空。
6. **演员剧照**：actor_image_url 尽可能提供该角色在剧中的经典剧照图片 URL（豆瓣、百度百科等来源的稳定图片链接），如果没有就留空。
7. **合理配色**：color字段按角色属性分配——主角/正派用暖色系（红、橙、金），反派用冷色系（紫、深蓝），中立角色用中间色（绿、青）。
8. **幽默称号**：type_title用"XX型 - 一句话总结"的格式，风趣但不失准确。

## 称号示例
- "端妃型 - 表面佛系内心清醒的养生达人"
- "卷王型 - 不是在搞事业就是在搞事业的路上"
- "恋爱脑型 - 为爱发电，电量永远满格"
- "老狐狸型 - 算无遗策，谁都别想骗我第二次"
- "傻白甜型 - 天真无邪但运气永远爆棚"

## JSON 格式
{
  "characters": [
    {
      "name": "角色全名",
      "actor_name": "演员全名或留空",
      "actor_image_url": "演员在该剧中的经典剧照URL或留空",
      "bio": "50-120字角色简介，含身份、性格核心、剧情定位",
      "traits": ["标签1", "标签2", "标签3"],
      "importance": 5,
      "color": "#ef4444",
      "type_title": "称号型 - 一句话总结"
    }
  ]
}

请严格按照 JSON 格式返回，不要在 JSON 之外添加任何说明文字。`;

const RELATIONSHIP_SYSTEM_PROMPT = `你是一位影视剧人物关系分析专家。你的任务是为已生成的角色之间构建完整的关系网络。

## 核心要求
1. **全面连接**：尽量为每个主要角色与至少3-5个其他角色建立关系。关系网应该稠密且有逻辑。
2. **关系准确**：严格根据剧情事实生成关系，不要臆造不存在的连接。
3. **标签精炼**：label 用2-5个字精确描述关系本质，如"青梅竹马"、"杀父之仇"、"貌合神离"。
4. **强度合理**：weight 1-5，核心关系（主角CP、核心恩怨）给4-5，次要关系给2-3，路人关系给1。
5. **类型多样**：确保friend、enemy、family、romantic、rival、mentor各类型都有覆盖，不要全是同一类型。
6. **方向性**：注意关系的方向，如A暗恋B则 source=A target=B type=romantic。

## 关系类型说明
- friend: 朋友、盟友、战友
- enemy: 敌人、仇人、对立阵营
- family: 家人、亲属、血缘关系（父母子女、兄弟姐妹、夫妻）
- romantic: 爱情、暗恋、暧昧
- rival: 对手、竞争关系（非敌对但存在竞争）
- mentor: 导师、师父、上下级指导关系
- neutral: 认识但无特殊关系

## JSON 格式
{
  "relationships": [
    {
      "source_character_id": 1,
      "target_character_id": 2,
      "relationship_type": "enemy",
      "label": "不共戴天",
      "weight": 5
    }
  ]
}

请严格按照 JSON 格式返回，不要在 JSON 之外添加任何说明文字。`;

const TEST_QUESTION_SYSTEM_PROMPT = `你是一位影视编剧兼心理学测试设计师。你的任务是为影视剧设计"测测你是剧中哪个角色"的性格测试题。

## 核心要求
1. **剧情沉浸**：题目必须深度融入该剧的标志性场景、经典台词和核心冲突。
2. **角色代入**：每个选项必须能体现某个/某几个角色的典型行为模式和性格特质。
3. **幽默风趣**：语言要轻松诙谐，可以用网络热梗和调侃语气。
4. **分数科学**：scores中每个选项给对应角色的分数要合理(1-5分)，保证角色之间的分数分布能拉开差距。
5. **覆盖所有角色**：确保通过分数分配，让每个主要角色都有机会成为最终结果。
6. **测试时长**：生成6道题，用户完成大概需要3-5分钟。

## 题目设计原则
- 第1题：开篇引入世界观，让用户选择进入方式
- 第2-3题：面临道德/情感抉择，暴露价值观
- 第4-5题：危机应对，展示行动风格
- 第6题：终极抉择，定调最终性格

## 分数分配技巧
- 每个选项必须给至少1-2个角色加分
- 热门主角可以给2-3分，配角给3-4分以保证能被选中
- 不要让某个角色在所有题目中都能拿高分

## JSON 格式
{
  "questions": [
    {
      "text": "如果穿越到《剧名》的世界，你的第一个念头是？",
      "options": [
        {
          "text": "先找个大腿抱住再说",
          "scores": {"角色名A": 3, "角色名B": 1}
        }
      ]
    }
  ]
}

**重要提醒**：scores中的角色名必须与提供的角色列表中的名称完全一致，一个字都不能差。

请严格按照 JSON 格式返回。`;

// ============ Generation functions ============

export async function generateCharacters(show, customPrompt = '') {
  log('GEN-CHAR', `show="${show.title}" customPrompt=${customPrompt ? 'yes(' + customPrompt.length + 'chars)' : 'no'}`);

  const extra = customPrompt ? `\n\n【用户额外要求——必须优先满足】\n${customPrompt}` : '';

  const userMessage = `影视剧名称：${show.title}
类型：${show.type === 'movie' ? '电影' : '电视剧'}
${show.description ? '剧情简介：' + show.description : ''}
${extra}

请为这部剧生成完整的角色列表。一定要尽可能全面，不要遗漏重要人物。`;

  try {
    const result = await callDeepSeek(CHARACTER_SYSTEM_PROMPT, userMessage, 0.8, 16384);
    const chars = result.characters || [];
    log('GEN-CHAR-RESULT', `count=${chars.length} names=[${chars.map(c => c.name).join(', ').slice(0, 200)}]`);
    return chars;
  } catch (err) {
    logError('GEN-CHAR', err);
    throw err;
  }
}

export async function generateRelationships(show, characters, customPrompt = '') {
  log('GEN-REL', `show="${show.title}" charCount=${characters.length} customPrompt=${customPrompt ? 'yes' : 'no'}`);

  const extra = customPrompt ? `\n\n【用户额外要求——必须优先满足】\n${customPrompt}` : '';
  const charList = characters.map(c =>
    `- ID:${c.id} | ${c.name}${c.actor_name ? ' (' + c.actor_name + ')' : ''} | 重要性:${c.importance}/5 | 标签:${(typeof c.traits === 'string' ? c.traits : '')}`
  ).join('\n');

  const userMessage = `影视剧：${show.title}
角色列表（带ID、演员、重要度和性格标签）：
${charList}
${extra}

请为以上角色之间生成全面的关系网。确保每个重要角色（importance>=3）至少与3个其他角色有明确关系。`;

  try {
    const result = await callDeepSeek(RELATIONSHIP_SYSTEM_PROMPT, userMessage, 0.7, 16384);
    const rels = result.relationships || [];
    log('GEN-REL-RESULT', `count=${rels.length}`);
    if (rels.length > 0) {
      log('GEN-REL-SAMPLE', `first=[${rels[0].source_character_id}->${rels[0].target_character_id} ${rels[0].relationship_type}]`);
    }
    return rels;
  } catch (err) {
    logError('GEN-REL', err);
    throw err;
  }
}

// ============ Character Polish (for baike import) ============

const POLISH_SYSTEM_PROMPT = `你是一位资深影视剧角色分析师和文案编辑。你的任务是基于百度百科提供的角色详细简介，为每个角色优化以下字段：

## 需要优化的字段
1. **bio**（角色简介）：50-80字，精炼概括角色的身份、性格核心和剧情定位。不要照搬百科原文，要用精炼的语言重新组织。
2. **traits**（角色标签）：3-5个精准的中文标签，每个2-4个字，如"隐忍"、"腹黑"、"重情义"、"事业脑"。要准确反映角色特质，不要泛泛而谈。
3. **type_title**（称号）：用"XX型 - 一句话总结"的幽默格式，例如"端妃型 - 表面佛系内心清醒的养生达人"、"卷王型 - 不是在搞事业就是在搞事业的路上"、"老狐狸型 - 算无遗策谁都别想骗我第二次"。
4. **importance**（重要性）：1-5的整数。5=绝对主角/核心反派，4=主要角色，3=重要配角，2=次要配角，1=龙套。
5. **color**（节点颜色）：根据角色属性选择合适的十六进制颜色。主角/正派暖色系（红#ef4444、橙#f97316、金#f59e0b），反派冷色系（紫#8b5cf6、深蓝#6366f1），中立/配角中间色（绿#10b981、青#06b6d4、粉#ec4899）。

## 输出格式
{
  "characters": [
    {
      "index": 0,
      "bio": "精炼的角色简介（50-80字）",
      "traits": ["标签1", "标签2", "标签3"],
      "type_title": "XX型 - 一句话总结",
      "importance": 4,
      "color": "#ef4444"
    }
  ]
}

**重要规则**：
- index 必须与输入对应，每个角色都要返回
- 不要改变角色姓名，只优化上述字段
- 基于 _fullSummary 中的详细百科信息来生成，不要凭空编造
- 严格按照 JSON 格式返回`;

/**
 * Polish character data (bio, traits, type_title, importance, color) using AI
 * @param {object} show - The show record
 * @param {Array} characters - Characters with _fullSummary fields from baike import
 * @returns {Array} Updated characters array
 */
export async function polishCharacters(show, characters) {
  if (!characters || characters.length === 0) {
    log('POLISH', 'no characters to polish');
    return characters;
  }

  log('POLISH', `show="${show.title}" charCount=${characters.length}`);

  const batchSize = 15;
  const allResults = [];

  for (let batch = 0; batch < characters.length; batch += batchSize) {
    const batchChars = characters.slice(batch, batch + batchSize).map((c, i) => ({
      index: batch + i,
      name: c.name,
      _fullSummary: c._fullSummary || ''
    }));

    const userMessage = `影视剧名称：${show.title}
${show.description ? '类型：' + show.type + '\n简介：' + show.description : ''}

以下是 ${batchChars.length} 个角色的百科信息，请为每个角色优化 bio、traits、type_title、importance、color：

${JSON.stringify(batchChars, null, 2)}`;

    try {
      log('POLISH-BATCH', `batch ${Math.floor(batch / batchSize) + 1}/${Math.ceil(characters.length / batchSize)}, chars=${batchChars.length}`);
      const result = await callDeepSeek(POLISH_SYSTEM_PROMPT, userMessage, 0.7, 16384);
      const polished = result.characters || [];
      log('POLISH-BATCH-RESULT', `got ${polished.length} polished characters`);

      // Validate and merge
      for (const p of polished) {
        if (typeof p.index !== 'number' || p.index < 0 || p.index >= characters.length) {
          log('POLISH-BAD-INDEX', `index=${p.index} out of range 0-${characters.length - 1}`);
          continue;
        }
        allResults.push(p);
      }
    } catch (err) {
      logError('POLISH-BATCH', err);
      // Continue to next batch on error
    }
  }

  // Apply polished data with validation
  let applied = 0;
  for (const p of allResults) {
    const c = characters[p.index];
    if (!c) continue;

    // bio: must be at least 30 chars
    if (p.bio && typeof p.bio === 'string' && p.bio.trim().length >= 30) {
      c.bio = p.bio.trim();
    }

    // traits: must be array
    if (Array.isArray(p.traits) && p.traits.length > 0) {
      c.traits = p.traits.filter(t => typeof t === 'string' && t.length >= 1 && t.length <= 10).slice(0, 5);
    }

    // type_title: must be non-empty string
    if (p.type_title && typeof p.type_title === 'string' && p.type_title.trim().length >= 3) {
      c.type_title = p.type_title.trim();
    }

    // importance: must be 1-5
    if (typeof p.importance === 'number' && p.importance >= 1 && p.importance <= 5) {
      c.importance = p.importance;
    }

    // color: must match hex color pattern
    if (p.color && typeof p.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(p.color)) {
      c.color = p.color;
    }

    applied++;
  }

  log('POLISH-DONE', `applied=${applied}/${characters.length}`);
  return characters;
}

export async function generateTestQuestions(show, characters, customPrompt = '') {
  log('GEN-TEST', `show="${show.title}" charCount=${characters.length} customPrompt=${customPrompt ? 'yes' : 'no'}`);

  const extra = customPrompt ? `\n\n【用户额外要求——必须优先满足】\n${customPrompt}` : '';
  const charList = characters.map(c => {
    let traits = '';
    try { traits = JSON.parse(c.traits || '[]').join('、'); } catch(e) {}
    return `- ID:${c.id} | ${c.name} | 性格:${traits || '未知'}${c.type_title ? ' | 称号:' + c.type_title : ''}`;
  }).join('\n');

  const userMessage = `影视剧：${show.title}
${show.description ? '简介：' + show.description : ''}

角色列表（含ID、性格和称号，scores中必须使用角色全名）：
${charList}
${extra}

请为这部剧设计6道沉浸式性格测试题，测测用户最像剧中哪个角色。题目语言要幽默风趣，像在做趣味心理测试。`;

  try {
    const result = await callDeepSeek(TEST_QUESTION_SYSTEM_PROMPT, userMessage, 0.9, 32768);
    const questions = result.questions || [];
    log('GEN-TEST-RESULT', `count=${questions.length}`);
    return questions;
  } catch (err) {
    logError('GEN-TEST', err);
    throw err;
  }
}
