/**
 * @fileoverview Capa de transporte HTTP para interactuar con la API REST de STEL Order.
 * Gestiona autenticación por cabecera APIKEY, tiempos de espera y control estricto de errores.
 */

var HttpClient = (function () {
  "use strict";

  var TAG = "HttpClient";

  /**
   * Realiza una petición HTTP a la API de STEL Order y procesa la respuesta JSON.
   * @param {string} endpointUrl URL completa a consultar
   * @param {Object} [customOptions] Opciones adicionales para UrlFetchApp
   * @returns {any} Payload deserializado
   */
  function request(endpointUrl, customOptions) {
    var apiKey = Config.getStelApiKey();
    var options = customOptions || {};

    var headers = options.headers || {};
    headers["APIKEY"] = apiKey;
    headers["Accept"] = "application/json";

    var fetchParams = {
      method: options.method || "get",
      headers: headers,
      muteHttpExceptions: true,
    };

    if (options.payload) {
      headers["Content-Type"] = "application/json; charset=utf-8";
      fetchParams.payload =
        typeof options.payload === "string"
          ? options.payload
          : JSON.stringify(options.payload);
    }

    AppLogger.debug(
      TAG,
      "Iniciando petición " +
        fetchParams.method.toUpperCase() +
        " a " +
        endpointUrl,
    );

    var response;
    try {
      response = UrlFetchApp.fetch(endpointUrl, fetchParams);
    } catch (netErr) {
      AppLogger.error(
        TAG,
        "Fallo de red al conectar con STEL Order: " + netErr.message,
        { url: endpointUrl },
      );
      throw new Error("[HttpClient] Error de conexión: " + netErr.message);
    }

    var statusCode = response.getResponseCode();
    var responseBody = response.getContentText();

    if (statusCode >= 200 && statusCode < 300) {
      if (!responseBody || responseBody.trim() === "") {
        return null;
      }
      try {
        return JSON.parse(responseBody);
      } catch (jsonErr) {
        AppLogger.error(
          TAG,
          "Respuesta inválida (no es JSON válido): " +
            responseBody.slice(0, 200),
        );
        throw new Error(
          "[HttpClient] Error al deserializar JSON de STEL Order.",
        );
      }
    }

    // Manejo de errores específicos HTTP
    AppLogger.error(TAG, "STEL Order devolvió código HTTP " + statusCode, {
      url: endpointUrl,
      body: responseBody.slice(0, 300),
    });

    if (statusCode === 401 || statusCode === 403) {
      throw new Error(
        "[HttpClient] Error de autenticación (401/403): Revisa tu STEL_APIKEY.",
      );
    } else if (statusCode === 429) {
      throw new Error(
        "[HttpClient] Límite de cuota excedido (429 Too Many Requests). Espera antes de volver a llamar.",
      );
    } else if (statusCode === 404) {
      throw new Error(
        "[HttpClient] Recurso no encontrado (404) en " + endpointUrl,
      );
    } else {
      throw new Error(
        "[HttpClient] Error en API STEL Order (" +
          statusCode +
          "): " +
          responseBody,
      );
    }
  }

  return {
    get: function (url, headers) {
      return request(url, { method: "get", headers: headers });
    },
    post: function (url, payload, headers) {
      return request(url, {
        method: "post",
        payload: payload,
        headers: headers,
      });
    },
    put: function (url, payload, headers) {
      return request(url, {
        method: "put",
        payload: payload,
        headers: headers,
      });
    },
    deleteReq: function (url, headers) {
      return request(url, { method: "delete", headers: headers });
    },
  };
})();
