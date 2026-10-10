/**
 * @fileoverview Configuración global y gestión de parámetros para la sincronización STEL Order <-> Google Calendar.
 * Patrón Namespace IIFE para evitar contaminación del scope global en Google Apps Script.
 */

var Config = (function () {
  "use strict";

  var SCRIPT_PROPERTIES = PropertiesService.getScriptProperties();

  var KEYS = {
    STEL_APIKEY: "STEL_APIKEY",
    STEL_CALENDAR_ID: "STEL_CALENDAR_ID",
    GOOGLE_CALENDAR_ID: "GOOGLE_CALENDAR_ID",
    LAST_SYNC_UTC: "LAST_SYNC_UTC",
    LOG_LEVEL: "LOG_LEVEL",
    TIMEZONE: "TIMEZONE",
  };

  var DEFAULTS = {
    STEL_API_BASE_URL: "https://app.stelorder.com/app",
    RECONCILIATION_DAYS_PAST: 30,
    RECONCILIATION_DAYS_FUTURE: 90,
    HTTP_TIMEOUT_MS: 30000,
    DEFAULT_LOG_LEVEL: "INFO",
    DEFAULT_TIMEZONE: "Europe/Madrid",
    DELTA_FALLBACK_HOURS: 24,
  };

  /**
   * Obtiene una propiedad de ScriptProperties con validación de obligatoriedad.
   * @param {string} key Nombre de la propiedad
   * @param {boolean} isRequired Si true, arroja error cuando la clave no existe
   * @param {string} [fallbackValue] Valor por defecto si no es obligatoria
   * @returns {string}
   */
  function getProperty(key, isRequired, fallbackValue) {
    var val = SCRIPT_PROPERTIES.getProperty(key);
    if (!val || val.trim() === "") {
      if (isRequired) {
        throw new Error(
          "[Config] Falta configurar la propiedad obligatoria: " + key,
        );
      }
      return fallbackValue || "";
    }
    return val.trim();
  }

  /**
   * Guarda o actualiza una propiedad en ScriptProperties.
   * @param {string} key
   * @param {string} value
   */
  function setProperty(key, value) {
    if (value === null || value === undefined) {
      SCRIPT_PROPERTIES.deleteProperty(key);
    } else {
      SCRIPT_PROPERTIES.setProperty(key, String(value).trim());
    }
  }

  /**
   * Valida que todas las configuraciones esenciales existan.
   * @returns {{isValid: boolean, missingKeys: string[]}}
   */
  function validate() {
    var missing = [];
    [KEYS.STEL_APIKEY, KEYS.STEL_CALENDAR_ID, KEYS.GOOGLE_CALENDAR_ID].forEach(
      function (k) {
        var val = SCRIPT_PROPERTIES.getProperty(k);
        if (!val || val.trim() === "") {
          missing.push(k);
        }
      },
    );

    return {
      isValid: missing.length === 0,
      missingKeys: missing,
    };
  }

  return {
    KEYS: KEYS,
    DEFAULTS: DEFAULTS,

    getStelApiKey: function () {
      return getProperty(KEYS.STEL_APIKEY, true);
    },

    getStelCalendarId: function () {
      return parseInt(getProperty(KEYS.STEL_CALENDAR_ID, true), 10);
    },

    setStelCalendarId: function (calendarId) {
      setProperty(KEYS.STEL_CALENDAR_ID, calendarId);
    },

    getGoogleCalendarId: function () {
      return getProperty(KEYS.GOOGLE_CALENDAR_ID, true);
    },

    setGoogleCalendarId: function (calendarId) {
      setProperty(KEYS.GOOGLE_CALENDAR_ID, calendarId);
    },

    getLastSyncUtc: function () {
      return getProperty(KEYS.LAST_SYNC_UTC, false, null);
    },

    setLastSyncUtc: function (utcIsoString) {
      setProperty(KEYS.LAST_SYNC_UTC, utcIsoString);
    },

    getLogLevel: function () {
      return getProperty(
        KEYS.LOG_LEVEL,
        false,
        DEFAULTS.DEFAULT_LOG_LEVEL,
      ).toUpperCase();
    },

    getTimeZone: function () {
      var scriptTz = "";
      try {
        if (typeof Session !== "undefined" && Session.getScriptTimeZone) {
          scriptTz = Session.getScriptTimeZone();
        }
      } catch (e) {}
      return getProperty(
        KEYS.TIMEZONE,
        false,
        scriptTz || DEFAULTS.DEFAULT_TIMEZONE,
      );
    },

    setTimeZone: function (tz) {
      setProperty(KEYS.TIMEZONE, tz);
    },

    setInitialConfig: function (apiKey, stelCalendarId, googleCalendarId, timeZone) {
      setProperty(KEYS.STEL_APIKEY, apiKey);
      setProperty(KEYS.STEL_CALENDAR_ID, stelCalendarId);
      setProperty(KEYS.GOOGLE_CALENDAR_ID, googleCalendarId);
      if (timeZone) {
        setProperty(KEYS.TIMEZONE, timeZone);
      }
    },

    validate: validate,
  };
})();
