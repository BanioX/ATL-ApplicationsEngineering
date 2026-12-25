import { readFileSync } from 'node:fs';

const DEFAULT_PORT = 8080;

/** Liest NAME direkt oder aus der Datei, auf die NAME_FILE zeigt. */
export function readSecret(env, name) {
  const filePath = env[`${name}_FILE`];
  const value = filePath ? readFileSync(filePath, 'utf8').trim() : env[name];
  if (!value) {
    throw new Error(`Konfiguration fehlt: ${name} oder ${name}_FILE setzen.`);
  }
  return value;
}

function readPort(value) {
  if (value === undefined || value === '') return DEFAULT_PORT;
  const port = Number(value);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`PORT ist keine gültige Portnummer: ${value}`);
  }
  return port;
}

export function loadConfig(env = process.env) {
  return Object.freeze({
    port: readPort(env.PORT),
    version: env.APP_VERSION || 'entwicklung',
    revision: env.APP_REVISION || 'lokal',
    writeCode: readSecret(env, 'WRITE_CODE'),
    database: Object.freeze({
      host: env.DB_HOST || 'localhost',
      port: Number(env.DB_PORT || 5432),
      database: env.DB_NAME || 'mainstay',
      user: env.DB_USER || 'mainstay',
      password: readSecret(env, 'DB_PASSWORD'),
    }),
  });
}
