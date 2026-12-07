// The editor's art-style menu, in its order (from the editor bundle).
export const STYLE_OPTIONS = Object.freeze([
  'Pixelated', 'Cinematic', 'Comics', 'Anime', '3D Cartoon', 'Cartoon', 'Claymation',
  'Cozy Wholesome', 'Gritty Horror', 'Isometric Sim', 'Hand Sketched', 'Lo-Fi Crude',
  'Modern Vector', 'Cyberpunk Neon', 'Low Poly', 'Noir', 'Watercolor', 'Glassmorphism',
  'Graffiti Street', 'Chibi', 'Fantasy', 'Photorealistic',
]);

function key(label) {
  return String(label || '')
    .toLowerCase()
    .replace(/three d/g, '3d')
    .replace(/[^a-z0-9]/g, '')
    .replace(/^pixel$/, 'pixelated');
}

/** Maps a server enum label ("three d cartoon") or user text to a menu option. */
export function matchStyleOption(label) {
  const wanted = key(label);
  if (!wanted) return '';
  return STYLE_OPTIONS.find((option) => key(option) === wanted) || '';
}
