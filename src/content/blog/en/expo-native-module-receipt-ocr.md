---
title: "One API, Two OCR Engines: an Expo Module with ML Kit and Vision"
description: "How TicketSplit reads a restaurant receipt on the phone: one TypeScript call, ML Kit in Kotlin, Vision in Swift, and the contract that makes both engines look the same to the app."
pubDate: 2026-12-03
hero: "~/assets/heros/ticketsplit_ocr_en.png"
heroAlt: "recognize(uri) goes to ML Kit in Kotlin on Android or Vision in Swift on iOS, and both return TextLine[]; beside it, TicketSplit's review screen on iOS"
tags: ["React Native", "Expo", "Kotlin", "Swift", "ML Kit", "Vision"]
language: "en"
project: "ticketsplit"
---

# One API, Two OCR Engines: an Expo Module with ML Kit and Vision

[TicketSplit](https://github.com/germanbustamante/ticketsplit) splits a restaurant bill at the
table. Its first screen asks for a photo of the receipt, and a few seconds later you are looking at
the lines the phone read from it, ready to share out. Almost everything in the app is TypeScript,
but that step isn't: it is a small Expo module of my own, with ML Kit in Kotlin on Android and
Vision in Swift on iOS.

I come from Android and Kotlin Multiplatform, so the native side was the familiar part. What I
wanted to find out was where the line between JavaScript and native code should sit, and how to
keep two different engines from leaking their differences into the app. This is what I settled on.
Everything below is verified with Expo SDK 58 and React Native 0.88, in December 2026.

## Why on the phone

A cloud OCR API would have been less code. I didn't use one, for four reasons:

- **Privacy.** A receipt has the restaurant, the time and sometimes a card number on it. The photo
  never leaves the phone, and the app's privacy notes can say so in one sentence.
- **The bar has bad signal.** Reading works offline. Only sharing the table needs the network.
- **No cost per receipt.** Both engines ship with the OS or the app.
- **No secret.** The repository is public, and an app that needs an API key to work is a key that
  ends up in the bundle.

The price is app size and two implementations to maintain. On Android I chose ML Kit's bundled
Latin model (`com.google.mlkit:text-recognition`) instead of the one Play Services downloads on
first use: a bigger app, but the first scan doesn't depend on a download finishing at the table.

## One call, one contract

The app sees a single function:

```ts
export async function recognize(uri: string): Promise<TextLine[]>;

export interface TextLine {
  text: string;
  x: number; // fractions (0..1) of the upright image,
  y: number; // origin top-left, on every platform
  width: number;
  height: number;
}
```

That contract is the whole design. Each platform reports positions its own way, and if those
differences crossed the boundary, the receipt parser (shared TypeScript) would need to know which
engine it was talking to. So both native sides return the same thing: one entry per text line,
positioned in the *upright* image, normalized to 0..1 with the origin at the top left. Errors are
the same three codes on both, `ERR_IMAGE_UNREADABLE`, `ERR_RECOGNITION_FAILED` and
`ERR_UNAVAILABLE`, so the screen handles them once.

![The review screen calls recognize(uri). On Android, Kotlin decodes the photo upright and runs ML Kit; on iOS, Swift does the same with ImageIO and Vision. Both return TextLine[] in 0..1 with a top-left origin, which parseReceipt turns into lines to review](src/assets/posts/ticketsplit_ocr_boundary_en.svg)

The TypeScript wrapper is ten lines. It trims empty lines and throws `ERR_UNAVAILABLE` where the
module isn't in the build (Expo Go, the web), so the home screen can hide the scan button instead
of failing after the user picks a photo.

## Android: an upright bitmap first

The Expo Modules API maps an async function straight onto a Kotlin coroutine:

```kotlin
AsyncFunction("recognize") Coroutine { uri: String ->
  val bitmap = withContext(Dispatchers.IO) { UprightBitmap.load(context, uri) }
    ?: throw ImageUnreadableException(uri)
  val text = recognizer.process(InputImage.fromBitmap(bitmap, 0)).await()
  text.textBlocks.flatMap { it.lines }.mapNotNull { line ->
    val box = line.boundingBox ?: return@mapNotNull null
    NormalizedFrame.of(box.left, box.top, box.right, box.bottom, bitmap.width, bitmap.height)
      ?.let { TextLine.of(line.text, it) }
  }
}
```

(The real code also recycles the bitmap and wraps ML Kit's failure in its own error code.)

Most of the work is in `UprightBitmap`, not in ML Kit. Cameras store most photos sideways and only
flag the rotation in EXIF. If you hand ML Kit the raw pixels, every line comes back rotated and
every position is wrong. So the module decodes the bounds first, picks a sample size that brings
the long side down to about 2048 px, and then applies the EXIF rotation itself. ML Kit wants
characters of 16 px or more, and a receipt fills the photo, so 2048 px is plenty. A 12-megapixel
photo decoded at full size is also a fast way to run out of memory on a cheap phone.

One more detail: ML Kit can report boxes slightly outside the image. They are clipped before
normalizing, and a box with nothing left inside the image is dropped.

## iOS: the same contract, a different origin

The Swift side has the same shape, with Swift concurrency instead of coroutines (simplified):

```swift
AsyncFunction("recognize") { (uri: String) async throws -> [TextLine] in
  guard let image = UprightImage.load(uri) else { throw ImageUnreadableException(uri) }
  return try await TextRecognizer.recognize(image).map(TextLine.init)
}
```

`UprightImage` uses ImageIO's thumbnail API, which applies the EXIF orientation and caps the size
(4096 px: Vision reads receipt print well at that size, and a 12 MP photo passes untouched).
`TextRecognizer` runs a `VNRecognizeTextRequest` in `.accurate` mode with Spanish and English. I
left language correction on, since it helps the dish names more than it hurts the prices.

The trap on iOS is the coordinate system. Vision's bounding boxes are already normalized, but their
origin is at the *bottom* left. Convert them carelessly and every row of the receipt comes out in
reverse order. The fix is one line, `y = 1 - maxY`, and it has a test of its own, because it is
exactly the kind of bug that looks plausible on screen.

## Native code you can test without the app

This is the decision I'd make again first. Vision, ImageIO and the coordinate conversion live in
`ios/Core`, plain Swift with no UIKit and no Expo, and a `Package.swift` at the module's root turns
that folder into a Swift package. So `swift test` runs the iOS recognizer on a Mac, against the
fixture photos, without building the app. In CI it runs on a `macos-15` runner. Android gets the
same treatment through Gradle: the coordinate code and the downsampling maths are JVM unit tests,
run with `:receipt-ocr:testDebugUnitTest` on Ubuntu.

That's 14 native tests, 7 per platform. It doesn't sound like many, but they cover the two parts
that differ per platform and that a JavaScript test can't reach: the image the engine sees, and the
coordinates it reports.

## From text lines to receipt lines

Once the lines are in the shared shape, the rest is TypeScript, tested with Jest like the rest of
the app. `parseReceipt` groups the fragments into rows, tells a quantity ("2 CAÑAS") from an amount,
finds the TOTAL and compares it with the sum of the lines. The review screen shows that comparison
("3,00 € short of the TOTAL: was a line left out?" or "Matches the receipt."), because the user
should fix a misread before it reaches the split.

The accuracy is measured rather than assumed. `npm run receipts:report` reads every receipt in
`src/domain/__fixtures__/receipts` and prints, for each one, the lines found and whether the TOTAL
matched. The fixtures are the OCR output itself, captured once with Vision, so the parser's tests
run in milliseconds without a device.

The tilted fixtures found the only real parser bug so far. OCR boxes are upright rectangles, so on
a receipt photographed at 5° the price at the right of a row sits above or below its description,
and they end up in different rows. The parser now estimates the photo's tilt first, by searching
for the slope along which the most fragments line up, and takes it out before grouping rows.

## Generated fixtures, real receipts

The test set has 11 receipts, and all 11 are read perfectly. They are generated on purpose, to
cover layouts I know exist: the quantity first, a unit-price column, a tax breakdown, a 58 mm
printer, wrapped dish names, photos tilted 3°, 5° and 8°. A generated receipt has an exact answer,
so a parser change that breaks one shows up as a number, not as a feeling.

Real receipts, crumpled and photographed under a restaurant's warm light, are where the app has to
hold up, and with the ones I've tried it reads them correctly. The two engines don't read every
word the same: on the same fixture photo, ML Kit reads "TINT0" and "BACALA" where Vision reads the
names right, but neither gets an amount wrong. That's why the review screen exists: the lines are
checked against the printed TOTAL before they become a bill. A receipt that ever trips the parser
becomes a fixture, with its fix.

## What I'd tell another team

- **Design the contract before the bridge.** The value of the module isn't calling ML Kit, which is
  three lines. It's that the app can't tell which engine answered.
- **Normalize on the native side.** Orientation, size and coordinate origin are platform knowledge.
  Keep them out of TypeScript.
- **Write the native code so it runs without the app.** A Swift package and JVM unit tests make the
  platform-specific part as cheap to test as the shared part.
- **Measure accuracy as a number per input.** "It reads receipts well" isn't something you can
  check. "11/11 lines and totals, on these 11 receipts" is.
- **Don't wrap native just because you can.** I wrote a module because no existing library gave me
  the same contract and control over the image on both platforms. For a single call it is about
  150 lines per platform. Expo has also previewed a 2.0 of the Modules API, with macros instead of
  the DSL. I stayed on the stable DSL, because with one call per photo, the call overhead it
  improves is noise next to the recognition itself.

The module, its tests and the receipt fixtures are in
[`modules/receipt-ocr`](https://github.com/germanbustamante/ticketsplit/tree/main/modules/receipt-ocr).
