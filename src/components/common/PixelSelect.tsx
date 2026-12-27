import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CheckIcon } from '@/components/icons/PixelIcons';

export interface PixelSelectOption<T extends string = string> {
  value: T;
  label: string;
}

interface PixelSelectProps<T extends string = string> {
  value: T;
  options: ReadonlyArray<PixelSelectOption<T>>;
  onChange: (value: T) => void;
  ariaLabel: string;
  className?: string;
}

/**
 * Custom dark stepped-pixel select replacing native `<select>` elements
 * (which WebKitGTK on Linux renders as a bright white GTK popover).
 */
export function PixelSelect<T extends string = string>({
  value,
  options,
  onChange,
  ariaLabel,
  className = '',
}: PixelSelectProps<T>) {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<{ left: number; top: number; minWidth: number }>({
    left: 0,
    top: 0,
    minWidth: 112,
  });

  const activeOption = options.find((o) => o.value === value) ?? options[0];

  useLayoutEffect(() => {
    if (!open || !triggerRef.current) return;
    const triggerRect = triggerRef.current.getBoundingClientRect();
    const menuRect = menuRef.current?.getBoundingClientRect();
    const width = Math.max(triggerRect.width, menuRect?.width ?? 120);
    const height = menuRect?.height ?? options.length * 30 + 12;
    const pad = 8;

    let left = triggerRect.left;
    if (left + width + pad > window.innerWidth) {
      left = triggerRect.right - width;
    }
    left = Math.min(Math.max(pad, left), Math.max(pad, window.innerWidth - width - pad));

    let top = triggerRect.bottom + 4;
    if (top + height + pad > window.innerHeight) {
      top = triggerRect.top - height - 4;
    }
    top = Math.min(Math.max(pad, top), Math.max(pad, window.innerHeight - height - pad));

    setCoords({ left, top, minWidth: Math.max(triggerRect.width, 112) });
  }, [open, options.length]);

  useEffect(() => {
    if (!open) return;

    function handleMouseDown(event: MouseEvent) {
      const target = event.target as Node;
      if (
        menuRef.current &&
        !menuRef.current.contains(target) &&
        triggerRef.current &&
        !triggerRef.current.contains(target)
      ) {
        setOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
      }
    }

    function handleScroll() {
      setOpen(false);
    }

    window.addEventListener('mousedown', handleMouseDown);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('scroll', handleScroll, true);
    return () => {
      window.removeEventListener('mousedown', handleMouseDown);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('scroll', handleScroll, true);
    };
  }, [open]);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((prev) => !prev);
        }}
        className={`pixel-input inline-flex h-7 cursor-pointer items-center justify-between gap-2 bg-[#111114] px-2.5 font-mono-tech text-[10px] uppercase text-[#F2F0EC] hover:border-[var(--border-strong)] ${
          open ? 'border-[var(--accent-primary)]' : 'border-[#2A2A33]'
        } ${className}`}
      >
        <span>{activeOption?.label ?? value}</span>
        <span aria-hidden="true" className="text-[9px] text-[var(--accent-primary)]">
          {open ? '▴' : '▾'}
        </span>
      </button>

      {open &&
        createPortal(
          <div
            ref={menuRef}
            role="listbox"
            aria-label={ariaLabel}
            className="pixel-frame-strong fixed bg-[#111114] p-1"
            style={{
              position: 'fixed',
              left: coords.left,
              top: coords.top,
              minWidth: coords.minWidth,
              zIndex: 9999,
            }}
          >
            {options.map((opt) => {
              const isSelected = opt.value === value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onClick={() => {
                    onChange(opt.value);
                    setOpen(false);
                  }}
                  className={`flex w-full items-center justify-between gap-3 px-2.5 py-1.5 text-left font-mono-tech text-[10px] uppercase transition-colors ${
                    isSelected
                      ? 'bg-[var(--accent-soft)] text-[var(--accent-primary)]'
                      : 'text-[#F2F0EC] hover:bg-[var(--bg-elevated)]'
                  }`}
                >
                  <span>{opt.label}</span>
                  {isSelected && <CheckIcon size={10} />}
                </button>
              );
            })}
          </div>,
          document.body,
        )}
    </>
  );
}
