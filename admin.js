/* Panel de administración: acceso con Google, solicitudes de reserva, disponibilidad y administradores.
   Un administrador es un documento en "admins" cuyo ID es su correo en minúsculas. */
import { getFirestore, collection, doc, getDoc, getDocs, setDoc, deleteDoc, query, orderBy, limit, runTransaction, serverTimestamp }
  from "https://www.gstatic.com/firebasejs/11.0.2/firebase-firestore.js";
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged }
  from "https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js";
import { getApp } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-app.js";
import { REF, HOY, MIN_BASE, MIN_TOPE, sumar, bonita, dibujarMes, cambiarMes, cargar, aplicar, actual } from "./reservas.js";

const app = getApp(), db = getFirestore(app), auth = getAuth(app);
const $ = (id) => document.getElementById(id);
const aviso = (id, t, tipo) => { $(id).textContent = t; $(id).className = "adminmsg " + (tipo || ""); };
const falla = (id, err) => {
  console.error(err);
  aviso(id, err.code === "permission-denied" ? "Sin permiso. Revisa que tu cuenta sea administradora y que las reglas nuevas estén publicadas."
    : "No se pudo completar (" + (err.code || err.message) + ").", "err");
};
const nuevo = (tag, texto, clase) => { const e = document.createElement(tag); if (texto) e.textContent = texto; if (clase) e.className = clase; return e; };
const boton = (texto, accion) => {
  const b = nuevo("button", texto, "mini"); b.type = "button";
  b.onclick = async () => { b.disabled = true; try { await accion(); } finally { b.disabled = false; } };
  return b;
};

/* ---- Disponibilidad ---- */
let mesAdm = HOY.slice(0, 7);
const cambios = new Map();   // fecha -> true (ocupar) | false (liberar)

function pintarMes() {
  dibujarMes($("admMes"), mesAdm, "es", (b, f) => {
    const guardada = actual().ocupadas.has(f);
    const ocu = cambios.has(f) ? cambios.get(f) : guardada;
    if (ocu) b.classList.add("ocu");
    if (cambios.has(f)) b.classList.add("pend");
    b.setAttribute("aria-pressed", String(ocu));
    b.disabled = f < HOY;
    b.onclick = () => {
      if (!ocu === guardada) cambios.delete(f); else cambios.set(f, !ocu);
      aviso("admMsg", cambios.size ? "Hay cambios sin guardar." : ""); pintarMes();
    };
  }, (paso) => { mesAdm = cambiarMes(mesAdm, paso); pintarMes(); });
}

/* Lee lo último guardado y escribe dentro de la misma transacción (dos admins no se pisan). */
async function guardarCalendario(cambiar) {
  let datos;
  await runTransaction(db, async (t) => {
    const snap = await t.get(REF);
    const previo = snap.exists() ? snap.data() : {};
    const set = new Set(previo.ocupadas || []);
    const extra = await cambiar(t, set);
    datos = { minNoches: (extra && extra.minNoches) || previo.minNoches || MIN_BASE, ocupadas: [...set].filter((f) => f >= HOY).sort() };
    t.set(REF, Object.assign({ actualizado: serverTimestamp() }, datos));
  });
  aplicar(datos); pintarMes();
}

$("admGuardar").onclick = async () => {
  const min = Number($("admMin").value);
  if (!Number.isInteger(min) || min < MIN_BASE || min > MIN_TOPE) return aviso("admMsg", "La estadía mínima debe ser de " + MIN_BASE + " a " + MIN_TOPE + " noches.", "err");
  aviso("admMsg", "Guardando…");
  try {
    await guardarCalendario((t, set) => { cambios.forEach((ocu, f) => ocu ? set.add(f) : set.delete(f)); return { minNoches: min }; });
    cambios.clear(); pintarMes();
    aviso("admMsg", "Guardado. Ya se ve en la página.", "ok");
  } catch (err) { falla("admMsg", err); }
};

/* ---- Solicitudes de reserva ---- */
const nochesDe = (s) => Array.from({ length: s.nights }, (_, i) => sumar(s.arrival, i));

async function resolver(id, estado) {
  const ref = doc(db, "inquiries", id);
  try {
    await guardarCalendario(async (t, set) => {
      const snap = await t.get(ref);
      const s = snap.data(), antes = s.status || "pendiente";
      if (estado === "confirmada") {
        if (antes === "confirmada") return;
        if (nochesDe(s).some((f) => set.has(f))) throw new Error("esas fechas ya tienen noches ocupadas");
        nochesDe(s).forEach((f) => set.add(f));
      } else if (antes === "confirmada") nochesDe(s).forEach((f) => set.delete(f));
      t.update(ref, { status: estado, statusAt: serverTimestamp() });
    });
    aviso("solMsg", "Solicitud " + estado + ".", "ok");
    await listarSolicitudes();
  } catch (err) { falla("solMsg", err); }
}

async function listarSolicitudes() {
  const cont = $("solLista");
  try {
    const snap = await getDocs(query(collection(db, "inquiries"), orderBy("createdAt", "desc"), limit(50)));
    cont.textContent = snap.docs.length ? "" : "Todavía no hay solicitudes.";
    snap.docs.forEach((d) => {
      const s = d.data(), estado = s.status || "pendiente";
      const item = nuevo("div", "", "adm-item");
      item.append(
        nuevo("b", s.name + " · " + estado),
        nuevo("span", bonita(s.arrival, "es") + " a " + bonita(sumar(s.arrival, s.nights), "es") + " · " + s.nights + " noches"),
        nuevo("span", [s.phone, s.email, s.language].filter(Boolean).join(" · ")));
      if (s.message) item.append(nuevo("span", s.message));
      const acts = nuevo("div", "", "adm-acts");
      if (estado !== "confirmada") acts.append(boton("Confirmar fechas", () => resolver(d.id, "confirmada")));
      if (estado === "pendiente") acts.append(boton("Rechazar", () => resolver(d.id, "rechazada")));
      if (estado === "confirmada") acts.append(boton("Cancelar reserva", async () => {
        if (confirm("¿Cancelar la reserva y liberar esas noches?")) await resolver(d.id, "cancelada");
      }));
      const wa = nuevo("a", "WhatsApp", "mini");
      wa.href = "https://wa.me/" + String(s.phone).replace(/\D/g, ""); wa.target = "_blank"; wa.rel = "noopener";
      acts.append(wa); item.append(acts); cont.append(item);
    });
  } catch (err) { falla("solMsg", err); }
}

/* ---- Administradores ---- */
async function listarAdmins() {
  const cont = $("usrLista");
  try {
    const snap = await getDocs(collection(db, "admins"));
    cont.textContent = "";
    snap.docs.forEach((d) => {
      const item = nuevo("div", "", "adm-item fila");
      const yo = d.id === auth.currentUser.email;
      item.append(nuevo("span", d.id + (yo ? " (tú)" : "")));
      if (!yo) item.append(boton("Quitar", async () => {
        if (!confirm("¿Quitar a " + d.id + " como administrador?")) return;
        try { await deleteDoc(doc(db, "admins", d.id)); aviso("usrMsg", "Administrador quitado.", "ok"); await listarAdmins(); }
        catch (err) { falla("usrMsg", err); }
      }));
      cont.append(item);
    });
  } catch (err) { falla("usrMsg", err); }
}

$("usrForm").onsubmit = async (e) => {
  e.preventDefault();
  const correo = $("usrCorreo").value.trim().toLowerCase();
  if (!/^[^@\s/]+@[^@\s/]+\.[^@\s/]+$/.test(correo)) return aviso("usrMsg", "Escribe un correo válido.", "err");
  try {
    await setDoc(doc(db, "admins", correo), { agregadoPor: auth.currentUser.email, creado: serverTimestamp() });
    $("usrCorreo").value = ""; aviso("usrMsg", "Administrador agregado.", "ok"); await listarAdmins();
  } catch (err) { falla("usrMsg", err); }
};

/* ---- Sesión ---- */
const avisarRol = (es) => document.dispatchEvent(new CustomEvent("adminchange", { detail: es }));

$("admEntrar").onclick = async () => {
  try { await signInWithPopup(auth, new GoogleAuthProvider()); }
  catch (err) { falla("sesMsg", err); }
};
$("admSalir").onclick = () => signOut(auth);

onAuthStateChanged(auth, async (user) => {
  $("admEntrar").hidden = !!user;
  $("admSesion").hidden = !user;
  $("admBody").hidden = true;
  avisarRol(false);
  cambios.clear(); aviso("sesMsg", "");
  $("solLista").textContent = $("usrLista").textContent = "";
  if (!user) return;
  $("admQuien").textContent = user.email;
  try {
    if (!(await getDoc(doc(db, "admins", user.email))).exists()) return aviso("sesMsg", "Esta cuenta no es administradora. Pide a un administrador que la agregue.", "err");
  } catch (err) { return falla("sesMsg", err); }
  $("admBody").hidden = false;
  avisarRol(true);
  await cargar();
  $("admMin").value = actual().minNoches;
  pintarMes();
  listarSolicitudes(); listarAdmins();
});
