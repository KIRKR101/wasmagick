import { expect, test } from 'vitest';
import { nativeSlug, sharpPackages } from '../tooling/native-platform.js';

test('selects the native Linux bundle for each supported architecture', () => {
	expect(nativeSlug('linux', 'arm64')).toBe('linux-arm64');
	expect(nativeSlug('linux', 'x64')).toBe('linux-x64');
	expect(() => nativeSlug('linux', 'arm')).toThrow('Unsupported native platform: linux-arm');
});

test('selects only the Sharp packages for the target platform and libc', () => {
	expect(sharpPackages('linux', 'x64', 'glibc')).toEqual([
		'colour',
		'sharp-linux-x64',
		'sharp-libvips-linux-x64'
	]);
	expect(sharpPackages('linux', 'arm64', 'musl')).toEqual([
		'colour',
		'sharp-linuxmusl-arm64',
		'sharp-libvips-linuxmusl-arm64'
	]);
	expect(sharpPackages('darwin', 'arm64', null)).toEqual([
		'colour',
		'sharp-darwin-arm64',
		'sharp-libvips-darwin-arm64'
	]);
	expect(sharpPackages('win32', 'x64', null)).toEqual(['colour', 'sharp-win32-x64']);
});
