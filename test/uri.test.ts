import { describe, expect, it } from 'vitest';
import { buildPaymentUri } from '../src/uri';

describe('buildPaymentUri', () => {
  it('builds a bare address URI', () => {
    expect(buildPaymentUri({ address: 'DX' })).toBe('dogecoin:DX');
  });
  it('omits empty params', () => {
    expect(buildPaymentUri({ address: 'DX', amount: '', label: '', message: undefined })).toBe('dogecoin:DX');
  });
  it('includes all params in order', () => {
    expect(buildPaymentUri({ address: 'DX', amount: '20', label: 'Coffee', message: 'Order 12' })).toBe(
      'dogecoin:DX?amount=20&label=Coffee&message=Order%2012',
    );
  });
  it('percent-encodes reserved and non-ASCII characters', () => {
    const uri = buildPaymentUri({ address: 'DX', label: 'A&B=C?#', message: 'café \u{1F415} 100%' });
    expect(uri).toBe('dogecoin:DX?label=A%26B%3DC%3F%23&message=caf%C3%A9%20%F0%9F%90%95%20100%25');
    const parsed = new URLSearchParams(uri.split('?')[1]);
    expect(parsed.get('label')).toBe('A&B=C?#');
    expect(parsed.get('message')).toBe('café \u{1F415} 100%');
  });
  it('supports a single param', () => {
    expect(buildPaymentUri({ address: 'DX', message: 'hi' })).toBe('dogecoin:DX?message=hi');
  });
});
