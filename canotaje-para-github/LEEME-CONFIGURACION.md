# Cómo conectar la base de datos (para ver los datos en tiempo real)

La app guarda los datos en una base de datos real (Supabase), así que lo que cargue un alumno lo ves vos al instante, y viceversa. Un sitio solo con archivos en Netlify no puede hacer esto: sin base de datos, cada celular vería datos distintos y todo sería público.

Usamos **Supabase** (base de datos + cuentas de usuario + actualización en vivo). Tiene plan gratuito. El sitio sigue en Netlify, solo como página estática.

## Parte 1 · Crear la base de datos (unos 10 minutos)

1. Entrá a https://supabase.com, creá una cuenta y tocá **New project**.
   - Name: `canotaje`. Plan: **Free**.
   - Database Password: inventá una larga y **guardala** (no la vas a usar en la app).
   - Region: **South America (São Paulo)**, la más cercana.
2. Cuando termine de crearse, abrí **SQL Editor → New query**, pegá **todo** el contenido de `supabase/schema.sql` y tocá **Run**. Tiene que decir *Success*. (Se puede volver a ejecutar sin problema.)
3. Abrí **Authentication → Sign In / Providers → Email**.
   - Para empezar a probar, **desactivá "Confirm email"**. Si lo dejás activado, cada persona que se registre tiene que abrir un correo de confirmación, y el servicio de correo gratuito de Supabase envía muy pocos por hora. Para uso real, configurá un correo propio (SMTP) en **Authentication → Emails → SMTP Settings**.
4. Copiá dos datos. El más fácil: arriba en el proyecto tocá el botón **Connect**; ahí figuran:
   - **Project URL** (algo como `https://abcdefgh.supabase.co`).
   - La **Publishable key** (empieza con `sb_publishable_`).
   Si no la ves, andá a **Project Settings → API Keys**: si no hay ninguna publishable, tocá **Create new API Keys** y copiala. (Supabase está reemplazando la clave vieja `anon` por la `publishable`; las dos sirven.)
5. Abrí `js/config.js` y pegalos entre las comillas:

```js
window.APP_CONFIG = {
  supabaseUrl: "https://TU-PROYECTO.supabase.co",
  supabaseAnonKey: "sb_publishable_TU-CLAVE"
};
```

> La clave **publishable** (o la vieja `anon`) es pública por diseño: la seguridad la dan las reglas del paso 2. **Nunca pegues una clave `secret` ni `service_role`** en ningún archivo del sitio.

## Parte 2 · Publicar en Netlify

1. Entrá a https://app.netlify.com/drop y arrastrá la carpeta completa (con `config.js` ya completado).
2. En Supabase, **Authentication → URL Configuration**: poné como *Site URL* la dirección que te dio Netlify.

## Parte 3 · Crear tu cuenta de entrenador

1. Abrí tu sitio y, en la pantalla de inicio, tocá **Crear una**. Registrate con el usuario `entrenador` (o el que quieras), tu correo y una contraseña fuerte.
2. En Supabase → **SQL Editor**, ejecutá (cambiá el usuario si elegiste otro):

```sql
update public.profiles set role = 'entrenador' where username = 'entrenador';
```

3. Cerrá sesión y volvé a entrar: ahora ves el panel del entrenador.
4. **Definí el código de invitación** (sin él nadie más puede registrarse). En el **SQL Editor** ejecutá, cambiando el texto por un código largo (12 caracteres o más, mínimo 8) que solo les des a tus alumnos:

```sql
insert into public.app_settings (key, value) values ('invite_code', 'PONÉ-ACÁ-TU-CÓDIGO')
on conflict (key) do update set value = excluded.value;
```

   Para cambiarlo, ejecutá lo mismo con otro código. Para cerrar el registro: `delete from public.app_settings where key = 'invite_code';`.
5. En Supabase → **Authentication → Sign In / Providers → Email**, subí **Minimum password length** a 8 o más.

## Parte 4 · Probar que todo se ve en vivo

1. Desde otro celular o computadora, registrá un alumno con **Crear una** (te va a pedir el código de invitación).
2. En tu panel debería aparecer en pocos segundos (arriba dice **● En vivo**). Si el tiempo real no funciona, la app igual se actualiza sola cada 20 segundos.
3. Cargale un entrenamiento: el alumno lo ve sin recargar.
4. Para pasarlo a Premium, usá el selector **Plan del alumno**.

Los alumnos **se crean solos** con "Crear una". Vos los administrás: plan, entrenamientos, comidas, y **Dar de baja** (deja de poder entrar y desaparece de tu lista; sus datos se conservan). Para borrar del todo una cuenta: Supabase → Authentication → Users.

Si ya tenías el proyecto de Supabase armado con una versión anterior, volvé a ejecutar el `schema.sql` actual (se puede repetir sin problema): agrega el código de invitación y refuerza la seguridad.

---

## Que Netlify no te cobre

Según lo que publican Netlify y sitios que lo analizan en 2026 (confirmalo en tu panel, porque cambia):

- El plan **Free** da **300 créditos por mes** y es un **límite duro**: si se acaban, el sitio se **pausa** hasta el próximo ciclo; **no hay cobros extra**. Los cobros solo existen si vos pasás a un plan pago o activás recarga automática.
- Un deploy a producción cuesta alrededor de **15 créditos**; la transferencia, alrededor de **20 créditos por GB**; 100.000 visitas a archivos, unos 20 créditos.

Para quedarte en el plan gratis:

1. **No cargues tarjeta** ni cambies de plan.
2. **No actives Functions, Forms, Identity ni Analytics.** Esta app no los usa: los datos van directo a Supabase.
3. **Juntá los cambios y hacé pocos deploys** (máximo unos 15 al mes).
4. El archivo `netlify.toml` ya agrega cabeceras de caché para que cada alumno no descargue todo en cada visita. Con unos 50 alumnos entrando 2 veces por día, el consumo estimado es de unas pocas decenas de créditos al mes.
5. Mirá **Team → Usage** de vez en cuando. Netlify avisa por correo al 50, 75, 90 y 100 %.
6. Si el sitio llegara a pausarse, vuelve al renovarse el ciclo. Hubo reportes de pausas que no se levantaron solas: en ese caso escribile al soporte de Netlify. Como alternativa gratuita, estos mismos archivos funcionan en **Cloudflare Pages** o **GitHub Pages**.

## Costos de Supabase (plan Free)

Incluye 500 MB de base de datos, 50.000 usuarios activos por mes y unas 200 conexiones en vivo a la vez: de sobra para un grupo de entrenamiento. **Pausa el proyecto si pasa 7 días sin uso** (los datos no se pierden; se reactiva desde el panel de Supabase). Mientras vos o tus alumnos entren al menos una vez por semana, no se pausa. Si quisieras evitarlo del todo existe el plan Pro (unos USD 25 por mes), que es opcional.

## Qué hace cada archivo nuevo

- `supabase/schema.sql`: tablas y reglas de seguridad (quién puede ver y modificar qué).
- `js/config.js`: tus dos datos de conexión.
- `js/api-supabase.js`: habla con la base de datos real.
- `js/backend.js`: conecta la app con la base real. Si falta la configuración o la conexión falla, **no** guarda datos en el navegador: muestra el error.
