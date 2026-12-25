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
	import {
		normalizeRect,
		clampCropToImage,
		hitTestHandle,
		handleCursor,
		oppositeAnchor,
		resizeFromHandle,
		screenToImage,
		ensurePositiveDimensions,
		fitCropToImage,
		clampMoveToImage,
		type CropRect
	} from '$lib/crop-utils';

	let {
		imageWidth,
		imageHeight,
		zoom,
		imageX,
		imageY,
		viewportRef,
		fullResolutionScaleX = 1,
		fullResolutionScaleY = 1,
		aspectRatio: aspectPreset = 'free',
		initialCrop = null,
		resetKey = null,
		onConfirm,
		onCancel,
		onChange = () => {},
		onAspectRatioChange = () => {}
	}: {
		imageWidth: number;
		imageHeight: number;
		zoom: number;
		imageX: number;
		imageY: number;
		viewportRef: HTMLDivElement;
		fullResolutionScaleX?: number;
		fullResolutionScaleY?: number;
		aspectRatio?: string;
		initialCrop?: { x: number; y: number; w: number; h: number } | null;
		resetKey?: string | null;
		onConfirm: (crop: CropRect) => void;
		onCancel: () => void;
		onChange?: (crop: CropRect | null) => void;
		onAspectRatioChange?: (preset: string) => void;
	} = $props();

	const MIN_CROP_PX = 10;

	let _maskId = nextMaskId();
	let cropRect = $state<CropRect | null>(null);

	// Pre-populate crop rect from initialCrop on mount. Only seeds once: the
	// pending selection is persisted upward via onChange, so re-running this on
	// every prop change would clobber the user's live edits in a feedback loop.
	let seededInitial = false;
	$effect(() => {
		if (seededInitial) return;
		seededInitial = true;
		if (initialCrop && initialCrop.w > MIN_CROP_PX && initialCrop.h > MIN_CROP_PX) {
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
	let startScreenX = 0;
	let startScreenY = 0;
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

	// Convert crop rect from image coords to screen coords for rendering
	let cropScreen = $derived.by(() => {
		if (!cropRect || !viewportRef) return null;
		const rect = viewportRef.getBoundingClientRect();
		const scale = zoom / 100;
		const centerX = rect.width / 2;
		const centerY = rect.height / 2;
		return {
			x: (cropRect.x - imageWidth / 2) * scale + imageX + centerX,
			y: (cropRect.y - imageHeight / 2) * scale + imageY + centerY,
			w: cropRect.w * scale,
			h: cropRect.h * scale
		};
	});
	let fullResolutionCrop = $derived(
		cropRect
			? {
					x: cropRect.x * fullResolutionScaleX,
					y: cropRect.y * fullResolutionScaleY,
					w: cropRect.w * fullResolutionScaleX,
					h: cropRect.h * fullResolutionScaleY
				}
			: null
	);

	let handleSize = $derived(Math.max(6, Math.min(10, 8 * (zoom / 100))));
	let hitRadius = $derived(handleSize + 4);
	let overlayRef = $state<HTMLDivElement | null>(null);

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
				const hit = hitTestHandle(screenPt, cropScreen, hitRadius);

				if (hit) {
					interaction = hit === 'move' ? 'moving' : 'resizing';
					activeHandle = hit === 'move' ? null : hit;
					beginDrag(e, cropRect);
					return;
				}

				if (cropRect.w >= MIN_CROP_PX && cropRect.h >= MIN_CROP_PX) {
					onConfirm(cropRect);
					return;
				}
			}

			cropRect = null;
		}

		interaction = 'drawing';
		const initialRect = { x: pt.x, y: pt.y, w: 0, h: 0 };
		cropRect = initialRect;
		beginDrag(e, initialRect);
	}

	function beginDrag(e: PointerEvent, rect: CropRect) {
		startScreenX = e.clientX;
		startScreenY = e.clientY;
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
		const startPt = screenToImage(
			startScreenX,
			startScreenY,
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
				rect = {
					x: startPt.x,
					y: startPt.y,
					w: pt.x - startPt.x,
					h: pt.y - startPt.y
				};

				let anchor: 'nw' | 'ne' | 'se' | 'sw' = 'nw';
				if (rect.w < 0 && rect.h >= 0) anchor = 'ne';
				else if (rect.w < 0 && rect.h < 0) anchor = 'se';
				else if (rect.w >= 0 && rect.h < 0) anchor = 'sw';

				rect = ensurePositiveDimensions(rect);
				rect = fitCropToImage(rect, lockedRatio, anchor, imageWidth, imageHeight);
			} else {
				rect = normalizeRect(startPt.x, startPt.y, pt.x, pt.y);
			}

			rect = clampCropToImage(rect, imageWidth, imageHeight);
			cropRect = rect;
		} else if (interaction === 'moving') {
			const dx = pt.x - startPt.x;
			const dy = pt.y - startPt.y;
			let newRect: CropRect = {
				x: startCrop.x + dx,
				y: startCrop.y + dy,
				w: startCrop.w,
				h: startCrop.h
			};
			newRect = clampMoveToImage(newRect, imageWidth, imageHeight);
			cropRect = newRect;
		} else if (interaction === 'resizing' && activeHandle) {
			const dx = pt.x - startPt.x;
			const dy = pt.y - startPt.y;
			let newRect = resizeFromHandle(startCrop, activeHandle, dx, dy);
			newRect = ensurePositiveDimensions(newRect);

			if (lockedRatio) {
				const anchor = oppositeAnchor(activeHandle);
				newRect = fitCropToImage(newRect, lockedRatio, anchor, imageWidth, imageHeight);
			} else {
				newRect = clampCropToImage(newRect, imageWidth, imageHeight);
			}

			cropRect = newRect;
		}
	}

	function onPointerUp(e: PointerEvent) {
		if (e.pointerId !== activePointerId) return;
		e.preventDefault();
		e.stopPropagation();

		if (
			interaction === 'drawing' &&
			cropRect &&
			(cropRect.w < MIN_CROP_PX || cropRect.h < MIN_CROP_PX)
		) {
			cropRect = null;
		}
		finishInteraction();
	}

	function onPointerCancel(e: PointerEvent) {
		if (e.pointerId !== activePointerId) return;
		cropRect = interaction === 'drawing' ? null : { ...startCrop };
		finishInteraction();
	}

	function finishInteraction() {
		activePointerId = null;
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
			e.target instanceof Element &&
			e.target.closest('input, textarea, select, button, [role=slider], [contenteditable=true]')
		)
			return;
		if (e.key === 'Escape') {
			e.preventDefault();
			e.stopPropagation();
			onCancel();
			return;
		}
		if (e.key === 'Enter') {
			e.preventDefault();
			e.stopPropagation();
			if (cropRect && cropRect.w >= MIN_CROP_PX && cropRect.h >= MIN_CROP_PX) {
				onConfirm(cropRect);
			}
			return;
		}
		if (!cropRect) return;
		if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;

		const step = e.shiftKey ? 10 : 1;
		let moved = false;
		let newRect = { ...cropRect };

		switch (e.key) {
			case 'ArrowLeft':
				newRect.x -= step;
				moved = true;
				break;
			case 'ArrowRight':
				newRect.x += step;
				moved = true;
				break;
			case 'ArrowUp':
				newRect.y -= step;
				moved = true;
				break;
			case 'ArrowDown':
				newRect.y += step;
				moved = true;
				break;
		}
		if (moved) {
			e.preventDefault();
			e.stopPropagation();
			cropRect = clampMoveToImage(newRect, imageWidth, imageHeight);
		}
	}

	// Global keyboard listener
	$effect(() => {
		window.addEventListener('keydown', onKeyDown, true);
		return () => window.removeEventListener('keydown', onKeyDown, true);
	});

	// svelte-ignore state_referenced_locally
	let _resetKey = $state(resetKey);

	// Reset the selection when the displayed image itself is replaced. Keyed on
	// the image URL rather than dimensions so the initial dimension discovery
	// after a remount (0 → natural size) doesn't wipe a restored selection.
	$effect(() => {
		if (resetKey !== _resetKey) {
			_resetKey = resetKey;
			cropRect = null;
			finishInteraction();
		}
	});

	// Expose crop rect for external read
	export function getCropRect(): CropRect | null {
		return cropRect;
	}
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
	bind:this={overlayRef}
	class="absolute inset-0 z-30 touch-none"
	style="cursor: {currentCursor}"
	onpointerdown={onPointerDown}
	onpointermove={onPointerMove}
	onpointerup={onPointerUp}
	onpointercancel={onPointerCancel}
	onlostpointercapture={onPointerCancel}
	onpointerleave={onPointerLeave}
>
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
	{#if fullResolutionCrop}
		<div
			class="pointer-events-none absolute z-40 bg-black/75 px-1.5 py-0.5 font-mono text-[11px] text-white"
			style="left: {cropScreen?.x ?? 0}px; top: {(cropScreen?.y ?? 0) - 22}px"
		>
			{Math.round(fullResolutionCrop.x)},{Math.round(fullResolutionCrop.y)} ·
			{Math.round(fullResolutionCrop.w)}×{Math.round(fullResolutionCrop.h)} px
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
>
	<span class="px-1.5 text-[11px] text-muted-foreground uppercase">Ratio</span>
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
</div>

<!-- Confirm / Cancel buttons -->
<div
	role="toolbar"
	aria-label="Crop actions"
	tabindex="-1"
	class="pointer-events-auto absolute bottom-3 left-1/2 z-40 flex -translate-x-1/2 items-center gap-2 border border-divider bg-chrome/90 px-2 py-1.5 font-mono text-[11px] backdrop-blur-sm"
	onpointerdown={(e) => e.stopPropagation()}
>
	<button
		class="min-h-11 cursor-pointer border border-divider px-4 text-muted-foreground transition-colors hover:bg-muted focus-visible:ring-1 focus-visible:ring-ring focus-visible:outline-none"
		onclick={onCancel}
	>
		Cancel
	</button>
	<button
		class="min-h-11 cursor-pointer border border-foreground bg-foreground px-4 text-background transition-opacity hover:opacity-90 focus-visible:ring-1 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-40"
		disabled={!cropRect || cropRect.w < MIN_CROP_PX || cropRect.h < MIN_CROP_PX}
		onclick={() => cropRect && onConfirm(cropRect)}
	>
		Apply Crop
	</button>
	<span class="ml-1 text-muted-foreground/60">
		{#if cropRect}
			{Math.round(cropRect.w)}×{Math.round(cropRect.h)}
		{:else}
			Drag to select
		{/if}
	</span>
</div>
