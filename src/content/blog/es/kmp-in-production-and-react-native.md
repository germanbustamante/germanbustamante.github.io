---
title: "KMP en Producción, React Native de Principio a Fin: Qué Cambia"
description: "Publico Fuelvo con Kotlin Multiplatform y he construido TicketSplit en React Native, los dos yo solo. Dónde pone cada uno la frontera nativa, qué comparte y cuándo elegiría cuál."
pubDate: 2026-12-09
hero: "~/assets/heros/kmp_and_react_native_es.png"
heroAlt: "Fuelvo comparte Kotlin bajo pantallas nativas en Compose y SwiftUI; TicketSplit comparte pantallas de React sobre bordes nativos en Kotlin y Swift"
tags: ["React Native", "Kotlin Multiplatform", "Expo", "Arquitectura", "Mobile"]
language: "es"
project: "ticketsplit"
---

# KMP en Producción, React Native de Principio a Fin: Qué Cambia

La mayoría de las comparativas entre Kotlin Multiplatform y React Native están escritas desde uno
de los dos lados, o desde ninguno. Yo he publicado [Fuelvo](https://fuelvo.app), una app de precios
del combustible en Google Play y la App Store, con Kotlin Multiplatform y UI nativas. Este año
también he construido [TicketSplit](https://github.com/germanbustamante/ticketsplit), una app para
dividir la cuenta, en React Native con Expo: la app, su propio módulo nativo, una web para los
invitados y un backend en NestJS. Las dos las he hecho yo solo, con las mismas costumbres: tickets,
ADRs y tests en CI.

No voy a repetir la tabla habitual de ventajas e inconvenientes. Esto es lo que cambió de verdad en
mi día a día, y antes, una cosa que conviene dejar clara: Fuelvo tiene usuarios reales en las dos
tiendas, mientras que TicketSplit es un proyecto open source con builds para testers en camino. Así que la
mitad de React Native va de construir la app entera, no de años manteniéndola. Versiones: Expo
SDK 58 con React Native 0.88, y Kotlin 2.x con Compose y SwiftUI, en diciembre de 2026.

## Comparten mitades opuestas de la app

Esta es la diferencia que explica casi todas las demás.

En Fuelvo, Kotlin Multiplatform comparte el *interior*: los ViewModels, el dominio y una capa de
datos offline-first. La UI es nativa en cada lado, Jetpack Compose en Android y SwiftUI en iOS.
Empecé con Compose Multiplatform y lo dejé, en el primer ADR de
[Fuelio](https://github.com/germanbustamante/Fuelio-KMP), el proyecto open source del que salió
Fuelvo. SwiftUI da a las pantallas de iOS todo el comportamiento propio de la plataforma, desde la
accesibilidad hasta la selección de texto, sin una capa dibujada encima de UIKit. El ADR también
apunta el precio: cada funcionalidad de UI se hace dos veces.

En TicketSplit, React Native comparte el *exterior*: cada pantalla es el mismo código React en iOS y
en Android, y la página de los invitados es ese mismo código en la web. El código nativo solo
aparece en los bordes, donde la plataforma hace algo que JavaScript no puede: leer el ticket con
ML Kit y Vision. Ese borde es
[un módulo de unas 150 líneas por plataforma](/blog/es/expo-native-module-receipt-ocr/).

Así que la pregunta "¿cuánto código se comparte?" no tiene una única respuesta. En KMP comparto la
lógica y escribo cada UI dos veces. En React Native comparto la UI y escribo dos veces cada
integración con la plataforma. Importa más en qué mitad gasta el esfuerzo tu app que cualquier
porcentaje.

## Qué cruza la frontera

En KMP la frontera es de *tipos*. Las clases de Kotlin se convierten en tipos de Objective-C o de
Swift, y los detalles se escapan: las sealed classes, los genéricos, las corrutinas y los Flows
necesitan un puente. En Fuelvo ese puente es SKIE, y he escrito sobre
[una interfaz sellada que rompió el deep linking sin ningún error de compilación](/blog/es/skie-sealed-subinterface-bug/)
y sobre [la Swift export del propio Kotlin](/blog/es/kotlin-swift-export-from-a-production-app/).
La ventaja es que un ViewModel compartido con iOS es un objeto de verdad, con tipos de verdad en los
dos lados.

En React Native la frontera es de *datos*. La API de Expo Modules pasa records, strings, números y
promesas; una corrutina de Kotlin o una función `async` de Swift se convierte en una `Promise` en
TypeScript. Hay menos cosas que puedan fallar, porque hay menos que cruzar. La otra cara es que
solo mis tipos y mis tests garantizan que los dos lados nativos devuelven la misma forma. Por eso el
módulo de OCR tiene un único contrato (líneas en 0..1, origen arriba a la izquierda) y un test para
la conversión de cada plataforma.

## Compartir con el backend

El backend de Fuelvo es Kotlin con Ktor, así que en teoría la app y el servidor podrían compartir
un módulo. En TicketSplit lo hice en TypeScript, y salió mejor de lo que esperaba. El repositorio
del servidor publica dos paquetes pequeños:

- **`split-core`**: el reparto en sí, en céntimos enteros. El servidor calcula el reparto que envía
  a la mesa, y la app calcula el mismo reparto sin conexión, con el mismo código.
- **`contract`**: esquemas de zod para cada petición, respuesta y evento en tiempo real. Validan en
  tiempo de ejecución en el servidor y en la app, y sus tipos de TypeScript rompen la compilación
  del lado que se quede atrás.

Cuando el contrato cambió de forma incompatible, pasó a `contract-v2.0.0`, y la app se actualizó en
su propio commit. Un módulo compartido de KMP te da los tipos; zod además te da la validación en
tiempo de ejecución en el borde, que importa cuando uno de los lados es un móvil que puede llevar
una build antigua durante meses.

## La web sale casi gratis

Los amigos en la mesa no instalan TicketSplit. Escanean un QR y les sale una web, y esa web es el
mismo código React que la app, compilado con Expo Router para la web. En Fuelvo la web es un
proyecto aparte en Astro. Es lo correcto para una web de producto, pero supone una segunda base de
código para cualquier cosa interactiva. Compose Multiplatform para la web
[sigue en Beta](https://kotlinlang.org/docs/multiplatform/compose-compatibility-and-versioning.html).

Ese "casi" pesa. Una página que los invitados abren con el Wi-Fi del restaurante tiene un
presupuesto de descarga, y a las dependencias de una app eso les da igual. Medir el bundle me
enseñó que los 64 idiomas de zod eran un tercio de lo que la página del invitado compartía con la
app, y no se usaba ninguno. Una regla del resolver de Metro bajó la página de 514 KB a 474 KB
comprimidos. Con KMP nunca había tenido que pensar en el tamaño del bundle. En React Native es
parte del trabajo.

## Tests: un ciclo rápido, la misma pirámide

La pirámide es la misma en los dos proyectos: muchos tests unitarios, menos de integración y unos
pocos flujos de extremo a extremo con Maestro. Lo que cambia es la velocidad de la base. Los 236
tests de Jest de TicketSplit, pantallas incluidas con React Native Testing Library, tardan unos 5
segundos en mi Mac, porque todo salvo el módulo nativo corre en Node. Los tests comunes de Kotlin
también son rápidos, pero todo lo que toca iOS pasa por el compilador de Kotlin/Native y un
simulador, y se nota.

React Native me dio algo que no esperaba: tests contra la base de datos *real*. El repositorio de la
app corre sobre SQLite real en Jest, y los tests e2e del servidor corren contra un PostgreSQL real
en Testcontainers. Los mocks de persistencia esconden justo los bugs que te importan.

## Builds y releases

Por el lado nativo, las dos se ven igual desde las tiendas: un AAB y un IPA, firmados y subidos. El
día a día es distinto:

- **KMP:** dos proyectos nativos, Gradle y Xcode, y un framework de iOS compilado desde Kotlin en
  medio. El pipeline de Fuelvo va en GitHub Actions hasta la pista interna de Play y TestFlight.
- **React Native con Expo:** `ios/` y `android/` se generan (continuous native generation), así que
  nunca se desvían de la configuración. Una build de release limpia de TicketSplit para Android
  tardó unos 8 minutos, y el JavaScript va dentro, así que funciona sin Metro.
- **Las actualizaciones over-the-air** son la única capacidad de release que React Native tiene y
  KMP no: un arreglo en JavaScript puede llegar a los usuarios sin pasar por la revisión de la
  tienda. Todavía no las uso en TicketSplit, y las reglas de las tiendas sobre lo que puede cambiar
  una actualización son estrictas, pero para un equipo de producto es una ventaja real.

## Lo que me costó más de lo esperado

- **La build de desarrollo tarda en arrancar.** Una build de desarrollo en un emulador descarga su
  JavaScript de Metro antes de enseñar nada, unos 20 segundos. Mis flujos de Maestro estaban
  pensados para builds de release y fallaban de vez en cuando, hasta que cada flujo esperó a la
  primera pantalla.
- **Las dependencias deciden tu bundle.** Mira lo de zod más arriba. En nativo, una dependencia
  grande cuesta espacio en disco. En la web, la descarga cada invitado.
- **Tres lenguajes para una sola funcionalidad.** El módulo del ticket supuso Kotlin, Swift y
  TypeScript para una sola funcionalidad. En KMP, algo que necesita la plataforma es
  `expect`/`actual` dentro de un solo lenguaje.
- **El ecosistema va rápido.** React Native 0.89 salió mientras yo terminaba TicketSplit en la 0.88.
  Expo hace que las actualizaciones sean casi mecánicas, pero siempre hay una siguiente.

## Cuándo elegiría cada uno

Elegiría **Kotlin Multiplatform** cuando:

- El equipo es nativo, o el producto ya tiene una base de código Android desde la que crecer.
- La UI tiene que sentirse exactamente como cada plataforma, o se apoya en funciones de la
  plataforma.
- Lo difícil es la lógica: sincronización offline, estado complejo, reglas de dominio pesadas.

Elegiría **React Native con Expo** cuando:

- Un equipo pequeño tiene que sacar iOS, Android y algo de web.
- El producto cambia rápido y la UI es la mayor parte del trabajo.
- Importa llegar a gente sin que instale nada, como un invitado en la mesa.

Según un benchmark de Software Mansion, que hace herramientas para React Native, la diferencia de
rendimiento es menor que su fama, y no va en un solo sentido:
[en Android, KMP sacaba bastante ventaja en tamaño de descarga y primer frame; en iOS, los resultados
fueron parecidos](https://swmansion.com/blog/we-built-the-same-app-in-kmp-and-react-native-here-s-what-we-found).
La [comparativa](https://kotlinlang.org/docs/multiplatform/kotlin-multiplatform-react-native.html)
de JetBrains se inclina hacia KMP, como cabía esperar. Ninguna responde a la pregunta que lo decidió
para mí: cuál es la mitad difícil de la app.

## Lo que me llevo

- **Pregunta qué comparte cada uno, no cuánto.** KMP comparte lógica, React Native comparte UI. Pon
  la parte compartida donde está tu complejidad.
- **La frontera es la arquitectura.** En los dos stacks, la mejor decisión fue un contrato pequeño y
  explícito en el borde entre el código compartido y el nativo.
- **Comparte con el backend mediante un contrato que se valide en tiempo de ejecución.** zod en
  TicketSplit hizo lo que le pediría a un módulo compartido de Kotlin, y además valida en el borde.
- **La seniority se traslada.** Los ADRs, un ticket por cambio, los tests en CI y medir antes de
  optimizar funcionaron igual en los dos stacks. Cambió el lenguaje. La forma de trabajar no.
