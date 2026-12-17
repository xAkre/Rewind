import { Directory, File } from "expo-file-system";
import type { Folder } from "@/data/source";
import type { Source } from "./read";

const START =
	"content://com.android.externalstorage.documents/document/primary%3ADownload%2FSamsung%20Health";

const TREE = /^(content:\/\/[^/]+\/tree\/([^/]+))(?:\/document\/([^/]+))?$/;

type Entry = Directory | File;

function childUri(uri: string, path: string) {
	const m = TREE.exec(uri.replace(/\/$/, ""));

	if (!m) {
		return null;
	}

	const id = decodeURIComponent(m[3] ?? m[2]);

	return `${m[1]}/document/${encodeURIComponent(`${id}/${path}`)}`;
}

function matches(file: File, name: string) {
	return (
		file.name.startsWith(`${name}.`) &&
		/^\d+\.csv$/.test(file.name.slice(name.length + 1))
	);
}

function cancelled(error: unknown) {
	const code = (error as { code?: unknown })?.code;
	const message = error instanceof Error ? error.message : String(error);

	return String(code).includes("CANCEL") || /cancel/i.test(message);
}

function exportIn(directory: Directory) {
	const entries = directory.list();
	const tables = entries.filter(
		(entry): entry is File =>
			entry instanceof File && entry.name.endsWith(".csv"),
	);

	if (tables.length) {
		return { directory, tables };
	}

	const inner = entries
		.filter(
			(entry): entry is Directory =>
				entry instanceof Directory &&
				entry.name.startsWith("samsunghealth_"),
		)
		.sort((a, b) => a.name.localeCompare(b.name))
		.pop();

	if (!inner) {
		return { directory, tables };
	}

	return {
		directory: inner,
		tables: inner
			.list()
			.filter(
				(entry): entry is File =>
					entry instanceof File && entry.name.endsWith(".csv"),
			),
	};
}

function sourceOf(directory: Directory, tables: File[]): Source {
	const listings = new Map<string, Entry[]>();
	const listed = (dir: Directory) => {
		let entries = listings.get(dir.uri);

		if (!entries) {
			entries = dir.list();
			listings.set(dir.uri, entries);
		}

		return entries;
	};
	const walk = (path: string[]) => {
		let current: Entry = directory;

		for (const name of path) {
			if (!(current instanceof Directory)) {
				return null;
			}

			const next: Entry | undefined = listed(current).find(
				(entry) => entry.name === name,
			);

			if (!next) {
				return null;
			}

			current = next;
		}

		return current instanceof File ? current : null;
	};

	return {
		async table(name) {
			const file = tables.find((entry) => matches(entry, name));

			return file ? file.text() : null;
		},

		async json(folder, file) {
			const path = ["jsons", folder, file[0], file];
			const uri = childUri(directory.uri, path.join("/"));
			const direct = uri ? new File(uri) : null;
			const target = direct?.exists ? direct : walk(path);

			return target ? JSON.parse(await target.text()) : null;
		},
	};
}

export function openExport(folder: Folder) {
	const found = exportIn(new Directory(folder.uri));

	return {
		has: (name: string) =>
			found.tables.some((entry) => matches(entry, name)),
		source: sourceOf(found.directory, found.tables),
	};
}

export async function pickExport(): Promise<Folder | null> {
	let directory: Directory;

	try {
		directory = await Directory.pickDirectoryAsync(START);
	} catch (error) {
		if (cancelled(error)) {
			return null;
		}

		throw error;
	}

	const found = exportIn(directory);

	if (!found.tables.some((entry) => entry.name.startsWith("com.samsung."))) {
		throw new Error(
			"That folder isn’t a Samsung Health export. Choose the one Samsung Health saved, in Download › Samsung Health.",
		);
	}

	return { uri: directory.uri, name: found.directory.name };
}
