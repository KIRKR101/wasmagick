import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const root = resolve('src-tauri/resources/desktop-runtime');
const staged = existsSync(resolve(root, 'magick-bundle'));

interface WorkerResponse {
	id: number;
	error?: string;
	result: {
		magick: string;
		sharp: string;
		width: number;
		height: number;
		backend: string;
		data: { __wasmagickBytes: string };
	};
}

describe.skipIf(!staged)('webview native worker', () => {
	let child: ReturnType<typeof spawn>;
	let nextId = 0;
	const pending = new Map<number, (value: WorkerResponse) => void>();
	beforeAll(() => {
		child = spawn(process.execPath, [resolve('electron/webview-worker.cjs')], {
			env: { ...process.env, WASMAGICK_BUNDLE_ROOT: root },
			stdio: ['pipe', 'pipe', 'inherit']
		});
		createInterface({ input: child.stdout! }).on('line', (line) => {
			const message = JSON.parse(line) as WorkerResponse;
			pending.get(message.id)?.(message);
			pending.delete(message.id);
		});
	});
	afterAll(() => child.kill());
	function call(method: string, payload?: unknown): Promise<WorkerResponse> {
		const id = ++nextId;
		return new Promise((resolvePromise) => {
			pending.set(id, resolvePromise);
			child.stdin!.write(`${JSON.stringify({ id, method, payload })}\n`);
		});
	}
	it('uses the staged ImageMagick and sharp engines', async () => {
		const response = await call('native-versions');
		expect(response.result.magick).toMatch(/^7\./);
		expect(response.result.sharp).toBeTruthy();
	});
	it('processes binary images and reuses the cached source', async () => {
		const source = readFileSync(resolve('test/fixtures/source/source-100x100.png'));
		const payload = {
			inputName: 'source.png',
			sourceRevision: 123,
			inputData: { __wasmagickBytes: source.toString('base64') },
			args: ['-resize', '20x20'],
			outputExtension: 'png',
			outputFormat: 'PNG'
		};
		const first = await call('process-native', payload);
		expect(first.error).toBeUndefined();
		expect(first.result).toMatchObject({ width: 20, height: 20, backend: 'magick' });
		expect(Buffer.from(first.result.data.__wasmagickBytes, 'base64').subarray(0, 8)).toEqual(
			Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
		);
		const cached = await call('process-native', { ...payload, inputData: undefined });
		expect(cached.result).toMatchObject({ width: 20, height: 20 });
	});
	it('rejects unrecognized operations', async () => {
		expect((await call('not-an-operation')).error).toBe('Unknown native operation');
	});
	it('returns font metrics from the bundled native engine', async () => {
		const font = readFileSync(resolve('static/fonts/Lato-Regular.ttf'));
		const result = await call('font-metrics', {
			text: 'Hello',
			fontSize: 24,
			fontFileName: 'Lato-Regular.ttf',
			fontData: { __wasmagickBytes: font.toString('base64') }
		});
		expect(result.error).toBeUndefined();
		expect(result.result).toMatchObject({
			advanceWidth: expect.any(Number),
			layoutHeight: expect.any(Number)
		});
	});
	it('cancels a native request while it is starting', async () => {
		const source = readFileSync(resolve('test/fixtures/source/source-100x100.png'));
		const processing = call('process-native', {
			inputName: 'source.png',
			inputData: { __wasmagickBytes: source.toString('base64') },
			args: ['-resize', '2000x2000', '-blur', '0x50'],
			outputExtension: 'png',
			outputFormat: 'PNG'
		});
		const cancelled = call('cancel-native');
		expect((await cancelled).error).toBeUndefined();
		expect((await processing).error).toMatch(/cancel/i);
	});
});
