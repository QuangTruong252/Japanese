export type DashboardCtaKind = 'start_first_lesson' | 'continue_lesson';

export interface DashboardCtaInput {
  isNewUser: boolean;
  activeLessonNum: number;
  activeLessonTitle?: string;
  hasPracticeDraft?: boolean;
}

export interface DashboardCtaDecision {
  kind: DashboardCtaKind;
  href: string;
  ctaText: string;
  heading: string;
  reviewHref: '/on-tap' | '/on-tap/phien';
}

export function resolveDashboardCta({
  isNewUser,
  activeLessonNum,
  activeLessonTitle,
  hasPracticeDraft = false,
}: DashboardCtaInput): DashboardCtaDecision {
  const reviewHref = hasPracticeDraft ? '/on-tap' : '/on-tap/phien';

  if (isNewUser) {
    return {
      kind: 'start_first_lesson',
      href: '/hoc/1',
      ctaText: 'Bắt đầu Bài 1',
      heading: `Bắt đầu Bài 1${activeLessonTitle ? `: ${activeLessonTitle}` : ''}`,
      reviewHref,
    };
  }

  const n = Number.isFinite(activeLessonNum) && activeLessonNum > 0 ? Math.floor(activeLessonNum) : 1;
  return {
    kind: 'continue_lesson',
    href: `/hoc/${n}`,
    ctaText: `Tiếp tục Bài ${n}`,
    heading: `Bài đang học: Bài ${n}${activeLessonTitle ? ` — ${activeLessonTitle}` : ''}`,
    reviewHref,
  };
}
