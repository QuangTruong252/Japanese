export const READING_DISPLAY_KEY = 'jp:reading-display';

export const READING_BACKGROUNDS = ['auto', 'paper', 'white', 'dark'] as const;
export const READING_FONTS = ['mincho', 'gothic'] as const;

export const READING_SPEEDS = [0.75, 0.9, 1, 1.1] as const;
export const PASSAGE_VOICES = ['female', 'male'] as const;

export interface ReadingDisplay {
  fontStep: 1 | 2 | 3 | 4 | 5;
  background: (typeof READING_BACKGROUNDS)[number];
  font: (typeof READING_FONTS)[number];
  speed: (typeof READING_SPEEDS)[number];
  passageVoice: (typeof PASSAGE_VOICES)[number];
}

export const DEFAULT_READING_DISPLAY: ReadingDisplay = { fontStep: 3, background: 'auto', font: 'mincho', speed: 1, passageVoice: 'female' };

export function parseReadingDisplay(raw: string | null): ReadingDisplay {
  try {
    const c = JSON.parse(raw ?? '') as Record<string, unknown> | null;
    const speed = c?.speed ?? DEFAULT_READING_DISPLAY.speed;
    const passageVoice = c?.passageVoice ?? DEFAULT_READING_DISPLAY.passageVoice;
    if (c && c.version === 1 && Number.isInteger(c.fontStep) && (c.fontStep as number) >= 1 && (c.fontStep as number) <= 5 &&
        READING_BACKGROUNDS.includes(c.background as ReadingDisplay['background']) && READING_FONTS.includes(c.font as ReadingDisplay['font']) &&
        READING_SPEEDS.includes(speed as ReadingDisplay['speed']) && PASSAGE_VOICES.includes(passageVoice as ReadingDisplay['passageVoice'])) {
      return { fontStep: c.fontStep as ReadingDisplay['fontStep'], background: c.background as ReadingDisplay['background'], font: c.font as ReadingDisplay['font'], speed: speed as ReadingDisplay['speed'], passageVoice: passageVoice as ReadingDisplay['passageVoice'] };
    }
  } catch {
  }
  return DEFAULT_READING_DISPLAY;
}

export function loadReadingDisplay(): ReadingDisplay {
  try {
    return parseReadingDisplay(window.localStorage.getItem(READING_DISPLAY_KEY));
  } catch {
    return DEFAULT_READING_DISPLAY;
  }
}

export function saveReadingDisplay(display: ReadingDisplay): boolean {
  try {
    window.localStorage.setItem(READING_DISPLAY_KEY, JSON.stringify({ version: 1, ...display }));
    return true;
  } catch {
    return false;
  }
}
