import type { ConfigContext, ExpoConfig } from "expo/config";

const writes = [
	"STEPS",
	"DISTANCE",
	"ACTIVE_CALORIES_BURNED",
	"TOTAL_CALORIES_BURNED",
	"SLEEP",
	"EXERCISE",
	"HYDRATION",
	"RESTING_HEART_RATE",
	"HEART_RATE",
].map((type) => `android.permission.health.WRITE_${type}`);

export default ({ config }: ConfigContext): ExpoConfig => {
	const base = config as ExpoConfig;

	if (!process.env.REWIND_SEED) {
		return base;
	}

	return {
		...base,
		android: {
			...base.android,
			permissions: [...(base.android?.permissions ?? []), ...writes],
		},
	};
};
