'use client';

import { useEffect, useRef, useState, type CSSProperties } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowRight, Headphones, Volume2 } from 'lucide-react';
import { Furigana } from '@/components/Furigana';
import { AnswerPanel, NextButton } from '@/components/practice/AnswerPanel';
import { SessionHeader, SessionShell } from '@/components/practice/SessionFrame';
import { JpInput } from '@/components/practice/JpInput';
import { Button, buttonVariants } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { db } from '@/lib/db';
import type { DictationSession } from '@/lib/dictation-session';
import { updateDictation } from '@/lib/dictation-store';
import { lessonSetHref } from '@/lib/lesson-set-core';
import { particleHint } from '@/lib/practice-draft';
import { hasClip, playClip, stopClip } from '@/lib/audio-clip';
import { hasJapaneseVoice } from '@/lib/tts';
import { loadSettings } from '@/lib/settings';
import { cn } from '@/lib/utils';
import { maxFuriganaWordEm } from '@/lib/japanese';
import { useStudyNote } from '@/lib/use-study-note';
import { dictationGrammarId, type DictationSentence } from '@/lib/dictation';

const DAILY_HREF = '/nghe-moi-ngay';
const backHref = (session: DictationSession) => session.lessonSet ? lessonSetHref(session.lessonSet.lesson) : DAILY_HREF;
const scopeLabel = (session: DictationSession) => session.lessonSet ? `Bài ${session.lessonSet.lesson}` : `Bài 1–${session.scope}`;

export function DictationRunner({ id }: { id: string }) {
  const result = useLiveQuery(async () => {
    try { return { id, session: await db.dictationSessions.get(id), error: '' }; }
    catch { return { id, session: undefined, error: 'Không đọc được bài nghe. Hãy tải lại trang.' }; }
  }, [id]);
  return (
    <SessionShell>
      {!result || result.id !== id ? <Skeleton className="mt-16 h-80 w-full rounded-xl" /> : !result.session ? (
        <div className="my-auto flex flex-col gap-6 text-center">
          <p role="alert">{result.error || 'Không tìm thấy phiên nghe'}</p>
          <Link href="/nghe-moi-ngay" className={buttonVariants({ size: 'quiz' })}>Về bài nghe</Link>
        </div>
      ) : result.session.completedAt ? <DictationResults session={result.session} /> : (
        <DictationQuestion key={`${id}:${result.session.index}`} session={result.session} />
      )}
    </SessionShell>
  );
}

function DictationQuestion({ session }: { session: DictationSession }) {
  const sentence = session.sentences[session.index];
  const answer = session.answers[session.index];
  const [input, setInput] = useState(session.input);
  const [rate, setRate] = useState(1);
  const [error, setError] = useState('');
  const [audioError, setAudioError] = useState('');
  const [busy, setBusy] = useState(false);
  const [playing, setPlaying] = useState(false);
  const attempt = useRef(0);
  const speechTimeout = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const nextButton = useRef<HTMLButtonElement>(null);
  const router = useRouter();
  const whyVi = useStudyNote({ kind: 'grammar', lesson: sentence.lesson, grammarId: dictationGrammarId(sentence.id) });

  useEffect(() => {
    if (answer) nextButton.current?.focus();
  }, [answer]);
  useEffect(() => () => {
    attempt.current++;
    clearTimeout(speechTimeout.current);
    stopClip();
  }, []);

  async function play() {
    const token = ++attempt.current;
    clearTimeout(speechTimeout.current);
    setAudioError('');
    setPlaying(true);
    try {
      const clip = { source: 'dictation', id: sentence.id, fallbackText: sentence.kana } as const;
      if (!hasClip(clip.source, clip.id) && !await hasJapaneseVoice()) throw new Error('Chưa có giọng Nhật. Hãy cài giọng tiếng Nhật trên thiết bị rồi thử lại.');
      if (attempt.current !== token) return;
      if (loadSettings().soundVolume === 0) throw new Error('Âm lượng trong cài đặt đang bằng 0. Hãy tăng âm lượng rồi thử lại.');
      speechTimeout.current = setTimeout(() => {
        if (token !== attempt.current) return;
        attempt.current++;
        stopClip();
        setPlaying(false);
        setAudioError('Không phát được âm thanh. Hãy bấm nghe để thử lại.');
      }, hasClip(clip.source, clip.id) ? 30000 : 8000);
      const ok = await playClip(clip, rate);
      if (token !== attempt.current) return;
      clearTimeout(speechTimeout.current);
      setPlaying(false);
      if (!ok) setAudioError('Không phát được âm thanh. Hãy bấm nghe để thử lại.');
    } catch (err) {
      if (token !== attempt.current) return;
      setPlaying(false);
      setAudioError(err instanceof Error ? err.message : 'Không phát được âm thanh. Hãy thử lại.');
    }
  }

  async function save(action: 'input' | 'answer' | 'next', value = '') {
    try { await updateDictation(session.id, session.index, action, value); setError(''); }
    catch { setError('Chưa lưu được. Giữ trang này mở và thử lại.'); throw new Error('storage'); }
  }
  async function submit(value: string) {
    if (busy || answer) return;
    setBusy(true);
    try { await save('answer', value); } catch {  }
    finally { setBusy(false); }
  }
  const hint = answer && !answer.correct ? particleHint(answer.value, [sentence.kana, sentence.jp]) : null;

  return (
    <>
      <SessionHeader
        regionLabel="Phiên nghe chép"
        exitLabel="Thoát bài nghe"
        onExit={() => router.push(backHref(session))}
        index={session.index}
        total={session.sentences.length}
        progress={session.answers.length / session.sentences.length}
      />
      <div className="min-h-0 flex-1 overflow-y-auto pb-6">
        <div className="mx-auto flex w-full max-w-xl flex-col gap-6 py-4 sm:py-8">
          <div className="text-center">
            <h1 className="font-serif text-xl font-semibold">{session.lessonSet ? 'Nghe chép' : 'Nghe mỗi ngày'}</h1>
            <p className="mt-2 text-sm text-muted-foreground">{scopeLabel(session)}</p>
          </div>
          <div className="flex flex-col items-center gap-3 py-2 sm:py-5">
            <Button variant="outline" className="size-20 rounded-full" onClick={() => void play()} aria-label={playing ? 'Phát lại câu' : 'Nghe câu'}><Volume2 className="size-8" aria-hidden="true" /></Button>
            <span aria-live="polite" className="text-sm font-medium">{playing ? 'Đang phát…' : 'Nghe câu'}</span>
            <ToggleGroup value={[String(rate)]} onValueChange={(values) => { if (values.length) setRate(Number(values[0])); }} aria-label="Tốc độ đọc" variant="outline">
              <ToggleGroupItem value="0.8" className="min-h-11 px-5">0.8×</ToggleGroupItem>
              <ToggleGroupItem value="1" className="min-h-11 px-5">1.0×</ToggleGroupItem>
            </ToggleGroup>
          </div>
          {audioError && <p role="alert" className="text-sm text-destructive">✕ {audioError}</p>}
          <JpInput label="Câu bạn nghe" value={answer?.value ?? input} onChange={(value) => {
            setInput(value);
            void save('input', value).catch(() => {});
          }} onSubmit={() => { if (input.trim()) void submit(input); }} disabled={!!answer || busy} state={!answer ? 'idle' : answer.correct ? 'correct' : 'incorrect'} />
          {error && <p role="alert" className="text-sm text-destructive">✕ {error}</p>}
          {!answer && (
            <div className="flex flex-col gap-2">
              <Button size="quiz" disabled={!input.trim() || busy} onClick={() => void submit(input)}>Kiểm tra<ArrowRight aria-hidden="true" /></Button>
              <Button variant="ghost" size="quiz" disabled={busy} onClick={() => void submit('')}>Chưa biết</Button>
              {error && <Button variant="outline" size="quiz" onClick={() => void save('input', input).catch(() => {})}>Thử lưu lại</Button>}
            </div>
          )}
        </div>
      </div>
      {answer && (
        <AnswerPanel
          status={answer.correct ? 'correct' : 'incorrect'}
          sentenceJp={sentence.jp}
          sentenceVi={sentence.vi}
          whyVi={whyVi}
          wrongNote={hint ?? undefined}
          footer={(
            <NextButton
              ref={nextButton}
              last={session.index === session.sentences.length - 1}
              disabled={busy}
              onNext={async () => {
                setBusy(true);
                try { await save('next'); } catch {  }
                finally { setBusy(false); }
              }}
            />
          )}
        />
      )}
    </>
  );
}

function DictationResults({ session }: { session: DictationSession }) {
  const [showWrong, setShowWrong] = useState(false);
  const correct = session.answers.filter((a) => a.correct).length;
  const wrong = session.sentences.filter((_, i) => !session.answers[i].correct);
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto py-8">
      <div className="mx-auto my-auto flex w-full max-w-xl flex-col items-center gap-6 py-8 text-center">
        <Headphones className="size-12 text-primary" aria-hidden="true" />
        <h1 className="font-serif text-2xl font-semibold sm:text-3xl">Xong bài nghe</h1>
        <p className="text-sm text-muted-foreground">{session.day.split('-').reverse().join('/')} · {scopeLabel(session)}</p>
        <p className="font-serif text-6xl font-semibold">{correct}<span className="text-3xl text-muted-foreground">/{session.sentences.length}</span></p>
        <p className="text-sm text-muted-foreground">Đúng lần đầu</p>
        {wrong.length > 0 && <Button variant="outline" size="quiz" className="w-full" aria-expanded={showWrong} onClick={() => setShowWrong(!showWrong)}>{showWrong ? 'Ẩn câu sai' : `Xem câu sai (${wrong.length})`}</Button>}
        {showWrong && <div className="flex w-full flex-col gap-6 text-left">{session.sentences.map((sentence, i) => session.answers[i].correct ? null : (
          <section key={sentence.id} className="flex flex-col gap-3 border-t border-border pt-5">
            <p className="text-sm text-muted-foreground">Câu {i + 1} · Bài {sentence.lesson}</p>
            <p className="jp text-destructive">✕ {session.answers[i].value || 'Chưa biết'}</p>
            <Sentence sentence={sentence} />
            <p>{sentence.vi}</p>
          </section>
        ))}</div>}
        <Link href={backHref(session)} className={cn(buttonVariants({ size: 'quiz' }), 'w-full')}>{session.lessonSet ? `Về Bài tập bài ${session.lessonSet.lesson}` : 'Về bài nghe'}<ArrowRight aria-hidden="true" /></Link>
      </div>
    </div>
  );
}

function Sentence({ sentence }: { sentence: DictationSentence }) {
  return (
    <div className="[container-type:inline-size]" style={{ '--dictation-word-em': maxFuriganaWordEm(sentence.jp) + 0.3 } as CSSProperties}>
      <Furigana text={sentence.jp} className="jp-display text-[min(1.5rem,calc(100cqi/var(--dictation-word-em)))] font-bold [&>span]:whitespace-nowrap" />
    </div>
  );
}
