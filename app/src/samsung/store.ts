import { File, Paths } from "expo-file-system";
import type { Raw } from "@/data/raw";

export type Imported = {
	name: string;
	at: number;
	years: Raw[];
};

const VERSION = 1;

let cached: Promise<Imported | null> | null = null;

const listeners = new Set<() => void>();

function stored() {
	return new File(Paths.document, "samsung-health.json");
}

function tell() {
	for (const fn of listeners) {
		fn();
	}
}

async function readStored(): Promise<Imported | null> {
	try {
		const file = stored();

		if (!file.exists) {
			return null;
		}

		const data = JSON.parse(await file.text());

		return data?.version === VERSION ? data.imported : null;
	} catch {
		return null;
	}
}

export function madeOn(data: Imported) {
	const m = /(\d{4})(\d{2})(\d{2})\d{6}$/.exec(data.name);
	const at = m
		? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getTime()
		: data.at;

	return new Date(at).toLocaleDateString("en-GB", {
		day: "numeric",
		month: "short",
		year: "numeric",
	});
}

export function imported() {
	cached ??= readStored();

	return cached;
}

export async function importedYear(year: number) {
	const data = await imported();

	return data?.years.find((raw) => raw.year === year) ?? null;
}

export async function saveImport(data: Imported) {
	await stored().write(JSON.stringify({ version: VERSION, imported: data }));
	cached = Promise.resolve(data);
	tell();
}

export function removeImport() {
	const file = stored();

	if (file.exists) {
		file.delete();
	}

	cached = Promise.resolve(null);
	tell();
}

export function onImport(fn: () => void) {
	listeners.add(fn);

	return () => {
		listeners.delete(fn);
	};
}
