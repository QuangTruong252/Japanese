import { create } from 'zustand';
import type { ExerciseType } from '@/types';
import { DEFAULT_SETTINGS } from '@/lib/settings';

export interface UIState {
  selectedLessons: number[];
  selectedTypes: ExerciseType[];
  questionCount: number;
  setSelectedLessons: (lessons: number[]) => void;
  setSelectedTypes: (types: ExerciseType[]) => void;
  setQuestionCount: (count: number) => void;

  isPlaying: boolean;
  playbackRate: number;
  loopA: number | null;
  loopB: number | null;
  showTranscript: boolean;
  setIsPlaying: (playing: boolean) => void;
  setPlaybackRate: (rate: number) => void;
  setLoopA: (time: number | null) => void;
  setLoopB: (time: number | null) => void;
  setShowTranscript: (show: boolean) => void;

  isSearchOpen: boolean;
  openSearch: () => void;
  closeSearch: () => void;
}

export const useUIStore = create<UIState>((set) => ({
  selectedLessons: [...DEFAULT_SETTINGS.practicePreset.lessons],
  selectedTypes: [...DEFAULT_SETTINGS.practicePreset.types],
  questionCount: DEFAULT_SETTINGS.practicePreset.questionCount,
  setSelectedLessons: (selectedLessons) => set({ selectedLessons }),
  setSelectedTypes: (selectedTypes) => set({ selectedTypes }),
  setQuestionCount: (questionCount) => set({ questionCount }),

  isPlaying: false,
  playbackRate: 1.0,
  loopA: null,
  loopB: null,
  showTranscript: true,
  setIsPlaying: (isPlaying) => set({ isPlaying }),
  setPlaybackRate: (playbackRate) => set({ playbackRate }),
  setLoopA: (loopA) => set({ loopA }),
  setLoopB: (loopB) => set({ loopB }),
  setShowTranscript: (showTranscript) => set({ showTranscript }),

  isSearchOpen: false,
  openSearch: () => set({ isSearchOpen: true }),
  closeSearch: () => set({ isSearchOpen: false }),
}));
