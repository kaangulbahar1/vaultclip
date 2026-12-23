import { Check, ChevronDown, Heart, LoaderCircle, TriangleAlert } from 'lucide-react';
import { useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { animate, SPRING, useGlide, useMagnet } from '../lib/motion';
import { Popover } from './Popover';

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { icon?: ReactNode; kind?: 'plain' | 'primary' | 'quiet' };

export function Button({ icon, kind = 'plain', children, className = '', ...rest }: ButtonProps) {
  return (
    <button type="button" className={`btn btn-${kind} ${className}`} {...rest}>
      {icon}
      {children && <span>{children}</span>}
    </button>
  );
}

export function IconButton({ label, children, className = '', ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button type="button" className={`icon-btn ${className}`} aria-label={label} title={label} {...rest}>
      {children}
    </button>
  );
}

export type Phase = 'idle' | 'busy' | 'done' | 'error';

/** A primary button that turns into its own progress, then says how it went. */
export function ActionButton({
  phase,
  labels,
  icon,
  magnetic = false,
  ...rest
}: Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> & { phase: Phase; labels: Record<Phase, string>; icon?: ReactNode; magnetic?: boolean }) {
  const magnet = useMagnet<HTMLButtonElement>();
  const plain = useRef<HTMLButtonElement>(null);
  return (
    <button
      type="button"
      {...rest}
      ref={magnetic ? magnet : plain}
      className={`btn action ${rest.className ?? 'btn-primary'}`}
      data-phase={phase}
      aria-disabled={phase === 'busy' || rest.disabled}
      onClick={(e) => phase !== 'busy' && rest.onClick?.(e)}
    >
      <span className="action-face" key={phase}>
        {phase === 'busy' ? <LoaderCircle className="spin" /> : phase === 'done' ? <Check /> : phase === 'error' ? <TriangleAlert /> : icon}
        <span aria-live="polite">{labels[phase]}</span>
      </span>
    </button>
  );
}

/** Runs something behind an ActionButton and brings the button back afterwards. */
/** What the work answers: `false` failed, `null` called off (nothing to show), anything else done. */
export function usePhase(): [Phase, (work: () => Promise<boolean | null | void>) => Promise<void>] {
  const [phase, setPhase] = useState<Phase>('idle');
  const timer = useRef(0);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      window.clearTimeout(timer.current);
    };
  }, []);
  const run = async (work: () => Promise<boolean | null | void>) => {
    window.clearTimeout(timer.current);
    setPhase('busy');
    const result = await work().catch(() => false);
    if (!alive.current) return;
    if (result === null) {
      setPhase('idle');
      return;
    }
    const ok = result !== false;
    setPhase(ok ? 'done' : 'error');
    timer.current = window.setTimeout(() => setPhase('idle'), ok ? 1400 : 2600);
  };
  return [phase, run];
}

export function Switch({ checked, onChange, label, hint, testId }: { checked: boolean; onChange: (on: boolean) => void; label: string; hint?: string; testId?: string }) {
  const knob = useRef<HTMLSpanElement>(null);
  const hintId = useId();
  const flip = () => {
    // The knob stretches along its way and settles round.
    animate(knob.current, [{ scale: '1 1' }, { scale: '1.32 0.8', offset: 0.4 }, { scale: '0.92 1.08', offset: 0.75 }, { scale: '1 1' }], 340);
    onChange(!checked);
  };
  return (
    <div className="setting">
      <div className="setting-text">
        <span>{label}</span>
        {hint && <small id={hintId}>{hint}</small>}
      </div>
      <button type="button" role="switch" className="switch" aria-checked={checked} aria-label={label} aria-describedby={hint ? hintId : undefined} data-testid={testId} onClick={flip}>
        <span className="knob-lane">
          <span className="knob" ref={knob} />
        </span>
      </button>
    </div>
  );
}

export interface Option<T extends string> {
  value: T;
  label: string;
}

export function Segmented<T extends string>({ value, options, onChange, label, testId }: { value: T; options: readonly Option<T>[]; onChange: (value: T) => void; label: string; testId?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const pill = useGlide(box, `${value}|${options.map((o) => o.label).join()}`);
  const move = (step: number) => {
    const at = options.findIndex((o) => o.value === value);
    const next = options[(at + step + options.length) % options.length];
    onChange(next.value);
    box.current?.querySelector<HTMLElement>(`[data-value="${next.value}"]`)?.focus();
  };
  return (
    <div
      className="segmented"
      role="radiogroup"
      aria-label={label}
      ref={box}
      data-testid={testId}
      onKeyDown={(e) => {
        const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
        if (!step) return;
        e.preventDefault();
        move(step);
      }}
    >
      <span className="glide" ref={pill} aria-hidden="true" />
      {options.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={o.value === value} tabIndex={o.value === value ? 0 : -1} data-on={o.value === value} data-value={o.value} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** A choice from a short list, in our own menu so it looks the same on every system. */
export function Select<T extends string>({ value, options, onChange, label, testId, className = '' }: { value: T; options: readonly Option<T>[]; onChange: (value: T) => void; label: string; testId?: string; className?: string }) {
  const current = options.find((o) => o.value === value);
  return (
    <Popover
      label={label}
      trigger={(props) => (
        <button type="button" className={`select ${className}`} aria-label={`${label}: ${current?.label ?? value}`} data-testid={testId} data-value={value} {...props}>
          <span>{current?.label ?? value}</span>
          <ChevronDown />
        </button>
      )}
      items={options.map((o) => ({ label: o.label, checked: o.value === value, onSelect: () => onChange(o.value), testId: `option-${o.value}` }))}
    />
  );
}

const HOLD_MS = 850;

/** Destructive actions need a press that lasts; letting go early leaves everything as it was. */
export function HoldButton({ label, icon, onConfirm, testId, className = '' }: { label: string; icon?: ReactNode; onConfirm: () => void; testId?: string; className?: string }) {
  const fill = useRef<HTMLSpanElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const run = useRef<Animation | null>(null);
  const armedAt = useRef(0);
  const [holding, setHolding] = useState(false);

  const start = () => {
    if (run.current) return;
    setHolding(true);
    // Always animated, also with reduced motion: the bar is how long is left, not decoration.
    const progress = fill.current!.animate([{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], { duration: HOLD_MS, easing: 'linear', fill: 'forwards' });
    run.current = progress;
    progress.onfinish = () => {
      stop();
      onConfirm();
    };
  };
  const stop = () => {
    const progress = run.current;
    if (!progress) return;
    run.current = null;
    progress.onfinish = null;
    if (progress.playState !== 'finished') animate(button.current, [{ translate: '0' }, { translate: '-3px' }, { translate: '3px' }, { translate: '0' }], 220);
    progress.cancel();
    setHolding(false);
  };
  useEffect(() => () => run.current?.cancel(), []);

  return (
    <button
      type="button"
      ref={button}
      className={`btn hold ${className}`}
      data-holding={holding}
      data-testid={testId}
      onPointerDown={(e) => e.button === 0 && start()}
      onPointerUp={stop}
      onPointerLeave={stop}
      onPointerCancel={stop}
      onBlur={stop}
      onKeyDown={(e) => {
        if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) {
          e.preventDefault();
          start();
        }
      }}
      onKeyUp={stop}
      onContextMenu={(e) => e.preventDefault()}
      onClick={(e) => {
        // Screen readers click without pressing: twice within four seconds counts as holding.
        if (e.detail !== 0) return;
        if (Date.now() - armedAt.current < 4000) onConfirm();
        armedAt.current = Date.now();
      }}
    >
      <span className="hold-fill" ref={fill} aria-hidden="true" />
      {icon}
      <span>{label}</span>
    </button>
  );
}

/** Fills from below like a liquid, with a small burst. */
export function HeartButton({ on, onChange, labels, testId }: { on: boolean; onChange: (on: boolean) => void; labels: { on: string; off: string }; testId?: string }) {
  const burst = useRef<HTMLSpanElement>(null);
  const icon = useRef<HTMLSpanElement>(null);
  return (
    <button
      type="button"
      className="heart"
      aria-pressed={on}
      aria-label={on ? labels.on : labels.off}
      title={on ? labels.on : labels.off}
      data-testid={testId}
      onClick={(e) => {
        e.stopPropagation();
        animate(icon.current, [{ scale: '1' }, { scale: '0.78', offset: 0.25 }, { scale: '1.16', offset: 0.65 }, { scale: '1' }], 380, SPRING);
        if (!on) animate(burst.current, [{ transform: 'scale(0.4)', opacity: 0.9 }, { transform: 'scale(1.7)', opacity: 0 }], 420);
        onChange(!on);
      }}
    >
      <span className="heart-burst" ref={burst} aria-hidden="true" />
      <span className="heart-icon" ref={icon}>
        <Heart />
        <span className="heart-fill">
          <Heart fill="currentColor" />
        </span>
      </span>
    </button>
  );
}
