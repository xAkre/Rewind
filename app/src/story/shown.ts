import { hoursOf, wholeLitres } from "@/data/figures";
import type { Year } from "./year";

const ENOUGH = { hours: 24, days: 3 };
const MIN_NIGHTS = 7;
const MIN_LITRES = 15;

function steps(data: Year) {
	return data.steps.total > 0 || data.steps.daily.some((v) => v > 0)
		? false
		: "No steps recorded this year.";
}

function heart(data: Year) {
	const h = data.heart;
	const resting = (h?.restingMonthly ?? []).some(
		(v) => v != null && Number.isFinite(v) && v > 0,
	);

	if (!((h?.average ?? 0) > 0) && !resting) {
		return "No heart rate recorded this year.";
	}

	const { hours, seen } = h;

	if (
		hours !== undefined &&
		(hours < ENOUGH.hours || (seen ?? 0) < ENOUGH.days)
	) {
		return "Too few heart readings for a fair picture.";
	}

	return false;
}

function sleep(data: Year) {
	const s = data.sleep;
	const nights = (s?.nightly || []).filter((v) => v > 0).length;

	if (
		!s ||
		!(s.hours > 0) ||
		!nights ||
		!Number.isFinite(hoursOf(s.bedtime)) ||
		!Number.isFinite(hoursOf(s.wake))
	) {
		return "No sleep tracked this year.";
	}

	if (nights < MIN_NIGHTS) {
		return `Only ${nights} ${nights === 1 ? "night" : "nights"} of sleep tracked: too few for a pattern.`;
	}

	return false;
}

function water(data: Year) {
	const litres = wholeLitres(data.water?.litres);

	if (!litres) {
		return "No water logged this year.";
	}

	if (litres < MIN_LITRES) {
		return `Only ${litres} ${litres === 1 ? "litre" : "litres"} of water logged: too little to compare.`;
	}

	return false;
}

function workouts(data: Year) {
	const w = data.workouts;

	return !w?.sessions || !w.top?.length
		? "No workouts recorded this year."
		: false;
}

export const skips = { steps, heart, sleep, water, workouts };

export type Told = keyof typeof skips;

export function shownIn(data: Year) {
	return (id: Told) => !skips[id](data);
}
