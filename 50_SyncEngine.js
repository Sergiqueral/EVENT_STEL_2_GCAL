/**
 * @fileoverview Orquestador principal de sincronización (SyncEngine).
 * Coordina la sincronización incremental (Delta) y la reconciliación periódica de borrados.
 */

var SyncEngine = (function () {
  "use strict";

  var TAG = "SyncEngine";

  /**
   * Formatea un objeto Date a formato ISO 8601 estricto con UTC (+0000 o Z) requerido por STEL Order.
   * @param {Date} date
   * @returns {string}
   */
  function toStelIsoString(date) {
    if (typeof Utilities !== "undefined" && Utilities.formatDate) {
      return Utilities.formatDate(date, "UTC", "yyyy-MM-dd'T'HH:mm:ss'+0000'");
    }
    return date.toISOString().replace(/\.\d{3}Z$/, "+0000");
  }

  /**
   * Ejecuta la sincronización incremental (Delta Sync).
   * Solo procesa los eventos que fueron creados o modificados en STEL Order desde la última ejecución.
   * @returns {Object} Resumen de métricas de la sincronización
   */
  function runDeltaSync() {
    var validation = Config.validate();
    if (!validation.isValid) {
      var err =
        "Configuración incompleta. Faltan propiedades: " +
        validation.missingKeys.join(", ");
      AppLogger.error(TAG, err);
      throw new Error("[SyncEngine] " + err);
    }

    var calendarId = Config.getStelCalendarId();
    var lastSyncUtc = Config.getLastSyncUtc();

    // Si es la primera vez que corre (o se cambió de calendario), realizamos una carga completa inicial
    if (!lastSyncUtc) {
      AppLogger.info(
        TAG,
        "Primera sincronización detectada. Realizando carga inicial de la agenda (últimos 14 días y próximos 60 días)...",
      );
      return runFullReconciliation(14, 60);
    }

    var executionStartUtc = toStelIsoString(new Date());
    var deltaEvents = StelOrderClient.getEventsDelta(calendarId, lastSyncUtc);

    var metrics = {
      total: deltaEvents.length,
      created: 0,
      updated: 0,
      deleted: 0,
      skipped: 0,
    };

    if (deltaEvents.length === 0) {
      AppLogger.info(
        TAG,
        "Sin eventos modificados en STEL Order desde " +
          lastSyncUtc +
          ". Sincronización al día.",
      );
      Config.setLastSyncUtc(executionStartUtc);
      return metrics;
    }

    deltaEvents.forEach(function (stelEvent) {
      try {
        var mapped = EventMapper.toGoogleFormat(stelEvent, null, calendarId);

        // Ventana de búsqueda local alrededor del evento (±3 días)
        var searchStart = new Date(mapped.startDate);
        searchStart.setDate(searchStart.getDate() - 3);
        var searchEnd = new Date(mapped.endDate);
        searchEnd.setDate(searchEnd.getDate() + 3);

        var existingEvents = GoogleCalendarClient.getEventsInWindow(
          searchStart,
          searchEnd,
        );
        var matchedGoogleEvent = null;

        for (var i = 0; i < existingEvents.length; i++) {
          var meta = EventMapper.extractMetadata(
            existingEvents[i].getDescription(),
          );
          if (meta.stelId === mapped.stelId) {
            if (
              meta.stelCalendarId &&
              mapped.stelCalendarId &&
              String(meta.stelCalendarId) !== String(mapped.stelCalendarId)
            ) {
              continue;
            }
            matchedGoogleEvent = existingEvents[i];
            break;
          }
        }

        // Caso 1: Evento marcado como borrado en STEL Order
        if (stelEvent.deleted) {
          if (matchedGoogleEvent) {
            GoogleCalendarClient.deleteEvent(matchedGoogleEvent, mapped.stelId);
            metrics.deleted++;
          } else {
            metrics.skipped++;
          }
          return;
        }

        // Caso 2: Evento ya existe en Google Calendar
        if (matchedGoogleEvent) {
          var currentMeta = EventMapper.extractMetadata(
            matchedGoogleEvent.getDescription(),
          );
          if (currentMeta.hash === mapped.hash) {
            AppLogger.debug(
              TAG,
              "Evento sin cambios detectados (Hash idéntico): " + mapped.stelId,
            );
            metrics.skipped++;
          } else {
            GoogleCalendarClient.updateEvent(matchedGoogleEvent, mapped);
            metrics.updated++;
          }
        } else {
          // Caso 3: Evento nuevo
          GoogleCalendarClient.createEvent(mapped);
          metrics.created++;
        }
      } catch (eventErr) {
        AppLogger.error(
          TAG,
          "Error procesando evento STEL ID " +
            stelEvent.id +
            ": " +
            eventErr.message,
        );
      }
    });

    Config.setLastSyncUtc(executionStartUtc);
    AppLogger.info(TAG, "Sincronización Delta completada.", metrics);
    return metrics;
  }

  /**
   * Reconciliación completa de ventana activa.
   * Descarga todos los eventos en [-daysPast, +daysFuture] y elimina en Google los que ya no existan en STEL.
   * @param {number} [daysPast=7]
   * @param {number} [daysFuture=30]
   * @returns {Object}
   */
  function runFullReconciliation(daysPast, daysFuture) {
    var pDays = daysPast || Config.DEFAULTS.RECONCILIATION_DAYS_PAST;
    var fDays = daysFuture || Config.DEFAULTS.RECONCILIATION_DAYS_FUTURE;

    AppLogger.info(
      TAG,
      "Iniciando Reconciliación Completa (Ventana: -" +
        pDays +
        "d a +" +
        fDays +
        "d)",
    );

    var now = new Date();
    var windowStart = new Date(now);
    windowStart.setDate(now.getDate() - pDays);
    windowStart.setHours(0, 0, 0, 0);

    var windowEnd = new Date(now);
    windowEnd.setDate(now.getDate() + fDays);
    windowEnd.setHours(23, 59, 59, 999);

    var startIso = toStelIsoString(windowStart);
    var endIso = toStelIsoString(windowEnd);
    var calendarId = Config.getStelCalendarId();

    var stelEvents = StelOrderClient.getEventsRange(
      calendarId,
      startIso,
      endIso,
    );
    var googleEvents = GoogleCalendarClient.getEventsInWindow(
      windowStart,
      windowEnd,
    );

    // Mapear eventos de Google que tienen STEL_ID
    var googleEventsByStelId = {};
    googleEvents.forEach(function (gEvent) {
      var meta = EventMapper.extractMetadata(gEvent.getDescription());
      if (meta.stelId) {
        googleEventsByStelId[meta.stelId] = {
          event: gEvent,
          hash: meta.hash,
          stelCalendarId: meta.stelCalendarId,
        };
      }
    });

    var activeStelIds = {};
    var metrics = {
      stelTotal: stelEvents.length,
      googleTotal: Object.keys(googleEventsByStelId).length,
      created: 0,
      updated: 0,
      deleted: 0,
      unmodified: 0,
    };

    var startTimeMs = Date.now();
    var maxBudgetMs = 270000; // 4.5 minutos para evitar timeout en Google Apps Script

    // 1. Crear o actualizar eventos vigentes de STEL
    for (var sIdx = 0; sIdx < stelEvents.length; sIdx++) {
      if (Date.now() - startTimeMs > maxBudgetMs) {
        AppLogger.warn(
          TAG,
          "Límite de tiempo preventivo alcanzado durante carga masiva (" +
            sIdx +
            "/" +
            stelEvents.length +
            "). El progreso se ha guardado.",
        );
        break;
      }

      var stelEvent = stelEvents[sIdx];
      if (stelEvent.deleted) continue;

      var mapped = EventMapper.toGoogleFormat(stelEvent, null, calendarId);
      activeStelIds[mapped.stelId] = true;

      var existing = googleEventsByStelId[mapped.stelId];
      if (existing) {
        if (existing.hash === mapped.hash) {
          metrics.unmodified++;
        } else {
          GoogleCalendarClient.updateEvent(existing.event, mapped);
          metrics.updated++;
        }
      } else {
        GoogleCalendarClient.createEvent(mapped);
        metrics.created++;
      }
    }

    // 2. Eliminar eventos huérfanos en Google que fueron borrados en STEL
    // BLINDAJE CRÍTICO: Solo eliminamos eventos si pertenecen al mismo STEL_CALENDAR_ID
    // (o si no tienen etiqueta de calendario por haber sido creados en versiones anteriores).
    // Si pertenecen a otro calendario de STEL, ¡NO SE BORRAN!
    Object.keys(googleEventsByStelId).forEach(function (stelId) {
      var item = googleEventsByStelId[stelId];
      if (
        item.stelCalendarId &&
        String(item.stelCalendarId) !== String(calendarId)
      ) {
        AppLogger.debug(
          TAG,
          "Respetando evento de otro calendario STEL (" +
            item.stelCalendarId +
            "): " +
            stelId,
        );
        return;
      }

      if (!activeStelIds[stelId]) {
        GoogleCalendarClient.deleteEvent(
          item.event,
          stelId,
        );
        metrics.deleted++;
      }
    });

    Config.setLastSyncUtc(toStelIsoString(now));
    AppLogger.info(
      TAG,
      "Reconciliación Completa finalizada con éxito.",
      metrics,
    );
    return metrics;
  }

  /**
   * Elimina de Google Calendar los eventos generados por STEL Order en un rango de fechas.
   * Si se especifica targetStelCalendarId, solo elimina los eventos originados por ese calendario de STEL.
   * Incluye control preventivo de tiempo para evitar exceder el límite de Apps Script.
   * @param {number} [daysPast=60]
   * @param {number} [daysFuture=180]
   * @param {number|string} [targetStelCalendarId]
   * @param {number} [maxExecutionMs=240000] Límite preventivo de tiempo en milisegundos (default: 4 min)
   * @returns {{deleted: number, totalScanned: number, hasMore: boolean}}
   */
  function purgeStelEvents(daysPast, daysFuture, targetStelCalendarId, maxExecutionMs) {
    var pDays = typeof daysPast === "number" ? daysPast : 60;
    var fDays = typeof daysFuture === "number" ? daysFuture : 180;
    var budgetMs = typeof maxExecutionMs === "number" ? maxExecutionMs : 240000;

    var now = new Date();
    var windowStart = new Date(now);
    windowStart.setDate(now.getDate() - pDays);
    windowStart.setHours(0, 0, 0, 0);

    var windowEnd = new Date(now);
    windowEnd.setDate(now.getDate() + fDays);
    windowEnd.setHours(23, 59, 59, 999);

    AppLogger.info(
      TAG,
      "Iniciando purgado de eventos STEL en ventana [-" +
        pDays +
        "d, +" +
        fDays +
        "d]. Filtro calendario STEL: " +
        (targetStelCalendarId || "TODOS"),
    );

    var googleEvents = GoogleCalendarClient.getEventsInWindow(
      windowStart,
      windowEnd,
    );
    var deletedCount = 0;
    var startTime = Date.now();
    var hasMore = false;

    for (var i = 0; i < googleEvents.length; i++) {
      if (Date.now() - startTime > budgetMs) {
        AppLogger.warn(
          TAG,
          "Límite de tiempo preventivo alcanzado durante el purgado (" +
            deletedCount +
            " eliminados de " +
            i +
            " examinados). Se continuará en el siguiente lote.",
        );
        hasMore = true;
        break;
      }

      var gEvent = googleEvents[i];
      var meta = EventMapper.extractMetadata(gEvent.getDescription());
      if (meta.isStelSync) {
        if (
          !targetStelCalendarId ||
          targetStelCalendarId === "all" ||
          !meta.stelCalendarId ||
          String(meta.stelCalendarId) === String(targetStelCalendarId)
        ) {
          GoogleCalendarClient.deleteEvent(gEvent, meta.stelId);
          deletedCount++;
        }
      }
    }

    AppLogger.info(
      TAG,
      "Lote de purgado finalizado. Total eventos STEL eliminados en esta pasada: " +
        deletedCount +
        ". Quedan pendientes: " +
        (hasMore ? "SÍ" : "NO"),
    );

    return {
      deleted: deletedCount,
      totalScanned: googleEvents.length,
      hasMore: hasMore,
    };
  }

  return {
    runDeltaSync: runDeltaSync,
    runFullReconciliation: runFullReconciliation,
    purgeStelEvents: purgeStelEvents,
  };
})();
