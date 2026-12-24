'use client';

import { useEffect, useState } from 'react';
import { Mic, Square, TriangleAlert } from 'lucide-react';
import { formatDuration } from '@/components/practice/SessionFrame';
import { Button } from '@/components/ui/button';
import { playUrl, stopClip } from '@/lib/audio-clip';
import type { TakeError } from '@/lib/voice-take';

export type MicState = 'idle' | 'waiting' | 'recording';

const ERROR_TEXT: Record<TakeError, string> = {
  denied: 'Micro bị chặn. Bật lại trong cài đặt trình duyệt.',
  missing: 'Không thấy micro.',
  busy: 'Micro đang bận, thử lại.',
  empty: 'Chưa thu được tiếng, thử lại.',
};

/** URL chỉ sống trong lúc phát, nên thu lại, đổi vai hay rời màn không để sót URL nào phải thu hồi. */
const playTake = (take: Blob) => {
  const url = URL.createObjectURL(take);
  return playUrl(url).finally(() => URL.revokeObjectURL(url));
};

function PlayButton({ label, play, line }: { label: string; play: () => Promise<boolean>; line?: number }) {
  const [playing, setPlaying] = useState(false);
  const text = playing ? 'Dừng' : label;
  return (
    <Button
      type="button"
      size="quiz"
      variant={line ? 'ghost' : 'outline'}
      className={line ? undefined : 'flex-1 px-2'}
      aria-label={line ? `${text}, câu ${line}` : undefined}
      onClick={() => {
        if (playing) return stopClip();
        setPlaying(true);
        // Âm khác chen vào cũng kết thúc lần phát này, nên nút tự trở lại.
        void play().then(() => setPlaying(false));
      }}
    >
      {text}
    </Button>
  );
}

/**
 * Phát giọng mình rồi giọng mẫu; bị dừng giữa chừng thì không phát tiếp giọng mẫu.
 * `line` là số câu khi nút nằm dưới bong bóng, để trình đọc màn hình phân biệt các nút cùng tên.
 */
export function CompareButton({ take, playSample, line }: { take: Blob; playSample: () => Promise<boolean>; line?: number }) {
  return <PlayButton label="So với mẫu" line={line} play={async () => (await playTake(take)) && playSample()} />;
}

function Elapsed() {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setSeconds((value) => value + 1), 1000);
    return () => clearInterval(timer);
  }, []);
  // Ẩn khỏi trình đọc màn hình để tên nút không đổi mỗi giây.
  return <span aria-hidden="true" className="tabular-nums">{formatDuration(seconds)}</span>;
}

/** Các nút nằm cùng hàng flex-wrap với nút "Hiện câu" của nơi gọi. */
export function TakeControls({
  mic,
  take,
  error,
  playSample,
  onRecord,
  onStop,
}: {
  mic: MicState;
  take?: Blob;
  error: TakeError | null;
  /** Bỏ trống khi máy không phát được giọng mẫu của câu. */
  playSample?: () => Promise<boolean>;
  onRecord: () => void;
  onStop: () => void;
}) {
  const ready = mic === 'idle' ? take : undefined;
  return (
    <>
      {/* Thu, Chờ và Dừng là một phần tử, kể cả lúc khóa, để bàn phím và trình đọc không mất chỗ đứng. */}
      <Button
        type="button"
        size="quiz"
        variant={mic === 'recording' ? 'destructive' : 'outline'}
        className="aria-disabled:opacity-50"
        disabled={mic === 'waiting'}
        focusableWhenDisabled
        aria-label={ready ? 'Thu lại' : undefined}
        onClick={(event) => {
          // Nhấp đúp vào Thu không được dừng ngay bản vừa mở, nhấp đúp vào Dừng không được thu lại.
          if (event.detail > 1) return;
          if (mic === 'recording') onStop();
          else onRecord();
        }}
      >
        {mic === 'recording' ? <Square aria-hidden="true" className="size-4 fill-current" /> : <Mic aria-hidden="true" />}
        {mic === 'recording' ? <>Dừng <Elapsed /></> : mic === 'waiting' ? 'Chờ micro' : !ready && 'Thu'}
      </Button>
      {ready && <PlayButton label="Nghe lại" play={() => playTake(ready)} />}
      {ready && playSample && <CompareButton take={ready} playSample={playSample} />}
      <span role="status" className="sr-only">{mic === 'recording' ? 'Đang thu' : ready ? 'Đã thu' : ''}</span>
      {error && (
        <p role="alert" className="order-last flex w-full items-center gap-2 text-sm text-destructive">
          <TriangleAlert aria-hidden="true" className="size-4 shrink-0" />
          {ERROR_TEXT[error]}
        </p>
      )}
    </>
  );
}
