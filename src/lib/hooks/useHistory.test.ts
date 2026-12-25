import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HistoryState, type HistoryEntry } from './useHistory.svelte';
import { DEFAULT_SETTINGS, type MagickState } from '$lib/useMagick.svelte';
import type { MagickSettings } from '$lib/types';

function entry(id: number, settings: MagickSettings, label: string): HistoryEntry {
	return {
		id,
		label,
		settings,
		blobUrl: 'blob:x',
		width: 1,
		height: 1,
		format: 'webp',
		size: 0,
		time: 0,
		ts: 0,
		isOriginal: false,
		saved: false,
		statsMessage: ''
	};
}

let nextUrl = 0;

beforeEach(() => {
	vi.clearAllMocks();
	nextUrl = 0;
	vi.stubGlobal(
		'fetch',
		vi.fn(async () => new Response(new Blob(['image'])))
	);
	vi.stubGlobal('localStorage', { getItem: () => null });
	vi.spyOn(URL, 'createObjectURL').mockImplementation(() => `blob:clone-${++nextUrl}`);
	vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
});

function magick(patch: Partial<MagickState> = {}): MagickState {
	return {
		settings: structuredClone(DEFAULT_SETTINGS),
		originalImageUrl: 'blob:original',
		originalWidth: 100,
		originalHeight: 80,
		originalImageFormat: 'png',
		originalImageSize: 5,
		originalName: 'photo.png',
		processedImageUrl: 'blob:processed',
		processedPreviewUrl: null,
		processedImageFormat: 'webp',
		processedImageSize: 5,
		processedWidth: 50,
		processedHeight: 40,
		processedImageTime: 12,
		statsMessage: '50×40',
		clearPreviewSnapshot: vi.fn(),
		cancelCrop: vi.fn(),
		markPreviewFresh: vi.fn(),
		...patch
	} as unknown as MagickState;
}

describe('HistoryState target labels', () => {
	it('names only the reverted change for undo', () => {
		const h = new HistoryState();
		const base = { ...DEFAULT_SETTINGS };
		const bright: MagickSettings = { ...DEFAULT_SETTINGS, brightness: [120] };
		const brightContrast: MagickSettings = {
			...DEFAULT_SETTINGS,
			brightness: [120],
			contrast: [5]
		};
		h.entries = [
			entry(1, base, 'Original'),
			entry(2, bright, 'Brightness 120%'),
			entry(3, brightContrast, 'Brightness 120% · Contrast 5')
		];
		h.pointer = 2;
		// Must not echo the cumulative entry label.
		expect(h.undoTargetLabel).toBe('Contrast 0 → 5');
	});

	it('names only the re-applied change for redo', () => {
		const h = new HistoryState();
		const base = { ...DEFAULT_SETTINGS };
		const bright: MagickSettings = { ...DEFAULT_SETTINGS, brightness: [120] };
		h.entries = [entry(1, base, 'Original'), entry(2, bright, 'Brightness 120%')];
		h.pointer = 0;
		expect(h.redoTargetLabel).toBe('Brightness 100 → 120');
	});

	it('falls back to the entry label when nothing changed', () => {
		const h = new HistoryState();
		const base = { ...DEFAULT_SETTINGS };
		h.entries = [entry(1, base, 'Original'), entry(2, { ...base }, 'Processed')];
		h.pointer = 1;
		expect(h.undoTargetLabel).toBe('Processed');
	});

	it('returns null at the ends of the stack', () => {
		const h = new HistoryState();
		const base = { ...DEFAULT_SETTINGS };
		h.entries = [entry(1, base, 'Original')];
		h.pointer = 0;
		expect(h.undoTargetLabel).toBeNull();
		expect(h.redoTargetLabel).toBeNull();
	});

	it('resets to an independent snapshot of the original image', async () => {
		const h = new HistoryState();
		const state = magick();
		await h.resetToOriginal(state);

		expect(h.current).toMatchObject({
			label: 'Original',
			blobUrl: 'blob:clone-1',
			width: 100,
			height: 80,
			isOriginal: true
		});
		state.settings.brightness = [120];
		expect(h.current?.settings.brightness).toEqual([100]);
	});

	it('pushes snapshots, discards the redo branch, and revokes its URLs', async () => {
		const h = new HistoryState();
		const state = magick();
		await h.resetToOriginal(state);
		state.settings.brightness = [120];
		await h.pushFromMagick(state, 'Bright');
		state.settings.contrast = [10];
		await h.pushFromMagick(state, 'Contrast');
		await h.undo(state);
		await h.pushFromMagick(state, 'Replacement');

		expect(h.entries.map(({ label }) => label)).toEqual(['Original', 'Bright', 'Replacement']);
		expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:clone-3');
		expect(h.canRedo).toBe(false);
	});

	it('restores original and processed state through undo and redo', async () => {
		const h = new HistoryState();
		const state = magick();
		await h.resetToOriginal(state);
		state.settings.imageFormat = 'PNG';
		await h.pushFromMagick(state, 'PNG');

		await h.undo(state);
		expect(state.processedImageUrl).toBeNull();
		expect(state.clearPreviewSnapshot).toHaveBeenCalled();
		await h.redo(state);
		expect(state.processedImageUrl).toMatch(/^blob:clone-/);
		expect(state.processedImageName).toBe('photo-edited.webp');
		expect(state.markPreviewFresh).toHaveBeenCalled();
	});

	it('applies only the newest navigation when preview reads finish out of order', async () => {
		const h = new HistoryState();
		const state = magick();
		h.entries = [
			{
				...entry(1, { ...DEFAULT_SETTINGS, resizeW: 10 }, 'Small'),
				previewBlobUrl: 'blob:preview'
			},
			entry(2, { ...DEFAULT_SETTINGS, resizeW: 20 }, 'Medium'),
			entry(3, { ...DEFAULT_SETTINGS, resizeW: 30 }, 'Large')
		];
		h.pointer = 2;
		const medium = Promise.withResolvers<Response>();
		vi.mocked(fetch).mockReturnValueOnce(medium.promise);
		const older = h.undo(state);
		const latest = h.undo(state);

		expect(h.pointer).toBe(2);
		expect(state.processedImageUrl).toBe('blob:processed');
		expect(await latest).toBe(true);
		const output = state.processedImageUrl;
		expect(state.settings.resizeW).toBe(10);
		expect(state.processedPreviewUrl).not.toBeNull();
		medium.resolve(new Response(new Blob(['medium'])));
		expect(await older).toBe(false);
		expect(h.pointer).toBe(0);
		expect(state.processedImageUrl).toBe(output);
	});

	it('keeps the current image if a history preview cannot be restored', async () => {
		const h = new HistoryState();
		const state = magick();
		h.entries = [
			{ ...entry(1, DEFAULT_SETTINGS, 'Previous'), previewBlobUrl: 'blob:missing' },
			entry(2, DEFAULT_SETTINGS, 'Current')
		];
		h.pointer = 1;
		vi.spyOn(console, 'warn').mockImplementationOnce(() => {});
		vi.mocked(fetch)
			.mockResolvedValueOnce(new Response(new Blob(['image'])))
			.mockResolvedValueOnce(new Response(null, { status: 404 }));
		expect(await h.undo(state)).toBe(false);
		expect(h.pointer).toBe(1);
		expect(h.canUndo).toBe(true);
		expect(state.processedImageUrl).toBe('blob:processed');
		expect(URL.revokeObjectURL).not.toHaveBeenCalledWith('blob:processed');
	});

	it('marks and clears entries while releasing owned URLs', () => {
		const h = new HistoryState();
		h.entries = [
			{ ...entry(1, structuredClone(DEFAULT_SETTINGS), 'Processed'), outputUrl: 'blob:output' }
		];
		h.pointer = 0;
		h.saveMarkerForOutput('blob:output')?.();
		expect(h.current?.saved).toBe(true);
		h.clear();
		expect(h.count).toBe(0);
		expect(h.pointer).toBe(-1);
		expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:x');
	});

	it('marks the exported entry even when a newer output becomes current', async () => {
		const h = new HistoryState();
		const state = magick();
		const pending = h.pushFromMagick(state, 'First output');
		const markSaved = h.saveMarkerForOutput('blob:processed');
		await pending;

		state.processedImageUrl = 'blob:newer';
		await h.pushFromMagick(state, 'Newer output');
		expect(markSaved).toBeTypeOf('function');
		markSaved?.();
		expect(h.entries[0].saved).toBe(true);
		expect(h.current?.saved).toBe(false);
	});

	it('discards a pending entry when history is cleared', async () => {
		const h = new HistoryState();
		const state = magick();
		await h.resetToOriginal(state);
		let resolveFetch!: (response: Response) => void;
		vi.mocked(fetch).mockImplementationOnce(
			() => new Promise<Response>((resolve) => (resolveFetch = resolve))
		);
		const pending = h.pushFromMagick(state, 'Processed');
		h.clear();
		resolveFetch(new Response(new Blob(['image'])));
		await pending;
		expect(h.count).toBe(0);
		expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:clone-2');
	});

	it('records the settings that produced the output when live settings have changed', async () => {
		const h = new HistoryState();
		const state = magick({ processedSettings: { ...DEFAULT_SETTINGS, resizeW: 50 } });
		state.settings.resizeW = 100;
		await h.pushFromMagick(state, 'Resize to 50');
		expect(h.current?.settings.resizeW).toBe(50);
	});

	it('captures settings before asynchronously cloning the image', async () => {
		const h = new HistoryState();
		const state = magick();
		await h.resetToOriginal(state);
		let resolveFetch!: (response: Response) => void;
		vi.mocked(fetch).mockImplementationOnce(
			() => new Promise<Response>((resolve) => (resolveFetch = resolve))
		);
		const pending = h.pushFromMagick(state, 'Processed');
		state.settings.brightness = [120];
		resolveFetch(new Response(new Blob(['image'])));
		await pending;
		expect(h.current?.settings.brightness).toEqual([100]);
	});

	it('discards a pending original when history is cleared', async () => {
		const h = new HistoryState();
		let resolveFetch!: (response: Response) => void;
		vi.mocked(fetch).mockImplementationOnce(
			() => new Promise<Response>((resolve) => (resolveFetch = resolve))
		);
		const pending = h.resetToOriginal(magick());
		h.clear();
		resolveFetch(new Response(new Blob(['image'])));
		await pending;
		expect(h.count).toBe(0);
		expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:clone-1');
	});
});
