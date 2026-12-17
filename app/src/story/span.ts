import type { Range, Year } from "./year";

export const LATE = 7;

export function monthAt(data: Year, i: number) {
	let m = data.monthStart.length - 1;

	while (m > 0 && data.monthStart[m] > i) {
		m--;
	}

	return m;
}

export function dateOf(data: Year, i: number) {
	const m = monthAt(data, i);

	return `${i - data.monthStart[m] + 1} ${data.months[m]}`;
}

export function spanOf(data: Year, id: string): Range | undefined {
	return data.spans?.[id];
}

export function sinceOf(data: Year, id: string) {
	const range = spanOf(data, id);

	return range && range.first >= LATE ? dateOf(data, range.first) : "";
}

export function daysOf(data: Year, id: string) {
	const range = spanOf(data, id);

	return range ? range.last - range.first + 1 : 0;
}
