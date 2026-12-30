import type { DialogueRole } from '@/types';
import { getRoleAvatar } from '@/lib/characters';
import { stripFurigana } from '@/lib/japanese';
import { Illustration } from '@/components/Illustration';
import { cn } from '@/lib/utils';

const SIZE_CONFIG: Record<32 | 40 | 48, { container: string; sizes: string }> = {
  32: { container: 'size-8 text-sm', sizes: '55px' },
  40: { container: 'size-10 text-base', sizes: '(min-width: 768px) 165px, 68px' },
  48: { container: 'size-12 text-lg', sizes: '82px' },
};

export function RoleAvatar({
  role,
  size = 32,
  sizes,
  className,
}: {
  role: DialogueRole;
  size?: 32 | 40 | 48;
  sizes?: string;
  className?: string;
}) {
  const avatar = getRoleAvatar(role.id);
  const config = SIZE_CONFIG[size] ?? SIZE_CONFIG[32];

  if (avatar) {
    const asset = avatar.alt?.vi === '' ? avatar : { ...avatar, alt: { ...avatar.alt, vi: '' } };
    return (
      <div
        className={cn(
          'relative flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-accent',
          config.container,
          className,
        )}
      >
        <Illustration
          asset={asset}
          sizes={sizes ?? config.sizes}
          className="size-full origin-[50%_19%] scale-[1.7] rounded-full object-cover"
        />
      </div>
    );
  }

  const initial = Array.from(stripFurigana(role.name))[0] ?? '';

  return (
    <div
      aria-hidden="true"
      className={cn(
        'flex shrink-0 items-center justify-center rounded-full bg-accent font-jp font-semibold leading-none text-primary select-none',
        config.container,
        className,
      )}
    >
      {initial}
    </div>
  );
}
