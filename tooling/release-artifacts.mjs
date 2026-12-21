import { createHash } from 'node:crypto';
import { copyFile, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const targets = {
	macos: [['dmg', '.dmg', 'macos-arm64']],
	windows: [['nsis', '.exe', 'windows-x64']],
	linux: [
		['deb', '.deb', 'linux-x64'],
		['appimage', '.AppImage', 'linux-x64']
	]
};

async function stage(platform, bundleRoot, output, version) {
	if (!targets[platform] || !version || !/^[0-9A-Za-z.+-]+$/.test(version)) {
		throw new Error(
			'Usage: release-artifacts.mjs stage <macos|windows|linux> <bundle-root> <output> <version>'
		);
	}
	await mkdir(output, { recursive: true });
	for (const [directory, extension, suffix] of targets[platform]) {
		const files = (await readdir(join(bundleRoot, directory))).filter((file) =>
			file.endsWith(extension)
		);
		if (files.length !== 1)
			throw new Error(`Expected exactly one ${extension} in ${directory}; found ${files.length}`);
		const name = `WASMagick-${version}-${suffix}${extension}`;
		await copyFile(join(bundleRoot, directory, files[0]), join(output, name));
		console.log(name);
	}
}

async function checksums(directory) {
	const files = (await readdir(directory))
		.filter((name) => /\.(dmg|exe|deb|AppImage)$/.test(name))
		.sort();
	if (files.length !== 4)
		throw new Error(`Expected four release installers; found ${files.length}`);
	const lines = [];
	for (const file of files) {
		const digest = createHash('sha256')
			.update(await readFile(join(directory, file)))
			.digest('hex');
		lines.push(`${digest}  ${file}`);
	}
	await writeFile(join(directory, 'SHA256SUMS.txt'), `${lines.join('\n')}\n`);
}

const [command, ...args] = process.argv.slice(2);
if (command === 'stage' && args.length === 4) await stage(...args);
else if (command === 'checksums' && args.length === 1) await checksums(...args);
else throw new Error('Expected stage or checksums command');
