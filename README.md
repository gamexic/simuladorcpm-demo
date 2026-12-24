# Simulador para ganar concursos

Demo pública, independiente y con datos ficticios. Compara dos equipos, arma el
mejor grupo de personas para un concurso, mira cuántos grupos distintos podrían
presentarse y reserva a la gente para que no se cruce con otro concurso.
Todos los datos se escribieron desde cero para esta demo: no hay datos de nadie.

Hecha por [Tekapto](https://tekapto.com).

## Ejecutar en local

Requisitos: Python 3 para servir archivos y Node 20+ para las pruebas. La app no
necesita `npm install`, dependencias de terceros ni compilación.

```sh
npm start
```

Abrir [http://127.0.0.1:4173](http://127.0.0.1:4173). También sirve
`python3 -m http.server 4173 --bind 127.0.0.1`. Los módulos y el Web Worker
necesitan HTTP: no abrir el HTML con `file://`.

## Recorrido de prueba

1. Dejar «Concurso Puerto Claro» y «El mejor grupo»: los dos equipos tienen grupos que cumplen.
2. Elegir «Llegar a una meta» y escribir 300. Se propone el grupo de menor puntaje que
   alcanza la meta; el mejor puntaje posible se muestra aparte.
3. Probar con 450: la demo avisa que no se llega y muestra el mejor puntaje disponible.
4. Reservar el grupo de Aurora y cambiar a «Concurso Sierra Azul». Sus fechas se cruzan,
   así que Aurora tiene menos personas libres; Vértice sigue igual.
5. Elegir «Concurso Valle Norte»: la gente reservada para enero y febrero puede volver a
   participar en marzo y abril, pero los proyectos ya usados no vuelven.
6. Deshacer reservas, borrarlas todas y descargar el escenario como JSON.
7. Probar teclado, tema oscuro y ancho de celular. Los mensajes de error aparecen junto
   al campo y los cambios del cálculo se anuncian con un estado accesible.

## Cómo calcula y qué simplifica

- Dos equipos ficticios, 19 personas por equipo y tres concursos ficticios.
- Cada concurso pide una cantidad exacta de personas por cargo.
- Cada persona debe cumplir el cargo, los años mínimos de experiencia y las horas de
  las dos etapas. Quien puede ocupar dos cargos solo ocupa uno en el mismo grupo.
- Puntaje del grupo = suma(puntaje de cada persona × sus horas) / suma(horas).
  Los especialistas son necesarios, pero no entran en ninguna de las dos sumas.
- «El mejor grupo» busca el puntaje más alto. «Llegar a una meta» busca el grupo de
  menor puntaje que todavía llega a la meta; si no hay ninguno, muestra el mejor.
- «Combinaciones posibles» es el producto de las combinaciones por cargo, antes de
  revisar disponibilidad, experiencia y personas repetidas. No son grupos que cumplen
  ni probabilidades. Los especialistas pueden dar varios grupos con el mismo puntaje.
- El motor revisa todas las combinaciones que cumplen del conjunto de ejemplo, sin
  repetir permutaciones dentro de un cargo, y da siempre el mismo resultado, también
  en empates. Corre en un Web Worker, con alternativa en el hilo principal si el
  navegador no admite workers de módulo.
- Una reserva bloquea a las personas en cualquier concurso que tenga alguna etapa
  encimada. Es una aproximación sencilla, sin calendario por día.
- Los proyectos para mostrar son un cupo de ejemplo: cada reserva gasta los que pide
  el concurso. No significa que la experiencia real se gaste.
- Reservar de uno en uno no optimiza todos los concursos a la vez.
- No se modelan reglas reales, documentos, reemplazos de personas, alianzas ni
  propuesta económica. El puntaje no es una probabilidad de ganar ni una evaluación
  real.

## Archivos

- `data.js`: equipos, personas y concursos ficticios, con sus requisitos visibles.
- `engine.js`: revisa todos los grupos posibles, valida reservas y calcula el puntaje.
- `worker.js`: ejecuta el motor fuera del hilo de la interfaz.
- `app.js`: interacción, selector propio, reservas en memoria y descarga del escenario.
- `index.html`, `styles.css`, `favicon.svg`: presentación accesible y adaptable, con
  tema claro y oscuro, movimiento suave y versión sin movimiento.
- `tests/engine.test.js`: pruebas del cálculo y de las restricciones.

## Verificación

```sh
npm test
npm run check
```

Las pruebas incluyen una comprobación pequeña e independiente, el puntaje ponderado,
los especialistas, el conteo sin permutaciones, metas alcanzables e inalcanzables,
etapas encimadas, personas que pueden ocupar dos cargos, proyectos disponibles,
reservas obsoletas y su liberación.

## Publicación

El runtime público son solo estos siete archivos:

```text
index.html
styles.css
app.js
data.js
engine.js
worker.js
favicon.svg
```

Puede servirse desde la raíz o desde una subcarpeta: todas sus importaciones son
relativas. La web de Tekapto lo publica en `/demos/escenarios/` copiando esa lista
exacta, sin marcos de terceros ni iframes. No se publican dependencias ni resultados
de pruebas. Al cambiar la demo, repetir las pruebas y volver a copiar los siete archivos.

## Privacidad

Ver [PRIVACIDAD.md](./PRIVACIDAD.md). La aplicación no pide datos reales, no hace
peticiones de datos, no usa cookies ni analítica y no guarda reservas al recargar.
El alojamiento estático puede guardar sus registros normales de acceso.
