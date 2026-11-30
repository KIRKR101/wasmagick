<script lang="ts">
	/**
	 * SplitCompare - vertical before/after wipe overlay.
	 * Renders the original image on top of the processed image, clipped to the
	 * left of a draggable handle. Both images share the parent's transform
	 * (zoom/pan) so the wipe stays aligned at all zoom levels.
	 */

	let {
		originalUrl,
		originalPreviewData = null,
		originalPreviewWidth = 0,
		originalPreviewHeight = 0,
		processedUrl,
		processedPreviewUrl = null,
		originalWidth = 0,
		originalHeight = 0,
		processedWidth = 0,
		processedHeight = 0,
		onOriginalImageError = () => {},
		imageStyle,
		originalLabel = '',
		processedLabel = ''
	}: {
		originalUrl: string;
		originalPreviewData?: Uint8Array | null;
		originalPreviewWidth?: number;
		originalPreviewHeight?: number;
		processedUrl: string;
		processedPreviewUrl?: string | null;
		originalWidth?: number;
		originalHeight?: number;
		processedWidth?: number;
		processedHeight?: number;
		onOriginalImageError?: () => void;
		imageStyle: string;
		originalLabel?: string;
		processedLabel?: string;
	} = $props();

	let originalCanvasRef = $state<HTMLCanvasElement | null>(null);
	let originalStyle = $derived(
		originalWidth && originalHeight
			? `${imageStyle} width: ${originalWidth}px; height: ${originalHeight}px;`
			: imageStyle
	);
	let processedStyle = $derived(
		processedWidth && processedHeight
			? `${imageStyle} width: ${processedWidth}px; height: ${processedHeight}px;`
			: imageStyle
	);

	$effect(() => {
		if (
			!originalCanvasRef ||
			!originalPreviewData?.length ||
			!originalPreviewWidth ||
			!originalPreviewHeight
		)
			return;
		originalCanvasRef.width = originalPreviewWidth;
		originalCanvasRef.height = originalPreviewHeight;
		originalCanvasRef
			.getContext('2d')
			?.putImageData(
				new ImageData(
					new Uint8ClampedArray(originalPreviewData),
					originalPreviewWidth,
					originalPreviewHeight
				),
				0,
				0
			);
	});

	let handlePct = $state(50);
	let dragging = $state(false);
	let containerRef = $state<HTMLDivElement | null>(null);

	function pctFromClientX(clientX: number): number {
		if (!containerRef) return 50;
		const rect = containerRef.getBoundingClientRect();
		const pct = ((clientX - rect.left) / rect.width) * 100;
		return Math.max(0, Math.min(100, pct));
	}

	function onHandlePointerDown(e: PointerEvent) {
		if (!e.isPrimary) return;
		e.preventDefault();
		e.stopPropagation();
		(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
		dragging = true;
		handlePct = pctFromClientX(e.clientX);
	}

	function onPointerMove(e: PointerEvent) {
		if (!dragging) return;
		handlePct = pctFromClientX(e.clientX);
	}

	function onPointerUp() {
		dragging = false;
	}
</script>

<div bind:this={containerRef} class="pointer-events-none absolute inset-0 z-10 overflow-hidden">
	<!-- Bottom: processed -->
	<img
		src={processedPreviewUrl || processedUrl}
		style={processedStyle}
		alt={processedLabel}
		draggable="false"
		class="checkerboard max-h-none max-w-none origin-center object-contain will-change-transform"
	/>
	<!-- Top: original, clipped to left of handle -->
	<div class="absolute inset-0" style="clip-path: inset(0 {100 - handlePct}% 0 0)">
		{#if originalPreviewData?.length}
			<canvas
				bind:this={originalCanvasRef}
				style={originalStyle}
				aria-label={originalLabel}
				class="checkerboard max-h-none max-w-none origin-center object-contain will-change-transform"
			></canvas>
		{:else}
			<img
				src={originalUrl}
				style={originalStyle}
				onerror={onOriginalImageError}
				alt={originalLabel}
				draggable="false"
				class="checkerboard max-h-none max-w-none origin-center object-contain will-change-transform"
			/>
		{/if}
	</div>
</div>

<!-- Handle line + grip -->
<div
	class="absolute inset-y-0 z-20 w-11 -translate-x-1/2 cursor-ew-resize touch-none focus-visible:ring-1 focus-visible:ring-ring focus-visible:outline-none"
	style="left: {handlePct}%"
	role="slider"
	aria-label="Original and processed image split"
	aria-orientation="horizontal"
	aria-valuenow={Math.round(handlePct)}
	aria-valuemin={0}
	aria-valuemax={100}
	aria-valuetext={`${Math.round(handlePct)}% original, ${100 - Math.round(handlePct)}% processed`}
	tabindex="0"
	onpointerdown={onHandlePointerDown}
	onpointermove={onPointerMove}
	onpointerup={onPointerUp}
	onpointercancel={onPointerUp}
	onlostpointercapture={onPointerUp}
	ontouchstart={(e) => e.stopPropagation()}
	ontouchmove={(e) => e.stopPropagation()}
	ontouchend={(e) => e.stopPropagation()}
	ontouchcancel={(e) => e.stopPropagation()}
	onkeydown={(e) => {
		if (e.key === 'ArrowLeft') handlePct = Math.max(0, handlePct - 2);
		else if (e.key === 'ArrowRight') handlePct = Math.min(100, handlePct + 2);
		else if (e.key === 'Home') handlePct = 0;
		else if (e.key === 'End') handlePct = 100;
		else return;
		e.preventDefault();
	}}
>
	<div
		class="absolute inset-y-0 left-1/2 w-1 -translate-x-1/2 bg-foreground/60 {dragging
			? 'bg-foreground'
			: ''}"
	></div>
	<div
		class="absolute top-1/2 left-1/2 flex size-10 -translate-x-1/2 -translate-y-1/2 items-center justify-center border-2 border-foreground bg-chrome shadow-lg hover:border-foreground/80"
	>
		<svg viewBox="0 0 24 24" class="size-5" fill="none" stroke="currentColor" stroke-width="2">
			<path d="M8 7l-4 5 4 5M16 7l4 5-4 5" stroke-linecap="round" stroke-linejoin="round" />
		</svg>
	</div>
</div>

<!-- Labels -->
<div
	class="pointer-events-none absolute top-3 z-30 border border-divider bg-chrome px-2 py-1 font-mono text-[11px] text-muted-foreground"
	style="left: 12px"
>
	[ Before ]
</div>
<div
	class="pointer-events-none absolute top-3 z-30 border border-divider bg-chrome px-2 py-1 font-mono text-[11px] text-muted-foreground"
	style="right: 12px"
>
	[ After ]
</div>
