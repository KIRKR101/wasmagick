/** Assemble the native worker and its private runtime for the webview build. */
import { createHash } from 'node:crypto';
import {
	chmodSync,
	cpSync,
	existsSync,
	lstatSync,
	mkdirSync,
	readFileSync,
	readdirSync,
	rmSync,
	writeFileSync
} from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const destination = join(root, 'src-tauri', 'resources', 'desktop-runtime');
const cache = join(root, 'tooling', 'node-runtime');
const version = '22.16.0';
const platform = process.platform === 'win32' ? 'win' : process.platform;
const arch = process.arch === 'arm64' ? 'arm64' : 'x64';
if (
	!['darwin', 'linux', 'win'].includes(platform) ||
	!['x64', 'arm64'].includes(process.arch) ||
	(platform !== 'darwin' && arch !== 'x64')
) {
	throw new Error(`Unsupported native webview build target: ${platform}-${arch}`);
}
const stem = `node-v${version}-${platform}-${arch}`;
const archiveName = `${stem}.${platform === 'win' ? 'zip' : 'tar.gz'}`;
const nodeName = platform === 'win' ? 'node.exe' : 'node';
const nodePath = join(cache, stem, platform === 'win' ? nodeName : `bin/${nodeName}`);

if (!existsSync(nodePath)) {
	mkdirSync(cache, { recursive: true });
	const base = `https://nodejs.org/dist/v${version}`;
	const [archiveResponse, hashesResponse] = await Promise.all([
		fetch(`${base}/${archiveName}`),
		fetch(`${base}/SHASUMS256.txt`)
	]);
	if (!archiveResponse.ok || !hashesResponse.ok) throw new Error('Node runtime download failed');
	const data = Buffer.from(await archiveResponse.arrayBuffer());
	const hashes = await hashesResponse.text();
	const expected = hashes
		.split('\n')
		.find((line) => line.endsWith(`  ${archiveName}`))
		?.split(' ')[0];
	const actual = createHash('sha256').update(data).digest('hex');
	if (!expected || actual !== expected) throw new Error('Node runtime checksum mismatch');
	const archive = join(cache, archiveName);
	writeFileSync(archive, data);
	try {
		execFileSync('tar', ['-xf', archive, '-C', cache], { stdio: 'inherit' });
	} finally {
		rmSync(archive, { force: true });
	}
}
if (!existsSync(nodePath)) throw new Error(`Node runtime not found at ${nodePath}`);
if (!existsSync(join(root, 'native-bundle', 'magick')))
	throw new Error('Run npm run stage:native first');
rmSync(destination, { recursive: true, force: true });
mkdirSync(join(destination, 'electron'), { recursive: true });
mkdirSync(join(destination, 'node_modules', '@img'), { recursive: true });
cpSync(nodePath, join(destination, nodeName));
cpSync(join(cache, stem, 'LICENSE'), join(destination, 'NODE-LICENSE'));
for (const file of ['webview-worker.cjs', 'magick-native.cjs', 'system-fonts.cjs']) {
	cpSync(join(root, 'electron', file), join(destination, 'electron', file));
}
for (const name of ['sharp', 'detect-libc', 'semver', '@img']) {
	cpSync(join(root, 'node_modules', name), join(destination, 'node_modules', name), {
		recursive: true
	});
}
cpSync(join(root, 'native-bundle', 'magick'), join(destination, 'magick-bundle'), {
	recursive: true
});
if (process.platform === 'darwin') {
	const workflow = join(destination, 'WASMagick.workflow');
	cpSync(join(root, 'packaging/macos/WASMagick.workflow'), workflow, { recursive: true });
	const document = join(workflow, 'Contents/document.wflow');
	writeFileSync(
		document,
		readFileSync(document, 'utf8').replaceAll('com.wasmagick.app', 'com.wasmagick.webview-preview')
	);
	const info = join(workflow, 'Contents/Info.plist');
	writeFileSync(
		info,
		readFileSync(info, 'utf8')
			.replaceAll('Edit with WASMagick', 'Edit with WASMagick Webview Preview')
			.replaceAll('com.wasmagick.finder-action', 'com.wasmagick.webview-preview.finder-action')
	);
}
// Tauri copies resources to its target directory on every build. Homebrew
// supplies read-only dylibs, which otherwise cannot be overwritten there.
function makeWritable(path: string): void {
	const stat = lstatSync(path);
	if (stat.isSymbolicLink()) return;
	chmodSync(path, stat.mode | 0o200);
	if (stat.isDirectory()) for (const entry of readdirSync(path)) makeWritable(join(path, entry));
}
makeWritable(destination);
console.log(`Staged webview native runtime at ${destination}`);
