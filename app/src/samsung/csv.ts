export type Table = {
	rows: string[][];
	col: (name: string) => number;
};

function quotes(line: string) {
	let count = 0;

	for (
		let at = line.indexOf('"');
		at !== -1;
		at = line.indexOf('"', at + 1)
	) {
		count++;
	}

	return count;
}

function fields(line: string) {
	if (!line.includes('"')) {
		return line.split(",");
	}

	const out: string[] = [];
	let field = "";
	let quoted = false;

	for (let i = 0; i < line.length; i++) {
		const char = line[i];

		if (quoted) {
			if (char === '"' && line[i + 1] === '"') {
				field += '"';
				i++;
			} else if (char === '"') {
				quoted = false;
			} else {
				field += char;
			}

			continue;
		}

		if (char === '"') {
			quoted = true;
		} else if (char === ",") {
			out.push(field);
			field = "";
		} else {
			field += char;
		}
	}

	out.push(field);

	return out;
}

function records(text: string) {
	const lines = text.split(/\r?\n/);
	const out: string[] = [];

	for (let i = 0; i < lines.length; i++) {
		let line = lines[i];

		while (quotes(line) % 2 === 1 && i + 1 < lines.length) {
			i++;
			line += `\n${lines[i]}`;
		}

		if (line) {
			out.push(line);
		}
	}

	return out;
}

export function parseTable(
	text: string,
	keep: (line: string) => boolean = () => true,
): Table {
	const lines = records(text.replace(/^\uFEFF/, ""));
	const header = fields(lines[1] ?? "");
	const rows = lines.slice(2).filter(keep).map(fields);
	const index = new Map<string, number>();

	header.forEach((name, i) => {
		const short = name.slice(name.lastIndexOf(".") + 1);

		if (!index.has(short)) {
			index.set(short, i);
		}
	});

	return { rows, col: (name) => index.get(name) ?? -1 };
}
