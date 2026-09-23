/**
 * @fileoverview Cliente de Dominio para interactuar con los recursos de Calendario y Eventos de STEL Order.
 */

var StelOrderClient = (function () {
  "use strict";

  var TAG = "StelOrderClient";

  /**
   * Construye la URL base para recursos.
   * @param {string} resourcePath ej: '/events'
   * @returns {string}
   */
  function buildUrl(resourcePath) {
    return Config.DEFAULTS.STEL_API_BASE_URL + resourcePath;
  }

  /**
   * Obtiene eventos modificados desde una fecha UTC dada (Sincronización Delta).
   * @param {number} calendarId ID numérico del calendario en STEL
   * @param {string} sinceUtcIso Fecha ISO 8601 (ej. "2026-09-23T18:00:00+0000")
   * @returns {Array<Object>} Lista de eventos modificados o creados
   */
  function getEventsDelta(calendarId, sinceUtcIso) {
    AppLogger.info(
      TAG,
      "Consultando delta de eventos para calendario " +
        calendarId +
        " desde UTC: " +
        sinceUtcIso,
    );

    var allEvents = [];
    var limit = 500;
    var start = 0;
    var hasMore = true;

    while (hasMore) {
      var query =
        "?calendar-id=" +
        encodeURIComponent(calendarId) +
        "&utc-last-modification-date=" +
        encodeURIComponent(sinceUtcIso) +
        "&limit=" +
        limit +
        "&start=" +
        start;

      var url = buildUrl("/events") + query;
      var batch = HttpClient.get(url);

      if (Array.isArray(batch) && batch.length > 0) {
        allEvents = allEvents.concat(batch);
        start += batch.length;
        hasMore = batch.length === limit;
      } else {
        hasMore = false;
      }
    }

    AppLogger.info(
      TAG,
      "Delta obtenido con éxito. Total eventos: " + allEvents.length,
    );
    return allEvents;
  }

  /**
   * Obtiene todos los eventos comprendidos en un rango de fechas de inicio/fin (Reconciliación).
   * @param {number} calendarId
   * @param {string} startIso Fecha inicio rango ISO (ej. "2026-09-16T00:00:00+0000")
   * @param {string} endIso Fecha fin rango ISO (ej. "2026-10-23T23:59:59+0000")
   * @returns {Array<Object>} Lista de eventos en el rango
   */
  function getEventsRange(calendarId, startIso, endIso) {
    AppLogger.info(
      TAG,
      "Consultando eventos en ventana [" +
        startIso +
        " -> " +
        endIso +
        "] para calendario " +
        calendarId,
    );

    var allEvents = [];
    var limit = 500;
    var start = 0;
    var hasMore = true;

    while (hasMore) {
      var query =
        "?calendar-id=" +
        encodeURIComponent(calendarId) +
        "&start-date=" +
        encodeURIComponent(startIso) +
        "&end-date=" +
        encodeURIComponent(endIso) +
        "&limit=" +
        limit +
        "&start=" +
        start;

      var url = buildUrl("/events") + query;
      var batch = HttpClient.get(url);

      if (Array.isArray(batch) && batch.length > 0) {
        allEvents = allEvents.concat(batch);
        start += batch.length;
        hasMore = batch.length === limit;
      } else {
        hasMore = false;
      }
    }

    AppLogger.info(TAG, "Ventana obtenida. Total eventos: " + allEvents.length);
    return allEvents;
  }

  /**
   * Obtiene la información de un calendario específico para validar su existencia y permisos.
   * @param {number} calendarId
   * @returns {Object|null}
   */
  function getCalendar(calendarId) {
    var url = buildUrl("/calendars/" + calendarId);
    try {
      var res = HttpClient.get(url);
      if (Array.isArray(res) && res.length > 0) {
        return res[0];
      }
      return res;
    } catch (e) {
      AppLogger.warn(
        TAG,
        "No se pudo obtener el calendario " + calendarId + ": " + e.message,
      );
      return null;
    }
  }

  /**
   * Obtiene un evento por su ID único.
   * @param {number} eventId
   * @returns {Object|null}
   */
  function getEventById(eventId) {
    var url = buildUrl("/events/" + eventId);
    try {
      var res = HttpClient.get(url);
      if (Array.isArray(res) && res.length > 0) {
        return res[0];
      }
      return res;
    } catch (e) {
      AppLogger.warn(
        TAG,
        "No se pudo obtener el evento " + eventId + ": " + e.message,
      );
      return null;
    }
  }

  /**
   * Obtiene la lista de todos los calendarios disponibles en STEL Order.
   * @returns {Array<Object>}
   */
  function getAllCalendars() {
    var url = buildUrl("/calendars?limit=100");
    try {
      var res = HttpClient.get(url);
      return Array.isArray(res) ? res : [];
    } catch (e) {
      AppLogger.error(TAG, "Error al listar calendarios de STEL: " + e.message);
      return [];
    }
  }

  return {
    getEventsDelta: getEventsDelta,
    getEventsRange: getEventsRange,
    getCalendar: getCalendar,
    getAllCalendars: getAllCalendars,
    getEventById: getEventById,
  };
})();
