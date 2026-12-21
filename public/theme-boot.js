(() => {
  let saved = null;
  try {
    saved = localStorage.getItem('ucweb.theme');
  } catch {
    saved = null;
  }
  if (saved && /^[a-z0-9-]+$/.test(saved)) {
    document.documentElement.dataset.theme = saved;
    document.getElementById('theme-css').href = `/themes/${saved}/theme.css`;
  }
  let cards = null;
  try {
    cards = localStorage.getItem('ucweb.cards');
  } catch {
    cards = null;
  }
  if (cards === 'compact' || cards === 'large') document.documentElement.dataset.cards = cards;
})();
