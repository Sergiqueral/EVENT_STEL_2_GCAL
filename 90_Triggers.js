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
 * Tarea en segundo plano para carga masiva lanzada desde la interfaz de usuario.
 * Dispone de hasta 6 minutos de tiempo de ejecución (evitando el límite de 30s del Add-on).
 */
function runOneTimeReconciliation() {
  AppLogger.info("Trigger", "Iniciando carga masiva en segundo plano...");
  try {
    var triggers = ScriptApp.getProjectTriggers();
    for (var i = 0; i < triggers.length; i++) {
      if (triggers[i].getHandlerFunction() === "runOneTimeReconciliation") {
        ScriptApp.deleteTrigger(triggers[i]);
      }
    }
  } catch (cleanErr) {
    AppLogger.warn(
      "Trigger",
      "Aviso al limpiar trigger temporal: " + cleanErr.message,
    );
  }

  try {
    var res = SyncEngine.runFullReconciliation(30, 90);
    AppLogger.info(
      "Trigger",
      "Carga masiva en segundo plano finalizada con éxito.",
      res,
    );
  } catch (err) {
    AppLogger.error(
      "Trigger",
      "Fallo en carga masiva en segundo plano: " + err.message,
    );
  }
}

/**
 * Tarea en segundo plano para purga masiva lanzada desde la interfaz de usuario con repetidor automático.
 * Dispone de hasta 6 minutos por ciclo y, si aún quedan eventos por borrar,
 * se auto-reprograma de inmediato para continuar sin que el usuario tenga que hacer nada.
 */
function runOneTimePurge() {
  AppLogger.info(
    "Trigger",
    "Iniciando purga de eventos STEL en segundo plano con repetidor...",
  );
  try {
    var triggers = ScriptApp.getProjectTriggers();
    for (var i = 0; i < triggers.length; i++) {
      if (triggers[i].getHandlerFunction() === "runOneTimePurge") {
        ScriptApp.deleteTrigger(triggers[i]);
      }
    }
  } catch (cleanErr) {
    AppLogger.warn(
      "Trigger",
      "Aviso al limpiar trigger temporal de purga: " + cleanErr.message,
    );
  }

  try {
    // Purgar de -60 a +180 días con presupuesto de seguridad de 4 minutos (240.000 ms)
    var res = SyncEngine.purgeStelEvents(60, 180, null, 240000);
    AppLogger.info("Trigger", "Lote de purga en segundo plano finalizado.", res);

    if (res.hasMore) {
      AppLogger.info(
        "Trigger",
        "Aún quedan eventos pendientes (" +
          res.deleted +
          " borrados en esta pasada). Auto-programando siguiente lote de purga...",
      );
      ScriptApp.newTrigger("runOneTimePurge")
        .timeBased()
        .after(1000)
        .create();
    } else {
      Config.setLastSyncUtc(null);
      AppLogger.info(
        "Trigger",
        "🎉 Purga masiva completada al 100%. Puntero de sincronización reseteado.",
      );
    }
  } catch (err) {
    AppLogger.error(
      "Trigger",
      "Fallo en purga en segundo plano: " + err.message,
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
 * Carga e importa TODOS los eventos programados en la agenda de STEL Order
 * (ventana activa: últimos 14 días y próximos 60 días).
 */
function cargarTodaLaAgenda() {
  AppLogger.info(
    "Manual",
    "Iniciando volcado completo de la agenda STEL a Google...",
  );
  var res = SyncEngine.runFullReconciliation(14, 60);
  Logger.log("==================================================");
  Logger.log("🎉 CARGA DE AGENDA COMPLETADA:");
  Logger.log("Eventos en STEL Order: " + res.stelTotal);
  Logger.log("Eventos Creados en Google: " + res.created);
  Logger.log("Eventos Actualizados: " + res.updated);
  Logger.log("Eventos Sin Cambios: " + res.unmodified);
  Logger.log("Eventos Eliminados: " + res.deleted);
  Logger.log("==================================================");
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
 * Comprueba si la sincronización automática periódica (Time-driven triggers) está activa.
 * @returns {boolean}
 */
function isAutomaticSyncActive() {
  try {
    var triggers = ScriptApp.getProjectTriggers();
    for (var i = 0; i < triggers.length; i++) {
      if (triggers[i].getHandlerFunction() === "runScheduledDeltaSync") {
        return true;
      }
    }
  } catch (e) {}
  return false;
}

/**
 * Alterna (pausa o activa) la sincronización automática.
 * @returns {boolean} Nuevo estado: true si quedó activo, false si se pausó.
 */
function toggleAutomaticSync() {
  if (isAutomaticSyncActive()) {
    uninstallSyncTriggers();
    return false;
  } else {
    installSyncTriggers();
    return true;
  }
}

/**
 * Función interactiva para eliminar de Google Calendar todos los eventos generados por STEL Order.
 * Util para revertir importaciones erróneas o cambiar de calendario sin dejar duplicados/huérfanos.
 * @param {number} [daysPast=60]
 * @param {number} [daysFuture=180]
 */
function purgarEventosDeStel(daysPast, daysFuture) {
  var p = daysPast || 60;
  var f = daysFuture || 180;
  Logger.log("Iniciando purga de eventos STEL en ventana [-" + p + "d, +" + f + "d]...");
  var res = SyncEngine.purgeStelEvents(p, f, null, 240000);
  Logger.log("==================================================");
  Logger.log("🧹 PURGA COMPLETADA (Lote actual):");
  Logger.log("Eventos de Google analizados: " + res.totalScanned);
  Logger.log("Eventos STEL eliminados: " + res.deleted);
  Logger.log("¿Quedan más eventos pendientes?: " + (res.hasMore ? "SÍ (ejecuta runOneTimePurge para completar en segundo plano)" : "NO, todo limpio"));
  Logger.log("==================================================");
  if (!res.hasMore) {
    Config.setLastSyncUtc(null);
  }
}

/**
 * Resetea el puntero de última sincronización a null para forzar que la próxima ejecución
 * verifique y recargue todos los eventos.
 */
function resetLastSyncPointer() {
  Config.setLastSyncUtc(null);
  Logger.log("🔄 Puntero de última sincronización reseteado. La próxima sincronización será completa.");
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
  Config.setLastSyncUtc(null); // Resetea el puntero de última sincronización
  Logger.log("✅ Propiedades configuradas correctamente.");
  Logger.log("STEL_CALENDAR_ID: " + stelCalendarId);
  Logger.log("GOOGLE_CALENDAR_ID: " + googleCalendarId);
}

/**
 * Función lista para ejecutar con un clic. Guarda tus credenciales en ScriptProperties.
 * Configurado para:
 *  - STEL Order: "Serio Queral Tolós" [ID: 123377]
 *  - Google Calendar: "Eventos" (Principal) [squeral@serveix.me]
 */
function guardarMiConfiguracion() {
  var apiKey = "xS801JxNqMtiIJSOHwQarUfiw31ZU3o3j970S8TO";
  var stelCalendarId = 123377; // 👉 "Serio Queral Tolós"
  var googleCalendarId = "squeral@serveix.me";

  setupInitialConfiguration(apiKey, stelCalendarId, googleCalendarId);
  Logger.log(
    "🎉 Configuración actualizada para 'Serio Queral Tolós' [ID: 123377].",
  );
}
