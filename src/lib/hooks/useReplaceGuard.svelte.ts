import { onMount } from 'svelte';

export type PendingAction = { kind: 'replace'; file: File } | { kind: 'close' };

export class ReplaceGuardState {
	/** A file or close-request staged pending confirmation; when set, render ConfirmDialog. */
	pending = $state<PendingAction | null>(null);
	/** Callback to run after a confirmed replace. */
	private _onReplace: ((file: File) => Promise<void>) | null = null;
	/** Callback to run after a confirmed close. */
	private _onClose: (() => void) | null = null;

	constructor(
		private readonly hasUnsavedWork: () => boolean,
		private readonly hasHistory: () => boolean
	) {}

	get hasUnsavedEdits(): boolean {
		return this.hasUnsavedWork();
	}

	private get shouldConfirm(): boolean {
		return this.hasUnsavedEdits || this.hasHistory();
	}

	/**
	 * Request to replace the current image. If dirty, stages the file and
	 * expects the caller to render a ConfirmDialog. Otherwise runs immediately.
	 */
	requestReplace(file: File, onReplace: (file: File) => Promise<void>): void {
		if (this.shouldConfirm) {
			this.cancelPending();
			this.pending = { kind: 'replace', file };
			this._onReplace = onReplace;
		} else {
			void onReplace(file);
		}
	}

	/**
	 * Request to close the current image. If dirty, stages the request and
	 * expects the caller to render a ConfirmDialog. Otherwise runs immediately.
	 */
	requestClose(onClose: () => void): void {
		if (this.shouldConfirm) {
			this.cancelPending();
			this.pending = { kind: 'close' };
			this._onClose = onClose;
		} else {
			onClose();
		}
	}

	/** Confirm a staged action. */
	async confirmPending(): Promise<void> {
		const action = this.pending;
		const replaceCb = this._onReplace;
		const closeCb = this._onClose;
		this.pending = null;
		this._onReplace = null;
		this._onClose = null;
		if (action?.kind === 'replace' && replaceCb) await replaceCb(action.file);
		else if (action?.kind === 'close' && closeCb) closeCb();
	}

	/** Cancel a staged action. */
	cancelPending(): void {
		this.pending = null;
		this._onReplace = null;
		this._onClose = null;
	}
}

/**
 * Installs a global paste listener that routes pasted images through the
 * replace guard for the component lifetime.
 */
export function installClipboardPaste(
	guard: ReplaceGuardState,
	onReplace: (file: File) => Promise<void>
): void {
	async function onPaste(e: ClipboardEvent) {
		if (e.defaultPrevented) return;
		const target = e.target;
		if (
			target instanceof HTMLElement &&
			(target.isContentEditable || target.closest('input, textarea, [contenteditable="true"]'))
		) {
			return;
		}
		const items = e.clipboardData?.items;
		if (!items) return;
		for (const item of items) {
			if (item.type.startsWith('image/')) {
				const file = item.getAsFile();
				if (file) {
					e.preventDefault();
					guard.requestReplace(file, onReplace);
					return;
				}
			}
		}
	}

	onMount(() => {
		window.addEventListener('paste', onPaste);
		return () => {
			window.removeEventListener('paste', onPaste);
		};
	});
}

export function useReplaceGuard(
	hasUnsavedWork: () => boolean,
	hasHistory: () => boolean
): ReplaceGuardState {
	return new ReplaceGuardState(hasUnsavedWork, hasHistory);
}
