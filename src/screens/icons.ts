// Inline line icons inherit the button's contrast and focus colors.
const paths: Record<string, string> = {
  bluetooth: '<path d="m6 6 12 12-6 5V1l6 5L6 18"/>',
  sound: '<path d="M3 9h4l5-4v14l-5-4H3zM16 8.5q3 3.5 0 7M19 5q6 7 0 14"/>',
  muted: '<path d="M3 9h4l5-4v14l-5-4H3zM17 10l5 5m0-5-5 5"/>',
  settings: '<path d="m9 4 1-2h4l1 2 2 1.2 2.4-.2 2 3.5-1.5 2v3l1.5 2-2 3.5-2.4-.2L15 20l-1 2h-4l-1-2-2-1.2-2.4.2-2-3.5 1.5-2v-3l-1.5-2 2-3.5 2.4.2z"/><circle cx="12" cy="12" r="3.5"/>',
  help: '<circle cx="12" cy="12" r="9.5"/><path d="M9 9a3 3 0 1 1 4.8 2.4c-1.3.9-1.8 1.1-1.8 2.3M12 17h.01"/>',
  tracks: '<path d="M9 17V5l12-2v12M9 9l12-2"/><ellipse cx="5.5" cy="17.5" rx="3.5" ry="3"/><ellipse cx="17.5" cy="15.5" rx="3.5" ry="3"/>',
  play: '<path fill="currentColor" d="M6 4l13 8-13 8z"/>',
  close: '<path d="m6 6 12 12M6 18 18 6"/>',
  pause: '<path stroke-width="4" d="M8 5v14m8-14v14"/>',
  check: '<path d="m4 12 5 5L20 6"/>',
  back: '<path d="M20 12H4m7-7-7 7 7 7"/>',
  next: '<path d="m5 5 7 7-7 7m8-14 7 7-7 7"/>',
  replay: '<path d="M3 4v6h6M3 10a9 9 0 1 1 2 8"/>',
  cube: '<path d="M2.5 6.7 12 1.5l9.5 5.2v10.6L12 22.5l-9.5-5.2zM2.5 6.7 12 12l9.5-5.3M12 12v10.5"/>',
  wave: '<path d="M3 10v4m4-8v12m5-15v18m5-15v12m4-8v4"/>',
}

export function icon(name: string) {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name]}</svg>`
}
