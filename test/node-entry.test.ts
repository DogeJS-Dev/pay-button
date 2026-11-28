// @vitest-environment node
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const dist = fileURLToPath(new URL('../dist/index.mjs', import.meta.url));

function runInFreshNode(code: string): string {
  return execFileSync(process.execPath, ['--input-type=module', '-e', code], { encoding: 'utf8' }).trim();
}

describe('built main entry in plain Node (no DOM)', () => {
  it('has been built', () => expect(existsSync(dist)).toBe(true));

  it('imports without HTMLElement/window/document and the helpers work', () => {
    const out = runInFreshNode(`
      if (typeof HTMLElement !== 'undefined' || typeof window !== 'undefined' || typeof document !== 'undefined' || typeof customElements !== 'undefined') throw new Error('DOM present');
      const m = await import(${JSON.stringify(dist)});
      const addr = m.encodeAddress(0x1e, new Uint8Array(20).fill(1));
      const v = m.validateAddress(addr);
      const uri = m.buildPaymentUri({ address: addr, amount: '20', label: 'Coffee' });
      let err = '';
      try { m.getDogePayElement(); } catch (e) { err = e.message; }
      console.log(JSON.stringify({ keys: Object.keys(m).sort(), ok: v.ok, uri, err, koinu: String(m.parseAmount('1.5').koinu) }));
    `);
    const r = JSON.parse(out) as { keys: string[]; ok: boolean; uri: string; err: string; koinu: string };
    expect(r.keys).toEqual(expect.arrayContaining(['validateAddress', 'buildPaymentUri', 'getDogePayElement', 'defineDogePayElement', 'EsploraBackend']));
    expect(r.ok).toBe(true);
    expect(r.uri).toMatch(/^dogecoin:D[1-9A-HJ-NP-Za-km-z]+\?amount=20&label=Coffee$/);
    expect(r.err).toMatch(/needs a DOM/);
    expect(r.koinu).toBe('150000000');
  });
});
