<script lang="ts">
	import { altModifier, shortcutModifier } from '$lib/shortcuts';
	import X from 'phosphor-svelte/lib/X';

	let { open = $bindable(false) } = $props<{ open?: boolean }>();

	const isDesktop = typeof window !== 'undefined' && window.wasmagick != null;

	const shortcuts = [
		{
			category: 'General',
			items: [
				...(isDesktop ? [{ keys: [shortcutModifier, 'O'], description: 'Open Image' }] : []),
				{ keys: [shortcutModifier, 'Enter'], description: 'Process Image' },
				{ keys: ['Escape'], description: 'Cancel Processing' },
				{ keys: [shortcutModifier, 'S'], description: 'Export Result' },
				{ keys: [shortcutModifier, 'Z'], description: 'Undo' },
				{ keys: [shortcutModifier, 'Shift', 'Z'], description: 'Redo' },
				{ keys: [shortcutModifier, 'Y'], description: 'Redo (alternative)' },
				...(isDesktop ? [{ keys: [shortcutModifier, 'W'], description: 'Close Image' }] : []),
				{ keys: ['V'], description: 'Open File Picker (upload)' },
				{ keys: [shortcutModifier, 'Shift', '/'], description: 'Show Shortcuts' }
			]
		},
		{
			category: 'Sections',
			items: [
				{ keys: [altModifier, '1'], description: 'Geometry' },
				{ keys: [altModifier, '2'], description: 'Color' },
				{ keys: [altModifier, '3'], description: 'Filters' },
				{ keys: [altModifier, '4'], description: 'Annotate' },
				{ keys: [altModifier, '5'], description: 'Export' },
				{ keys: [altModifier, '6'], description: 'Presets' },
				{ keys: [altModifier, '7'], description: 'History' }
			]
		},
		{
			category: 'Viewport',
			items: [
				{ keys: [shortcutModifier, '0'], description: 'Fit to Screen' },
				{ keys: [shortcutModifier, '='], description: 'Zoom In' },
				{ keys: [shortcutModifier, '-'], description: 'Zoom Out' },
				{ keys: ['Scroll'], description: 'Zoom In/Out' },
				{ keys: ['Drag'], description: 'Pan Image' },
				{ keys: ['Double-click'], description: 'Toggle Fit / 100%' },
				{ keys: ['B'], description: 'Toggle Split Compare' },
				{ keys: ['Space'], description: 'Hold to Compare (Before/After)' }
			]
		},
		{
			category: 'Clipboard',
			items: [{ keys: [shortcutModifier, 'V'], description: 'Paste Image from Clipboard' }]
		}
	];

	let previousActiveElement: HTMLElement | null = null;

	$effect(() => {
		if (open) {
			previousActiveElement = document.activeElement as HTMLElement;
			document.body.style.overflow = 'hidden';
		} else {
			document.body.style.overflow = '';
			previousActiveElement?.focus();
		}
	});

	function handleOverlayClick(e: MouseEvent) {
		if (e.target === e.currentTarget) open = false;
	}

	function handleOverlayKeydown(e: KeyboardEvent) {
		if (e.key === 'Escape') {
			open = false;
			return;
		}
		if (e.key === 'Tab') {
			const focusable = (e.currentTarget as HTMLElement).querySelectorAll(
				'button, [href], [tabindex]:not([tabindex="-1"])'
			);
			const first = focusable[0] as HTMLElement;
			const last = focusable[focusable.length - 1] as HTMLElement;
			if (e.shiftKey && document.activeElement === first) {
				e.preventDefault();
				last?.focus();
			} else if (!e.shiftKey && document.activeElement === last) {
				e.preventDefault();
				first?.focus();
			}
		}
	}
</script>

{#if open}
	<!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
	<div
		class="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-3 backdrop-blur-[2px] sm:p-6"
		onclick={handleOverlayClick}
		onkeydown={handleOverlayKeydown}
		role="dialog"
		aria-modal="true"
		aria-labelledby="shortcuts-title"
		tabindex="-1"
	>
		<!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
		<div
			class="relative w-full max-w-lg animate-in border border-divider bg-chrome p-4 shadow-2xl fade-in-0 zoom-in-95 sm:p-5"
			tabindex="-1"
		>
			<div class="mb-5 flex items-center gap-2 border-b border-divider pb-3">
				<h2
					id="shortcuts-title"
					class="font-mono text-xs tracking-wider text-muted-foreground uppercase"
				>
					Keyboard Shortcuts
				</h2>
			</div>

			<div class="editor-scroll max-h-[60vh] space-y-6 overflow-y-auto pr-4">
				{#each shortcuts as section}
					<div class="space-y-3">
						<h3
							class="font-mono text-[11px] font-semibold tracking-wider text-muted-foreground uppercase"
						>
							/{section.category}
						</h3>
						<div class="space-y-2">
							{#each section.items as shortcut}
								<div class="flex items-center justify-between font-mono text-[11px]">
									<span class="text-muted-foreground">{shortcut.description}</span>
									<div class="flex items-center gap-1">
										{#each shortcut.keys as key, kindex}
											<kbd
												class="border border-divider px-2 py-0.5 font-mono text-[11px] text-foreground"
											>
												{key}
											</kbd>
											{#if kindex < shortcut.keys.length - 1}
												<span class="text-xs text-muted-foreground">+</span>
											{/if}
										{/each}
									</div>
								</div>
							{/each}
						</div>
					</div>
				{/each}
			</div>

			<button
				class="absolute top-3 right-3 flex size-6 cursor-pointer items-center justify-center font-mono text-[11px] text-muted-foreground/40 transition-colors duration-75 hover:text-foreground focus:outline-none"
				onclick={() => (open = false)}
				aria-label="Close shortcuts dialog"
			>
				<X class="size-3.5" />
			</button>
		</div>
	</div>
{/if}
