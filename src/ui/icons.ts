/** Hand-drawn line icons shared by the stage rail, tabs, wardrobe and dialogs. */
const P: Record<string, string> = {
  undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>',
  redo: '<path d="m15 14 5-5-5-5"/><path d="M20 9H10a6 6 0 0 0 0 12h3"/>',
  dice: '<rect x="3" y="3" width="18" height="18" rx="4"/><circle cx="8.2" cy="8.2" r="1" fill="currentColor" stroke="none"/><circle cx="15.8" cy="15.8" r="1" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1" fill="currentColor" stroke="none"/><circle cx="15.8" cy="8.2" r="1" fill="currentColor" stroke="none"/><circle cx="8.2" cy="15.8" r="1" fill="currentColor" stroke="none"/>',
  reset: '<path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 4v5h5"/>',
  rotate: '<path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 3v6h-6"/>',
  save: '<path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2Z"/><path d="M7 3v6h9V3"/><path d="M7 21v-8h10v8"/>',
  download: '<path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M4 21h16"/>',
  upload: '<path d="M12 16V4"/><path d="m7 9 5-5 5 5"/><path d="M4 21h16"/>',
  image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.6"/><path d="m21 15-5-5L5 21"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  trash: '<path d="M4 7h16"/><path d="M9 7V4h6v3"/><path d="m6 7 1 14h10l1-14"/><path d="M10 11v6M14 11v6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  check: '<path d="m4 12 5 5L20 6"/>',
  chevronLeft: '<path d="m14 6-6 6 6 6"/>',
  chevronRight: '<path d="m10 6 6 6-6 6"/>',
  speaker: '<path d="M4 9v6h4l5 4V5L8 9H4Z"/><path d="M16 9a4 4 0 0 1 0 6"/><path d="M18.5 6.5a8 8 0 0 1 0 11"/>',
  hanger: '<path d="M12 6a2 2 0 1 1 2-2"/><path d="M12 6v2L3 14.5c-1 .7-.5 2.5 1 2.5h16c1.5 0 2-1.8 1-2.5L12 8"/>',
  camera: '<path d="M4 7h3l1.5-2h7L17 7h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1Z"/><circle cx="12" cy="13" r="3.6"/>',
  sparkles: '<path d="m12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3Z"/><path d="m19 16 .8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8L19 16Z"/>',
  arrowLeft: '<path d="M19 12H5"/><path d="m11 6-6 6 6 6"/>',
  shield: '<path d="M12 3 4.5 6v5.5c0 4.4 3.2 7.9 7.5 9.5 4.3-1.6 7.5-5.1 7.5-9.5V6L12 3Z"/>',
  crown: '<path d="m3 8 4 4 5-7 5 7 4-4-2 11H5L3 8Z"/><path d="M6 22h12"/>',
  tunic: '<path d="m8 3 4 3 4-3 5 4-3 4-2-1v10H8V10l-2 1-3-4 5-4Z"/>',
  cloak: '<path d="M12 3 4 7l2 13h12l2-13-8-4Z"/><path d="M12 3v17"/><path d="M4 7l4 4M20 7l-4 4"/>',
  pauldron: '<path d="M3 15c0-6 4-10 9-10s9 4 9 10l-3 1c0-4-2-6-6-6s-6 2-6 6l-3-1Z"/><path d="M3 15v3h4l1-3M21 15v3h-4l-1-3"/>',
  glove: '<path d="M7 21v-7L5 9c-.5-1.5.7-2.5 2-1.5l2 2V4c0-1.5 2-1.5 2 0v5-6c0-1.5 2-1.5 2 0v6-5c0-1.5 2-1.5 2 0v6-3c0-1.5 2-1.5 2 0v7c0 4-2 7-5 7H7Z"/>',
  boot: '<path d="M8 3h7v10l4.5 3.5c1.5 1 1 4-1 4H5c-1.2 0-2-.8-2-2v-3l5-4V3Z"/><path d="M8 15h8"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6"/><circle cx="12" cy="7.5" r=".8" fill="currentColor" stroke="none"/>',
  eye: '<path d="M2 12s3.8-7 10-7 10 7 10 7-3.8 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
  zoom: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5M8 10.5h5M10.5 8v5"/>',
  body: '<circle cx="12" cy="4.5" r="2.2"/><path d="M8 8h8l2.5 6-3 1-1-3v9h-3v-6h-1v6H7.5v-9l-1 3-3-1L8 8Z"/>',
  resetView: '<path d="M4 8V4h4M20 8V4h-4M4 16v4h4M20 16v4h-4"/>',
  downloadCard: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M12 8v6"/><path d="m9 11 3 3 3-3"/>',
  message: '<path d="M21 12a8 8 0 0 1-8 8H4l3-3a8 8 0 1 1 14-5Z"/>',
  book: '<path d="M3 5c3-1 6-1 9 1 3-2 6-2 9-1v14c-3-1-6-1-9 1-3-2-6-2-9-1V5Z"/><path d="M12 6v14"/>',
  wand: '<path d="m4 20 12-12"/><path d="m14 6 4 4"/><path d="m18 3 .7 2 2 .7-2 .7L18 9l-.7-2.3-2-.7 2-.7.7-2ZM6 4l.5 1.5L8 6l-1.5.5L6 8l-.5-1.5L4 6l1.5-.5L6 4Z"/>',
};

export type IconName = keyof typeof P;

export function icon(name: string, size = 18, className = ''): string {
  const body = P[name] ?? P.info;
  return `<svg class="icon ${className}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
}

export function genderIcon(gender: 'male' | 'female', size = 48): string {
  const body =
    gender === 'male'
      ? '<circle cx="9.5" cy="14.5" r="5.8"/><path d="M13.8 10.2 21 3M15 3h6v6"/>'
      : '<circle cx="12" cy="9" r="6"/><path d="M12 15v7M8.5 19h7"/>';
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
}

export function slotIcon(slot: string, size = 24): string {
  const map: Record<string, string> = { head: 'crown', cape: 'cloak', shoulder: 'pauldron', body: 'tunic', hands: 'glove', legs: 'boot' };
  return icon(map[slot] ?? 'hanger', size);
}
