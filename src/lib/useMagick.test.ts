import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { useMagick, type MagickState } from './useMagick.svelte';
import { isColorDirty } from './utils';
import { extractExif } from './exif';

vi.mock('./exif', async () => {
	const actual = await vi.importActual<typeof import('./exif')>('./exif');
	return { ...actual, extractExif: vi.fn() };
});

describe('MagickState', () => {
	let magick: MagickState;

	beforeEach(() => {
		magick = useMagick();
	});

	describe('hexToRgb', () => {
		it.each([
			['#ff0000', { r: 255, g: 0, b: 0 }],
			['#fff', { r: 255, g: 255, b: 255 }],
			['00ff00', { r: 0, g: 255, b: 0 }],
			['#000000', { r: 0, g: 0, b: 0 }],
			['ffffff', { r: 255, g: 255, b: 255 }],
			['#0000ff', { r: 0, g: 0, b: 255 }],
			['#808080', { r: 128, g: 128, b: 128 }]
		] as const)('converts %s to RGB', (hex, rgb) => {
			expect(magick.hexToRgb(hex)).toEqual(rgb);
		});
	});

	describe('resetExport', () => {
		it('should reset export settings', () => {
			magick.settings.imageFormat = 'PNG';
			magick.settings.quality = [50];
			magick.settings.stripMeta = true;

			magick.resetExport();

			expect(magick.settings.imageFormat).toBe('WebP');
			expect(magick.settings.quality).toEqual([85]);
			expect(magick.settings.stripMeta).toBe(false);
		});
	});

	describe('clearSource', () => {
		it('should clear source bytes and URLs', () => {
			magick.sourceBytes = new Uint8Array([1, 2, 3]);
			magick.originalImageUrl = 'blob:http://test';

			magick.clearSource();

			expect(magick.sourceBytes).toBeNull();
			expect(magick.originalImageUrl).toBeNull();
		});
	});

	describe('resetGeometry', () => {
		it('should reset all geometry settings', () => {
			magick.settings.resizeW = 800;
			magick.settings.resizeH = 600;
			magick.settings.rotate = '90';
			magick.settings.flip = true;
			magick.settings.flop = true;

			magick.resetGeometry();

			expect(magick.settings.resizeW).toBeNull();
			expect(magick.settings.resizeH).toBeNull();
			expect(magick.settings.rotate).toBe('0');
			expect(magick.settings.flip).toBe(false);
			expect(magick.settings.flop).toBe(false);
		});
	});

	describe('resetColor', () => {
		it('should reset all color settings', () => {
			magick.settings.brightness = [150];
			magick.settings.saturation = [200];
			magick.settings.hue = [50];
			magick.settings.contrast = [25];
			magick.settings.normalizeImage = true;
			magick.settings.colorSpace = 'Gray';
			magick.settings.levelBlackpoint = { All: [10], Red: [20], Green: [30], Blue: [40] };
			magick.settings.levelWhitepoint = { All: [90], Red: [80], Green: [70], Blue: [60] };
			magick.settings.levelGamma = { All: [1.2], Red: [1.3], Green: [1.4], Blue: [1.5] };

			magick.resetColor();

			expect(magick.settings.brightness).toEqual([100]);
			expect(magick.settings.saturation).toEqual([100]);
			expect(magick.settings.hue).toEqual([100]);
			expect(magick.settings.contrast).toEqual([0]);
			expect(magick.settings.normalizeImage).toBe(false);
			expect(magick.settings.colorSpace).toBe('RGB');
			expect(magick.settings.levelBlackpoint).toEqual({
				All: [0],
				Red: [0],
				Green: [0],
				Blue: [0]
			});
			expect(magick.settings.levelWhitepoint).toEqual({
				All: [100],
				Red: [100],
				Green: [100],
				Blue: [100]
			});
			expect(magick.settings.levelGamma).toEqual({
				All: [1.0],
				Red: [1.0],
				Green: [1.0],
				Blue: [1.0]
			});
		});
	});
	describe('resetSettings', () => {
		it('should reset all settings', () => {
			magick.settings.resizeW = 800;
			magick.settings.imageFormat = 'PNG';
			magick.settings.brightness = [150];
			magick.settings.effect = 'grayscale';

			magick.resetSettings();

			expect(magick.settings.resizeW).toBeNull();
			expect(magick.settings.imageFormat).toBe('WebP');
			expect(magick.settings.brightness).toEqual([100]);
			expect(magick.settings.effect).toBe('none');
		});
	});

	describe('state initialization', () => {
		it('should initialize with correct default values', () => {
			expect(magick.wasmLoaded).toBe(false);
			expect(magick.nativeAvailable).toBe(false);
			expect(magick.engine).toBe('wasm');
			expect(magick.isLoading).toBe(false);
			expect(magick.statsMessage).toBe('Ready');
			expect(magick.sourceBytes).toBeNull();
			expect(magick.originalImageUrl).toBeNull();
			expect(magick.processedImageUrl).toBeNull();
		});

		it('uses a friendly unsupported-format message when EXIF extraction fails', async () => {
			const extractExifMock = vi.mocked(extractExif);
			extractExifMock.mockReset();
			extractExifMock.mockRejectedValueOnce(new Error('Unknown error'));
			magick.sourceBytes = new Uint8Array([1, 2, 3]);

			await magick.ensureExif();

			expect(magick.exifError).toBe('Format probably not supported');
			expect(magick.exifChecked).toBe(true);
		});

		describe('initNative', () => {
			const g = globalThis as unknown as { window?: unknown };
			let savedWindow: unknown;

			beforeEach(() => {
				savedWindow = g.window;
			});

			afterEach(() => {
				if (savedWindow === undefined) delete g.window;
				else g.window = savedWindow;
			});

			it('returns false without an Electron bridge', async () => {
				delete g.window;
				expect(await magick.initNative()).toBe(false);
				expect(magick.nativeAvailable).toBe(false);
				expect(magick.wasmLoaded).toBe(false);
			});

			it('returns false when no native binary is bundled', async () => {
				g.window = { wasmagick: { isNativeAvailable: async () => false } };
				expect(await magick.initNative()).toBe(false);
				expect(magick.nativeAvailable).toBe(false);
				expect(magick.wasmLoaded).toBe(false);
			});

			it('marks the engine ready when a native binary is bundled', async () => {
				g.window = { wasmagick: { isNativeAvailable: async () => true } };
				expect(await magick.initNative()).toBe(true);
				expect(magick.nativeAvailable).toBe(true);
				expect(magick.engine).toBe('native');
				// wasmLoaded is the app-wide "engine ready" flag that the
				// viewport and panels gate on; without it the UI would sit on
				// the loading screen forever despite native being ready.
				expect(magick.wasmLoaded).toBe(true);
				expect(magick.statsMessage).toBe('Ready (native ImageMagick)');
			});

			it('uses the native writable-format list and repairs an unavailable saved format', async () => {
				magick.settings.imageFormat = 'WebP';
				g.window = {
					wasmagick: {
						isNativeAvailable: async () => true,
						listNativeFormats: async () => [
							{ format: 'PNG', supportsWriting: true },
							{ format: 'AVIF', supportsWriting: true },
							{ format: 'WEBP', supportsWriting: false }
						]
					}
				};

				expect(await magick.initNative()).toBe(true);
				expect(magick.settings.imageFormat).toBe('PNG');
				expect(magick.exportFormats.map((format) => format.value)).toEqual(['PNG', 'AVIF']);
			});

			it('selects the capability list for the active engine across RAW fallback combinations', () => {
				magick.nativeAvailable = true;
				magick.nativeRawAvailable = false;
				magick.nativeExportFormats = [
					{ value: 'PNG', label: 'PNG', extension: 'png', mimeType: null, description: '' }
				];
				magick.wasmExportFormats = [
					{ value: 'WebP', label: 'WebP', extension: 'webp', mimeType: null, description: '' },
					{ value: 'HEIC', label: 'HEIC', extension: 'heic', mimeType: null, description: '' }
				];

				magick.originalName = 'photo.png';
				expect(magick.engine).toBe('native');
				expect(magick.exportFormats.map((format) => format.value)).toEqual(['PNG']);

				magick.originalName = 'photo.cr2';
				expect(magick.engine).toBe('wasm');
				expect(magick.exportFormats.map((format) => format.value)).toEqual(['WebP', 'HEIC']);

				magick.nativeRawAvailable = true;
				expect(magick.engine).toBe('native');
				expect(magick.exportFormats.map((format) => format.value)).toEqual(['PNG']);
			});

			it('keeps WASM available when native RAW support is absent', async () => {
				g.window = {
					wasmagick: {
						isNativeAvailable: async () => true,
						isNativeRawAvailable: async () => false
					}
				};

				expect(await magick.initNative()).toBe(true);
				expect(magick.nativeAvailable).toBe(true);
				expect(magick.nativeRawAvailable).toBe(false);
				expect(magick.wasmLoaded).toBe(false);
				magick.originalName = 'input.cr2';
				expect(magick.engine).toBe('wasm');
			});
		});

		it('should have correct default settings', () => {
			expect(magick.settings.imageFormat).toBe('WebP');
			expect(magick.settings.quality).toEqual([85]);
			expect(magick.settings.stripMeta).toBe(false);
			expect(magick.settings.rotate).toBe('0');
			expect(magick.settings.effect).toBe('none');
		});

		it('should have per-channel level defaults', () => {
			expect(magick.settings.levelBlackpoint).toEqual({
				All: [0],
				Red: [0],
				Green: [0],
				Blue: [0]
			});
			expect(magick.settings.levelWhitepoint).toEqual({
				All: [100],
				Red: [100],
				Green: [100],
				Blue: [100]
			});
			expect(magick.settings.levelGamma).toEqual({
				All: [1.0],
				Red: [1.0],
				Green: [1.0],
				Blue: [1.0]
			});
		});
	});

	describe('per-channel level settings', () => {
		it('should allow independent per-channel level values', () => {
			magick.settings.levelBlackpoint.Red = [25];
			magick.settings.levelWhitepoint.Red = [75];
			magick.settings.levelGamma.Red = [1.5];

			expect(magick.settings.levelBlackpoint.All).toEqual([0]);
			expect(magick.settings.levelBlackpoint.Green).toEqual([0]);
			expect(magick.settings.levelBlackpoint.Blue).toEqual([0]);
			expect(magick.settings.levelBlackpoint.Red).toEqual([25]);

			expect(magick.settings.levelWhitepoint.Red).toEqual([75]);
			expect(magick.settings.levelGamma.Red).toEqual([1.5]);
		});

		it('should allow all channels to be set independently', () => {
			magick.settings.levelBlackpoint = {
				All: [5],
				Red: [10],
				Green: [15],
				Blue: [20]
			};
			magick.settings.levelWhitepoint = {
				All: [95],
				Red: [90],
				Green: [85],
				Blue: [80]
			};
			magick.settings.levelGamma = {
				All: [1.1],
				Red: [1.2],
				Green: [1.3],
				Blue: [1.4]
			};

			expect(magick.settings.levelBlackpoint.All[0]).toBe(5);
			expect(magick.settings.levelBlackpoint.Red[0]).toBe(10);
			expect(magick.settings.levelBlackpoint.Green[0]).toBe(15);
			expect(magick.settings.levelBlackpoint.Blue[0]).toBe(20);
			expect(magick.settings.levelWhitepoint.All[0]).toBe(95);
			expect(magick.settings.levelWhitepoint.Red[0]).toBe(90);
			expect(magick.settings.levelGamma.All[0]).toBe(1.1);
			expect(magick.settings.levelGamma.Blue[0]).toBe(1.4);
		});
	});

	describe('isColorDirty with per-channel levels', () => {
		it('should return false when all level channels are at defaults', () => {
			expect(isColorDirty(magick.settings)).toBe(false);
		});

		it.each([
			[
				'All blackpoint',
				(): void => {
					magick.settings.levelBlackpoint.All = [5];
				}
			],
			[
				'Red whitepoint',
				(): void => {
					magick.settings.levelWhitepoint.Red = [90];
				}
			],
			[
				'Green gamma',
				(): void => {
					magick.settings.levelGamma.Green = [1.5];
				}
			],
			[
				'Blue blackpoint',
				(): void => {
					magick.settings.levelBlackpoint.Blue = [50];
				}
			]
		] as const)('becomes dirty when %s changes', (_channel, change) => {
			change();
			expect(isColorDirty(magick.settings)).toBe(true);
		});

		it('should become false after resetting per-channel values', () => {
			magick.settings.levelBlackpoint.Red = [25];
			expect(isColorDirty(magick.settings)).toBe(true);
			magick.settings.levelBlackpoint.Red = [0];
			expect(isColorDirty(magick.settings)).toBe(false);
		});
	});

	describe('level colors settings', () => {
		it('should have correct defaults', () => {
			expect(magick.settings.levelColorsBlack).toBe('#000000');
			expect(magick.settings.levelColorsWhite).toBe('#ffffff');
			expect(magick.settings.levelColorsChannels).toBe('All');
			expect(magick.settings.levelColorsInverse).toBe(false);
		});

		it('should be clean at defaults', () => {
			expect(isColorDirty(magick.settings)).toBe(false);
		});

		it.each([
			[
				'black color',
				(): void => {
					magick.settings.levelColorsBlack = '#e74c3c';
				}
			],
			[
				'white color',
				(): void => {
					magick.settings.levelColorsWhite = '#3498db';
				}
			],
			[
				'inverse',
				(): void => {
					magick.settings.levelColorsInverse = true;
				}
			]
		] as const)('becomes dirty when %s changes', (_field, change) => {
			change();
			expect(isColorDirty(magick.settings)).toBe(true);
		});

		it('should become clean after resetColor', () => {
			magick.settings.levelColorsBlack = '#e74c3c';
			magick.settings.levelColorsWhite = '#3498db';
			magick.settings.levelColorsChannels = 'Red';
			magick.settings.levelColorsInverse = true;
			magick.resetColor();
			expect(magick.settings.levelColorsBlack).toBe('#000000');
			expect(magick.settings.levelColorsWhite).toBe('#ffffff');
			expect(magick.settings.levelColorsChannels).toBe('All');
			expect(magick.settings.levelColorsInverse).toBe(false);
			expect(isColorDirty(magick.settings)).toBe(false);
		});
	});

	describe('new feature defaults', () => {
		it('should have correct crop defaults', () => {
			expect(magick.settings.cropW).toBeNull();
			expect(magick.settings.cropH).toBeNull();
			expect(magick.settings.cropGravity).toBe('Center');
			expect(magick.settings.trimEdges).toBe(false);
		});

		it('should have correct shave defaults', () => {
			expect(magick.settings.shaveX).toBeNull();
			expect(magick.settings.shaveY).toBeNull();
		});

		it('should have correct adaptive sharpen/blur defaults', () => {
			expect(magick.settings.adaptiveSharpenRadius).toEqual([0]);
			expect(magick.settings.adaptiveSharpenSigma).toEqual([1]);
			expect(magick.settings.adaptiveBlurRadius).toEqual([0]);
			expect(magick.settings.adaptiveBlurSigma).toEqual([1]);
		});

		it('should have correct auto gamma/threshold defaults', () => {
			expect(magick.settings.autoGamma).toBe(false);
			expect(magick.settings.autoThreshold).toBe('Off');
			expect(magick.settings.blackThreshold).toEqual([0]);
			expect(magick.settings.whiteThreshold).toEqual([100]);
		});

		it('should have correct CLAHE defaults', () => {
			expect(magick.settings.claheXTiles).toEqual([0]);
			expect(magick.settings.claheYTiles).toEqual([0]);
			expect(magick.settings.claheBins).toEqual([128]);
			expect(magick.settings.claheClipLimit).toEqual([2]);
		});

		it('should have correct advanced blur/noise defaults', () => {
			expect(magick.settings.gaussianBlurRadius).toEqual([0]);
			expect(magick.settings.gaussianBlurSigma).toEqual([1]);
			expect(magick.settings.motionBlurRadius).toEqual([0]);
			expect(magick.settings.motionBlurSigma).toEqual([1]);
			expect(magick.settings.motionBlurAngle).toEqual([0]);
			expect(magick.settings.addNoiseType).toBe('Off');
			expect(magick.settings.addNoiseAttenuate).toEqual([1]);
		});
	});

	describe('resetGeometry with crop/trim', () => {
		it('should reset crop and trim settings', () => {
			magick.settings.cropW = 100;
			magick.settings.cropH = 100;
			magick.settings.cropGravity = 'Northwest';
			magick.settings.trimEdges = true;
			magick.settings.shaveX = 10;
			magick.settings.shaveY = 5;

			magick.resetGeometry();

			expect(magick.settings.cropW).toBeNull();
			expect(magick.settings.cropH).toBeNull();
			expect(magick.settings.cropGravity).toBe('Center');
			expect(magick.settings.trimEdges).toBe(false);
			expect(magick.settings.shaveX).toBeNull();
			expect(magick.settings.shaveY).toBeNull();
		});
	});

	describe('resetFilters with adaptive sharpen/blur', () => {
		it('should reset adaptive sharpen and blur settings', () => {
			magick.settings.adaptiveSharpenRadius = [3];
			magick.settings.adaptiveSharpenSigma = [2];
			magick.settings.adaptiveBlurRadius = [4];
			magick.settings.adaptiveBlurSigma = [1.5];

			magick.resetFilters();

			expect(magick.settings.adaptiveSharpenRadius).toEqual([0]);
			expect(magick.settings.adaptiveSharpenSigma).toEqual([1]);
			expect(magick.settings.adaptiveBlurRadius).toEqual([0]);
			expect(magick.settings.adaptiveBlurSigma).toEqual([1]);
		});
	});

	describe('resetColor with auto/threshold/CLAHE settings', () => {
		it('should reset auto gamma/threshold settings', () => {
			magick.settings.autoGamma = true;
			magick.settings.autoThreshold = 'OTSU';
			magick.settings.blackThreshold = [20];
			magick.settings.whiteThreshold = [80];

			magick.resetColor();

			expect(magick.settings.autoGamma).toBe(false);
			expect(magick.settings.autoThreshold).toBe('Off');
			expect(magick.settings.blackThreshold).toEqual([0]);
			expect(magick.settings.whiteThreshold).toEqual([100]);
		});

		it('should reset CLAHE settings', () => {
			magick.settings.claheXTiles = [8];
			magick.settings.claheYTiles = [8];
			magick.settings.claheBins = [256];
			magick.settings.claheClipLimit = [4];

			magick.resetColor();

			expect(magick.settings.claheXTiles).toEqual([0]);
			expect(magick.settings.claheYTiles).toEqual([0]);
			expect(magick.settings.claheBins).toEqual([128]);
			expect(magick.settings.claheClipLimit).toEqual([2]);
		});
	});

	describe('resetFilters with advanced blur/noise settings', () => {
		it('should reset gaussian/motion blur and noise settings', () => {
			magick.settings.gaussianBlurRadius = [3];
			magick.settings.gaussianBlurSigma = [2];
			magick.settings.motionBlurRadius = [4];
			magick.settings.motionBlurSigma = [1.5];
			magick.settings.motionBlurAngle = [45];
			magick.settings.addNoiseType = 'Gaussian';
			magick.settings.addNoiseAttenuate = [0.5];

			magick.resetFilters();

			expect(magick.settings.gaussianBlurRadius).toEqual([0]);
			expect(magick.settings.gaussianBlurSigma).toEqual([1]);
			expect(magick.settings.motionBlurRadius).toEqual([0]);
			expect(magick.settings.motionBlurSigma).toEqual([1]);
			expect(magick.settings.motionBlurAngle).toEqual([0]);
			expect(magick.settings.addNoiseType).toBe('Off');
			expect(magick.settings.addNoiseAttenuate).toEqual([1]);
		});
	});
});

describe('processing snapshots', () => {
	afterEach(() => vi.unstubAllGlobals());

	it('keeps edits made during a native render separate from the completed preview', async () => {
		const result = Promise.withResolvers<{
			data: Uint8Array;
			format: string;
			width: number;
			height: number;
		}>();
		vi.stubGlobal('window', { wasmagick: { processNativeImage: vi.fn(() => result.promise) } });
		const magick = useMagick();
		const complete = Promise.withResolvers<void>();
		magick.sourceBytes = new Uint8Array([1]);
		magick.nativeAvailable = true;
		magick.settings.autoOrient = false;
		magick.settings.resizeW = 50;

		magick.processImage(false, complete.resolve);
		magick.settings.resizeW = 100;
		result.resolve({ data: new Uint8Array([2]), format: 'PNG', width: 50, height: 50 });
		await complete.promise;

		expect(magick.settings.resizeW).toBe(100);
		expect(magick.processedSettings?.resizeW).toBe(50);
		expect(magick.isStale).toBe(true);
		magick.clearSource();
	});
});

describe('native export', () => {
	afterEach(() => vi.unstubAllGlobals());

	it('preserves the filename and unsaved status when a newer output arrives during save', async () => {
		const input = Promise.withResolvers<Response>();
		const save = Promise.withResolvers<'saved'>();
		const saveFile = vi.fn(() => save.promise);
		vi.stubGlobal(
			'fetch',
			vi.fn(() => input.promise)
		);
		vi.stubGlobal('window', { wasmagick: { saveFile } });
		const magick = useMagick();
		magick.processedImageUrl = 'blob:old';
		magick.processedImageName = 'old.png';
		magick.hasUnsavedEdits = true;

		const pending = magick.downloadImage();
		magick.processedImageUrl = 'blob:new';
		magick.processedImageName = 'new.png';
		input.resolve(new Response(new Uint8Array([1])));
		save.resolve('saved');

		expect(await pending).toBe('saved');
		expect(fetch).toHaveBeenCalledWith('blob:old');
		expect(saveFile).toHaveBeenCalledWith({ name: 'old.png', data: new Uint8Array([1]) });
		expect(magick.hasUnsavedEdits).toBe(true);
	});
});

describe('preview staleness', () => {
	let staleMagick: MagickState;

	beforeEach(() => {
		staleMagick = useMagick();
	});

	it('is not stale with no processed preview', () => {
		expect(staleMagick.isStale).toBe(false);
	});

	it('is fresh after marking, stale after a settings change', () => {
		staleMagick.processedImageUrl = 'blob:preview';
		staleMagick.markPreviewFresh();
		expect(staleMagick.isStale).toBe(false);

		staleMagick.settings.brightness = [120];
		expect(staleMagick.isStale).toBe(true);

		staleMagick.markPreviewFresh();
		expect(staleMagick.isStale).toBe(false);
	});

	it('clears the snapshot for a new image', () => {
		staleMagick.processedImageUrl = 'blob:preview';
		staleMagick.markPreviewFresh();
		staleMagick.settings.brightness = [120];
		expect(staleMagick.isStale).toBe(true);

		staleMagick.clearPreviewSnapshot();
		expect(staleMagick.isStale).toBe(false);
	});
});

describe('cancelProcessing', () => {
	let cancelMagick: MagickState;

	beforeEach(() => {
		cancelMagick = useMagick();
	});

	it('is a no-op when nothing is processing', () => {
		expect(cancelMagick.isLoading).toBe(false);
		cancelMagick.cancelProcessing();
		expect(cancelMagick.isLoading).toBe(false);
		expect(cancelMagick.statsMessage).toBe('Ready');
	});

	it('resets loading state and clears progress', () => {
		cancelMagick.isLoading = true;
		cancelMagick.currentProcessingStep = 'Processing in worker';
		cancelMagick.processingStartedAt = performance.now();

		cancelMagick.cancelProcessing();

		expect(cancelMagick.isLoading).toBe(false);
		expect(cancelMagick.currentProcessingStep).toBeNull();
		expect(cancelMagick.processingStartedAt).toBeNull();
		expect(cancelMagick.canCancelProcessing).toBe(false);
		expect(cancelMagick.statsMessage).toBe('Cancelled');
	});

	it('reports the phase label with elapsed time', () => {
		cancelMagick.currentProcessingStep = 'Processing with native ImageMagick';
		cancelMagick.processingStartedAt = performance.now();
		cancelMagick.processingElapsedMs = 3200;

		expect(cancelMagick.processingStepLabel).toBe('Processing with native ImageMagick (3.2s)');
	});

	it('falls back to a plain label without step counts', () => {
		expect(cancelMagick.processingStepLabel).toBe('Processing');
	});

	it('reports elapsed time on its own, empty when idle', () => {
		expect(cancelMagick.processingElapsedLabel).toBe('');
		cancelMagick.processingStartedAt = performance.now();
		cancelMagick.processingElapsedMs = 3200;
		expect(cancelMagick.processingElapsedLabel).toBe('3.2s');
	});

	it('bumps the run generation on cancel so stale continuations drop', () => {
		const internals = cancelMagick as unknown as { _processGeneration: number };
		cancelMagick.isLoading = true;
		const before = internals._processGeneration;
		cancelMagick.cancelProcessing();
		expect(internals._processGeneration).toBeGreaterThan(before);
	});

	it('clearSource stops an in-flight run and resets to Ready', () => {
		cancelMagick.sourceBytes = new Uint8Array([1, 2, 3]);
		cancelMagick.isLoading = true;
		cancelMagick.currentProcessingStep = 'Processing';

		cancelMagick.clearSource();

		expect(cancelMagick.isLoading).toBe(false);
		expect(cancelMagick.currentProcessingStep).toBeNull();
		expect(cancelMagick.sourceBytes).toBeNull();
		expect(cancelMagick.statsMessage).toBe('Ready');
	});
});

describe('syncFontToWorker', () => {
	it('resolves false when no worker is running', async () => {
		const fresh = useMagick();
		await expect(fresh.syncFontToWorker('Some-Local-Font')).resolves.toBe(false);
	});
});
