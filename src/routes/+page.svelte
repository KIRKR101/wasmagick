<script lang="ts">
	import { onMount } from 'svelte';
	import DownloadSimple from 'phosphor-svelte/lib/DownloadSimple';
	import ArrowUpRight from 'phosphor-svelte/lib/ArrowUpRight';
	import { resolveInitialTheme } from '$lib/theme';
	import { APP_VERSION, REPO_URL, setOpenEditorOnVisit } from '$lib/settings';

	let platform = $state<'windows' | 'macos' | 'linux' | 'unknown'>('unknown');
	let openEditorOnVisit = $state(false);
	let preferenceError = $state(false);

	const releasesUrl = 'https://github.com/KIRKR101/wasmagick/releases/latest';

	onMount(() => {
		resolveInitialTheme();
		const ua = navigator.userAgent.toLowerCase();

		if (ua.includes('windows')) platform = 'windows';
		else if (ua.includes('mac')) platform = 'macos';
		else if (ua.includes('linux')) platform = 'linux';
	});

	function changePreference() {
		const next = !openEditorOnVisit;
		if (setOpenEditorOnVisit(next)) {
			openEditorOnVisit = next;
			preferenceError = false;
		} else {
			preferenceError = true;
		}
	}

	const platformLabel = $derived(
		platform === 'windows'
			? 'Windows'
			: platform === 'macos'
				? 'macOS'
				: platform === 'linux'
					? 'Linux'
					: 'Desktop'
	);
</script>

{#snippet footerLinks()}
	<a
		href={REPO_URL}
		class="underline decoration-border underline-offset-4 transition-colors duration-75 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
		>GitHub</a
	>
	<a
		href="{REPO_URL}/blob/main/LICENSE"
		class="underline decoration-border underline-offset-4 transition-colors duration-75 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
		>MIT licence</a
	>
	<span>v{APP_VERSION}</span>
{/snippet}

<div class="relative flex h-full flex-col overflow-x-clip overflow-y-auto bg-background">
	<div class="grid-bg" aria-hidden="true"></div>
	<div class="grain-bg" aria-hidden="true"></div>
	<div
		class="pointer-events-none fixed -top-[300px] -left-[220px] h-[760px] w-[760px] rounded-full bg-[radial-gradient(circle,color-mix(in_oklch,var(--foreground)_4%,transparent),transparent_68%)]"
		aria-hidden="true"
	></div>

	<main
		id="main"
		class="relative z-10 mx-auto flex w-full max-w-3xl flex-1 flex-col px-6 pt-18 pb-8 text-foreground sm:justify-center sm:py-16"
	>
		<section class="relative sm:overflow-hidden sm:rounded-lg sm:border sm:border-border">
			<div class="hero-bg absolute inset-0 hidden sm:block" aria-hidden="true"></div>

			<div
				class="relative mx-auto w-full max-w-xl sm:my-10 sm:overflow-hidden sm:rounded-md sm:border sm:border-border sm:bg-card sm:p-10 sm:text-card-foreground"
			>
				<div class="card-grain hidden sm:block" aria-hidden="true"></div>
				<div class="relative z-10">
					<section class="pb-9 text-left sm:pb-10">
						<h1
							class="-ml-[0.16em] font-mono text-4xl leading-none text-muted-foreground/30 sm:text-5xl"
						>
							<span class="inline-block scale-y-90 sm:scale-y-100">[</span><span
								class="font-sans text-3xl leading-none tracking-tighter text-foreground sm:text-5xl"
							>
								WASMagick
							</span><span class="inline-block scale-y-90 sm:scale-y-100">]</span>
						</h1>

						<p
							class="mt-4 max-w-[38ch] text-[15px] leading-relaxed text-muted-foreground sm:text-base"
						>
							Edit and convert images in your browser or on your desktop. Nothing leaves your
							device.
						</p>

						<div class="mt-6">
							<div class="flex flex-row flex-wrap items-center gap-2 sm:gap-3">
								<a
									href="/editor"
									class="inline-flex min-h-10 items-center justify-center gap-2 self-start rounded-sm border border-border/50 bg-[color-mix(in_oklch,var(--background)_98%,black)] px-4 text-sm font-normal text-foreground transition-colors hover:bg-muted sm:h-10 sm:min-h-0 sm:self-auto sm:rounded-md sm:border-transparent sm:bg-primary sm:font-medium sm:text-primary-foreground sm:hover:bg-primary sm:hover:opacity-85 max-sm:dark:border-transparent max-sm:dark:bg-neutral-300 max-sm:dark:text-black max-sm:dark:hover:bg-neutral-300 max-sm:dark:hover:opacity-85 sm:dark:bg-white sm:dark:text-black sm:dark:hover:bg-white"
								>
									<ArrowUpRight size={17} weight="regular" />
									Open web app
								</a>

								<a
									href={releasesUrl}
									class="inline-flex min-h-10 items-center justify-center gap-2 self-start rounded-sm border border-border/50 bg-[color-mix(in_oklch,var(--background)_98%,black)] px-4 text-sm font-normal text-foreground transition-colors hover:bg-muted sm:h-10 sm:min-h-0 sm:self-auto sm:rounded-md sm:border-border sm:bg-white sm:font-medium sm:text-black max-sm:dark:border-border max-sm:dark:bg-secondary max-sm:dark:text-secondary-foreground sm:dark:bg-secondary sm:dark:text-secondary-foreground"
								>
									<DownloadSimple size={17} weight="bold" />
									<span class="sm:hidden">View releases</span>
									<span class="hidden sm:inline">Download for {platformLabel}</span>
								</a>
							</div>
							<button
								type="button"
								onclick={changePreference}
								class="mt-3 cursor-pointer text-left text-xs text-muted-foreground underline decoration-border underline-offset-4 transition-colors duration-75 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
							>
								{openEditorOnVisit
									? 'Editor will open next time. Undo'
									: 'Skip this page next time'}
							</button>
							{#if preferenceError}<p class="mt-2 text-xs text-destructive" role="status">
									Could not save this preference in your browser.
								</p>{/if}
						</div>
					</section>

					<section
						class="grid divide-y divide-border/50 border-t border-border/50 sm:divide-border sm:border-border"
						aria-label="WASMagick features"
					>
						<article
							class="grid gap-1 py-[13px] sm:grid-cols-[minmax(0,3fr)_minmax(0,7fr)] sm:gap-6 sm:py-6"
						>
							<h2 class="text-sm font-medium tracking-tight text-foreground sm:font-semibold">
								Private
							</h2>

							<p class="max-w-prose text-[13px] leading-relaxed text-muted-foreground sm:text-sm">
								Images are decoded, processed, and exported on your device and never sent to a
								server. There are no accounts, cookies, or analytics.
							</p>
						</article>

						<article
							class="grid gap-1 py-[13px] sm:grid-cols-[minmax(0,3fr)_minmax(0,7fr)] sm:gap-6 sm:py-6"
						>
							<h2 class="text-sm font-medium tracking-tight text-foreground sm:font-semibold">
								Fast
							</h2>

							<p class="max-w-prose text-[13px] leading-relaxed text-muted-foreground sm:text-sm">
								Common operations run on libvips, built to be fast and light on memory.
							</p>
						</article>

						<article
							class="grid gap-1 py-[13px] sm:grid-cols-[minmax(0,3fr)_minmax(0,7fr)] sm:gap-6 sm:py-6"
						>
							<h2 class="text-sm font-medium tracking-tight text-foreground sm:font-semibold">
								Any format
							</h2>

							<p class="max-w-prose text-[13px] leading-relaxed text-muted-foreground sm:text-sm">
								Input 174
								<button
									type="button"
									class="group relative inline cursor-help bg-transparent p-0 align-baseline text-inherit"
									aria-label="Format support details"
								>
									<span class="underline decoration-dashed underline-offset-4">formats</span>
									<span
										role="tooltip"
										class="invisible absolute bottom-full left-0 z-50 mb-2 w-64 rounded-md border border-border bg-popover p-3 text-left text-xs leading-relaxed font-normal text-popover-foreground opacity-0 shadow-lg transition group-focus-within:visible group-focus-within:opacity-100 group-hover:visible group-hover:opacity-100"
									>
										<strong class="mb-1 block text-[13px]">Format support</strong>
										Reads JPEG, PNG, WebP, AVIF, JXL, HEIC, TIFF, GIF, PSD, PDF, SVG, EXR etc. plus 29
										camera RAW coders such as CR2, NEF, ARW and DNG. Writes 72 containers, from WebP and
										JPEG to ICO, TGA and PDF. RAW is read-only.
									</span>
								</button>
								and output 72. Convert between everyday formats like JPEG, PNG, and WebP and rarer ones
								like PSD, HEIC, and camera RAW.
							</p>
						</article>

						<article
							class="grid gap-1 py-[13px] sm:grid-cols-[minmax(0,3fr)_minmax(0,7fr)] sm:gap-6 sm:py-6"
						>
							<h2 class="text-sm font-medium tracking-tight text-foreground sm:font-semibold">
								Web and desktop
							</h2>

							<p class="max-w-prose text-[13px] leading-relaxed text-muted-foreground sm:text-sm">
								The web app processes through WebAssembly and works offline once loaded. The desktop
								app uses native processing for Windows, macOS, and Linux.
							</p>
						</article>
					</section>
					<footer
						class="mt-4 hidden flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted-foreground sm:flex"
						aria-label="Project information"
					>
						{@render footerLinks()}
					</footer>
				</div>
			</div>
		</section>
	</main>
	<footer
		class="relative z-10 mx-auto flex w-full max-w-3xl shrink-0 flex-wrap items-center gap-x-4 gap-y-2 px-6 pb-6 text-xs text-muted-foreground sm:hidden"
		aria-label="Project information"
	>
		{@render footerLinks()}
	</footer>
</div>

<style>
	.hero-bg {
		background-size: cover;
		background-position: center;
		background-image: url('/images/lake-hero.jpg');
		background-image: image-set(
			url('/images/lake-hero-896.avif') type('image/avif') 1x,
			url('/images/lake-hero-1792.avif') type('image/avif') 2x,
			url('/images/lake-hero.jpg') type('image/jpeg') 1x,
			url('/images/lake-hero-1792.jpg') type('image/jpeg') 2x
		);
	}

	.grid-bg {
		position: fixed;
		inset: 0;
		pointer-events: none;
		background-image:
			linear-gradient(
				to right,
				color-mix(in oklch, var(--foreground) 3%, transparent) 1px,
				transparent 1px
			),
			linear-gradient(
				to bottom,
				color-mix(in oklch, var(--foreground) 3%, transparent) 1px,
				transparent 1px
			);
		background-size: 32px 32px;
		mask-image: linear-gradient(to bottom, black 0%, black 76%, transparent 100%);
	}

	.grain-bg {
		position: fixed;
		inset: 0;
		pointer-events: none;
		background-image: url("data:image/svg+xml,%3Csvg viewBox='0 0 200 200' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='4' stitchTiles='stitch'/%3E%3CfeColorMatrix type='saturate' values='0'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E");
		background-size: 180px 180px;
		opacity: 0.35;
		image-rendering: pixelated;
	}

	.card-grain {
		position: absolute;
		inset: 0;
		z-index: 0;
		border-radius: inherit;
		pointer-events: none;
		background-image: url("data:image/svg+xml,%3Csvg viewBox='0 0 200 200' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='4' stitchTiles='stitch'/%3E%3CfeColorMatrix type='saturate' values='0'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E");
		background-size: 180px 180px;
		opacity: 0.2;
		image-rendering: pixelated;
	}

	:global(.dark) .grid-bg {
		background-image:
			linear-gradient(
				to right,
				color-mix(in oklch, var(--foreground) 2.5%, transparent) 1px,
				transparent 1px
			),
			linear-gradient(
				to bottom,
				color-mix(in oklch, var(--foreground) 2.5%, transparent) 1px,
				transparent 1px
			);
	}

	:global(.dark) .grain-bg {
		opacity: 0.12;
	}

	:global(.dark) .card-grain {
		opacity: 0.08;
	}

	@media (width < 40rem) {
		.grid-bg {
			background-position: 24px 0;
		}

		.grain-bg {
			opacity: 0.16;
		}

		:global(.dark) .grain-bg {
			opacity: 0.06;
		}
	}
</style>
