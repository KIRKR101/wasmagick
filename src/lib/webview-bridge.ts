import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';

type ByteEnvelope = { __wasmagickBytes: string };

function toBase64(bytes: Uint8Array): string {
	let binary = '';
	for (let i = 0; i < bytes.length; i += 0x8000) {
		binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
	}
	return btoa(binary);
}

function encode(value: unknown): unknown {
	if (value instanceof Uint8Array) return { __wasmagickBytes: toBase64(value) };
	if (Array.isArray(value)) return value.map(encode);
	if (value && typeof value === 'object') {
		return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, encode(v)]));
	}
	return value;
}

function decode(value: unknown): unknown {
	if (Array.isArray(value)) return value.map(decode);
	if (value && typeof value === 'object') {
		if (typeof (value as ByteEnvelope).__wasmagickBytes === 'string') {
			const text = atob((value as ByteEnvelope).__wasmagickBytes);
			return Uint8Array.from(text, (char) => char.charCodeAt(0));
		}
		return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, decode(v)]));
	}
	return value;
}

export function installWebviewBridge(): void {
	if (typeof window === 'undefined' || !('__TAURI_INTERNALS__' in window) || window.wasmagick)
		return;
	const appWindow = getCurrentWindow();
	const listeners = new Set<(payload: WasmagickFilePayload) => void>();
	const menuListeners = new Set<(action: string) => void>();
	let menuState: WasmagickMenuState | undefined;
	const isTextEditing = () => {
		const element = document.activeElement;
		return (
			element instanceof HTMLElement &&
			(element.isContentEditable ||
				element instanceof HTMLInputElement ||
				element instanceof HTMLTextAreaElement)
		);
	};
	const updateMenu = () => {
		if (menuState)
			void invoke('editor_state', { state: { ...menuState, textEditing: isTextEditing() } });
	};
	document.addEventListener('focusin', updateMenu);
	document.addEventListener('focusout', () => queueMicrotask(updateMenu));
	const dispatchFile = (value: unknown) => {
		const file = decode(value) as WasmagickFilePayload;
		for (const listener of listeners) listener(file);
	};
	const eventsReady = Promise.all([
		listen('wasmagick-open-file', (event) => dispatchFile(event.payload)),
		listen('wasmagick-open-dialog', () => void window.wasmagick?.openImage()),
		listen<string>('wasmagick-menu-action', (event) => {
			if ((event.payload === 'undo' || event.payload === 'redo') && isTextEditing()) {
				document.execCommand(event.payload);
				return;
			}
			for (const listener of menuListeners) listener(event.payload);
		})
	]);
	const call = async <T>(method: string, payload?: unknown): Promise<T> =>
		decode(await invoke('native_call', { method, payload: encode(payload ?? null) })) as T;
	const platform = /Mac/i.test(navigator.platform)
		? 'darwin'
		: /Win/i.test(navigator.platform)
			? 'win32'
			: 'linux';
	window.wasmagick = {
		platform,
		electronVersion: '',
		runtimeName: 'System webview',
		nativeWindowDecorations: true,
		markReady: async () => {
			await eventsReady;
			for (const file of await invoke<unknown[]>('mark_ready')) dispatchFile(file);
			if (await invoke<boolean>('take_open_dialog')) await window.wasmagick?.openImage();
		},
		listSystemFonts: () => call('fonts-list'),
		readSystemFont: (name) => call('fonts-read', name),
		isNativeAvailable: () => call('is-native-available'),
		getNativeVersion: () => call('native-version'),
		getNativeVersions: () => call('native-versions'),
		isNativeRawAvailable: () => call('native-raw-available'),
		listNativeFormats: () => call('native-formats'),
		processNativeImage: (payload) => call('process-native', payload),
		cancelNativeProcess: () => call('cancel-native'),
		getNativeFontMetrics: (payload) => call('font-metrics', payload),
		saveFile: ({ name, data }) => invoke('save_file', { name, data: toBase64(data) }),
		revealSavedFile: () => {
			void invoke('reveal_saved');
		},
		openImage: async () => {
			const file = await invoke('open_image');
			if (file) dispatchFile(file);
		},
		setTheme: (dark) => {
			void appWindow.setTheme(dark ? 'dark' : 'light');
		},
		updateMenuState: (state) => {
			menuState = state;
			updateMenu();
		},
		minimizeWindow: () => {
			void appWindow.minimize();
		},
		toggleMaximizeWindow: () => {
			void appWindow.toggleMaximize();
		},
		closeWindow: () => {
			void appWindow.close();
		},
		isMaximized: () => appWindow.isMaximized(),
		onMaximizeChange: (callback) => {
			let dispose: (() => void) | undefined;
			void appWindow
				.onResized(async () => callback(await appWindow.isMaximized()))
				.then((fn) => (dispose = fn));
			return () => dispose?.();
		},
		onOpenFile: (callback) => {
			listeners.add(callback);
			return () => listeners.delete(callback);
		},
		onMenuAction: (callback) => {
			menuListeners.add(callback);
			return () => menuListeners.delete(callback);
		}
	};
	document.addEventListener(
		'click',
		(event) => {
			const link = (event.target as Element | null)?.closest?.(
				'a[href]'
			) as HTMLAnchorElement | null;
			if (link && /^https?:/i.test(link.href) && link.origin !== location.origin) {
				event.preventDefault();
				void invoke('open_external', { url: link.href });
			}
		},
		true
	);
}
