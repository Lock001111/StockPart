import React from 'react';

interface IconBtnProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  tooltip: string;
  active?: boolean;
  tone?: 'default' | 'primary' | 'danger' | 'success';
  size?: 'sm' | 'md';
  tooltipPlacement?: 'top' | 'bottom' | 'bottom-end';
  children: React.ReactNode;
}

/**
 * Icon-only action button with clear mouse hover tooltip and accessible aria-label.
 * Supports downward tooltip placement for top-bar buttons so tooltips are never clipped.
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
  const sizeClass = size === 'sm' ? 'h-8 w-8 min-h-[32px] min-w-[32px]' : 'h-9 w-9 min-h-[36px] min-w-[36px] max-md:h-10 max-md:w-10';

  const toneClass = active
    ? 'bg-blue-600 text-white border-blue-600 dark:bg-blue-500 dark:border-blue-500'
    : tone === 'primary'
      ? 'bg-blue-600 text-white border-blue-600 hover:bg-blue-700 dark:bg-blue-500 dark:border-blue-500 dark:hover:bg-blue-600'
      : tone === 'danger'
        ? 'bg-transparent text-red-600 dark:text-red-400 border-transparent hover:bg-red-50 dark:hover:bg-red-950/50'
        : tone === 'success'
          ? 'bg-emerald-600 text-white border-emerald-600 hover:bg-emerald-700 dark:bg-emerald-600 dark:border-emerald-600'
          : 'bg-transparent text-slate-600 dark:text-slate-300 border-transparent hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white';

  const posClass =
    tooltipPlacement === 'bottom'
      ? 'top-full mt-1.5 left-1/2 -translate-x-1/2'
      : tooltipPlacement === 'bottom-end'
        ? 'top-full mt-1.5 right-0'
        : '-top-9 left-1/2 -translate-x-1/2';

  return (
    <button
      type="button"
      title={tooltip}
      aria-label={tooltip}
      className={`group relative inline-flex shrink-0 items-center justify-center rounded-md border transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:opacity-40 disabled:pointer-events-none cursor-pointer ${sizeClass} ${toneClass} ${className}`}
      {...props}
    >
      {children}
      <span
        role="tooltip"
        className={`pointer-events-none absolute z-[80] whitespace-nowrap rounded bg-slate-900 px-2 py-1 text-[11px] font-medium text-white opacity-0 shadow-lg transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100 dark:bg-slate-100 dark:text-slate-900 hidden md:block ${posClass}`}
      >
        {tooltip}
      </span>
    </button>
  );
};
