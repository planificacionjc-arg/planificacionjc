/* backend.js — Usa Supabase (datos reales). Si falta la configuración o no cargó la librería, muestra un error claro
   en vez de guardar datos en el navegador sin avisar. */
const API = (() => {
  if (SupabaseAPI) return SupabaseAPI;
  const cfg = window.APP_CONFIG || {};
  const m = cfg.supabaseUrl
    ? "No se pudo cargar el servicio de datos. Revisá tu conexión y recargá la página."
    : "Falta configurar la base de datos (js/config.js). Seguí LEEME-CONFIGURACION.md.";
  return new Proxy({ mode: "error", canCreateStudents: false }, { get: (t, k) => (k in t ? t[k] : async () => { const e = new Error(m); e.userMessage = m; throw e; }) });
})();
