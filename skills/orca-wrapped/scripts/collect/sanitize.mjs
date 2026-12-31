// A private alias can look like any other name, so only known public ones get through.
const FAMILY = /^(claude|gpt|o[134]|gemini|gemma|deepseek|qwen|kimi|glm|grok|llama|mistral|codestral|devstral|minimax|nova|phi|mimo)(\d+(\.\d+)*)?$/i;
// Version numbers and the words public model names are built from.
const VARIANT =
  /^([a-z]?\d+(\.\d+)*[a-z]?|opus|sonnet|haiku|fable|instant|mini|nano|micro|pro|flash|lite|max|turbo|ultra|air|plus|small|medium|large|codex|coder|code|chat|instruct|reasoner|thinking|preview|latest|exp|free|fast|high|low|xhigh|vision|audio|omni|spark|sol|terra|luna|astra|distill|oss)$/i;
const AGENTS = new Set([
  'claude', 'codex', 'opencode', 'gemini', 'cursor', 'copilot', 'aider', 'amp', 'goose', 'droid', 'grok', 'qwen', 'kimi',
  'crush', 'cline', 'auggie', 'pi', 'hermes', 'kiro', 'continue', 'openhands', 'antigravity', 'kilo', 'openclaw',
]);

export function cleanModel(id) {
  // "[1m]" marks a long context window, not a different model.
  const name = String(id ?? '').split('/').pop().replace(/\[1m\]$/, '');
  const [family, ...rest] = name.split(/[-_:]/);
  const known =
    name.length <= 40 && FAMILY.test(family) && (rest.length > 0 || /\d/.test(family)) && rest.every((t) => VARIANT.test(t));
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
