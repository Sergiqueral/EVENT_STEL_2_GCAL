# STEL Order <-> Google Calendar Sync (MVP)

Sistema de sincronización desatendido, eficiente y sin deuda técnica entre **STEL Order** y **Google Calendar**, diseñado para Google Apps Script (V8 runtime) siguiendo una arquitectura modular y desacoplada (idéntica a la filosofía del repositorio `Dashboard`).

---

## 🎯 Principios de Diseño

1. **Un solo calendario mapeado:** Sincroniza 1 calendario de STEL Order con 1 calendario de Google Calendar.
2. **Stateless (Sin Base de Datos Externa):** El ID de STEL Order y la firma del contenido se persisten de forma autocontenida como metadatos en la descripción del evento de Google (`[STEL_SYNC]...[/STEL_SYNC]`). Cero costes de infraestructura y auto-reparable ante reinicios.
3. **STEL Order como Fuente de Verdad:** Sincronización unidireccional estricta (STEL Order → Google Calendar). Garantiza la integridad de las relaciones de negocio de STEL (clientes, incidencias, órdenes de trabajo y estados).
4. **Sincronización Incremental (Delta Sync) de Mínimo Consumo:** Utiliza el filtro nativo `utc-last-modification-date` de STEL Order. Cada ejecución cada 5 minutos consume solo 1 llamada HTTP si no hay cambios, respetando holgadamente los límites de cuota (60 req/min).
5. **Reconciliación Periódica:** Un barrido diario sobre la ventana de trabajo activa (`[-7 días, +30 días]`) detecta y purga de Google Calendar los eventos eliminados en STEL Order.

---

## 📁 Estructura del Proyecto

```text
calendar-sing-google-stel/
├── 00_Config.js           # Parámetros globales y lectura de ScriptProperties
├── 05_Logger.js           # Logger estructurado (DEBUG, INFO, WARN, ERROR)
├── 10_Http.js             # Capa de transporte con cabeceras APIKEY y control de errores
├── 20_StelOrderClient.js  # Cliente de eventos y calendarios de STEL Order
├── 30_GoogleCalendarClient.js # Adaptador para CalendarApp (CRUD y búsqueda)
├── 40_EventMapper.js      # Normalizador de datos (fechas, timezone, all-day y hash)
├── 50_SyncEngine.js       # Orquestador de Delta Sync y Reconciliación
├── 90_Triggers.js         # Entrypoints e instalador de disparadores temporales
├── appsscript.json        # Manifiesto de Apps Script (V8, Timezone, Permisos)
└── README.md
```

---

## 🚀 Guía de Instalación y Puesta en Marcha

### 1. Despliegue en Google Apps Script
Puedes subir estos archivos a un proyecto de Google Apps Script:
* **Opción A (Recomendada con Clasp):**
  ```bash
  npm install -g @google/clasp
  clasp login
  clasp create --title "STEL-Google-Calendar-Sync" --type standalone
  clasp push
  ```
* **Opción B (Manual):** Crea un nuevo proyecto en [script.google.com](https://script.google.com) y copia los archivos con sus nombres exactos.

### 2. Configurar Propiedades del Script
En el editor de Apps Script, puedes configurar las credenciales de dos formas:

#### Forma Rápida (Ejecutando la función de ayuda en `90_Triggers.js`):
Ejecuta la función `setupInitialConfiguration` pasando tus credenciales:
```javascript
function setup() {
  setupInitialConfiguration(
    "xS801JxNqMtiIJSOHwQarUfiw31ZU3o3j970S8TO",
    34722, // ID numérico de tu calendario en STEL Order
    "c_xxxxxxxx@group.calendar.google.com" // ID de Google Calendar (o 'primary')
  );
}
```

#### Forma Manual (Desde Configuración de Proyecto):
Entra en **Configuración del proyecto** > **Propiedades de la secuencia de comandos** y añade:
* `STEL_APIKEY`: Tu clave secreta API de STEL Order.
* `STEL_CALENDAR_ID`: ID numérico del calendario en STEL Order (ej: `34722`).
* `GOOGLE_CALENDAR_ID`: ID del calendario de Google (ej: `primary` o el correo del calendario de equipo).

### 3. Prueba de Sincronización Manual
1. En la barra superior de funciones del editor, selecciona `runManualSync`.
2. Pulsa **Ejecutar**.
3. Acepta los permisos de Google Calendar y peticiones externas.
4. Revisa los registros en la pestaña **Registro de ejecución**. Deberías ver los eventos sincronizados.

### 4. Activar Automatización Desatendida
1. Selecciona la función `installSyncTriggers` en el selector de funciones.
2. Pulsa **Ejecutar**.
3. Esto configurará automáticamente:
   * **`runScheduledDeltaSync`**: Ejecución incremental cada **5 minutos**.
   * **`runScheduledReconciliation`**: Reconciliación y limpieza de borrados una vez al día a las **02:00 AM**.

---

## 🔍 Formato de Metadatos en Google Calendar

Cada evento creado en Google Calendar contendrá al pie de su descripción:

```text
[Descripción del evento en STEL Order]

---
📌 Sincronizado desde STEL Order (No editar aquí)
[STEL_SYNC]
STEL_ID:9018002
HASH:a1b2c3d4e5f6
[/STEL_SYNC]
```

* **`STEL_ID`**: Vincula de forma permanente el evento con su registro en STEL Order.
* **`HASH`**: Checksum de los campos relevantes (`subject`, `description`, `location`, `start-date`, `end-date`, `all-day`, `event-state`). Si el evento no ha cambiado en STEL, el SyncEngine evita peticiones innecesarias de actualización en Google Calendar.

