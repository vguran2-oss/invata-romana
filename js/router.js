// Minimaler Hash-Router: #/home, #/settings, #/lesson/<id>, #/review
export function createRouter(routes, onRoute) {
  const parse = () => {
    const parts = location.hash.replace(/^#\/?/, '').split('/');
    const name = routes.includes(parts[0]) ? parts[0] : 'home';
    return { name, param: parts.slice(1).join('/') || null };
  };
  const fire = () => {
    const { name, param } = parse();
    onRoute(name, param);
  };
  window.addEventListener('hashchange', fire);
  return { start: fire, current: parse };
}
