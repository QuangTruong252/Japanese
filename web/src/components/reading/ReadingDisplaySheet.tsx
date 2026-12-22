'use client';

import { Button } from '@/components/ui/button';
import { Sheet, SheetBody, SheetContent, SheetFooter, SheetHeader } from '@/components/ui/sheet';
import { PASSAGE_VOICES, READING_BACKGROUNDS, READING_FONTS, READING_SPEEDS, type ReadingDisplay } from '@/lib/reading-display';
import { cn } from '@/lib/utils';
import { SWATCH } from './display';

const BACKGROUND_LABEL = { auto: 'Theo giao diện', paper: 'Giấy ngà', white: 'Trắng', dark: 'Tối' } as const;
const FONT_LABEL = { mincho: 'Mincho', gothic: 'Gothic' } as const;

const SPEED_LABEL = { 0.75: '0,75×', 0.9: '0,9×', 1: '1×', 1.1: '1,1×' } as const;
const VOICE_LABEL = { female: 'Nữ', male: 'Nam' } as const;

const legend = 'mb-2 text-base font-semibold text-foreground';
const focus = 'has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring';

/**
 * Cài đặt đọc: chỉ áp vào vùng đọc, không đổi theme hay cài đặt chung. Lưu do nơi gọi lo.
 * Không có lớp phủ và không có câu xem trước: bài đọc phía trên đổi ngay theo cài đặt.
 */
export function ReadingDisplaySheet({ open, onOpenChange, display, onChange }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  display: ReadingDisplay;
  onChange: (display: ReadingDisplay) => void;
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      {/* Thấp hơn mặc định để bài đọc phía trên còn thấy được khi chỉnh. */}
      <SheetContent className="max-h-[75dvh]">
        <SheetHeader title="Cài đặt đọc" />
        <SheetBody>
          <div>
            <label htmlFor="reading-font-size" className={legend}>Cỡ chữ</label>
            <input
              id="reading-font-size"
              type="range"
              min={1}
              max={5}
              step={1}
              value={display.fontStep}
              aria-valuetext={`Cỡ ${display.fontStep} trên 5`}
              onChange={(e) => onChange({ ...display, fontStep: Number(e.target.value) as ReadingDisplay['fontStep'] })}
              className="h-11 w-full accent-primary"
            />
            {/* Năm chấm mốc khớp năm nấc; nằm ngoài thanh trượt nên không đổi hành vi hay a11y của input. */}
            <div className="-mt-3 mb-1 flex justify-between px-2" aria-hidden="true">
              {[1, 2, 3, 4, 5].map((n) => <span key={n} className="size-1.5 rounded-full bg-border" />)}
            </div>
            <div className="flex justify-between text-sm text-muted-foreground" aria-hidden="true"><span>A nhỏ</span><span>A lớn</span></div>
          </div>

          <fieldset>
            <legend className={legend}>Màu nền</legend>
            <div className="flex flex-wrap gap-x-5 gap-y-3">
              {READING_BACKGROUNDS.map((value) => (
                <label key={value} className="flex min-h-11 cursor-pointer flex-col items-center gap-1 text-sm">
                  <input type="radio" name="reading-background" className="peer sr-only" checked={display.background === value} onChange={() => onChange({ ...display, background: value })} />
                  <span className={cn('block size-12 rounded-full border-2 border-border peer-checked:border-primary peer-focus-visible:ring-3 peer-focus-visible:ring-ring', SWATCH[value])} />
                  <span className="peer-checked:font-semibold">{BACKGROUND_LABEL[value]}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <fieldset>
            <legend className={legend}>Kiểu chữ</legend>
            <div className="flex gap-3">
              {READING_FONTS.map((value) => (
                <label key={value} className={cn('flex min-h-12 flex-1 cursor-pointer items-center justify-center rounded-xl border border-border bg-card px-4 text-lg has-[:checked]:border-primary has-[:checked]:bg-accent has-[:checked]:text-primary sm:max-w-48', focus, value === 'mincho' && 'jp-display')}>
                  <input type="radio" name="reading-font" className="sr-only" checked={display.font === value} onChange={() => onChange({ ...display, font: value })} />
                  {FONT_LABEL[value]}
                </label>
              ))}
            </div>
          </fieldset>

          <fieldset>
            <legend className={legend}>Tốc độ đọc</legend>
            <div className="flex gap-3">
              {READING_SPEEDS.map((value) => (
                <label key={value} className={cn('flex min-h-12 flex-1 cursor-pointer items-center justify-center rounded-xl border border-border bg-card px-2 text-lg has-[:checked]:border-primary has-[:checked]:bg-accent has-[:checked]:text-primary sm:max-w-48', focus)}>
                  <input type="radio" name="reading-speed" className="sr-only" checked={display.speed === value} onChange={() => onChange({ ...display, speed: value })} />
                  {SPEED_LABEL[value]}
                </label>
              ))}
            </div>
          </fieldset>

          <fieldset>
            <legend className={legend}>Giọng đọc đoạn văn</legend>
            <div className="flex gap-3">
              {PASSAGE_VOICES.map((value) => (
                <label key={value} className={cn('flex min-h-12 flex-1 cursor-pointer items-center justify-center rounded-xl border border-border bg-card px-2 text-lg has-[:checked]:border-primary has-[:checked]:bg-accent has-[:checked]:text-primary sm:max-w-48', focus)}>
                  <input type="radio" name="reading-voice" className="sr-only" checked={display.passageVoice === value} onChange={() => onChange({ ...display, passageVoice: value })} />
                  {VOICE_LABEL[value]}
                </label>
              ))}
            </div>
          </fieldset>
        </SheetBody>
        <SheetFooter>
          <Button size="quiz" className="w-full" onClick={() => onOpenChange(false)}>Xong</Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
