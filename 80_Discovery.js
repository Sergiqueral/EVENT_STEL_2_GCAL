/**
 * @fileoverview Utilidad de descubrimiento (Discovery) para identificar fácilmente
 * los IDs de los calendarios tanto de STEL Order como de Google Calendar.
 */

/**
 * Función interactiva para descubrir y listar todos los calendarios disponibles.
 * Ejecuta esta función desde el editor de Google Apps Script y consulta los registros ("Logs").
 */
function discoverCalendars(optionalApiKey) {
  Logger.log("=====================================================");
  Logger.log("🔍 INICIANDO DESCUBRIMIENTO DE CALENDARIOS");
  Logger.log("=====================================================");

  // 1. Calendarios de Google Calendar
  Logger.log("\n📅 [GOOGLE CALENDAR] Calendarios disponibles en tu cuenta:");
  try {
    var googleCals = GoogleCalendarClient.getAllCalendars();
    if (googleCals.length === 0) {
      Logger.log("   ⚠️ No se encontraron calendarios de Google accesibles.");
    } else {
      googleCals.forEach(function (cal) {
        var isPrimary = cal.isMyPrimaryCalendar()
          ? " (⭐ PRINCIPAL / DEFAULT)"
          : "";
        Logger.log('   👉 Nombre: "' + cal.getName() + '"' + isPrimary);
        Logger.log("      ID: " + cal.getId());
      });
    }
  } catch (gErr) {
    Logger.log("   ❌ Error al consultar Google Calendar: " + gErr.message);
  }

  // 2. Calendarios de STEL Order
  Logger.log("\n📅 [STEL ORDER] Calendarios disponibles en tu cuenta:");
  try {
    var stelApiKey = optionalApiKey || "";
    if (!stelApiKey) {
      try {
        stelApiKey = Config.getStelApiKey();
      } catch (e) {
        // Ignorar si aún no está configurado
      }
    } else {
      Config.setInitialConfig(stelApiKey, 0, "primary");
    }

    if (!stelApiKey) {
      Logger.log(
        "   ⚠️ Para listar los calendarios de STEL Order, primero debes configurar STEL_APIKEY.",
      );
      Logger.log(
        '      Puedes pasarla como argumento: discoverCalendars("TU_APIKEY")',
      );
      Logger.log(
        '      O ejecutar primero: setupInitialConfiguration("TU_APIKEY", 0, "primary")',
      );
    } else {
      var stelCals = StelOrderClient.getAllCalendars();
      if (stelCals.length === 0) {
        Logger.log("   ⚠️ No se recibieron calendarios de STEL Order.");
      } else {
        stelCals.forEach(function (c) {
          Logger.log('   👉 Nombre: "' + c.name + '" [ID: ' + c.id + "]");
          Logger.log("      Propietario: " + (c["owner-path"] || "N/A"));
        });
      }
    }
  } catch (sErr) {
    Logger.log("   ❌ Error al consultar STEL Order: " + sErr.message);
  }

  Logger.log("\n=====================================================");
  Logger.log("💡 CONSEJO DE CONFIGURACIÓN:");
  Logger.log(
    "Copia el ID del calendario de STEL y el ID del calendario de Google",
  );
  Logger.log(
    "y ejecútalo con la función setupInitialConfiguration(...) en 90_Triggers.js",
  );
  Logger.log("=====================================================");
}
