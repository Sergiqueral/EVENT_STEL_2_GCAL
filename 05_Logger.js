/**
 * @fileoverview Módulo de Logging estructurado para la sincronización STEL <-> Google Calendar.
 */

var AppLogger = (function () {
  "use strict";

  var LEVELS = {
    DEBUG: 0,
    INFO: 1,
    WARN: 2,
    ERROR: 3,
  };

  function getCurrentLevelValue() {
    try {
      var configured = Config.getLogLevel();
      return LEVELS[configured] !== undefined
        ? LEVELS[configured]
        : LEVELS.INFO;
    } catch (e) {
      return LEVELS.INFO;
    }
  }

  function formatLog(level, tag, message, extra) {
    var now = new Date().toISOString();
    var line = "[" + now + "] [" + level + "] [" + tag + "] " + message;
    if (extra !== undefined && extra !== null) {
      if (typeof extra === "object") {
        try {
          line += " | data=" + JSON.stringify(extra);
        } catch (err) {
          line += " | [unstringifiable object]";
        }
      } else {
        line += " | " + extra;
      }
    }
    return line;
  }

  function debug(tag, message, extra) {
    if (getCurrentLevelValue() <= LEVELS.DEBUG) {
      Logger.log(formatLog("DEBUG", tag, message, extra));
    }
  }

  function info(tag, message, extra) {
    if (getCurrentLevelValue() <= LEVELS.INFO) {
      Logger.log(formatLog("INFO", tag, message, extra));
    }
  }

  function warn(tag, message, extra) {
    if (getCurrentLevelValue() <= LEVELS.WARN) {
      Logger.log(formatLog("WARN", tag, message, extra));
    }
  }

  function error(tag, message, extra) {
    if (getCurrentLevelValue() <= LEVELS.ERROR) {
      Logger.log(formatLog("ERROR", tag, message, extra));
    }
  }

  return {
    debug: debug,
    info: info,
    warn: warn,
    error: error,
  };
})();
