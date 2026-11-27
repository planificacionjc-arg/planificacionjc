/* ==========================================================================
   api-supabase.js — BACKEND REAL (Supabase: base de datos PostgreSQL + cuentas + tiempo real).
   Ofrece las mismas funciones que api.js. Los permisos de verdad los aplica la base de datos
   (reglas RLS de supabase/schema.sql); este archivo solo traduce las llamadas.
   ========================================================================== */
const SupabaseAPI = (() => {
  const cfg = window.APP_CONFIG || {};
  if (!cfg.supabaseUrl || !cfg.supabaseAnonKey || !window.supabase) return null;
  const sb = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false } });

  const EXPIRED = "Tu sesión venció. Volvé a iniciar sesión.";
  const fail = m => { const e = new Error(m); e.userMessage = m; return e; };
  function check({ data, error }) {
    if (error) {
      const msg = String(error.message || "");
      if (error.code === "PGRST301" || error.status === 401 || /jwt|not authenticated/i.test(msg)) throw fail(EXPIRED);
      if (error.code === "42501" || /row-level security|permission denied/i.test(msg)) throw fail("No tenés permiso para esta acción.");
      throw fail("No se pudo completar la operación. Revisá tu conexión y probá de nuevo.");
    }
    return data;
  }
  const norm = s => String(s || "").trim().toLowerCase();
  const pub = p => ({ id: p.id, username: p.username, name: p.name || p.username, role: p.role, plan: p.role === "alumno" ? p.plan : null });
  let me = null; // perfil de la persona con sesión
  const ids = {}; // usuario -> id (para el entrenador)

  async function loadMe() {
    const { data: { session } } = await sb.auth.getSession();
    if (!session) { me = null; return null; }
    const p = check(await sb.from("profiles").select("*").eq("id", session.user.id).maybeSingle());
    if (!p || !p.active) { await sb.auth.signOut(); me = null; return null; }
    me = p; return p;
  }
  async function need() { if (!me) await loadMe(); if (!me) throw fail(EXPIRED); return me; }
  async function needCoach() { const p = await need(); if (p.role !== "entrenador") throw fail("No tenés permiso para esta acción."); return p; }
  async function uidOf(username) {
    if (!ids[username]) check(await sb.from("profiles").select("id,username").eq("username", username)).forEach(r => { ids[r.username] = r.id; });
    if (!ids[username]) throw fail("No existe ese alumno.");
    return ids[username];
  }
  const validPass = p => p && p.length >= 8 && /[A-Za-z]/.test(p) && /\d/.test(p);
  const ses = r => ({ id: r.id, date: r.date, type: r.type, title: r.title, detail: r.detail, minutes: r.minutes, km: Number(r.km) });
  const tsk = r => ({ id: r.id, title: r.title, due: r.due, status: r.status, own: r.own });
  const act = r => ({ ...r.summary, id: r.id });
  const range = (q, from, to) => q.gte("date", from).lte("date", to);

  return {
    mode: "online", canCreateStudents: false,
    async init() { await loadMe(); },

    /* ---------- Cuenta ---------- */
    async login({ email, password }) {
      const generic = fail("Los datos no coinciden. Revisá el correo y la contraseña.");
      const { data, error } = await sb.auth.signInWithPassword({ email: norm(email), password });
      if (error || !data.user) { if (error && /confirm/i.test(error.message)) throw fail("Primero confirmá tu correo con el enlace que te enviamos."); throw generic; }
      const p = check(await sb.from("profiles").select("*").eq("id", data.user.id).maybeSingle());
      if (p && !p.active) { await sb.auth.signOut(); me = null; throw fail("Tu cuenta todavía no está activa. Si recién te registraste, tu entrenador tiene que aprobarla."); }
    if (!p) { await sb.auth.signOut(); me = null; throw generic; }
      me = p; return pub(p);
    },
    async register({ username, name, email, password }) {
      username = norm(username); email = norm(email);
      if (!/^[a-z0-9._-]{3,20}$/.test(username)) throw fail("El usuario debe tener de 3 a 20 caracteres: minúsculas, números, punto, guion o guion bajo.");
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw fail("Revisá el correo electrónico.");
      if (!validPass(password)) throw fail("La contraseña necesita al menos 8 caracteres, con letras y números.");
      const { data, error } = await sb.auth.signUp({ email, password, options: { data: { username, name: String(name || "").trim().slice(0, 60) } } });
      if (error) {
        const code = String(error.code || ""), msg = String(error.message || "");
        if (/rate_limit/i.test(code) || /rate limit/i.test(msg)) throw fail("Supabase frenó el registro por demasiados intentos o correos enviados. Esperá un rato, o apagá \"Confirm email\" en Authentication → Sign In / Providers → Email.");
        if (/weak_password/i.test(code)) throw fail("Supabase rechazó la contraseña por ser débil o muy común. Probá con otra más larga y menos común.");
        if (/signup_disabled/i.test(code)) throw fail("El registro está desactivado en Supabase (Authentication → Sign In / Providers → Allow new users to sign up).");
        const dup = /already|exists|registered/i.test(code + " " + msg);
        throw fail("No se pudo crear la cuenta. Revisá que el usuario y el correo no estén usados ya." + (dup || !msg ? "" : " (Detalle: " + msg.slice(0, 120) + ")"));
      }
      if (!data.session) return { pending: true };
      await loadMe(); return me ? pub(me) : { awaiting: true };
    },
    async me() { const p = await loadMe(); return p ? pub(p) : null; },
    async logout() { await sb.auth.signOut(); me = null; },
    async changePassword({ current, next }) {
      const p = await need();
      const { error } = await sb.auth.signInWithPassword({ email: p.email, password: current });
      if (error) throw fail("La contraseña actual no es correcta.");
      if (!validPass(next)) throw fail("La contraseña nueva necesita al menos 8 caracteres, con letras y números.");
      const r = await sb.auth.updateUser({ password: next });
      if (r.error) throw fail("No se pudo cambiar la contraseña. Probá de nuevo.");
    },

    /* ---------- Alumno ---------- */
    async sessions(from, to) { const p = await need(); return check(await range(sb.from("sessions").select("*").eq("student_id", p.id), from, to).order("date")).map(ses); },
    async tasks() { const p = await need(); return check(await sb.from("tasks").select("*").eq("student_id", p.id).order("created_at")).map(tsk); },
    async setTaskStatus(id, status) { await need(); check(await sb.from("tasks").update({ status }).eq("id", id)); },
    async addTask({ title, due }) { const p = await need(); return tsk(check(await sb.from("tasks").insert({ student_id: p.id, title, due: due || null, own: true }).select().single())); },
    async removeTask(id) { await need(); check(await sb.from("tasks").delete().eq("id", id).eq("own", true)); },
    async ritmos() { await need(); const r = check(await sb.from("ritmos").select("data").eq("id", 1).maybeSingle()); return r ? r.data : {}; },
    async myActivities() { const p = await need(); return check(await sb.from("activities").select("*").eq("student_id", p.id).order("start_at", { ascending: false })).map(act); },
    async addActivity(a) {
      const p = await need();
      const { error } = await sb.from("activities").insert({ student_id: p.id, start_at: a.start, seconds: a.seconds, summary: a });
      if (error) { if (error.code === "23505") throw fail("Esa actividad ya estaba cargada."); check({ error }); }
    },
    async removeActivity(id) { await need(); check(await sb.from("activities").delete().eq("id", id)); },
    async mealsMine(from, to) {
      const p = await need(); if (p.role !== "alumno" || p.plan !== "premium") throw fail("El plan de alimentación es parte del Plan Premium.");
      return mealsFor(p.id, from, to);
    },
    async setMealDone(date, slot, val) {
      const p = await need();
      if (val) check(await sb.from("meal_done").upsert({ student_id: p.id, date, slot }));
      else check(await sb.from("meal_done").delete().eq("student_id", p.id).eq("date", date).eq("slot", slot));
    },
    async myReview() { const p = await need(); return check(await sb.from("reviews").select("rating,text").eq("student_id", p.id).maybeSingle()); },
    async saveReview({ rating, text }) {
      const p = await need(); const r = Math.round(+rating);
      if (!(r >= 1 && r <= 5)) throw fail("Elegí de 1 a 5 estrellas.");
      check(await sb.from("reviews").upsert({ student_id: p.id, rating: r, text: String(text || "").trim().slice(0, 500), created_at: new Date().toISOString() }));
    },

    /* ---------- Entrenador ---------- */
    async students() {
      await needCoach();
      const rows = check(await sb.from("profiles").select("id,username,name,email,plan").eq("role", "alumno").eq("active", true).order("name"));
      rows.forEach(r => { ids[r.username] = r.id; });
      return rows.map(r => ({ username: r.username, name: r.name, email: r.email, plan: r.plan }));
    },
    async pendingStudents() {
      await needCoach();
      const rows = check(await sb.from("profiles").select("id,username,name,email,created_at").eq("role", "alumno").eq("active", false).order("created_at"));
      rows.forEach(r => { ids[r.username] = r.id; });
      return rows.map(r => ({ username: r.username, name: r.name, email: r.email }));
    },
    async approveStudent(username) { await needCoach(); check(await sb.from("profiles").update({ active: true }).eq("id", await uidOf(username)).eq("role", "alumno")); },
    async createStudent() { throw fail("Los alumnos se crean solos desde “Crear una” en la pantalla de inicio."); },
    async deleteStudent(username) { await needCoach(); check(await sb.from("profiles").update({ active: false }).eq("id", await uidOf(username)).eq("role", "alumno")); },
    async setPlan(username, plan) {
      await needCoach(); if (!["estandar", "premium"].includes(plan)) throw fail("Plan no válido.");
      check(await sb.from("profiles").update({ plan }).eq("id", await uidOf(username)).eq("role", "alumno"));
    },
    async sessionsOf(username, from, to) { await needCoach(); return check(await range(sb.from("sessions").select("*").eq("student_id", await uidOf(username)), from, to).order("date")).map(ses); },
    async addSession(username, { date, type, title, detail, minutes, km }) {
      await needCoach();
      return ses(check(await sb.from("sessions").insert({ student_id: await uidOf(username), date, type, title, detail: detail || "", minutes: minutes || 0, km: km || 0 }).select().single()));
    },
    async removeSession(username, id) { await needCoach(); check(await sb.from("sessions").delete().eq("id", id)); },
    async tasksOf(username) { await needCoach(); return check(await sb.from("tasks").select("*").eq("student_id", await uidOf(username)).order("created_at")).map(tsk); },
    async addTaskFor(username, { title, due }) { await needCoach(); return tsk(check(await sb.from("tasks").insert({ student_id: await uidOf(username), title, due: due || null, own: false }).select().single())); },
    async removeTaskFor(username, id) { await needCoach(); check(await sb.from("tasks").delete().eq("id", id)); },
    async phasesOf(username) { await needCoach(); const o = {}; check(await sb.from("phases").select("*").eq("student_id", await uidOf(username))).forEach(r => { o[r.week_start] = r.phase; }); return o; },
    async setPhases(username, mondays, phase) {
      await needCoach(); const id = await uidOf(username);
      if (phase) check(await sb.from("phases").upsert(mondays.map(w => ({ student_id: id, week_start: w, phase }))));
      else check(await sb.from("phases").delete().eq("student_id", id).in("week_start", mondays));
      return this.phasesOf(username);
    },
    async activitiesOf(username) { await needCoach(); return check(await sb.from("activities").select("*").eq("student_id", await uidOf(username)).order("start_at", { ascending: false })).map(act); },
    async mealsOf(username, from, to) { await needCoach(); return mealsFor(await uidOf(username), from, to); },
    async setMeals(username, entries) {
      await needCoach(); const id = await uidOf(username), keep = [], drop = [];
      for (const [date, m] of Object.entries(entries)) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw fail("Fecha no válida.");
        const day = {}; ["des", "pre", "mer", "cen"].forEach(s => { const t = String((m && m[s]) || "").trim().slice(0, 300); if (t) day[s] = t; });
        if (Object.keys(day).length) keep.push({ student_id: id, date, data: day }); else drop.push(date);
      }
      if (keep.length) check(await sb.from("meals").upsert(keep));
      if (drop.length) check(await sb.from("meals").delete().eq("student_id", id).in("date", drop));
    },
    async reviews() {
      await needCoach();
      return check(await sb.from("reviews").select("rating,text,created_at,profiles(username,name)").order("created_at", { ascending: false }))
        .map(r => ({ username: r.profiles ? r.profiles.username : "", name: r.profiles ? r.profiles.name : "", rating: r.rating, text: r.text, date: r.created_at }));
    },
    async setRitmos(obj) { await needCoach(); check(await sb.from("ritmos").upsert({ id: 1, data: obj })); },
    async libCustom() { await needCoach(); return check(await sb.from("lib_custom").select("*")).map(r => ({ ...r.data, id: r.id, own: true })); },
    async addLibItem(i) {
      await needCoach();
      const TYPES = ["R1", "R2", "R3", "R3+", "R3F", "R4", "R5", "R5F", "R6", "R7", "FH", "FX", "FC", "FV", "FG", "RG", "Otros"], d = String(i.d || "").trim();
      if (!TYPES.includes(i.t)) throw fail("Elegí un tipo de entrenamiento.");
      if (d.length < 4) throw fail("Escribí la descripción del entrenamiento.");
      const p = String(i.p || "").trim(); if (p && !(+p >= 0 && +p <= 100)) throw fail("El porcentaje va de 0 a 100.");
      const data = { t: i.t, p, d: d.slice(0, 400), h: Math.max(0, +i.h || 0), km: Math.max(0, +i.km || 0) };
      const r = check(await sb.from("lib_custom").insert({ data }).select().single()); return { ...data, id: r.id, own: true };
    },
    async removeLibItem(id) { await needCoach(); check(await sb.from("lib_custom").delete().eq("id", id)); },

    /* ---------- Actualización en vivo ---------- */
    subscribe(onChange, onStatus) {
      const ch = sb.channel("cambios").on("postgres_changes", { event: "*", schema: "public" }, () => onChange()).subscribe(s => { if (onStatus) onStatus(s === "SUBSCRIBED"); });
      return () => { sb.removeChannel(ch); };
    }
  };

  async function mealsFor(id, from, to) {
    const [m, d] = await Promise.all([
      sb.from("meals").select("date,data").eq("student_id", id).gte("date", from).lte("date", to),
      sb.from("meal_done").select("date,slot").eq("student_id", id).gte("date", from).lte("date", to)]);
    const plan = {}, done = {};
    check(m).forEach(r => { plan[r.date] = r.data; }); check(d).forEach(r => { done[r.date + "|" + r.slot] = true; });
    return { plan, done };
  }
})();
