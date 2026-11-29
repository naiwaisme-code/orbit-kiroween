// ORBIT 的“AI 助手”层：可插拔、默认关闭。
//
// 设计原则
// 1. 不配置就不存在：没有密钥时 /api/ai 只回答 “未开通”，编辑器把 AI 按钮藏起来；离线 HTML 完全不受影响。
// 2. 只走国内可用、按量计费的便宜文本模型（智谱 GLM Flash / DeepSeek Flash / Kimi），都兼容 OpenAI chat/completions 协议。
// 3. AI 写的东西永远是单独的一层（item.ai / gift.ai），带模型名和时间，界面与公开页都标注“AI 生成”，不覆盖用户原文、原图、原视频。
//    这也是《人工智能生成合成内容标识办法》（2025-09-01 施行）要求的显式标识。
// 4. 图片 / 封面生成（Seedream 一类）只留了接口骨架，默认不可用；它是付费加购的候选，不在 ¥1 的关键路径上。
export class AiError extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code; }
}
const AppError = AiError;

// 各家官方 OpenAI 兼容端点。模型名每隔几个月就变，必须由部署者在环境变量里写明，代码不猜。
export const TEXT_PROVIDERS = Object.freeze({
  // 2026-11-14 核对：glm-4.7-flash 免费、glm-5.3-flash ¥0.8/¥2.8 每百万 tokens（均强制思考）；deepseek-flash 高峰 $0.30/$1.20（可关思考）；Kimi K2 系列 12 月底下线
  glm: { name: '智谱 GLM', baseUrl: 'https://open.bigmodel.cn/api/paas/v4', example: 'glm-4.7-flash（免费）或 glm-5.3-flash' },
  deepseek: { name: 'DeepSeek', baseUrl: 'https://api.deepseek.com', example: 'deepseek-flash，建议 ORBIT_AI_EXTRA_BODY={"thinking":{"type":"disabled"}}' },
  kimi: { name: 'Kimi（月之暗面）', baseUrl: 'https://api.moonshot.cn/v1', example: '以 platform.moonshot.cn 当前在售型号为准（贵，适合高档“精修”）' },
});
// 美国版只接美国的服务商（处理美国用户的内容前要签数据处理协议），不默认走国内模型
export const TEXT_PROVIDERS_US = Object.freeze({
  openai: { name: 'OpenAI', baseUrl: 'https://api.openai.com/v1', example: '以 platform.openai.com 当前在售的小模型为准' },
  // 任何 OpenAI 兼容的服务（必须同时设置 ORBIT_AI_BASE_URL）
  compatible: { name: 'OpenAI-compatible', baseUrl: '', example: '需要 ORBIT_AI_BASE_URL' },
});

export const AI_TASKS = Object.freeze({
  memory: { label: '把几句话写成一段记忆', labelEn: 'Turn a few lines into a memory', max: 360 },
  letter: { label: '写一封礼物信', labelEn: 'Write a gift letter', max: 420 },
  moments: { label: '想几件“扭蛋里的小事”', labelEn: 'Ideas for memory capsules', max: 300 },
});
const TONES = { warm: '温暖、具体、克制', playful: '俏皮、轻松', gentle: '安静、怀念、温柔', formal: '真诚、简洁' };
const TONES_EN = { warm: 'warm, specific and understated', playful: 'playful and light', gentle: 'quiet, tender and nostalgic', formal: 'sincere and simple' };
export const taskLabel = (task, locale) => (AI_TASKS[task] ? (/^en/.test(locale || '') ? AI_TASKS[task].labelEn : AI_TASKS[task].label) : '');

const clip = (v, n) => (typeof v === 'string' ? v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim().slice(0, n) : '');

/** 从环境变量读配置；任何一项缺失都视为未开通（返回 null），不会抛错。 */
export function aiConfigFromEnv(env = process.env, market = 'cn') {
  const table = market === 'us' ? TEXT_PROVIDERS_US : TEXT_PROVIDERS;
  const id = String(env.ORBIT_AI_PROVIDER || '').trim().toLowerCase();
  const key = String(env.ORBIT_AI_KEY || '').trim();
  const model = String(env.ORBIT_AI_MODEL || '').trim();
  if (!id || !key || !model || !Object.hasOwn(table, id)) return null;
  const baseUrl = String(env.ORBIT_AI_BASE_URL || table[id].baseUrl).replace(/\/+$/, '');
  if (!baseUrl) return null;
  if (!/^https:\/\//.test(baseUrl)) return null;
  const daily = Math.max(1, Math.min(500, parseInt(env.ORBIT_AI_DAILY_LIMIT || '30', 10) || 30));
  // 有的“Flash”模型强制思考，思考过程也占 max_tokens，所以默认给 2000；最终给用户的正文另外截到 800 字
  const maxTokens = Math.max(200, Math.min(8000, parseInt(env.ORBIT_AI_MAX_TOKENS || '2000', 10) || 2000));
  const timeoutMs = Math.max(5000, Math.min(120000, parseInt(env.ORBIT_AI_TIMEOUT_MS || '45000', 10) || 45000));
  let extra = {};
  if (env.ORBIT_AI_EXTRA_BODY) {
    try { const v = JSON.parse(env.ORBIT_AI_EXTRA_BODY); if (v && typeof v === 'object' && !Array.isArray(v)) extra = v; } catch (e) { return null; }
    for (const k of ['model', 'messages', 'stream']) delete extra[k];
  }
  // 网信办要求：已上线的生成式 AI 功能要在显著位置公示所用模型名称和备案号 / 登记上线编号
  const filing = clip(env.ORBIT_AI_FILING || '', 80);
  return { id, name: table[id].name, key, model, baseUrl, daily, maxTokens, timeoutMs, extra, filing };
}

/** 生成提示词：只把用户自己给的事实交给模型，并要求不编造人名地名之外的“事实”。 */
export function buildPrompt(task, input, locale = 'zh-CN') {
  const t = AI_TASKS[task];
  if (!t) throw new AppError(400, 'AI_TASK_INVALID', '不支持的 AI 任务');
  if (/^en/.test(locale)) return buildPromptEn(task, input, t);
  const tone = TONES[input.tone] || TONES.warm;
  const facts = [
    input.title && '标题：' + clip(input.title, 80),
    input.date && '日期：' + clip(input.date, 16),
    input.place && '地点：' + clip(input.place, 40),
    input.mood && '心情：' + clip(input.mood, 12),
    input.to && '写给：' + clip(input.to, 20),
    input.from && '署名：' + clip(input.from, 20),
    input.notes && '用户自己写的要点：' + clip(input.notes, 600),
  ].filter(Boolean).join('\n');
  if (!clip(input.notes, 600) && !clip(input.title, 80)) throw new AppError(400, 'AI_INPUT_REQUIRED', '先写几个关键词或一句话，AI 才知道写什么');
  const system = '你是“ORBIT 星轨”里的中文写作助手，帮用户把真实的回忆写成文字。规则：只使用用户给出的信息，不编造具体事件、人名、地名、数字；'
    + '语气' + tone + '；不用网络流行语和表情符号；不写任何涉及未成年人的恋爱或性内容，不写违法、暴力、低俗内容；遇到不合适的要求，只回复“这个内容我不方便写”。';
  const ask = {
    memory: '请根据下面的信息，写一段 120–220 字的第一人称回忆，像写在拍立得背面的话。只输出正文。',
    letter: '请根据下面的信息，写一封 150–260 字的礼物信，开头不要写称呼和“亲爱的”，结尾不要署名（页面会自动加）。只输出正文。',
    moments: '请根据下面的信息，想 4–6 件可以装进“回忆扭蛋”的小事，每件一行、每行不超过 30 字，不要编号。只输出这几行。',
  }[task];
  return { system, user: ask + '\n\n' + facts, maxChars: t.max };
}

// 美国版的提示词：同样只用用户给的事实，不编造；面向 13 岁以上用户
function buildPromptEn(task, input, t) {
  const tone = TONES_EN[input.tone] || TONES_EN.warm;
  const facts = [
    input.title && 'Title: ' + clip(input.title, 80),
    input.date && 'Date: ' + clip(input.date, 16),
    input.place && 'Place: ' + clip(input.place, 40),
    input.mood && 'Mood: ' + clip(input.mood, 24),
    input.to && 'For: ' + clip(input.to, 20),
    input.from && 'From: ' + clip(input.from, 20),
    input.notes && "The user's own notes: " + clip(input.notes, 600),
  ].filter(Boolean).join('\n');
  if (!clip(input.notes, 600) && !clip(input.title, 80)) throw new AppError(400, 'AI_INPUT_REQUIRED', '先写几个关键词或一句话，AI 才知道写什么');
  const system = 'You are the writing helper inside ORBIT, helping a person turn their real memories into words. Rules: use only the facts the user gives; never invent specific events, names, places or numbers; '
    + 'tone: ' + tone + '; plain American English, no slang, no hashtags, no emoji; nothing sexual, violent, hateful or illegal, and no romance involving minors. If a request is not appropriate, reply only: "I can\'t help with that one."';
  const ask = {
    memory: 'Write a first-person memory of 80 to 140 words, like a note on the back of a photo. Output only the text.',
    letter: 'Write a gift letter of 100 to 170 words. Do not start with a greeting like "Dear" and do not sign it (the page adds that). Output only the text.',
    moments: 'Suggest 4 to 6 small shared moments that could go inside memory capsules, one per line, each under 20 words, no numbering. Output only those lines.',
  }[task];
  return { system, user: ask + '\n\n' + facts, maxChars: Math.round(t.max * 2.6) };
}

/** 调用 OpenAI 兼容的 chat/completions。fetchImpl 可注入（测试用）。 */
export async function callTextModel(config, prompt, fetchImpl = fetch) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), config.timeoutMs || 45000);
  try {
    const r = await fetchImpl(config.baseUrl + '/chat/completions', {
      method: 'POST', signal: controller.signal,
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + config.key },
      body: JSON.stringify({ temperature: 0.8, ...(config.extra || {}), model: config.model, max_tokens: config.maxTokens || 2000, stream: false,
        messages: [{ role: 'system', content: prompt.system }, { role: 'user', content: prompt.user }] }),
    });
    if (!r.ok) throw new AppError(502, 'AI_UPSTREAM_ERROR', 'AI 服务暂时不可用（' + r.status + '），请稍后再试');
    const data = await r.json();
    const raw = data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
    // 少数模型会把思考过程放进正文的 <think> 标签里，去掉它，只留给用户正文
    const textOut = clip(typeof raw === 'string' ? raw.replace(/<think>[\s\S]*?<\/think>/gi, '') : '', prompt.maxChars + 200);
    if (!textOut) throw new AppError(502, 'AI_EMPTY', 'AI 这次没有写出内容，换个说法再试试');
    return textOut.slice(0, 800);
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(502, 'AI_UPSTREAM_ERROR', error && error.name === 'AbortError' ? 'AI 写得太久了，请稍后再试' : 'AI 服务连接失败，请稍后再试');
  } finally { clearTimeout(timer); }
}

/**
 * 图片 / 封面生成（Seedream 一类）：骨架，默认不可用。
 * 实现时：调用国内已备案的图像模型 → 走内容安全审核 → 图片写入对象存储 → 返回 https 地址，
 * 并在媒体条目上标 ai: true（界面始终显示“AI 生成”角标）。计费建议见 docs/竞品功能与付费点调研.md。
 */
export function imageConfigFromEnv(env = process.env) {
  return env.ORBIT_AI_IMAGE_PROVIDER ? { id: String(env.ORBIT_AI_IMAGE_PROVIDER), implemented: false } : null;
}
