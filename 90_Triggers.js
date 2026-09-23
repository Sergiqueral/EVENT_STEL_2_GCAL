/**
 * @fileoverview Puntos de entrada para los disparadores temporales de Google Apps Script (Triggers).
 * Gestiona la instalación, desinstalación y ejecución automática desatendida.
 */

/**
 * Función principal disparada cada 5 o 10 minutos por el Time-driven trigger.
 */
function runScheduledDeltaSync() {
  AppLogger.info("Trigger", "Iniciando ejecución programada de Delta Sync.");
  try {
    var res = SyncEngine.runDeltaSync();
    AppLogger.info("Trigger", "Delta Sync completado satisfactoriamente.", res);
  } catch (err) {
    AppLogger.error("Trigger", "Fallo crítico en Delta Sync: " + err.message);
  }
}

/**
 * Función disparada periódicamente (ej. una vez al día) para reconciliar borrados.
 */
function runScheduledReconciliation() {
  AppLogger.info(
    "Trigger",
    "Iniciando ejecución programada de Reconciliación Completa.",
  );
  try {
    var res = SyncEngine.runFullReconciliation(7, 30);
    AppLogger.info(
      "Trigger",
      "Reconciliación completada satisfactoriamente.",
      res,
    );
  } catch (err) {
    AppLogger.error(
      "Trigger",
      "Fallo crítico en Reconciliación: " + err.message,
    );
  }
}

/**
 * Ejecución manual interactiva desde el editor de Apps Script.
 */
function runManualSync() {
  AppLogger.info("Manual", "Iniciando sincronización manual interactiva.");
  var res = SyncEngine.runDeltaSync();
  Logger.log(
    "Resultado de Sincronización Manual: " + JSON.stringify(res, null, 2),
  );
}

/**
 * Instala automáticamente los disparadores temporales recomendados:
 * - Delta Sync cada 5 minutos.
 * - Reconciliación completa cada medianoche (01:00 - 02:00).
 */
function installSyncTriggers() {
  uninstallSyncTriggers(); // Eliminar anteriores para evitar duplicados

  // 1. Trigger de sincronización incremental cada 5 minutos
  ScriptApp.newTrigger("runScheduledDeltaSync")
    .timeBased()
    .everyMinutes(5)
    .create();

  // 2. Trigger de reconciliación diaria
  ScriptApp.newTrigger("runScheduledReconciliation")
    .timeBased()
    .atHour(2)
    .everyDays(1)
    .create();

  AppLogger.info(
    "TriggerSetup",
    "Disparadores de sincronización instalados correctamente.",
  );
  Logger.log(
    "✅ Disparadores instalados con éxito (Delta cada 5 min, Reconciliación a las 02:00)",
  );
}

/**
 * Desinstala todos los disparadores configurados por este script.
 */
function uninstallSyncTriggers() {
  var triggers = ScriptApp.getProjectTriggers();
  var count = 0;

  for (var i = 0; i < triggers.length; i++) {
    var fn = triggers[i].getHandlerFunction();
    if (fn === "runScheduledDeltaSync" || fn === "runScheduledReconciliation") {
      ScriptApp.deleteTrigger(triggers[i]);
      count++;
    }
  }

  AppLogger.info(
    "TriggerSetup",
    "Disparadores eliminados. Total retirados: " + count,
  );
  Logger.log("🗑️ Se han desinstalado " + count + " disparadores previos.");
}

/**
 * Función asistente para configurar rápidamente las credenciales desde el editor sin entrar a Propiedades del Proyecto.
 * @param {string} apiKey Clave secreta APIKEY de STEL Order
 * @param {number|string} stelCalendarId ID numérico del calendario en STEL Order
 * @param {string} googleCalendarId ID del calendario en Google (ej. 'primary' o 'xxxx@group.calendar.google.com')
 */
function setupInitialConfiguration(apiKey, stelCalendarId, googleCalendarId) {
  if (!apiKey || !stelCalendarId || !googleCalendarId) {
    throw new Error(
      "Debes proporcionar apiKey, stelCalendarId y googleCalendarId.",
    );
  }

  Config.setInitialConfig(apiKey, stelCalendarId, googleCalendarId);
  Logger.log("✅ Propiedades configuradas correctamente.");
  Logger.log("STEL_CALENDAR_ID: " + stelCalendarId);
  Logger.log("GOOGLE_CALENDAR_ID: " + googleCalendarId);
}

/**
 * Función lista para ejecutar con un clic. Guarda tus credenciales en ScriptProperties.
 * Elige el ID del calendario de STEL que deseas sincronizar con 'squeral@serveix.me':
 *  - 123378 -> "SERVEIX"
 *  - 123377 -> "Serio Queral Tolós"
 *  - 123306 -> "Personal"
 *  - 152338 -> "Andrea Bonastre Vilas"
 *  - 152788 -> "Imrane Ben Aicha"
 */
function guardarMiConfiguracion() {
  var apiKey = "xS801JxNqMtiIJSOHwQarUfiw31ZU3o3j970S8TO";
  var stelCalendarId = 123378; // 👈 Modifica aquí si prefieres otro (ej. 123306 o 123377)
  var googleCalendarId = "squeral@serveix.me";

  setupInitialConfiguration(apiKey, stelCalendarId, googleCalendarId);
  Logger.log(
    "🎉 Listo. Ahora puedes ejecutar 'runManualSync' o 'installSyncTriggers'.",
  );
}
