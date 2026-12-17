---
title: "Lo Que Sostiene una App React Native: Céntimos, Versiones y Tests Reales"
description: "Seis prácticas que mantuvieron bien los números de TicketSplit en cada móvil de la mesa, cada una con el bug que evita: céntimos enteros, una verdad con versión, bases de datos reales y decisiones escritas."
pubDate: 2026-12-15
hero: "~/assets/heros/react_native_practices_es.png"
heroAlt: "La mesa de TicketSplit en Android, la página del invitado en la web y la mesa en iOS, junto a las prácticas del post: céntimos enteros, estado versionado, bordes validados, Testcontainers y ADRs"
tags: ["React Native", "Arquitectura", "Testing", "TypeScript", "Buenas prácticas"]
language: "es"
project: "ticketsplit"
---

# Lo Que Sostiene una App React Native: Céntimos, Versiones y Tests Reales

En una mesa que usa [TicketSplit](https://github.com/germanbustamante/ticketsplit), el móvil de
quien paga dice que Ana debe 20,75 €. El móvil de Ana dice lo mismo, en una web que abrió desde un
QR, y el de Luis dice 10,65 €, justo lo que quien paga ve junto a su nombre. Si alguno dijera un
céntimo menos, nadie volvería a fiarse de la app. Ese número tiene que estar bien en cada pantalla y
en cada momento, mientras tres personas tocan a la vez con el Wi-Fi del restaurante.

Las listas de "buenas prácticas" casi nunca dicen qué bug evita cada una, así que este post sí lo
hace. Estas son las seis que más trabajo hicieron en TicketSplit, una app de React Native y Expo con
un backend en NestJS, cada una ligada a algo que, sin ella, habría salido mal. Verificado con Expo
SDK 58 y React Native 0.88, en diciembre de 2026.

## 1. El dinero va en céntimos enteros, y los céntimos siempre suman

Divide 10,00 € entre tres en coma flotante y te sale 3,3333…, que redondea a 3,33 € cada uno:
9,99 €, falta un céntimo. Si redondeas hacia arriba, la mesa paga 10,02 €. Las dos cosas son bugs
que un usuario encuentra la primera semana.

En TicketSplit todos los importes son un número entero de céntimos, desde el momento en que se lee
el ticket. El reparto usa el método del mayor resto: cada uno recibe la parte entera de lo que le
toca, y los céntimos que sobran van uno a uno a las fracciones más grandes. Diez euros entre tres
personas son 3,34 €, 3,33 € y 3,33 €, que siempre suman 1000 céntimos:

```ts
export function allocate(total: Cents, weights: readonly number[]): Cents[] {
  const weightSum = weights.reduce((a, b) => a + b, 0);
  const exact = weights.map((w) => (total * w) / weightSum);
  const parts = exact.map(Math.floor);
  let remainder = total - parts.reduce((a, b) => a + b, 0);
  // The leftover cents go to the largest fractions; ties to the earliest person.
  // …
}
```

(Simplificado: la versión real también trata los totales negativos y valida la entrada.)

La misma función reparte una línea entre quienes la compartieron, según sus partes, y reparte la
propina en proporción al subtotal de cada uno. Vive en `split-core`, un paquete pequeño que instalan
tanto la app como el servidor, con 28 tests propios. Hay una sola implementación de "quién debe
qué", así que el móvil y el servidor no pueden discrepar en un céntimo.

## 2. Una sola verdad para una mesa compartida, con versión

Cuando varios móviles cambian la misma mesa a la vez, el diseño obvio es que cada móvil aplique el
cambio en local y envíe un diff. También es la forma de acabar con dos móviles que enseñan totales
distintos después de reconectarse.

TicketSplit hace lo contrario ([ADR 0007](https://github.com/germanbustamante/ticketsplit-server/blob/main/docs/adr/0007-live-claims-over-socket-io.md)):

- Marcar una línea es una petición al servidor, y el servidor la aplica en una transacción que
  bloquea la fila de la mesa.
- Después de cada cambio, el servidor envía la **mesa entera**, con el reparto incluido y calculado
  con `split-core`. Una mesa son como mucho 200 líneas y 30 personas, unos pocos kilobytes, así que
  enviarla entera sale barato. Un móvil que se reconecta recibe la mesa actual al conectarse, y no
  hay ningún diff que aplicar mal.
- Cada envío lleva una **versión** que crece de uno en uno bajo ese bloqueo. Dos envíos pueden llegar
  desordenados, y el cliente se queda con el más nuevo:

```ts
case 'updated':
  if (state.view && event.view.version <= state.view.version) return state;
  return { ...state, view: event.view };
```

Esa línea es la diferencia entre una mesa que acaba estando bien y una que a veces vuelve atrás en
el tiempo. Es un reducer puro, así que sus tests no necesitan un socket.

## 3. Valida en cada borde

La app, el servidor y la página del invitado comparten un contrato: esquemas de zod para cada
petición, respuesta y evento en tiempo real, publicados como un paquete con versiones semánticas.
Validan en tiempo de ejecución en los dos lados, porque un móvil puede llevar una build antigua
durante meses, y sus tipos de TypeScript rompen la compilación del lado que se quede atrás.

Los bordes que dan al exterior son igual de explícitos:

- El código de una mesa son 128 bits aleatorios en base64url, 22 caracteres: cabe en un QR y no se
  puede adivinar.
- El token de cada persona son 256 bits aleatorios, y el servidor solo guarda su SHA-256, así que una
  fuga de la base de datos no permite hacerse pasar por un invitado.
- Los eventos en tiempo real tienen un límite por conexión, no por IP, porque toda la mesa comparte
  la IP del restaurante.

Nada de esto es exclusivo de React Native. Lo que aporta React Native es que los mismos esquemas
corren en la app, en el navegador y en el servidor, sin generar código entre medias.

## 4. Prueba contra lo real

Los mocks de persistencia son donde se esconden los bugs: el mock acepta una consulta que la base de
datos rechazaría, o devuelve las filas en un orden en que SQLite no lo haría. Así que TicketSplit no
hace mocks de sus bases de datos:

- **El repositorio de la app** corre en Jest sobre [sql.js](https://sql.js.org), SQLite compilado a
  WebAssembly, con las migraciones reales de Drizzle aplicadas a una base de datos nueva en cada
  test. El SQL que se prueba es el SQL que ejecuta el móvil.
- **Los tests e2e del servidor** corren contra un PostgreSQL real en Testcontainers, en cada pull
  request. Conectan clientes de Socket.IO de verdad y comprueban las peticiones, los envíos y los
  límites.
- **Las pantallas** se prueban con React Native Testing Library, y la pantalla de revisión del ticket
  guarda su cuenta a través del repositorio real, sobre ese mismo SQLite.
- **Cuatro flujos de Maestro** manejan la app de verdad. Dos corren en CI en un emulador Android,
  contra una build de release.

En total son unos 400 tests entre los dos repositorios, y los 236 tests de Jest de la app tardan unos
5 segundos. Los tests rápidos que usan la base de datos real son los que sigues ejecutando.

## 5. Haz que un arreglo falle a la vista cuando se rompa su supuesto

Algunos arreglos dependen de algo que no controlas. Esos son los que se rompen en silencio un año
después.

La página del invitado descargaba los 64 idiomas de zod, un tercio del código que compartía con la
app, y la app no usaba ninguno. El arreglo es una regla del resolver de Metro que cambia el índice de
idiomas de zod por un archivo que solo exporta el inglés, y bajó la página de 514 KB a 474 KB
comprimidos. Depende de que zod importe sus idiomas desde una ruta exacta. Así que hay un test que lee
los archivos de zod y falla si ese import cambia algún día. Una actualización no puede deshacer el
arreglo sin hacer ruido: el test le dice a quien actualiza qué tiene que mirar.

La misma idea vale para los flujos de extremo a extremo:

- **Un arranque lento que parecía inestabilidad.** Una build de desarrollo tarda unos 20 segundos en
  enseñar su primera pantalla en un emulador, y los flujos fallaban de vez en cuando. Ahora todos
  abren la app con un mismo paso compartido que espera hasta 60 segundos a la pantalla de inicio, con
  un comentario que explica por qué.
- **Un flujo que se deja fuera a propósito.** El flujo de escanear el ticket pasa en local en las
  dos plataformas, pero no está en CI, porque el selector de fotos de un emulador recién arrancado
  no muestra la foto a tiempo. El workflow y el roadmap lo dicen, para que nadie confunda el hueco
  con cobertura.

## 6. Escribe la decisión

TicketSplit tiene 8 ADRs entre sus dos repositorios. Cubren:

- un backend solo para la mesa compartida
- un ticket, una rama y una pull request por cambio
- el código compartido como paquetes, y después dos repositorios
- cómo está hecho el servidor
- las sesiones de mesa y el contrato de la API
- las peticiones en directo por Socket.IO
- la que cambió el rumbo del proyecto: builds para testers, no publicarla en las tiendas

Un segundo análisis del mercado encontró la funcionalidad principal ya publicada por otros, así que
la app tendrá builds para testers en su lugar, y el roadmap apunta las cifras que reabrirían la decisión.

Cada cambio es un ticket con su rama, y el cuerpo de cada commit dice el *porqué*, no el qué. Las
reglas del repositorio exigen que el lint, los tipos y los tests de la app pasen antes de que nada
llegue a `main`. Nada de esto es burocracia en un proyecto de una sola persona. Es lo que me permite
volver al cabo de dos meses, o enseñar el código en una entrevista, y que cada "¿por qué está así?"
tenga su respuesta junto al código.

## Lo que me llevo a la siguiente app

- **Elige la representación que hace imposible el bug.** Céntimos enteros y un reparto que siempre
  suma valen más que cualquier cantidad de redondeo cuidadoso.
- **Que un solo lado sea el dueño de la verdad, y ponle versión.** Un estado completo y un número de
  versión son más simples y más seguros que los diffs, mientras el estado sea pequeño.
- **Valida donde entran los datos, con el mismo esquema en todas partes.** El contrato es el test de
  integración más barato que vas a escribir.
- **Prueba contra bases de datos reales.** SQLite en WebAssembly y Postgres en un contenedor
  arrancan en segundos.
- **Protege cada apaño con un test que conozca su supuesto.** Así una actualización no puede
  deshacer tu arreglo sin que alguien se entere.
- **Escribe las decisiones, también las que dicen que no.** Son las que más tiempo ahorran después.
