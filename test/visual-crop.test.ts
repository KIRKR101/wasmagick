import { readFileSync } from 'node:fs';
import { initializeImageMagick } from '@imagemagick/magick-wasm';
import sharp from 'sharp';
import { isNativeAvailable, processNative } from '../electron/magick-native.cjs';
import { buildNativeMagickArgs } from '../src/lib/magick-args';
import { buildNativeProcessingPlan } from '../src/lib/native-plan';
import { beforeAll, describe, expect, it } from 'vitest';
import { processImageSync, readCropPreview } from '../src/lib/magick-process';
import { DEFAULT_SETTINGS } from '../src/lib/useMagick.svelte';

beforeAll(async () => {
	await initializeImageMagick(
		readFileSync('node_modules/@imagemagick/magick-wasm/dist/x86/magick.wasm')
	);
});

describe('Visual crop source', () => {
	it('uses the same EXIF orientation as crop processing', async () => {
		const source = await sharp({
			create: { width: 64, height: 32, channels: 3, background: '#f00' }
		})
			.jpeg()
			.withMetadata({ orientation: 6 })
			.toBuffer();

		for (const autoOrient of [true, false]) {
			const preview = readCropPreview(source, 'oriented.jpg', autoOrient, 16);
			expect([preview.imageWidth, preview.imageHeight]).toEqual(autoOrient ? [32, 64] : [64, 32]);
			expect([preview.width, preview.height]).toEqual(autoOrient ? [8, 16] : [16, 8]);
			const { width, height } = processImageSync(source, {
				...DEFAULT_SETTINGS,
				autoOrient,
				cropX: preview.imageWidth - 4,
				cropY: preview.imageHeight - 6,
				cropW: 4,
				cropH: 6,
				imageFormat: 'PNG'
			});
			expect([width, height]).toEqual([4, 6]);
		}
	});

	it('crops the selected pixels before resizing, rotating, and flipping', async () => {
		const pixels = Buffer.alloc(12 * 8 * 3);
		for (let y = 0; y < 8; y++) {
			for (let x = 0; x < 12; x++) {
				if (x >= 8 && y < 2) pixels[(y * 12 + x) * 3 + 1] = 255;
			}
		}
		const source = await sharp(pixels, { raw: { width: 12, height: 8, channels: 3 } })
			.png()
			.toBuffer();
		const preview = readCropPreview(source, 'source.png', true, 12);
		expect(Array.from(preview.data.subarray(8 * 4, 9 * 4))).toEqual([0, 255, 0, 255]);

		const result = processImageSync(source, {
			...DEFAULT_SETTINGS,
			cropX: 8,
			cropY: 0,
			cropW: 4,
			cropH: 2,
			resizeW: 8,
			rotate: '90',
			flip: true,
			imageFormat: 'PNG'
		});
		expect([result.width, result.height]).toEqual([4, 8]);
		const output = await sharp(result.data).removeAlpha().raw().toBuffer();
		expect([...output.subarray(0, 3)]).toEqual([0, 255, 0]);
		expect([...output.subarray(-3)]).toEqual([0, 255, 0]);
	});
});

describe.skipIf(!isNativeAvailable())('Native visual crop source', () => {
	it('retains full oriented coordinates when the crop preview is downsampled', async () => {
		const inputData = await sharp({
			create: { width: 64, height: 32, channels: 3, background: '#093' }
		})
			.jpeg()
			.withMetadata({ orientation: 6 })
			.toBuffer();
		const payload = {
			inputName: 'oriented.jpg',
			inputData,
			outputExtension: 'png',
			outputFormat: 'PNG'
		};
		const preview = await processNative({
			...payload,
			args: ['-auto-orient', '-resize', '16x16>'],
			orientation: 6,
			previewOnly: true,
			previewMaxEdge: 16
		});
		expect(preview).toMatchObject({
			logicalWidth: 32,
			logicalHeight: 64,
			previewWidth: 8,
			previewHeight: 16
		});
		expect(preview.previewData).toHaveLength(8 * 16 * 4);

		const settings = {
			...DEFAULT_SETTINGS,
			cropX: 26,
			cropY: 56,
			cropW: 6,
			cropH: 8,
			rotate: '90' as const,
			imageFormat: 'PNG'
		};
		const { args } = buildNativeMagickArgs(settings, {
			width: 64,
			height: 32,
			orientation: 6,
			inputName: payload.inputName
		});
		const output = await processNative({
			...payload,
			args,
			orientation: 6,
			plan: buildNativeProcessingPlan(settings, payload.inputName)
		});
		expect(output).toMatchObject({ width: 8, height: 6 });
	});
});
