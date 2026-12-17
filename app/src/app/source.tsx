import { router } from "expo-router";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import Animated from "react-native-reanimated";
import { Brand } from "@/components/Brand";
import { Paper } from "@/components/Paper";
import { choice, choose } from "@/data/source";
import { rewindYear } from "@/data/year";
import { families } from "@/theme/fonts";
import { ink, line } from "@/theme/ink";
import { rise } from "@/theme/motion";
import { type } from "@/theme/type";

const options = [
	{
		id: "health",
		name: "Health Connect",
		detail: "Android’s shared health data. Works with most fitness apps, from the day each one started sharing.",
	},
	{
		id: "samsung",
		name: "Samsung Health",
		detail: "Reads an export from Samsung Health, with your whole history.",
	},
] as const;

async function pick(id: (typeof options)[number]["id"]) {
	if (id === "samsung") {
		router.push("/samsung");

		return;
	}

	await choose({ ...choice(), source: "health" });
	router.push("/connect");
}

export default function Source() {
	const year = rewindYear();

	return (
		<Paper>
			<Brand year={year} />
			<ScrollView
				style={styles.scroll}
				contentContainerStyle={styles.content}
				showsVerticalScrollIndicator={false}
			>
				<Animated.Text entering={rise(100)} style={type.kicker}>
					Before we start
				</Animated.Text>
				<Animated.Text
					entering={rise(220)}
					style={[type.headline, styles.headline]}
				>
					Where should{"\n"}
					<Text style={type.headlineItalic}>Rewind read from?</Text>
				</Animated.Text>
				<View style={styles.list}>
					{options.map((option, index) => (
						<Animated.View
							key={option.id}
							entering={rise(360 + index * 90)}
						>
							<Pressable
								onPress={() => pick(option.id)}
								style={({ pressed }) => [
									styles.option,
									pressed && styles.pressed,
								]}
							>
								<View style={styles.top}>
									<Text style={styles.name}>
										{option.name}
									</Text>
									<Text style={styles.arrow}>→</Text>
								</View>
								<Text style={styles.detail}>
									{option.detail}
								</Text>
							</Pressable>
						</Animated.View>
					))}
				</View>
			</ScrollView>
			<Animated.View entering={rise(700)} style={styles.foot}>
				<Text style={[type.note, styles.privacy]}>
					Either way, everything stays on this phone.
				</Text>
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
	list: {
		marginTop: 28,
		borderTopWidth: StyleSheet.hairlineWidth,
		borderTopColor: line,
	},
	option: {
		paddingVertical: 20,
		gap: 6,
		borderBottomWidth: StyleSheet.hairlineWidth,
		borderBottomColor: line,
	},
	pressed: {
		opacity: 0.55,
	},
	top: {
		flexDirection: "row",
		alignItems: "baseline",
	},
	name: {
		fontFamily: families.display,
		fontWeight: "500",
		fontSize: 26,
		letterSpacing: -0.4,
		color: ink.black,
	},
	arrow: {
		marginLeft: "auto",
		fontFamily: families.text,
		fontSize: 22,
		color: ink.black,
	},
	detail: {
		...type.body,
		fontSize: 16,
		lineHeight: 22,
		paddingRight: 32,
	},
	foot: {
		paddingTop: 12,
		paddingBottom: 28,
	},
	privacy: {
		textAlign: "center",
	},
});
