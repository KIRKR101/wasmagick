<script lang="ts">
	import X from 'phosphor-svelte/lib/X';
	import Play from 'phosphor-svelte/lib/Play';
	import DownloadSimple from 'phosphor-svelte/lib/DownloadSimple';
	import ArrowCounterClockwise from 'phosphor-svelte/lib/ArrowCounterClockwise';
	import type { MagickState } from '$lib/useMagick.svelte';
	import type { HistoryState } from '$lib/hooks/useHistory.svelte';
	import type { PresetsState } from '$lib/hooks/usePresets.svelte';
	import type { EditorSection } from '$lib/editor-types';
	import {
		isGeoDirty,
		isColorDirty,
		isFiltersDirty,
		isExportDirty,
		isAnnotateDirty,
		isSettingsDirty
	} from '$lib/utils';

	import GeometrySection from './sections/GeometrySection.svelte';
	import ColorSection from './sections/ColorSection.svelte';
	import FiltersSection from './sections/FiltersSection.svelte';
	import AnnotateSection from './sections/AnnotateSection.svelte';
	import ExportSection from './sections/ExportSection.svelte';
	import PresetsSection from './sections/PresetsSection.svelte';
	import HistoryPanel from './sections/HistoryPanel.svelte';

	let {
		open = $bindable(false),
		magick,
		history,
		presets,
		activeSection = $bindable('geometry'),
		onProcess,
		onCancel,
		onDownload,
		onReset,
		onClearRequest,
		onClose,
		onNavigate,
		annotationPlacementActive = false,
		onAnnotationPlacementChange = () => {}
	}: {
		open?: boolean;
		magick: MagickState;
		history: HistoryState;
		presets: PresetsState;
		activeSection?: EditorSection;
		onProcess: () => void;
		onCancel?: () => void;
		onDownload: () => void;
		onReset: () => void;
		onClearRequest?: () => void;
		onClose: () => void;
		onNavigate?: (message: string) => void;
		annotationPlacementActive?: boolean;
		onAnnotationPlacementChange?: (active: boolean) => void;
	} = $props();

	const TABS: { id: EditorSection; label: string; name?: string; dirty: () => boolean }[] = [
		{ id: 'geometry', label: 'Geometry', dirty: () => isGeoDirty(magick.settings) },
		{ id: 'color', label: 'Color', dirty: () => isColorDirty(magick.settings) },
		{ id: 'filters', label: 'Filters', dirty: () => isFiltersDirty(magick.settings) },
		{
			id: 'annotate',
			label: 'Annotate',
			dirty: () => isAnnotateDirty(magick.settings)
		},
		{ id: 'export', label: 'Export', dirty: () => isExportDirty(magick.settings) },
		{ id: 'presets', label: 'Presets', dirty: () => false },
		{ id: 'history', label: 'History', dirty: () => false }
	];

	let canDownload = $derived(!!magick.processedImageUrl);
	let anyDirty = $derived(isSettingsDirty(magick.settings));

	let tabsRef = $state<HTMLDivElement | null>(null);
	let contentRef = $state<HTMLDivElement | null>(null);
	let lastSection: EditorSection | null = null;

	// Always start each section scrolled to the top.
	$effect(() => {
		if (activeSection !== lastSection) {
			lastSection = activeSection;
			contentRef?.scrollTo(0, 0);
		}
	});

	// Drag state
	let sheetRef = $state<HTMLDivElement | null>(null);
	let footerRef = $state<HTMLDivElement | null>(null);
	let returnFocusTo: HTMLElement | null = null;
	let isDragging = $state(false);
	let dragStartY = 0;
	let dragStartTranslate = 0;
	let currentTranslate = $state(0);
	let dragHeight = 0;
	let dragMaxHeight = 0;

	const MIN_TRANSLATE = 0;

	// Animate sheet in when opened. Default to half the dynamic viewport so all operations are
	// comfortable to reach, while the canvas stays visible behind the
	// non-modal sheet.
	$effect(() => {
		if (open) {
			returnFocusTo = document.activeElement instanceof HTMLElement ? document.activeElement : null;
			const rafId = requestAnimationFrame(() => {
				currentTranslate = document.body.clientHeight * 0.5;
				sheetRef?.focus();
			});
			return () => {
				cancelAnimationFrame(rafId);
				isDragging = false;
				returnFocusTo?.focus();
			};
		} else {
			currentTranslate = 0;
		}
	});

	function snapToNearest(y: number) {
		const vh = document.body.clientHeight;
		const thirdHeight = vh * 0.33;
		const halfHeight = vh * 0.5;
		const maxHeight = vh * 0.88;

		if (y < thirdHeight * 0.6) {
			return 0;
		} else if (y < (thirdHeight + halfHeight) / 2) {
			return thirdHeight;
		} else if (y < (halfHeight + maxHeight) / 2) {
			return halfHeight;
		}
		return maxHeight;
	}

	function onDragStart(e: PointerEvent) {
		if (!e.isPrimary || e.button !== 0) return;
		e.preventDefault();
		(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
		isDragging = true;
		dragStartY = e.clientY;
		dragStartTranslate = currentTranslate;
		dragHeight = currentTranslate;
		dragMaxHeight = document.body.clientHeight * 0.88;
		if (sheetRef) {
			sheetRef.style.transition = 'none';
			sheetRef.style.height = `${dragMaxHeight}px`;
			sheetRef.style.transform = `translateY(${dragMaxHeight - dragHeight}px)`;
		}
		if (footerRef) footerRef.style.transform = `translateY(${dragHeight - dragMaxHeight}px)`;
	}

	function onDragMove(e: PointerEvent) {
		if (!isDragging) return;
		const delta = dragStartY - e.clientY;
		const newTranslate = Math.max(MIN_TRANSLATE, dragStartTranslate + delta);
		dragHeight = Math.min(newTranslate, dragMaxHeight);
		const offset = dragMaxHeight - dragHeight;
		if (sheetRef) sheetRef.style.transform = `translateY(${offset}px)`;
		if (footerRef) footerRef.style.transform = `translateY(${-offset}px)`;
	}

	function onDragEnd() {
		if (!isDragging) return;
		isDragging = false;
		if (sheetRef) {
			sheetRef.style.height = `${dragHeight}px`;
			sheetRef.style.transform = '';
			if (footerRef) footerRef.style.transform = '';
			void sheetRef.offsetHeight;
			sheetRef.style.transition = '';
		}
		currentTranslate = snapToNearest(dragHeight);
		if (sheetRef) sheetRef.style.height = `${currentTranslate}px`;
		if (currentTranslate <= 10) {
			onClose();
		}
	}

	function handleKeydown(e: KeyboardEvent) {
		if (e.key === 'Escape' && open) {
			onClose();
		}
	}

	function handleResize() {
		if (open && !isDragging) {
			currentTranslate = Math.min(currentTranslate, document.body.clientHeight * 0.88);
		}
	}

	function scrollToTab(tabId: EditorSection) {
		const el = tabsRef?.querySelector(`[data-tab="${tabId}"]`);
		const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
		el?.scrollIntoView({
			behavior: reduceMotion ? 'instant' : 'smooth',
			block: 'nearest',
			inline: 'center'
		});
	}

	function setSection(id: EditorSection) {
		activeSection = id;
		scrollToTab(id);
	}
</script>

<svelte:window onkeydown={handleKeydown} onresize={handleResize} />

{#if open}
	<!-- Non-modal sheet: no backdrop so the canvas stays visible and interactive -->
	<!-- Sheet -->
	<div
		bind:this={sheetRef}
		class="mobile-sheet"
		style="height: {currentTranslate}px"
		role="dialog"
		aria-labelledby="mobile-tools-title"
		tabindex="-1"
	>
		<h2 id="mobile-tools-title" class="sr-only">Image editing tools</h2>
		<!-- Drag handle + explicit close (no backdrop in non-modal mode) -->
		<div class="relative flex h-8 items-center justify-center">
			<button
				type="button"
				class="flex h-8 w-full cursor-grab touch-none items-center justify-center select-none active:cursor-grabbing"
				onpointerdown={onDragStart}
				onpointermove={onDragMove}
				onpointerup={onDragEnd}
				onpointercancel={onDragEnd}
				onlostpointercapture={onDragEnd}
				aria-label="Resize tools panel. Use up and down arrow keys."
				onkeydown={(e) => {
					if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
					e.preventDefault();
					const heights = [0.33, 0.5, 0.88].map(
						(fraction) => document.body.clientHeight * fraction
					);
					currentTranslate =
						e.key === 'ArrowUp'
							? (heights.find((height) => height > currentTranslate + 1) ?? heights[2])
							: (heights.findLast((height) => height < currentTranslate - 1) ?? heights[0]);
				}}
			>
				<div class="h-1 w-10 rounded-full bg-foreground/20"></div>
			</button>
			<button
				type="button"
				onclick={onClose}
				class="mobile-btn-sm absolute top-1/2 right-1 z-10 -translate-y-1/2"
				aria-label="Close tools"
			>
				<X class="size-4" />
			</button>
		</div>

		<!-- Tab bar -->
		<div bind:this={tabsRef} class="mobile-tabs">
			{#each TABS as tab (tab.id)}
				{@const dirty = tab.dirty()}
				<button
					data-tab={tab.id}
					onclick={() => setSection(tab.id)}
					class="mobile-tab {activeSection === tab.id ? 'active' : ''}"
					aria-pressed={activeSection === tab.id}
					aria-label={`${tab.name ?? tab.label}${dirty ? ', modified' : ''}`}
				>
					{tab.label}
					{#if dirty}
						<span class="w-3 text-center text-xs text-muted-foreground/60" aria-hidden="true"
							>^</span
						>
					{/if}
				</button>
			{/each}
		</div>

		<!-- Section content -->
		<div bind:this={contentRef} class="mobile-sheet-content editor-scroll @container">
			{#key activeSection}
				{#if activeSection === 'geometry'}
					<GeometrySection {magick} />
				{:else if activeSection === 'color'}
					<ColorSection {magick} />
				{:else if activeSection === 'filters'}
					<FiltersSection {magick} />
				{:else if activeSection === 'annotate'}
					<AnnotateSection {magick} {annotationPlacementActive} {onAnnotationPlacementChange} />
				{:else if activeSection === 'export'}
					<ExportSection {magick} />
				{:else if activeSection === 'presets'}
					<PresetsSection {magick} {presets} />
				{:else if activeSection === 'history'}
					<HistoryPanel {magick} {history} {onClearRequest} {onNavigate} />
				{/if}
			{/key}
		</div>

		<!-- Bottom action bar -->
		<div bind:this={footerRef} class="mobile-sheet-footer">
			<button
				onclick={onReset}
				disabled={!anyDirty}
				class="mobile-action-btn gap-1.5"
				aria-label="Reset all edits"
			>
				<ArrowCounterClockwise class="size-4" />
				<span>RESET</span>
			</button>
			<!-- Equal-width actions keep RESET/EXPORT in place as processing time changes. -->
			<button
				onclick={magick.isLoading ? () => onCancel?.() : onProcess}
				disabled={magick.isLoading ? !onCancel : !magick.wasmLoaded || !magick.sourceBytes}
				class="mobile-action-btn primary min-w-0 gap-2 {magick.isStale && !magick.isLoading
					? 'font-semibold underline underline-offset-4'
					: ''}"
				aria-label={magick.isLoading
					? `Cancel processing. ${magick.processingStepLabel}`
					: !magick.sourceBytes
						? 'Process image (load an image first)'
						: !magick.wasmLoaded
							? 'Process image (engine loading…)'
							: magick.isStale
								? 'Settings changed, process to update preview'
								: 'Process image'}
			>
				{#if magick.isLoading}
					<span>CANCEL</span>
					<span class="tabular-nums" aria-hidden="true">({magick.processingElapsedLabel})</span>
				{:else}
					{#if magick.isStale}
						<Play class="size-4" weight="fill" />
					{:else}
						<Play class="size-4" />
					{/if}
					<span>PROCESS</span>
				{/if}
			</button>
			<button
				onclick={onDownload}
				disabled={!canDownload}
				class="mobile-action-btn gap-2"
				aria-label="Export image"
			>
				<DownloadSimple class="size-4" />
				<span>EXPORT</span>
			</button>
		</div>
	</div>
{/if}
