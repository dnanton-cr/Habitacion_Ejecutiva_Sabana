/* Calendario de disponibilidad y estadía mínima.
   Datos: reservas_config/publico = { minNoches, ocupadas: ["AAAA-MM-DD"] }  (cada fecha es una NOCHE ocupada)
   Lectura pública; escritura solo para administradores con Google (ver firestore.rules). */
import { getApp } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-app.js";
import { getFirestore, doc, getDoc, runTransaction, serverTimestamp } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-firestore.js";
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js";

const app = getApp();
const db = getFirestore(app);
const REF = doc(db, "reservas_config", "publico");
const $ = (id) => document.getElementById(id);
const MIN_BASE = 2, MIN_TOPE = 30;   // las tarifas publicadas empiezan en 2 noches

/* orden: en, pt, de, it */
I18N.add({
  "Reservar": ["Book", "Reservar", "Buchen", "Prenota"],
  "Elige tu fecha de llegada": ["Choose your arrival date", "Escolha a data de chegada", "Wähle dein Anreisedatum", "Scegli la data di arrivo"],
  "Ahora elige tu fecha de salida": ["Now choose your departure date", "Agora escolha a data de saída", "Wähle jetzt dein Abreisedatum", "Ora scegli la data di partenza"],
  "Cargando disponibilidad…": ["Loading availability…", "Carregando disponibilidade…", "Verfügbarkeit wird geladen…", "Caricamento disponibilità…"],
  "No pudimos cargar la disponibilidad. Elige tus fechas y las confirmamos por WhatsApp.": ["We couldn't load availability. Choose your dates and we'll confirm them on WhatsApp.", "Não foi possível carregar a disponibilidade. Escolha as datas e confirmamos por WhatsApp.", "Verfügbarkeit konnte nicht geladen werden. Wähle deine Daten, wir bestätigen sie per WhatsApp.", "Impossibile caricare la disponibilità. Scegli le date e le confermiamo su WhatsApp."],
  "Libre": ["Free", "Livre", "Frei", "Libero"],
  "Ocupada": ["Booked", "Ocupada", "Belegt", "Occupata"],
  "Tu estadía": ["Your stay", "Sua estadia", "Dein Aufenthalt", "Il tuo soggiorno"],
  "Borrar fechas": ["Clear dates", "Limpar datas", "Daten löschen", "Cancella date"],
  "Mes anterior": ["Previous month", "Mês anterior", "Voriger Monat", "Mese precedente"],
  "Mes siguiente": ["Next month", "Próximo mês", "Nächster Monat", "Mese successivo"],
  "Estadía mínima: {n} noches": ["Minimum stay: {n} nights", "Estadia mínima: {n} noites", "Mindestaufenthalt: {n} Nächte", "Soggiorno minimo: {n} notti"],
  "{a} a {b} · {n} noches": ["{a} to {b} · {n} nights", "{a} a {b} · {n} noites", "{a} bis {b} · {n} Nächte", "{a} – {b} · {n} notti"],
  "Total estimado con IVA: {t}": ["Estimated total incl. VAT: {t}", "Total estimado com IVA: {t}", "Geschätzter Gesamtpreis inkl. MwSt.: {t}", "Totale stimato con IVA: {t}"],
  "Para más de 30 noches te cotizamos por WhatsApp.": ["For more than 30 nights we'll send you a quote on WhatsApp.", "Para mais de 30 noites enviamos um orçamento por WhatsApp.", "Für mehr als 30 Nächte senden wir dir ein Angebot per WhatsApp.", "Per più di 30 notti ti inviamo un preventivo su WhatsApp."],
  "Elige en el calendario tu fecha de llegada y de salida.": ["Choose your arrival and departure dates on the calendar.", "Escolha no calendário as datas de chegada e saída.", "Wähle An- und Abreise im Kalender.", "Scegli arrivo e partenza nel calendario."],
  "La estadía mínima es de {n} noches.": ["The minimum stay is {n} nights.", "A estadia mínima é de {n} noites.", "Der Mindestaufenthalt beträgt {n} Nächte.", "Il soggiorno minimo è di {n} notti."],
  "Precios en dólares (USD) para 1 persona. Estadía mínima de {n} noches. Se aplica siempre la tarifa más conveniente para el huésped.": ["Prices in US dollars (USD) for 1 person. Minimum stay {n} nights. The best rate for the guest always applies.", "Preços em dólares (USD) para 1 pessoa. Estadia mínima de {n} noites. Aplica-se sempre a tarifa mais vantajosa para o hóspede.", "Preise in US-Dollar (USD) für 1 Person. Mindestaufenthalt {n} Nächte. Es gilt immer der günstigste Tarif für den Gast.", "Prezzi in dollari (USD) per 1 persona. Soggiorno minimo {n} notti. Si applica sempre la tariffa più conveniente per l'ospite."],
  "La estadía mínima es de {n} noches. Entre más noches reserves, menor es el precio por noche.": ["The minimum stay is {n} nights. The more nights you book, the lower the nightly price.", "A estadia mínima é de {n} noites. Quanto mais noites, menor o preço por noite.", "Der Mindestaufenthalt beträgt {n} Nächte. Je länger du buchst, desto günstiger die Nacht.", "Il soggiorno minimo è di {n} notti. Più notti prenoti, più basso è il prezzo per notte."],
  "Precios en dólares (USD) con IVA 13% incluido. Estadía mínima de {n} noches. Sin parqueo privado.": ["Prices in US dollars (USD), 13% VAT included. Minimum stay {n} nights. No private parking.", "Preços em dólares (USD) com IVA de 13% incluído. Estadia mínima de {n} noites. Sem estacionamento privado.", "Preise in US-Dollar (USD) inkl. 13% MwSt. Mindestaufenthalt {n} Nächte. Kein privater Parkplatz.", "Prezzi in dollari (USD) IVA 13% inclusa. Soggiorno minimo {n} notti. Senza parcheggio privato."]
});

/* ---- Fechas como texto AAAA-MM-DD, calculadas en UTC para no correrse de día ---- */
const HOY = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Costa_Rica" }).format(new Date());
const aFecha = (s) => new Date(s + "T00:00:00Z");
const aTexto = (d) => d.toISOString().slice(0, 10);
const sumar = (s, n) => { const d = aFecha(s); d.setUTCDate(d.getUTCDate() + n); return aTexto(d); };
const noches = (a, b) => Math.round((aFecha(b) - aFecha(a)) / 86400000);
const bonita = (s, lang) => aFecha(s).toLocaleDateString(lang, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const limitarMin = (n) => Math.min(MIN_TOPE, Math.max(MIN_BASE, parseInt(n, 10) || MIN_BASE));

let minNoches = MIN_BASE, ocupadas = new Set(), estado = "cargando";
let llegada = null, salida = null;
const FIN = sumar(HOY, 365);

/* ---- Dibujo de un mes (lo usan el público y el panel) ---- */
function dibujarMes(cont, mes, lang, celda, mover) {
  cont.textContent = "";
  const primero = aFecha(mes + "-01");
  const cab = document.createElement("div"); cab.className = "cal-cab";
  const flecha = (txt, paso, etiqueta, off) => {
    const b = document.createElement("button"); b.type = "button"; b.textContent = txt; b.disabled = off;
    b.setAttribute("aria-label", etiqueta); b.onclick = () => mover(paso); return b;
  };
  const tit = document.createElement("b");
  tit.textContent = primero.toLocaleDateString(lang, { month: "long", year: "numeric", timeZone: "UTC" });
  cab.append(
    flecha("‹", -1, I18N.t("Mes anterior"), mes <= HOY.slice(0, 7)), tit,
    flecha("›", 1, I18N.t("Mes siguiente"), mes >= FIN.slice(0, 7)));
  const grid = document.createElement("div"); grid.className = "cal-grid";
  for (let i = 0; i < 7; i++) {            // 2024-01-01 fue lunes
    const s = document.createElement("small");
    s.textContent = aFecha(sumar("2024-01-01", i)).toLocaleDateString(lang, { weekday: "narrow", timeZone: "UTC" });
    grid.append(s);
  }
  for (let i = 0; i < (primero.getUTCDay() + 6) % 7; i++) grid.append(document.createElement("span"));
  for (let f = mes + "-01"; f.startsWith(mes); f = sumar(f, 1)) {
    const b = document.createElement("button"); b.type = "button"; b.textContent = Number(f.slice(8));
    b.dataset.f = f; b.setAttribute("aria-label", bonita(f, lang));
    celda(b, f); grid.append(b);
  }
  cont.append(cab, grid);
}
const cambiarMes = (mes, paso) => { const d = aFecha(mes + "-01"); d.setUTCMonth(d.getUTCMonth() + paso); return aTexto(d).slice(0, 7); };

/* ---- Reglas de selección ---- */
const libres = (a, n) => { for (let i = 0; i < n; i++) if (ocupadas.has(sumar(a, i))) return false; return true; };
const sirveLlegada = (f) => f >= HOY && f <= FIN && libres(f, minNoches);
const sirveSalida = (f) => llegada && !salida && f <= sumar(FIN, 1) && noches(llegada, f) >= minNoches && libres(llegada, noches(llegada, f));

let mesPub = HOY.slice(0, 7);
function pintar() {
  const lang = I18N.lang;
  dibujarMes($("calMes"), mesPub, lang, (b, f) => {
    const ocupada = ocupadas.has(f);
    if (ocupada) { b.classList.add("ocu"); b.setAttribute("aria-label", bonita(f, lang) + " · " + I18N.t("Ocupada")); }
    if (llegada && (f === llegada || f === salida)) b.classList.add("sel");
    if (salida && f > llegada && f < salida) b.classList.add("rango");
    // Un día ocupado sí puede ser día de salida (se sale en la mañana).
    b.disabled = estado === "cargando" || !(sirveSalida(f) || sirveLlegada(f) || f === llegada);
    b.onclick = () => elegir(f);
  }, (paso) => { mesPub = cambiarMes(mesPub, paso); pintar(); });

  $("calMin").textContent = I18N.t("Estadía mínima: {n} noches", { n: minNoches });
  $("calLibre").textContent = I18N.t("Libre");
  $("calOcupada").textContent = I18N.t("Ocupada");
  $("calBorrar").textContent = I18N.t("Borrar fechas");
  $("calBorrar").hidden = !llegada;
  $("calAviso").textContent = estado === "cargando" ? I18N.t("Cargando disponibilidad…")
    : estado === "error" ? I18N.t("No pudimos cargar la disponibilidad. Elige tus fechas y las confirmamos por WhatsApp.") : "";

  let texto = I18N.t(llegada ? "Ahora elige tu fecha de salida" : "Elige tu fecha de llegada");
  if (salida) {
    const n = noches(llegada, salida);
    texto = I18N.t("{a} a {b} · {n} noches", { a: bonita(llegada, lang), b: bonita(salida, lang), n: n }) + "\n" +
      (n <= 30 ? I18N.t("Total estimado con IVA: {t}", { t: "$" + (window.precio(n).total / 100).toFixed(2) })
               : I18N.t("Para más de 30 noches te cotizamos por WhatsApp."));
  }
  $("calResumen").textContent = texto;
  $("arrival").value = salida ? llegada : "";
  $("nightsIn").value = salida ? noches(llegada, salida) : "";
}
function elegir(f) {
  if (sirveSalida(f)) salida = f;
  else if (sirveLlegada(f)) { llegada = f; salida = null; }
  else { llegada = salida = null; }
  pintar();
  const b = $("calMes").querySelector('[data-f="' + f + '"]'); if (b && !b.disabled) b.focus();
}
function limpiar() { llegada = salida = null; pintar(); }
$("calBorrar").onclick = limpiar;
$("inquiryForm").addEventListener("reset", () => setTimeout(limpiar, 0));
document.addEventListener("langchange", () => { pintar(); textosMin(); });

/* Textos de la página que mencionan la estadía mínima */
function textosMin() {
  document.querySelectorAll("[data-min]").forEach((el) => { el.textContent = I18N.t(el.dataset.min, { n: minNoches }); });
}

function aplicar(datos) {
  minNoches = limitarMin(datos.minNoches);
  ocupadas = new Set(Array.isArray(datos.ocupadas) ? datos.ocupadas : []);
  window.minNoches = minNoches;
  if (llegada && (!libres(llegada, salida ? noches(llegada, salida) : minNoches) || (salida && noches(llegada, salida) < minNoches))) llegada = salida = null;
  textosMin(); pintar();
  document.dispatchEvent(new CustomEvent("minchange", { detail: { min: minNoches } }));
}

async function cargar() {
  try {
    const snap = await getDoc(REF);
    estado = "ok";
    aplicar(snap.exists() ? snap.data() : {});
  } catch (err) { console.error(err); estado = "error"; aplicar({}); }
}

/* ---- Panel: disponibilidad (solo administradores con Google) ---- */
const auth = getAuth(app);
let mesAdm = HOY.slice(0, 7);
const cambios = new Map();   // fecha -> true (ocupar) | false (liberar)
const aviso = (t, tipo) => { $("admMsg").textContent = t; $("admMsg").className = "adminmsg " + (tipo || ""); };

function pintarAdmin() {
  dibujarMes($("admMes"), mesAdm, "es", (b, f) => {
    const ocu = cambios.has(f) ? cambios.get(f) : ocupadas.has(f);
    if (ocu) b.classList.add("ocu");
    if (cambios.has(f)) b.classList.add("pend");
    b.setAttribute("aria-pressed", String(ocu));
    b.disabled = f < HOY;
    b.onclick = () => {
      if (!ocu === ocupadas.has(f)) cambios.delete(f); else cambios.set(f, !ocu);
      aviso("Hay cambios sin guardar."); pintarAdmin();
    };
  }, (paso) => { mesAdm = cambiarMes(mesAdm, paso); pintarAdmin(); });
}

$("admEntrar").onclick = async () => {
  try { await signInWithPopup(auth, new GoogleAuthProvider()); }
  catch (err) { console.error(err); aviso("No se pudo iniciar sesión (" + (err.code || err.message) + ").", "err"); }
};
$("admSalir").onclick = () => signOut(auth);

onAuthStateChanged(auth, async (user) => {
  $("admEntrar").hidden = !!user;
  $("admBody").hidden = !user;
  cambios.clear();
  if (!user) return aviso("");
  $("admQuien").textContent = user.email;
  await cargar();
  if (estado === "error") aviso("No se pudo leer la disponibilidad. Publica las reglas nuevas de Firestore.", "err");
  $("admMin").value = minNoches;
  pintarAdmin();
});

$("admGuardar").onclick = async () => {
  const min = Number($("admMin").value);
  if (!Number.isInteger(min) || min < MIN_BASE || min > MIN_TOPE) return aviso("La estadía mínima debe ser de " + MIN_BASE + " a " + MIN_TOPE + " noches.", "err");
  $("admGuardar").disabled = true;
  aviso("Guardando…");
  try {
    let nuevo;
    await runTransaction(db, async (t) => {   // parte de lo último guardado, por si hay dos administradores
      const snap = await t.get(REF);
      const set = new Set(snap.exists() ? snap.data().ocupadas : []);
      cambios.forEach((ocu, f) => ocu ? set.add(f) : set.delete(f));
      nuevo = { minNoches: min, ocupadas: [...set].filter((f) => f >= HOY).sort() };
      t.set(REF, Object.assign({ actualizado: serverTimestamp() }, nuevo));
    });
    cambios.clear(); estado = "ok"; aplicar(nuevo); pintarAdmin();
    aviso("Guardado. Ya se ve en la página.", "ok");
  } catch (err) {
    console.error(err);
    aviso(err.code === "permission-denied"
      ? "La cuenta " + auth.currentUser.email + " no tiene permiso. Agrégala en Firestore, colección «admins»."
      : "No se pudo guardar (" + (err.code || err.message) + ").", "err");
  } finally { $("admGuardar").disabled = false; }
};

window.minNoches = minNoches;
textosMin(); pintar(); cargar();
