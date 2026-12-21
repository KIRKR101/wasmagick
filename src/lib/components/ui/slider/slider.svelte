<script lang="ts">
	import { Slider as SliderPrimitive } from 'bits-ui';
	import { cn, type WithoutChildrenOrChild } from '$lib/utils.js';

	let {
		ref = $bindable(null),
		value = $bindable([0]),
		orientation = 'horizontal',
		label,
		class: className,
		...restProps
	}: WithoutChildrenOrChild<SliderPrimitive.RootProps> & { label: string } = $props();

	let pointerInteraction = $state(false);
</script>

<!--
Discriminated Unions + Destructing (required for bindable) do not
get along, so we shut typescript up by casting `value` to `never`.
-->
<SliderPrimitive.Root
	bind:ref
	bind:value={value as never}
	data-slot="slider"
	{orientation}
	onpointerdowncapture={() => (pointerInteraction = true)}
	onkeydowncapture={() => (pointerInteraction = false)}
	onfocusout={() => (pointerInteraction = false)}
	class={cn(
		'group relative flex w-full cursor-pointer touch-none items-center select-none data-disabled:opacity-50 data-vertical:h-full data-vertical:min-h-40 data-vertical:w-auto data-vertical:flex-col',
		className
	)}
	{...restProps}
>
	{#snippet children({ thumbItems })}
		<span
			data-slot="slider-track"
			data-orientation={orientation}
			class={cn(
				'relative grow overflow-hidden bg-foreground/20 data-horizontal:h-1 data-horizontal:w-full data-vertical:h-full data-vertical:w-1'
			)}
		>
			<SliderPrimitive.Range
				data-slot="slider-range"
				class={cn('absolute bg-primary select-none data-horizontal:h-full data-vertical:w-full')}
			/>
		</span>
		{#each thumbItems as thumb (thumb.index)}
			<SliderPrimitive.Thumb
				data-slot="slider-thumb"
				index={thumb.index}
				aria-label={label}
				class={cn(
					'relative block size-2.5 shrink-0 cursor-grab border border-primary bg-background transition-colors select-none group-hover:bg-primary after:absolute after:-inset-3 focus-visible:outline-hidden disabled:pointer-events-none disabled:opacity-50 data-active:cursor-grabbing data-active:bg-primary',
					!pointerInteraction &&
						'focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background'
				)}
			/>
		{/each}
	{/snippet}
</SliderPrimitive.Root>
