/** Tạo địa chỉ hash: href('giao-dich', { from }) -> '#/giao-dich?from=...'. Bỏ qua tham số rỗng. */
export function href(route, params = {}) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== '' && v !== null && v !== undefined) p.set(k, v);
  const q = p.toString();
  return `#/${route}${q ? '?' + q : ''}`;
}
export const go = (route, params) => { location.hash = href(route, params); };
export function parseHash(hash = location.hash) {
  const [path, query = ''] = hash.replace(/^#\/?/, '').split('?');
  return { route: path, params: Object.fromEntries(new URLSearchParams(query)) };
}
