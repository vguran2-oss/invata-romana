// Minimaler Hash-Router: #/home, #/settings, ...
export function createRouter(routes, onRoute) {
  const current = () => {
    const name = location.hash.replace(/^#\/?/, '') || 'home';
    return routes.includes(name) ? name : 'home';
  };
  const fire = () => onRoute(current());
  window.addEventListener('hashchange', fire);
  return { start: fire, current };
}
