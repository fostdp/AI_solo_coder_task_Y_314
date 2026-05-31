const fs = require('fs');
const path = require('path');

const LOG_LEVELS = {
    error: 0,
    warn: 1,
    info: 2,
    debug: 3
};

class Logger {
    constructor(options = {}) {
        this.level = options.level || 'info';
        this.logFile = options.file || null;
        this.consoleEnabled = options.console !== false;
        this.levelNum = LOG_LEVELS[this.level] || LOG_LEVELS.info;
    }

    _shouldLog(level) {
        return LOG_LEVELS[level] <= this.levelNum;
    }

    _format(level, message, meta = {}) {
        const timestamp = new Date().toISOString();
        const metaStr = Object.keys(meta).length > 0 ? ` ${JSON.stringify(meta)}` : '';
        return `[${timestamp}] [${level.toUpperCase()}] ${message}${metaStr}`;
    }

    _write(level, message, meta) {
        if (!this._shouldLog(level)) return;
        const logLine = this._format(level, message, meta);
        
        if (this.consoleEnabled) {
            const consoleMethod = level === 'error' ? console.error : 
                                  level === 'warn' ? console.warn : 
                                  level === 'debug' ? console.debug : console.log;
            consoleMethod(logLine);
        }
        
        if (this.logFile) {
            try {
                const logDir = path.dirname(this.logFile);
                if (!fs.existsSync(logDir)) {
                    fs.mkdirSync(logDir, { recursive: true });
                }
                fs.appendFileSync(this.logFile, logLine + '\n', 'utf8');
            } catch (e) {
                console.error('日志写入失败:', e.message);
            }
        }
    }

    error(message, meta) { this._write('error', message, meta); }
    warn(message, meta) { this._write('warn', message, meta); }
    info(message, meta) { this._write('info', message, meta); }
    debug(message, meta) { this._write('debug', message, meta); }
}

const config = require('../../config');
const logger = new Logger({
    level: config.logging.level,
    file: config.logging.file
});

module.exports = logger;
module.exports.Logger = Logger;
