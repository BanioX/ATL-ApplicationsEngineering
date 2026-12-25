import { fileURLToPath } from 'node:url';
import fastifyHelmet from '@fastify/helmet';
import fastifyRateLimit from '@fastify/rate-limit';
import fastifyStatic from '@fastify/static';
import Fastify, { LogController } from 'fastify';
import { listDeployments } from './db.js';
import { addFeedback, createIssue, getIssue, listIssues, moveIssue, updateIssue } from './issues.js';
import { STEPS, TRANSITIONS } from './process.js';
import {
  createSchema, feedbackSchema, listSchema, moveSchema, readSchema, updateSchema, validationMessage,
} from './schemas.js';
import { createWriteCodeCheck } from './write-code.js';

const PUBLIC_DIR = fileURLToPath(new URL('../public', import.meta.url));
const BODY_LIMIT_BYTES = 32 * 1024;
const READS_PER_MINUTE = 300;
const WRITES_PER_MINUTE = 40;
const HEALTH_CACHE_MS = 1_000;

const CONTENT_SECURITY_POLICY = {
  useDefaults: false,
  directives: {
    defaultSrc: ["'self'"],
    imgSrc: ["'self'", 'data:'],
    objectSrc: ["'none'"],
    baseUri: ["'none'"],
    formAction: ["'self'"],
    frameAncestors: ["'none'"],
  },
};

/** Hinter dem Tunnel steht die echte Adresse nur in diesem Header. Er dient allein der Begrenzung. */
const clientKey = (request) => request.headers['cf-connecting-ip'] ?? request.ip;

function handleError(error, request, reply) {
  if (error.validation) {
    return reply.code(400).send({ error: { message: validationMessage(error.validation) } });
  }
  const statusCode = error.statusCode ?? 500;
  if (statusCode >= 500) {
    // Nur die Route: Der Suchtext in der Adresse gehört nicht ins Log.
    request.log.error({ err: error, method: request.method, route: request.routeOptions.url }, 'Anfrage fehlgeschlagen');
    return reply.code(503).send({
      error: { message: 'Die Datenbank antwortet gerade nicht. Bitte versuche es gleich nochmals.' },
    });
  }
  return reply.code(statusCode).send({ error: { message: error.message } });
}

/** Höchstens eine Abfrage pro Sekunde, damit viele Aufrufe von /health die Datenbank nicht belasten. */
function createDatabaseCheck(pool) {
  let last = { at: 0, result: null };
  return () => {
    if (Date.now() - last.at >= HEALTH_CACHE_MS) last = { at: Date.now(), result: pool.query('SELECT 1') };
    return last.result;
  };
}

function registerHealth(app, { pool, config, startedAt }) {
  const checkDatabase = createDatabaseCheck(pool);
  app.get('/health', { config: { rateLimit: false }, logLevel: 'silent' }, async (request, reply) => {
    const info = { version: config.version, revision: config.revision, startedAt };
    reply.header('cache-control', 'no-store');
    try {
      await checkDatabase();
      return { status: 'ok', database: 'verbunden', ...info };
    } catch (error) {
      app.log.warn({ reason: error.message }, 'Healthcheck: Datenbank nicht erreichbar');
      return reply.code(503).send({ status: 'gestört', database: 'nicht erreichbar', ...info });
    }
  });
}

function registerReads(app, { pool }) {
  app.get('/api/process', async () => ({ steps: STEPS, transitions: TRANSITIONS }));
  app.get('/api/deployments', async () => ({ deployments: await listDeployments(pool) }));
  app.get('/api/issues', { schema: listSchema }, async (request) => ({
    issues: await listIssues(pool, request.query.q),
  }));
  app.get('/api/issues/:id', { schema: readSchema }, async (request) => ({
    issue: await getIssue(pool, request.params.id),
  }));
}

/** Alles in diesem Bereich verlangt den Schreibcode. */
async function writeRoutes(app, { pool, isWriteCode }) {
  // Erst nach der Begrenzung der Anfragen (onRequest) prüfen. Sonst zählen falsche Codes nicht mit.
  app.addHook('preParsing', async (request, reply) => {
    if (!isWriteCode(request.headers['x-write-code'])) {
      return reply.code(401).send({ error: { message: 'Der Schreibcode fehlt oder stimmt nicht.' } });
    }
  });
  const rateLimit = { max: WRITES_PER_MINUTE, timeWindow: '1 minute' };
  const options = (schema) => ({ schema, config: { rateLimit } });

  app.post('/unlock', options(undefined), async (request, reply) => reply.code(204).send());
  app.post('/issues', options(createSchema), async (request, reply) => {
    const issue = await createIssue(pool, request.body);
    return reply.code(201).send({ issue });
  });
  app.patch('/issues/:id', options(updateSchema), async (request) => ({
    issue: await updateIssue(pool, request.params.id, request.body),
  }));
  app.post('/issues/:id/step', options(moveSchema), async (request) => ({
    issue: await moveIssue(pool, request.params.id, request.body.step),
  }));
  app.post('/issues/:id/feedback', options(feedbackSchema), async (request) => ({
    issue: await addFeedback(pool, request.params.id, request.body),
  }));
}

export async function buildApp({ pool, config, logger = false }) {
  const app = Fastify({
    logger,
    bodyLimit: BODY_LIMIT_BYTES,
    // Eigene Zeile pro Anfrage ohne IP-Adresse, siehe onResponse.
    logController: new LogController({ disableRequestLogging: true }),
    ajv: { customOptions: { coerceTypes: false, removeAdditional: false } },
  });
  // Pfad- und Suchparameter kommen als Text an und werden nur dort umgewandelt.
  app.addHook('preValidation', async (request) => {
    if (request.params?.id !== undefined && /^\d{1,10}$/.test(request.params.id)) {
      request.params = { ...request.params, id: Number(request.params.id) };
    }
  });
  app.addHook('onResponse', async (request, reply) => {
    request.log.info({
      method: request.method,
      route: request.routeOptions.url ?? 'unbekannt',
      status: reply.statusCode,
      ms: Math.round(reply.elapsedTime),
    }, 'Anfrage');
  });
  app.setErrorHandler(handleError);

  await app.register(fastifyHelmet, { contentSecurityPolicy: CONTENT_SECURITY_POLICY });
  await app.register(fastifyRateLimit, {
    max: READS_PER_MINUTE,
    timeWindow: '1 minute',
    keyGenerator: clientKey,
    errorResponseBuilder: () => Object.assign(
      new Error('Zu viele Anfragen in kurzer Zeit. Bitte warte eine Minute.'),
      { statusCode: 429 },
    ),
  });
  await app.register(fastifyStatic, { root: PUBLIC_DIR, cacheControl: false, etag: true });

  registerHealth(app, { pool, config, startedAt: new Date().toISOString() });
  registerReads(app, { pool });
  await app.register(writeRoutes, {
    prefix: '/api', pool, isWriteCode: createWriteCodeCheck(config.writeCode),
  });
  app.setNotFoundHandler((request, reply) =>
    reply.code(404).send({ error: { message: 'Diese Adresse gibt es nicht.' } }));
  return app;
}
