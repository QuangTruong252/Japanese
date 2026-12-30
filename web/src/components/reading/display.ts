import type { ReadingDisplay } from '@/lib/reading-display';

const FONT_SIZE = ['text-sm', 'text-base', 'text-lg', 'text-xl', 'text-2xl'] as const;

const SURFACE = {
  auto: 'bg-background text-foreground',
  paper: 'theme-light bg-background text-foreground',
  white: 'theme-light bg-card text-foreground',
  dark: 'dark bg-background text-foreground',
} as const;

export const SWATCH = {
  auto: 'bg-background',
  paper: 'theme-light bg-background',
  white: 'theme-light bg-card',
  dark: 'dark bg-background',
} as const;

export const surfaceClass = (display: ReadingDisplay) => SURFACE[display.background];

export const jpTextClass = (display: ReadingDisplay) =>
  `${display.font === 'mincho' ? 'jp-display ' : ''}${FONT_SIZE[display.fontStep - 1]} font-medium leading-loose`;
