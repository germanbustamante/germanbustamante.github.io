---
title: "KMP in Production, React Native End to End: What Changes"
description: "I ship Fuelvo with Kotlin Multiplatform and built TicketSplit in React Native, both on my own. Where each one puts the native boundary, what it shares, and when I'd choose which."
pubDate: 2026-12-09
hero: "~/assets/heros/kmp_and_react_native_en.png"
heroAlt: "Fuelvo shares Kotlin below native Compose and SwiftUI screens; TicketSplit shares React screens above native Kotlin and Swift edges"
tags: ["React Native", "Kotlin Multiplatform", "Expo", "Architecture", "Mobile"]
language: "en"
project: "ticketsplit"
---

# KMP in Production, React Native End to End: What Changes

Most comparisons of Kotlin Multiplatform and React Native are written from one side, or from
neither. I have shipped [Fuelvo](https://fuelvo.app), a fuel-price app on Google Play and the App
Store, with Kotlin Multiplatform and native UIs. This year I also built
[TicketSplit](https://github.com/germanbustamante/ticketsplit), a bill-splitting app, in React
Native with Expo: the app, its own native module, a web page for guests and a NestJS backend. I
built both alone, with the same habits: tickets, ADRs, tests in CI.

I won't repeat the usual table of pros and cons. This is what actually changed in my day-to-day,
and one thing to be clear about first: Fuelvo has real users in both stores, while TicketSplit is
an open-source project with builds for testers on the way. So the React Native half is about building the
whole app, not about years of running it. Versions: Expo SDK 58 with React Native 0.88, and
Kotlin 2.x with Compose and SwiftUI, in December 2026.

## They share opposite halves of the app

This is the difference that explains most of the others.

In Fuelvo, Kotlin Multiplatform shares the *inside*: ViewModels, the domain and an offline-first
data layer. The UI is native on each side, Jetpack Compose on Android and SwiftUI on iOS. I started
on Compose Multiplatform and moved off it, in the first ADR of
[Fuelio](https://github.com/germanbustamante/Fuelio-KMP), the open-source project Fuelvo grew from.
SwiftUI gives iOS screens all of the platform's own behaviour, from accessibility to text
selection, without a layer drawn on top of UIKit. The ADR also writes down the price: every UI
feature is built twice.

In TicketSplit, React Native shares the *outside*: every screen is the same React code on iOS and
Android, and the guests' page is that same code on the web. Native code only appears at the edges,
where the platform does something JavaScript can't: reading the receipt with ML Kit and Vision.
That edge is [a module of about 150 lines per platform](/blog/en/expo-native-module-receipt-ocr/).

So the question "how much code is shared?" has no single answer. In KMP I share the logic and
write each UI twice. In React Native I share the UI and write each platform integration twice.
Which half your app spends its effort on matters more than any percentage.

## What crosses the boundary

In KMP the boundary is a *type system* boundary. Kotlin classes become Objective-C or Swift types,
and the details leak: sealed classes, generics, coroutines and Flows all need a bridge. In Fuelvo
that is SKIE, and I've written about
[a sealed interface that broke deep linking with no compiler error](/blog/en/skie-sealed-subinterface-bug/)
and about [Kotlin's own Swift export](/blog/en/kotlin-swift-export-from-a-production-app/). The
upside is that a ViewModel shared with iOS is a real object with real types on both sides.

In React Native the boundary is a *data* boundary. The Expo Modules API passes records, strings,
numbers and promises; a Kotlin coroutine or a Swift `async` function becomes a `Promise` in
TypeScript. There is less to go wrong, because there is less to cross. The flip side is that
nothing but my own types and tests keeps both native sides returning the same shape. That's why the
OCR module has one contract (lines in 0..1, origin top-left) and a test for each platform's
conversion.

## Sharing with the backend

Fuelvo's backend is Kotlin with Ktor, so in theory the app and the server could share a module. In
TicketSplit I did it in TypeScript, and the result was better than I expected. The server
repository publishes two small packages:

- **`split-core`**: the split itself, in integer cents. The server computes the split it
  broadcasts to the table, and the app computes the same split offline, with the same code.
- **`contract`**: zod schemas for every request, response and real-time event. They validate at
  runtime on the server and in the app, and their TypeScript types break the build of whichever
  side falls behind.

When the contract changed incompatibly, it became `contract-v2.0.0`, and the app moved to it in
its own commit. A KMP shared module gives you the types; zod also gives you the runtime check at
the edge, which matters when one side is a phone that may run an old build for months.

## The web comes almost for free

Friends at the table don't install TicketSplit. They scan a QR and get a web page, and that page
is the same React code as the app, built with Expo Router for the web. In Fuelvo the website is a
separate Astro project. That is right for a marketing site, but it means a second codebase for
anything interactive. Compose Multiplatform for the web
[is still in Beta](https://kotlinlang.org/docs/multiplatform/compose-compatibility-and-versioning.html).

"Almost" is doing some work in that sentence. A page that guests open on a restaurant's Wi-Fi has a
download budget, and an app's dependencies don't care about it. Measuring the bundle showed that
zod's 64 locales were a third of what the guest page shared with the app, and none were used. One
resolver rule in Metro took the page from 514 KB to 474 KB gzipped. With KMP I never had to think
about bundle size. In React Native it's part of the job.

## Tests: fast loop, same pyramid

The pyramid is the same in both projects: many unit tests, fewer integration tests, a handful of
end-to-end flows with Maestro. What changes is the speed of the bottom layer. TicketSplit's 236
Jest tests, screens included with React Native Testing Library, run in about 5 seconds on my Mac,
because everything but the native module runs in Node. Kotlin's common tests are fast too, but
anything that touches iOS runs through the Kotlin/Native compiler and a simulator, and you feel it.

React Native gave me one thing I hadn't expected: tests against the *real* database. The app's
repository runs on real SQLite in Jest, and the server's e2e tests run against a real PostgreSQL in
Testcontainers. Mocks for persistence hide exactly the bugs you care about.

## Builds and releases

On the native side, both look the same to the stores: an AAB and an IPA, signed and uploaded. The
day-to-day is different:

- **KMP:** two native projects, Gradle and Xcode, and an iOS framework built from Kotlin in between.
  Fuelvo's pipeline runs on GitHub Actions to Play's internal track and TestFlight.
- **React Native with Expo:** `ios/` and `android/` are generated (continuous native generation),
  so they never drift from the config. A clean release build of TicketSplit for Android took
  about 8 minutes, and the JavaScript is embedded, so it runs without Metro.
- **Over-the-air updates** are the one release capability React Native has and KMP doesn't: a
  JavaScript fix can reach users without a store review. I don't use them yet in TicketSplit, and
  the store rules on what an update may change are strict, but for a product team it's a real
  advantage.

## What cost me more than I expected

- **The development build is slow to start.** A development build on an emulator downloads its
  JavaScript from Metro before showing anything, about 20 seconds. My Maestro flows were written
  for release builds and failed intermittently until every flow waited for the first screen.
- **Dependencies decide your bundle.** See zod above. In native, a big dependency costs disk
  space. On the web, every guest downloads it.
- **Three languages for one feature.** The receipt module meant Kotlin, Swift and TypeScript for a
  single feature. In KMP, a feature that needs the platform is `expect`/`actual` inside one
  language.
- **The ecosystem moves fast.** React Native 0.89 shipped while I was finishing TicketSplit on
  0.88. Expo makes upgrades mostly mechanical, but there's always a next one.

## When I'd choose which

I'd choose **Kotlin Multiplatform** when:

- The team is native, or the product already has an Android codebase to grow from.
- The UI must feel exactly like each platform, or leans on platform features.
- The logic is the hard part: offline sync, complex state, heavy domain rules.

I'd choose **React Native with Expo** when:

- One small team has to ship iOS, Android and some web.
- The product changes fast and the UI is most of the work.
- Reaching people without an install matters, like a guest at a table.

According to a benchmark by Software Mansion, which builds React Native tooling itself, the
performance gap is smaller than its reputation, and it isn't one-sided:
[on Android, KMP was well ahead on download size and first frame; on iOS, the results were close](https://swmansion.com/blog/we-built-the-same-app-in-kmp-and-react-native-here-s-what-we-found).
JetBrains' own [comparison](https://kotlinlang.org/docs/multiplatform/kotlin-multiplatform-react-native.html)
comes down on the KMP side, which is what you'd expect. Neither answers the question that decided
it for me: which half of the app is the hard half.

## What I took from it

- **Ask what each one shares, not how much.** KMP shares logic, React Native shares UI. Put the
  shared part where your complexity is.
- **The boundary is the architecture.** In both stacks, the best decision was a small, explicit
  contract at the edge between shared and native code.
- **Share with the backend through a runtime-checked contract.** zod in TicketSplit did what I'd
  want from a shared Kotlin module, plus validation at the edge.
- **Seniority carries over.** ADRs, a ticket per change, tests in CI and measuring before
  optimizing worked the same in both stacks. The language changed. The way of working didn't.
