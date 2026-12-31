// A private alias can look like any other name, so only known public ones get through.
// Numbers stay short everywhere: a long one could be a deployment id.
const FAMILY = /^(claude|gpt|o[134]|gemini|gemma|deepseek|qwen|kimi|glm|grok|llama|mistral|codestral|devstral|minimax|nova|phi|mimo)(\d{1,2}(\.\d{1,2})?)?$/i;
// A version such as 4, 4o, v4 or 2.5, and a size such as 405b.
const NUMBER = /^([a-z]?\d{1,2}(\.\d{1,2}){0,2}[a-z]?|[a-z]?\d{1,3}b)$/i;
// The words public model names are built from.
const WORD =
  /^(opus|sonnet|haiku|fable|instant|mini|nano|micro|pro|flash|lite|max|turbo|ultra|air|plus|small|medium|large|codex|coder|code|chat|instruct|reasoner|thinking|preview|latest|exp|free|fast|high|low|xhigh|vision|audio|omni|spark|sol|terra|luna|astra|distill|oss)$/i;
// Release stamps (20250929, 2024-08-06, 0905) are left off, so no long number is ever passed on.
const DATE = /[-_:](20\d{2}(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])|20\d{2}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])|\d{4})$/;
const AGENTS = new Set([
  'claude', 'codex', 'opencode', 'gemini', 'cursor', 'copilot', 'aider', 'amp', 'goose', 'droid', 'grok', 'qwen', 'kimi',
  'crush', 'cline', 'auggie', 'pi', 'hermes', 'kiro', 'continue', 'openhands', 'antigravity', 'kilo', 'openclaw',
]);

export function cleanModel(id) {
  // "[1m]" marks a long context window, not a different model.
  const full = String(id ?? '').split('/').pop().replace(/\[1m\]$/, '');
  const name = full.replace(DATE, '');
  const [family, ...rest] = name.split(/[-_:]/);
  const known =
    full.length <= 40 &&
    FAMILY.test(family) &&
    (rest.length > 0 || /\d/.test(family)) &&
    rest.every((t) => NUMBER.test(t) || WORD.test(t)) &&
    rest.filter((t) => NUMBER.test(t)).length <= 3;
  return known ? name : 'custom model';
}

export function cleanAgent(id) {
  const name = String(id ?? '').replace(/^opencode2$/, 'opencode');
  return AGENTS.has(name) ? name : 'custom agent';
}

export function cleanLabel(label) {
  const base = String(label ?? '').split(/[\\/]/).filter(Boolean).pop() ?? '';
  return base.replace(/\p{Cc}/gu, '').slice(0, 40);
}
