# Mi entrenamiento · Vista del alumno (canotaje)

Sitio estático (HTML + CSS + JavaScript, sin compilar). Se sube tal cual a Netlify.

## Estructura de carpetas

```
canotaje-alumno/
├── index.html        Pantallas: inicio de sesión y panel del alumno
├── netlify.toml      Configuración de Netlify (carpeta raíz + cabeceras de seguridad)
├── manifest.webmanifest, sw.js   App instalable (PWA)
├── supabase/schema.sql   Tablas y reglas de seguridad (RLS) de la base de datos
├── icons/            Ícono de la app (PNG y SVG)
├── README.md
├── css/
│   └── styles.css    Estilos (paleta de agua, responsivo)
└── js/
    ├── config.js     URL y clave pública de Supabase
    ├── api-supabase.js  Habla con la base de datos real
    ├── backend.js    Conecta la app con api-supabase.js (y muestra errores claros)
    ├── library.js    Biblioteca de 1.776 entrenamientos (planilla ENTTOS) para el panel del entrenador
    ├── garmin.js     Lector de archivos .fit, .tcx y .gpx exportados de Garmin Connect
    └── app.js        Interfaz: login, calendario, tareas, cambio de contraseña
```

## Biblioteca de entrenamientos

El panel del entrenador tiene el botón **Cargar desde la biblioteca**: filtra por tipo (R1 a R7, R3F, R5F, gimnasio, resistencia general) y por porcentaje de carga, busca por texto y agrega la sesión elegida al día seleccionado del alumno con un toque. El entrenador puede sumar sesiones propias con **Nueva sesión en la biblioteca** (se ven en el filtro **Propias** y se pueden quitar). Los datos base están en `js/library.js` (una lista de objetos `{t, p, d, km, h}`), que se puede reemplazar o ampliar.

## Semana en miniatura

En el panel del entrenador, arriba del calendario, hay una tira con los 7 días de la semana del día seleccionado (con las sesiones de cada día y un resumen de sesiones, horas y tipos). La misma tira aparece fija arriba de la biblioteca y se actualiza cada vez que se agrega una sesión.

## Volumen y fases

La pestaña **Volumen y fases** del panel del entrenador muestra, para el alumno elegido, 24 semanas de volumen (horas o kilómetros) en un gráfico con escala. Cada barra va del color de su fase: acumulación, transición, realización o competencia. Se toca una semana, se elige la fase y se puede aplicar a varias semanas seguidas. Los kilómetros salen de las sesiones cargadas desde la biblioteca o con el campo "Kilómetros" del formulario. Las fases se guardan con `phasesOf` y `setPhases` (ver la tabla de funciones).

## Ritmos de trabajo

La pestaña **Ritmos** (del entrenador, editable; del alumno, solo lectura) muestra para cada ritmo (R1, R2, R3, R3F, R3+, R4, R5, R6, R7 de 500 m y de 1000 m) el pulso, las paladas por minuto y la velocidad, para kayak varón, kayak dama y canoa. Los valores iniciales están en `supabase/schema.sql` (tabla `ritmos`); el entrenador los edita desde el panel y se guardan con `setRitmos`.

## Actividades de Garmin

El alumno sube desde la pestaña **Actividades** el archivo de su entrenamiento (`.fit`, `.tcx` o `.gpx`, exportado de Garmin Connect). `js/garmin.js` lo lee en el navegador y guarda solo un resumen: deporte, fecha, duración, distancia, velocidad media, pulso medio y máximo, cadencia (paladas por minuto en canotaje) y una curva reducida de pulso y velocidad. El archivo original no se guarda. El entrenador lo ve en su pestaña **Actividades**, junto a lo que tenía planificado ese día.

**Esto no es una conexión automática con Garmin.** La sincronización automática usa la API de Garmin Connect (Activity API), que requiere solicitar acceso al programa de desarrolladores de Garmin, un servidor propio con OAuth y recepción de avisos (webhooks). No se puede hacer solo con archivos estáticos en Netlify. Cuando exista el servidor real, la función `addActivity` pasaría a recibir las actividades desde ese servidor.

## Cómo publicarlo en Netlify

**Opción rápida:** entrá a https://app.netlify.com/drop y arrastrá la carpeta `canotaje-alumno` completa.

**Opción con Git:** subí la carpeta a un repositorio, en Netlify elegí "Add new site → Import from Git", y dejá en blanco el comando de build y `.` como carpeta de publicación (ya está en `netlify.toml`).

Para probarlo en tu computadora: `npx serve canotaje-alumno` (no lo abras con doble clic: algunas funciones del navegador necesitan `http://`).

## Cuentas y roles

Hay un único inicio de sesión. Según la cuenta se abre:

- **Entrenador (administrador):** panel con alumnos, calendario, volumen y fases, ritmos, actividades, comidas y reseñas.
- **Alumno, Plan Estándar:** entrenamiento (calendario y tareas), ritmos y actividades.
- **Alumno, Plan Premium:** lo del Plan Estándar más el **plan de alimentación** (desayuno, pre-entrenamiento, merienda y cena), que el entrenador carga y el alumno marca como hecho.

El entrenador cambia el plan de cada alumno desde su panel. Quien se registra desde el inicio de sesión entra siempre como alumno de Plan Estándar.

**Registro con aprobación:** la primera cuenta que se registra queda como entrenador; las demás quedan pendientes y no pueden entrar hasta que el entrenador las aprueba desde el panel ("Solicitudes de acceso"). El inicio de sesión es con correo y contraseña. No hay cuentas ni contraseñas de prueba en el código.

## Semanas archivadas

Cuando el entrenador carga una semana actual o futura, las semanas ya realizadas dejan de verse para el alumno (calendario, recordatorios y comidas). No se borran: el entrenador las sigue viendo y editando. Si todavía no cargó una semana nueva, el alumno sigue viendo la última. La regla está en las políticas `sessions_select` y `meals_select` de `supabase/schema.sql`, así que la aplica la base de datos y no el navegador.

## App instalable (PWA)

El sitio incluye `manifest.webmanifest`, `sw.js` e `icons/`. En el celular, el botón **Descargar la app** del panel del alumno instala la app en la pantalla de inicio (en iPhone muestra los pasos: Compartir → Agregar a pantalla de inicio). Requiere HTTPS, que Netlify ya da.

## Reseñas

Cada alumno puede dejar una reseña (1 a 5 estrellas y un comentario) con el botón **Opinar**. Solo las ve el entrenador, en su pestaña **Reseñas**.

## Base de datos real (Supabase)

Los datos se comparten entre dispositivos y el entrenador ve en vivo lo que cargan los alumnos. Para configurarlo seguí **LEEME-CONFIGURACION.md**. Sin configurar `js/config.js` la app muestra un aviso y no guarda nada.

## Funciones de la API (`js/api-supabase.js`)

Estas son las funciones que usa `app.js`. Los permisos reales los aplica la base de datos (reglas RLS de `supabase/schema.sql`): ocultar un botón en el navegador no protege nada, por eso cada regla está en el servidor. La columna "Endpoint sugerido" es solo una referencia histórica.

| Función | Endpoint sugerido | Respuesta |
|---|---|---|
| `login({username,email,password})` | `POST /api/login` | `{username,name}` y cookie de sesión `HttpOnly` |
| `me()` | `GET /api/me` | `{username,name}` o `null` |
| `logout()` | `POST /api/logout` | — |
| `changePassword({current,next})` | `POST /api/password` | — |
| `sessions(from,to)` | `GET /api/sessions?from=&to=` | `[{id,date,type,title,detail,minutes}]` |
| `tasks()` | `GET /api/tasks` | `[{id,title,due,status,own}]` |
| `setTaskStatus(id,status)` | `PATCH /api/tasks/:id` | — |
| `addTask({title,due})` / `removeTask(id)` | `POST` / `DELETE /api/tasks` | tarea creada |
| `register({username,name,email,password})` | `POST /api/register` | `{username,name,role:"alumno"}` y sesión iniciada |
| `ritmos()` | `GET /api/ritmos` | `{ R1: {kv,kd,c,vkv,vkd,vc,p}, ... }` (cualquier usuario con sesión) |
| `setRitmos(obj)` | `PUT /api/admin/ritmos` | — (solo rol entrenador) |
| `myActivities()` / `addActivity(resumen)` / `removeActivity(id)` | `/api/activities` | resumen de actividad (el servidor debe validar el archivo) |
| `activitiesOf(user)` | `GET /api/admin/students/:user/activities` | solo rol entrenador |
| `libCustom()` / `addLibItem(item)` / `removeLibItem(id)` | `/api/admin/library` | sesión propia `{id,t,p,d,h,km,own}` (solo rol entrenador) |
| `mealsMine(from,to)` / `setMealDone(date,slot,done)` | `/api/meals` | solo Plan Premium; el servidor debe verificar el plan |
| `mealsOf(user,from,to)` / `setMeals(user,entries)` / `setPlan(user,plan)` | `/api/admin/students/:user/...` | solo entrenador |
| `myReview()` / `saveReview({rating,text})` / `reviews()` | `/api/review`, `/api/admin/reviews` | `reviews()` solo entrenador |
| `students()` | `GET /api/admin/students` | `[{username,name,email}]` (solo rol entrenador) |
| `createStudent({username,name,email,password})` / `deleteStudent(username)` | `POST` / `DELETE /api/admin/students` | — |
| `sessionsOf(user,from,to)` / `addSession(user,data)` / `removeSession(user,id)` | `/api/admin/students/:user/sessions` | sesión creada |
| `phasesOf(user)` / `setPhases(user,mondays,phase)` | `/api/admin/students/:user/phases` | `{ "AAAA-MM-DD (lunes)": "acumulacion" \| "transicion" \| "realizacion" \| "competencia" }` |
| `tasksOf(user)` / `addTaskFor(user,data)` / `removeTaskFor(user,id)` | `/api/admin/students/:user/tasks` | tarea creada |

**El rol se debe verificar en el servidor en cada llamada `/api/admin/*`.** Ocultar botones en el navegador no protege nada.

Los errores deben lanzar un `Error` con la propiedad `userMessage` (texto para mostrar al alumno). Cuando conectes el servidor real: guardá las contraseñas con hash en el servidor (bcrypt o argon2), usá cookies de sesión `HttpOnly`, y limitá los intentos de ingreso del lado del servidor. El servidor debe devolver a cada alumno **solo sus propios** datos.

## Privacidad

Esta vista no tiene ninguna pantalla ni dato de peso, altura, material, objetivos privados ni métricas. Esa información solo debe existir en la vista del entrenador, y el servidor no debe enviarla en las respuestas del alumno.

## Valores de `type` y `status`

- Tipo de entrenamiento: `agua`, `gimnasio`, `carrera`.
- Estado de tarea: `pendiente`, `proceso`, `completado`.

## Seguridad (resumen)

- **Base de datos:** cada tabla tiene reglas RLS. El alumno solo ve y modifica lo suyo; rol y plan nunca los define el navegador; las comidas Premium se bloquean en el servidor; los alumnos dados de baja pierden el acceso.
- **Registro con aprobación:** una cuenta nueva no ve ni puede guardar nada hasta que el entrenador la activa (lo controla la base de datos, no el navegador). No existe ninguna función pública que permita averiguar qué usuarios existen.
- **Navegador:** la interfaz se arma sin `innerHTML` (el texto de los alumnos nunca se ejecuta como código) y `netlify.toml` agrega una política CSP que solo permite cargar scripts del propio sitio y de jsdelivr (Supabase), y conectarse solo a tu proyecto de Supabase.
- **Archivos de Garmin:** se leen en el navegador con límite de 15 MB y de 100.000 puntos, en tiempo lineal, y se rechazan los archivos mal formados.
- **Si cambiás la URL de Supabase** en `js/config.js`, actualizá también esa URL en la línea `Content-Security-Policy` de `netlify.toml`, o el navegador bloqueará la conexión.
- **Pendiente opcional:** el script de Supabase se carga desde jsdelivr con la versión fija 2.93.0. Para no depender de ese servicio (y que la app abra sin internet), descargalo a `js/vendor/supabase.js`, cambiá la etiqueta `<script>` de `index.html`, agregalo a `SHELL` en `sw.js` y quitá `https://cdn.jsdelivr.net` del CSP.
