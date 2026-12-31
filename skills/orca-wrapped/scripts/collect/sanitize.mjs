// Names typed by a user can hold company names or paths, so only safe parts get through.
const SAFE_MODEL = /^[A-Za-z0-9._:-]{1,40}$/;

export function cleanModel(id) {
  const last = String(id ?? '').split('/').pop();
  return SAFE_MODEL.test(last) ? last : 'custom model';
}

export function cleanLabel(label) {
  const base = String(label ?? '').split(/[\\/]/).filter(Boolean).pop() ?? '';
  return base.replace(/\p{Cc}/gu, '').slice(0, 40);
}
