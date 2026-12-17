import { health } from "@/health/client";
import { samsung } from "@/samsung/client";
import type { Year } from "@/story/year";
import { yearFrom } from "./derive";
import type { Part } from "./raw";
import { choice, type SourceId } from "./source";

export type YearLoad = {
	full: Promise<Year>;
	done: () => Part[];
	notes: () => Notes;
	listen: (fn: () => void) => () => void;
};

export type Notes = Partial<Record<Part, string>>;

type Load = YearLoad & { settled: boolean };

const loads = new Map<string, Load>();

export function readerOf(source: SourceId) {
	return source === "samsung" ? samsung : health;
}

export function loadYear(year: number, fresh = false): YearLoad {
	const source = choice().source;
	const key = `${source}:${year}`;
	const known = loads.get(key);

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
	const full = readerOf(source)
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
		.then(yearFrom);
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

	loads.set(key, load);
	full.then(
		() => {
			load.settled = true;
		},
		() => {
			load.settled = true;

			if (loads.get(key) === load) {
				loads.delete(key);
			}
		},
	);

	return load;
}
