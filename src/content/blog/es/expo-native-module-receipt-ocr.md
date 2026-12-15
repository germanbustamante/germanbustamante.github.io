---
title: "Una API, Dos Motores de OCR: un Módulo de Expo con ML Kit y Vision"
description: "Cómo TicketSplit lee el ticket del restaurante en el propio móvil: una llamada en TypeScript, ML Kit en Kotlin, Vision en Swift y el contrato que hace que la app no note la diferencia."
pubDate: 2026-12-03
hero: "~/assets/heros/ticketsplit_ocr_es.png"
heroAlt: "recognize(uri) pasa por ML Kit en Kotlin en Android o por Vision en Swift en iOS, y los dos devuelven TextLine[]; al lado, la pantalla de revisión de TicketSplit en iOS"
tags: ["React Native", "Expo", "Kotlin", "Swift", "ML Kit", "Vision"]
language: "es"
project: "ticketsplit"
---

# Una API, Dos Motores de OCR: un Módulo de Expo con ML Kit y Vision

[TicketSplit](https://github.com/germanbustamante/ticketsplit) divide la cuenta del restaurante en
la mesa. Su primera pantalla te pide una foto del ticket y, unos segundos después, tienes delante
las líneas que el móvil ha leído, listas para repartir. Casi toda la app es TypeScript, pero ese
paso no: es un pequeño módulo de Expo hecho por mí, con ML Kit en Kotlin en Android y Vision en
Swift en iOS.

Vengo de Android y de Kotlin Multiplatform, así que el lado nativo era la parte conocida. Lo que
quería averiguar era dónde debe ir la frontera entre JavaScript y el código nativo, y cómo evitar
que dos motores distintos filtren sus diferencias a la app. Esto es lo que decidí. Todo lo que
cuento está verificado con Expo SDK 58 y React Native 0.88, en diciembre de 2026.

## Por qué en el móvil

Una API de OCR en la nube habría sido menos código. No la usé por cuatro razones:

- **Privacidad.** Un ticket lleva el restaurante, la hora y a veces un número de tarjeta. La foto no
  sale del móvil, y las notas de privacidad de la app pueden decirlo en una frase.
- **En el bar hay mala cobertura.** La lectura funciona sin conexión. Solo compartir la mesa
  necesita red.
- **Sin coste por ticket.** Los dos motores vienen con el sistema o con la app.
- **Sin secretos.** El repositorio es público, y una app que necesita una API key para funcionar es
  una key que acaba dentro del bundle.

El precio es el tamaño de la app y dos implementaciones que mantener. En Android elegí el modelo
latino de ML Kit incluido en la app (`com.google.mlkit:text-recognition`) en lugar del que Play
Services descarga la primera vez: la app pesa más, pero el primer escaneo no depende de que termine
una descarga en plena mesa.

## Una llamada, un contrato

La app ve una sola función:

```ts
export async function recognize(uri: string): Promise<TextLine[]>;

export interface TextLine {
  text: string;
  x: number; // fracciones (0..1) de la imagen derecha,
  y: number; // origen arriba a la izquierda, en todas las plataformas
  width: number;
  height: number;
}
```

Ese contrato es todo el diseño. Cada plataforma da las posiciones a su manera, y si esas diferencias
cruzaran la frontera, el parser del ticket (TypeScript compartido) tendría que saber con qué motor
está hablando. Así que los dos lados nativos devuelven lo mismo: una entrada por línea de texto,
situada en la imagen *derecha*, normalizada a 0..1 con el origen arriba a la izquierda. Los errores
son los mismos tres códigos en las dos, `ERR_IMAGE_UNREADABLE`, `ERR_RECOGNITION_FAILED` y
`ERR_UNAVAILABLE`, así que la pantalla los trata una sola vez.

![La pantalla de revisión llama a recognize(uri). En Android, Kotlin endereza la foto y ejecuta ML Kit; en iOS, Swift hace lo mismo con ImageIO y Vision. Los dos devuelven TextLine[] en 0..1 con origen arriba a la izquierda, que parseReceipt convierte en líneas para revisar](src/assets/posts/ticketsplit_ocr_boundary_es.svg)

El envoltorio en TypeScript son diez líneas. Quita las líneas vacías y lanza `ERR_UNAVAILABLE`
donde el módulo no está en la build (Expo Go, la web), para que la pantalla de inicio pueda ocultar
el botón de escanear en vez de fallar después de que el usuario elija una foto.

## Android: primero, una imagen derecha

La API de Expo Modules lleva una función asíncrona directamente a una corrutina de Kotlin:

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

(El código real además libera el bitmap y envuelve el fallo de ML Kit en su propio código de error.)

La mayor parte del trabajo está en `UprightBitmap`, no en ML Kit. Las cámaras guardan casi todas las
fotos de lado y solo marcan el giro en el EXIF. Si le pasas a ML Kit los píxeles tal cual, todas las
líneas vuelven giradas y todas las posiciones están mal. Así que el módulo lee primero las
dimensiones, elige un tamaño de muestreo que deja el lado largo en unos 2048 px y después aplica él
mismo el giro del EXIF. ML Kit quiere caracteres de 16 px o más, y un ticket ocupa toda la foto, así
que 2048 px sobran. Una foto de 12 megapíxeles decodificada a tamaño completo es, además, una forma
rápida de quedarte sin memoria en un móvil barato.

Un detalle más: ML Kit puede devolver cajas que se salen un poco de la imagen. Se recortan antes de
normalizar, y una caja que no deja nada dentro de la imagen se descarta.

## iOS: el mismo contrato, otro origen

El lado Swift tiene la misma forma, con Swift concurrency en vez de corrutinas (simplificado):

```swift
AsyncFunction("recognize") { (uri: String) async throws -> [TextLine] in
  guard let image = UprightImage.load(uri) else { throw ImageUnreadableException(uri) }
  return try await TextRecognizer.recognize(image).map(TextLine.init)
}
```

`UprightImage` usa la API de miniaturas de ImageIO, que aplica la orientación del EXIF y limita el
tamaño (4096 px: Vision lee bien la letra de un ticket a ese tamaño, y una foto de 12 MP pasa sin
tocar). `TextRecognizer` lanza un `VNRecognizeTextRequest` en modo `.accurate` con español e inglés.
Dejé activada la corrección de idioma, porque ayuda más con los nombres de los platos de lo que
estropea los precios.

La trampa en iOS es el sistema de coordenadas. Las cajas de Vision ya vienen normalizadas, pero su
origen está *abajo* a la izquierda. Si las conviertes sin cuidado, las filas del ticket salen en
orden inverso. El arreglo es una línea, `y = 1 - maxY`, y tiene su propio test, porque es justo el
tipo de bug que en pantalla parece verosímil.

## Código nativo que se prueba sin la app

Esta es la decisión que repetiría la primera. Vision, ImageIO y la conversión de coordenadas viven en
`ios/Core`, Swift sin UIKit y sin Expo, y un `Package.swift` en la raíz del módulo convierte esa
carpeta en un paquete de Swift. Así, `swift test` ejecuta el reconocedor de iOS en un Mac, contra
las fotos de prueba, sin compilar la app. En CI corre en un runner `macos-15`. Android recibe el
mismo trato con Gradle: el código de coordenadas y las cuentas del muestreo son tests unitarios de
JVM, que se ejecutan con `:receipt-ocr:testDebugUnitTest` en Ubuntu.

Son 14 tests nativos, 7 por plataforma. No parecen muchos, pero cubren las dos partes que cambian
según la plataforma y a las que un test de JavaScript no llega: la imagen que ve el motor y las
coordenadas que devuelve.

## De líneas de texto a líneas del ticket

Una vez que las líneas tienen la forma compartida, el resto es TypeScript, probado con Jest como el
resto de la app. `parseReceipt` agrupa los fragmentos en filas, distingue una cantidad ("2 CAÑAS")
de un importe, encuentra el TOTAL y lo compara con la suma de las líneas. La pantalla de revisión
enseña esa comparación ("Faltan 3,00 € para el TOTAL: ¿se ha quedado alguna línea fuera?" o
"Cuadra con el ticket."), porque el usuario debe corregir una mala lectura antes de que llegue al
reparto.

La precisión se mide, no se supone. `npm run receipts:report` lee cada ticket de
`src/domain/__fixtures__/receipts` y muestra, para cada uno, las líneas encontradas y si el TOTAL
cuadra. Los fixtures son la propia salida del OCR, capturada una vez con Vision, así que los tests
del parser se ejecutan en milisegundos y sin dispositivo.

Los tickets inclinados encontraron el único bug real del parser hasta ahora. Las cajas del OCR son
rectángulos derechos, así que en un ticket fotografiado a 5° el precio a la derecha de una fila
queda por encima o por debajo de su descripción, y acaban en filas distintas. Ahora el parser estima
primero la inclinación de la foto, buscando la pendiente en la que se alinean más fragmentos, y la
corrige antes de agrupar las filas.

## Tickets generados, tickets reales

El conjunto de pruebas tiene 11 tickets, y los 11 se leen perfectos. Son generados a propósito,
para cubrir formatos que sé que existen: la cantidad delante, una columna de precio unitario, el
desglose de IVA, una impresora de 58 mm, nombres de platos partidos en dos líneas, fotos inclinadas
3°, 5° y 8°. Un ticket generado tiene una respuesta exacta, así que un cambio del parser que rompa
uno aparece como un número, no como una sensación.

Los tickets reales, arrugados y fotografiados con la luz cálida de un restaurante, son donde la app
tiene que aguantar, y con los que he probado los lee bien. Los dos motores no leen igual cada
palabra: con la misma foto de prueba, ML Kit lee "TINT0" y "BACALA" donde Vision lee bien los
nombres, pero ninguno falla un importe. Por eso existe la pantalla de revisión: las líneas se
comprueban contra el TOTAL impreso antes de convertirse en una cuenta. Un ticket que algún día haga
fallar al parser se convierte en un fixture, con su arreglo.

## Lo que le diría a otro equipo

- **Diseña el contrato antes que el puente.** El valor del módulo no está en llamar a ML Kit, que son
  tres líneas. Está en que la app no puede saber qué motor ha respondido.
- **Normaliza en el lado nativo.** La orientación, el tamaño y el origen de coordenadas son
  conocimiento de la plataforma. Mantenlos fuera de TypeScript.
- **Escribe el código nativo para que funcione sin la app.** Un paquete de Swift y tests unitarios de
  JVM hacen que la parte específica de cada plataforma sea tan barata de probar como la compartida.
- **Mide la precisión como un número por entrada.** "Lee bien los tickets" no se puede comprobar.
  "11/11 líneas y totales, en estos 11 tickets" sí.
- **No envuelvas código nativo solo porque puedes.** Escribí un módulo porque ninguna librería me
  daba el mismo contrato y el control de la imagen en las dos plataformas. Para una sola llamada son
  unas 150 líneas por plataforma. Expo también ha adelantado una versión 2.0 de la API de Modules,
  con macros en lugar de la DSL. Me quedé con la DSL estable, porque con una llamada por foto, el
  coste de la llamada que mejora es ruido al lado del propio reconocimiento.

El módulo, sus tests y los tickets de prueba están en
[`modules/receipt-ocr`](https://github.com/germanbustamante/ticketsplit/tree/main/modules/receipt-ocr).
