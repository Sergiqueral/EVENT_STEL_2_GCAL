/**
 * @fileoverview Google Workspace Add-on y Web App para Google Calendar.
 * Proporciona un panel interactivo profesional en la barra lateral de Google Calendar (CardService)
 * y una interfaz Web App ligera para ejecutar y gestionar la sincronización sin tocar código.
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
 * Construye la tarjeta interactiva de CardService para la barra lateral de Google Calendar.
 * @param {string|null} feedbackMessage Mensaje de resultado de la última acción
 * @returns {GoogleAppsScript.Card_Service.Card}
 */
function buildSyncCard(feedbackMessage) {
  var lastSync = Config.getLastSyncUtc() || "Aún no ejecutado";
  var currentStelId = 0;
  var currentGoogleId = "primary";
  var currentTz = Config.getTimeZone();
  var isAutoActive = false;

  try {
    currentStelId = Config.getStelCalendarId();
  } catch (e) {}

  try {
    currentGoogleId = Config.getGoogleCalendarId();
  } catch (e) {}

  try {
    isAutoActive = isAutomaticSyncActive();
  } catch (e) {}

  // 1. Obtener calendarios de STEL Order (dinámico con fallback)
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

  var currentStelName = stelMap[String(currentStelId)] || "Desconocido";
  var stelLabel = currentStelName + " (ID: " + currentStelId + ")";

  // 2. Obtener calendarios de Google Calendar
  var googleCalendars = [];
  try {
    googleCalendars = GoogleCalendarClient.getAllCalendars();
  } catch (e) {
    AppLogger.warn("CardUI", "No se pudieron obtener calendarios de Google: " + e.message);
  }

  var currentGoogleName = GoogleCalendarClient.getCurrentCalendarName();
  var googleLabel = currentGoogleName + " [" + currentGoogleId + "]";

  // Construcción de la Card
  var card = CardService.newCardBuilder();
  card.setHeader(
    CardService.newCardHeader()
      .setTitle("STEL Order Sync")
      .setSubtitle("Sincronizador Inteligente"),
  );

  // SECCIÓN 1: Estado y Contexto
  var statusSection = CardService.newCardSection();
  statusSection.setHeader("📌 Estado y Contexto");

  statusSection.addWidget(
    CardService.newKeyValue()
      .setTopLabel("Calendario STEL Vinculado")
      .setContent(stelLabel),
  );

  statusSection.addWidget(
    CardService.newKeyValue()
      .setTopLabel("Google Calendar Destino")
      .setContent(googleLabel),
  );

  var autoStatusText = isAutoActive
    ? "🟢 Activo (automático cada 5 min)"
    : "⚪ En Pausa (solo manual)";

  statusSection.addWidget(
    CardService.newKeyValue()
      .setTopLabel("Sincronización Automática")
      .setContent(autoStatusText),
  );

  statusSection.addWidget(
    CardService.newKeyValue()
      .setTopLabel("Zona Horaria")
      .setContent(currentTz),
  );

  statusSection.addWidget(
    CardService.newKeyValue()
      .setTopLabel("Última Sincronización (UTC)")
      .setContent(lastSync),
  );

  if (feedbackMessage) {
    statusSection.addWidget(
      CardService.newTextParagraph().setText(feedbackMessage),
    );
  }
  card.addSection(statusSection);

  // SECCIÓN 2: Acciones Principales
  var actionSection = CardService.newCardSection();
  actionSection.setHeader("⚡ Acciones de Sincronización");

  var deltaAction = CardService.newAction().setFunctionName("onManualSyncCardClick");
  var deltaButton = CardService.newTextButton()
    .setText("⚡ Sincronizar Cambios Recientes")
    .setOnClickAction(deltaAction)
    .setTextButtonStyle(CardService.TextButtonStyle.FILLED);

  var loadAction = CardService.newAction().setFunctionName("onManualReconCardClick");
  var loadButton = CardService.newTextButton()
    .setText("📥 Cargar Toda la Agenda (90 días)")
    .setOnClickAction(loadAction);

  var toggleAction = CardService.newAction().setFunctionName("onToggleTriggersCardClick");
  var toggleButton = CardService.newTextButton()
    .setText(isAutoActive ? "⏸️ Pausar Automático" : "▶️ Activar Automático")
    .setOnClickAction(toggleAction);

  var buttonSet = CardService.newButtonSet();
  buttonSet.addButton(deltaButton);
  buttonSet.addButton(loadButton);

  actionSection.addWidget(buttonSet);
  actionSection.addWidget(toggleButton);
  card.addSection(actionSection);

  // SECCIÓN 3: Configurar / Cambiar Vinculación (Colapsable)
  var mappingSection = CardService.newCardSection();
  mappingSection.setHeader("⚙️ Cambiar Vinculación de Calendarios");
  mappingSection.setCollapsible(true);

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
  mappingSection.addWidget(stelDropdown);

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
  mappingSection.addWidget(googleDropdown);

  var saveMappingAction = CardService.newAction().setFunctionName("onSaveMappingCardClick");
  var saveMappingBtn = CardService.newTextButton()
    .setText("💾 Guardar y Vincular")
    .setOnClickAction(saveMappingAction);
  mappingSection.addWidget(saveMappingBtn);
  card.addSection(mappingSection);

  // SECCIÓN 4: Mantenimiento y Reversión (Colapsable)
  var dangerSection = CardService.newCardSection();
  dangerSection.setHeader("🧹 Mantenimiento y Reversión de Errores");
  dangerSection.setCollapsible(true);

  dangerSection.addWidget(
    CardService.newTextParagraph().setText(
      "¿Te has equivocado de calendario o quieres empezar de cero?\n" +
      "Puedes limpiar de tu Google Calendar todos los eventos generados por STEL Order de forma segura sin borrar tus eventos personales.",
    ),
  );

  var purgeAction = CardService.newAction().setFunctionName("onPurgeEventsCardClick");
  var purgeBtn = CardService.newTextButton()
    .setText("🗑️ Limpiar Eventos de STEL en este Calendario")
    .setOnClickAction(purgeAction);

  var resetPointerAction = CardService.newAction().setFunctionName("onResetPointerCardClick");
  var resetPointerBtn = CardService.newTextButton()
    .setText("🔄 Resetear Puntero de Sincronización")
    .setOnClickAction(resetPointerAction);

  dangerSection.addWidget(purgeBtn);
  dangerSection.addWidget(resetPointerBtn);
  card.addSection(dangerSection);

  return card.build();
}

/**
 * Manejador del botón "Sincronizar Cambios Recientes" en la barra lateral.
 */
function onManualSyncCardClick(e) {
  try {
    var res = SyncEngine.runDeltaSync();
    var msg =
      "⚡ Sincronización Delta completada:\n" +
      (res.created || 0) + " creados, " +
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
 * Manejador del botón "Cargar Toda la Agenda" en la barra lateral de Google Calendar.
 */
function onManualReconCardClick(e) {
  try {
    // Para evitar el límite de 30s de la UI de Workspace Add-ons, lanzamos trigger background
    ScriptApp.newTrigger("runOneTimeReconciliation")
      .timeBased()
      .after(500)
      .create();

    var msg =
      "⏳ Carga masiva iniciada en segundo plano.\n" +
      "Se procesará en 1-2 minutos sin bloquear la pantalla. Verás los eventos reflejados en breve.";

    var nav = CardService.newNavigation().updateCard(buildSyncCard(msg));
    return CardService.newActionResponseBuilder()
      .setNavigation(nav)
      .setNotification(
        CardService.newNotification().setText("⏳ Carga masiva en proceso..."),
      )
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
      ? "🟢 Sincronización automática ACTIVADA (cada 5 min)."
      : "⚪ Sincronización automática PAUSADA.";

    var nav = CardService.newNavigation().updateCard(buildSyncCard(msg));
    return CardService.newActionResponseBuilder()
      .setNavigation(nav)
      .setNotification(CardService.newNotification().setText(msg))
      .build();
  } catch (err) {
    var errMsg = "❌ Error alternando automático: " + err.message;
    var errNav = CardService.newNavigation().updateCard(buildSyncCard(errMsg));
    return CardService.newActionResponseBuilder()
      .setNavigation(errNav)
      .setNotification(CardService.newNotification().setText(errMsg))
      .build();
  }
}

/**
 * Manejador del botón "Guardar y Vincular" para cambiar calendarios.
 */
function onSaveMappingCardClick(e) {
  var selectedStel = e && e.formInput && e.formInput.selectedStelCalendarId;
  var selectedGoogle = e && e.formInput && e.formInput.selectedGoogleCalendarId;

  if (!selectedStel && !selectedGoogle) {
    return CardService.newActionResponseBuilder()
      .setNotification(
        CardService.newNotification().setText("⚠️ No se seleccionaron cambios."),
      )
      .build();
  }

  if (selectedStel) {
    Config.setStelCalendarId(Number(selectedStel));
  }
  if (selectedGoogle) {
    Config.setGoogleCalendarId(selectedGoogle);
    GoogleCalendarClient.resetCache();
  }
  Config.setLastSyncUtc(null); // Resetea puntero para obligar a reconciliar con el nuevo calendario

  var msg =
    "✅ Vinculación actualizada con éxito.\n" +
    "Puntero reseteado. Ahora pulsa 'Cargar Toda la Agenda' para importar.";

  var nav = CardService.newNavigation().updateCard(buildSyncCard(msg));
  return CardService.newActionResponseBuilder()
    .setNavigation(nav)
    .setNotification(CardService.newNotification().setText("✅ Vinculación guardada."))
    .build();
}

/**
 * Manejador del botón para limpiar/purgar eventos de STEL en Google Calendar.
 */
function onPurgeEventsCardClick(e) {
  try {
    var res = SyncEngine.purgeStelEvents(60, 180);
    var msg =
      "🧹 Limpieza completada:\n" +
      "Se han eliminado " + res.deleted + " eventos creados por STEL Order.\n" +
      "Tus citas y eventos personales no han sido tocados.";

    var nav = CardService.newNavigation().updateCard(buildSyncCard(msg));
    return CardService.newActionResponseBuilder()
      .setNavigation(nav)
      .setNotification(
        CardService.newNotification().setText("🧹 " + res.deleted + " eventos eliminados."),
      )
      .build();
  } catch (err) {
    var errMsg = "❌ Error en limpieza: " + err.message;
    var errNav = CardService.newNavigation().updateCard(buildSyncCard(errMsg));
    return CardService.newActionResponseBuilder()
      .setNavigation(errNav)
      .setNotification(CardService.newNotification().setText(errMsg))
      .build();
  }
}

/**
 * Manejador del botón para resetear el puntero de última sincronización.
 */
function onResetPointerCardClick(e) {
  try {
    Config.setLastSyncUtc(null);
    var msg = "🔄 Puntero de sincronización reseteado. La próxima sincronización revisará la agenda completa.";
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
 * Punto de entrada HTTP Web App para acceder con un enlace web o botón de marcador en el navegador.
 * @param {Object} e
 */
function doGet(e) {
  var action = e && e.parameter && e.parameter.action ? e.parameter.action : "";

  // API Endpoints JSON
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
      var resPurge = SyncEngine.purgeStelEvents(60, 180);
      return ContentService.createTextOutput(
        JSON.stringify({ status: "success", data: resPurge }),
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

  // Interfaz Web Responsiva
  var stelCalId = 0;
  var googleCalId = "";
  var tz = Config.getTimeZone();
  var isAuto = false;
  var lastSyncUtc = Config.getLastSyncUtc() || "Aún no ejecutado";

  try { stelCalId = Config.getStelCalendarId(); } catch (e) {}
  try { googleCalId = Config.getGoogleCalendarId(); } catch (e) {}
  try { isAuto = isAutomaticSyncActive(); } catch (e) {}

  var html =
    '<!DOCTYPE html><html><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width, initial-scale=1">' +
    "<title>Sincronización STEL Order ↔ Google Calendar</title>" +
    "<style>" +
    'body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; display: flex; justify-content: center; align-items: center; min-height: 100vh; margin: 0; background: #f0f2f5; padding: 1.5rem 0; box-sizing: border-box; }' +
    ".card { background: white; padding: 2rem; border-radius: 14px; box-shadow: 0 4px 16px rgba(0,0,0,0.08); text-align: center; max-width: 460px; width: 92%; }" +
    "h1 { font-size: 1.45rem; margin-bottom: 0.25rem; color: #111827; }" +
    ".subtitle { color: #6b7280; font-size: 0.9rem; margin-bottom: 1.25rem; }" +
    ".badge-box { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 0.85rem; margin-bottom: 1.5rem; text-align: left; font-size: 0.85rem; }" +
    ".badge-row { display: flex; justify-content: space-between; margin-bottom: 0.4rem; }" +
    ".badge-row:last-child { margin-bottom: 0; }" +
    ".badge-label { color: #64748b; font-weight: 500; }" +
    ".badge-val { color: #0f172a; font-weight: 600; }" +
    ".btn { border: none; padding: 0.8rem 1.2rem; border-radius: 8px; font-size: 0.95rem; font-weight: 600; cursor: pointer; transition: background 0.15s, opacity 0.15s; width: 100%; margin-bottom: 0.65rem; display: block; box-sizing: border-box; text-align: center; }" +
    ".btn:disabled { opacity: 0.55; cursor: not-allowed; }" +
    ".btn-primary { background: #2563eb; color: white; }" +
    ".btn-primary:hover:not(:disabled) { background: #1d4ed8; }" +
    ".btn-secondary { background: #f1f5f9; color: #334155; border: 1px solid #cbd5e1; }" +
    ".btn-secondary:hover:not(:disabled) { background: #e2e8f0; }" +
    ".btn-danger { background: #fff1f2; color: #e11d48; border: 1px solid #fecdd3; }" +
    ".btn-danger:hover:not(:disabled) { background: #ffe4e6; }" +
    "#result { margin-top: 1.25rem; font-size: 0.85rem; text-align: left; background: #0f172a; color: #38bdf8; padding: 1rem; border-radius: 8px; display: none; overflow-x: auto; max-height: 200px; }" +
    "</style></head><body>" +
    '<div class="card">' +
    "<h1>STEL Order ↔ Google</h1>" +
    '<div class="subtitle">Panel de Control de Sincronización</div>' +
    '<div class="badge-box">' +
    '<div class="badge-row"><span class="badge-label">STEL Calendar ID:</span><span class="badge-val">' + stelCalId + '</span></div>' +
    '<div class="badge-row"><span class="badge-label">Google Calendar:</span><span class="badge-val">' + googleCalId + '</span></div>' +
    '<div class="badge-row"><span class="badge-label">Zona Horaria:</span><span class="badge-val">' + tz + '</span></div>' +
    '<div class="badge-row"><span class="badge-label">Modo Automático:</span><span class="badge-val">' + (isAuto ? "🟢 Activo (5 min)" : "⚪ En Pausa") + '</span></div>' +
    '<div class="badge-row"><span class="badge-label">Última Sync:</span><span class="badge-val">' + lastSyncUtc + '</span></div>' +
    "</div>" +
    '<button id="btnSync" class="btn btn-primary" onclick="execAction(\'sync\', \'btnSync\', \'⚡ Sincronizar Cambios\')">⚡ Sincronizar Cambios</button>' +
    '<button id="btnRecon" class="btn btn-secondary" onclick="execAction(\'recon\', \'btnRecon\', \'📥 Recarga Completa (90 días)\')">📥 Recarga Completa (90 días)</button>' +
    '<button id="btnToggle" class="btn btn-secondary" onclick="execAction(\'toggle_triggers\', \'btnToggle\', \'🔄 Alternar Modo Automático\')">🔄 Alternar Modo Automático</button>' +
    '<button id="btnPurge" class="btn btn-danger" onclick="confirmPurge()">🗑️ Limpiar Eventos STEL de Google Calendar</button>' +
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
    '  if (confirm("⚠️ ¿Estás seguro de que deseas eliminar de tu Google Calendar todos los eventos generados por STEL Order?\\n\\nTus eventos personales NO serán modificados.")) {' +
    '    execAction("purge", "btnPurge", "🗑️ Limpiar Eventos STEL de Google Calendar");' +
    "  }" +
    "}" +
    "</script></body></html>";

  return HtmlService.createHtmlOutput(html).setTitle(
    "Sincronización STEL Order",
  );
}
