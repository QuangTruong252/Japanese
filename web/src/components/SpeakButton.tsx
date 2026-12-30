'use client';

import { useEffect, useRef, useState } from 'react';
import { Loader2, Volume2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { createLatest, hasClip, playClip, type ClipSource } from '@/lib/audio-clip';
import { hasJapaneseVoice, speak } from '@/lib/tts';
import { cn } from '@/lib/utils';

export function SpeakButton({
  text,
  label,
  visibleLabel,
  iconClassName,
  className,
  pitch,
  clip,
  rate,
}: {
  text: string;
  label: string;
  visibleLabel?: string;
  iconClassName?: string;
  className?: string;
  pitch?: number;
  clip?: { source: ClipSource; id: string };
  rate?: number;
}) {
  const [hasVoice, setHasVoice] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const latest = useRef(createLatest());

  useEffect(() => {
    let alive = true;
    hasJapaneseVoice().then((ok) => {
      if (alive) setHasVoice(ok);
    });
    return () => {
      alive = false;
    };
  }, []);

  const hasMp3 = clip !== undefined && hasClip(clip.source, clip.id);
  if (!hasVoice && !hasMp3) return null;

  const handleClick = () => {
    const isLatest = latest.current();
    const done = () => { if (isLatest()) setSpeaking(false); };
    if (clip) {
      setSpeaking(true);
      void playClip({ ...clip, fallbackText: text }, rate ?? 1, undefined, pitch).then(done);
      return;
    }
    const utterance = speak(text, rate, undefined, pitch);
    if (!utterance) return;
    setSpeaking(true);
    utterance.addEventListener('end', done);
    utterance.addEventListener('error', done);
  };

  return (
    <Button
      type="button"
      variant="ghost"
      size="quiz"
      className={cn('w-12 px-0', visibleLabel && 'w-auto gap-2 px-3', className)}
      aria-label={visibleLabel ? `${visibleLabel}: ${label}` : `Phát âm ${label}`}
      onClick={handleClick}
    >
      {speaking ? (
        <Loader2 className={cn('motion-safe:animate-spin', iconClassName)} />
      ) : (
        <Volume2 className={iconClassName} />
      )}
      {visibleLabel && <span>{visibleLabel}</span>}
    </Button>
  );
}
