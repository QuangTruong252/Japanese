'use client';

import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { Tabs } from '@base-ui/react/tabs';
import { useLiveQuery } from 'dexie-react-hooks';
import { LayoutGrid, List, SlidersHorizontal, Table2 } from 'lucide-react';
import { BookmarkButton } from '@/components/BookmarkButton';
import { Furigana } from '@/components/Furigana';
import { Illustration } from '@/components/Illustration';
import { PitchAccent } from '@/components/PitchAccent';
import { SpeakButton } from '@/components/SpeakButton';
import { AdjectiveNaBadge, VerbGroupBadge } from '@/components/VerbGroupBadge';
import { DialogueReader } from '@/components/dialogue/DialogueReader';
import { SPEAK_CLASS } from '@/components/dialogue/reader-styles';
import { Chip } from '@/components/PaperKit';
import { SettingsGroup } from '@/components/settings/SettingRow';
import { SettingSwitch } from '@/components/settings/SettingSwitch';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitleBar, DialogTrigger } from '@/components/ui/dialog';
import { db } from '@/lib/db';
import { AUDIO_IMPORT_ENABLED } from '@/lib/features';
import { formatOptionalBrackets, maxFuriganaWordEm, parseFurigana, stripFurigana } from '@/lib/japanese';
import { parseLessonHash } from '@/lib/lesson-links';
import { defaultMasuPitch } from '@/lib/pitch';
import { groupVocab, vocabTargetId, type VocabFilter } from '@/lib/vocab-filter';
import type { LessonTab } from '@/lib/lesson-links';
import { DEFAULT_SETTINGS, getSettingsSnapshot, saveSettings, subscribeSettings } from '@/lib/settings';
import { cn } from '@/lib/utils';
import type { Dialogue, VocabWord } from '@/types';

type TabValue = LessonTab;
type TabVocabFilter = VocabFilter | 'saved';

const FILTERS: { value: TabVocabFilter; label: string; empty: string }[] = [
  { value: 'all', label: 'Tất cả', empty: 'Bài này chưa có từ vựng' },
  { value: 'new', label: 'Chưa học', empty: 'Không còn từ chưa học' },
  { value: 'reviewing', label: 'Đang ôn', empty: 'Chưa có từ đang ôn' },
  { value: 'hard', label: 'Từ khó', empty: 'Chưa có từ khó' },
  { value: 'saved', label: 'Đã lưu', empty: 'Chưa lưu từ nào trong bài này' },
];

const VERB_GROUP: Record<string, number> = { 'verb-godan': 1, 'verb-ichidan': 2, 'verb-irregular': 3 };

const TAB_LABELS: { value: TabValue; label: string }[] = [
  { value: 'tu-vung', label: 'Từ vựng' },
  { value: 'ngu-phap', label: 'Ngữ pháp' },
  { value: 'hoi-thoai', label: 'Hội thoại' },
  { value: 'kanji', label: 'Kanji' },
  ...(AUDIO_IMPORT_ENABLED ? [{ value: 'nghe' as const, label: 'Nghe' }] : []),
];

// Chừa chỗ cho các thanh dính (quay lại 44 px, tab ~68 px, thêm dải từ vựng ~44 px) để đích cuộn không bị che.
const VOCAB_TARGET = 'scroll-mt-40';

/** Đích cuộn chờ sau commit: phần tử theo id (null = đầu thanh tab) hoặc đầu panel đang hiện khi thanh dính. */
type PendingScroll = { id: string | null } | 'panel';

function InlineRuby({ text }: { text: string }) {
  return (
    <>
      {parseFurigana(text).map((seg, i) =>
        seg.ruby ? (
          <ruby key={i} className="ruby-align-center">
            {seg.base}
            <rt className="select-none text-[0.65em] font-medium">{seg.ruby}</rt>
          </ruby>
        ) : (
          <span key={i}>{seg.base}</span>
        ),
      )}
    </>
  );
}

function VocabBadges({ w }: { w: VocabWord }) {
  const group = VERB_GROUP[w.type];
  return (
    <>
      {group && <VerbGroupBadge group={group} compact />}
      {w.type === 'adjective-na' && <AdjectiveNaBadge />}
    </>
  );
}

// Lọc chỉ có ở md trở lên: ẩn bằng CSS để mobile giữ nguyên và neo hội thoại vẫn có trong DOM.
function VocabItem({
  w,
  view,
  targetId,
  lessonNum,
  bookmarked,
  showPitchAccent,
  anchor,
  filteredOut,
}: {
  w: VocabWord;
  view: 'list' | 'grid';
  targetId: string;
  lessonNum: number;
  bookmarked: boolean;
  showPitchAccent: boolean;
  anchor?: string;
  filteredOut?: boolean;
}) {
  const group = VERB_GROUP[w.type];
  const speakLabel = stripFurigana(formatOptionalBrackets(w.word));
  const primaryPitch = w.pitch?.[0];
  const masuPitch = w.verbForms ? (w.masuPitch?.[0] ?? defaultMasuPitch(w.verbForms.masuKana) ?? undefined) : undefined;
  const meaning = w.meaning.vi ? (
    <span className="translation">{w.meaning.vi}</span>
  ) : (
    <span className="italic opacity-50">Chưa có bản dịch</span>
  );

  const dialogueLink = anchor && (
    <a
      href={`#${anchor}`}
      className="inline-flex min-h-11 items-center text-xs font-medium text-primary underline-offset-4 hover:underline"
    >
      Trong hội thoại ›
    </a>
  );

  if (view === 'grid') {
    const wordEm = w.illustration ? 0 : maxFuriganaWordEm(w.word);
    // Cụm dài (câu chào, câu hỏi) co trong một cột sẽ nhỏ quá khó đọc, nên cho chiếm hai cột.
    const wide = wordEm > 6;
    return (
      <div
        id={`vocab-${w.id}`}
        className={cn(
          'rounded-xl border border-border bg-card p-2',
          wide && 'col-span-2',
          VOCAB_TARGET,
          filteredOut && 'hidden',
        )}
      >
        <div
          className={cn(
            'relative rounded-lg bg-secondary',
            wide ? 'aspect-[2/1]' : 'aspect-square',
            w.illustration && 'overflow-hidden',
          )}
        >
          {w.illustration ? (
            <Illustration
              asset={w.illustration}
              sizes="(min-width: 1280px) 200px, (min-width: 1024px) 240px, (min-width: 640px) 30vw, 45vw"
              className="size-full object-cover"
            />
          ) : (
            // Cụm không ngắt được, nên co cỡ chữ theo bề rộng ô thay vì cắt chữ. cqi phải đặt ở phần tử con:
            // trên chính container nó tính theo khung nhìn.
            // pb-12 chừa chỗ cho nút loa ở góc dưới để chữ không bị đè.
            <div className="@container flex size-full items-center justify-center px-2 pb-12 pt-2 text-center text-foreground">
              <span style={{ fontSize: `min(1.5rem, ${(100 / Math.max(1, wordEm)).toFixed(2)}cqi)` }}>
                <Furigana text={w.word} className="jp-display font-bold" />
              </span>
            </div>
          )}
          <div className="absolute bottom-2 right-2 flex items-center gap-1">
            <BookmarkButton
              kind="vocab"
              targetId={targetId}
              lesson={lessonNum}
              label={speakLabel}
              bookmarked={bookmarked}
              className={SPEAK_CLASS}
            />
            <SpeakButton
              text={w.kana}
              label={speakLabel}
              className={SPEAK_CLASS}
            />
          </div>
        </div>
        <div className="space-y-1 px-1 pb-1 pt-2">
          {(w.illustration || group || w.type === 'adjective-na') && (
            <div className="flex flex-wrap items-center gap-2">
              {w.illustration && (
                <span className="jp text-lg font-semibold text-foreground">
                  <Furigana text={w.word} />
                </span>
              )}
              <VocabBadges w={w} />
            </div>
          )}
          {showPitchAccent && primaryPitch !== undefined && (
            <p className="text-sm text-foreground/80">
              <PitchAccent kana={w.kana} accent={primaryPitch} />
            </p>
          )}
          {w.hanviet && (
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              {w.hanviet}
            </p>
          )}
          <p className="text-base font-medium leading-relaxed text-foreground">{meaning}</p>
          {w.notes?.vi && (
            <p className="text-sm leading-relaxed text-muted-foreground">
              <InlineRuby text={w.notes.vi} />
            </p>
          )}
          {dialogueLink}
        </div>
      </div>
    );
  }

  const hasNotesOrDialogue = Boolean(w.notes?.vi || dialogueLink);

  return (
    <div id={`vocab-${w.id}`} className={cn('p-3.5 sm:p-4', VOCAB_TARGET, filteredOut && 'hidden')}>
      <div className="flex items-center gap-3.5">
        {w.illustration && (
          <Illustration
            asset={w.illustration}
            sizes="112px"
            className="size-24 shrink-0 rounded-xl bg-secondary object-cover sm:size-28"
          />
        )}
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="jp text-2xl font-bold leading-tight text-foreground">
                  <Furigana text={w.word} className="leading-tight!" />
                </span>
                <VocabBadges w={w} />
              </div>
              {((showPitchAccent && primaryPitch !== undefined) || w.verbForms) && (
                <div className="mt-1 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                  {showPitchAccent && primaryPitch !== undefined && (
                    <PitchAccent kana={w.kana} accent={primaryPitch} className="text-base text-foreground/85" />
                  )}
                  {showPitchAccent && primaryPitch !== undefined && w.verbForms && (
                    <span aria-hidden="true" className="text-muted-foreground/60">·</span>
                  )}
                  {w.verbForms && (
                    <span className="text-sm text-muted-foreground">
                      masu:{' '}
                      <span className="font-medium text-foreground/90">
                        <InlineRuby text={w.verbForms.masu} />
                      </span>
                      {showPitchAccent && masuPitch !== undefined && (
                        <PitchAccent kana={w.verbForms.masuKana} accent={masuPitch} className="ml-1.5 text-sm text-foreground/80" />
                      )}
                    </span>
                  )}
                </div>
              )}
              {w.hanviet && (
                <p className="mt-0.5 text-sm font-semibold uppercase tracking-wider text-muted-foreground">
                  {w.hanviet}
                </p>
              )}
            </div>
            <div className="-mr-1 -mt-1 flex shrink-0 items-center gap-0.5">
              <BookmarkButton
                kind="vocab"
                targetId={targetId}
                lesson={lessonNum}
                label={speakLabel}
                bookmarked={bookmarked}
              />
              <SpeakButton text={w.kana} label={speakLabel} className={SPEAK_CLASS} />
            </div>
          </div>

          <p className="mt-1 text-lg font-medium leading-snug text-foreground">{meaning}</p>
        </div>
      </div>

      {hasNotesOrDialogue && (
        <div className="mt-2.5 space-y-1 border-t border-border/60 pt-2 text-sm text-muted-foreground">
          {w.notes?.vi && (
            <p className="leading-relaxed">
              <InlineRuby text={w.notes.vi} />
            </p>
          )}
          {dialogueLink}
        </div>
      )}
    </div>
  );
}

export function LessonTabs({
  vocab,
  grammar,
  grammarIds,
  kanji,
  listening,
  lessonNum,
  dialogues,
  vocabAnchors,
}: {
  vocab: VocabWord[];
  grammar: ReactNode;
  /** Id các điểm ngữ pháp của bài, để đổi link cũ `#grammar-<id>` sang trang điểm */
  grammarIds: string[];
  kanji?: ReactNode;
  listening?: ReactNode;
  lessonNum: number;
  dialogues: Dialogue[];
  /** vocabId → neo câu hội thoại đầu tiên dùng từ đó */
  vocabAnchors: Record<string, string>;
}) {
  const router = useRouter();
  const hasDialogues = dialogues.length > 0;
  const tabs = TAB_LABELS.filter(
    (t) => (t.value !== 'hoi-thoai' || hasDialogues) && (t.value !== 'kanji' || Boolean(kanji)),
  );
  const [tab, setTab] = useState<TabValue>('tu-vung');
  // Đích cuộn nằm trong ref (xóa không cần render lại); `request` chỉ để đánh thức effect khi tab không đổi.
  const pending = useRef<PendingScroll | null>(null);
  const [request, setRequest] = useState(0);
  const requestScroll = (target: PendingScroll) => {
    pending.current = target;
    setRequest((n) => n + 1);
  };
  const rootRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const [filter, setFilter] = useState<TabVocabFilter>('all');
  const prefix = vocabTargetId(lessonNum, 0).slice(0, -2);
  const reviews = useLiveQuery(
    async () => new Map((await db.reviewItems.where('targetId').startsWith(prefix).toArray()).map((r) => [r.targetId, r.incorrectCount])),
    [prefix],
  );
  const savedRows = useLiveQuery(
    () => db.bookmarks.where('kind').equals('vocab').filter((b) => b.lesson === lessonNum).toArray(),
    [lessonNum],
  );
  const savedTargetIds = new Set((savedRows ?? []).map((r) => r.targetId));
  const savedIndices = vocab.reduce<number[]>((acc, _w, i) => {
    if (savedTargetIds.has(vocabTargetId(lessonNum, i))) acc.push(i);
    return acc;
  }, []);
  const { counts: baseCounts, indices: baseIndices } = groupVocab(lessonNum, vocab.length, reviews ?? new Map());
  const counts: Record<TabVocabFilter, number> = { ...baseCounts, saved: savedIndices.length };
  const indices: Record<TabVocabFilter, number[]> = { ...baseIndices, saved: savedIndices };
  const visible = new Set(indices[filter]);
  const settings = useSyncExternalStore(
    subscribeSettings,
    getSettingsSnapshot,
    () => DEFAULT_SETTINGS,
  );
  const view = settings.vocabView;
  const hasDisplayOverrides = !settings.furigana || settings.showPitchAccent || settings.hideTranslations;

  const visibleFilters = FILTERS.filter(({ value }) => {
    if (value === 'all') return true;
    if (value === filter) return true;
    if (value === 'new') return counts.new > 0 && counts.new < vocab.length;
    return counts[value] > 0;
  });
  const showFilterChips = visibleFilters.length > 1;
  const nextWideView = view === 'list' ? 'grid' : view === 'grid' ? 'table' : 'list';
  const wideViewLabel =
    nextWideView === 'grid' ? 'Xem dạng lưới' : nextWideView === 'table' ? 'Xem dạng bảng' : 'Xem dạng danh sách';

  useEffect(() => {
    const goToHash = () => {
      const parsed = parseLessonHash(window.location.hash, hasDialogues, lessonNum, grammarIds);
      if (!parsed) return;
      if ('redirect' in parsed) {
        router.replace(parsed.redirect);
        return;
      }
      setTab(parsed.tab);
      // Từ đích có thể đang bị lọc ẩn.
      setFilter('all');
      requestScroll({ id: parsed.targetId });
    };
    goToHash();
    // Link cùng trang từ SearchDialog cũng bắn hashchange (pushState tự nó thì không).
    window.addEventListener('hashchange', goToHash);
    return () => window.removeEventListener('hashchange', goToHash);
  }, [hasDialogues, lessonNum, grammarIds, router]);

  // Panel ẩn không cuộn tới được, nên cuộn sau commit khi panel đích đã hiện.
  useEffect(() => {
    // Lưới lưu sẵn chưa áp vào lượt render hydrate đầu: đợi `view` đổi rồi cuộn để vị trí không lệch.
    const target = pending.current;
    if (!target || view !== getSettingsSnapshot().vocabView) return;
    const root = rootRef.current;
    if (target === 'panel') {
      const panel = root?.querySelector<HTMLElement>('[role="tabpanel"]:not([hidden])');
      if (panel && barRef.current) {
        const bar = barRef.current;
        panel.style.scrollMarginTop = `${parseFloat(getComputedStyle(bar).top) + bar.offsetHeight}px`;
        panel.scrollIntoView({ block: 'start' });
      }
    } else {
      const el = target.id ? document.getElementById(target.id) : root;
      // Tải trang với neo: effect này chạy trong cùng commit với setTab nên panel đích còn `hidden`.
      // Giữ pending, lượt chạy sau khi tab đổi sẽ cuộn.
      if (el?.closest('[hidden]')) return;
      el?.scrollIntoView({ block: 'start' });
    }
    pending.current = null;
  }, [tab, request, view]);

  const onTabChange = (value: TabValue) => {
    const bar = barRef.current;
    // Thanh là con đầu của root nên chỉ tách khỏi mép trên root khi đã dính (đã cuộn qua); so với root thay vì
    // đỉnh khung nhìn vì trên mobile vùng cuộn nằm dưới header. Lúc dính, đổi tab phải kéo đầu panel về dưới thanh.
    const rootTop = rootRef.current?.getBoundingClientRect().top;
    const stuck = !!bar && rootTop !== undefined && bar.getBoundingClientRect().top - rootTop > 1;
    setTab(value);
    window.history.replaceState(null, '', `#${value}`);
    if (stuck) requestScroll('panel');
  };

  return (
    <Tabs.Root ref={rootRef} value={tab} onValueChange={(v) => onTabChange(v as TabValue)} className="scroll-mt-11">
      <div
        ref={barRef}
        className="sticky top-11 z-10 -mx-4 border-b border-border bg-background/95 px-4 py-2 backdrop-blur sm:mx-0 sm:px-0"
      >
        <Tabs.List className="grid auto-cols-fr grid-flow-col rounded-xl border border-border bg-secondary p-1">
          {tabs.map(({ value, label }) => (
            <Tabs.Tab
              key={value}
              value={value}
              className="min-h-11 rounded-lg border border-transparent text-sm font-medium text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring data-[active]:border-border data-[active]:bg-card data-[active]:font-semibold data-[active]:text-primary data-[active]:shadow-xs"
            >
              {label}
            </Tabs.Tab>
          ))}
        </Tabs.List>
        {tab === 'tu-vung' && (
          <div className="mt-1 flex min-h-11 items-center justify-between gap-2">
            {showFilterChips ? (
              <div className="-ml-1 flex min-w-0 flex-1 gap-2 overflow-x-auto p-1">
                {visibleFilters.map(({ value, label }) => (
                  <Chip key={value} pressed={filter === value} onClick={() => setFilter(value)}>
                    {label}
                    {(reviews || value === 'saved') && <span className="tabular-nums opacity-70">{counts[value]}</span>}
                  </Chip>
                ))}
              </div>
            ) : (
              <span className="text-sm text-muted-foreground">{vocab.length} từ</span>
            )}
            <div className="flex shrink-0 items-center gap-0.5">
              <Dialog>
                <DialogTrigger
                  render={
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="relative size-11 shrink-0"
                      aria-label="Tùy chọn hiển thị"
                    />
                  }
                >
                  <SlidersHorizontal className="size-5" aria-hidden="true" />
                  {hasDisplayOverrides && (
                    <span aria-hidden="true" className="absolute right-2.5 top-2.5 size-2 rounded-full bg-primary" />
                  )}
                </DialogTrigger>
                <DialogContent showCloseButton={false}>
                  <DialogTitleBar>Hiển thị</DialogTitleBar>
                  <div className="space-y-4">
                    <SettingsGroup>
                      <SettingSwitch
                        label="Hiện furigana"
                        checked={settings.furigana}
                        onCheckedChange={(furigana) => saveSettings({ furigana })}
                      />
                      <SettingSwitch
                        label="Hiện trọng âm"
                        checked={settings.showPitchAccent}
                        onCheckedChange={(showPitchAccent) => saveSettings({ showPitchAccent })}
                      />
                      <SettingSwitch
                        label="Ẩn nghĩa tiếng Việt"
                        checked={settings.hideTranslations}
                        onCheckedChange={(hideTranslations) => saveSettings({ hideTranslations })}
                      />
                    </SettingsGroup>
                    <div className="space-y-2">
                      <p className="text-sm font-medium text-foreground">Cách xem</p>
                      <div className="flex flex-wrap gap-2">
                        <Chip pressed={view === 'list'} onClick={() => saveSettings({ vocabView: 'list' })}>
                          Danh sách
                        </Chip>
                        <Chip pressed={view === 'grid'} onClick={() => saveSettings({ vocabView: 'grid' })}>
                          Lưới
                        </Chip>
                        <Chip
                          pressed={view === 'table'}
                          onClick={() => saveSettings({ vocabView: 'table' })}
                          className="hidden md:inline-flex"
                        >
                          Bảng
                        </Chip>
                      </div>
                    </div>
                  </div>
                </DialogContent>
              </Dialog>
              {/* Mobile đổi giữa danh sách và lưới; md+ xoay vòng danh sách -> lưới -> bảng */}
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-11 shrink-0 md:hidden"
                aria-label={view === 'list' ? 'Xem dạng lưới' : 'Xem dạng danh sách'}
                onClick={() => saveSettings({ vocabView: view === 'list' ? 'grid' : 'list' })}
              >
                {view === 'list' ? <LayoutGrid className="size-5" /> : <List className="size-5" />}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="hidden size-11 shrink-0 md:inline-flex"
                aria-label={wideViewLabel}
                title={wideViewLabel}
                onClick={() => saveSettings({ vocabView: nextWideView })}
              >
                {nextWideView === 'grid' ? (
                  <LayoutGrid className="size-5" />
                ) : nextWideView === 'table' ? (
                  <Table2 className="size-5" />
                ) : (
                  <List className="size-5" />
                )}
              </Button>
            </div>
          </div>
        )}
      </div>

      <Tabs.Panel value="tu-vung" keepMounted className="mt-4 outline-none">
        {view === 'grid' ? (
          <div className="grid grid-cols-2 items-start gap-3 sm:grid-cols-3 lg:grid-cols-2 xl:grid-cols-3">
            {vocab.map((w, i) => {
              const targetId = vocabTargetId(lessonNum, i);
              return (
                <VocabItem
                  key={w.id}
                  w={w}
                  view="grid"
                  targetId={targetId}
                  lessonNum={lessonNum}
                  bookmarked={savedTargetIds.has(targetId)}
                  showPitchAccent={settings.showPitchAccent}
                  anchor={vocabAnchors[w.id]}
                  filteredOut={!visible.has(i)}
                />
              );
            })}
          </div>
        ) : (
          <>
            {view === 'table' && (
              <div className="hidden overflow-x-auto rounded-xl border border-border bg-card md:block">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-border bg-secondary/50 text-xs font-semibold text-muted-foreground">
                      <th className="px-4 py-3">Từ vựng</th>
                      <th className="px-4 py-3">Nghĩa</th>
                      <th className="px-3 py-3 text-right">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {vocab.map((w, i) => {
                      const targetId = vocabTargetId(lessonNum, i);
                      const speakLabel = stripFurigana(formatOptionalBrackets(w.word));
                      const primaryPitch = w.pitch?.[0];
                      const masuPitch = w.verbForms ? (w.masuPitch?.[0] ?? defaultMasuPitch(w.verbForms.masuKana) ?? undefined) : undefined;
                      const group = VERB_GROUP[w.type];
                      return (
                        <tr key={w.id} id={`vocab-table-${w.id}`} className={cn(!visible.has(i) && 'hidden')}>
                          <td className="px-4 py-3 align-top">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="jp text-lg font-semibold text-foreground">
                                <Furigana text={w.word} />
                              </span>
                              {group && <VerbGroupBadge group={group} compact />}
                              {w.type === 'adjective-na' && <AdjectiveNaBadge />}
                            </div>
                            {settings.showPitchAccent && primaryPitch !== undefined && (
                              <p className="mt-1 text-sm text-foreground/80">
                                <PitchAccent kana={w.kana} accent={primaryPitch} />
                              </p>
                            )}
                            {w.hanviet && (
                              <p className="mt-0.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                                {w.hanviet}
                              </p>
                            )}
                            {w.verbForms && (
                              <p className="mt-1 text-sm text-muted-foreground">
                                <span>Thể masu: </span>
                                <span className="font-medium text-foreground/85">
                                  <InlineRuby text={w.verbForms.masu} />
                                </span>
                                {settings.showPitchAccent && masuPitch !== undefined && (
                                  <PitchAccent kana={w.verbForms.masuKana} accent={masuPitch} className="ml-1.5 text-sm text-foreground/80" />
                                )}
                              </p>
                            )}
                          </td>
                          <td className="px-4 py-3 align-top text-base text-foreground">
                            <span className="translation font-medium">{w.meaning.vi || 'Chưa có bản dịch'}</span>
                            {w.notes?.vi && (
                              <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                                <InlineRuby text={w.notes.vi} />
                              </p>
                            )}
                          </td>
                          <td className="px-3 py-2 text-right align-top">
                            <div className="inline-flex items-center gap-1">
                              <BookmarkButton
                                kind="vocab"
                                targetId={targetId}
                                lesson={lessonNum}
                                label={speakLabel}
                                bookmarked={savedTargetIds.has(targetId)}
                              />
                              <SpeakButton text={w.kana} label={speakLabel} className={SPEAK_CLASS} />
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            <div className={cn('mx-auto max-w-3xl divide-y divide-border overflow-hidden rounded-xl border border-border bg-card', view === 'table' && 'md:hidden')}>
              {vocab.map((w, i) => {
                const targetId = vocabTargetId(lessonNum, i);
                return (
                  <VocabItem
                    key={w.id}
                    w={w}
                    view="list"
                    targetId={targetId}
                    lessonNum={lessonNum}
                    bookmarked={savedTargetIds.has(targetId)}
                    showPitchAccent={settings.showPitchAccent}
                    anchor={vocabAnchors[w.id]}
                    filteredOut={!visible.has(i)}
                  />
                );
              })}
            </div>
          </>
        )}
        {visible.size === 0 && (
          <p className="rounded-xl border border-dashed border-border py-10 text-center text-sm text-muted-foreground">
            {FILTERS.find((f) => f.value === filter)?.empty}
          </p>
        )}
      </Tabs.Panel>
      <Tabs.Panel value="ngu-phap" keepMounted className="mx-auto mt-4 max-w-3xl outline-none">
        {grammar}
      </Tabs.Panel>
      {hasDialogues && (
        <Tabs.Panel value="hoi-thoai" keepMounted className="mx-auto mt-4 max-w-3xl space-y-4 outline-none">
          {dialogues.map((d) => (
            <DialogueReader key={d.id} dialogue={d} lessonNum={lessonNum} active={tab === 'hoi-thoai'} />
          ))}
        </Tabs.Panel>
      )}
      {kanji && (
        <Tabs.Panel value="kanji" keepMounted className="mx-auto mt-4 max-w-3xl outline-none">
          {kanji}
        </Tabs.Panel>
      )}
      {listening && (
        <Tabs.Panel value="nghe" keepMounted className="mx-auto mt-4 max-w-3xl outline-none">
          {listening}
        </Tabs.Panel>
      )}
    </Tabs.Root>
  );
}
