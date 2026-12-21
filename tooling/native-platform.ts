export type NativeSlug = 'linux-x64' | 'linux-arm64' | 'win-x64' | 'mac-arm64' | 'mac-x64';

export function nativeSlug(platform: string, arch: string): NativeSlug {
	if (platform === 'linux' && (arch === 'x64' || arch === 'arm64')) return `linux-${arch}`;
	if (platform === 'darwin' && (arch === 'x64' || arch === 'arm64')) return `mac-${arch}`;
	if (platform === 'win32' && arch === 'x64') return 'win-x64';
	throw new Error(`Unsupported native platform: ${platform}-${arch}`);
}
