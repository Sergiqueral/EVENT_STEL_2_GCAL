/**
 * @fileoverview Google Workspace Add-on y Web App para Google Calendar.
 * Proporciona un botón visual nativo en la barra lateral de Google Calendar (CardService)
 * y una interfaz Web App ligera para ejecutar la sincronización manual sin tocar código.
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
 * Construye la tarjeta interactiva de CardService.
 * @param {string|null} feedbackMessage Mensaje de resultado de la última acción
 * @returns {GoogleAppsScript.Card_Service.Card}
 */
function buildSyncCard(feedbackMessage) {
  var lastSync = Config.getLastSyncUtc() || "Aún no ejecutado";
  var currentStelId = 0;
  try {
    currentStelId = Config.getStelCalendarId();
  } catch (e) {}

  var calendarNames = {
    123377: "Serio Queral Tolós",
    123378: "SERVEIX",
    123306: "Personal",
    152338: "Andrea Bonastre Vilas",
    152788: "Imrane Ben Aicha",
  };

  var calLabel =
    (calendarNames[String(currentStelId)] || "Desconocido") +
    " [ID: " +
    currentStelId +
    "]";

  var card = CardService.newCardBuilder();

  card.setHeader(
    CardService.newCardHeader()
      .setTitle("STEL Order Sync")
      .setSubtitle("Sincronizador Oficial de Calendario"),
  );

  var section = CardService.newCardSection();
  section.setHeader("Estado del Servicio");

  section.addWidget(
    CardService.newKeyValue()
      .setTopLabel("Calendario STEL Vinculado")
      .setContent(calLabel),
  );

  section.addWidget(
    CardService.newKeyValue()
      .setTopLabel("Última Sincronización (UTC)")
      .setContent(lastSync),
  );

  if (feedbackMessage) {
    section.addWidget(CardService.newTextParagraph().setText(feedbackMessage));
  }

  // Botón Principal: Cargar/Volcar toda la agenda
  var loadAction = CardService.newAction().setFunctionName(
    "onManualReconCardClick",
  );
  var loadButton = CardService.newTextButton()
    .setText("📥 Cargar Toda la Agenda (90 días)")
    .setOnClickAction(loadAction)
    .setTextButtonStyle(CardService.TextButtonStyle.FILLED);

  // Botón Secundario: Sincronización Incremental rápida (últimos minutos)
  var deltaAction = CardService.newAction().setFunctionName(
    "onManualSyncCardClick",
  );
  var deltaButton = CardService.newTextButton()
    .setText("⚡ Sincronizar Cambios Recientes")
    .setOnClickAction(deltaAction);

  var buttonSet = CardService.newButtonSet();
  buttonSet.addButton(loadButton);
  buttonSet.addButton(deltaButton);

  section.addWidget(buttonSet);
  card.addSection(section);

  // Sección para cambiar de calendario con 1 clic
  var selectorSection = CardService.newCardSection();
  selectorSection.setHeader("Cambiar Calendario de STEL");
  selectorSection.setCollapsible(true);

  var dropdown = CardService.newSelectionInput()
    .setType(CardService.SelectionInputType.DROPDOWN)
    .setTitle("Seleccionar calendario")
    .setFieldName("selectedStelCalendarId");

  dropdown.addItem(
    "Serio Queral Tolós (123377)",
    "123377",
    currentStelId === 123377,
  );
  dropdown.addItem("SERVEIX (123378)", "123378", currentStelId === 123378);
  dropdown.addItem("Personal (123306)", "123306", currentStelId === 123306);
  dropdown.addItem(
    "Andrea Bonastre (152338)",
    "152338",
    currentStelId === 152338,
  );
  dropdown.addItem(
    "Imrane Ben Aicha (152788)",
    "152788",
    currentStelId === 152788,
  );

  var changeAction = CardService.newAction().setFunctionName(
    "onChangeCalendarClick",
  );
  var changeBtn = CardService.newTextButton()
    .setText("🔄 Cambiar a este Calendario")
    .setOnClickAction(changeAction);

  selectorSection.addWidget(dropdown);
  selectorSection.addWidget(changeBtn);
  card.addSection(selectorSection);

  return card.build();
}

/**
 * Manejador del botón "Sincronizar Cambios Recientes" en la barra lateral.
 */
function onManualSyncCardClick(e) {
  try {
    var res = SyncEngine.runDeltaSync();
    var msg =
      "⚡ Cambios recientes: " +
      (res.created || 0) +
      " nuevos, " +
      (res.updated || 0) +
      " modificados, " +
      (res.deleted || 0) +
      " borrados.";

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
 * Manejador del botón "Cambiar a este Calendario".
 */
function onChangeCalendarClick(e) {
  var selected = e && e.formInput && e.formInput.selectedStelCalendarId;
  if (!selected) {
    return CardService.newActionResponseBuilder()
      .setNotification(
        CardService.newNotification().setText(
          "⚠️ No se seleccionó ningún calendario.",
        ),
      )
      .build();
  }

  Config.setStelCalendarId(Number(selected));
  Config.setLastSyncUtc(null); // Resetea puntero

  var names = {
    123377: "Serio Queral Tolós",
    123378: "SERVEIX",
    123306: "Personal",
    152338: "Andrea Bonastre Vilas",
    152788: "Imrane Ben Aicha",
  };
  var name = names[selected] || selected;

  var msg =
    "✅ Vinculado a: " +
    name +
    " [ID: " +
    selected +
    "]. Ahora pulsa 'Cargar Toda la Agenda' para importar.";
  var nav = CardService.newNavigation().updateCard(buildSyncCard(msg));

  return CardService.newActionResponseBuilder()
    .setNavigation(nav)
    .setNotification(
      CardService.newNotification().setText("Cambiado a " + name),
    )
    .build();
}

/**
 * Manejador del botón "Cargar Toda la Agenda" en la barra lateral de Google Calendar.
 */
function onManualReconCardClick(e) {
  try {
    // Para evitar el límite estricto de 30 segundos de la UI de Google Calendar,
    // lanzamos la carga masiva en segundo plano con hasta 6 minutos de tiempo de ejecución.
    ScriptApp.newTrigger("runOneTimeReconciliation")
      .timeBased()
      .after(500)
      .create();

    var msg =
      "⏳ Carga masiva iniciada en segundo plano (300+ eventos).\n" +
      "Se procesará en 1-2 minutos sin congelar la pantalla. En breve verás los eventos en tu Google Calendar.";

    var nav = CardService.newNavigation().updateCard(buildSyncCard(msg));
    return CardService.newActionResponseBuilder()
      .setNavigation(nav)
      .setNotification(
        CardService.newNotification().setText(
          "⏳ Carga masiva iniciada en segundo plano...",
        ),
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
 * Punto de entrada HTTP Web App para acceder con un enlace web o botón de marcador en el navegador.
 * @param {Object} e
 */
function doGet(e) {
  var action = e && e.parameter && e.parameter.action ? e.parameter.action : "";

  if (action === "sync") {
    try {
      var res = SyncEngine.runDeltaSync();
      return ContentService.createTextOutput(
        JSON.stringify({ status: "success", data: res }),
      ).setMimeType(ContentService.MimeType.JSON);
    } catch (err) {
      return ContentService.createTextOutput(
        JSON.stringify({ status: "error", message: err.message }),
      ).setMimeType(ContentService.MimeType.JSON);
    }
  }

  var html =
    '<!DOCTYPE html><html><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width, initial-scale=1">' +
    "<title>Sincronización STEL Order</title>" +
    "<style>" +
    'body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; display: flex; justify-content: center; align-items: center; min-height: 100vh; margin: 0; background: #f0f2f5; }' +
    ".card { background: white; padding: 2.5rem; border-radius: 12px; box-shadow: 0 4px 12px rgba(0,0,0,0.1); text-align: center; max-width: 420px; width: 90%; }" +
    "h1 { font-size: 1.5rem; margin-bottom: 0.5rem; color: #1f2937; }" +
    "p { color: #6b7280; font-size: 0.95rem; margin-bottom: 1.5rem; }" +
    "button { background: #2563eb; color: white; border: none; padding: 0.85rem 1.75rem; border-radius: 8px; font-size: 1rem; font-weight: 600; cursor: pointer; transition: background 0.2s; width: 100%; }" +
    "button:hover { background: #1d4ed8; }" +
    "button:disabled { background: #9ca3af; cursor: not-allowed; }" +
    "#result { margin-top: 1.25rem; font-size: 0.9rem; text-align: left; background: #f8fafc; padding: 1rem; border-radius: 6px; border: 1px solid #e2e8f0; display: none; }" +
    "</style></head><body>" +
    '<div class="card">' +
    "<h1>STEL Order ↔ Google</h1>" +
    "<p>Sincronizador manual de eventos</p>" +
    '<button id="btn" onclick="sync()">🔄 Sincronizar Ahora</button>' +
    '<pre id="result"></pre>' +
    "</div>" +
    "<script>" +
    "function sync() {" +
    '  var btn = document.getElementById("btn");' +
    '  var res = document.getElementById("result");' +
    '  btn.disabled = true; btn.innerText = "⏳ Sincronizando...";' +
    '  res.style.display = "none";' +
    '  fetch(window.location.href.split("?")[0] + "?action=sync")' +
    "    .then(r => r.json())" +
    "    .then(data => {" +
    '       btn.disabled = false; btn.innerText = "🔄 Sincronizar Ahora";' +
    '       res.style.display = "block";' +
    "       res.innerText = JSON.stringify(data, null, 2);" +
    "    })" +
    "    .catch(err => {" +
    '       btn.disabled = false; btn.innerText = "🔄 Sincronizar Ahora";' +
    '       res.style.display = "block"; res.innerText = "Error: " + err;' +
    "    });" +
    "}" +
    "</script></body></html>";

  return HtmlService.createHtmlOutput(html).setTitle(
    "Sincronización STEL Order",
  );
}
