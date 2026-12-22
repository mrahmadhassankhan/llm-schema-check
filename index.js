// Validate LLM JSON output against a JSON Schema subset, with plain-English errors and a correction prompt to send back to the model.
const typeOf = (v) => v === null ? 'null' : Array.isArray(v) ? 'array' : Number.isInteger(v) ? 'integer' : typeof v;
const isType = (v, t) => t === 'number' ? typeof v === 'number' && Number.isFinite(v) : t === 'integer' ? Number.isInteger(v) : t === 'object' ? v !== null && typeof v === 'object' && !Array.isArray(v) : t === 'array' ? Array.isArray(v) : t === 'null' ? v === null : typeof v === t;
const show = (v) => { const s = JSON.stringify(v); return s === undefined ? 'undefined' : s.length > 40 ? s.slice(0, 37) + '...' : s; };
const FORMATS = { email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/, uri: /^[a-z][a-z0-9+.-]*:\/\/[^\s]+$/i, uuid: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, date: /^\d{4}-\d{2}-\d{2}$/, 'date-time': /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?$/ };
function coerceTo(v, t) {
  if (t === 'number' || t === 'integer') { if (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v.replace(/,/g, '')))) return Number(v.replace(/,/g, '')); if (typeof v === 'boolean') return undefined; }
  if (t === 'string' && (typeof v === 'number' || typeof v === 'boolean')) return String(v);
  if (t === 'boolean' && typeof v === 'string') { const l = v.trim().toLowerCase(); if (l === 'true' || l === 'yes') return true; if (l === 'false' || l === 'no') return false; }
  if (t === 'array' && v !== undefined && v !== null && !Array.isArray(v)) return [v];
  if (t === 'null' && (v === 'null' || v === '')) return null;
  return undefined;
}
export function check(value, schema, { coerce = false, strip = false } = {}) {
  const errors = [], fixes = [];
  function walk(v, s, path) {
    if (s === true || s === undefined) return v; if (s === false) { errors.push({ path, message: 'is not allowed here' }); return v; }
    if (s.nullable && v === null) return v;
    if (s.allOf) for (const sub of s.allOf) v = walk(v, sub, path);
    if (s.anyOf || s.oneOf) {
      const list = s.anyOf ?? s.oneOf; let best = null;
      for (const sub of list) { const r = check(v, sub, { coerce, strip }); if (r.valid) { if (r.value !== v) fixes.push(...r.fixes.map((f) => ({ ...f, path: path + f.path.slice(1) }))); v = r.value; best = 'ok'; break; } }
      if (!best) errors.push({ path, message: `does not match any allowed shape (${list.map((x) => x.type ?? 'object').join(' or ')})` });
      if (!s.type && !s.properties) return v;
    }
    if (s.type !== undefined) {
      const types = Array.isArray(s.type) ? s.type : [s.type];
      if (!types.some((t) => isType(v, t))) {
        let fixed; if (coerce) for (const t of types) { fixed = coerceTo(v, t); if (fixed !== undefined) break; }
        if (fixed !== undefined) { fixes.push({ path, from: v, to: fixed }); v = fixed; }
        else { errors.push({ path, message: `must be ${types.join(' or ')}, but got ${typeOf(v)} ${show(v)}` }); return v; }
      }
    }
    if (s.const !== undefined && JSON.stringify(v) !== JSON.stringify(s.const)) errors.push({ path, message: `must be exactly ${show(s.const)}` });
    if (s.enum && !s.enum.some((e) => JSON.stringify(e) === JSON.stringify(v))) {
      let ci = coerce && typeof v === 'string' ? s.enum.find((e) => typeof e === 'string' && e.toLowerCase() === v.trim().toLowerCase()) : undefined;
      if (ci !== undefined) { fixes.push({ path, from: v, to: ci }); v = ci; } else errors.push({ path, message: `must be one of ${s.enum.map(show).join(', ')}, but got ${show(v)}` });
    }
    if (typeof v === 'string') {
      if (s.minLength !== undefined && v.length < s.minLength) errors.push({ path, message: `must be at least ${s.minLength} characters long` });
      if (s.maxLength !== undefined && v.length > s.maxLength) errors.push({ path, message: `must be at most ${s.maxLength} characters long (got ${v.length})` });
      if (s.pattern && !new RegExp(s.pattern).test(v)) errors.push({ path, message: `must match the pattern ${s.pattern}` });
      if (s.format && FORMATS[s.format] && !FORMATS[s.format].test(v)) errors.push({ path, message: `must be a valid ${s.format}` });
    }
    if (typeof v === 'number') {
      if (s.minimum !== undefined && v < s.minimum) errors.push({ path, message: `must be at least ${s.minimum}` });
      if (s.maximum !== undefined && v > s.maximum) errors.push({ path, message: `must be at most ${s.maximum}` });
      if (typeof s.exclusiveMinimum === 'number' && v <= s.exclusiveMinimum) errors.push({ path, message: `must be greater than ${s.exclusiveMinimum}` });
      if (typeof s.exclusiveMaximum === 'number' && v >= s.exclusiveMaximum) errors.push({ path, message: `must be less than ${s.exclusiveMaximum}` });
      if (s.multipleOf && v % s.multipleOf !== 0) errors.push({ path, message: `must be a multiple of ${s.multipleOf}` });
    }
    if (Array.isArray(v)) {
      if (s.minItems !== undefined && v.length < s.minItems) errors.push({ path, message: `must have at least ${s.minItems} item(s), has ${v.length}` });
      if (s.maxItems !== undefined && v.length > s.maxItems) errors.push({ path, message: `must have at most ${s.maxItems} item(s), has ${v.length}` });
      if (s.uniqueItems && new Set(v.map((x) => JSON.stringify(x))).size !== v.length) errors.push({ path, message: 'must not contain duplicates' });
      if (s.items) v = v.map((x, i) => walk(x, s.items, `${path}[${i}]`));
    }
    if (isType(v, 'object') && (s.properties || s.required || s.additionalProperties !== undefined)) {
      v = { ...v }; const props = s.properties ?? {};
      for (const r of s.required ?? []) if (v[r] === undefined) { if (coerce && props[r]?.default !== undefined) { v[r] = props[r].default; fixes.push({ path: `${path}.${r}`, from: undefined, to: v[r] }); } else errors.push({ path: `${path}.${r}`, message: 'is required but missing' }); }
      for (const [k, sub] of Object.entries(props)) { if (v[k] !== undefined) v[k] = walk(v[k], sub, `${path}.${k}`); else if (coerce && sub.default !== undefined) v[k] = sub.default; }
      for (const k of Object.keys(v)) if (!(k in props)) {
        if (s.additionalProperties === false) { if (strip) { delete v[k]; fixes.push({ path: `${path}.${k}`, from: v[k], to: undefined, removed: true }); } else errors.push({ path: `${path}.${k}`, message: 'is not an allowed field' }); }
        else if (s.additionalProperties && typeof s.additionalProperties === 'object') v[k] = walk(v[k], s.additionalProperties, `${path}.${k}`);
      }
    }
    return v;
  }
  const out = walk(value, schema, '$');
  return { valid: errors.length === 0, errors, value: out, fixes };
}
// Plain-English message to send back to the model.
export function feedback(errors, { max = 10 } = {}) {
  const list = errors.slice(0, max).map((e) => `- ${e.path}: ${e.message}`).join('\n');
  return `Your previous JSON had ${errors.length} problem${errors.length > 1 ? 's' : ''}:\n${list}${errors.length > max ? `\n- ...and ${errors.length - max} more` : ''}\nReturn the corrected JSON only, with no explanation and no code fences.`;
}
export function extractJSON(text) {
  let s = String(text).trim(); const fence = s.match(/```(?:json)?\s*([\s\S]*?)```/i); if (fence) s = fence[1].trim();
  try { return JSON.parse(s); } catch {}
  const i = s.search(/[\[{]/); if (i < 0) throw new Error('no JSON found in the reply'); const open = s[i], close = open === '{' ? '}' : ']'; let depth = 0, inStr = false, esc = false;
  for (let j = i; j < s.length; j++) { const c = s[j]; if (inStr) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') inStr = false; continue; } if (c === '"') inStr = true; else if (c === open) depth++; else if (c === close && --depth === 0) return JSON.parse(s.slice(i, j + 1)); }
  throw new Error('JSON in the reply is incomplete');
}
// callModel(messages) -> Promise<string>. Retries with feedback until the output matches the schema.
export async function guard(callModel, schema, { messages = [], maxTries = 3, coerce = true, strip = true } = {}) {
  const convo = [...messages]; let last;
  for (let attempt = 1; attempt <= maxTries; attempt++) {
    const reply = await callModel(convo); let parsed;
    try { parsed = extractJSON(reply); } catch (e) { last = { valid: false, errors: [{ path: '$', message: e.message }] }; convo.push({ role: 'assistant', content: reply }, { role: 'user', content: feedback(last.errors) }); continue; }
    const r = check(parsed, schema, { coerce, strip }); if (r.valid) return { value: r.value, attempts: attempt, fixes: r.fixes };
    last = r; convo.push({ role: 'assistant', content: reply }, { role: 'user', content: feedback(r.errors) });
  }
  const err = new Error(`llm-schema-check: output still invalid after ${maxTries} tries:\n` + last.errors.map((e) => `- ${e.path}: ${e.message}`).join('\n')); err.errors = last.errors; throw err;
}
export default check;
