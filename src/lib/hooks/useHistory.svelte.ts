/**
 * useHistory - undo/redo stack for image processing states.
 *
 * Each entry stores the settings snapshot AND a blob URL for the processed
 * result, so undo/redo are instant (no re-processing). History owns its own
 * blob URLs (cloned from magick's) so magick's lifecycle (which revokes its
 * own URLs on the next process) never invalidates history entries.
 *
 * Capped at MAX_HISTORY_ENTRIES (oldest evicted FIFO) with URL revoke.
 */
import type { MagickState } from '$lib/useMagick.svelte';
import { outputExtensionForFormat } from '$lib/export-formats';
import { basenameWithoutExtension, buildOutputFilename } from '$lib/settings';
import type { MagickSettings } from '$lib/types';

/** Max undo entries kept per editor session; oldest is evicted FIFO. */
export const MAX_HISTORY_ENTRIES = 50;

export interface SettingsDiffItem {
	label: string;
	prev: string | null;
	curr: string;
}

function fmt(val: unknown): string {
	if (val === null || val === undefined) return '-';
	if (typeof val === 'boolean') return val ? 'on' : 'off';
	if (typeof val === 'number') return String(val);
	if (typeof val === 'string') return val || '-';
	return String(val);
}

function diffSettings(a: MagickSettings, b: MagickSettings): SettingsDiffItem[] {
	const items: SettingsDiffItem[] = [];
	const push = (label: string, av: unknown, bv: unknown) => {
		if (JSON.stringify(av) !== JSON.stringify(bv)) {
			items.push({ label, prev: fmt(av), curr: fmt(bv) });
		}
	};

	// Export
	push('Format', a.imageFormat, b.imageFormat);
	push('Quality', a.quality[0], b.quality[0]);
	push('Strip meta', a.stripMeta, b.stripMeta);

	// Geometry
	push('Resize W', a.resizeW, b.resizeW);
	push('Resize H', a.resizeH, b.resizeH);
	push('Rotate', a.rotate, b.rotate);
	push('Flop', a.flop, b.flop);
	push('Flip', a.flip, b.flip);
	push('Border', a.borderSize[0], b.borderSize[0]);
	push('Border color', a.borderColor, b.borderColor);
	push('Extent W', a.extentW, b.extentW);
	push('Extent H', a.extentH, b.extentH);
	push('Extent bg', a.extentBgColor, b.extentBgColor);
	push('Gravity', a.extentGravity, b.extentGravity);
	push('Deskew', a.deskewThreshold[0], b.deskewThreshold[0]);
	push('Deskew crop', a.deskewAutoCrop, b.deskewAutoCrop);
	push('Crop W', a.cropW, b.cropW);
	push('Crop H', a.cropH, b.cropH);
	push('Crop gravity', a.cropGravity, b.cropGravity);
	push('Crop X', a.cropX, b.cropX);
	push('Crop Y', a.cropY, b.cropY);
	push('Shave X', a.shaveX, b.shaveX);
	push('Shave Y', a.shaveY, b.shaveY);

	// Color
	push('Brightness', a.brightness[0], b.brightness[0]);
	push('Saturation', a.saturation[0], b.saturation[0]);
	push('Hue', a.hue[0], b.hue[0]);
	push('Contrast', a.contrast[0], b.contrast[0]);
	push('Normalize', a.normalizeImage, b.normalizeImage);
	push('Auto level', a.autoLevel, b.autoLevel);
	push('Equalize', a.equalize, b.equalize);
	push('Auto gamma', a.autoGamma, b.autoGamma);
	push('Auto orient', a.autoOrient, b.autoOrient);
	push('Color space', a.colorSpace, b.colorSpace);
	push('Level channel', a.levelChannels, b.levelChannels);
	push('Threshold', a.thresholdPercentage[0], b.thresholdPercentage[0]);
	push('Threshold ch', a.thresholdChannels, b.thresholdChannels);
	push('Auto threshold', a.autoThreshold, b.autoThreshold);
	push('Black threshold', a.blackThreshold[0], b.blackThreshold[0]);
	push('White threshold', a.whiteThreshold[0], b.whiteThreshold[0]);
	push('CLAHE X', a.claheXTiles[0], b.claheXTiles[0]);
	push('CLAHE Y', a.claheYTiles[0], b.claheYTiles[0]);
	push('CLAHE bins', a.claheBins[0], b.claheBins[0]);
	push('CLAHE clip', a.claheClipLimit[0], b.claheClipLimit[0]);
	push('Sigmoidal C', a.sigmoidalContrast[0], b.sigmoidalContrast[0]);
	push('Sigmoidal M', a.sigmoidalMidpoint[0], b.sigmoidalMidpoint[0]);
	push('Sigmoidal ch', a.sigmoidalChannels, b.sigmoidalChannels);

	// Levels (per-channel)
	for (const ch of ['All', 'Red', 'Green', 'Blue'] as const) {
		push(`Lvl black ${ch}`, a.levelBlackpoint[ch][0], b.levelBlackpoint[ch][0]);
		push(`Lvl white ${ch}`, a.levelWhitepoint[ch][0], b.levelWhitepoint[ch][0]);
		push(`Lvl gamma ${ch}`, a.levelGamma[ch][0], b.levelGamma[ch][0]);
	}

	// Level colors
	push('Lvl colors black', a.levelColorsBlack, b.levelColorsBlack);
	push('Lvl colors white', a.levelColorsWhite, b.levelColorsWhite);
	push('Lvl colors inverse', a.levelColorsInverse, b.levelColorsInverse);
	push('Lvl colors ch', a.levelColorsChannels, b.levelColorsChannels);

	// Filters
	push('Effect', a.effect, b.effect);
	push('Blur', a.blur[0], b.blur[0]);
	push('Sharpen', a.sharpen[0], b.sharpen[0]);
	push('Gauss blur r', a.gaussianBlurRadius[0], b.gaussianBlurRadius[0]);
	push('Gauss blur σ', a.gaussianBlurSigma[0], b.gaussianBlurSigma[0]);
	push('Motion blur r', a.motionBlurRadius[0], b.motionBlurRadius[0]);
	push('Motion blur σ', a.motionBlurSigma[0], b.motionBlurSigma[0]);
	push('Motion blur °', a.motionBlurAngle[0], b.motionBlurAngle[0]);
	push('Noise', a.addNoiseType, b.addNoiseType);
	push('Noise attenuate', a.addNoiseAttenuate[0], b.addNoiseAttenuate[0]);
	push('Sepia', a.sepiaThreshold[0], b.sepiaThreshold[0]);
	push('Charcoal', a.charcoalIntensity[0], b.charcoalIntensity[0]);
	push('Canny strength', a.cannyEdgeStrength[0], b.cannyEdgeStrength[0]);
	push('Canny lower', a.cannyEdgeLower[0], b.cannyEdgeLower[0]);
	push('Canny upper', a.cannyEdgeUpper[0], b.cannyEdgeUpper[0]);
	push('Oil paint', a.oilpaintRadius[0], b.oilpaintRadius[0]);
	push('Solarize', a.solarizeFactor[0], b.solarizeFactor[0]);
	push('Despeckle', a.despeckle, b.despeckle);
	push('Median enabled', a.medianEnabled, b.medianEnabled);
	push('Median size', a.medianSize[0], b.medianSize[0]);
	push('Unsharp enabled', a.unsharpEnabled, b.unsharpEnabled);
	push('Unsharp radius', a.unsharpRadius[0], b.unsharpRadius[0]);
	push('Unsharp amount', a.unsharpAmount[0], b.unsharpAmount[0]);
	push('Unsharp threshold', a.unsharpThreshold[0], b.unsharpThreshold[0]);
	push('Rotational blur', a.rotationalBlurAngle[0], b.rotationalBlurAngle[0]);
	push('Bilateral W', a.bilateralWidth[0], b.bilateralWidth[0]);
	push('Bilateral H', a.bilateralHeight[0], b.bilateralHeight[0]);
	push('Bilateral iΣ', a.bilateralIntensitySigma[0], b.bilateralIntensitySigma[0]);
	push('Bilateral sΣ', a.bilateralSpatialSigma[0], b.bilateralSpatialSigma[0]);
	push('Mean shift size', a.meanShiftSize[0], b.meanShiftSize[0]);
	push('Mean shift distance', a.meanShiftColorDistance[0], b.meanShiftColorDistance[0]);
	push('Distortion', a.distortion, b.distortion);
	push('Distortion interpolation', a.distortionInterpolation, b.distortionInterpolation);
	push('Swirl', a.swirlDegrees[0], b.swirlDegrees[0]);
	push('Implode', a.implodeAmount[0], b.implodeAmount[0]);
	push('Spread', a.spreadRadius[0], b.spreadRadius[0]);
	push('CLUT', a.clutMap, b.clutMap);
	push('CLUT interp', a.clutInterpolation, b.clutInterpolation);

	// Quantize
	push('Quantize colors', a.quantizeColors[0], b.quantizeColors[0]);
	push('Dither', a.ditherMethod, b.ditherMethod);
	push('Quantize space', a.quantizeColorSpace, b.quantizeColorSpace);
	push('Quantize depth', a.quantizeTreeDepth[0], b.quantizeTreeDepth[0]);
	push('Posterize levels', a.posterizeLevels[0], b.posterizeLevels[0]);
	push('Posterize enabled', a.posterizeEnabled, b.posterizeEnabled);
	push('Posterize dither', a.posterizeDither, b.posterizeDither);
	push('Ordered dither', a.orderedDitherMap, b.orderedDitherMap);

	// Annotate
	push('Text', a.annotateText, b.annotateText);
	push('Font', a.annotateFontFamily, b.annotateFontFamily);
	push('Font size', a.annotateFontSize[0], b.annotateFontSize[0]);
	push('Font color', a.annotateFontColor, b.annotateFontColor);
	push('Text gravity', a.annotateGravity, b.annotateGravity);
	push('Offset X', a.annotateOffsetX, b.annotateOffsetX);
	push('Offset Y', a.annotateOffsetY, b.annotateOffsetY);
	push('Text angle', a.annotateAngle[0], b.annotateAngle[0]);
	push('Stroke', a.annotateStroke, b.annotateStroke);
	push('Stroke color', a.annotateStrokeColor, b.annotateStrokeColor);
	push('Stroke width', a.annotateStrokeWidth[0], b.annotateStrokeWidth[0]);

	return items;
}

export interface HistoryEntry {
	id: number;
	label: string;
	settings: MagickSettings;
	/** History-owned blob URL. Survives magick re-processing. */
	blobUrl: string;
	/** Editor-owned URL used to identify which output an export started with. */
	outputUrl?: string;
	/** Optional bounded preview for outputs too large for direct browser decoding. */
	previewBlobUrl?: string;
	width: number;
	height: number;
	format: string;
	size: number;
	/** Processing time in ms; 0 for the Original entry. */
	time: number;
	/** Creation timestamp. */
	ts: number;
	isOriginal: boolean;
	/** Whether the processed result of this entry was downloaded. */
	saved: boolean;
	statsMessage: string;
}

async function readBlobUrl(url: string): Promise<Blob> {
	const response = await fetch(url);
	if (!response.ok) throw new Error('Could not read history image');
	return response.blob();
}

async function cloneBlobUrl(url: string): Promise<string> {
	return URL.createObjectURL(await readBlobUrl(url));
}

function snapSettings(settings: MagickSettings): MagickSettings {
	return JSON.parse(JSON.stringify(settings));
}

/**
 * Compact one-line summary of a relative diff for tooltips and toasts.
 * Single change reads `Contrast 0 → 5`; several collapse to names.
 */
function summarizeDiff(items: SettingsDiffItem[], fallback: string): string {
	if (items.length === 0) return fallback;
	if (items.length === 1) return `${items[0].label} ${items[0].prev} → ${items[0].curr}`;
	const names = items
		.slice(0, 2)
		.map((d) => d.label)
		.join(', ');
	return items.length > 2 ? `${names} +${items.length - 2} more` : names;
}

let nextId = 1;

export class HistoryState {
	entries = $state<HistoryEntry[]>([]);
	/** Index of the current state within `entries`, -1 when empty. */
	pointer = $state(-1);

	// Non-reactive internal set tracking blob URLs pending revoke.
	// eslint-disable-next-line svelte/prefer-svelte-reactivity
	private _urlsToRevoke: Set<string> = new Set();
	// eslint-disable-next-line svelte/prefer-svelte-reactivity
	private _pendingOutputs = new Map<string, HistoryEntry>();
	private _generation = 0;
	private _restoreRequest = 0;
	private _restoreIndex = $state<number | null>(null);

	private get navigationIndex(): number {
		return this._restoreIndex ?? this.pointer;
	}

	get canUndo(): boolean {
		return this.navigationIndex > 0;
	}
	get canRedo(): boolean {
		return this.navigationIndex < this.entries.length - 1;
	}
	get current(): HistoryEntry | null {
		return this.pointer >= 0 ? this.entries[this.pointer] : null;
	}
	get count(): number {
		return this.entries.length;
	}
	/** Short description of what undo would revert (current entry's changes vs previous). */
	get undoTargetLabel(): string | null {
		if (!this.canUndo) return null;
		return summarizeDiff(
			this.getDiff(this.navigationIndex),
			this.entries[this.navigationIndex].label
		);
	}
	/** Short description of what redo would re-apply (next entry's changes vs current). */
	get redoTargetLabel(): string | null {
		if (!this.canRedo) return null;
		return summarizeDiff(
			this.getDiff(this.navigationIndex + 1),
			this.entries[this.navigationIndex + 1].label
		);
	}

	/** Diff of entry at `index` vs the previous entry (relative). */
	getDiff(index: number): SettingsDiffItem[] {
		if (index < 1 || index >= this.entries.length) return [];
		return diffSettings(this.entries[index - 1].settings, this.entries[index].settings);
	}

	/** Diff of entry at `index` vs the Original entry (absolute). */
	getAbsoluteDiff(index: number): SettingsDiffItem[] {
		if (index < 0 || index >= this.entries.length) return [];
		return diffSettings(this.entries[0].settings, this.entries[index].settings);
	}

	/** Reset history to a single Original entry. Called after a new file loads. */
	async resetToOriginal(magick: MagickState): Promise<void> {
		this.clear();
		const generation = this._generation;
		if (!magick.originalImageUrl) {
			return;
		}
		const entry: HistoryEntry = {
			id: nextId++,
			label: 'Original',
			settings: snapSettings(magick.settings),
			blobUrl: '',
			width: magick.originalWidth,
			height: magick.originalHeight,
			format: magick.originalImageFormat ?? 'original',
			size: magick.originalImageSize,
			time: 0,
			ts: Date.now(),
			isOriginal: true,
			saved: false,
			statsMessage: 'Original'
		};
		entry.blobUrl = await cloneBlobUrl(magick.originalImageUrl);
		if (generation !== this._generation) {
			URL.revokeObjectURL(entry.blobUrl);
			return;
		}
		this.entries = [entry];
		this.pointer = 0;
	}

	/**
	 * Push a new state after a successful process. Clones the processed blob
	 * URL so history owns its own copy. Truncates any redo branch.
	 */
	async pushFromMagick(magick: MagickState, label: string): Promise<void> {
		if (!magick.processedImageUrl) return;
		const generation = this._generation;
		const sourceUrl = magick.processedImageUrl;
		const previewUrl = magick.processedPreviewUrl;
		const entry: HistoryEntry = {
			id: nextId++,
			label,
			settings: snapSettings(magick.processedSettings ?? magick.settings),
			blobUrl: '',
			outputUrl: sourceUrl,
			width: magick.processedWidth,
			height: magick.processedHeight,
			format: magick.processedImageFormat ?? magick.settings.imageFormat.toLowerCase(),
			size: magick.processedImageSize,
			time: magick.processedImageTime,
			ts: Date.now(),
			isOriginal: false,
			saved: false,
			statsMessage: magick.statsMessage
		};
		this._pendingOutputs.set(sourceUrl, entry);
		try {
			const [image, preview] = await Promise.all([
				readBlobUrl(sourceUrl),
				previewUrl ? readBlobUrl(previewUrl) : null
			]);
			entry.blobUrl = URL.createObjectURL(image);
			if (preview) entry.previewBlobUrl = URL.createObjectURL(preview);
		} catch (error) {
			if (generation === this._generation) console.warn('Could not store history image:', error);
			return;
		} finally {
			if (this._pendingOutputs.get(sourceUrl) === entry) this._pendingOutputs.delete(sourceUrl);
		}
		if (generation !== this._generation) {
			URL.revokeObjectURL(entry.blobUrl);
			if (entry.previewBlobUrl) URL.revokeObjectURL(entry.previewBlobUrl);
			return;
		}

		this._restoreRequest++;
		this._restoreIndex = null;

		// Truncate redo branch.
		if (this.pointer < this.entries.length - 1) {
			const doomed = this.entries.slice(this.pointer + 1);
			for (const d of doomed) {
				this._urlsToRevoke.add(d.blobUrl);
				if (d.previewBlobUrl) this._urlsToRevoke.add(d.previewBlobUrl);
			}
			this.entries = this.entries.slice(0, this.pointer + 1);
		}
		this.entries = [...this.entries, entry];

		// Enforce the cap (evict oldest, but never the entry we just pushed).
		while (this.entries.length > MAX_HISTORY_ENTRIES) {
			const evicted = this.entries.shift()!;
			if (evicted.blobUrl !== entry.blobUrl) this._urlsToRevoke.add(evicted.blobUrl);
			if (evicted.previewBlobUrl && evicted.previewBlobUrl !== entry.previewBlobUrl)
				this._urlsToRevoke.add(evicted.previewBlobUrl);
			this.pointer = Math.max(0, this.pointer - 1);
		}
		this.pointer = this.entries.length - 1;
		this.flushRevoke();
	}

	async undo(magick: MagickState): Promise<boolean> {
		return this.canUndo && this.restore(magick, this.navigationIndex - 1);
	}

	/** Capture the history entry before export can yield to another editor action. */
	saveMarkerForOutput(url: string): (() => void) | undefined {
		const entry =
			this._pendingOutputs.get(url) ?? this.entries.find((item) => item.outputUrl === url);
		if (!entry) return;
		return () => {
			const target = this.entries.find((item) => item.id === entry.id) ?? entry;
			target.saved = true;
		};
	}

	async redo(magick: MagickState): Promise<boolean> {
		return this.canRedo && this.restore(magick, this.navigationIndex + 1);
	}

	async jumpTo(magick: MagickState, id: number): Promise<boolean> {
		return this.restore(
			magick,
			this.entries.findIndex((entry) => entry.id === id)
		);
	}

	private async restore(magick: MagickState, index: number): Promise<boolean> {
		const entry = this.entries[index];
		if (!entry) return false;
		const request = ++this._restoreRequest;
		this._restoreIndex = index;
		if (magick.isLoading) magick.cancelProcessing();
		const source = magick.sourceBytes;
		const currentOutput = magick.processedImageUrl;
		try {
			const [image, preview] = entry.isOriginal
				? [null, null]
				: await Promise.all([
						readBlobUrl(entry.blobUrl),
						entry.previewBlobUrl ? readBlobUrl(entry.previewBlobUrl) : null
					]);
			if (
				request !== this._restoreRequest ||
				source !== magick.sourceBytes ||
				currentOutput !== magick.processedImageUrl ||
				magick.isLoading
			)
				return false;

			// Commit the selection, its settings, and the image in the same update.
			const nextOutput = image ? URL.createObjectURL(image) : null;
			const nextPreview = preview ? URL.createObjectURL(preview) : null;
			if (currentOutput) URL.revokeObjectURL(currentOutput);
			if (magick.processedPreviewUrl) URL.revokeObjectURL(magick.processedPreviewUrl);

			entry.outputUrl = nextOutput ?? undefined;
			this.pointer = index;
			magick.cancelCrop();
			magick.settings = snapSettings(entry.settings);
			magick.processedImageUrl = nextOutput;
			magick.processedPreviewUrl = nextPreview;
			magick.processedPreviewData = null;
			magick.processedPreviewWidth = 0;
			magick.processedPreviewHeight = 0;
			magick.processedImageSize = entry.isOriginal ? 0 : entry.size;
			magick.processedImageFormat = entry.isOriginal ? null : entry.format;
			magick.processedImageName = entry.isOriginal
				? null
				: buildOutputFilename({
						name: basenameWithoutExtension(magick.originalName),
						ext: outputExtensionForFormat(entry.format),
						format: entry.format.toLowerCase(),
						width: entry.width,
						height: entry.height
					});
			magick.processedWidth = entry.isOriginal ? 0 : entry.width;
			magick.processedHeight = entry.isOriginal ? 0 : entry.height;
			magick.statsMessage = entry.statsMessage;
			magick.processedImageTime = entry.time;
			magick.hasUnsavedEdits = !entry.isOriginal && !entry.saved;
			if (entry.isOriginal) magick.clearPreviewSnapshot();
			else magick.markPreviewFresh();
			magick.hasError = false;
			magick.errorMessage = null;
			magick.cropAspectRatio = 'free';
			return true;
		} catch (error) {
			if (request === this._restoreRequest) console.warn('Could not restore history image:', error);
			return false;
		} finally {
			if (request === this._restoreRequest) this._restoreIndex = null;
		}
	}

	clear(): void {
		this._generation++;
		this._pendingOutputs.clear();
		this._restoreRequest++;
		this._restoreIndex = null;
		this.revokeAll();
		this.entries = [];
		this.pointer = -1;
	}

	private revokeAll(): void {
		for (const e of this.entries) {
			this._urlsToRevoke.add(e.blobUrl);
			if (e.previewBlobUrl) this._urlsToRevoke.add(e.previewBlobUrl);
		}
		this.flushRevoke();
	}

	private flushRevoke(): void {
		for (const url of this._urlsToRevoke) URL.revokeObjectURL(url);
		this._urlsToRevoke.clear();
	}
}

export function useHistory(): HistoryState {
	return new HistoryState();
}
