import { health } from "@/health/client";
import { importedYear } from "@/samsung/store";
import type { Year } from "@/story/year";
import { yearFrom } from "./derive";
import { mergeRaw } from "./merge";
import type { Part } from "./raw";

export type YearLoad = {
	full: Promise<Year>;
	done: () => Part[];
	notes: () => Notes;
	listen: (fn: () => void) => () => void;
};

export type Notes = Partial<Record<Part, string>>;

type Load = YearLoad & { settled: boolean };

const loads = new Map<number, Load>();

export function loadYear(year: number, fresh = false): YearLoad {
	const known = loads.get(year);

	if (known && (!fresh || !known.settled)) {
		return known;
	}

	const done: Part[] = [];
	const notes: Notes = {};
	const listeners = new Set<() => void>();
	const tell = () => {
		for (const fn of listeners) {
			fn();
		}
	};
	const full = health
		.read(year, {
			done(part) {
				done.push(part);
				delete notes[part];
				tell();
			},
			progress(part, label) {
				notes[part] = label;
				tell();
			},
		})
		.then(async (raw) => yearFrom(mergeRaw(raw, await importedYear(year))));
	const load: Load = {
		full,
		done: () => [...done],
		notes: () => ({ ...notes }),
		listen(fn) {
			listeners.add(fn);

			return () => listeners.delete(fn);
		},
		settled: false,
	};

	loads.set(year, load);
	full.then(
		() => {
			load.settled = true;
		},
		() => {
			load.settled = true;

			if (loads.get(year) === load) {
				loads.delete(year);
			}
		},
	);

	return load;
}
