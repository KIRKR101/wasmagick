import { expect, test } from 'vitest';
import { nativeSlug } from '../tooling/native-platform.js';

test('selects the native Linux bundle for each supported architecture', () => {
	expect(nativeSlug('linux', 'arm64')).toBe('linux-arm64');
	expect(nativeSlug('linux', 'x64')).toBe('linux-x64');
	expect(() => nativeSlug('linux', 'arm')).toThrow('Unsupported native platform: linux-arm');
});
