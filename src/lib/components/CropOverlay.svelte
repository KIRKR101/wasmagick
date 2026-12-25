<script module lang="ts">
	// Module-scope counter so each mounted overlay gets a unique SVG mask id,
	// even across mount/unmount cycles.
	let maskCounter = 0;
	function nextMaskId(): string {
		maskCounter += 1;
		return `crop-mask-${maskCounter}`;
	}
</script>

<script lang="ts">
	import { untrack } from 'svelte';
	import CornersOut from 'phosphor-svelte/lib/CornersOut';
	import {
		normalizeRect,
		clampCropToImage,
		hitTestHandle,
		handleCursor,
		resizeCropToImage,
		screenToImage,
		constrainAspect,
		roundCropToImage,
		clampMoveToImage,
		type CropRect,
		type Point
	} from '$lib/crop-utils';

	let {
		imageWidth,
		imageHeight,
		zoom,
		imageX,
		imageY,
		viewportRef,
		aspectRatio: aspectPreset = 'free',
		initialCrop = null,
		onConfirm,
		onCancel,
		onChange = () => {},
		onAspectRatioChange = () => {},
		onFit
	}: {
		imageWidth: number;
		imageHeight: number;
		zoom: number;
		imageX: number;
		imageY: number;
		viewportRef: HTMLDivElement;
		aspectRatio?: string;
		initialCrop?: { x: number; y: number; w: number; h: number } | null;
		onConfirm: (crop: CropRect) => void;
		onCancel: () => void;
		onChange?: (crop: CropRect | null) => void;
		onAspectRatioChange?: (preset: string) => void;
		onFit: () => void;
	} = $props();

	let _maskId = nextMaskId();
	let cropRect = $state<CropRect | null>(null);

	// Pre-populate crop rect from initialCrop on mount. Only seeds once: the
	// pending selection is persisted upward via onChange, so re-running this on
	// every prop change would clobber the user's live edits in a feedback loop.
	let seededInitial = false;
	$effect(() => {
		if (seededInitial) return;
		seededInitial = true;
		if (initialCrop && initialCrop.w > 0 && initialCrop.h > 0) {
			cropRect = { ...initialCrop };
		}
	});

	// Persist the live selection so it survives viewport remounts (e.g.
	// resizing across the mobile breakpoint before confirming).
	$effect(() => {
		onChange(cropRect);
	});
	let interaction = $state<'idle' | 'drawing' | 'moving' | 'resizing'>('idle');
	let activeHandle = $state<string | null>(null);
	let hoveredHandle = $state<string | null>(null);
	let activePointerId: number | null = null;
	let startPoint: Point = { x: 0, y: 0 };
	let dragCropBefore: CropRect | null = null;
	let startCrop = $state<CropRect>({ x: 0, y: 0, w: 0, h: 0 });
	let currentCursor = $state('crosshair');

	const RATIO_PRESETS = [
		{ id: 'free', label: 'Free', value: null },
		{ id: '1:1', label: '1:1', value: 1 },
		{ id: '4:3', label: '4:3', value: 4 / 3 },
		{ id: '3:2', label: '3:2', value: 3 / 2 },
		{ id: '16:9', label: '16:9', value: 16 / 9 },
		{ id: '9:16', label: '9:16', value: 9 / 16 }
	];

	let lockedRatio = $derived.by(() => {
		const preset = RATIO_PRESETS.find((p) => p.id === aspectPreset);
		return preset?.value ?? null;
	});

	let viewportWidth = $state(0);
	let viewportHeight = $state(0);

	$effect(() => {
		const observer = new ResizeObserver(([entry]) => {
			viewportWidth = entry.contentRect.width;
			viewportHeight = entry.contentRect.height;
		});
		observer.observe(viewportRef);
		return () => observer.disconnect();
	});

	// Convert crop rect from image coords to screen coords for rendering
	let cropScreen = $derived.by(() => {
		if (!cropRect || !viewportRef) return null;
		const scale = zoom / 100;
		const centerX = viewportWidth / 2;
		const centerY = viewportHeight / 2;
		return {
			x: (cropRect.x - imageWidth / 2) * scale + imageX + centerX,
			y: (cropRect.y - imageHeight / 2) * scale + imageY + centerY,
			w: cropRect.w * scale,
			h: cropRect.h * scale
		};
	});
	let selection = $derived(
		cropRect && cropRect.w > 0 && cropRect.h > 0
			? roundCropToImage(cropRect, imageWidth, imageHeight)
			: null
	);

	let handleSize = $derived(Math.max(6, Math.min(10, 8 * (zoom / 100))));
	let hitRadius = $derived(handleSize + 4);
	let overlayRef = $state<HTMLDivElement | null>(null);

	$effect(() => {
		overlayRef?.focus({ preventScroll: true });
	});

	function getViewportRect(): DOMRect {
		return viewportRef!.getBoundingClientRect();
	}

	function viewportPoint(clientX: number, clientY: number): { x: number; y: number } {
		const r = getViewportRect();
		return { x: clientX - r.left, y: clientY - r.top };
	}

	// --- Pointer handlers ---

	function onPointerDown(e: PointerEvent) {
		if (!e.isPrimary || e.button !== 0 || activePointerId !== null) return;
		e.preventDefault();
		e.stopPropagation();
		overlayRef?.focus({ preventScroll: true });

		const pt = screenToImage(
			e.clientX,
			e.clientY,
			getViewportRect(),
			zoom,
			imageX,
			imageY,
			imageWidth,
			imageHeight
		);

		if (cropRect && interaction === 'idle') {
			if (cropScreen) {
				const screenPt = viewportPoint(e.clientX, e.clientY);
				const hit = hitTestHandle(screenPt, cropScreen, e.pointerType === 'touch' ? 22 : hitRadius);

				if (hit) {
					interaction = hit === 'move' ? 'moving' : 'resizing';
					activeHandle = hit === 'move' ? null : hit;
					beginDrag(e, cropRect, pt);
					return;
				}
			}
		}
		if (pt.x < 0 || pt.x > imageWidth || pt.y < 0 || pt.y > imageHeight) return;

		dragCropBefore = cropRect;
		interaction = 'drawing';
		const initialRect = { x: pt.x, y: pt.y, w: 0, h: 0 };
		cropRect = initialRect;
		beginDrag(e, initialRect, pt);
	}

	function beginDrag(e: PointerEvent, rect: CropRect, point: Point) {
		startPoint = point;
		startCrop = { ...rect };
		activePointerId = e.pointerId;
		overlayRef?.setPointerCapture(e.pointerId);
	}

	function onPointerMove(e: PointerEvent) {
		if (interaction === 'idle') {
			// Update hover state and cursor
			if (cropRect && cropScreen) {
				const screenPt = viewportPoint(e.clientX, e.clientY);
				const hit = hitTestHandle(screenPt, cropScreen, hitRadius);
				hoveredHandle = hit;
				currentCursor = hit ? handleCursor(hit) : 'crosshair';
			} else {
				hoveredHandle = null;
				currentCursor = 'crosshair';
			}
			return;
		}

		if (e.pointerId !== activePointerId) return;
		e.preventDefault();
		e.stopPropagation();

		const pt = screenToImage(
			e.clientX,
			e.clientY,
			getViewportRect(),
			zoom,
			imageX,
			imageY,
			imageWidth,
			imageHeight
		);

		if (interaction === 'drawing') {
			let rect: CropRect;

			if (lockedRatio) {
				const dx = pt.x - startPoint.x;
				const dy = pt.y - startPoint.y;
				const handle = `${dy < 0 ? 'n' : 's'}${dx < 0 ? 'w' : 'e'}`;
				rect = resizeCropToImage(startCrop, handle, dx, dy, lockedRatio, imageWidth, imageHeight);
			} else {
				rect = normalizeRect(startPoint.x, startPoint.y, pt.x, pt.y);
			}

			rect = clampCropToImage(rect, imageWidth, imageHeight);
			cropRect = rect;
		} else if (interaction === 'moving') {
			const dx = pt.x - startPoint.x;
			const dy = pt.y - startPoint.y;
			let newRect: CropRect = {
				x: startCrop.x + dx,
				y: startCrop.y + dy,
				w: startCrop.w,
				h: startCrop.h
			};
			newRect = clampMoveToImage(newRect, imageWidth, imageHeight);
			cropRect = newRect;
		} else if (interaction === 'resizing' && activeHandle) {
			const dx = pt.x - startPoint.x;
			const dy = pt.y - startPoint.y;
			cropRect = resizeCropToImage(
				startCrop,
				activeHandle,
				dx,
				dy,
				lockedRatio,
				imageWidth,
				imageHeight
			);
		}
	}

	function onPointerUp(e: PointerEvent) {
		if (e.pointerId !== activePointerId) return;
		e.preventDefault();
		e.stopPropagation();

		if (interaction === 'drawing' && !selection) cropRect = dragCropBefore;
		finishInteraction();
	}

	function onPointerCancel(e: PointerEvent) {
		if (e.pointerId !== activePointerId) return;
		cancelDrag();
	}

	function cancelDrag() {
		if (activePointerId === null) return;
		const pointerId = activePointerId;
		cropRect = interaction === 'drawing' ? dragCropBefore : { ...startCrop };
		finishInteraction();
		if (overlayRef?.hasPointerCapture(pointerId)) overlayRef.releasePointerCapture(pointerId);
	}

	function finishInteraction() {
		activePointerId = null;
		dragCropBefore = null;
		interaction = 'idle';
		activeHandle = null;
	}

	function onPointerLeave() {
		if (interaction === 'idle') {
			hoveredHandle = null;
			currentCursor = 'crosshair';
		}
	}

	// --- Keyboard ---

	function onKeyDown(e: KeyboardEvent) {
		if (
			e.isComposing ||
			e.ctrlKey ||
			e.metaKey ||
			(e.target instanceof Element &&
				e.target.closest(
					'input, textarea, select, button, [role=slider], [role=dialog], [contenteditable]'
				))
		)
			return;

		if (e.key === 'Escape') {
			e.preventDefault();
			e.stopPropagation();
			onCancel();
			return;
		}
		if (e.key === 'Enter' && selection && interaction === 'idle') {
			e.preventDefault();
			e.stopPropagation();
			onConfirm(selection);
			return;
		}
		if (!cropRect || interaction !== 'idle') return;

		const step = e.shiftKey ? 10 : 1;
		const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
		const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
		if (!dx && !dy) return;
		e.preventDefault();
		e.stopPropagation();
		cropRect = e.altKey
			? resizeCropToImage(cropRect, dx ? 'e' : 's', dx, dy, lockedRatio, imageWidth, imageHeight)
			: clampMoveToImage(
					{ ...cropRect, x: cropRect.x + dx, y: cropRect.y + dy },
					imageWidth,
					imageHeight
				);
	}

	let previousRatio: number | null | undefined;
	$effect(() => {
		const ratio = lockedRatio;
		const changed = previousRatio !== undefined && previousRatio !== ratio;
		previousRatio = ratio;
		const rect = untrack(() => cropRect);
		if (!changed || !ratio || !rect) return;
		const resized = constrainAspect(rect, ratio, 'nw');
		cropRect = {
			...resized,
			x: rect.x + (rect.w - resized.w) / 2,
			y: rect.y + (rect.h - resized.h) / 2
		};
	});

	// Global keyboard listener
	$effect(() => {
		window.addEventListener('keydown', onKeyDown, true);
		return () => window.removeEventListener('keydown', onKeyDown, true);
	});
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<div
	bind:this={overlayRef}
	role="region"
	aria-label="Crop selection"
	aria-describedby={`${_maskId}-keys`}
	tabindex="0"
	class="absolute inset-0 z-30 touch-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
	style="cursor: {currentCursor}"
	onpointerdown={onPointerDown}
	onpointermove={onPointerMove}
	onpointerup={onPointerUp}
	onpointercancel={onPointerCancel}
	onlostpointercapture={onPointerCancel}
	ontouchstart={(e) => {
		if (e.touches.length > 1) cancelDrag();
	}}
	onwheel={(e) => {
		if (activePointerId === null) return;
		e.preventDefault();
		e.stopPropagation();
	}}
	onpointerleave={onPointerLeave}
>
	<span id={`${_maskId}-keys`} class="sr-only">
		Drag to select. Use arrow keys to move, Alt and arrow keys to resize, Enter to apply, and Escape
		to cancel.
	</span>
	<svg class="absolute inset-0 h-full w-full" style="pointer-events: none">
		<defs>
			<mask id={_maskId}>
				<rect width="100%" height="100%" fill="white" />
				{#if cropScreen}
					<rect
						x={cropScreen.x}
						y={cropScreen.y}
						width={cropScreen.w}
						height={cropScreen.h}
						fill="black"
					/>
				{/if}
			</mask>
		</defs>

		<!-- Dark overlay with crop cutout -->
		<rect width="100%" height="100%" fill="rgba(0,0,0,0.55)" mask="url(#{_maskId})" />

		{#if cropScreen}
			<!-- Dashed crop border -->
			<rect
				x={cropScreen.x}
				y={cropScreen.y}
				width={cropScreen.w}
				height={cropScreen.h}
				fill="none"
				stroke="white"
				stroke-width="1.5"
				stroke-dasharray="6 3"
				class="pointer-events-none"
			/>

			<!-- Hovered edge highlights -->
			{#if hoveredHandle === 'n'}
				<line
					x1={cropScreen.x}
					y1={cropScreen.y}
					x2={cropScreen.x + cropScreen.w}
					y2={cropScreen.y}
					stroke="rgba(59,130,246,0.8)"
					stroke-width="3"
					class="pointer-events-none"
				/>
			{:else if hoveredHandle === 's'}
				<line
					x1={cropScreen.x}
					y1={cropScreen.y + cropScreen.h}
					x2={cropScreen.x + cropScreen.w}
					y2={cropScreen.y + cropScreen.h}
					stroke="rgba(59,130,246,0.8)"
					stroke-width="3"
					class="pointer-events-none"
				/>
			{:else if hoveredHandle === 'w'}
				<line
					x1={cropScreen.x}
					y1={cropScreen.y}
					x2={cropScreen.x}
					y2={cropScreen.y + cropScreen.h}
					stroke="rgba(59,130,246,0.8)"
					stroke-width="3"
					class="pointer-events-none"
				/>
			{:else if hoveredHandle === 'e'}
				<line
					x1={cropScreen.x + cropScreen.w}
					y1={cropScreen.y}
					x2={cropScreen.x + cropScreen.w}
					y2={cropScreen.y + cropScreen.h}
					stroke="rgba(59,130,246,0.8)"
					stroke-width="3"
					class="pointer-events-none"
				/>
			{/if}

			<!-- Rule of thirds grid -->
			{#if cropScreen.w > 40 && cropScreen.h > 40}
				<line
					x1={cropScreen.x + cropScreen.w / 3}
					y1={cropScreen.y}
					x2={cropScreen.x + cropScreen.w / 3}
					y2={cropScreen.y + cropScreen.h}
					stroke="rgba(255,255,255,0.3)"
					stroke-width="0.5"
				/>
				<line
					x1={cropScreen.x + (cropScreen.w * 2) / 3}
					y1={cropScreen.y}
					x2={cropScreen.x + (cropScreen.w * 2) / 3}
					y2={cropScreen.y + cropScreen.h}
					stroke="rgba(255,255,255,0.3)"
					stroke-width="0.5"
				/>
				<line
					x1={cropScreen.x}
					y1={cropScreen.y + cropScreen.h / 3}
					x2={cropScreen.x + cropScreen.w}
					y2={cropScreen.y + cropScreen.h / 3}
					stroke="rgba(255,255,255,0.3)"
					stroke-width="0.5"
				/>
				<line
					x1={cropScreen.x}
					y1={cropScreen.y + (cropScreen.h * 2) / 3}
					x2={cropScreen.x + cropScreen.w}
					y2={cropScreen.y + (cropScreen.h * 2) / 3}
					stroke="rgba(255,255,255,0.3)"
					stroke-width="0.5"
				/>
			{/if}

			<!-- Resize handles -->
			{#each [{ id: 'nw', hx: cropScreen.x, hy: cropScreen.y }, { id: 'n', hx: cropScreen.x + cropScreen.w / 2, hy: cropScreen.y }, { id: 'ne', hx: cropScreen.x + cropScreen.w, hy: cropScreen.y }, { id: 'e', hx: cropScreen.x + cropScreen.w, hy: cropScreen.y + cropScreen.h / 2 }, { id: 'se', hx: cropScreen.x + cropScreen.w, hy: cropScreen.y + cropScreen.h }, { id: 's', hx: cropScreen.x + cropScreen.w / 2, hy: cropScreen.y + cropScreen.h }, { id: 'sw', hx: cropScreen.x, hy: cropScreen.y + cropScreen.h }, { id: 'w', hx: cropScreen.x, hy: cropScreen.y + cropScreen.h / 2 }] as handle (handle.id)}
				<rect
					x={handle.hx - handleSize / 2}
					y={handle.hy - handleSize / 2}
					width={handleSize}
					height={handleSize}
					fill={hoveredHandle === handle.id ? '#ffffff' : 'rgba(255,255,255,0.9)'}
					stroke={hoveredHandle === handle.id ? '#000000' : 'rgba(0,0,0,0.5)'}
					stroke-width="1"
					rx="1"
				/>
			{/each}
		{/if}
	</svg>
	{#if selection}
		<div
			class="pointer-events-none absolute z-40 bg-black/75 px-1.5 py-0.5 font-mono text-[11px] text-white"
			style="left: {cropScreen?.x ?? 0}px; top: {(cropScreen?.y ?? 0) - 22}px"
		>
			{Math.round(selection.x)},{Math.round(selection.y)} ·
			{Math.round(selection.w)}×{Math.round(selection.h)} px
		</div>
	{/if}
</div>

<!-- Aspect ratio toolbar -->
<div
	role="toolbar"
	aria-label="Crop aspect ratio"
	tabindex="-1"
	class="pointer-events-auto absolute top-3 left-1/2 z-40 flex -translate-x-1/2 items-center gap-0 border border-divider bg-chrome/90 px-1 font-mono text-[11px] backdrop-blur-sm"
	onpointerdown={(e) => e.stopPropagation()}
	onkeydown={(e) => {
		if (e.key === 'Escape') onCancel();
	}}
>
	<span class="hidden px-1.5 text-[11px] text-muted-foreground uppercase min-[360px]:inline"
		>Ratio</span
	>
	<div class="mx-0.5 h-4 w-px bg-border"></div>
	{#each RATIO_PRESETS as preset (preset.id)}
		<button
			class="flex min-h-9 cursor-pointer items-center px-2 transition-colors hover:bg-muted focus-visible:ring-1 focus-visible:ring-ring focus-visible:outline-none {aspectPreset ===
			preset.id
				? 'bg-muted font-semibold text-foreground'
				: 'text-muted-foreground'}"
			aria-pressed={aspectPreset === preset.id}
			onclick={() => onAspectRatioChange(preset.id)}
		>
			{preset.label}
		</button>
	{/each}
	<div class="mx-0.5 h-4 w-px bg-border"></div>
	<button
		type="button"
		aria-label="Fit crop image to screen"
		class="flex min-h-11 min-w-11 cursor-pointer items-center justify-center hover:bg-muted focus-visible:ring-1 focus-visible:ring-ring focus-visible:outline-none"
		onclick={onFit}
	>
		<CornersOut class="size-4" />
	</button>
</div>

<!-- Confirm / Cancel buttons -->
<div
	role="toolbar"
	aria-label="Crop actions"
	tabindex="-1"
	class="pointer-events-auto absolute bottom-3 left-1/2 z-40 flex -translate-x-1/2 items-center gap-2 border border-divider bg-chrome/90 px-2 py-1.5 font-mono text-[11px] backdrop-blur-sm"
	onpointerdown={(e) => e.stopPropagation()}
	onkeydown={(e) => {
		if (e.key === 'Escape') onCancel();
	}}
>
	<button
		class="min-h-11 cursor-pointer border border-divider px-4 text-muted-foreground transition-colors hover:bg-muted focus-visible:ring-1 focus-visible:ring-ring focus-visible:outline-none"
		onclick={onCancel}
	>
		Cancel
	</button>
	<button
		class="min-h-11 cursor-pointer border border-foreground bg-foreground px-4 text-background transition-opacity hover:opacity-90 focus-visible:ring-1 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-40"
		disabled={!selection || interaction !== 'idle'}
		onclick={() => selection && onConfirm(selection)}
	>
		Apply Crop
	</button>
	<span class="ml-1 text-muted-foreground/60">
		{#if selection}
			{selection.w}×{selection.h}
		{:else}
			Drag to select
		{/if}
	</span>
</div>
