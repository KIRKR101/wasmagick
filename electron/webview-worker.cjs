// Private stdio worker shared by the system-webview host and its native backend.
// Requests are handled concurrently so cancellation can interrupt an active job.
const readline = require('node:readline');
const magick = require('./magick-native.cjs');
const fonts = require('./system-fonts.cjs');

const handlers = {
	'is-native-available': () => magick.isNativeAvailable(),
	'native-version': () => magick.getNativeVersion(),
	'native-versions': () => magick.getNativeVersions(),
	'native-raw-available': () => magick.isNativeRawAvailable(),
	'native-formats': () => magick.listNativeFormats(),
	'process-native': (payload) => magick.processNative(payload),
	'cancel-native': () => magick.cancelNativeProcess(),
	'font-metrics': (payload) => magick.getNativeFontMetrics(payload),
	'fonts-list': () => fonts.listSystemFonts(),
	'fonts-read': (name) => fonts.readSystemFont(name)
};

function decode(value) {
	if (Array.isArray(value)) return value.map(decode);
	if (value && typeof value === 'object') {
		if (typeof value.__wasmagickBytes === 'string') {
			return new Uint8Array(Buffer.from(value.__wasmagickBytes, 'base64'));
		}
		return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, decode(item)]));
	}
	return value;
}

function encode(_key, value) {
	if (value instanceof Uint8Array) {
		return { __wasmagickBytes: Buffer.from(value).toString('base64') };
	}
	return value;
}

const lines = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
lines.on('line', (line) => {
	void (async () => {
		let id = null;
		try {
			const request = JSON.parse(line);
			id = request.id;
			if (!Object.hasOwn(handlers, request.method)) throw new Error('Unknown native operation');
			const result = await handlers[request.method](decode(request.payload));
			process.stdout.write(`${JSON.stringify({ id, result: result ?? null }, encode)}\n`);
		} catch (error) {
			process.stdout.write(`${JSON.stringify({ id, error: String(error?.message || error) })}\n`);
		}
	})();
});
