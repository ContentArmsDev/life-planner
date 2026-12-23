/** Takes Spotify's answer out of the address before the sign-in library sees it, because both use "code". Must be imported first. */
const query = new URLSearchParams(location.search);
const wanted = localStorage.getItem('life-planner-spotify-state');
export const returned = wanted && query.get('state') === wanted ? { code: query.get('code') } : null;
if (returned) {
  localStorage.removeItem('life-planner-spotify-state');
  history.replaceState(null, '', location.pathname + location.hash);
}
