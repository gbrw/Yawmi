import { PreferencesRepository, YawmiDatabase } from "./preferences";
import { PrayerRepository } from "./prayer-repository";

import { DevotionRepository } from "./devotion-repository";
import { ActivityRepository } from "./activity-repository";
import { ReviewRepository } from "./review-repository";

export const database = new YawmiDatabase();
export const preferencesRepository = new PreferencesRepository(database);
export const prayers = new PrayerRepository(database);

export const devotion = new DevotionRepository(database);

export const activities = new ActivityRepository(database);

export const reviews = new ReviewRepository(database);
