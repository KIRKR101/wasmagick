import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, expect, test } from 'vitest';

const script = resolve('tooling/release-artifacts.mjs');
const temporary = mkdtempSync(join(tmpdir(), 'wasmagick-release-'));
afterEach(() => rmSync(temporary, { recursive: true, force: true }));

test('stages all release installers, generates checksums, and points the cask at the DMG', () => {
	const bundles = join(temporary, 'bundles');
	const output = join(temporary, 'artifacts');
	for (const [dir, file] of [
		['dmg', 'original.dmg'],
		['nsis', 'original.exe'],
		['deb', 'original.deb'],
		['appimage', 'original.AppImage']
	]) {
		mkdirSync(join(bundles, dir), { recursive: true });
		writeFileSync(join(bundles, dir, file), file);
	}
	for (const platform of ['macos', 'windows', 'linux']) {
		execFileSync(process.execPath, [script, 'stage', platform, bundles, output, '1.2.3']);
	}
	execFileSync(process.execPath, [script, 'checksums', output]);
	const filenames = [
		'WASMagick-1.2.3-linux-x64.AppImage',
		'WASMagick-1.2.3-linux-x64.deb',
		'WASMagick-1.2.3-macos-arm64.dmg',
		'WASMagick-1.2.3-windows-x64.exe'
	];
	const expected = filenames.map((name) => {
		const hash = createHash('sha256')
			.update(readFileSync(join(output, name)))
			.digest('hex');
		return `${hash}  ${name}`;
	});
	expect(readFileSync(join(output, 'SHA256SUMS.txt'), 'utf8')).toBe(`${expected.join('\n')}\n`);
	const cask = execFileSync('bash', ['tooling/publish-cask.sh', output], {
		env: { ...process.env, SOURCE_REPO: 'example/wasmagick', VERSION: '1.2.3', DRY_RUN: '1' },
		encoding: 'utf8'
	});
	expect(cask).toContain('WASMagick-#{version}-macos-arm64.dmg');
	expect(cask).toContain(expected[2].slice(0, 64));
});
