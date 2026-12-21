import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

it('registers and removes a Windows context menu for every associated image type', () => {
	const config = JSON.parse(readFileSync('src-tauri/tauri.conf.json', 'utf8'));
	const associations: { ext: string[]; name: string }[] = config.bundle.fileAssociations;
	const hooks = readFileSync('src-tauri/installer-hooks.nsh', 'utf8');
	const extensions = associations.flatMap((association) => association.ext).sort();
	const registered = [...hooks.matchAll(/!insertmacro WEBVIEW_CONTEXT_MENU (\w+)/g)]
		.map((match) => match[1])
		.sort();
	const removed = [...hooks.matchAll(/!insertmacro WEBVIEW_REMOVE_CONTEXT_MENU (\w+)/g)]
		.map((match) => match[1])
		.sort();

	expect(registered).toEqual(extensions);
	expect(removed).toEqual(extensions);
	expect(new Set(associations.map((association) => association.name)).size).toBe(
		associations.length
	);
	for (const association of associations) expect(association.name).toMatch(/^WASMagick\./);
});
