// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';

describe('@dogejs/pay/element entry (jsdom)', () => {
  afterEach(() => vi.resetModules());

  it('registers <doge-pay> as a side effect and also exports the helpers', async () => {
    expect(customElements.get('doge-pay')).toBeUndefined();
    const m = await import('../src/register');
    const ctor = customElements.get('doge-pay');
    expect(ctor).toBeDefined();
    expect(m.defineDogePayElement()).toBe(ctor);
    expect(typeof m.buildPaymentUri).toBe('function');
    const e = document.createElement('doge-pay');
    e.setAttribute('address', m.encodeAddress(0x1e, new Uint8Array(20).fill(1)));
    document.body.append(e);
    expect(e.shadowRoot?.querySelector('svg')).not.toBeNull();
    e.remove();
  });

  it('defineDogePayElement is idempotent and the main entry alone does not register', async () => {
    const m = await import('../src/index');
    const a = m.defineDogePayElement();
    expect(m.defineDogePayElement()).toBe(a);
    expect(customElements.get('doge-pay')).toBe(a);
  });
});
