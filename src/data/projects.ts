import type { ImageMetadata } from "astro";
import fuelioAndroid from "~/assets/projects/fuelio_android_list.png";
import fuelioIos from "~/assets/projects/fuelio_ios_list.png";
import fuelvoAndroid from "~/assets/projects/fuelvo_android_map.png";
import fuelvoIos from "~/assets/projects/fuelvo_ios_list.png";
import ticketsplitAndroid from "~/assets/projects/ticketsplit_android_table.png";
import ticketsplitIos from "~/assets/projects/ticketsplit_ios_table.png";

export interface Project {
  id: string;
  nameKey: string;
  descriptionKey: string;
  highlightsKeys: string[];
  technologies: string[];
  githubUrl?: string;
  liveUrl?: string;
  googlePlayUrl?: string;
  appStoreUrl?: string;
  status: "coming-soon" | "in-development" | "live" | "open-source";
  featured: boolean;
  screenshots?: {
    android: ImageMetadata;
    ios: ImageMetadata;
    alt: string;
  };
}

export const projects: Project[] = [
  {
    id: "fuelvo",
    nameKey: "project.fuelvo.name",
    descriptionKey: "project.fuelvo.description",
    highlightsKeys: [
      "project.fuelvo.highlight1",
      "project.fuelvo.highlight2",
      "project.fuelvo.highlight3",
      "project.fuelvo.highlight4",
      "project.fuelvo.highlight5",
      "project.fuelvo.highlight6",
    ],
    technologies: [
      "Kotlin Multiplatform",
      "Jetpack Compose",
      "SwiftUI",
      "Ktor (client & server)",
      "PostgreSQL",
      "Room",
      "Koin",
      "Firebase Cloud Messaging",
      "GitHub Actions",
      "Maestro",
      "Roborazzi",
      "Astro",
    ],
    liveUrl: "https://fuelvo.app",
    googlePlayUrl:
      "https://play.google.com/store/apps/details?id=com.germandebustamante.fuelvo",
    appStoreUrl: "https://apps.apple.com/es/app/id6818618477",
    status: "live",
    featured: true,
    screenshots: {
      android: fuelvoAndroid,
      ios: fuelvoIos,
      alt: "Fuelvo's price map on Android (Jetpack Compose) and its station list on iOS (SwiftUI)",
    },
  },
  {
    id: "fuelio",
    nameKey: "project.fuelio.name",
    descriptionKey: "project.fuelio.description",
    highlightsKeys: [
      "project.fuelio.highlight1",
      "project.fuelio.highlight2",
      "project.fuelio.highlight3",
      "project.fuelio.highlight4",
      "project.fuelio.highlight5",
      "project.fuelio.highlight6",
      "project.fuelio.highlight7",
    ],
    technologies: [
      "Kotlin Multiplatform",
      "Jetpack Compose",
      "Material Design 3",
      "SwiftUI",
      "Room",
      "Ktor",
      "Koin",
      "DataStore",
      "SKIE",
      "Navigation 3",
      "Coroutines & Flow",
      "Roborazzi",
      "Mokkery",
      "Turbine",
    ],
    githubUrl: "https://github.com/germanbustamante/Fuelio-KMP",
    status: "open-source",
    featured: true,
    screenshots: {
      android: fuelioAndroid,
      ios: fuelioIos,
      alt: "Fuelio's gas station list screen on Android (Jetpack Compose) and iOS (SwiftUI)",
    },
  },
  {
    id: "ticketsplit",
    nameKey: "project.ticketsplit.name",
    descriptionKey: "project.ticketsplit.description",
    highlightsKeys: [
      "project.ticketsplit.highlight1",
      "project.ticketsplit.highlight2",
      "project.ticketsplit.highlight3",
      "project.ticketsplit.highlight4",
      "project.ticketsplit.highlight5",
      "project.ticketsplit.highlight6",
    ],
    technologies: [
      "React Native",
      "Expo",
      "TypeScript",
      "Expo Modules (Kotlin + Swift)",
      "ML Kit",
      "Vision",
      "Expo Router (web)",
      "Zustand",
      "SQLite + Drizzle",
      "NestJS",
      "Socket.IO",
      "PostgreSQL",
      "zod",
      "Jest + RNTL",
      "Maestro",
      "Testcontainers",
    ],
    githubUrl: "https://github.com/germanbustamante/ticketsplit",
    status: "open-source",
    featured: true,
    screenshots: {
      android: ticketsplitAndroid,
      ios: ticketsplitIos,
      alt: "TicketSplit's open table on Android and iOS: the QR guests scan, and what each of them has ticked so far",
    },
  },
  {
    id: "ringtone-manager",
    nameKey: "project.ringtone.name",
    descriptionKey: "project.ringtone.description",
    highlightsKeys: [
      "project.ringtone.highlight1",
      "project.ringtone.highlight2",
      "project.ringtone.highlight3",
      "project.ringtone.highlight4",
      "project.ringtone.highlight5",
      "project.ringtone.highlight6",
    ],
    technologies: [
      "Kotlin",
      "Jetpack Compose",
      "Navigation 3",
      "Koin",
      "Arrow-kt",
      "Room",
      "Media3",
      "Firebase",
      "JUnit 5",
      "MockK",
      "Turbine",
      "Paparazzi",
      "Kover",
      "Detekt",
    ],
    githubUrl: "https://github.com/germanbustamante/Ringtone-Manager",
    status: "open-source",
    featured: true,
  },
  {
    id: "inadraft",
    nameKey: "project.inadraft.name",
    descriptionKey: "project.inadraft.description",
    highlightsKeys: [
      "project.inadraft.highlight1",
      "project.inadraft.highlight2",
      "project.inadraft.highlight3",
      "project.inadraft.highlight4",
    ],
    technologies: ["Kotlin", "Android SDK", "Firebase", "Gradle"],
    githubUrl: "https://github.com/GermanBustamante/InaDraft",
    status: "in-development",
    featured: false,
  },
];
