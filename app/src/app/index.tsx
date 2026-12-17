import { router } from "expo-router";
import { StyleSheet, Text, View } from "react-native";
import Animated from "react-native-reanimated";
import { Brand } from "@/components/Brand";
import { InkButton } from "@/components/InkButton";
import { Paper } from "@/components/Paper";
import { YearBoard } from "@/components/YearBoard";
import { rewindYear } from "@/data/year";
import { rise } from "@/theme/motion";
import { type } from "@/theme/type";

export default function Welcome() {
	const year = rewindYear();

	return (
		<Paper>
			<Brand year={year} />
			<View style={styles.board}>
				<YearBoard year={year} />
			</View>
			<View style={styles.copy}>
				<Animated.Text entering={rise(150)} style={type.kicker}>
					Your year in review
				</Animated.Text>
				<Animated.Text
					entering={rise(300)}
					style={[type.headline, styles.headline]}
				>
					Let’s rewind{"\n"}
					<Text style={type.headlineItalic}>your {year}.</Text>
				</Animated.Text>
				<Animated.Text
					entering={rise(500)}
					style={[type.body, styles.lede]}
				>
					A short story of your year, told through your steps, sleep,
					heart, water and workouts.
				</Animated.Text>
			</View>
			<Animated.View entering={rise(800)} style={styles.foot}>
				<InkButton
					label="Begin"
					onPress={() => router.push("/source")}
				/>
				<Text style={[type.note, styles.privacy]}>
					Everything stays on this phone.
				</Text>
			</Animated.View>
		</Paper>
	);
}

const styles = StyleSheet.create({
	board: {
		flex: 1,
		paddingTop: 28,
		paddingBottom: 36,
	},
	copy: {
		paddingBottom: 44,
	},
	headline: {
		marginTop: 14,
		fontSize: 52,
		lineHeight: 56,
	},
	lede: {
		marginTop: 20,
		maxWidth: 340,
	},
	foot: {
		gap: 14,
		paddingBottom: 28,
	},
	privacy: {
		textAlign: "center",
	},
});
