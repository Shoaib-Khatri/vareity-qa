import { Sequelize, type Options } from 'sequelize';
import pg from 'pg';

interface ParsedPgConnection {
  username: string;
  password: string;
  host: string;
  port: number;
  database: string;
  useSsl: boolean;
}

/**
 * Safely parses a PostgreSQL URI, including passwords containing unencoded "@" characters
 * by splitting credentials and host on the LAST "@" before the host segment.
 */
function parsePostgresConnectionString(rawUrl: string): ParsedPgConnection {
  const trimmed = rawUrl.trim();
  const schemeMatch = trimmed.match(/^postgres(?:ql)?:\/\/(.+)$/i);
  if (!schemeMatch) {
    throw new Error('DATABASE_URL must start with postgresql:// or postgres://');
  }

  const remainder = schemeMatch[1];
  const lastAtIdx = remainder.lastIndexOf('@');
  if (lastAtIdx === -1) {
    throw new Error('DATABASE_URL is missing host credentials separator.');
  }

  const credsPart = remainder.slice(0, lastAtIdx);
  const hostAndDbPart = remainder.slice(lastAtIdx + 1);

  const firstColonIdx = credsPart.indexOf(':');
  const rawUser = firstColonIdx >= 0 ? credsPart.slice(0, firstColonIdx) : credsPart;
  const rawPass = firstColonIdx >= 0 ? credsPart.slice(firstColonIdx + 1) : '';

  const safeDecode = (val: string) => {
    try {
      return decodeURIComponent(val);
    } catch {
      return val;
    }
  };

  const slashIdx = hostAndDbPart.indexOf('/');
  const hostPortPart = slashIdx >= 0 ? hostAndDbPart.slice(0, slashIdx) : hostAndDbPart;
  const dbAndQuery = slashIdx >= 0 ? hostAndDbPart.slice(slashIdx + 1) : 'postgres';
  const queryIdx = dbAndQuery.indexOf('?');
  const database = (queryIdx >= 0 ? dbAndQuery.slice(0, queryIdx) : dbAndQuery) || 'postgres';
  const queryStr = queryIdx >= 0 ? dbAndQuery.slice(queryIdx + 1) : '';

  const portColonIdx = hostPortPart.lastIndexOf(':');
  let host = hostPortPart;
  let port = 5432;
  if (portColonIdx > 0 && !hostPortPart.endsWith(']')) {
    host = hostPortPart.slice(0, portColonIdx);
    const parsedPort = Number(hostPortPart.slice(portColonIdx + 1));
    if (Number.isInteger(parsedPort) && parsedPort > 0) {
      port = parsedPort;
    }
  }

  const lowerHost = host.toLowerCase();
  const isLocal =
    lowerHost === 'localhost' || lowerHost === '127.0.0.1' || lowerHost === '::1';
  const sslDisabled = queryStr.toLowerCase().includes('sslmode=disable');

  return {
    username: safeDecode(rawUser),
    password: safeDecode(rawPass),
    host,
    port,
    database,
    useSsl: !isLocal && !sslDisabled,
  };
}

const globalDb = globalThis as typeof globalThis & {
  __veritySequelize?: Sequelize;
  __veritySequelizeUrl?: string;
};

export function isDatabaseConfigured(): boolean {
  return Boolean(process.env['DATABASE_URL']?.trim());
}

export function getSequelize(): Sequelize {
  const rawUrl = process.env['DATABASE_URL']?.trim();
  if (!rawUrl) {
    throw new Error(
      'DATABASE_URL is not configured. Add your PostgreSQL connection string in Settings > Secrets.'
    );
  }

  if (globalDb.__veritySequelize && globalDb.__veritySequelizeUrl === rawUrl) {
    return globalDb.__veritySequelize;
  }

  const parsed = parsePostgresConnectionString(rawUrl);

  const options: Options = {
    dialect: 'postgres',
    dialectModule: pg,
    host: parsed.host,
    port: parsed.port,
    logging: false,
    pool: {
      max: 5,
      min: 0,
      acquire: 20000,
      idle: 10000,
    },
    dialectOptions: parsed.useSsl
      ? {
          ssl: {
            require: true,
            rejectUnauthorized: false,
          },
        }
      : {},
  };

  const instance = new Sequelize(parsed.database, parsed.username, parsed.password, options);
  globalDb.__veritySequelize = instance;
  globalDb.__veritySequelizeUrl = rawUrl;
  return instance;
}
