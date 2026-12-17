export type Calendar = {
	months: string[];
	monthStart: number[];
};

const landmarks: [string, number][] = [
	["Marathon to Athens", 40],
	["London to Oxford", 84],
	["London to Birmingham", 163],
	["London to Manchester", 262],
	["London to Paris", 344],
	["London to Edinburgh", 534],
	["London to Zurich", 777],
	["London to Berlin", 932],
	["London to Vienna", 1237],
	["London to Rome", 1434],
	["London to Lisbon", 1585],
	["London to Athens", 2390],
	["London to Moscow", 2500],
	["London to Cairo", 3510],
	["Lisbon to Moscow", 3910],
	["London to Dubai", 5470],
	["London to Delhi", 6710],
	["London to Beijing", 8140],
	["London to Tokyo", 9560],
];

export const sum = (values: number[]) => values.reduce((s, v) => s + v, 0);

export function monthOf(cal: Calendar, i: number) {
	let m = cal.months.length - 1;

	while (m > 0 && i < cal.monthStart[m]) {
		m--;
	}

	return m;
}

export function dayLabel(cal: Calendar, i: number) {
	const m = monthOf(cal, i);

	return `${i - cal.monthStart[m] + 1} ${cal.months[m].slice(0, 3)}`;
}

export function hm(hours: number) {
	const total = Math.round(hours * 60);

	return `${Math.floor(total / 60)}h ${String(total % 60).padStart(2, "0")}m`;
}

export function topPercent(avg: number) {
	const x = (avg * 3) / 4961;
	const p = 100 * Math.exp(-x) * (1 + x + (x * x) / 2);

	return p >= 1
		? Math.ceil(p - 1e-9)
		: Math.max(0.01, Math.ceil(p * 100 - 1e-9) / 100);
}

export function landmark(km: number) {
	const passed = landmarks.filter(([, distance]) => distance <= km);

	return passed.length ? passed[passed.length - 1][0] : "";
}

export function clock(h: number) {
	const m = Math.round((((h % 24) + 24) % 24) * 60) % 1440;

	return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

export function hoursOf(hm: string) {
	const [h, m] = String(hm || "")
		.split(":")
		.map(Number);

	return h + m / 60;
}

export const wholeLitres = (litres: number | undefined) =>
	Math.max(0, Math.round(Number(litres) || 0));

export function sleeperType(bed: number, wake: number) {
	let w = wake;

	while (w <= bed) {
		w += 24;
	}

	const mid = ((bed + w) / 2) % 24;

	return mid < 2.5 ? "Early Bird" : mid < 4 ? "Happy Medium" : "Night Owl";
}
