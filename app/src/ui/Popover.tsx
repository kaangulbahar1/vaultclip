import { Check } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { animate } from '../lib/motion';
import { useCover } from './cover';

export interface MenuItem {
  label: string;
  hint?: string;
  icon?: ReactNode;
  checked?: boolean;
  danger?: boolean;
  testId?: string;
  onSelect: () => void;
}

interface TriggerProps {
  'aria-haspopup': 'menu';
  'aria-expanded': boolean;
  ref: (el: HTMLElement | null) => void;
  onClick: (e: React.MouseEvent) => void;
}

const GAP = 6;
const EDGE = 8;

/** A menu that grows out of the button that opened it. */
export function Popover({ label, trigger, items, footer }: { label: string; trigger: (props: TriggerProps) => ReactNode; items: MenuItem[]; footer?: (close: () => void) => ReactNode }) {
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLElement | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  useCover(open);

  const close = (focusBack = true) => {
    setOpen(false);
    if (focusBack) anchor.current?.focus();
  };

  useLayoutEffect(() => {
    const el = panel.current;
    if (!open || !el || !anchor.current) return;
    const a = anchor.current.getBoundingClientRect();
    const w = Math.max(el.offsetWidth, a.width);
    const h = el.offsetHeight;
    const below = a.bottom + GAP + h <= window.innerHeight - EDGE || a.top < h + GAP + EDGE;
    const left = Math.min(Math.max(a.left + w > window.innerWidth - EDGE ? a.right - w : a.left, EDGE), window.innerWidth - w - EDGE);
    const top = below ? Math.min(a.bottom + GAP, window.innerHeight - h - EDGE) : a.top - GAP - h;
    const originX = a.left + a.width / 2 - left;
    Object.assign(el.style, { left: `${left}px`, top: `${Math.max(top, EDGE)}px`, minWidth: `${a.width}px`, transformOrigin: `${originX}px ${below ? 0 : h}px`, visibility: 'visible' });
    animate(el, [{ transform: 'scale(0.9)', opacity: 0 }, { transform: 'none', opacity: 1 }], 170);
    (el.querySelector<HTMLElement>('[aria-checked="true"]') ?? el.querySelector<HTMLElement>('[role^="menuitem"], input, button'))?.focus();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!panel.current?.contains(t) && !anchor.current?.contains(t)) setOpen(false);
    };
    const gone = () => setOpen(false);
    window.addEventListener('pointerdown', away, true);
    window.addEventListener('resize', gone);
    window.addEventListener('blur', gone);
    return () => {
      window.removeEventListener('pointerdown', away, true);
      window.removeEventListener('resize', gone);
      window.removeEventListener('blur', gone);
    };
  }, [open]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      close();
      return;
    }
    if (e.key === 'Tab') {
      close();
      return;
    }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'Home' && e.key !== 'End') return;
    e.preventDefault();
    const all = [...(panel.current?.querySelectorAll<HTMLElement>('[role^="menuitem"], .menu-hold button') ?? [])];
    const at = all.indexOf(document.activeElement as HTMLElement);
    const next = e.key === 'Home' ? 0 : e.key === 'End' ? all.length - 1 : (at + (e.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length;
    all[next]?.focus();
  };

  return (
    <>
      {trigger({
        'aria-haspopup': 'menu',
        'aria-expanded': open,
        ref: (el) => {
          anchor.current = el;
        },
        onClick: (e) => {
          e.stopPropagation();
          setOpen((o) => !o);
        }
      })}
      {open &&
        createPortal(
          <div className="menu" role="menu" aria-label={label} ref={panel} style={{ visibility: 'hidden' }} onKeyDown={onKeyDown} onClick={(e) => e.stopPropagation()}>
            {items.map((item) => (
              <button
                key={item.label}
                type="button"
                role={item.checked === undefined ? 'menuitem' : 'menuitemradio'}
                aria-checked={item.checked}
                tabIndex={-1}
                className={item.danger ? 'menu-danger' : undefined}
                data-testid={item.testId}
                onClick={() => {
                  close();
                  item.onSelect();
                }}
              >
                {item.icon}
                <span>
                  {item.label}
                  {item.hint && <small>{item.hint}</small>}
                </span>
                {item.checked && <Check className="menu-check" />}
              </button>
            ))}
            {footer?.(() => close())}
          </div>,
          document.body
        )}
    </>
  );
}
