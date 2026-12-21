// Keep the native package and installer versions in sync with npm releases.
import { readFileSync, writeFileSync } from 'node:fs';

const version = process.argv[2];
if (!version || !/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(version)) {
	throw new Error('Expected a semantic version, for example 1.2.3');
}
const configPath = 'src-tauri/tauri.conf.json';
const config = readFileSync(configPath, 'utf8');
const configVersion = JSON.parse(config).version;
const updatedConfig = config.replace(
	/^(\s*"version": ")[^"]+("[,\s]*)$/m,
	(_, prefix, suffix) => `${prefix}${version}${suffix}`
);
if (JSON.parse(updatedConfig).version !== version || (!configVersion && updatedConfig === config)) {
	throw new Error('Could not find the Tauri configuration version');
}
writeFileSync(configPath, updatedConfig);

const cargoPath = 'src-tauri/Cargo.toml';
const cargo = readFileSync(cargoPath, 'utf8');
const updated = cargo.replace(
	/^(\[package\]\nname = "[^"]+"\nversion = ")[^"]+("\n)/,
	(_, prefix, suffix) => `${prefix}${version}${suffix}`
);
if (updated === cargo && !cargo.includes(`version = "${version}"`)) {
	throw new Error('Could not find the Tauri package version');
}
writeFileSync(cargoPath, updated);
