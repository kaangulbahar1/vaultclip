// Drives a page the way a person does: real pointer and key events at the place where the thing is, so a
// covered or misplaced button fails the test. `$` in a selector stands for [data-testid=…]: `$save`.
import { waitFor } from './harness.mjs';

const KEYS = {
  Enter: [13, '\r'], Escape: [27], ArrowLeft: [37], ArrowUp: [38], ArrowRight: [39], ArrowDown: [40], Tab: [9], ' ': [32, ' '], Backspace: [8], End: [35], a: [65]
};

export class Ui {
  constructor(cdp) {
    this.cdp = cdp;
  }

  css(selector) {
    return selector.replace(/\$([a-z0-9_-]+)/gi, '[data-testid="$1"]');
  }

  run(body, ...args) {
    return this.cdp.evaluate(`(${body})(${args.map((a) => JSON.stringify(a)).join(',')})`);
  }

  count(selector) {
    return this.run((s) => document.querySelectorAll(s).length, this.css(selector));
  }

  text(selector) {
    return this.run((s) => document.querySelector(s)?.innerText ?? null, this.css(selector));
  }

  attr(selector, name) {
    return this.run((s, n) => document.querySelector(s)?.getAttribute(n) ?? null, this.css(selector), name);
  }

  wait(selector, timeoutMs = 10000) {
    return waitFor(async () => (await this.count(selector)) > 0, { timeoutMs, intervalMs: 60, label: selector });
  }

  gone(selector, timeoutMs = 10000) {
    return waitFor(async () => (await this.count(selector)) === 0, { timeoutMs, intervalMs: 60, label: `${selector} kaybolmalı` });
  }

  waitText(selector, part, timeoutMs = 10000) {
    return waitFor(async () => ((await this.text(selector)) ?? '').includes(part), { timeoutMs, intervalMs: 60, label: `${selector} içinde "${part}"` });
  }

  /** The middle of an element, once it is there, still, and really on top. */
  async at(selector, { index = 0 } = {}) {
    await this.wait(selector);
    let last = '';
    return waitFor(
      async () => {
        const spot = await this.run(
          (s, i) => {
            const el = document.querySelectorAll(s)[i];
            if (!el) return null;
            const r0 = el.getBoundingClientRect();
            if (r0.bottom < 0 || r0.top > innerHeight || r0.bottom > innerHeight) el.scrollIntoView({ block: 'center', behavior: 'instant' });
            const r = el.getBoundingClientRect();
            const x = r.x + r.width / 2;
            const y = r.y + r.height / 2;
            const top = document.elementFromPoint(x, y);
            return { x, y, free: Boolean(top && (el === top || el.contains(top) || top.contains(el))), over: top?.className ?? '' };
          },
          this.css(selector),
          index
        );
        if (!spot) return null;
        const now = `${spot.x},${spot.y}`;
        const still = now === last;
        last = now;
        if (!spot.free) throw new Error(`${selector} şunun altında: ${spot.over}`);
        return still ? spot : null;
      },
      { timeoutMs: 6000, intervalMs: 40, label: `${selector} tıklanabilir olmalı` }
    );
  }

  mouse(type, { x, y }, extra = {}) {
    return this.cdp.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1, ...extra });
  }

  async hover(selector, options) {
    const spot = await this.at(selector, options);
    await this.mouse('mouseMoved', spot, { button: 'none', buttons: 0 });
    return spot;
  }

  async click(selector, options = {}) {
    const spot = await this.hover(selector, options);
    await this.mouse('mousePressed', spot, { modifiers: options.modifiers ?? 0 });
    await this.mouse('mouseReleased', spot, { modifiers: options.modifiers ?? 0 });
  }

  /** Holds a button for `ms`, or like a person: until its bar is full (later than usual on a busy computer). */
  async hold(selector, ms = 0) {
    const spot = await this.hover(selector);
    await this.mouse('mousePressed', spot);
    if (ms) await new Promise((r) => setTimeout(r, ms));
    else {
      await waitFor(() => this.run((s) => document.querySelector(s)?.dataset.holding === 'true', this.css(selector)), { timeoutMs: 3000, intervalMs: 30, label: `${selector} basılı` });
      await waitFor(() => this.run((s) => document.querySelector(s)?.dataset.holding !== 'true', this.css(selector)), { timeoutMs: 15000, intervalMs: 30, label: `${selector} doldu` });
    }
    await this.mouse('mouseReleased', spot);
  }

  async key(key, modifiers = 0) {
    const [code, text] = KEYS[key];
    const base = { key, code: key.length === 1 && key !== ' ' ? `Key${key.toUpperCase()}` : key === ' ' ? 'Space' : key, windowsVirtualKeyCode: code, nativeVirtualKeyCode: code, modifiers };
    await this.cdp.send('Input.dispatchKeyEvent', { type: text && !modifiers ? 'keyDown' : 'rawKeyDown', ...base, ...(text && !modifiers ? { text } : {}) });
    await this.cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
  }

  /** Replaces what is in a field. */
  async fill(selector, text) {
    await this.run((s) => {
      const el = document.querySelector(s);
      el.focus();
      el.select();
    }, this.css(selector));
    if (text) await this.cdp.send('Input.insertText', { text });
    else await this.key('Backspace');
  }

  /** Pastes like the keyboard shortcut does, without touching the computer's clipboard. */
  paste(selector, text) {
    return this.run(
      (s, value) => {
        const el = document.querySelector(s);
        el.focus();
        const data = new DataTransfer();
        data.setData('text/plain', value);
        data.setData('text', value);
        el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
      },
      this.css(selector),
      text
    );
  }
}
