import { describe, it, expect } from 'vitest';
import {
	clampCropToImage,
	clampMoveToImage,
	constrainAspect,
	normalizeRect,
	hitTestHandle,
	computeCropPreview,
	roundCropToImage,
	resizeCropToImage
} from './crop-utils';
import type { CropRect } from './crop-utils';
import type { MagickSettings } from './types';

const IMG = { imageW: 100, imageH: 100 };

function rect(x: number, y: number, w: number, h: number): CropRect {
	return { x, y, w, h };
}

function settings(patch: Partial<MagickSettings>): MagickSettings {
	return {
		rotate: '0',
		resizeW: null,
		resizeH: null,
		cropX: null,
		cropY: null,
		cropW: null,
		cropH: null,
		cropGravity: 'Center',
		shaveX: null,
		shaveY: null,
		...patch
	} as MagickSettings;
}

describe('hitTestHandle', () => {
	it('stops resize bands at the ends of the crop edges', () => {
		const crop = rect(40, 40, 80, 60);
		expect(hitTestHandle({ x: 150, y: 40 }, crop)).toBeNull();
		expect(hitTestHandle({ x: 40, y: 130 }, crop)).toBeNull();
		expect(hitTestHandle({ x: 80, y: 32 }, crop)).toBe('n');
		expect(hitTestHandle({ x: 48, y: 70 }, crop)).toBe('w');
		expect(hitTestHandle({ x: 80, y: 70 }, crop)).toBe('move');
	});

	it('selects the nearest resize target when hit zones overlap', () => {
		expect(hitTestHandle({ x: 49, y: 40 }, rect(40, 40, 10, 60))).toBe('ne');
		expect(hitTestHandle({ x: 80, y: 56 }, rect(40, 40, 80, 20))).toBe('s');
		expect(hitTestHandle({ x: 56, y: 80 }, rect(40, 40, 20, 80))).toBe('e');
	});
});

describe('normalizeRect', () => {
	it('normalises any corner order', () => {
		expect(normalizeRect(20, 30, 10, 10)).toEqual({ x: 10, y: 10, w: 10, h: 20 });
		expect(normalizeRect(10, 10, 20, 30)).toEqual({ x: 10, y: 10, w: 10, h: 20 });
	});
});

describe('clampCropToImage', () => {
	it('leaves a fully contained rect untouched', () => {
		expect(clampCropToImage(rect(10, 10, 40, 40), IMG.imageW, IMG.imageH)).toEqual(
			rect(10, 10, 40, 40)
		);
	});

	it('truncates the far edge when dragging past the right/bottom', () => {
		expect(clampCropToImage(rect(10, 10, 95, 95), IMG.imageW, IMG.imageH)).toEqual(
			rect(10, 10, 90, 90)
		);
	});

	it('truncates the near edge without enlarging when starting inside and dragging out', () => {
		// Drawn from (10,10) toward (-5,-5): only the visible 0..10 range remains.
		expect(clampCropToImage(rect(-5, -5, 15, 15), IMG.imageW, IMG.imageH)).toEqual(
			rect(0, 0, 10, 10)
		);
	});

	it('keeps the far edge fixed when the near edge is clipped', () => {
		// Drawn from (-5,-5) to (95,95): far edges stay at 95, not 100.
		expect(clampCropToImage(rect(-5, -5, 100, 100), IMG.imageW, IMG.imageH)).toEqual(
			rect(0, 0, 95, 95)
		);
	});

	it('returns an empty rect when fully outside the image', () => {
		expect(clampCropToImage(rect(120, 120, 40, 40), IMG.imageW, IMG.imageH)).toEqual(
			rect(100, 100, 0, 0)
		);
	});
});

describe('clampMoveToImage', () => {
	it('keeps the size when moved fully past the right edge', () => {
		expect(clampMoveToImage(rect(110, 10, 40, 40), IMG.imageW, IMG.imageH)).toEqual(
			rect(60, 10, 40, 40)
		);
	});

	it('keeps the size when moved past the left edge', () => {
		expect(clampMoveToImage(rect(-5, 10, 40, 40), IMG.imageW, IMG.imageH)).toEqual(
			rect(0, 10, 40, 40)
		);
	});

	it('clamps both axes independently', () => {
		expect(clampMoveToImage(rect(-5, 120, 40, 40), IMG.imageW, IMG.imageH)).toEqual(
			rect(0, 60, 40, 40)
		);
	});

	it('shrinks a rect larger than the image to fit', () => {
		expect(clampMoveToImage(rect(10, 10, 150, 150), IMG.imageW, IMG.imageH)).toEqual(
			rect(0, 0, 100, 100)
		);
	});
});

describe('constrainAspect', () => {
	it('shrinks width for a too-wide rect', () => {
		const result = constrainAspect(rect(0, 0, 100, 40), 1, 'nw');
		expect(result).toEqual({ x: 0, y: 0, w: 40, h: 40 });
	});

	it('shrinks height for a too-tall rect', () => {
		const result = constrainAspect(rect(0, 0, 40, 100), 1, 'nw');
		expect(result).toEqual({ x: 0, y: 0, w: 40, h: 40 });
	});

	it('keeps the opposite corner fixed', () => {
		const result = constrainAspect(rect(20, 30, 100, 40), 1, 'se');
		// se corner stays at (120, 70)
		expect(result).toEqual({ x: 80, y: 30, w: 40, h: 40 });
	});
});

describe('resizeCropToImage', () => {
	it('allows small selections to move even with touch-sized resize zones', () => {
		const crop = rect(40, 40, 10, 8);
		expect(hitTestHandle({ x: 45, y: 44 }, crop, 22)).toBe('move');
		expect(hitTestHandle({ x: 45, y: 55 }, crop, 22)).toBe('s');
	});

	it('grows a locked crop from an edge around the opposite midpoint', () => {
		expect(resizeCropToImage(rect(20, 20, 20, 20), 'e', 10, 0, 1, 100, 100)).toEqual(
			rect(20, 15, 30, 30)
		);
		expect(resizeCropToImage(rect(20, 20, 20, 20), 'n', 0, -10, 1, 100, 100)).toEqual(
			rect(15, 10, 30, 30)
		);
	});

	it('retains the opposite corner when a drag crosses it or hits the bounds', () => {
		expect(resizeCropToImage(rect(20, 20, 20, 10), 'nw', 80, 80, null, 100, 100)).toEqual(
			rect(39, 29, 1, 1)
		);
		expect(resizeCropToImage(rect(20, 20, 20, 10), 'nw', -100, -100, 2, 100, 100)).toEqual(
			rect(0, 10, 40, 20)
		);
	});

	it('fits a locked edge drag to the available space on both axes', () => {
		expect(resizeCropToImage(rect(10, 0, 20, 10), 'e', 100, 0, 2, 100, 100)).toEqual(
			rect(10, 0, 20, 10)
		);
	});
});

describe('roundCropToImage', () => {
	it('rounds both edges and keeps the selection inside the image', () => {
		expect(roundCropToImage(rect(10.6, 5.4, 20.6, 94.6), 100, 100)).toEqual(rect(11, 5, 20, 95));
		expect(roundCropToImage(rect(99.8, 99.8, 0.2, 0.2), 100, 100)).toEqual(rect(99, 99, 1, 1));
	});
});

describe('computeCropPreview', () => {
	it('returns null when no crop is set', () => {
		expect(computeCropPreview(settings({}), 100, 100)).toBeNull();
	});

	it('restores a position crop in source coordinates before resize and rotation', () => {
		const result = computeCropPreview(
			settings({ cropX: 20, cropY: 30, cropW: 40, cropH: 50, resizeW: 50, rotate: '90' }),
			100,
			100
		);
		expect(result).toEqual({ x: 20, y: 30, w: 40, h: 50 });
	});

	it('restores partial and clipped crops', () => {
		expect(computeCropPreview(settings({ cropX: 95, cropW: 30 }), 100, 80)).toEqual(
			rect(95, 0, 5, 80)
		);
		expect(computeCropPreview(settings({ cropH: 10, cropGravity: 'South' }), 100, 80)).toEqual(
			rect(0, 70, 100, 10)
		);
	});

	it('computes a center-gravity crop position', () => {
		const result = computeCropPreview(
			settings({ cropW: 40, cropH: 40, cropGravity: 'Center' }),
			100,
			100
		);
		expect(result).toEqual({ x: 30, y: 30, w: 40, h: 40 });
	});

	it('uses truncating division for odd image dimensions (matches ImageMagick)', () => {
		const result = computeCropPreview(
			settings({ cropW: 40, cropH: 40, cropGravity: 'Center' }),
			101,
			99
		);
		expect(result).toEqual({ x: 30, y: 29, w: 40, h: 40 });
	});

	it('places gravity crops at the correct corners', () => {
		const nw = computeCropPreview(
			settings({ cropW: 40, cropH: 40, cropGravity: 'Northwest' }),
			100,
			100
		);
		expect(nw).toEqual({ x: 0, y: 0, w: 40, h: 40 });
		const se = computeCropPreview(
			settings({ cropW: 40, cropH: 40, cropGravity: 'Southeast' }),
			100,
			100
		);
		expect(se).toEqual({ x: 60, y: 60, w: 40, h: 40 });
	});
});
