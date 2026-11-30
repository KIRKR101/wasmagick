import { browser } from '$app/environment';
import { redirect } from '@sveltejs/kit';
import { getOpenEditorOnVisit } from '$lib/settings';

// Handle client-side navigation to the landing page, which does not reload app.html.
export function load() {
	if (browser && !window.wasmagick && getOpenEditorOnVisit()) {
		redirect(307, '/editor');
	}
}
