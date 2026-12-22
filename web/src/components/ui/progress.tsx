"use client"

import { Progress as ProgressPrimitive } from "@base-ui/react/progress"
import { cn } from "cn"

function Progress({
  className,
  children,
  value,
  min = 0,
  max = 100,
  ...props
}: ProgressPrimitive.Root.Props) {
  // Progress fill chỉ animate scaleX, không animate width
  const ratio =
    value == null || max <= min ? 0 : Math.min(1, Math.max(0, (value - min) / (max - min)))
  return (
    <ProgressPrimitive.Root
      value={value}
      min={min}
      max={max}
      data-slot="progress"
      className={cn("flex flex-wrap gap-3", className)}
      {...props}
    >
      {children}
      <ProgressTrack>
        <ProgressIndicator
          style={{ width: "100%", transform: `scaleX(${ratio})` }}
        />
      </ProgressTrack>
    </ProgressPrimitive.Root>
  )
}

function ProgressTrack({ className, ...props }: ProgressPrimitive.Track.Props) {
  return (
    <ProgressPrimitive.Track
      className={cn(
        "relative flex h-1 w-full items-center overflow-x-hidden rounded-full bg-muted",
        className
      )}
      data-slot="progress-track"
      {...props}
    />
  )
}

function ProgressIndicator({
  className,
  ...props
}: ProgressPrimitive.Indicator.Props) {
  return (
    <ProgressPrimitive.Indicator
      data-slot="progress-indicator"
      className={cn("h-full origin-left bg-primary transition-transform duration-250 ease-smooth-out", className)}
      {...props}
    />
  )
}

function ProgressLabel({ className, ...props }: ProgressPrimitive.Label.Props) {
  return (
    <ProgressPrimitive.Label
      className={cn("text-sm font-medium", className)}
      data-slot="progress-label"
      {...props}
    />
  )
}

function ProgressValue({ className, ...props }: ProgressPrimitive.Value.Props) {
  return (
    <ProgressPrimitive.Value
      className={cn(
        "ml-auto text-sm text-muted-foreground tabular-nums",
        className
      )}
      data-slot="progress-value"
      {...props}
    />
  )
}

export {
  Progress,
  ProgressTrack,
  ProgressIndicator,
  ProgressLabel,
  ProgressValue,
}

/**
 * Thanh tiến độ của một phiên học. `step` là câu đang làm (đọc lên "Câu 3 trên 10"), `done` là số câu đã xong (độ dài
 * thanh): hai số khác nhau vì câu đang làm chưa được tính là xong. Đếm thứ khác câu hỏi (từ, chữ) thì
 * truyền `valueText`. Bề rộng đặt ở `className` (`flex-1`, `w-full`).
 */
export function StepProgress({ step, done, total, label, valueText, className }: {
  step: number
  done: number
  total: number
  label: string
  valueText?: string
  className?: string
}) {
  const ratio = total > 0 ? Math.min(1, Math.max(0, done / total)) : 0
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={total}
      aria-valuenow={step}
      aria-valuetext={valueText ?? `Câu ${step} trên ${total}`}
      className={cn("h-1.5 min-w-0 overflow-hidden rounded-full bg-muted", className)}
    >
      <div
        className="h-full origin-left bg-primary ease-smooth-out motion-safe:transition-transform motion-safe:duration-250"
        style={{ transform: `scaleX(${ratio})` }}
      />
    </div>
  )
}
