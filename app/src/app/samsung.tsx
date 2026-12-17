import { router } from "expo-router";
import { useEffect, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import Animated from "react-native-reanimated";
import { Brand } from "@/components/Brand";
import { InkButton } from "@/components/InkButton";
import { Paper } from "@/components/Paper";
import { rewindYear } from "@/data/year";
import { pickExport } from "@/samsung/folder";
import { readExport } from "@/samsung/read";
import {
	type Imported,
	imported,
	madeOn,
	onImport,
	removeImport,
	saveImport,
} from "@/samsung/store";
import { ink } from "@/theme/ink";
import { rise } from "@/theme/motion";
import { type } from "@/theme/type";

const steps = [
	"In Samsung Health, open Settings and tap Download personal data.",
	"Come back here and choose the folder it saved, in Download › Samsung Health.",
	"Rewind reads it on this phone and keeps a summary of each year. Nothing is uploaded.",
];

type State =
	| { kind: "idle" }
	| { kind: "reading"; label: string }
	| { kind: "failed"; message: string };

function leave() {
	if (router.canGoBack()) {
		router.back();

		return;
	}

	router.replace("/gather");
}

export default function Samsung() {
	const year = rewindYear();
	const [current, setCurrent] = useState<Imported | null>(null);
	const [state, setState] = useState<State>({ kind: "idle" });
	const reading = state.kind === "reading";

	useEffect(() => {
		const look = () => {
			imported().then(setCurrent);
		};

		look();

		return onImport(look);
	}, []);

	async function choose() {
		setState({ kind: "reading", label: "Opening the folder" });

		try {
			const picked = await pickExport();

			if (!picked) {
				setState({ kind: "idle" });

				return;
			}

			const years = await readExport(picked.source, (label) =>
				setState({ kind: "reading", label: `Reading ${label}` }),
			);

			await saveImport({ name: picked.name, at: Date.now(), years });
			leave();
		} catch (error) {
			setState({
				kind: "failed",
				message: error instanceof Error ? error.message : String(error),
			});
		}
	}

	const first = current?.years[0]?.year;
	const last = current?.years[current.years.length - 1]?.year;

	return (
		<Paper>
			<Brand year={year} />
			<ScrollView
				style={styles.scroll}
				contentContainerStyle={styles.content}
				showsVerticalScrollIndicator={false}
			>
				<Animated.Text entering={rise(100)} style={type.kicker}>
					Samsung Health
				</Animated.Text>
				<Animated.Text
					entering={rise(220)}
					style={[type.headline, styles.headline]}
				>
					Bring in your{"\n"}
					<Text style={type.headlineItalic}>whole history.</Text>
				</Animated.Text>
				<Animated.Text
					entering={rise(340)}
					style={[type.body, styles.lede]}
				>
					Samsung Health only shares data with Health Connect from the
					day you linked them. Its own export has everything.
				</Animated.Text>
				<View style={styles.steps}>
					{steps.map((step, index) => (
						<Animated.View
							key={step}
							entering={rise(460 + index * 90)}
							style={styles.step}
						>
							<Text style={styles.number}>{index + 1}</Text>
							<Text style={styles.stepText}>{step}</Text>
						</Animated.View>
					))}
				</View>
				{current ? (
					<Animated.View entering={rise(0)} style={styles.current}>
						<Text style={type.note}>
							Added your export from {madeOn(current)}
							{first && last
								? `, with data from ${first === last ? first : `${first} to ${last}`}.`
								: "."}
						</Text>
						<InkButton
							label="Remove it"
							variant="line"
							disabled={reading}
							onPress={removeImport}
						/>
					</Animated.View>
				) : null}
			</ScrollView>
			<Animated.View entering={rise(800)} style={styles.foot}>
				{state.kind !== "idle" ? (
					<Text
						style={[
							type.note,
							styles.status,
							state.kind === "failed" && styles.failed,
						]}
					>
						{state.kind === "reading"
							? `${state.label}…`
							: state.message}
					</Text>
				) : null}
				<InkButton
					label={
						current
							? "Choose a newer export"
							: "Choose the export folder"
					}
					busy={reading}
					onPress={choose}
				/>
			</Animated.View>
		</Paper>
	);
}

const styles = StyleSheet.create({
	scroll: {
		flex: 1,
	},
	content: {
		paddingTop: 36,
		paddingBottom: 24,
	},
	headline: {
		marginTop: 14,
	},
	lede: {
		marginTop: 8,
	},
	steps: {
		marginTop: 28,
		gap: 18,
	},
	step: {
		flexDirection: "row",
		gap: 16,
	},
	number: {
		...type.kicker,
		width: 14,
		paddingTop: 5,
		color: ink.black,
	},
	stepText: {
		...type.body,
		flex: 1,
		fontSize: 17,
		lineHeight: 24,
	},
	current: {
		marginTop: 32,
		gap: 14,
	},
	foot: {
		gap: 12,
		paddingTop: 12,
		paddingBottom: 28,
	},
	status: {
		textAlign: "center",
	},
	failed: {
		color: ink.oxblood,
	},
});
