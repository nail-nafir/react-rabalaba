import { cn } from '@/lib/utils';
import { useTranslation } from 'react-i18next';
import type { TrendDirection } from '@/types/market';
import { BADGE, TREND_DISPLAY, badgeClass } from '@/constants';
import { Badge } from '@/components/ui/badge';
import { TrendingUp, TrendingDown, Minus } from 'lucide-react';

interface TrendIndicatorProps {
  trend: TrendDirection;
  showLabel?: boolean;
  showIcon?: boolean;
  variant?: 'inline' | 'badge';
  className?: string;
  meta?: string;
  showBar?: boolean;
}

const TREND_ICONS = {
  bullish: TrendingUp,
  bearish: TrendingDown,
  sideways: Minus,
};

const TREND_BADGE: Record<TrendDirection, string> = {
  bullish: badgeClass(BADGE.positive),
  bearish: badgeClass(BADGE.negative),
  sideways: badgeClass(BADGE.neutral),
};

export function TrendIndicator({
  trend,
  showLabel = true,
  showIcon,
  variant = 'inline',
  className,
  meta,
  showBar = true,
}: TrendIndicatorProps) {
  const { t } = useTranslation();
  const display = TREND_DISPLAY[trend];
  const Icon = TREND_ICONS[trend];
  const renderIcon = showIcon ?? variant !== 'badge';

  if (variant === 'badge') {
    return (
      <Badge
        variant="outline"
        className={cn(
          'gap-1 rounded-md text-[10px] font-bold uppercase tracking-wider whitespace-nowrap',
          TREND_BADGE[trend],
          className,
        )}
      >
        {renderIcon && <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />}
        {showLabel && t(display.labelKey)}
      </Badge>
    );
  }

  const miniBar = (pct: number) => {
    const barColor = pct >= 60 ? "bg-emerald-500" : pct >= 40 ? "bg-amber-500" : "bg-rose-500";
    return (
      <span className="inline-flex items-center gap-1.5 ml-1.5">
        <span className="relative h-1.5 w-10 rounded-full bg-muted overflow-hidden">
          <span
            className={cn("absolute inset-y-0 left-0 rounded-full transition-all", barColor)}
            style={{ width: `${pct}%` }}
          />
        </span>
        <span className="text-[10px] font-bold tabular-nums">{meta}</span>
      </span>
    );
  };

  return (
    <span className={cn('inline-flex items-center gap-1 whitespace-nowrap', display.text, className)}>
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      {showLabel && (
        <span className="text-xs font-medium">
          {t(display.labelKey)}
          {meta && (showBar ? (
            miniBar(parseInt(meta))
          ) : (
            <span className="text-[10px] font-bold tabular-nums ml-1.5">
              {meta}%
            </span>
          ))}
        </span>
      )}
    </span>
  );
}
