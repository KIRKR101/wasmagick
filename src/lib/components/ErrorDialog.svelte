<script lang="ts">
	import {
		Dialog,
		DialogPortal,
		DialogOverlay,
		DialogContent
	} from '$lib/components/ui/dialog/index.js';
	import type { MagickState } from '$lib/useMagick.svelte';
	import { buildErrorDetailsText, buildErrorIssueBody, buildIssueUrl } from '$lib/issue-report';
	import { toast } from '$lib/components/ui/sonner';
	import X from 'phosphor-svelte/lib/X';

	let {
		magick,
		open = $bindable(false),
		onRetry
	}: {
		magick: MagickState;
		open?: boolean;
		onRetry?: () => void;
	} = $props();

	// Pop automatically when a new error lands; closing is sticky until the
	// next error (processImage clears hasError first, so retries re-trigger).
	$effect(() => {
		if (magick.hasError && magick.errorMessage) open = true;
	});

	let nativeVersion = $state<string | null>(null);

	let wasmVersion = $state<string | null>(null);

	// Loaded lazily on open so importing this dialog does not pull
	// `@imagemagick/magick-wasm` into the initial chunk.
	$effect(() => {
		if (!open) return;
		let cancelled = false;
		import('@imagemagick/magick-wasm')
			.then(({ Magick }) => {
				if (cancelled) return;
				try {
					const raw = Magick.imageMagickVersion;
					wasmVersion = raw.match(/\bImageMagick\s+([^\s]+)/)?.[1] ?? raw;
				} catch {
					wasmVersion = null;
				}
			})
			.catch(() => {
				if (!cancelled) wasmVersion = null;
			});
		return () => {
			cancelled = true;
		};
	});

	$effect(() => {
		if (open && window.wasmagick?.getNativeVersion) {
			window.wasmagick
				.getNativeVersion()
				.then((version) => (nativeVersion = version))
				.catch(() => (nativeVersion = null));
		}
	});

	function close() {
		open = false;
	}

	function retry() {
		open = false;
		onRetry?.();
	}

	async function copyDetails() {
		const details = buildErrorDetailsText({
			error: magick.errorMessage ?? 'Unknown error',
			engine: magick.engine,
			wasmVersion,
			nativeVersion
		});
		try {
			await navigator.clipboard.writeText(details);
			toast('Error details copied');
		} catch {
			// Clipboard unavailable (permissions, non-secure context), the
			// full text is still visible above for manual copying.
		}
	}

	let reportHref = $derived.by(() => {
		const body = buildErrorIssueBody({
			error: magick.errorMessage ?? 'Unknown error',
			engine: magick.engine,
			wasmVersion,
			nativeVersion
		});
		return buildIssueUrl('Error report', body);
	});
</script>

<Dialog bind:open>
	<DialogPortal>
		<DialogOverlay
			class="fixed inset-0 isolate z-50 bg-black/5 data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0"
		/>
		<DialogContent
			class="fixed top-1/2 left-1/2 z-50 flex max-h-[calc(100dvh-2rem)] w-full max-w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 flex-col gap-0 rounded-none border border-divider bg-chrome p-0 font-mono text-sm text-foreground duration-100 outline-none {(magick
				.errorMessage?.length ?? 0) > 200
				? 'sm:max-w-2xl'
				: 'sm:max-w-md'} data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95"
			showCloseButton={false}
		>
			<div
				class="border-b border-divider px-4 py-3 text-xs tracking-wider text-muted-foreground uppercase"
			>
				Error
			</div>

			<div class="editor-scroll min-h-0 min-w-0 flex-1 overflow-y-auto px-4 py-4">
				<p
					class="text-xs leading-relaxed [overflow-wrap:anywhere] whitespace-pre-wrap text-foreground"
					role="alert"
				>
					{magick.errorMessage || 'Unknown error'}
				</p>
				<p class="mt-3 text-[11px] leading-relaxed text-muted-foreground">
					If you report an issue, only include details you want to, but more info helps to debug.
				</p>
			</div>

			<div class="flex flex-wrap items-center justify-end gap-2 border-t border-divider px-4 py-3">
				<button
					onclick={copyDetails}
					class="cursor-pointer border border-divider px-3 py-1 font-mono text-[11px] text-muted-foreground uppercase focus-visible:ring-1 focus-visible:ring-ring focus-visible:outline-none"
				>
					[<span class="hover:underline">Copy details</span>]
				</button>
				<a
					href={reportHref}
					target="_blank"
					rel="noreferrer"
					class="border border-divider px-3 py-1 font-mono text-[11px] text-muted-foreground uppercase focus-visible:ring-1 focus-visible:ring-ring focus-visible:outline-none"
				>
					[<span class="hover:underline">Report issue</span>]
				</a>
				{#if onRetry}
					<button
						onclick={retry}
						class="cursor-pointer border border-divider px-3 py-1 font-mono text-[11px] text-muted-foreground uppercase focus-visible:ring-1 focus-visible:ring-ring focus-visible:outline-none"
					>
						[<span class="hover:underline">Retry</span>]
					</button>
				{/if}
				<button
					onclick={close}
					class="cursor-pointer border border-divider px-3 py-1 font-mono text-[11px] text-muted-foreground uppercase focus-visible:ring-1 focus-visible:ring-ring focus-visible:outline-none"
				>
					[<span class="hover:underline">Close</span>]
				</button>
			</div>

			<button
				onclick={close}
				class="absolute top-2 right-2 flex size-5 cursor-pointer items-center justify-center font-mono text-[11px] text-muted-foreground/40 transition-colors duration-75 hover:text-foreground focus:outline-none"
				aria-label="Close error dialog"
			>
				<X class="size-3.5" />
			</button>
		</DialogContent>
	</DialogPortal>
</Dialog>
