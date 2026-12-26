import type { ComponentType, ReactNode, SVGProps } from 'react';
import { CloseIcon } from '@/components/icons/PixelIcons';

type IconComp = ComponentType<SVGProps<SVGSVGElement> & { size?: number }>;

interface CartridgePanelProps {
  title: string;
  subtitle?: string;
  Icon: IconComp;
  headerActions?: ReactNode;
  onClose: () => void;
  children: ReactNode;
}

/**
 * Full-viewport section panel filling the exact space between the 44px TopBar
 * and the 80px Transport Deck. Zero compact dialog mode, zero dimmed scrim.
 */
export function CartridgePanel({
  title,
  subtitle,
  Icon,
  headerActions,
  onClose,
  children,
}: CartridgePanelProps) {
  return (
    <section
      role="region"
      aria-label={title}
      data-testid="full-view-panel"
      className="flex h-full w-full flex-col overflow-hidden bg-[var(--bg-surface)]"
    >
      {/* Unified 48px pixel header row */}
      <header
        className="flex shrink-0 items-center justify-between gap-4 border-b-2 border-[var(--border-subtle)] bg-[var(--bg-base)] px-5"
        style={{ height: 'var(--panel-header-height)' }}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <Icon size={15} className="text-[var(--accent-primary)]" />
          <h1 className="font-pixel text-xs uppercase text-[var(--text-primary)]">{title}</h1>
          {subtitle && (
            <span className="truncate font-mono-tech text-[11px] text-[var(--text-muted)]">
              // {subtitle}
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {headerActions}
          <div aria-hidden="true" className="pixel-rule-v mx-0.5 h-5" />
          <button
            type="button"
            onClick={onClose}
            aria-label="Show stage"
            title="Show Stage (Esc / F)"
            className="pixel-btn h-7 px-2.5 text-[10px] text-[var(--text-secondary)] hover:border-[var(--accent-primary)] hover:text-[var(--text-primary)]"
          >
            <span className="font-pixel text-[8px] uppercase">STAGE</span>
            <CloseIcon size={10} />
          </button>
        </div>
      </header>

      {/* Scrollable full-viewport body */}
      <div className="bg-pixel-grid min-h-0 flex-1 overflow-y-auto p-5">{children}</div>
    </section>
  );
}
