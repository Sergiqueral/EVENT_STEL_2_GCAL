/**
 * @fileoverview Google Workspace Add-on y Web App para Google Calendar.
 * Proporciona un panel interactivo profesional en la barra lateral de Google Calendar (CardService)
 * organizado por tarjetas (Dashboard, Configuración y Confirmación de Borrado),
 * con textos concisos y navegación intuitiva.
 */

/**
 * Punto de entrada oficial de Google Workspace Add-on cuando se abre el panel lateral en Google Calendar.
 * @param {Object} e Evento de contexto
 * @returns {GoogleAppsScript.Card_Service.Card}
 */
function onCalendarHomepage(e) {
  return buildSyncCard(null);
}

/**
 * Obtiene el mapa de id -> nombre de los calendarios de STEL Order (con fallback seguro).
 * @returns {Object.<string, string>}
 */
function getStelCalendarMap() {
  var stelCalendars = [];
  try {
    stelCalendars = StelOrderClient.getAllCalendars();
  } catch (e) {
    AppLogger.warn("CardUI", "No se pudieron obtener calendarios de STEL en vivo: " + e.message);
  }

  var stelMap = {};
  if (Array.isArray(stelCalendars) && stelCalendars.length > 0) {
    stelCalendars.forEach(function (c) {
      stelMap[String(c.id)] = c.name;
    });
  } else {
    stelMap = {
      "123377": "Serio Queral Tolós",
      "123378": "SERVEIX",
      "123306": "Personal",
      "152338": "Andrea Bonastre Vilas",
      "152788": "Imrane Ben Aicha",
    };
  }
  return stelMap;
}

/**
 * Formatea una marca temporal ISO UTC a fecha local amigable para el usuario.
 * @param {string|null} isoStr
 * @returns {string}
 */
function formatFriendlySyncTime(isoStr) {
  if (!isoStr) return "Pendiente de sincronizar";
  try {
    var d = new Date(isoStr);
    if (isNaN(d.getTime())) return isoStr;
    var tz = Config.getTimeZone() || "Europe/Madrid";
    return Utilities.formatDate(d, tz, "dd/MM/yyyy HH:mm");
  } catch (e) {
    return isoStr;
  }
}

/**
 * ============================================================================
 * TARJETA 1: DASHBOARD PRINCIPAL
 * Limpio, visual, sin saturación y con botones de texto corto.
 * ============================================================================
 * @param {string|null} feedbackMessage Mensaje de resultado de la última acción
 * @returns {GoogleAppsScript.Card_Service.Card}
 */
function buildSyncCard(feedbackMessage) {
  var lastSyncUtc = Config.getLastSyncUtc();
  var currentStelId = 0;
  var currentGoogleId = "primary";
  var isAutoActive = false;

  try { currentStelId = Config.getStelCalendarId(); } catch (e) {}
  try { currentGoogleId = Config.getGoogleCalendarId(); } catch (e) {}
  try { isAutoActive = isAutomaticSyncActive(); } catch (e) {}

  var stelMap = getStelCalendarMap();
  var currentStelName = stelMap[String(currentStelId)] || ("STEL #" + currentStelId);
  var currentGoogleName = GoogleCalendarClient.getCurrentCalendarName();

  var card = CardService.newCardBuilder();
  card.setHeader(
    CardService.newCardHeader()
      .setTitle("STEL Order Sync")
      .setSubtitle(isAutoActive ? "🟢 Automático: Activo (5 min)" : "⚪ Automático: En pausa"),
  );

  // SECCIÓN 1: Estado y Conexión
  var statusSection = CardService.newCardSection();

  statusSection.addWidget(
    CardService.newKeyValue()
      .setTopLabel("Vinculación activa")
      .setContent(currentStelName + " ➔ " + currentGoogleName),
  );

  statusSection.addWidget(
    CardService.newKeyValue()
      .setTopLabel("Última sincronización")
      .setContent(formatFriendlySyncTime(lastSyncUtc)),
  );

  if (feedbackMessage) {
    statusSection.addWidget(
      CardService.newTextParagraph().setText(feedbackMessage),
    );
  }
  card.addSection(statusSection);

  // SECCIÓN 2: Acciones Rápidas
  var actionSection = CardService.newCardSection();
  actionSection.setHeader("Acciones rápidas");

  var deltaAction = CardService.newAction().setFunctionName("onManualSyncCardClick");
  var deltaButton = CardService.newTextButton()
    .setText("⚡ Sincronizar")
    .setOnClickAction(deltaAction)
    .setTextButtonStyle(CardService.TextButtonStyle.FILLED);

  var loadAction = CardService.newAction().setFunctionName("onManualReconCardClick");
  var loadButton = CardService.newTextButton()
    .setText("📥 Carga total")
    .setOnClickAction(loadAction);

  var buttonSet = CardService.newButtonSet();
  buttonSet.addButton(deltaButton);
  buttonSet.addButton(loadButton);
  actionSection.addWidget(buttonSet);

  var toggleAction = CardService.newAction().setFunctionName("onToggleTriggersCardClick");
  var toggleButton = CardService.newTextButton()
    .setText(isAutoActive ? "⏸️ Pausar automático" : "▶️ Activar automático")
    .setOnClickAction(toggleAction);
  actionSection.addWidget(toggleButton);

  card.addSection(actionSection);

  // SECCIÓN 3: Ajustes y Mantenimiento
  var optionsSection = CardService.newCardSection();
  optionsSection.setHeader("Opciones avanzadas");

  var settingsAction = CardService.newAction().setFunctionName("onOpenSettingsCard");
  var settingsButton = CardService.newTextButton()
    .setText("⚙️ Cambiar calendarios...")
    .setOnClickAction(settingsAction);

  var purgeConfirmAction = CardService.newAction().setFunctionName("onOpenPurgeConfirmCard");
  var purgeConfirmButton = CardService.newTextButton()
    .setText("🧹 Limpiar eventos STEL...")
    .setOnClickAction(purgeConfirmAction);

  optionsSection.addWidget(settingsButton);
  optionsSection.addWidget(purgeConfirmButton);
  card.addSection(optionsSection);

  return card.build();
}

/**
 * ============================================================================
 * TARJETA 2: CONFIGURACIÓN DE VINCULACIÓN
 * Pantalla dedicada para asignar calendarios sin estorbar en el dashboard.
 * ============================================================================
 * @returns {GoogleAppsScript.Card_Service.Card}
 */
function buildSettingsCard() {
  var currentStelId = 0;
  var currentGoogleId = "primary";
  try { currentStelId = Config.getStelCalendarId(); } catch (e) {}
  try { currentGoogleId = Config.getGoogleCalendarId(); } catch (e) {}

  var stelMap = getStelCalendarMap();

  var googleCalendars = [];
  try {
    googleCalendars = GoogleCalendarClient.getAllCalendars();
  } catch (e) {
    AppLogger.warn("CardUI", "No se pudieron obtener calendarios de Google: " + e.message);
  }

  var currentGoogleName = GoogleCalendarClient.getCurrentCalendarName();

  var card = CardService.newCardBuilder();
  card.setHeader(
    CardService.newCardHeader()
      .setTitle("⚙️ Vincular Calendarios")
      .setSubtitle("Asigna origen y destino"),
  );

  var formSection = CardService.newCardSection();
  formSection.setHeader("Selección");

  // Selector STEL
  var stelDropdown = CardService.newSelectionInput()
    .setType(CardService.SelectionInputType.DROPDOWN)
    .setTitle("1. Calendario STEL Order")
    .setFieldName("selectedStelCalendarId");

  var stelIds = Object.keys(stelMap);
  for (var i = 0; i < stelIds.length; i++) {
    var sid = stelIds[i];
    stelDropdown.addItem(
      stelMap[sid] + " (" + sid + ")",
      sid,
      String(sid) === String(currentStelId),
    );
  }
  formSection.addWidget(stelDropdown);

  // Selector Google Calendar
  var googleDropdown = CardService.newSelectionInput()
    .setType(CardService.SelectionInputType.DROPDOWN)
    .setTitle("2. Google Calendar Destino")
    .setFieldName("selectedGoogleCalendarId");

  if (googleCalendars && googleCalendars.length > 0) {
    for (var g = 0; g < googleCalendars.length; g++) {
      var gCal = googleCalendars[g];
      var gId = gCal.getId();
      var gName = gCal.getName();
      var isSelected =
        gId === currentGoogleId ||
        (currentGoogleId === "primary" && gCal.isMyPrimaryCalendar());
      googleDropdown.addItem(
        gName + (gCal.isMyPrimaryCalendar() ? " (Principal)" : ""),
        gId,
        isSelected,
      );
    }
  } else {
    googleDropdown.addItem(currentGoogleName, currentGoogleId, true);
  }
  formSection.addWidget(googleDropdown);
  card.addSection(formSection);

  var actionSection = CardService.newCardSection();
  actionSection.setHeader("Acciones");

  var saveAction = CardService.newAction().setFunctionName("onSaveMappingCardClick");
  var saveBtn = CardService.newTextButton()
    .setText("💾 Guardar vinculación")
    .setOnClickAction(saveAction)
    .setTextButtonStyle(CardService.TextButtonStyle.FILLED);

  var resetAction = CardService.newAction().setFunctionName("onResetPointerCardClick");
  var resetBtn = CardService.newTextButton()
    .setText("🔄 Resetear puntero")
    .setOnClickAction(resetAction);

  var backAction = CardService.newAction().setFunctionName("onCancelCardClick");
  var backBtn = CardService.newTextButton()
    .setText("↩️ Volver al Inicio")
    .setOnClickAction(backAction);

  actionSection.addWidget(saveBtn);
  actionSection.addWidget(resetBtn);
  actionSection.addWidget(backBtn);
  card.addSection(actionSection);

  return card.build();
}

/**
 * ============================================================================
 * TARJETA 3: CONFIRMACIÓN DE BORRADO / LIMPIEZA
 * Pantalla de confirmación con advertencia clara para evitar borrados accidentales.
 * ============================================================================
 * @returns {GoogleAppsScript.Card_Service.Card}
 */
function buildPurgeConfirmCard() {
  var card = CardService.newCardBuilder();
  card.setHeader(
    CardService.newCardHeader()
      .setTitle("⚠️ Confirmar Limpieza")
      .setSubtitle("Eliminar eventos de STEL Order"),
  );

  var section = CardService.newCardSection();
  section.setHeader("¿Estás seguro?");

  section.addWidget(
    CardService.newTextParagraph().setText(
      "Esta acción eliminará de tu Google Calendar los eventos generados por STEL Order en la ventana (-60 a +180 días).\n\n" +
      "✅ Tus eventos personales y citas privadas NO se tocarán.\n\n" +
      "⏳ Se ejecutará en segundo plano con repetidor automático para garantizar que no haya bloqueos ni timeouts.",
    ),
  );

  var confirmAction = CardService.newAction().setFunctionName("onConfirmPurgeClick");
  var confirmBtn = CardService.newTextButton()
    .setText("🗑️ Sí, eliminar eventos")
    .setOnClickAction(confirmAction)
    .setTextButtonStyle(CardService.TextButtonStyle.FILLED);

  var cancelAction = CardService.newAction().setFunctionName("onCancelCardClick");
  var cancelBtn = CardService.newTextButton()
    .setText("↩️ Cancelar")
    .setOnClickAction(cancelAction);

  var buttonSet = CardService.newButtonSet();
  buttonSet.addButton(confirmBtn);
  buttonSet.addButton(cancelBtn);

  section.addWidget(buttonSet);
  card.addSection(section);

  return card.build();
}

/**
 * ============================================================================
 * TARJETA 4: LIMPIEZA INICIADA (FEEDBACK SEGUNDO PLANO)
 * ============================================================================
 * @returns {GoogleAppsScript.Card_Service.Card}
 */
function buildPurgeStartedCard() {
  var card = CardService.newCardBuilder();
  card.setHeader(
    CardService.newCardHeader()
      .setTitle("🧹 Limpieza en Proceso")
      .setSubtitle("Tarea en segundo plano iniciada"),
  );

  var section = CardService.newCardSection();
  section.addWidget(
    CardService.newTextParagraph().setText(
      "✅ La limpieza se está ejecutando en segundo plano con repetidor automático.\n\n" +
      "• Los eventos creados por STEL irán desapareciendo progresivamente de Google Calendar.\n" +
      "• Si hay cientos de eventos acumulados, el repetidor los procesará lote tras lote hasta completar el 100% de forma desatendida.\n" +
      "• Puedes seguir utilizando tu calendario con normalidad.",
    ),
  );

  var backAction = CardService.newAction().setFunctionName("onBackToDashboardClick");
  var backBtn = CardService.newTextButton()
    .setText("🏠 Volver al Inicio")
    .setOnClickAction(backAction)
    .setTextButtonStyle(CardService.TextButtonStyle.FILLED);

  section.addWidget(backBtn);
  card.addSection(section);

  return card.build();
}

/**
 * ============================================================================
 * MANEJADORES DE ACCIONES (HANDLERS)
 * ============================================================================
 */

/**
 * Manejador del botón "⚡ Sincronizar" (Delta Sync).
 */
function onManualSyncCardClick(e) {
  try {
    var res = SyncEngine.runDeltaSync();
    var msg = "⚡ Sincronizado: " + (res.created || 0) + " creados, " +
      (res.updated || 0) + " actualizados, " +
      (res.deleted || 0) + " borrados.";

    var nav = CardService.newNavigation().updateCard(buildSyncCard(msg));
    return CardService.newActionResponseBuilder()
      .setNavigation(nav)
      .setNotification(CardService.newNotification().setText(msg))
      .build();
  } catch (err) {
    var errMsg = "❌ Error: " + err.message;
    var errNav = CardService.newNavigation().updateCard(buildSyncCard(errMsg));
    return CardService.newActionResponseBuilder()
      .setNavigation(errNav)
      .setNotification(CardService.newNotification().setText(errMsg))
      .build();
  }
}

/**
 * Manejador del botón "📥 Carga total" (Full Reconciliation en Background).
 */
function onManualReconCardClick(e) {
  try {
    ScriptApp.newTrigger("runOneTimeReconciliation")
      .timeBased()
      .after(500)
      .create();

    var msg = "⏳ Carga completa iniciada en segundo plano (1-2 min). Los eventos se reflejarán en breve.";
    var nav = CardService.newNavigation().updateCard(buildSyncCard(msg));
    return CardService.newActionResponseBuilder()
      .setNavigation(nav)
      .setNotification(CardService.newNotification().setText("⏳ Carga en segundo plano iniciada..."))
      .build();
  } catch (err) {
    var errMsg = "❌ Error: " + err.message;
    var errNav = CardService.newNavigation().updateCard(buildSyncCard(errMsg));
    return CardService.newActionResponseBuilder()
      .setNavigation(errNav)
      .setNotification(CardService.newNotification().setText(errMsg))
      .build();
  }
}

/**
 * Manejador del botón para activar o pausar la sincronización automática.
 */
function onToggleTriggersCardClick(e) {
  try {
    var newState = toggleAutomaticSync();
    var msg = newState
      ? "🟢 Sincronización automática activada (cada 5 min)."
      : "⚪ Sincronización automática pausada.";

    var nav = CardService.newNavigation().updateCard(buildSyncCard(msg));
    return CardService.newActionResponseBuilder()
      .setNavigation(nav)
      .setNotification(CardService.newNotification().setText(msg))
      .build();
  } catch (err) {
    var errMsg = "❌ Error: " + err.message;
    var errNav = CardService.newNavigation().updateCard(buildSyncCard(errMsg));
    return CardService.newActionResponseBuilder()
      .setNavigation(errNav)
      .setNotification(CardService.newNotification().setText(errMsg))
      .build();
  }
}

/**
 * Abre la pantalla de configuración de calendarios.
 */
function onOpenSettingsCard(e) {
  var nav = CardService.newNavigation().pushCard(buildSettingsCard());
  return CardService.newActionResponseBuilder().setNavigation(nav).build();
}

/**
 * Abre la pantalla de confirmación de purga / borrado.
 */
function onOpenPurgeConfirmCard(e) {
  var nav = CardService.newNavigation().pushCard(buildPurgeConfirmCard());
  return CardService.newActionResponseBuilder().setNavigation(nav).build();
}

/**
 * Vuelve a la pantalla anterior (pop).
 */
function onCancelCardClick(e) {
  var nav = CardService.newNavigation().popCard();
  return CardService.newActionResponseBuilder().setNavigation(nav).build();
}

/**
 * Vuelve al Dashboard raíz refrescando los datos.
 */
function onBackToDashboardClick(e) {
  var nav = CardService.newNavigation().popToRoot().updateCard(buildSyncCard(null));
  return CardService.newActionResponseBuilder().setNavigation(nav).build();
}

/**
 * Confirma e inicia la purga de eventos en segundo plano con repetidor.
 */
function onConfirmPurgeClick(e) {
  try {
    ScriptApp.newTrigger("runOneTimePurge")
      .timeBased()
      .after(500)
      .create();

    var nav = CardService.newNavigation().updateCard(buildPurgeStartedCard());
    return CardService.newActionResponseBuilder()
      .setNavigation(nav)
      .setNotification(CardService.newNotification().setText("🧹 Limpieza iniciada..."))
      .build();
  } catch (err) {
    var errMsg = "❌ Error iniciando limpieza: " + err.message;
    return CardService.newActionResponseBuilder()
      .setNotification(CardService.newNotification().setText(errMsg))
      .build();
  }
}

/**
 * Manejador del botón "Guardar vinculación" en la tarjeta de ajustes.
 */
function onSaveMappingCardClick(e) {
  var selectedStel = e && e.formInput && e.formInput.selectedStelCalendarId;
  var selectedGoogle = e && e.formInput && e.formInput.selectedGoogleCalendarId;

  if (!selectedStel && !selectedGoogle) {
    return CardService.newActionResponseBuilder()
      .setNotification(CardService.newNotification().setText("⚠️ No se seleccionaron cambios."))
      .build();
  }

  if (selectedStel) {
    Config.setStelCalendarId(Number(selectedStel));
  }
  if (selectedGoogle) {
    Config.setGoogleCalendarId(selectedGoogle);
    GoogleCalendarClient.resetCache();
  }
  Config.setLastSyncUtc(null);

  var msg = "✅ Vinculación actualizada. Ahora pulsa 'Carga total' para importar.";
  var nav = CardService.newNavigation().popToRoot().updateCard(buildSyncCard(msg));
  return CardService.newActionResponseBuilder()
    .setNavigation(nav)
    .setNotification(CardService.newNotification().setText("✅ Vinculación guardada."))
    .build();
}

/**
 * Manejador del botón para resetear el puntero de última sincronización.
 */
function onResetPointerCardClick(e) {
  try {
    Config.setLastSyncUtc(null);
    var msg = "🔄 Puntero reseteado. La próxima sincronización revisará la agenda completa.";
    return CardService.newActionResponseBuilder()
      .setNotification(CardService.newNotification().setText(msg))
      .build();
  } catch (err) {
    var errMsg = "❌ Error: " + err.message;
    return CardService.newActionResponseBuilder()
      .setNotification(CardService.newNotification().setText(errMsg))
      .build();
  }
}

/**
 * ============================================================================
 * INTERFAZ WEB RESPONSIVA (doGet)
 * ============================================================================
 * @param {Object} e
 */
function doGet(e) {
  var action = e && e.parameter && e.parameter.action ? e.parameter.action : "";

  // Endpoints API JSON
  if (action === "sync") {
    try {
      var resSync = SyncEngine.runDeltaSync();
      return ContentService.createTextOutput(
        JSON.stringify({ status: "success", data: resSync }),
      ).setMimeType(ContentService.MimeType.JSON);
    } catch (err) {
      return ContentService.createTextOutput(
        JSON.stringify({ status: "error", message: err.message }),
      ).setMimeType(ContentService.MimeType.JSON);
    }
  }

  if (action === "recon") {
    try {
      var resRecon = SyncEngine.runFullReconciliation(14, 60);
      return ContentService.createTextOutput(
        JSON.stringify({ status: "success", data: resRecon }),
      ).setMimeType(ContentService.MimeType.JSON);
    } catch (err) {
      return ContentService.createTextOutput(
        JSON.stringify({ status: "error", message: err.message }),
      ).setMimeType(ContentService.MimeType.JSON);
    }
  }

  if (action === "toggle_triggers") {
    try {
      var active = toggleAutomaticSync();
      return ContentService.createTextOutput(
        JSON.stringify({ status: "success", isAutomaticSyncActive: active }),
      ).setMimeType(ContentService.MimeType.JSON);
    } catch (err) {
      return ContentService.createTextOutput(
        JSON.stringify({ status: "error", message: err.message }),
      ).setMimeType(ContentService.MimeType.JSON);
    }
  }

  if (action === "purge") {
    try {
      ScriptApp.newTrigger("runOneTimePurge")
        .timeBased()
        .after(500)
        .create();
      return ContentService.createTextOutput(
        JSON.stringify({
          status: "success",
          message: "Purga iniciada en segundo plano con repetidor automático.",
        }),
      ).setMimeType(ContentService.MimeType.JSON);
    } catch (err) {
      return ContentService.createTextOutput(
        JSON.stringify({ status: "error", message: err.message }),
      ).setMimeType(ContentService.MimeType.JSON);
    }
  }

  if (action === "reset_pointer") {
    try {
      Config.setLastSyncUtc(null);
      return ContentService.createTextOutput(
        JSON.stringify({ status: "success", message: "Puntero reseteado" }),
      ).setMimeType(ContentService.MimeType.JSON);
    } catch (err) {
      return ContentService.createTextOutput(
        JSON.stringify({ status: "error", message: err.message }),
      ).setMimeType(ContentService.MimeType.JSON);
    }
  }

  // Interfaz Web HTML
  var stelCalId = 0;
  var googleCalId = "";
  var tz = Config.getTimeZone();
  var isAuto = false;
  var lastSyncUtc = Config.getLastSyncUtc();

  try { stelCalId = Config.getStelCalendarId(); } catch (e) {}
  try { googleCalId = Config.getGoogleCalendarId(); } catch (e) {}
  try { isAuto = isAutomaticSyncActive(); } catch (e) {}

  var stelMap = getStelCalendarMap();
  var stelName = stelMap[String(stelCalId)] || ("STEL #" + stelCalId);
  var friendlyDate = formatFriendlySyncTime(lastSyncUtc);

  var html =
    '<!DOCTYPE html><html><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width, initial-scale=1">' +
    "<title>STEL Order Sync</title>" +
    "<style>" +
    'body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; display: flex; justify-content: center; align-items: center; min-height: 100vh; margin: 0; background: #f0f2f5; padding: 1.5rem 0; box-sizing: border-box; }' +
    ".card { background: white; padding: 2rem; border-radius: 14px; box-shadow: 0 4px 16px rgba(0,0,0,0.08); text-align: center; max-width: 440px; width: 92%; }" +
    "h1 { font-size: 1.4rem; margin-bottom: 0.25rem; color: #111827; }" +
    ".subtitle { color: #6b7280; font-size: 0.88rem; margin-bottom: 1.25rem; }" +
    ".badge-box { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 0.85rem; margin-bottom: 1.25rem; text-align: left; font-size: 0.85rem; }" +
    ".badge-row { display: flex; justify-content: space-between; margin-bottom: 0.4rem; }" +
    ".badge-row:last-child { margin-bottom: 0; }" +
    ".badge-label { color: #64748b; font-weight: 500; }" +
    ".badge-val { color: #0f172a; font-weight: 600; }" +
    ".btn-row { display: flex; gap: 0.5rem; margin-bottom: 0.5rem; }" +
    ".btn { border: none; padding: 0.75rem 1rem; border-radius: 8px; font-size: 0.9rem; font-weight: 600; cursor: pointer; transition: background 0.15s, opacity 0.15s; width: 100%; margin-bottom: 0.5rem; display: block; box-sizing: border-box; text-align: center; }" +
    ".btn:disabled { opacity: 0.55; cursor: not-allowed; }" +
    ".btn-primary { background: #2563eb; color: white; }" +
    ".btn-primary:hover:not(:disabled) { background: #1d4ed8; }" +
    ".btn-secondary { background: #f1f5f9; color: #334155; border: 1px solid #cbd5e1; }" +
    ".btn-secondary:hover:not(:disabled) { background: #e2e8f0; }" +
    ".btn-danger { background: #fff1f2; color: #e11d48; border: 1px solid #fecdd3; }" +
    ".btn-danger:hover:not(:disabled) { background: #ffe4e6; }" +
    "#result { margin-top: 1rem; font-size: 0.85rem; text-align: left; background: #0f172a; color: #38bdf8; padding: 0.85rem; border-radius: 8px; display: none; overflow-x: auto; max-height: 180px; }" +
    "</style></head><body>" +
    '<div class="card">' +
    "<h1>STEL Order Sync</h1>" +
    '<div class="subtitle">Panel de Control de Sincronización</div>' +
    '<div class="badge-box">' +
    '<div class="badge-row"><span class="badge-label">STEL Order:</span><span class="badge-val">' + stelName + '</span></div>' +
    '<div class="badge-row"><span class="badge-label">Google Calendar:</span><span class="badge-val">' + googleCalId + '</span></div>' +
    '<div class="badge-row"><span class="badge-label">Zona Horaria:</span><span class="badge-val">' + tz + '</span></div>' +
    '<div class="badge-row"><span class="badge-label">Modo Automático:</span><span class="badge-val">' + (isAuto ? "🟢 Activo (5 min)" : "⚪ En Pausa") + '</span></div>' +
    '<div class="badge-row"><span class="badge-label">Última Sync:</span><span class="badge-val">' + friendlyDate + '</span></div>' +
    "</div>" +
    '<div class="btn-row">' +
    '  <button id="btnSync" class="btn btn-primary" onclick="execAction(\'sync\', \'btnSync\', \'⚡ Sincronizar\')">⚡ Sincronizar</button>' +
    '  <button id="btnRecon" class="btn btn-secondary" onclick="execAction(\'recon\', \'btnRecon\', \'📥 Carga total\')">📥 Carga total</button>' +
    "</div>" +
    '<button id="btnToggle" class="btn btn-secondary" onclick="execAction(\'toggle_triggers\', \'btnToggle\', \'🔄 Modo automático\')">🔄 Modo automático</button>' +
    '<button id="btnPurge" class="btn btn-danger" onclick="confirmPurge()">🗑️ Limpiar eventos STEL</button>' +
    '<pre id="result"></pre>' +
    "</div>" +
    "<script>" +
    "function execAction(action, btnId, originalText) {" +
    '  var btn = document.getElementById(btnId);' +
    '  var res = document.getElementById("result");' +
    '  btn.disabled = true; btn.innerText = "⏳ Procesando...";' +
    '  res.style.display = "none";' +
    '  fetch(window.location.href.split("?")[0] + "?action=" + action)' +
    "    .then(r => r.json())" +
    "    .then(data => {" +
    "       btn.disabled = false; btn.innerText = originalText;" +
    '       res.style.display = "block";' +
    "       res.innerText = JSON.stringify(data, null, 2);" +
    "    })" +
    "    .catch(err => {" +
    "       btn.disabled = false; btn.innerText = originalText;" +
    '       res.style.display = "block"; res.innerText = "Error: " + err;' +
    "    });" +
    "}" +
    "function confirmPurge() {" +
    '  if (confirm("⚠️ ¿Estás seguro de que deseas eliminar de Google Calendar todos los eventos creados por STEL Order?\\n\\nTus citas y eventos personales NO se tocarán.")) {' +
    '    execAction("purge", "btnPurge", "🗑️ Limpiar eventos STEL");' +
    "  }" +
    "}" +
    "</script></body></html>";

  return HtmlService.createHtmlOutput(html).setTitle(
    "Sincronización STEL Order",
  );
}
