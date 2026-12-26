# Habitación Ejecutiva Sabana Norte

Sitio de reserva directa (una sola página HTML) con Firebase Firestore.

## Administración (`#panel`)

Se entra con Google. Una cuenta administradora puede:

- subir, ordenar, ocultar y borrar fotos y videos;
- confirmar, rechazar o cancelar solicitudes de reserva (confirmar bloquea las noches);
- marcar noches ocupadas y fijar la estadía mínima (2 a 30 noches);
- agregar o quitar otros administradores.

## Activación (una sola vez, en la consola de Firebase), antes de unir el pull request

1. Authentication → Sign-in method → habilitar **Google**.
2. Authentication → Settings → Authorized domains → agregar `habitacionejecutivasabana.vercel.app`.
3. Firestore → crear la colección `admins` con un documento cuyo ID sea tu correo de Google en minúsculas.
4. Firestore → Reglas → pegar y publicar `firestore.rules`.

Al publicar las reglas, el panel anterior con PIN deja de poder subir o borrar: une el pull request enseguida.

## Galería

Las fotos se reducen en el teléfono (máx. 1600 px) y se guardan en Firestore
(`galeria` y `galeria_full`; videos en `galeria_video`).
