import { X } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef } from 'react';
import { animate } from '../lib/motion';
import { IconButton } from './controls';

export interface Toast {
  id: number;
  text: string;
  action?: { label: string; run: () => void };
  problem?: boolean;
}

function ToastRow({ toast, close, closeLabel }: { toast: Toast; close: (id: number) => void; closeLabel: string }) {
  const row = useRef<HTMLDivElement>(null);
  const paused = useRef(false);
  useLayoutEffect(() => {
    animate(row.current, [{ transform: 'translateY(16px) scale(0.96)', opacity: 0 }, { transform: 'none', opacity: 1 }], 240);
  }, []);
  useEffect(() => {
    let left = toast.action ? 9000 : 4500;
    const timer = window.setInterval(() => {
      if (!paused.current) left -= 250;
      if (left <= 0) close(toast.id);
    }, 250);
    return () => window.clearInterval(timer);
  }, [toast, close]);
  const pause = (on: boolean) => () => {
    paused.current = on;
  };
  return (
    <div className="toast" ref={row} data-problem={toast.problem} data-testid="toast" onPointerEnter={pause(true)} onPointerLeave={pause(false)} onFocus={pause(true)} onBlur={pause(false)}>
      <span>{toast.text}</span>
      {toast.action && (
        <button
          type="button"
          className="toast-action"
          onClick={() => {
            close(toast.id);
            toast.action!.run();
          }}
        >
          {toast.action.label}
        </button>
      )}
      <IconButton label={closeLabel} onClick={() => close(toast.id)}>
        <X />
      </IconButton>
    </div>
  );
}

export function Toasts({ toasts, close, label, closeLabel }: { toasts: Toast[]; close: (id: number) => void; label: string; closeLabel: string }) {
  return (
    <div className="toasts" role="region" aria-label={label} aria-live="polite">
      {toasts.map((t) => (
        <ToastRow key={t.id} toast={t} close={close} closeLabel={closeLabel} />
      ))}
    </div>
  );
}
