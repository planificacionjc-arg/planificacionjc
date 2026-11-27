/* app.js — interfaz del alumno (calendario, tareas, contraseña). Solo usa la API de backend.js. */
(() => {
  "use strict";
  const $ = (s, r = document) => r.querySelector(s);
  const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
  const DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
  const TIPOS = { agua: ["kayak", "Agua"], gimnasio: ["gym", "Gimnasio"], carrera: ["run", "Carrera"] };
  const ESTADOS = [["pendiente", "Pendiente"], ["proceso", "En proceso"], ["completado", "Completado"]];
  const pad = n => String(n).padStart(2, "0");
  const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parse = s => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
  const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
  const longDate = d => `${DIAS[d.getDay()]} ${d.getDate()} de ${MESES[d.getMonth()]}`;

  /* Crea elementos sin innerHTML (evita inyección de contenido). */
  const h = (tag, attrs = {}, ...kids) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === "class") e.className = v;
      else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v === true ? "" : v);
    }
    for (const c of kids.flat()) if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(c));
    return e;
  };
  const icon = (name, cls = "") => {
    const NS = "http://www.w3.org/2000/svg", s = document.createElementNS(NS, "svg"), u = document.createElementNS(NS, "use");
    s.setAttribute("class", "ico " + cls); s.setAttribute("aria-hidden", "true");
    u.setAttribute("href", "#i-" + name); s.append(u); return s;
  };

  const today = new Date();
  const st = { user: null, month: new Date(today.getFullYear(), today.getMonth(), 1), sel: iso(today), monthSessions: [], soon: [], tasks: [], filter: "todas" };

  /* ---------- Navegación entre vistas ---------- */
  const showLogin = () => { stopLive(); $("#view-app").hidden = true; $("#view-coach").hidden = true; $("#view-login").hidden = false; $("#l-pass").value = ""; $("#l-mail").focus(); };
  async function enter(user) {
    st.user = user;
    if (user.role === "entrenador") return enterCoach(user);
    showStTab("main");
    $("#tb-st-food").textContent = user.plan === "premium" ? "Comidas" : "Comidas (Premium)";
    initInstall();
    startLive(refreshStudent);
    $("#view-login").hidden = true; $("#view-app").hidden = false;
    $("#who").textContent = user.name;
    st.month = new Date(today.getFullYear(), today.getMonth(), 1); st.sel = iso(today); st.filter = "todas";
    await Promise.all([loadMonth(), loadSoon(), loadTasks()]);
    renderAll();
  }

  /* ---------- Carga de datos ---------- */
  async function loadMonth() {
    const y = st.month.getFullYear(), m = st.month.getMonth();
    st.monthSessions = await API.sessions(iso(new Date(y, m, 1)), iso(new Date(y, m + 1, 0)));
  }
  async function loadSoon() { st.soon = await API.sessions(iso(today), iso(addDays(today, 1))); }
  async function loadTasks() { st.tasks = await API.tasks(); }
  const renderAll = () => { renderReminder(); renderCalendar(); renderDay(); renderTasks(); };
  const sessionExpired = e => { if (/sesión venció/.test(e.message)) { API.logout(); showLogin(); return true; } return false; };

  /* ---------- Recordatorio ---------- */
  function renderReminder() {
    const box = $("#reminder"), t0 = iso(today), t1 = iso(addDays(today, 1));
    const hoy = st.soon.filter(s => s.date === t0), man = st.soon.filter(s => s.date === t1);
    const late = st.tasks.filter(t => t.status !== "completado" && t.due && t.due < t0).length;
    box.replaceChildren();
    if (!hoy.length && !man.length && !late) { box.hidden = true; return; }
    const txt = list => list.map(s => `${TIPOS[s.type][1]}: ${s.title}`).join(" · ");
    box.append(icon("bell"), h("div", {},
      hoy.length ? h("p", {}, h("b", {}, "Hoy: "), txt(hoy)) : h("p", {}, h("b", {}, "Hoy: "), "día libre."),
      man.length ? h("p", {}, "Mañana: " + txt(man)) : null,
      late ? h("p", {}, `Tenés ${late} ${late === 1 ? "tarea vencida" : "tareas vencidas"}.`) : null));
    box.hidden = false;
  }

  /* ---------- Calendario ---------- */
  function drawCal(c) {
    const y = c.month.getFullYear(), m = c.month.getMonth(), grid = $(c.grid);
    $(c.title).textContent = `${MESES[m]} ${y}`;
    const by = {}; c.sessions.forEach(s => (by[s.date] ||= []).push(s));
    grid.replaceChildren();
    const offset = (new Date(y, m, 1).getDay() + 6) % 7, total = new Date(y, m + 1, 0).getDate();
    for (let i = 0; i < offset; i++) grid.append(h("span", { class: "cal-blank", "aria-hidden": "true" }));
    for (let d = 1; d <= total; d++) {
      const key = `${y}-${pad(m + 1)}-${pad(d)}`, list = by[key] || [], types = [...new Set(list.map(s => s.type))];
      const label = `${d} de ${MESES[m]}: ${list.length ? list.length + (list.length === 1 ? " entrenamiento" : " entrenamientos") : "sin entrenamientos"}`;
      grid.append(h("button", {
        type: "button", "aria-label": label, "aria-pressed": key === c.sel ? "true" : "false",
        class: ["cal-day", list.length && "has", key === iso(today) && "today", key === c.sel && "sel"].filter(Boolean).join(" "),
        onclick: () => c.onSel(key)
      }, h("span", {}, String(d)), h("span", { class: "dots" }, types.map(t => h("i", { class: "dot t-" + t })))));
    }
  }
  function renderCalendar() {
    drawCal({ grid: "#cal-grid", title: "#cal-title", month: st.month, sessions: st.monthSessions, sel: st.sel, onSel: key => { st.sel = key; renderCalendar(); renderDay(); } });
  }
  async function moveMonth(delta) {
    st.month = delta === 0 ? new Date(today.getFullYear(), today.getMonth(), 1) : new Date(st.month.getFullYear(), st.month.getMonth() + delta, 1);
    if (delta === 0) st.sel = iso(today);
    else if (st.sel.slice(0, 7) !== `${st.month.getFullYear()}-${pad(st.month.getMonth() + 1)}`) st.sel = iso(st.month);
    try { await loadMonth(); } catch (e) { if (sessionExpired(e)) return; }
    renderCalendar(); renderDay();
  }

  /* ---------- Entrenamientos del día ---------- */
  function renderDay() {
    const d = parse(st.sel), list = $("#day-list"), items = st.monthSessions.filter(s => s.date === st.sel);
    $("#day-title").textContent = longDate(d);
    list.replaceChildren();
    if (!items.length) {
      const archived = st.sel < iso(mondayOf(today)) && !weekOf(st.sel).some(k => st.monthSessions.some(x => x.date === k));
      list.append(h("li", { class: "empty" }, archived ? "Esa semana ya se realizó y se archivó. Tu entrenador conserva el historial." : "Día de descanso. No tenés entrenamientos asignados.")); return;
    }
    list.style.display = "";
    items.forEach(s => list.append(h("li", { class: s.type }, icon(TIPOS[s.type][0]),
      h("div", {}, h("b", {}, `${s.title} · ${TIPOS[s.type][1]}`), h("p", {}, s.detail + (s.minutes ? ` (${s.minutes} min)` : ""))))));
  }

  /* ---------- Tareas ---------- */
  function renderTasks() {
    const done = st.tasks.filter(t => t.status === "completado").length, total = st.tasks.length;
    $("#progress-bar").style.width = total ? Math.round(done / total * 100) + "%" : "0%";
    $("#progress-text").textContent = total ? `${done} de ${total} tareas completadas` : "Todavía no tenés tareas.";
    const count = s => st.tasks.filter(t => t.status === s).length;
    const defs = [["todas", `Todas (${total})`], ["pendiente", `Pendientes (${count("pendiente")})`], ["proceso", `En proceso (${count("proceso")})`], ["completado", `Completadas (${count("completado")})`]];
    $("#filters").replaceChildren(...defs.map(([k, l]) => h("button", { type: "button", class: "chip", "aria-pressed": String(st.filter === k), onclick: () => { st.filter = k; renderTasks(); } }, l)));
    const list = $("#task-list"), t0 = iso(today);
    const rank = { pendiente: 0, proceso: 1, completado: 2 };
    const shown = st.tasks.filter(t => st.filter === "todas" || t.status === st.filter)
      .sort((a, b) => rank[a.status] - rank[b.status] || (a.due || "9").localeCompare(b.due || "9"));
    list.replaceChildren();
    if (!shown.length) list.append(h("li", { class: "empty" }, st.filter === "todas" ? "Agregá tu primera tarea abajo." : "No hay tareas en este estado."));
    shown.forEach(t => {
      const late = t.due && t.due < t0 && t.status !== "completado";
      list.append(h("li", { class: "task st-" + t.status },
        h("div", { class: "t-top" },
          h("div", {}, h("div", { class: "t-title" }, t.title),
            t.due ? h("div", { class: "t-due" + (late ? " late" : "") }, (late ? "Vencida · " : "Fecha límite: ") + longDate(parse(t.due))) : null),
          t.own ? h("button", { type: "button", class: "t-del", "aria-label": "Quitar la tarea " + t.title, onclick: () => removeTask(t.id) }, "Quitar") : null),
        h("div", { class: "seg", role: "group", "aria-label": "Estado de la tarea " + t.title },
          ESTADOS.map(([k, l]) => h("button", { type: "button", "data-s": k, "aria-pressed": String(t.status === k), onclick: () => setStatus(t.id, k) }, l)))));
    });
  }
  async function setStatus(id, status) {
    const t = st.tasks.find(x => x.id === id); if (!t || t.status === status) return;
    const prev = t.status; t.status = status; renderTasks(); renderReminder();
    try { await API.setTaskStatus(id, status); } catch (e) { t.status = prev; renderTasks(); renderReminder(); sessionExpired(e); }
  }
  async function removeTask(id) {
    try { await API.removeTask(id); st.tasks = st.tasks.filter(t => t.id !== id); renderTasks(); renderReminder(); } catch (e) { sessionExpired(e); }
  }

  /* ---------- Eventos ---------- */
  $("#login-form").addEventListener("submit", async ev => {
    ev.preventDefault();
    const err = $("#login-error"), btn = $("#login-form button"); err.textContent = "";
    const email = $("#l-mail").value, password = $("#l-pass").value;
    if (!email.trim() || !password) { err.textContent = "Completá correo y contraseña."; return; }
    btn.disabled = true;
    try { await enter(await API.login({ email, password })); $("#login-form").reset(); }
    catch (e) { err.textContent = e.userMessage || "No se pudo iniciar sesión. Probá de nuevo."; }
    finally { btn.disabled = false; }
  });
  ["#btn-out", "#btn-out-c"].forEach(id => $(id).addEventListener("click", async () => { await API.logout(); showLogin(); }));
  $("#cal-prev").addEventListener("click", () => moveMonth(-1));
  $("#cal-next").addEventListener("click", () => moveMonth(1));
  $("#cal-today").addEventListener("click", () => moveMonth(0));

  $("#task-form").addEventListener("submit", async ev => {
    ev.preventDefault();
    const title = $("#t-title").value.trim(); if (!title) return;
    try { st.tasks.push(await API.addTask({ title, due: $("#t-due").value })); ev.target.reset(); renderTasks(); renderReminder(); }
    catch (e) { sessionExpired(e); }
  });

  /* Cambio de contraseña */
  const dlg = $("#pw-dialog"), pwMsg = $("#pw-msg");
  const closePw = () => { dlg.close(); $("#pw-form").reset(); pwMsg.textContent = ""; pwMsg.className = "msg"; };
  ["#btn-pw", "#btn-pw-c"].forEach(id => $(id).addEventListener("click", () => { pwMsg.textContent = ""; dlg.showModal(); $("#pw-current").focus(); }));
  $("#pw-close").addEventListener("click", closePw);
  $("#pw-cancel").addEventListener("click", closePw);
  $("#pw-form").addEventListener("submit", async ev => {
    ev.preventDefault();
    const cur = $("#pw-current").value, nxt = $("#pw-new").value, rep = $("#pw-confirm").value;
    const bad = m => { pwMsg.className = "msg err"; pwMsg.textContent = m; };
    if (!cur || !nxt || !rep) return bad("Completá los tres campos.");
    if (nxt.length < 8 || !/[A-Za-z]/.test(nxt) || !/\d/.test(nxt)) return bad("La contraseña nueva necesita al menos 8 caracteres, con letras y números.");
    if (nxt !== rep) return bad("Las contraseñas nuevas no coinciden.");
    if (nxt === cur) return bad("La contraseña nueva tiene que ser distinta de la actual.");
    try {
      await API.changePassword({ current: cur, next: nxt });
      pwMsg.className = "msg ok"; pwMsg.textContent = "Contraseña actualizada.";
      setTimeout(closePw, 1100);
    } catch (e) { bad(e.userMessage || "No se pudo cambiar la contraseña."); }
  });

  /* ---------- Panel del entrenador (rol "entrenador"): mismo diseño que el del alumno ---------- */
  const co = { students: [], sel: null, month: new Date(today.getFullYear(), today.getMonth(), 1), day: iso(today), sessions: [], tasks: [] };
  const say = (m, ok) => { const e = $("#c-msg"); e.className = "msg" + (m ? (ok ? " ok" : " err") : ""); e.textContent = m; };
  const guard = fn => async (...a) => { try { await fn(...a); } catch (e) { if (!sessionExpired(e)) say(e.userMessage || "Ocurrió un error. Probá de nuevo."); } };
  const monthKey = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;

  async function enterCoach(user) {
    $("#view-login").hidden = true; $("#view-app").hidden = true; $("#view-coach").hidden = false;
    API.libCustom().then(c => { LIB = LIBRARY.concat(c); }).catch(() => {});
    $("#c-new").closest("details").hidden = !API.canCreateStudents; $("#reg-hint").hidden = API.canCreateStudents;
    $("#who-c").textContent = user.name; co.month = new Date(today.getFullYear(), today.getMonth(), 1); co.day = iso(today); say("");
    await loadStudents();
    startLive(refreshCoach);
  }
  async function loadPending() {
    const list = await API.pendingStudents(), box = $("#c-pending");
    box.hidden = !list.length;
    $("#c-pending-list").replaceChildren(...list.map(p => h("li", { class: "pend-row" },
      h("span", {}, `${p.name} (${p.username}) · ${p.email}`), " ",
      h("button", { class: "btn small", type: "button", onclick: async ev => {
        ev.currentTarget.disabled = true;
        try { await API.approveStudent(p.username); say(`${p.name} ya puede entrar.`, true); await loadStudents(p.username); }
        catch (e) { ev.currentTarget.disabled = false; say(e.userMessage || "No se pudo aprobar. Probá de nuevo."); }
      } }, "Aprobar"))));
  }
  async function loadStudents(keep) {
    await loadPending();
    co.students = await API.students();
    if (keep) co.sel = keep;
    if (!co.students.some(s => s.username === co.sel)) co.sel = co.students[0] ? co.students[0].username : null;
    const sel = $("#c-student");
    sel.replaceChildren(...co.students.map(s => h("option", { value: s.username, selected: s.username === co.sel }, `${s.name} (${s.username})`)));
    if (!co.students.length) sel.append(h("option", { value: "" }, "Todavía no hay alumnos"));
    await loadStudentData();
  }
  async function loadStudentData() {
    if (!co.sel) { co.sessions = []; co.tasks = []; }
    else {
      const y = co.month.getFullYear(), m = co.month.getMonth();
      [co.sessions, co.tasks] = await Promise.all([API.sessionsOf(co.sel, iso(new Date(y, m, -6)), iso(new Date(y, m + 1, 7))), API.tasksOf(co.sel)]);
    }
    renderCoach();
    if (!$("#tab-plan").hidden) await loadPlan();
    if (!$("#tab-act").hidden) await loadCoachActs();
    if (!$("#tab-food").hidden) await loadCoachFood();
  }
  const DC = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];
  const fmtMin = m => (m >= 60 ? Math.floor(m / 60) + " h" + (m % 60 ? " " + (m % 60) + " min" : "") : m + " min");
  const weekOf = key => { const d = parse(key); const mon = addDays(d, -((d.getDay() + 6) % 7)); return [...Array(7)].map((_, i) => iso(addDays(mon, i))); };
  /* Calendario en miniatura: la semana del día elegido, con sus sesiones */
  function renderWeek(strip, sum, onPick) {
    const days = weekOf(co.day); strip.replaceChildren();
    let n = 0, min = 0; const cnt = { agua: 0, gimnasio: 0, carrera: 0 };
    days.forEach((key, i) => {
      const list = co.sessions.filter(s => s.date === key), d = parse(key);
      n += list.length; list.forEach(s => { min += s.minutes || 0; cnt[s.type]++; });
      strip.append(h("button", {
        type: "button", "aria-pressed": String(key === co.day),
        "aria-label": `${longDate(d)}: ${list.length ? list.map(s => s.title).join(", ") : "sin entrenamientos"}`,
        class: ["wk-day", key === co.day && "sel", key === iso(today) && "today"].filter(Boolean).join(" "),
        onclick: () => onPick(key)
      }, h("span", { class: "wk-h" }, DC[i], h("b", {}, String(d.getDate()))),
        h("div", { class: "wk-list" }, list.length
          ? list.map(s => h("span", { class: "wk-ses s-" + s.type, title: s.title + (s.detail ? ": " + s.detail : "") },
              h("b", {}, TIPOS[s.type][1] + " · " + s.title), s.detail ? h("small", {}, s.detail) : null))
          : h("span", { class: "wk-rest" }, "Libre"))));
    });
    sum.textContent = !co.sel ? "" : n ? `${n} ${n === 1 ? "sesión" : "sesiones"} · ${fmtMin(min)} · Agua ${cnt.agua} · Gimnasio ${cnt.gimnasio} · Carrera ${cnt.carrera}` : "Sin entrenamientos esta semana.";
  }
  const moveWeek = guard(async delta => {
    const n = iso(addDays(parse(co.day), 7 * delta)), cross = n.slice(0, 7) !== co.day.slice(0, 7);
    co.day = n;
    if (cross) { const d = parse(n); co.month = new Date(d.getFullYear(), d.getMonth(), 1); await loadStudentData(); } else renderCoach();
  });
  function renderCoach() {
    { const ps = co.students.find(x => x.username === co.sel); $("#c-plan").disabled = !ps; if (ps) $("#c-plan").value = ps.plan || "estandar"; }
    $("#c-del").disabled = !co.sel; $("#c-sess").hidden = !co.sel; $("#open-lib").hidden = !co.sel; $("#c-task").hidden = !co.sel;
    const wd = weekOf(co.day), a = parse(wd[0]), z = parse(wd[6]);
    $("#w-range").textContent = `${a.getDate()} ${MESES[a.getMonth()].slice(0, 3)} – ${z.getDate()} ${MESES[z.getMonth()].slice(0, 3)}`;
    renderWeek($("#w-strip"), $("#w-sum"), key => { co.day = key; renderCoach(); });
    if (libDlg.open) renderLibWeek();
    drawCal({ grid: "#c-cal-grid", title: "#c-cal-title", month: co.month, sessions: co.sessions, sel: co.day, onSel: key => { co.day = key; renderCoach(); } });
    const dl = $("#c-day-list"), items = co.sessions.filter(s => s.date === co.day);
    $("#c-day-title").textContent = longDate(parse(co.day)); dl.replaceChildren();
    if (!co.sel) dl.append(h("li", { class: "empty" }, "Creá o elegí un alumno para cargarle entrenamientos."));
    else if (!items.length) dl.append(h("li", { class: "empty" }, "Sin entrenamientos este día."));
    items.forEach(s => dl.append(h("li", { class: s.type }, icon(TIPOS[s.type][0]),
      h("div", {}, h("b", {}, `${s.title} · ${TIPOS[s.type][1]}`), h("p", {}, (s.detail || "Sin detalle") + (s.minutes ? ` (${s.minutes} min)` : ""))),
      h("button", { type: "button", class: "t-del", "aria-label": "Quitar " + s.title, onclick: guard(async () => { await API.removeSession(co.sel, s.id); await loadStudentData(); }) }, "Quitar"))));
    const done = co.tasks.filter(t => t.status === "completado").length, tl = $("#c-task-list"), t0 = iso(today);
    $("#c-progress-text").textContent = co.sel ? (co.tasks.length ? `${done} de ${co.tasks.length} tareas completadas` : "Todavía no tiene tareas.") : "";
    tl.replaceChildren();
    co.tasks.forEach(t => {
      const late = t.due && t.due < t0 && t.status !== "completado";
      tl.append(h("li", { class: "task st-" + t.status }, h("div", { class: "t-top" },
        h("div", {}, h("div", { class: "t-title" }, t.title),
          h("div", { class: "t-due" + (late ? " late" : "") }, "Estado: " + ESTADOS.find(e => e[0] === t.status)[1] + (t.due ? " · límite " + longDate(parse(t.due)) : "") + (t.own ? " · creada por el alumno" : ""))),
        h("button", { type: "button", class: "t-del", "aria-label": "Quitar la tarea " + t.title, onclick: guard(async () => { await API.removeTaskFor(co.sel, t.id); await loadStudentData(); }) }, "Quitar"))));
    });
  }
  const moveCo = guard(async delta => {
    co.month = delta === 0 ? new Date(today.getFullYear(), today.getMonth(), 1) : new Date(co.month.getFullYear(), co.month.getMonth() + delta, 1);
    if (delta === 0) co.day = iso(today); else if (co.day.slice(0, 7) !== monthKey(co.month)) co.day = iso(co.month);
    await loadStudentData();
  });
  $("#w-prev").addEventListener("click", () => moveWeek(-1));
  $("#w-next").addEventListener("click", () => moveWeek(1));
  $("#c-cal-prev").addEventListener("click", () => moveCo(-1));
  $("#c-cal-next").addEventListener("click", () => moveCo(1));
  $("#c-cal-today").addEventListener("click", () => moveCo(0));
  $("#c-student").addEventListener("change", guard(async e => { co.sel = e.target.value || null; say(""); await loadStudentData(); }));
  let delTimer;
  $("#c-del").addEventListener("click", guard(async () => {
    const b = $("#c-del");
    if (!b.dataset.sure) { b.dataset.sure = "1"; b.textContent = "Tocá otra vez para confirmar"; delTimer = setTimeout(() => { delete b.dataset.sure; b.textContent = "Dar de baja al alumno"; }, 4000); return; }
    clearTimeout(delTimer); delete b.dataset.sure; b.textContent = "Dar de baja al alumno";
    await API.deleteStudent(co.sel); say("Alumno dado de baja: ya no puede entrar ni aparece en tu lista.", true); await loadStudents();
  }));
  $("#c-new").addEventListener("submit", guard(async ev => {
    ev.preventDefault();
    const u = $("#n-user").value;
    await API.createStudent({ username: u, name: $("#n-name").value, email: $("#n-mail").value, password: $("#n-pass").value, plan: $("#n-plan").value });
    ev.target.reset(); say("Alumno creado. Pasale el usuario, el correo y la contraseña temporal; después puede cambiarla.", true);
    await loadStudents(u.trim().toLowerCase());
  }));
  $("#c-sess").addEventListener("submit", guard(async ev => {
    ev.preventDefault();
    if (!co.sel) return say("Primero elegí o creá un alumno.");
    await API.addSession(co.sel, { date: co.day, type: $("#s-type").value, title: $("#s-title").value.trim(), detail: $("#s-detail").value.trim(), minutes: +$("#s-min").value || 0, km: +$("#s-km").value || 0 });
    ["#s-title", "#s-detail", "#s-min", "#s-km"].forEach(i => { $(i).value = ""; }); say("Entrenamiento agregado al " + longDate(parse(co.day)) + ".", true); await loadStudentData();
  }));
  $("#c-task").addEventListener("submit", guard(async ev => {
    ev.preventDefault();
    if (!co.sel) return say("Primero elegí o creá un alumno.");
    await API.addTaskFor(co.sel, { title: $("#k-title").value.trim(), due: $("#k-due").value });
    ev.target.reset(); say("Tarea agregada.", true); await loadStudentData();
  }));

  /* ---------- Actividades de Garmin (el alumno sube el archivo; el entrenador lo ve) ---------- */
  const hhmm = d => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const fmtDur = s => { const hh = Math.floor(s / 3600), mm = Math.floor(s % 3600 / 60), ss = s % 60; return hh ? `${hh} h ${pad(mm)} min` : `${mm} min ${pad(ss)} s`; };
  const fmtKm = m => (m >= 1000 ? (Math.round(m / 10) / 100).toString().replace(".", ",") + " km" : m + " m");
  function actChart(a) {
    const NS = "http://www.w3.org/2000/svg", W = 320, H = 80;
    const svg = document.createElementNS(NS, "svg");
    svg.setAttribute("viewBox", `0 0 ${W} ${H}`); svg.setAttribute("class", "gr"); svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", `Gráfico de pulso y velocidad. Pulso medio ${a.avgHr || "sin dato"}, velocidad media ${a.avgKmh} km/h.`);
    const line = (vals, color) => {
      const v = vals.filter(x => x != null); if (v.length < 2) return;
      const lo = Math.min(...v), hi = Math.max(...v), span = hi - lo || 1, n = vals.length;
      const pts = vals.map((x, i) => x == null ? null : `${(i / (n - 1) * (W - 8) + 4).toFixed(1)},${(H - 6 - (x - lo) / span * (H - 12)).toFixed(1)}`).filter(Boolean).join(" ");
      const p = document.createElementNS(NS, "polyline"); p.setAttribute("points", pts); p.setAttribute("fill", "none"); p.setAttribute("stroke", color); p.setAttribute("stroke-width", "2"); p.setAttribute("stroke-linejoin", "round"); svg.append(p);
    };
    line(a.kmh || [], "#a04a06"); line(a.hr || [], "#b3261e");
    return svg;
  }
  function renderActs(box, acts, o) {
    box.replaceChildren();
    if (!acts.length) { box.append(h("p", { class: "empty" }, o.coach ? "Este alumno todavía no subió actividades." : "Todavía no subiste ninguna actividad.")); return; }
    const m = (l, v) => h("div", {}, h("dt", {}, l), h("dd", {}, v));
    acts.slice().sort((x, y) => y.start.localeCompare(x.start)).forEach(a => {
      const d = new Date(a.start), planned = (o.planned || []).filter(s => s.date === iso(d));
      const paddle = /canotaje|remo/i.test(a.sport);
      box.append(h("article", { class: "act" },
        h("div", { class: "act-h" }, h("h3", {}, `${a.sport} · ${longDate(d)}`),
          o.onRemove ? h("button", { type: "button", class: "t-del", "aria-label": "Quitar la actividad del " + longDate(d), onclick: () => o.onRemove(a.id) }, "Quitar") : null),
        h("p", { class: "mut" }, `${hhmm(d)} h · ${a.name || ""}`),
        h("dl", { class: "act-m" }, m("Duración", fmtDur(a.seconds)), m("Distancia", fmtKm(a.meters)), m("Velocidad media", `${String(a.avgKmh).replace(".", ",")} km/h`),
          a.avgHr ? m("Pulso medio", `${a.avgHr} lat/min`) : null, a.maxHr ? m("Pulso máximo", `${a.maxHr} lat/min`) : null,
          a.avgCad ? m(paddle ? "Paladas medias" : "Cadencia media", `${a.avgCad} /min`) : null),
        actChart(a),
        h("p", { class: "lg" }, "Rojo: pulso · Naranja: velocidad"),
        planned.length ? h("p", { class: "act-plan" }, "Planificado ese día: " + planned.map(s => `${s.title} (${TIPOS[s.type][1]})`).join(", ")) : null));
    });
  }
  const actMsg = (m, ok) => { const e = $("#act-msg"); e.className = "msg" + (m ? (ok ? " ok" : " err") : ""); e.textContent = m; };
  async function loadMyActs() { renderActs($("#st-act-list"), await API.myActivities(), { onRemove: async id => { try { await API.removeActivity(id); await loadMyActs(); } catch (e) { sessionExpired(e); } } }); }
  $("#act-file").addEventListener("change", async ev => {
    const files = [...ev.target.files]; ev.target.value = ""; if (!files.length) return;
    let ok = 0; const errs = [];
    actMsg("Leyendo el archivo…", true);
    for (const f of files) {
      try { await API.addActivity(await ActivityFile.parse(f)); ok++; }
      catch (e) { if (sessionExpired(e)) return; errs.push(`${f.name}: ${e.userMessage || "no se pudo leer."}`); }
    }
    actMsg((ok ? `${ok} ${ok === 1 ? "actividad subida" : "actividades subidas"}. ` : "") + errs.join(" "), !errs.length);
    await loadMyActs();
  });
  async function loadCoachActs() {
    const box = $("#act-list");
    if (!co.sel) { box.replaceChildren(h("p", { class: "empty" }, "Elegí o creá un alumno.")); return; }
    const acts = await API.activitiesOf(co.sel);
    let planned = [];
    if (acts.length) { const ds = acts.map(a => iso(new Date(a.start))).sort(); planned = await API.sessionsOf(co.sel, ds[0], ds[ds.length - 1]); }
    renderActs(box, acts, { coach: true, planned });
  }

  /* ---------- Ritmos de trabajo: pulso, paladas y velocidad (alumno: solo lectura; entrenador: editable) ---------- */
  const RZ = [["R1", "R1", "Umbral aeróbico", "a"], ["R2", "R2", "Umbral anaeróbico", "a"], ["R3", "R3", "Consumo máximo de oxígeno", "b"], ["R3F", "R3F", "R3 con hidrofreno", "b"],
    ["R3+", "R3+", "Consumo máximo / R4", "b"], ["R4", "R4", "Capacidad láctica", "b"], ["R5", "R5", "Potencia láctica", "c"], ["R6", "R6", "Potencia aláctica", "c"],
    ["R7-500", "R7 · 500 m", "Ritmo de competición", "c"], ["R7-1000", "R7 · 1000 m", "Ritmo de competición", "c"]];
  const BOTES = [["kv", "Kayak varón"], ["kd", "Kayak dama"], ["c", "Canoa"]];
  const numish = v => /^[\d.,\s\-–]+$/.test(v);
  let RIT = {};
  function renderRitmos(box, data, edit) {
    box.replaceChildren(...RZ.map(([k, label, name, grp]) => {
      const d = data[k] || {};
      const show = (v, unit, cls) => v ? h("span", { class: "rzv " + cls }, v + (unit && numish(v) ? " " + unit : "")) : h("span", { class: "none" }, "—");
      const pulso = edit
        ? h("label", { class: "rz-pulso" }, "Pulso", h("input", { type: "text", "data-r": k + "|p", value: d.p || "", placeholder: "ej: 145-165", "aria-label": `Pulso de ${label}` }))
        : h("p", { class: "rz-pulso" }, "Pulso ", show(d.p, "latidos/min", "p"));
      const rows = BOTES.map(([b, bl]) => h("tr", {}, h("td", {}, bl),
        h("td", {}, edit ? h("input", { type: "text", "data-r": `${k}|${b}`, value: d[b] || "", placeholder: "pal/min", "aria-label": `Paladas de ${label}, ${bl}` }) : show(d[b], "pal/min", "pa")),
        h("td", {}, edit ? h("input", { type: "text", "data-r": `${k}|v${b}`, value: d["v" + b] || "", placeholder: "km/h", "aria-label": `Velocidad de ${label}, ${bl}` }) : show(d["v" + b], "km/h", "v"))));
      return h("article", { class: "rz rz-" + grp }, h("h3", {}, label), h("span", { class: "rz-n" }, name), pulso,
        h("table", { class: "rz-t" }, h("thead", {}, h("tr", {}, h("th", { scope: "col" }, "Bote"), h("th", { scope: "col" }, "Paladas"), h("th", { scope: "col" }, "Velocidad"))), h("tbody", {}, rows)));
    }));
  }
  $("#rit-save").addEventListener("click", guard(async () => {
    const out = {};
    document.querySelectorAll("#rit-edit [data-r]").forEach(i => { const [z, f] = i.dataset.r.split("|"); if (i.value.trim()) (out[z] ||= {})[f] = i.value.trim(); });
    await API.setRitmos(out); RIT = out; const m = $("#rit-msg"); m.className = "msg ok"; m.textContent = "Ritmos guardados. Los alumnos ya los ven.";
  }));
  /* Pestañas del alumno */
  function showStTab(name) {
    ["main", "rit", "act", "food"].forEach(t => { $("#st-" + t).hidden = t !== name; $("#tb-st-" + t).setAttribute("aria-selected", String(t === name)); });
    const fail = e => { sessionExpired(e); };
    if (name === "rit") API.ritmos().then(d => renderRitmos($("#st-rit-grid"), d, false)).catch(fail);
    if (name === "act") loadMyActs().catch(fail);
    if (name === "food") loadFood().catch(fail);
  }
  $("#tb-st-act").addEventListener("click", () => showStTab("act"));
  $("#tb-st-food").addEventListener("click", () => showStTab("food"));
  $("#tb-st-main").addEventListener("click", () => showStTab("main"));
  $("#tb-st-rit").addEventListener("click", () => showStTab("rit"));

  /* ---------- Volumen semanal por fases (pestaña aparte) ---------- */
  const PH = [["acumulacion", "Acumulación", "A"], ["transicion", "Transición", "T"], ["realizacion", "Realización", "R"], ["competencia", "Competencia", "C"]];
  const phInfo = k => PH.find(p => p[0] === k) || ["none", "Sin fase", "–"];
  const mondayOf = d => addDays(d, -((d.getDay() + 6) % 7));
  const PL = { start: addDays(mondayOf(today), -28), n: 24, sel: iso(mondayOf(today)), m: "h", sessions: [], phases: {} };
  const f1 = v => String(Math.round(v * 10) / 10).replace(".", ",");
  const shortD = d => `${d.getDate()}/${d.getMonth() + 1}`;

  function showTab(name) {
    ["train", "plan", "rit", "act", "food", "rev"].forEach(t => { $("#tab-" + t).hidden = t !== name; $("#tb-" + t).setAttribute("aria-selected", String(t === name)); });
    const fail = e => { if (!sessionExpired(e)) say(e.userMessage || "No se pudo cargar la sección."); };
    if (name === "plan") loadPlan().catch(fail);
    if (name === "rit") API.ritmos().then(d => { RIT = d; renderRitmos($("#rit-edit"), RIT, true); }).catch(fail);
    if (name === "act") loadCoachActs().catch(fail);
    if (name === "food") loadCoachFood().catch(fail);
    if (name === "rev") loadReviews().catch(fail);
  }
  async function loadPlan() {
    if (!co.sel) { PL.sessions = []; PL.phases = {}; renderPlan(); return; }
    [PL.sessions, PL.phases] = await Promise.all([API.sessionsOf(co.sel, iso(PL.start), iso(addDays(PL.start, PL.n * 7 - 1))), API.phasesOf(co.sel)]);
    renderPlan();
  }
  function niceTop(max) {
    if (max <= 0) return { top: 10, step: 2 };
    const raw = max / 5, mag = Math.pow(10, Math.floor(Math.log10(raw))), step = ([1, 2, 2.5, 5, 10].find(m => m * mag >= raw)) * mag;
    return { top: Math.ceil(max / step) * step, step };
  }
  function renderPlan() {
    const vols = {};
    PL.sessions.forEach(s => { const k = iso(mondayOf(parse(s.date))); const v = vols[k] ||= { h: 0, km: 0 }; v.h += (s.minutes || 0) / 60; v.km += s.km || 0; });
    const weeks = [...Array(PL.n)].map((_, i) => iso(addDays(PL.start, 7 * i)));
    const val = k => (vols[k] ? vols[k][PL.m] : 0), unit = PL.m === "h" ? "h" : "km";
    const { top, step } = niceTop(Math.max(0, ...weeks.map(val)));
    $("#p-m-h").setAttribute("aria-pressed", String(PL.m === "h")); $("#p-m-k").setAttribute("aria-pressed", String(PL.m === "k"));
    const ticks = []; for (let t = 0; t <= top + 1e-9; t += step) ticks.push(t);
    const yax = h("div", { class: "chart-y", "aria-hidden": "true" }, ticks.map(t => h("span", { style: `bottom:${t / top * 100}%` }, f1(t))));
    const plot = h("div", { class: "chart-plot" }, ticks.slice(1).map(t => h("i", { class: "gl", "aria-hidden": "true", style: `bottom:${t / top * 100}%` })));
    const xrow = h("div", { class: "chart-x" });
    weeks.forEach(k => {
      const v = val(k), ph = phInfo(PL.phases[k]), d = parse(k), sel = k === PL.sel;
      plot.append(h("button", { type: "button", class: "p-col", "aria-pressed": String(sel),
        "aria-label": `Semana del ${shortD(d)}: ${f1(v)} ${unit}, ${ph[1]}`, onclick: () => { PL.sel = k; renderPlan(); } },
        v > 0 ? h("span", { class: "p-val" }, f1(v)) : null,
        h("span", { class: "p-bar ph-" + ph[0], style: `height:${v / top * 100 * 0.88}%` })));
      xrow.append(h("div", { class: "p-x ph-" + ph[0] }, h("b", {}, ph[2]), shortD(d)));
    });
    $("#p-chart").replaceChildren(yax, h("div", { class: "chart-scroll" }, h("div", { class: "chart-inner" }, plot, xrow)));
    $("#p-legend").replaceChildren(...[...PH, ["none", "Sin fase", "–"]].map(p => h("li", {}, h("i", { class: "sw ph-" + p[0] }), `${p[1]} (${p[2]})`)));
    const sd = parse(PL.sel), ed = addDays(sd, 6), cur = phInfo(PL.phases[PL.sel]);
    $("#p-sel").textContent = `Semana del ${sd.getDate()} al ${ed.getDate()} de ${MESES[ed.getMonth()]}: ${cur[1]} · ${f1(vols[PL.sel] ? vols[PL.sel].h : 0)} h · ${f1(vols[PL.sel] ? vols[PL.sel].km : 0)} km`;
    $("#p-phases").replaceChildren(...[...PH, ["", "Quitar fase", ""]].map(p => h("button", { type: "button", class: "chip", onclick: () => applyPhase(p[0] || null) },
      p[0] ? h("i", { class: "sw ph-" + p[0] }) : null, p[1])));
  }
  const applyPhase = guard(async key => {
    if (!co.sel) return;
    const n = Math.max(1, Math.min(52, +$("#p-count").value || 1)), list = [...Array(n)].map((_, i) => iso(addDays(parse(PL.sel), 7 * i)));
    PL.phases = await API.setPhases(co.sel, list, key); renderPlan();
    const m = $("#p-msg"); m.className = "msg ok"; m.textContent = key ? `${phInfo(key)[1]} aplicada a ${n} ${n === 1 ? "semana" : "semanas"}.` : "Fase quitada.";
  });
  const movePlan = days => { PL.start = days === 0 ? addDays(mondayOf(today), -28) : addDays(PL.start, days); if (days === 0) PL.sel = iso(mondayOf(today)); loadPlan().catch(e => { sessionExpired(e); }); };
  $("#tb-train").addEventListener("click", () => showTab("train"));
  $("#tb-plan").addEventListener("click", () => showTab("plan"));
  $("#tb-rit").addEventListener("click", () => showTab("rit"));
  $("#tb-act").addEventListener("click", () => showTab("act"));
  $("#tb-food").addEventListener("click", () => showTab("food"));
  $("#tb-rev").addEventListener("click", () => showTab("rev"));
  $("#p-prev").addEventListener("click", () => movePlan(-56));
  $("#p-next").addEventListener("click", () => movePlan(56));
  $("#p-today").addEventListener("click", () => movePlan(0));
  $("#p-m-h").addEventListener("click", () => { PL.m = "h"; renderPlan(); });
  $("#p-m-k").addEventListener("click", () => { PL.m = "k"; renderPlan(); });

  /* ---------- Biblioteca de entrenamientos (panel del entrenador) ---------- */
  const libDlg = $("#lib-dialog"), LF = { q: "", t: "", p: "" };
  const GYM = ["FH", "FX", "FC", "FV", "FG"];
  const BUCK = [["90–100%", 90, 100], ["70–80%", 70, 89], ["50–60%", 50, 69], ["30–40%", 30, 49], ["10–20%", 10, 29]];
  const LTYPES = ["R1", "R2", "R3", "R3+", "R3F", "R4", "R5", "R5F", "R6", "R7", "FH", "FX", "FC", "FV", "FG", "RG", "Otros"];
  let LIB = LIBRARY.slice(); // biblioteca base + sesiones propias del entrenador
  const norm = x => String(x).toLowerCase().replace(/[´`’‘′″"]/g, "'").replace(/''+/g, "'");
  const pnum = x => { const m = String(x.p || "").match(/\d+/g); return m ? Math.max(...m.map(Number)) : -1; };
  const kindOf = t => GYM.includes(t) ? "gimnasio" : t === "RG" ? "carrera" : "agua";
  const libMsg = (m, ok) => { const e = $("#lib-status"); e.className = "msg" + (m ? (ok ? " ok" : " err") : ""); e.textContent = m; };

  function renderLibWeek() {
    const stu = co.students.find(x => x.username === co.sel);
    $("#lib-target").textContent = stu ? `Cada sesión que toques se agrega al ${longDate(parse(co.day))}, a ${stu.name}.` : "";
    renderWeek($("#lib-week"), $("#lib-wsum"), key => { co.day = key; renderCoach(); });
  }
  function renderLib() {
    renderLibWeek();
    const chip = (label, on, fn) => h("button", { type: "button", class: "chip", "aria-pressed": String(on), onclick: fn }, label);
    $("#lib-types").replaceChildren(...[["", "Todos"], ["GYM", "Gimnasio"], ["OWN", "Propias"], ...LTYPES.map(t => [t, t])].map(([k, l]) => chip(l, LF.t === k, () => { LF.t = k; renderLib(); })));
    $("#lib-pcts").replaceChildren(...BUCK.map((b, i) => chip(b[0], LF.p === String(i), () => { LF.p = LF.p === String(i) ? "" : String(i); renderLib(); })));
    const q = norm(LF.q), b = LF.p === "" ? null : BUCK[+LF.p];
    const res = LIB.filter(x => (!LF.t || (LF.t === "GYM" ? GYM.includes(x.t) : LF.t === "OWN" ? x.own : x.t === LF.t)) && (!b || (pnum(x) >= b[1] && pnum(x) <= b[2])) && (!q || norm(x.t + " " + x.d).includes(q)))
      .sort((x, y) => pnum(y) - pnum(x));
    const list = $("#lib-list"); list.replaceChildren();
    res.slice(0, 60).forEach(x => list.append(h("li", { class: "lib-li" }, h("button", { type: "button", class: "it", onclick: () => addFromLib(x) },
      h("span", { class: "tag" }, x.t + (x.p ? ` · ${x.p}%` : "")), x.d,
      (x.km || x.h) ? h("small", {}, [x.km ? x.km + " km" : "", x.h ? x.h + " h" : ""].filter(Boolean).join(" · ")) : null),
      x.own ? h("button", { type: "button", class: "chip", "aria-label": "Quitar de la biblioteca: " + x.d.slice(0, 30), onclick: () => removeOwn(x) }, "Quitar") : null)));
    if (!res.length) list.append(h("li", { class: "empty" }, "Sin resultados."));
    else if (res.length > 60) list.append(h("li", { class: "mut" }, `Mostrando 60 de ${res.length}. Afiná la búsqueda para ver el resto.`));
  }
  async function addFromLib(x) {
    try {
      await API.addSession(co.sel, { date: co.day, type: kindOf(x.t), title: x.t + (x.p ? ` (${x.p}%)` : ""), detail: x.d.slice(0, 400), minutes: x.h ? Math.round(x.h * 60) : 0, km: x.km || 0 });
      libMsg(`Agregado: ${x.t}${x.p ? " (" + x.p + "%)" : ""}.`, true); await loadStudentData();
    } catch (e) { if (!sessionExpired(e)) libMsg(e.userMessage || "No se pudo agregar.", false); }
  }
  async function removeOwn(x) {
    try { await API.removeLibItem(x.id); LIB = LIB.filter(i => i.id !== x.id); renderLib(); libMsg("Quitado de la biblioteca.", true); }
    catch (e) { if (!sessionExpired(e)) libMsg(e.userMessage || "No se pudo quitar.", false); }
  }
  $("#nl-t").replaceChildren(...LTYPES.map(t => h("option", { value: t }, t)));
  $("#lib-new").addEventListener("click", () => { const f = $("#lib-form"); f.hidden = !f.hidden; if (!f.hidden) $("#nl-desc").focus(); });
  $("#lib-form-cancel").addEventListener("click", () => { $("#lib-form").hidden = true; });
  $("#lib-form").addEventListener("submit", async ev => {
    ev.preventDefault();
    try {
      const it = await API.addLibItem({ t: $("#nl-t").value, p: $("#nl-p").value, d: $("#nl-desc").value, h: $("#nl-h").value, km: $("#nl-km").value });
      LIB.push(it); ev.target.reset(); ev.target.hidden = true; LF.t = "OWN"; renderLib();
      libMsg("Guardado en la biblioteca. Lo ves en «Propias» y lo cargás con un toque.", true);
    } catch (e) { if (!sessionExpired(e)) libMsg(e.userMessage || "No se pudo guardar.", false); }
  });
  $("#open-lib").addEventListener("click", () => { if (!co.sel) return say("Primero elegí o creá un alumno."); libMsg(""); renderLib(); libDlg.showModal(); $("#lib-q").focus(); });
  $("#lib-close").addEventListener("click", () => libDlg.close());
  $("#lib-q").addEventListener("input", e => { LF.q = e.target.value; renderLib(); });

  /* ---------- Plan Premium: alimentación (desayuno, pre-entrenamiento, merienda y cena) ---------- */
  const MEALS = [["des", "Desayuno"], ["pre", "Pre-entrenamiento"], ["mer", "Merienda"], ["cen", "Cena"]];
  const SF = { start: mondayOf(today), plan: {}, done: {} }, CF = { start: mondayOf(today), plan: {}, done: {} };
  const wkDays = start => [...Array(7)].map((_, i) => iso(addDays(start, i)));
  const wkLabel = start => { const z = addDays(start, 6); return `${start.getDate()} ${MESES[start.getMonth()].slice(0, 3)} – ${z.getDate()} ${MESES[z.getMonth()].slice(0, 3)}`; };

  async function loadFood() {
    const body = $("#st-food-body"), prem = st.user && st.user.plan === "premium";
    $("#sf-nav").hidden = !prem;
    if (!prem) {
      $("#sf-sum").textContent = "";
      body.replaceChildren(h("div", { class: "locked" }, icon("lock"), h("div", {}, h("h3", {}, "Disponible en el Plan Premium"),
        h("p", {}, "El Plan Premium suma tu plan de alimentación de la semana: desayuno, pre-entrenamiento, merienda y cena, armado por tu entrenador. Consultale cómo sumarte."))));
      return;
    }
    const days = wkDays(SF.start); $("#sf-range").textContent = wkLabel(SF.start);
    const r = await API.mealsMine(days[0], days[6]); SF.plan = r.plan; SF.done = r.done; renderFood();
  }
  function foodSummary() {
    let total = 0, done = 0;
    wkDays(SF.start).forEach(k => MEALS.forEach(([s]) => { if ((SF.plan[k] || {})[s]) { total++; if (SF.done[k + "|" + s]) done++; } }));
    $("#sf-sum").textContent = total ? `${done} de ${total} comidas completadas esta semana.` : "No hay comidas cargadas para esta semana.";
  }
  function renderFood() {
    const body = $("#st-food-body"); body.replaceChildren();
    wkDays(SF.start).forEach(key => {
      const m = SF.plan[key] || {}, slots = MEALS.filter(([s]) => m[s]);
      body.append(h("article", { class: "meal-day" + (key === iso(today) ? " today" : "") }, h("h3", {}, longDate(parse(key))),
        slots.length ? h("ul", {}, slots.map(([s, l]) => { const id = `m-${key}-${s}`;
          return h("li", {}, h("input", { type: "checkbox", id, checked: !!SF.done[key + "|" + s], onchange: ev => toggleMeal(key, s, ev.target.checked) }), h("label", { for: id }, h("b", {}, l), h("span", {}, m[s]))); }))
          : h("p", { class: "empty" }, "Sin comidas cargadas.")));
    });
    foodSummary();
  }
  async function toggleMeal(key, slot, val) {
    const k = key + "|" + slot; if (val) SF.done[k] = true; else delete SF.done[k]; foodSummary();
    try { await API.setMealDone(key, slot, val); } catch (e) { if (val) delete SF.done[k]; else SF.done[k] = true; sessionExpired(e); renderFood(); }
  }
  $("#sf-prev").addEventListener("click", () => { SF.start = addDays(SF.start, -7); loadFood().catch(e => sessionExpired(e)); });
  $("#sf-next").addEventListener("click", () => { SF.start = addDays(SF.start, 7); loadFood().catch(e => sessionExpired(e)); });

  /* Entrenador: carga las comidas y puede cambiar el plan del alumno */
  const foodSay = (m, ok) => { const e = $("#food-msg"); e.className = "msg" + (m ? (ok ? " ok" : " err") : ""); e.textContent = m; };
  async function loadCoachFood() {
    const note = $("#food-note"), grid = $("#food-grid"); grid.replaceChildren(); $("#food-actions").hidden = true;
    $("#cf-range").textContent = wkLabel(CF.start);
    const stu = co.students.find(x => x.username === co.sel);
    if (!stu) { note.replaceChildren(h("p", { class: "empty" }, "Elegí o creá un alumno.")); return; }
    if (stu.plan !== "premium") {
      note.replaceChildren(h("p", { class: "mut" }, `${stu.name} tiene el Plan Estándar, que no incluye el plan de alimentación.`),
        h("button", { type: "button", class: "btn small", onclick: guard(async () => { await API.setPlan(co.sel, "premium"); stu.plan = "premium"; renderCoach(); await loadCoachFood(); }) }, "Pasar a Plan Premium"));
      return;
    }
    note.replaceChildren(h("p", { class: "mut" }, `Plan de alimentación de ${stu.name}. Lo que dejes en blanco no se le muestra. Las comidas que marcó como hechas aparecen con ✓.`));
    const days = wkDays(CF.start), r = await API.mealsOf(co.sel, days[0], days[6]); CF.plan = r.plan; CF.done = r.done;
    days.forEach(key => { const m = CF.plan[key] || {};
      grid.append(h("article", { class: "meal-day" }, h("h3", {}, longDate(parse(key))), MEALS.map(([s, l]) => { const id = `cf-${key}-${s}`;
        return h("div", { class: "meal-f" }, h("label", { for: id }, l + (CF.done[key + "|" + s] ? " ✓" : "")), h("textarea", { id, rows: "2", maxlength: "300", "data-m": key + "|" + s }, m[s] || "")); }))); });
    $("#food-actions").hidden = false;
  }
  const collectMeals = (shift = 0) => { const out = {};
    document.querySelectorAll("#food-grid [data-m]").forEach(t => { const [d, sl] = t.dataset.m.split("|"), k = shift ? iso(addDays(parse(d), shift)) : d; (out[k] ||= {})[sl] = t.value; }); return out; };
  $("#food-save").addEventListener("click", guard(async () => { await API.setMeals(co.sel, collectMeals()); foodSay("Semana guardada. El alumno ya la ve.", true); await loadCoachFood(); }));
  $("#food-copy").addEventListener("click", guard(async () => { await API.setMeals(co.sel, collectMeals(7)); CF.start = addDays(CF.start, 7); await loadCoachFood(); foodSay("Copiada a la semana siguiente. Ajustala y guardala si hace falta.", true); }));
  $("#cf-prev").addEventListener("click", guard(async () => { CF.start = addDays(CF.start, -7); await loadCoachFood(); }));
  $("#cf-next").addEventListener("click", guard(async () => { CF.start = addDays(CF.start, 7); await loadCoachFood(); }));
  $("#c-plan").addEventListener("change", guard(async e => {
    const stu = co.students.find(x => x.username === co.sel); if (!stu) return;
    await API.setPlan(co.sel, e.target.value); stu.plan = e.target.value;
    say(`${stu.name} ahora tiene el Plan ${stu.plan === "premium" ? "Premium" : "Estándar"}.`, true);
    if (!$("#tab-food").hidden) await loadCoachFood();
  }));

  /* ---------- Reseñas de la aplicación (las deja el alumno; solo las lee el entrenador) ---------- */
  const revDlg = $("#rev-dialog"), revMsg = $("#rev-msg");
  $("#btn-rev").addEventListener("click", async () => {
    revMsg.textContent = ""; revMsg.className = "msg"; $("#rev-form").reset();
    try { const r = await API.myReview(); if (r) { const i = $("#rt" + r.rating); if (i) i.checked = true; $("#rev-text").value = r.text; } } catch (e) { if (sessionExpired(e)) return; }
    revDlg.showModal();
  });
  $("#rev-close").addEventListener("click", () => revDlg.close());
  $("#rev-cancel").addEventListener("click", () => revDlg.close());
  $("#rev-form").addEventListener("submit", async ev => {
    ev.preventDefault();
    const sel = document.querySelector("#rev-form input[name=rating]:checked");
    if (!sel) { revMsg.className = "msg err"; revMsg.textContent = "Elegí de 1 a 5 estrellas."; return; }
    try { await API.saveReview({ rating: +sel.value, text: $("#rev-text").value }); revMsg.className = "msg ok"; revMsg.textContent = "¡Gracias por tu opinión!"; setTimeout(() => revDlg.close(), 1100); }
    catch (e) { revMsg.className = "msg err"; revMsg.textContent = e.userMessage || "No se pudo enviar. Probá de nuevo."; }
  });
  async function loadReviews() {
    const list = await API.reviews(), box = $("#rev-list"); box.replaceChildren();
    if (!list.length) { $("#rev-sum").textContent = ""; box.append(h("p", { class: "empty" }, "Todavía no hay reseñas.")); return; }
    const avg = list.reduce((a, r) => a + r.rating, 0) / list.length;
    $("#rev-sum").textContent = `Promedio ${(Math.round(avg * 10) / 10).toString().replace(".", ",")} de 5 · ${list.length} ${list.length === 1 ? "reseña" : "reseñas"}`;
    list.forEach(r => box.append(h("article", { class: "rev" },
      h("div", { class: "st", role: "img", "aria-label": `${r.rating} de 5 estrellas` }, "★".repeat(r.rating) + "☆".repeat(5 - r.rating)),
      h("div", { class: "who2" }, `${r.name} (${r.username}) · ${longDate(new Date(r.date))}`), r.text ? h("p", {}, r.text) : null)));
  }

  /* ---------- Instalar la app en el celular ---------- */
  let deferredInstall = null;
  const lsGet = k => { try { return localStorage.getItem(k); } catch { return null; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch { /* sin almacenamiento */ } };
  const standalone = () => (window.matchMedia && matchMedia("(display-mode: standalone)").matches) || navigator.standalone === true;
  window.addEventListener("beforeinstallprompt", e => { e.preventDefault(); deferredInstall = e; });
  window.addEventListener("appinstalled", () => { $("#install").hidden = true; });
  function initInstall() { $("#install").hidden = standalone() || lsGet("ca.noInstall") === "1"; }
  $("#btn-install").addEventListener("click", async () => {
    if (deferredInstall) { deferredInstall.prompt(); try { await deferredInstall.userChoice; } catch { /* cancelado */ } deferredInstall = null; }
    else $("#inst-dialog").showModal();
  });
  $("#btn-install-no").addEventListener("click", () => { lsSet("ca.noInstall", "1"); $("#install").hidden = true; });
  $("#inst-close").addEventListener("click", () => $("#inst-dialog").close());
  $("#inst-ok").addEventListener("click", () => $("#inst-dialog").close());
  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));

  /* ---------- Crear cuenta desde el inicio de sesión (siempre rol alumno) ---------- */
  const toggleForms = reg => { $("#login-form").hidden = reg; $("#reg-form").hidden = !reg; (reg ? $("#r-user") : $("#l-mail")).focus(); };
  $("#show-reg").addEventListener("click", () => toggleForms(true));
  $("#show-login").addEventListener("click", () => toggleForms(false));
  $("#reg-form").addEventListener("submit", async ev => {
    ev.preventDefault();
    const err = $("#reg-error"), btn = $("#reg-form button[type=submit]"); err.textContent = "";
    const p1 = $("#r-pass").value, p2 = $("#r-pass2").value;
    if (!$("#r-user").value.trim() || !$("#r-mail").value.trim() || !p1) { err.textContent = "Completá usuario, correo y contraseña."; return; }
    if (p1 !== p2) { err.textContent = "Las contraseñas no coinciden."; return; }
    btn.disabled = true;
    err.className = "msg err";
    try {
      const u = await API.register({ username: $("#r-user").value, name: $("#r-name").value, email: $("#r-mail").value, password: p1 });
      if (u.awaiting) { err.className = "msg ok"; err.textContent = "Cuenta creada. Tu entrenador tiene que aprobarla; cuando lo haga vas a poder iniciar sesión con tu correo y contraseña."; ev.target.reset(); }
      else if (u.pending) { err.className = "msg ok"; err.textContent = "Cuenta creada. Te enviamos un correo: abrí el enlace para confirmarla y después iniciá sesión."; ev.target.reset(); }
      else { await enter(u); ev.target.reset(); toggleForms(false); }
    }
    catch (e) { err.textContent = e.userMessage || "No se pudo crear la cuenta. Probá de nuevo."; }
    finally { btn.disabled = false; }
  });

  /* ---------- Actualización en vivo: lo que carga uno lo ve el otro sin recargar ---------- */
  let liveStop = null, pollTimer = null, refreshErr = false;
  const debounce = (fn, ms) => { let t; return () => { clearTimeout(t); t = setTimeout(fn, ms); }; };
  const setLive = on => document.querySelectorAll(".live").forEach(e => { e.textContent = on ? "● En vivo" : "↻ Se actualiza solo"; e.classList.toggle("on", !!on); });
  function startLive(fn) {
    stopLive(); setLive(false);
    try { liveStop = API.subscribe(debounce(fn, 600), setLive); } catch { liveStop = null; }
    pollTimer = setInterval(() => { if (!document.hidden) fn(); }, 20000); // respaldo por si falla el tiempo real
  }
  function stopLive() { if (liveStop) { liveStop(); liveStop = null; } clearInterval(pollTimer); pollTimer = null; document.querySelectorAll(".live").forEach(e => { e.textContent = ""; }); }
  const busy = () => { const a = document.activeElement; return !!(a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && a.closest("#tab-food,#tab-rit,#c-new,#c-sess,#c-task,#lib-form,#rev-form,#pw-form,#lib-dialog")); };
  async function refreshCoach() {
    if ($("#view-coach").hidden || busy() || $("#lib-dialog").open) return;
    try {
      await loadStudents();
      if (!$("#tab-rev").hidden) await loadReviews();
      if (!$("#tab-rit").hidden && !busy()) { RIT = await API.ritmos(); renderRitmos($("#rit-edit"), RIT, true); }
      if (refreshErr) { refreshErr = false; say(""); }
    } catch (e) { if (!sessionExpired(e)) { refreshErr = true; say("No se pudieron actualizar los datos. Reintentando…"); } }
  }
  async function refreshStudent() {
    if ($("#view-app").hidden || !st.user || busy()) return;
    try {
      const u = await API.me(); if (!u) { showLogin(); return; }
      if (u.plan !== st.user.plan) { st.user = u; $("#tb-st-food").textContent = u.plan === "premium" ? "Comidas" : "Comidas (Premium)"; }
      await Promise.all([loadMonth(), loadSoon(), loadTasks()]); renderAll();
      if (!$("#st-food").hidden) await loadFood();
      if (!$("#st-act").hidden) await loadMyActs();
      if (!$("#st-rit").hidden) renderRitmos($("#st-rit-grid"), await API.ritmos(), false);
    } catch (e) { sessionExpired(e); }
  }

  /* ---------- Inicio ---------- */
  (async () => {
    try { await API.init(); const u = await API.me(); u ? await enter(u) : showLogin(); }
    catch (e) { showLogin(); }
  })();
})();
