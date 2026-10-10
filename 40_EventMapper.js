/**
 * @fileoverview Normalizador y transformador puro de esquemas entre STEL Order y Google Calendar.
 * Incluye cálculo de firma de contenido (hash) e inyección/extracción de metadatos de sincronización.
 */

var EventMapper = (function () {
  "use strict";

  var METADATA_PREFIX =
    "\n\n---\n📌 Sincronizado desde STEL Order (No editar aquí)\n[STEL_SYNC]";
  var METADATA_SUFFIX = "[/STEL_SYNC]";

  /**
   * Calcula un hash SHA-256 o checksum rápido de los campos clave de un evento.
   * Permite detectar si el evento ha cambiado realmente antes de invocar a CalendarApp.
   * @param {Object} rawStel
   * @returns {string} Hash hexadecimal
   */
  function computeHash(rawStel) {
    var signature = [
      rawStel.subject || "",
      rawStel.description || "",
      rawStel.location || "",
      rawStel["start-date"] || "",
      rawStel["end-date"] || "",
      rawStel["all-day"] ? "1" : "0",
      rawStel["event-state"] || "",
      "v3",
    ].join("|");

    try {
      if (typeof Utilities !== "undefined" && Utilities.computeDigest) {
        var digest = Utilities.computeDigest(
          Utilities.DigestAlgorithm.SHA_256,
          signature,
        );
        var hex = "";
        for (var i = 0; i < digest.length; i++) {
          var b = digest[i];
          if (b < 0) b += 256;
          var h = b.toString(16);
          if (h.length === 1) h = "0" + h;
          hex += h;
        }
        return hex;
      }
    } catch (e) {
      // Fallback a checksum básico
    }

    // Checksum JS estándar por compatibilidad
    var hash = 0;
    for (var j = 0; j < signature.length; j++) {
      var char = signature.charCodeAt(j);
      hash = (hash << 5) - hash + char;
      hash = hash & hash;
    }
    return Math.abs(hash).toString(16);
  }

  /**
   * Genera la descripción final inyectando el bloque de metadatos de sincronización.
   * @param {string} baseDescription
   * @param {number|string} stelId
   * @param {string} hash
   * @param {number|string} [stelCalendarId]
   * @returns {string}
   */
  function buildDescriptionWithMetadata(
    baseDescription,
    stelId,
    hash,
    stelCalendarId,
  ) {
    var cleanBase = (baseDescription || "").trim();
    var calLine = stelCalendarId
      ? "\nSTEL_CALENDAR_ID:" + stelCalendarId
      : "";
    var metadataBlock =
      METADATA_PREFIX +
      "\nSTEL_ID:" +
      stelId +
      calLine +
      "\nHASH:" +
      hash +
      "\n" +
      METADATA_SUFFIX;
    return cleanBase ? cleanBase + metadataBlock : metadataBlock.trim();
  }

  /**
   * Extrae los metadatos (ID de STEL, ID de calendario y hash) de la descripción de un evento de Google.
   * Soporta tanto el nuevo formato estructurado como el formato heredado STEL_ID:xxxx.
   * @param {string} description
   * @returns {{stelId: string|null, stelCalendarId: string|null, hash: string|null, isStelSync: boolean}}
   */
  function extractMetadata(description) {
    if (!description) {
      return {
        stelId: null,
        stelCalendarId: null,
        hash: null,
        isStelSync: false,
      };
    }

    // Formato estructurado [STEL_SYNC] ... [/STEL_SYNC]
    var syncBlockMatch = description.match(
      /\[STEL_SYNC\]([\s\S]*?)\[\/STEL_SYNC\]/i,
    );
    if (syncBlockMatch) {
      var block = syncBlockMatch[1];
      var idMatch = block.match(/STEL_ID:\s*(\d+)/i);
      var calMatch = block.match(/STEL_CALENDAR_ID:\s*(\d+)/i);
      var hashMatch = block.match(/HASH:\s*([a-f0-9]+)/i);
      return {
        stelId: idMatch ? idMatch[1] : null,
        stelCalendarId: calMatch ? calMatch[1] : null,
        hash: hashMatch ? hashMatch[1] : null,
        isStelSync: true,
      };
    }

    // Compatibilidad con formato simple STEL_ID:12345
    var legacyMatch = description.match(/STEL_ID:(\d+(?:\.\d+)?)/i);
    if (legacyMatch) {
      return {
        stelId: legacyMatch[1],
        stelCalendarId: null,
        hash: null,
        isStelSync: true,
      };
    }

    return {
      stelId: null,
      stelCalendarId: null,
      hash: null,
      isStelSync: false,
    };
  }

  /**
   * Parsea una fecha de STEL Order preservando exactamente la hora de pared
   * en la zona horaria objetivo (por defecto 'Europe/Madrid').
   * Utiliza Utilities.parseDate nativo de Google Apps Script para anclar la hora
   * exacta a la zona horaria independientemente del servidor cloud donde se ejecute.
   * @param {string|Date} dateInput
   * @param {string} [timeZone]
   * @returns {Date}
   */
  function parseStelDate(dateInput, timeZone) {
    if (!dateInput) return new Date();
    if (dateInput instanceof Date) return dateInput;

    var str = String(dateInput).trim();
    // Extrae los componentes numéricos ignorando cualquier offset (+0000, Z, etc.)
    var match = str.match(
      /^(\d{4})[^\d](\d{2})[^\d](\d{2})[T\s](\d{2})[^\d](\d{2})(?:[^\d](\d{2}))?/,
    );
    if (!match) {
      return new Date(str);
    }

    var year = match[1];
    var month = match[2];
    var day = match[3];
    var hour = match[4];
    var minute = match[5];
    var second = match[6] || "00";

    var tz =
      timeZone ||
      (typeof Config !== "undefined" && Config.getTimeZone
        ? Config.getTimeZone()
        : "Europe/Madrid");

    var cleanDateStr =
      year + "-" + month + "-" + day + " " + hour + ":" + minute + ":" + second;

    // En Google Apps Script, Utilities.parseDate garantiza la hora exacta en la zona horaria indicada
    if (typeof Utilities !== "undefined" && Utilities.parseDate) {
      try {
        return Utilities.parseDate(
          cleanDateStr,
          tz,
          "yyyy-MM-dd HH:mm:ss",
        );
      } catch (e) {
        // Fallback
      }
    }

    // Fallback con cálculo exacto de offset dinámico si estuviera disponible Utilities.formatDate
    if (typeof Utilities !== "undefined" && Utilities.formatDate) {
      try {
        var baseUtc = new Date(
          Date.UTC(
            parseInt(year, 10),
            parseInt(month, 10) - 1,
            parseInt(day, 10),
            parseInt(hour, 10),
            parseInt(minute, 10),
            parseInt(second, 10),
          ),
        );
        var formattedInTz = Utilities.formatDate(
          baseUtc,
          tz,
          "yyyy-MM-dd HH:mm:ss",
        );
        var parts = formattedInTz.match(
          /^(\d{4})-(\d{2})-(\d{2})\s(\d{2}):(\d{2}):(\d{2})$/,
        );
        if (parts) {
          var tzUtcTime = Date.UTC(
            parseInt(parts[1], 10),
            parseInt(parts[2], 10) - 1,
            parseInt(parts[3], 10),
            parseInt(parts[4], 10),
            parseInt(parts[5], 10),
            parseInt(parts[6], 10),
          );
          var offsetMs = tzUtcTime - baseUtc.getTime();
          return new Date(baseUtc.getTime() - offsetMs);
        }
      } catch (err) {}
    }

    // Fallback estándar en entornos JS locales
    return new Date(
      parseInt(year, 10),
      parseInt(month, 10) - 1,
      parseInt(day, 10),
      parseInt(hour, 10),
      parseInt(minute, 10),
      parseInt(second, 10),
    );
  }

  /**
   * Transforma un evento en bruto de la API de STEL Order al formato normalizado de Google Calendar.
   * @param {Object} stelEvent
   * @param {string} [optionalTimeZone]
   * @param {number|string} [optionalStelCalendarId]
   * @returns {Object} Evento mapeado listo para GoogleCalendarClient
   */
  function toGoogleFormat(stelEvent, optionalTimeZone, optionalStelCalendarId) {
    var stelId = String(stelEvent.id);
    var hash = computeHash(stelEvent);
    var allDay = Boolean(stelEvent["all-day"]);
    var tz =
      optionalTimeZone ||
      (typeof Config !== "undefined" && Config.getTimeZone
        ? Config.getTimeZone()
        : "Europe/Madrid");

    var stelCalendarId =
      optionalStelCalendarId ||
      stelEvent["calendar-id"] ||
      stelEvent.calendarId ||
      (typeof Config !== "undefined" && Config.getStelCalendarId
        ? Config.getStelCalendarId()
        : null);

    var startDate = parseStelDate(stelEvent["start-date"], tz);
    var endDate = parseStelDate(stelEvent["end-date"], tz);

    if (allDay) {
      startDate.setHours(0, 0, 0, 0);
      endDate.setHours(23, 59, 59, 999);
    } else {
      // Si la fecha fin no existe o es menor o igual a la de inicio, asegurar al menos 1 hora de duración
      if (!endDate || endDate.getTime() <= startDate.getTime()) {
        endDate = new Date(startDate.getTime() + 60 * 60 * 1000);
      }
    }

    var title = stelEvent.subject
      ? String(stelEvent.subject).trim()
      : "Sin título (STEL)";
    var description = buildDescriptionWithMetadata(
      stelEvent.description,
      stelId,
      hash,
      stelCalendarId,
    );
    var location = stelEvent.location ? String(stelEvent.location).trim() : "";

    return {
      stelId: stelId,
      stelCalendarId: stelCalendarId ? String(stelCalendarId) : null,
      title: title,
      description: description,
      location: location,
      startDate: startDate,
      endDate: endDate,
      allDay: allDay,
      hash: hash,
      raw: stelEvent,
    };
  }

  return {
    toGoogleFormat: toGoogleFormat,
    extractMetadata: extractMetadata,
    computeHash: computeHash,
    parseStelDate: parseStelDate,
  };
})();
