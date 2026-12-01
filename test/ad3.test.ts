// @vitest-environment jsdom
// 0.9.2: a small amber dot before "Waiting for payment" (visual only; no change to payment logic).
import { beforeAll, describe, expect, it } from 'vitest';
import { getDogePayElement } from '../src/index';

beforeAll(() => {
  if (!customElements.get('doge-pay')) customElements.define('doge-pay', getDogePayElement());
});

describe('waiting dot', () => {
  it('is drawn only while waiting and online, and stops under reduced motion', () => {
    const e = document.createElement('doge-pay');
    e.setAttribute('address', 'DH5yaieqoZN36fDVciNyRueRGvGLR3mr7L');
    e.setAttribute('amount', '20');
    document.body.append(e);
    const css = [...(e.shadowRoot?.querySelectorAll('style') ?? [])].map((s) => s.textContent).join('\n') + [...(e.shadowRoot?.adoptedStyleSheets ?? [])].map((s) => [...s.cssRules].map((r) => r.cssText).join('\n')).join('\n');
    expect(css).toContain('[data-state=waiting]:not([data-offline=true]) .status::before');
    expect(css).toMatch(/prefers-reduced-motion:reduce\)\{\*,\*::before,\*::after\{animation:none!important/);
  });
});
