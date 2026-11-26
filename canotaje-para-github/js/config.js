/* config.js — Conexión con la base de datos (Supabase).
   La URL y la clave "publishable" son públicas por diseño: la seguridad la dan las reglas de supabase/schema.sql.
   NUNCA pegues acá una clave "secret" ni "service_role".
   Si cambiás la URL, actualizala también en la línea Content-Security-Policy de netlify.toml. */
window.APP_CONFIG = {
  supabaseUrl: "https://oprzbuagbulcwbsyvzil.supabase.co",
  supabaseAnonKey: "sb_publishable_VmqowV2TeyLJJKnlP1Pocg_pIxVRc7E"
};
