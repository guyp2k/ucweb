export function splitAt({ grid, items }) {
  const players = items.filter((item) => item.type === 'media_player');
  if (players.length !== 1 || players[0].x !== 0 || players[0].width < grid.width) return null;
  const row = players[0].y + players[0].height;
  if (items.some((item) => item.y < row && item.y + item.height > row)) return null;
  return items.some((item) => item.y >= row && item.y < grid.height) ? row : null;
}
