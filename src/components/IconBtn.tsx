import React from 'react';

export type TooltipPlacement =
  | 'top'
  | 'bottom'
  | 'bottom-start'
  | 'bottom-end'
  | 'left'
  | 'right';

export function getTooltipPositionClass(placement: TooltipPlacement): string {
  switch (placement) {
    case 'bottom':
      return 'top-full mt-1.5 left-1/2 -translate-x-1/2';
    case 'bottom-start':
      return 'top-full mt-1.5 left-0';
    case 'bottom-end':
      return 'top-full mt-1.5 right-0';
    case 'left':
      return 'right-full mr-1.5 top-1/2 -translate-y-1/2';
    case 'right':
      return 'left-full ml-1.5 top-1/2 -translate-y-1/2';
    case 'top':
    default:
      return 'bottom-full mb-1.5 left-1/2 -translate-x-1/2';
  }
}

export function getTooltipBubbleClass(tooltip: string, placement: TooltipPlacement): string {
  const widthClass =
    tooltip.length > 44
      ? 'w-max max-w-[260px] whitespace-normal text-center leading-snug'
      : 'whitespace-nowrap';
  return `pointer-events-none absolute z-[90] rounded-md bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-white opacity-0 shadow-lg ring-1 ring-slate-800/40 transition-opacity duration-150 group-hover:opacity-100 group-focus-within:opacity-100 group-focus-visible:opacity-100 dark:bg-slate-100 dark:text-slate-900 dark:ring-slate-300/60 hidden md:block ${widthClass} ${getTooltipPositionClass(placement)}`;
}

interface TooltipWrapProps {
  tooltip?: string;
  placement?: TooltipPlacement;
  className?: string;
  children: React.ReactNode;
}

/**
 * Unified dark floating tooltip wrapper for text buttons, toggles, badges, and inputs
 * so every interactive control shares the exact same tooltip look & placement behavior.
 */
export const TooltipWrap: React.FC<TooltipWrapProps> = ({
  tooltip,
  placement = 'top',
  className = '',
  children,
}) => {
  if (!tooltip) return <>{children}</>;
  return (
    <span className={`group relative inline-flex shrink-0 items-center ${className}`}>
      {children}
      <span role="tooltip" className={getTooltipBubbleClass(tooltip, placement)}>
        {tooltip}
      </span>
    </span>
  );
};

interface IconBtnProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  tooltip: string;
  active?: boolean;
  tone?: 'default' | 'primary' | 'danger' | 'success';
  size?: 'sm' | 'md';
  tooltipPlacement?: TooltipPlacement;
  children: React.ReactNode;
}

/**
 * Icon-only action button with clear mouse hover tooltip and accessible aria-label.
 * Supports configurable tooltip placement for top-bar buttons so tooltips are never clipped.
 */
export const IconBtn: React.FC<IconBtnProps> = ({
  tooltip,
  active = false,
  tone = 'default',
  size = 'md',
  tooltipPlacement = 'top',
  className = '',
  children,
  ...props
}) => {
  const sizeClass =
    size === 'sm'
      ? 'h-8 w-8 min-h-[32px] min-w-[32px]'
      : 'h-9 w-9 min-h-[36px] min-w-[36px] max-md:h-10 max-md:w-10';

  const toneClass = active
    ? 'bg-blue-600 text-white border-blue-600 dark:bg-blue-500 dark:border-blue-500'
    : tone === 'primary'
      ? 'bg-blue-600 text-white border-blue-600 hover:bg-blue-700 dark:bg-blue-500 dark:border-blue-500 dark:hover:bg-blue-600'
      : tone === 'danger'
        ? 'bg-transparent text-red-600 dark:text-red-400 border-transparent hover:bg-red-50 dark:hover:bg-red-950/50'
        : tone === 'success'
          ? 'bg-emerald-600 text-white border-emerald-600 hover:bg-emerald-700 dark:bg-emerald-600 dark:border-emerald-600'
          : 'bg-transparent text-slate-600 dark:text-slate-300 border-transparent hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white';

  return (
    <button
      type="button"
      aria-label={tooltip}
      className={`group relative inline-flex shrink-0 items-center justify-center rounded-md border transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:opacity-40 disabled:pointer-events-none cursor-pointer ${sizeClass} ${toneClass} ${className}`}
      {...props}
    >
      {children}
      <span role="tooltip" className={getTooltipBubbleClass(tooltip, tooltipPlacement)}>
        {tooltip}
      </span>
    </button>
  );
};
