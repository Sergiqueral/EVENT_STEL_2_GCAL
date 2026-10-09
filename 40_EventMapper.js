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
      "v2",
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
   * @returns {string}
   */
  function buildDescriptionWithMetadata(baseDescription, stelId, hash) {
    var cleanBase = (baseDescription || "").trim();
    var metadataBlock =
      METADATA_PREFIX +
      "\nSTEL_ID:" +
      stelId +
      "\nHASH:" +
      hash +
      "\n" +
      METADATA_SUFFIX;
    return cleanBase ? cleanBase + metadataBlock : metadataBlock.trim();
  }

  /**
   * Extrae los metadatos (ID de STEL y hash) de la descripción de un evento de Google.
   * Soporta tanto el nuevo formato estructurado como el formato heredado STEL_ID:xxxx.
   * @param {string} description
   * @returns {{stelId: string|null, hash: string|null}}
   */
  function extractMetadata(description) {
    if (!description) {
      return { stelId: null, hash: null };
    }

    // Formato estructurado [STEL_SYNC] ... [/STEL_SYNC]
    var syncBlockMatch = description.match(
      /\[STEL_SYNC\]([\s\S]*?)\[\/STEL_SYNC\]/i,
    );
    if (syncBlockMatch) {
      var block = syncBlockMatch[1];
      var idMatch = block.match(/STEL_ID:\s*(\d+)/i);
      var hashMatch = block.match(/HASH:\s*([a-f0-9]+)/i);
      return {
        stelId: idMatch ? idMatch[1] : null,
        hash: hashMatch ? hashMatch[1] : null,
      };
    }

    // Compatibilidad con formato simple STEL_ID:12345
    var legacyMatch = description.match(/STEL_ID:(\d+(?:\.\d+)?)/i);
    if (legacyMatch) {
      return {
        stelId: legacyMatch[1],
        hash: null,
      };
    }

    return { stelId: null, hash: null };
  }

  /**
   * Transforma un evento en bruto de la API de STEL Order al formato normalizado de Google Calendar.
   * @param {Object} stelEvent
   * @returns {Object} Evento mapeado listo para GoogleCalendarClient
   */
  function toGoogleFormat(stelEvent) {
    var stelId = String(stelEvent.id);
    var hash = computeHash(stelEvent);
    var allDay = Boolean(stelEvent["all-day"]);

    // Función interna para forzar que la hora leída sea la hora de España
    function parseLocalTime(dateStr) {
      if (!dateStr) return new Date();
      // Buscamos solo los números (Año, Mes, Día, Hora, Minuto, Segundo) e ignoramos el +0000 o la Z
      var parts = dateStr.match(
        /(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})/,
      );
      if (parts) {
        // En Javascript, los meses empiezan en 0, por eso restamos 1 al mes (parts[2] - 1)
        return new Date(
          parts[1],
          parts[2] - 1,
          parts[3],
          parts[4],
          parts[5],
          parts[6],
        );
      }
      return new Date(dateStr); // Por si el formato es distinto
    }

    // Usamos nuestra nueva función en lugar del 'new Date()' estándar
    var startDate = parseLocalTime(String(stelEvent["start-date"]));
    var endDate = parseLocalTime(String(stelEvent["end-date"]));

    // Si es all-day y las fechas son iguales o inconsistentes, asegurar al menos 1 día
    if (allDay) {
      // Para Google Calendar all-day date normalizado
      startDate.setHours(0, 0, 0, 0);
      endDate.setHours(23, 59, 59, 999);
    }

    var title = stelEvent.subject
      ? String(stelEvent.subject).trim()
      : "Sin título (STEL)";
    var description = buildDescriptionWithMetadata(
      stelEvent.description,
      stelId,
      hash,
    );
    var location = stelEvent.location ? String(stelEvent.location).trim() : "";

    return {
      stelId: stelId,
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
  };
})();
