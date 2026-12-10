import { describe, it, expect, beforeAll } from 'vitest';
import { initializeImageMagick, Magick } from '@imagemagick/magick-wasm';
import { PNG } from 'pngjs';
import fs from 'node:fs';
import path from 'node:path';
import { processImageSync } from '../../src/lib/magick-process';
import type { MagickSettings } from '../../src/lib/types';
import { DEFAULT_SETTINGS } from '../../src/lib/useMagick.svelte';
import { compareImages } from './compare';
import { execSync } from 'node:child_process';
import { magickCommand, magickEnvironment } from '../../tooling/magick-path';

const MAGICK = magickCommand();
const MAGICK_ENV = magickEnvironment();

const FIXTURES = 'test/fixtures';
const SOURCE = `${FIXTURES}/source`;
const GOLDEN = `${FIXTURES}/golden`;
const RESULTS = 'test-results';

const DEFAULT_FONT = 'Roboto-Regular';

const SOURCE_FILES = [
	'source-100x100.png',
	'source-101x99.png',
	'source-alpha-100x100.png',
	'source-icc-100x100.png',
	'source.jpg'
];

let wasmInitialized = false;
let fontLoaded = false;

beforeAll(async () => {
	if (!wasmInitialized) {
		// 0.0.43 moved the binary to dist/x86/ and dist/x64/; keep a fallback
		// for older checkouts so the file still resolves locally.
		let wasmPath = path.resolve('node_modules/@imagemagick/magick-wasm/dist/x86/magick.wasm');
		if (!fs.existsSync(wasmPath)) {
			wasmPath = path.resolve('node_modules/@imagemagick/magick-wasm/dist/magick.wasm');
		}
		const wasmBytes = fs.readFileSync(wasmPath);
		await initializeImageMagick(new Uint8Array(wasmBytes));
		wasmInitialized = true;
	}

	if (!fontLoaded) {
		const localFontPath = path.resolve(`${FIXTURES}/font.ttf`);
		if (fs.existsSync(localFontPath)) {
			const fontData = new Uint8Array(fs.readFileSync(localFontPath));
			Magick.addFont(DEFAULT_FONT, fontData);
			fontLoaded = true;
		} else {
			try {
				const url =
					'https://raw.githubusercontent.com/openmaptiles/fonts/master/roboto/Roboto-Regular.ttf';
				const response = await fetch(url);
				if (response.ok) {
					const fontData = new Uint8Array(await response.arrayBuffer());
					Magick.addFont(DEFAULT_FONT, fontData);
					fontLoaded = true;
				}
			} catch {
				console.warn('Could not load font for annotation parity tests. Skipping.');
			}
		}
	}
});

function skipIfNoFont(): boolean {
	return !fontLoaded;
}

function countUniqueColors(png: PNG): number {
	const set = new Set<number>();
	const data = new Uint8Array(png.data);
	for (let i = 0; i < data.length; i += 4) {
		const r = data[i],
			g = data[i + 1],
			b = data[i + 2];
		set.add((r << 16) | (g << 8) | b);
	}
	return set.size;
}

function readSource(name: string): Uint8Array {
	return new Uint8Array(fs.readFileSync(path.resolve(`${SOURCE}/${name}`)));
}

function baseSettings(): MagickSettings {
	return { ...DEFAULT_SETTINGS, imageFormat: 'PNG', quality: [100] };
}

function goldenPath(operation: string, file: string): string {
	return path.resolve(`${GOLDEN}/${operation}/${file}`);
}

function sourceDimensions(src: string): { w: number; h: number } {
	const info = execSync(
		`"${MAGICK}" identify -format "%wx%h" "${path.resolve(`${SOURCE}/${src}`)}"`,
		{ encoding: 'utf-8', timeout: 10000, env: MAGICK_ENV }
	).trim();
	const [w, h] = info.split('x').map(Number);
	return { w, h };
}

function testOperation(
	operation: string,
	sourceName: string,
	goldenName: string,
	settings: Partial<MagickSettings>,
	threshold = 0.05,
	maxDiffPixels = 0
) {
	const sourceBytes = readSource(sourceName);
	const merged: MagickSettings = { ...baseSettings(), ...settings };
	const result = processImageSync(sourceBytes, merged);

	const ext = path.extname(goldenName).toLowerCase();
	let actualBuffer: Uint8Array;
	let actualWidth: number;
	let actualHeight: number;

	if (ext === '.png') {
		const png = PNG.sync.read(Buffer.from(result.data));
		actualBuffer = new Uint8Array(png.data);
		actualWidth = png.width;
		actualHeight = png.height;
	} else {
		actualBuffer = result.data;
		actualWidth = 0;
		actualHeight = 0;
	}

	const outcome = compareImages(
		goldenPath(operation, goldenName),
		actualBuffer,
		actualWidth,
		actualHeight,
		{
			threshold,
			maxDiffPixels,
			resultsDir: RESULTS,
			label: `${operation}/${sourceName}`
		}
	);

	expect(
		outcome.pass,
		`${operation}/${sourceName}: ${outcome.diffPixels}/${outcome.totalPixels}px diff (${outcome.diffPercent.toFixed(2)}%)`
	).toBe(true);
}

function testAllSources(
	operation: string,
	goldenNamePattern: string,
	settings: Partial<MagickSettings>,
	threshold?: number,
	maxDiffPixels?: number
) {
	for (const src of SOURCE_FILES) {
		const base = path.parse(src).name;
		const goldenName = goldenNamePattern.replace('{base}', base);
		testOperation(operation, src, goldenName, settings, threshold, maxDiffPixels);
	}
}

describe('Geometry operations', () => {
	it('resize', () => {
		testAllSources('resize', '{base}-50x50.png', { resizeW: 50, resizeH: 50 });
	});

	it('rotate 90', () => {
		testAllSources('rotate', '{base}-90.png', { rotate: '90' });
	});

	it('rotate 180', () => {
		testAllSources('rotate', '{base}-180.png', { rotate: '180' });
	});

	it('rotate -90', () => {
		testAllSources('rotate', '{base}-m90.png', { rotate: '-90' });
	});

	it('flip', () => {
		testAllSources('flip', '{base}.png', { flip: true });
	});

	it('flop', () => {
		testAllSources('flop', '{base}.png', { flop: true });
	});

	it('auto-orient', () => {
		testAllSources('auto-orient', '{base}.png', { autoOrient: true });
	});

	it('crop', () => {
		testAllSources('crop', '{base}.png', {
			cropW: 60,
			cropH: 60,
			cropGravity: 'Northwest'
		});
	});

	it('crop center', () => {
		testAllSources('crop-center', '{base}.png', {
			cropW: 60,
			cropH: 60,
			cropGravity: 'Center'
		});
	});

	it('crop northwest', () => {
		testAllSources('crop-northwest', '{base}.png', {
			cropW: 60,
			cropH: 60,
			cropGravity: 'Northwest'
		});
	});

	it('crop north', () => {
		testAllSources('crop-north', '{base}.png', {
			cropW: 60,
			cropH: 60,
			cropGravity: 'North'
		});
	});

	it('crop northeast', () => {
		testAllSources('crop-northeast', '{base}.png', {
			cropW: 60,
			cropH: 60,
			cropGravity: 'Northeast'
		});
	});

	it('crop west', () => {
		testAllSources('crop-west', '{base}.png', {
			cropW: 60,
			cropH: 60,
			cropGravity: 'West'
		});
	});

	it('crop east', () => {
		testAllSources('crop-east', '{base}.png', {
			cropW: 60,
			cropH: 60,
			cropGravity: 'East'
		});
	});

	it('crop southwest', () => {
		testAllSources('crop-southwest', '{base}.png', {
			cropW: 60,
			cropH: 60,
			cropGravity: 'Southwest'
		});
	});

	it('crop south', () => {
		testAllSources('crop-south', '{base}.png', {
			cropW: 60,
			cropH: 60,
			cropGravity: 'South'
		});
	});

	it('crop southeast', () => {
		testAllSources('crop-southeast', '{base}.png', {
			cropW: 60,
			cropH: 60,
			cropGravity: 'Southeast'
		});
	});

	it('crop by position (x/y) matches gravity crop', () => {
		for (const src of SOURCE_FILES) {
			const { w, h } = sourceDimensions(src);
			const base = path.parse(src).name;
			testOperation('crop-center', src, `${base}.png`, {
				cropX: Math.floor((w - 60) / 2),
				cropY: Math.floor((h - 60) / 2),
				cropW: 60,
				cropH: 60
			});
		}
	});

	it('trim', () => {
		testAllSources('trim', '{base}.png', { trimEdges: true });
	});

	it('shave', () => {
		testAllSources('shave', '{base}.png', { shaveX: 10, shaveY: 5 });
	});

	it('deskew', () => {
		testAllSources('deskew', '{base}.png', { deskewThreshold: [20], deskewAutoCrop: false });
	});

	it('extent', () => {
		testAllSources('extent', '{base}-120x120-center-white.png', {
			extentW: 120,
			extentH: 120,
			extentGravity: 'Center',
			extentBgColor: '#ffffff'
		});
	});

	it('border', () => {
		testAllSources('border', '{base}-5px-red.png', {
			borderSize: [5],
			borderColor: '#e74c3c'
		});
	});
});

describe('Color operations', () => {
	it('modulate', () => {
		testAllSources('modulate', '{base}.png', {
			brightness: [120],
			saturation: [150],
			hue: [110]
		});
	});

	it('brightness-contrast', () => {
		testAllSources('brightness-contrast', '{base}.png', { contrast: [30] });
	});

	it('normalize', () => {
		testAllSources('normalize', '{base}.png', { normalizeImage: true });
	});

	it('auto-level', () => {
		testAllSources('auto-level', '{base}.png', { autoLevel: true });
	});

	it('auto-gamma', () => {
		testAllSources('auto-gamma', '{base}.png', { autoGamma: true });
	});

	it('equalize', () => {
		testAllSources('equalize', '{base}.png', { equalize: true });
	});

	it('auto-threshold (Kapur)', () => {
		// auto-threshold picks the threshold from the image histogram, so pixels
		// sitting exactly on the chosen value can flip black/white between the
		// wasm build and the CLI (up to ~331 px on these fixtures). The alpha
		// source diverges further (wasm includes the alpha plane in the histogram
		// differently), so it gets a looser bound.
		for (const src of SOURCE_FILES) {
			const base = path.parse(src).name;
			testOperation(
				'auto-threshold',
				src,
				`${base}.png`,
				{ autoThreshold: 'Kapur' },
				0.05,
				src === 'source-alpha-100x100.png' ? 2500 : 500
			);
		}
	});

	it('black-threshold', () => {
		testAllSources('black-threshold', '{base}.png', { blackThreshold: [20] }, 0.05, 100);
	});

	it('white-threshold', () => {
		testAllSources('white-threshold', '{base}.png', { whiteThreshold: [80] }, 0.05, 100);
	});

	it('clahe', () => {
		testAllSources('clahe', '{base}.png', {
			claheXTiles: [8],
			claheYTiles: [8],
			claheBins: [128],
			claheClipLimit: [2]
		});
	});

	it('levels (All)', () => {
		testAllSources(
			'levels',
			'{base}-all.png',
			{
				levelBlackpoint: { All: [10], Red: [0], Green: [0], Blue: [0] },
				levelWhitepoint: { All: [90], Red: [100], Green: [100], Blue: [100] },
				levelGamma: { All: [1.2], Red: [1.0], Green: [1.0], Blue: [1.0] },
				levelChannels: 'All'
			},
			0.05,
			1000
		);
	});

	it('level-colors', () => {
		testAllSources(
			'level-colors',
			'{base}.png',
			{
				levelColorsBlack: '#e74c3c',
				levelColorsWhite: '#3498db',
				levelColorsChannels: 'All',
				levelColorsInverse: false
			},
			0.05,
			200
		);
	});

	it('inverse-level-colors', () => {
		testAllSources(
			'inverse-level-colors',
			'{base}.png',
			{
				levelColorsBlack: '#e74c3c',
				levelColorsWhite: '#3498db',
				levelColorsChannels: 'All',
				levelColorsInverse: true
			},
			0.05,
			200
		);
	});

	it('threshold', () => {
		testAllSources('threshold', '{base}.png', { thresholdPercentage: [60] }, 0.05, 100);
	});

	it('sigmoidal-contrast', () => {
		testAllSources(
			'sigmoidal-contrast',
			'{base}.png',
			{
				sigmoidalContrast: [5],
				sigmoidalMidpoint: [50],
				sigmoidalChannels: 'All'
			},
			0.05,
			200
		);
	});

	it('color-space (Gray)', () => {
		testAllSources('color-space', '{base}-gray.png', { colorSpace: 'Gray' }, 0.05, 200);
	});

	it('color-space (HSL)', () => {
		testAllSources('color-space', '{base}-hsl.png', { colorSpace: 'HSL' }, 0.05, 200);
	});

	it('color-space (HSV)', () => {
		testAllSources('color-space', '{base}-hsv.png', { colorSpace: 'HSV' }, 0.05, 200);
	});

	it('color-space (Lab)', () => {
		testAllSources('color-space', '{base}-lab.png', { colorSpace: 'Lab' }, 0.05, 200);
	});
});

describe('Filter / Effect operations', () => {
	it('swirl distortion', () => {
		testAllSources('swirl', '{base}.png', { distortion: 'swirl', swirlDegrees: [90] });
	});

	it('implode distortion', () => {
		testAllSources('implode', '{base}.png', { distortion: 'implode', implodeAmount: [0.5] });
	});

	it('mean shift', () => {
		testAllSources('mean-shift', '{base}.png', { effect: 'meanShift' });
	});

	it('unsharp mask', () => {
		testAllSources('unsharp-mask', '{base}.png', { unsharpEnabled: true });
	});

	it('rotational blur', () => {
		testAllSources('rotational-blur', '{base}.png', { rotationalBlurAngle: [12] });
	});

	it('posterize without dither', () => {
		testAllSources('posterize', '{base}.png', {
			posterizeEnabled: true,
			posterizeLevels: [4]
		});
	});

	it('posterize with dither', () => {
		for (const src of SOURCE_FILES) {
			const input = readSource(src);
			const settings = {
				...baseSettings(),
				posterizeEnabled: true,
				posterizeLevels: [4] as [number]
			};
			const dithered = PNG.sync.read(
				Buffer.from(processImageSync(input, { ...settings, posterizeDither: true }).data)
			);
			const plain = PNG.sync.read(
				Buffer.from(processImageSync(input, { ...settings, posterizeDither: false }).data)
			);
			const golden = PNG.sync.read(
				fs.readFileSync(goldenPath('posterize-dither', `${path.parse(src).name}.png`))
			);

			expect([dithered.width, dithered.height], src).toEqual([golden.width, golden.height]);
			let changedPixels = 0;
			let invalidChannels = 0;
			for (let i = 0; i < dithered.data.length; i += 4) {
				for (let channel = 0; channel < 3; channel++) {
					if (dithered.data[i + channel] % 85 !== 0) invalidChannels++;
				}
				if (dithered.data.subarray(i, i + 3).some((value, c) => value !== plain.data[i + c]))
					changedPixels++;
			}
			expect(invalidChannels, `${src}: invalid color levels`).toBe(0);
			expect(changedPixels, `${src}: dithering made no RGB changes`).toBeGreaterThan(0);

			// Q8 WASM and the Q16-HDRI native build produce different dither patterns.
			// Compare local RGB averages instead of requiring the dots to coincide.
			let totalDifference = 0;
			for (let y = 0; y < golden.height; y += 10) {
				for (let x = 0; x < golden.width; x += 10) {
					const sums = [0, 0, 0];
					for (let row = y; row < Math.min(y + 10, golden.height); row++) {
						for (let col = x; col < Math.min(x + 10, golden.width); col++) {
							const i = (row * golden.width + col) * 4;
							for (let c = 0; c < 3; c++) sums[c] += dithered.data[i + c] - golden.data[i + c];
						}
					}
					totalDifference += sums.reduce((sum, value) => sum + Math.abs(value), 0);
				}
			}
			const meanDifference = totalDifference / (golden.width * golden.height * 3);
			expect(meanDifference, `${src}: local average RGB difference`).toBeLessThan(5);
		}
	});

	it('ordered dither checks', () => {
		// The WASM and CLI threshold-map builds differ slightly in pattern phase.
		testAllSources(
			'ordered-dither-checks',
			'{base}.png',
			{ orderedDitherMap: 'checks' },
			0.05,
			100
		);
	});

	it('despeckle', () => {
		testAllSources('despeckle', '{base}.png', { despeckle: true });
	});

	it('median filter', () => {
		testAllSources('median-filter', '{base}.png', { medianEnabled: true, medianSize: [3] });
	});

	it('grayscale', () => {
		testAllSources('grayscale', '{base}.png', { effect: 'grayscale' }, 0.05, 200);
	});

	it('sepia-tone', () => {
		testAllSources('sepia-tone', '{base}.png', {
			effect: 'sepia',
			sepiaThreshold: [80]
		});
	});

	it('charcoal', () => {
		testAllSources(
			'charcoal',
			'{base}-radius2.png',
			{
				effect: 'charcoal',
				charcoalIntensity: [2]
			},
			0.05,
			5200
		);
	});

	it('negate', () => {
		testAllSources('negate', '{base}.png', { effect: 'negate' }, 0.05, 200);
	});

	it('canny-edge', () => {
		testAllSources(
			'canny-edge',
			'{base}.png',
			{
				effect: 'cannyEdge',
				cannyEdgeStrength: [50],
				cannyEdgeLower: [10],
				cannyEdgeUpper: [30]
			},
			0.05,
			200
		);
	});

	it('oil-paint', () => {
		testAllSources(
			'oil-paint',
			'{base}.png',
			{
				effect: 'oilpaint',
				oilpaintRadius: [3]
			},
			0.05,
			500
		);
	});

	it('solarize', () => {
		testAllSources(
			'solarize',
			'{base}.png',
			{
				effect: 'solarize',
				solarizeFactor: [50]
			},
			0.05,
			200
		);
	});

	it('bilateral-blur', () => {
		testAllSources('bilateral-blur', '{base}.png', {
			effect: 'bilateralBlur',
			bilateralWidth: [5],
			bilateralHeight: [5],
			bilateralIntensitySigma: [1.5],
			bilateralSpatialSigma: [1.0]
		});
	});

	it('clut (warm)', () => {
		testAllSources('clut', '{base}-warm.png', {
			clutMap: 'warm',
			clutInterpolation: 'catrom'
		});
	});

	it('clut (vintage)', () => {
		testAllSources('clut', '{base}-vintage.png', {
			clutMap: 'vintage',
			clutInterpolation: 'bilinear'
		});
	});

	it('blur', () => {
		testAllSources('blur', '{base}.png', { blur: [3] });
	});

	it('sharpen', () => {
		testAllSources('sharpen', '{base}.png', { sharpen: [2] });
	});

	it('adaptive-sharpen', () => {
		testAllSources(
			'adaptive-sharpen',
			'{base}.png',
			{
				adaptiveSharpenRadius: [2],
				adaptiveSharpenSigma: [1]
			},
			0.05,
			100
		);
	});

	it('adaptive-blur', () => {
		testAllSources(
			'adaptive-blur',
			'{base}.png',
			{
				adaptiveBlurRadius: [2],
				adaptiveBlurSigma: [1]
			},
			0.05,
			200
		);
	});

	it('gaussian-blur', () => {
		testAllSources('gaussian-blur', '{base}.png', {
			gaussianBlurRadius: [3],
			gaussianBlurSigma: [1.5]
		});
	});

	it('motion-blur', () => {
		testAllSources('motion-blur', '{base}.png', {
			motionBlurRadius: [3],
			motionBlurSigma: [1.5],
			motionBlurAngle: [45]
		});
	});
});

describe('Stochastic operations', () => {
	// addNoise uses an unseeded RNG by default, so it cannot have a pixel-exact
	// golden fixture. Magick.setRandomSeed() makes the wasm RNG deterministic, so
	// the suite seeds before every run and asserts statistical properties that
	// are compared against native ImageMagick.
	const NOISE_TYPES = [
		'Uniform',
		'Gaussian',
		'MultiplicativeGaussian',
		'Impulse',
		'Laplacian',
		'Poisson'
	] as const;

	// Reference average per-channel deltas measured from native ImageMagick
	// (`magick source-100x100.png -seed 42 -attenuate <eff> +noise <type>`),
	// where <eff> is the effective attenuate after Poisson's slider inversion.
	// The wasm agrees with the CLI to <0.05 at these settings. The UI slider
	// range is 0.1-2; slider 0.5/1/2 map to effective 2/1/0.5 for Poisson.
	const NOISE_CLI_REF: Record<(typeof NOISE_TYPES)[number], Record<number, number>> = {
		Uniform: { 0.5: 0.5, 1: 1.0, 2: 2.01 },
		Gaussian: { 0.5: 7.89, 1: 15.37, 2: 29.2 },
		MultiplicativeGaussian: { 0.5: 12.84, 1: 24.17, 2: 43.63 },
		Impulse: { 0.5: 6.59, 1: 13.08, 2: 26.17 },
		Laplacian: { 0.5: 4.99, 1: 9.79, 2: 18.79 },
		Poisson: { 0.5: 47.73, 1: 35.73, 2: 26.2 }
	};

	function runNoise(
		type: (typeof NOISE_TYPES)[number],
		attenuate: number,
		seed = 42
	): { png: PNG; source: PNG } {
		Magick.setRandomSeed(seed);
		const sourceBytes = readSource('source-100x100.png');
		const merged: MagickSettings = {
			...baseSettings(),
			addNoiseType: type,
			addNoiseAttenuate: [attenuate]
		};
		const result = processImageSync(sourceBytes, merged);
		return {
			png: PNG.sync.read(Buffer.from(result.data)),
			source: PNG.sync.read(Buffer.from(sourceBytes))
		};
	}

	function noiseStats(
		png: PNG,
		source: PNG
	): {
		avgDelta: number;
		meanSource: number;
		meanOut: number;
	} {
		let sum = 0,
			meanS = 0,
			meanO = 0;
		const n = png.width * png.height;
		for (let i = 0; i < png.data.length; i += 4) {
			sum +=
				(Math.abs(png.data[i] - source.data[i]) +
					Math.abs(png.data[i + 1] - source.data[i + 1]) +
					Math.abs(png.data[i + 2] - source.data[i + 2])) /
				3;
			meanS += (source.data[i] + source.data[i + 1] + source.data[i + 2]) / 3;
			meanO += (png.data[i] + png.data[i + 1] + png.data[i + 2]) / 3;
		}
		return { avgDelta: sum / n, meanSource: meanS / n, meanOut: meanO / n };
	}

	it('is deterministic under a fixed RNG seed', () => {
		const a = runNoise('Gaussian', 1, 4242);
		const b = runNoise('Gaussian', 1, 4242);
		expect(Buffer.from(a.png.data).equals(Buffer.from(b.png.data))).toBe(true);
	});

	it('produces different noise for different seeds', () => {
		const a = runNoise('Gaussian', 1, 1);
		const b = runNoise('Gaussian', 1, 2);
		expect(Buffer.from(a.png.data).equals(Buffer.from(b.png.data))).toBe(false);
	});

	it('runs for every noise type, changes pixels, and preserves dimensions', () => {
		for (const type of NOISE_TYPES) {
			const { png, source } = runNoise(type, 1);
			expect(png.width, `${type}: width mismatch`).toBe(source.width);
			expect(png.height, `${type}: height mismatch`).toBe(source.height);
			expect(
				noiseStats(png, source).avgDelta,
				`${type}: expected noise to alter pixels`
			).toBeGreaterThan(0);
		}
	});

	it('applies Gaussian noise across every source without error', () => {
		for (const src of SOURCE_FILES) {
			const sourceBytes = readSource(src);
			const merged: MagickSettings = {
				...baseSettings(),
				addNoiseType: 'Gaussian',
				addNoiseAttenuate: [1]
			};
			const result = processImageSync(sourceBytes, merged);
			const png = PNG.sync.read(Buffer.from(result.data));
			expect(png.width, `${src}: width mismatch`).toBe(result.width);
			expect(png.height, `${src}: height mismatch`).toBe(result.height);
		}
	});

	it('attenuate increases noise intensity for every noise type (higher slider = more noise)', () => {
		const source = PNG.sync.read(Buffer.from(readSource('source-100x100.png')));
		for (const type of NOISE_TYPES) {
			const low = noiseStats(runNoise(type, 0.1).png, source).avgDelta;
			const high = noiseStats(runNoise(type, 2).png, source).avgDelta;
			expect(
				high,
				`${type}: high ${high.toFixed(2)} should exceed low ${low.toFixed(2)}`
			).toBeGreaterThan(low * 1.5);
		}
	});

	it('adds subtle grain at minimum attenuate rather than replacing the image', () => {
		for (const type of NOISE_TYPES) {
			const { png, source } = runNoise(type, 0.1);
			const { avgDelta, meanSource, meanOut } = noiseStats(png, source);
			expect(
				avgDelta,
				`${type}: avg ${avgDelta.toFixed(2)} exceeds subtle-grain bound`
			).toBeLessThan(60);
			expect(Math.abs(meanOut - meanSource), `${type}: mean intensity shifted`).toBeLessThan(
				meanSource * 0.25
			);
		}
	});

	it('matches native ImageMagick noise statistics at matched effective attenuate', () => {
		for (const type of NOISE_TYPES) {
			for (const slider of [0.5, 1, 2]) {
				const eff = type === 'Poisson' ? 1 / slider : slider;
				const ref = NOISE_CLI_REF[type][eff];
				expect(ref, `${type}@eff ${eff}: missing CLI reference`).toBeDefined();
				const { png, source } = runNoise(type, slider);
				const { avgDelta } = noiseStats(png, source);
				expect(
					avgDelta,
					`${type} slider ${slider} (eff ${eff}): ${avgDelta.toFixed(2)} vs CLI ${ref}`
				).toBeGreaterThan(ref * 0.88);
				expect(
					avgDelta,
					`${type} slider ${slider} (eff ${eff}): ${avgDelta.toFixed(2)} vs CLI ${ref}`
				).toBeLessThan(ref * 1.12);
			}
		}
	});
});

describe('Quantize / Dithering operations', () => {
	it('reduces colors to <= target with default dither', () => {
		for (const src of SOURCE_FILES) {
			const sourceBytes = readSource(src);
			const merged: MagickSettings = {
				...baseSettings(),
				quantizeColors: [16]
			};
			const result = processImageSync(sourceBytes, merged);
			expect(result.errorInfo?.normalizedMeanError).toBeGreaterThanOrEqual(0);
			const png = PNG.sync.read(Buffer.from(result.data));
			const colors = countUniqueColors(png);
			expect(colors, `${src}: expected <= 16 colors, got ${colors}`).toBeLessThanOrEqual(16);
		}
	});

	it('reduces colors to <= target with no dither', () => {
		for (const src of SOURCE_FILES) {
			const sourceBytes = readSource(src);
			const merged: MagickSettings = {
				...baseSettings(),
				quantizeColors: [16],
				ditherMethod: 'No'
			};
			const result = processImageSync(sourceBytes, merged);
			const png = PNG.sync.read(Buffer.from(result.data));
			const colors = countUniqueColors(png);
			expect(colors, `${src}: expected <= 16 colors, got ${colors}`).toBeLessThanOrEqual(16);
		}
	});

	it('preserves image dimensions after quantize', () => {
		for (const src of SOURCE_FILES) {
			const sourceBytes = readSource(src);
			const merged: MagickSettings = {
				...baseSettings(),
				quantizeColors: [16],
				ditherMethod: 'FloydSteinberg'
			};
			const result = processImageSync(sourceBytes, merged);
			const png = PNG.sync.read(Buffer.from(result.data));
			expect(png.width, `${src}: width mismatch`).toBe(result.width);
			expect(png.height, `${src}: height mismatch`).toBe(result.height);
		}
	});

	it('reduces to 8 colors with Riemersma dither', () => {
		for (const src of SOURCE_FILES) {
			const sourceBytes = readSource(src);
			const merged: MagickSettings = {
				...baseSettings(),
				quantizeColors: [8],
				ditherMethod: 'Riemersma'
			};
			const result = processImageSync(sourceBytes, merged);
			const png = PNG.sync.read(Buffer.from(result.data));
			const colors = countUniqueColors(png);
			expect(colors, `${src}: expected <= 8 colors, got ${colors}`).toBeLessThanOrEqual(8);
		}
	});
});

describe('Combined operations', () => {
	it('resize + rotate + sepia', () => {
		testOperation(
			'combined',
			'source-100x100.png',
			'source-100x100-resize50-rotate90-sepia80.png',
			{
				resizeW: 50,
				resizeH: 50,
				rotate: '90',
				effect: 'sepia',
				sepiaThreshold: [80]
			}
		);
	});
});

describe('Annotation operations', () => {
	it('annotate default (Center, white 24pt)', () => {
		if (skipIfNoFont()) return;
		testAllSources(
			'annotate',
			'{base}-default.png',
			{
				annotateFontFamily: DEFAULT_FONT,
				annotateText: 'Hello',
				annotateFontSize: [24],
				annotateFontColor: '#ffffff',
				annotateGravity: 'Center',
				annotateAngle: [0]
			},
			0.1,
			5000
		);
	});

	it('annotate with angle', () => {
		if (skipIfNoFont()) return;
		testAllSources(
			'annotate',
			'{base}-angle.png',
			{
				annotateFontFamily: DEFAULT_FONT,
				annotateText: 'Rotated',
				annotateFontSize: [36],
				annotateFontColor: '#e74c3c',
				annotateGravity: 'Center',
				annotateAngle: [45]
			},
			0.1,
			8000
		);
	});

	it('annotate with stroke', () => {
		if (skipIfNoFont()) return;
		testAllSources(
			'annotate',
			'{base}-stroke.png',
			{
				annotateFontFamily: DEFAULT_FONT,
				annotateText: 'Outline',
				annotateFontSize: [48],
				annotateFontColor: '#3498db',
				annotateStroke: true,
				annotateStrokeColor: '#000000',
				annotateStrokeWidth: [2],
				annotateGravity: 'Center',
				annotateAngle: [0]
			},
			0.1,
			8000
		);
	});

	it('annotate northwest position', () => {
		if (skipIfNoFont()) return;
		testAllSources(
			'annotate',
			'{base}-northwest.png',
			{
				annotateFontFamily: DEFAULT_FONT,
				annotateText: 'Top Left',
				annotateFontSize: [20],
				annotateFontColor: '#2ecc71',
				annotateGravity: 'Northwest',
				annotateAngle: [0]
			},
			0.1,
			8000
		);
	});

	it('annotate center with offset', () => {
		if (skipIfNoFont()) return;
		testAllSources(
			'annotate',
			'{base}-center-offset.png',
			{
				annotateFontFamily: DEFAULT_FONT,
				annotateText: 'Offset',
				annotateFontSize: [24],
				annotateFontColor: '#f39c12',
				annotateGravity: 'Center',
				annotateOffsetX: 30,
				annotateOffsetY: 20,
				annotateAngle: [0]
			},
			0.1,
			8000
		);
	});

	it('annotate northwest with offset', () => {
		if (skipIfNoFont()) return;
		testAllSources(
			'annotate',
			'{base}-northwest-offset.png',
			{
				annotateFontFamily: DEFAULT_FONT,
				annotateText: 'NW Offset',
				annotateFontSize: [20],
				annotateFontColor: '#9b59b6',
				annotateGravity: 'Northwest',
				annotateOffsetX: 10,
				annotateOffsetY: 10,
				annotateAngle: [0]
			},
			0.1,
			8000
		);
	});
});

describe('Export operations', () => {
	it('strip metadata', () => {
		testAllSources('strip', '{base}.png', { stripMeta: true });
	});

	it('format conversion (PNG to WebP)', () => {
		testAllSources(
			'format-conversion',
			'{base}-to-webp.webp',
			{
				imageFormat: 'WebP',
				quality: [85]
			},
			0.05,
			5
		);
	});

	it('format conversion (PNG to JPEG)', () => {
		testAllSources(
			'format-conversion',
			'{base}-to-jpeg.jpg',
			{
				imageFormat: 'JPEG',
				quality: [85]
			},
			0.05,
			0
		);
	});

	it('quality', () => {
		testAllSources(
			'quality',
			'{base}-q75.jpg',
			{
				imageFormat: 'JPEG',
				quality: [75]
			},
			0.05,
			50
		);
	});
});
