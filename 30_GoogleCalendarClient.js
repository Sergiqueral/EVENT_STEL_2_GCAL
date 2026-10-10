/**
 * @fileoverview Adaptador para Google Calendar (vía CalendarApp).
 * Encapsula la interacción directa con los eventos de Google, su creación, actualización y eliminación.
 */

var GoogleCalendarClient = (function () {
  "use strict";

  var TAG = "GoogleCalendarClient";
  var cachedCalendar = null;
  var cachedCalendarId = null;

  /**
   * Resetea la caché en memoria del calendario.
   */
  function resetCache() {
    cachedCalendar = null;
    cachedCalendarId = null;
  }

  /**
   * Obtiene la instancia del calendario de Google configurado (con caché en memoria).
   * @returns {GoogleAppsScript.Calendar.Calendar}
   */
  function getCalendar() {
    var calendarId = Config.getGoogleCalendarId();
    if (cachedCalendar && cachedCalendarId === calendarId) {
      return cachedCalendar;
    }

    var cal = null;
    if (calendarId === "primary") {
      cal = CalendarApp.getDefaultCalendar();
    } else {
      cal = CalendarApp.getCalendarById(calendarId);
      if (!cal) {
        var defaultCal = CalendarApp.getDefaultCalendar();
        if (defaultCal && defaultCal.getId() === calendarId) {
          cal = defaultCal;
        }
      }
    }

    if (!cal) {
      AppLogger.error(
        TAG,
        "No se encontró el calendario de Google con ID: " + calendarId,
      );
      throw new Error(
        "[GoogleCalendarClient] Calendario de Google no accesible o no existe: " +
          calendarId,
      );
    }
    cachedCalendar = cal;
    cachedCalendarId = calendarId;
    return cal;
  }

  /**
   * Obtiene el nombre amigable del calendario actualmente configurado.
   * @returns {string}
   */
  function getCurrentCalendarName() {
    try {
      var cal = getCalendar();
      return cal ? cal.getName() : "Desconocido";
    } catch (e) {
      return "No accesible (" + Config.getGoogleCalendarId() + ")";
    }
  }

  /**
   * Obtiene todos los eventos de Google Calendar comprendidos entre dos fechas.
   * @param {Date} startDate
   * @param {Date} endDate
   * @returns {Array<GoogleAppsScript.Calendar.CalendarEvent>}
   */
  function getEventsInWindow(startDate, endDate) {
    var cal = getCalendar();
    AppLogger.debug(
      TAG,
      "Consultando eventos Google entre " +
        startDate.toISOString() +
        " y " +
        endDate.toISOString(),
    );
    return cal.getEvents(startDate, endDate);
  }

  /**
   * Crea un nuevo evento en Google Calendar a partir del objeto normalizado.
   * @param {Object} mapped
   * @returns {GoogleAppsScript.Calendar.CalendarEvent}
   */
  function createEvent(mapped) {
    var cal = getCalendar();
    var options = {
      description: mapped.description,
      location: mapped.location,
    };

    var createdEvent;
    if (mapped.allDay) {
      // Evento de día completo (1 día o multi-día)
      var isMultiDay =
        mapped.endDate &&
        mapped.endDate.getTime() - mapped.startDate.getTime() >=
          24 * 60 * 60 * 1000;
      if (isMultiDay) {
        createdEvent = cal.createAllDayEvent(
          mapped.title,
          mapped.startDate,
          mapped.endDate,
          options,
        );
      } else {
        createdEvent = cal.createAllDayEvent(
          mapped.title,
          mapped.startDate,
          options,
        );
      }
    } else {
      // Evento con horas específicas
      createdEvent = cal.createEvent(
        mapped.title,
        mapped.startDate,
        mapped.endDate,
        options,
      );
    }

    AppLogger.debug(
      TAG,
      'Evento creado en Google Calendar: "' +
        mapped.title +
        '" [STEL_ID: ' +
        mapped.stelId +
        "]",
    );
    return createdEvent;
  }

  /**
   * Actualiza las propiedades de un evento existente en Google Calendar.
   * @param {GoogleAppsScript.Calendar.CalendarEvent} googleEvent
   * @param {Object} mapped
   */
  function updateEvent(googleEvent, mapped) {
    googleEvent.setTitle(mapped.title);
    googleEvent.setDescription(mapped.description);
    googleEvent.setLocation(mapped.location);

    if (mapped.allDay) {
      var isMultiDay =
        mapped.endDate &&
        mapped.endDate.getTime() - mapped.startDate.getTime() >=
          24 * 60 * 60 * 1000;
      if (isMultiDay) {
        googleEvent.setAllDayDates(mapped.startDate, mapped.endDate);
      } else {
        googleEvent.setAllDayDate(mapped.startDate);
      }
    } else {
      googleEvent.setTime(mapped.startDate, mapped.endDate);
    }

    AppLogger.debug(
      TAG,
      'Evento actualizado en Google Calendar: "' +
        mapped.title +
        '" [STEL_ID: ' +
        mapped.stelId +
        "]",
    );
  }

  /**
   * Elimina un evento de Google Calendar.
   * @param {GoogleAppsScript.Calendar.CalendarEvent} googleEvent
   * @param {string|number} [stelId] Identificador opcional para trazabilidad
   */
  function deleteEvent(googleEvent, stelId) {
    var title = googleEvent.getTitle();
    googleEvent.deleteEvent();
    AppLogger.debug(
      TAG,
      'Evento eliminado de Google Calendar: "' +
        title +
        '" [STEL_ID: ' +
        (stelId || "desconocido") +
        "]",
    );
  }

  /**
   * Obtiene todos los calendarios disponibles en la cuenta de Google del usuario.
   * @returns {Array<GoogleAppsScript.Calendar.Calendar>}
   */
  function getAllCalendars() {
    return CalendarApp.getAllCalendars();
  }

  return {
    getCalendar: getCalendar,
    getEventsInWindow: getEventsInWindow,
    createEvent: createEvent,
    updateEvent: updateEvent,
    deleteEvent: deleteEvent,
    getAllCalendars: getAllCalendars,
    resetCache: resetCache,
    getCurrentCalendarName: getCurrentCalendarName,
  };
})();
