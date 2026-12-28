'use client';

import { useEffect, useReducer, useRef, useState, useSyncExternalStore } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, Check, X } from 'lucide-react';
import { Furigana } from '@/components/Furigana';
import { SoftScene, TornCard } from '@/components/PaperKit';
import { Button } from '@/components/ui/button';
import { StepProgress } from '@/components/ui/progress';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { SessionShell } from '@/components/practice/SessionFrame';
import { DialogueBubble } from '@/components/dialogue/DialogueBubble';
import { CompareButton, TakeControls, type MicState } from '@/components/dialogue/TakeControls';
import { RoleAvatar } from '@/components/dialogue/RoleAvatar';
import { verticalRoleIndex } from '@/components/dialogue/role-navigation';
import { createRolePlay, rolePlayView, stepRolePlay, type RolePlayAction } from '@/lib/roleplay';
import { rolePitch } from '@/lib/kaiwa';
import { toKanaSentence } from '@/lib/japanese';
import { clipEvents, listenAvailable, playClip, stopClip } from '@/lib/audio-clip';
import { hasJapaneseVoice } from '@/lib/tts';
import { cn } from '@/lib/utils';
import { takeRecorder, takeSupported, type TakeError } from '@/lib/voice-take';
import type { Dialogue } from '@/types';

const cancelSpeech = stopClip;

const clipOf = (dialogue: Dialogue, index: number) => ({ source: 'dialogues', id: `${dialogue.id}-${index + 1}` }) as const;
const playLine = (dialogue: Dialogue, index: number) => {
  const line = dialogue.lines[index];
  const clip = { ...clipOf(dialogue, index), fallbackText: line.kana ?? toKanaSentence(line.jp) };
  return playClip(clip, 1, undefined, rolePitch(dialogue.roles, line.speaker));
};

function subscribeWideScreen(onChange: () => void) {
  const media = window.matchMedia('(min-width: 768px)');
  media.addEventListener('change', onChange);
  return () => media.removeEventListener('change', onChange);
}
const getWideScreen = () => window.matchMedia('(min-width: 768px)').matches;
const getWideScreenServer = () => false;

export function RolePlay({ dialogue, lessonNum }: { dialogue: Dialogue; lessonNum: number }) {
  const router = useRouter();
  const wideScreen = useSyncExternalStore(subscribeWideScreen, getWideScreen, getWideScreenServer);
  const [state, dispatch] = useReducer(
    (current: ReturnType<typeof createRolePlay>, action: RolePlayAction) => stepRolePlay(dialogue, current, action),
    dialogue,
    createRolePlay,
  );
  const [hasVoice, setHasVoice] = useState(false);
  const [mic, setMic] = useState<MicState>('idle');
  const [takeError, setTakeError] = useState<TakeError | null>(null);
  const [takes, setTakes] = useState<Record<number, Blob>>({});
  const advancing = useRef(false);
  const leaving = useRef(false);
  const scrollArea = useRef<HTMLDivElement>(null);
  const revealedLine = useRef<number | null>(null);
  const view = rolePlayView(dialogue, state);
  const { speechStart, speechEnd } = view;
  const role = dialogue.roles.find((item) => item.id === state.roleId)!;
  const currentIndex = state.phase === 'session' ? state.index : null;
  const revealed = state.phase === 'session' && state.revealed;

  useEffect(() => {
    let alive = true;
    hasJapaneseVoice().then((available) => {
      if (alive) setHasVoice(available);
    });
    return () => {
      alive = false;
      takeRecorder.cancel();
      cancelSpeech();
    };
  }, []);

  useEffect(() => {
    if (mic !== 'recording') return;
    // Khóa màn hay chuyển app: không để micro mở phía sau.
    const stopWhenHidden = () => { if (document.hidden) void takeRecorder.stop(); };
    stopWhenHidden();
    document.addEventListener('visibilitychange', stopWhenHidden);
    return () => document.removeEventListener('visibilitychange', stopWhenHidden);
  }, [mic]);

  useEffect(() => {
    const canListen = listenAvailable(hasVoice, dialogue.lines.map((_, i) => clipOf(dialogue, i)));
    // Giọng máy nạp xong muộn làm effect chạy lại, có thể đúng lúc micro đang mở.
    if (!canListen || speechStart === speechEnd || takeRecorder.active()) return;
    let active = true;
    let index = speechStart;
    const playNext = () => {
      if (!active || index >= speechEnd) return;
      clipEvents(playLine(dialogue, index++)).addEventListener('end', playNext);
    };
    playNext();
    return () => {
      active = false;
      cancelSpeech();
    };
  }, [speechStart, speechEnd, hasVoice, dialogue]);

  useEffect(() => {
    const area = scrollArea.current;
    if (!area) return;
    const line = revealedLine.current === null ? null : area.querySelector(`[data-line-index="${revealedLine.current}"]`);
    // Giữ câu vừa mở trong tầm nhìn khi phần đối thoại tiếp theo được thêm vào.
    if (line) area.scrollTop += line.getBoundingClientRect().top - area.getBoundingClientRect().top;
    else area.scrollTop = area.scrollHeight;
    revealedLine.current = null;
  }, [currentIndex, revealed, state.phase]);

  const record = async () => {
    if (currentIndex === null || takeRecorder.active()) return;
    cancelSpeech();
    setMic('waiting');
    setTakeError(null);
    const take = await takeRecorder.record(() => setMic('recording'));
    setMic('idle');
    if (!take) return;
    if ('error' in take) setTakeError(take.error);
    else setTakes((current) => ({ ...current, [currentIndex]: take.blob }));
  };
  const exit = () => {
    leaving.current = true;
    takeRecorder.cancel();
    cancelSpeech();
    router.push(`/hoc/${lessonNum}#hoi-thoai`);
  };
  const advance = async () => {
    if (advancing.current) return;
    cancelSpeech();
    if (takeRecorder.active()) {
      // Câu tiếp theo tự phát tiếng nên phải chờ micro tắt; khóa để lần bấm thứ hai không nhảy thêm một lượt.
      advancing.current = true;
      await takeRecorder.stop();
      advancing.current = false;
      if (leaving.current) return;
    }
    setTakeError(null);
    revealedLine.current = state.phase === 'session' && !state.revealed ? state.index : null;
    dispatch({ type: 'next' });
  };
  const changeRole = () => {
    cancelSpeech();
    setTakes({});
    dispatch({ type: 'change-role' });
  };

  const sampleOf = (index: number) =>
    listenAvailable(hasVoice, [clipOf(dialogue, index)]) ? () => playLine(dialogue, index) : undefined;
  // Màn luôn mở ở bước chọn vai, nên kiểm tra trình duyệt ở đây không làm lệch HTML dựng sẵn.
  const canTake = state.phase === 'session' && !state.revealed && takeSupported();
  const hasTake = canTake && mic === 'idle' && takes[state.index] !== undefined;

  return (
    <SessionShell className="md:max-w-3xl lg:max-w-5xl">
      <header className="flex shrink-0 flex-col gap-2 py-3">
        <div className="flex items-center gap-4">
          <Button type="button" variant="ghost" size="quiz" onClick={exit} aria-label="Thoát về bài">
            <X aria-hidden="true" data-icon="inline-start" />
            Thoát
          </Button>
          {state.phase === 'session' && (
            <>
              <StepProgress step={view.count} done={view.count} total={view.total} label="Tiến độ hội thoại" className="flex-1" />
              <span className="text-sm tabular-nums text-muted-foreground">{view.progress}</span>
            </>
          )}
        </div>
        {state.phase === 'session' && (
          <h1 className="text-center text-sm text-muted-foreground">
            {dialogue.title.vi} · vai <Furigana text={role.name} zoomable={false} />
          </h1>
        )}
      </header>

      {state.phase === 'pick' && (
        <>
          <div className="scroll-fade min-h-0 flex-1 overflow-y-auto pb-4">
            <div className="lg:grid lg:grid-cols-[minmax(0,38fr)_minmax(0,62fr)] lg:items-start lg:gap-8">
              <div>
                {dialogue.illustration && (
                  <SoftScene asset={dialogue.illustration} sizes="(min-width: 1024px) 380px, (min-width: 672px) 672px, 100vw" imageClassName="aspect-[16/10] h-auto object-[50%_45%] md:aspect-auto md:h-[30dvh] lg:aspect-[16/10] lg:h-auto" />
                )}
                <h1 className="mt-4 text-center font-serif text-2xl font-semibold sm:text-3xl">{dialogue.title.vi}</h1>
                <p className="mt-2 text-center text-sm text-muted-foreground">Bài {lessonNum} · {view.total} câu</p>
              </div>
              <div>
                <h2 id="roleplay-pick-label" className="mb-3 mt-8 text-lg font-semibold lg:mt-0">Chọn vai</h2>
                <ToggleGroup
                  orientation={wideScreen ? 'horizontal' : 'vertical'}
                  onKeyDownCapture={(event) => {
                    if (!wideScreen || (event.key !== 'ArrowUp' && event.key !== 'ArrowDown')) return;
                    const buttons = Array.from(event.currentTarget.querySelectorAll('button'));
                    const index = buttons.indexOf(event.target as HTMLButtonElement);
                    if (index < 0) return;
                    event.preventDefault();
                    event.stopPropagation();
                    buttons[verticalRoleIndex(index, buttons.length, event.key)]?.focus();
                  }}
                  variant="outline"
                  spacing={3}
                  value={[state.roleId]}
                  onValueChange={(values) => {
                    if (values[0]) dispatch({ type: 'select', roleId: values[0] });
                  }}
                  aria-labelledby="roleplay-pick-label"
                  className="w-full md:grid md:grid-cols-2"
                >
                  {dialogue.roles.map((item) => (
                    <ToggleGroupItem key={item.id} value={item.id} className={cn('h-auto min-h-20 w-full justify-start gap-3 whitespace-normal rounded-xl p-4 md:relative md:min-h-48 md:flex-col md:justify-center md:gap-4', state.roleId === item.id && 'border-primary')}>
                      <RoleAvatar role={item} size={40} className="md:size-24" />
                      <span className="flex min-w-0 flex-1 flex-col items-start gap-1 text-left md:flex-none md:items-center md:text-center md:text-xl">
                        <Furigana text={item.name} zoomable={false} />
                        <span className="text-sm text-muted-foreground">{dialogue.lines.filter((line) => line.speaker === item.id).length} câu</span>
                      </span>
                      {state.roleId === item.id && <Check aria-hidden="true" className="size-5 shrink-0 text-primary md:absolute md:right-3 md:top-3" />}
                    </ToggleGroupItem>
                  ))}
                </ToggleGroup>
              </div>
            </div>
          </div>
          <footer className="shrink-0 py-4 md:mx-auto md:w-full md:max-w-[40rem]">
            <Button type="button" size="quiz" className="w-full" onClick={() => dispatch({ type: 'start' })}>
              Bắt đầu <ArrowRight aria-hidden="true" data-icon="inline-end" />
            </Button>
          </footer>
        </>
      )}

      {state.phase === 'session' && (
        <>
          <div ref={scrollArea} role="region" aria-label="Đoạn hội thoại" tabIndex={0} className="scroll-fade min-h-0 flex-1 overflow-y-auto rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-inset focus-visible:ring-ring md:mx-auto md:w-full md:max-w-[47.5rem]">
            {/* Các nút loa trong hội thoại bị khóa khi micro mở để không tiếng nào phát chồng lên bản thu. */}
            <ol inert={mic !== 'idle'} aria-live="polite" aria-relevant="additions text" className="flex flex-col gap-6 py-5 md:gap-8">
              {view.visibleLines.map(({ line, index, isOwn, hidden }) => {
                const speaker = dialogue.roles.find((item) => item.id === line.speaker)!;
                if (hidden) {
                  return (
                    <li key={index} data-line-index={index} className={cn('flex w-[90%] min-w-0 flex-col gap-2', isOwn && 'ml-auto items-end')}>
                      <div className={cn('flex items-center gap-2', isOwn && 'flex-row-reverse')}>
                        <RoleAvatar role={speaker} size={32} />
                        <Furigana text={speaker.name} zoomable={false} className="text-sm font-medium" />
                      </div>
                      <div className="w-full min-w-0 rounded-2xl border border-dashed border-primary bg-background p-4 sm:p-5">
                        <p className="mb-3 text-sm font-semibold text-primary">Lượt của bạn</p>
                        <p className="leading-relaxed md:text-lg">{line.translation.vi}</p>
                      </div>
                    </li>
                  );
                }
                const take = isOwn ? takes[index] : undefined;
                const playSample = sampleOf(index);
                return (
                  <li key={index} data-line-index={index} className="min-w-0">
                    <DialogueBubble
                      role={speaker}
                      clipId={clipOf(dialogue, index).id}
                      line={line}
                      side={isOwn ? 'right' : 'left'}
                      pitch={rolePitch(dialogue.roles, line.speaker)}
                    />
                    {take && playSample && (
                      // Chữ trên nút đổi khi phát; không để vùng đọc tự động nói chen vào tiếng đang nghe.
                      <div aria-live="off" className="flex justify-end">
                        <CompareButton line={index + 1} take={take} playSample={playSample} />
                      </div>
                    )}
                  </li>
                );
              })}
            </ol>
          </div>
          <footer className="shrink-0 py-4 md:mx-auto md:w-full md:max-w-[40rem]">
            <TornCard className="flex flex-wrap gap-2 p-3 sm:p-4">
              {canTake && (
                <TakeControls
                  mic={mic}
                  take={takes[state.index]}
                  error={takeError}
                  playSample={sampleOf(state.index)}
                  onRecord={() => void record()}
                  onStop={() => void takeRecorder.stop()}
                />
              )}
              <Button type="button" size="quiz" className={cn('flex-1', hasTake && 'basis-full')} onClick={() => void advance()}>
                {view.buttonLabel} <ArrowRight aria-hidden="true" data-icon="inline-end" />
              </Button>
            </TornCard>
          </footer>
        </>
      )}

      {state.phase === 'done' && (
        <div className="scroll-fade flex min-h-0 flex-1 flex-col items-center justify-center gap-6 overflow-y-auto py-8 text-center">
          <RoleAvatar role={role} size={48} />
          <h1 className="font-serif text-3xl font-semibold">Xong</h1>
          <p className="text-sm text-muted-foreground">Vai <Furigana text={role.name} zoomable={false} /> · {view.total} câu</p>
          <div className="mt-2 flex w-full max-w-sm flex-col gap-3">
            <Button type="button" size="quiz" onClick={changeRole}>Đổi vai</Button>
            <Button type="button" size="quiz" variant="outline" onClick={exit}>Về bài</Button>
          </div>
        </div>
      )}
    </SessionShell>
  );
}
