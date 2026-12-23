// Browsers and installed apps keep an icon for as long as its address stays the same. Each name therefore holds the first
// 8 digits of the file's SHA-256, and a changed picture needs a new name here and in public/sw.js.
export const appIcons = {
  small: '/icon-192.e09099dd.png',
  large: '/icon-512.bb8ed6a9.png',
  maskable: '/icon-maskable-512.0693c493.png',
} as const;
