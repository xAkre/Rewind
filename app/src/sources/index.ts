import { type Href, router } from "expo-router";
import type { Raw, Report } from "@/data/raw";
import { choice, type SourceId } from "@/data/source";
import { health } from "@/health/client";
import type { Scan } from "@/health/types";
import { samsung } from "@/samsung/client";

export type Source = {
	id: SourceId;
	name: string;
	detail: string;
	setup: Href;
	scan: (year: number) => Promise<Scan>;
	read: (year: number, report: Report) => Promise<Raw>;
	empty: {
		body: (year: number) => string;
		label: string;
		act: () => void;
		recheck?: boolean;
	};
	lost: string;
	partial: { note: string; label?: string; next?: Href };
};

export const sources: Source[] = [
	{
		id: "health",
		name: "Health Connect",
		detail: "Android’s shared health data. Works with most fitness apps, from the day each one started sharing.",
		setup: "/connect",
		scan: (year) => health.scan(year),
		read: (year, report) => health.read(year, report),
		empty: {
			body: () =>
				"Health Connect has nothing from this year that Rewind can read. Check which apps write to it, or what you’ve shared.",
			label: "Open Health Connect",
			act: () => health.openSettings(),
			recheck: true,
		},
		lost: "Rewind can’t reach Health Connect right now. Set it up again to carry on.",
		partial: {
			note: "Health Connect only has what each app shared after you connected it. On Samsung Health? Its export goes back further.",
			label: "Use a Samsung Health export",
			next: "/samsung",
		},
	},
	{
		id: "samsung",
		name: "Samsung Health",
		detail: "Reads an export from Samsung Health, with your whole history.",
		setup: "/samsung",
		scan: (year) => samsung.scan(year),
		read: (year, report) => samsung.read(year, report),
		empty: {
			body: (year) =>
				`This Samsung Health export has nothing from ${year} that Rewind can read. A newer export might.`,
			label: "Choose another export",
			act: () => router.replace("/samsung"),
		},
		lost: "Rewind can no longer read the export folder. It may have been moved or deleted. Choose it again to carry on.",
		partial: { note: "That’s as far back as this export goes." },
	},
];

export function sourceOf(id: SourceId) {
	return sources.find((source) => source.id === id) ?? sources[0];
}

export function currentSource() {
	return sourceOf(choice().source);
}
