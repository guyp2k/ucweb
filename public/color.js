export function colorAt(dx, dy, radius) {
  const saturation = Math.round(Math.min(1, Math.hypot(dx, dy) / radius) * 255);
  if (saturation === 0) return { hue: 0, saturation };
  const degrees = (Math.atan2(dx, -dy) * 180) / Math.PI;
  return { hue: Math.round((degrees + 360) % 360) % 360, saturation };
}

export function spotFor({ hue, saturation }) {
  const angle = (hue * Math.PI) / 180;
  const distance = saturation / 255;
  return { x: Math.sin(angle) * distance, y: -Math.cos(angle) * distance };
}

export const cssColor = ({ hue, saturation }) => `hsl(${hue} 100% ${100 - (saturation / 255) * 50}%)`;
