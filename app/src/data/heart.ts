export type Sample = { time: number; bpm: number };

export type Hour = { start: number; average: number; max: number; min: number };

export const NEAR = 20 * 60_000;
export const HOUR = 3_600_000;
const AGREE = 12;
const CHECKS = 8;

export function timeAverage(hours: Hour[]) {
	if (!hours.length) {
		return 0;
	}

	return (
		hours.reduce((total, hour) => total + hour.average, 0) / hours.length
	);
}

function backed(samples: Sample[], index: number) {
	const sample = samples[index];
	let near = 0;

	for (const step of [-1, 1]) {
		for (
			let i = index + step;
			i >= 0 &&
			i < samples.length &&
			Math.abs(samples[i].time - sample.time) <= NEAR;
			i += step
		) {
			if (samples[i].time === sample.time) {
				continue;
			}

			near++;

			if (Math.abs(samples[i].bpm - sample.bpm) <= AGREE) {
				return true;
			}
		}
	}

	return near === 0;
}

export function trusted(
	samples: Sample[],
	from: number,
	to: number,
	highest: boolean,
) {
	const sorted = [...samples].sort((a, b) => a.time - b.time);
	const order = sorted
		.map((_, i) => i)
		.filter((i) => sorted[i].time >= from && sorted[i].time < to)
		.sort((a, b) =>
			highest
				? sorted[b].bpm - sorted[a].bpm
				: sorted[a].bpm - sorted[b].bpm,
		);

	for (const i of order) {
		if (backed(sorted, i)) {
			return sorted[i];
		}
	}

	return null;
}

export async function bestOf(
	hours: Hour[],
	highest: boolean,
	near: (hour: Hour) => Promise<Sample[]>,
) {
	const value = (hour: Hour) => (highest ? hour.max : hour.min);
	const beats = (a: number, b: number) => (highest ? a > b : a < b);
	const order = [...hours].sort((a, b) =>
		highest ? b.max - a.max : a.min - b.min,
	);
	let best: Sample | null = null;

	for (const hour of order.slice(0, CHECKS)) {
		if (best && !beats(value(hour), best.bpm)) {
			break;
		}

		const samples = await near(hour).catch(() => []);
		const found = trusted(samples, hour.start, hour.start + HOUR, highest);

		if (found && (!best || beats(found.bpm, best.bpm))) {
			best = found;
		}
	}

	if (best || !order.length) {
		return best;
	}

	return { time: order[0].start, bpm: value(order[0]) };
}
