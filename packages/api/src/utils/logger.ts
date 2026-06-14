/* eslint-disable @typescript-eslint/no-explicit-any */
/* eslint-disable @typescript-eslint/restrict-template-expressions */
import axios from 'axios'
import jsonStringify from 'fast-safe-stringify'
import { DateTime } from 'luxon'
import {
  AdvancedConsoleLogger,
  Logger as TypeOrmLogger,
  LoggerOptions as TypeOrmLoggerOptions,
  QueryRunner,
} from 'typeorm'
import {
  config,
  format,
  Logger,
  LoggerOptions,
  loggers,
  transports,
} from 'winston'
import TransportStream from 'winston-transport'
import { ConsoleTransportOptions } from 'winston/lib/winston/transports'
import { env } from '../env'

export class CustomTypeOrmLogger
  extends AdvancedConsoleLogger
  implements TypeOrmLogger
{
  private logger: Logger

  constructor(options?: TypeOrmLoggerOptions) {
    super(options)
    this.logger = logger
  }

  logQuery(query: string, parameters?: any[], queryRunner?: QueryRunner) {
    this.logger.info(query, {
      replicationMode: queryRunner?.getReplicationMode(),
      parameters,
    })
  }

  log(
    level: 'log' | 'info' | 'warn',
    message: any,
    queryRunner?: QueryRunner
  ): void {
    if (level === 'warn') {
      this.logger.log('warning', message)
      return
    }

    this.logger.info(message)
  }
}

const colors = {
  emerg: 'inverse underline magenta',
  alert: 'underline magenta',
  crit: 'inverse underline red', // Any error that is forcing a shutdown of the service or application to prevent data loss.
  error: 'underline red', // Any error which is fatal to the operation, but not the service or application
  warning: 'underline yellow', // Anything that can potentially cause application oddities
  notice: 'underline cyan', // Normal but significant condition
  info: 'underline green', // Generally useful information to log
  debug: 'underline gray',
}

function localConfig(id: string): ConsoleTransportOptions {
  return {
    level: 'debug',
    format: format.combine(
      format.colorize({ all: true, colors }),
      format((info) =>
        Object.assign(info, {
          timestamp: DateTime.local().toLocaleString(
            DateTime.TIME_24_WITH_SECONDS
          ),
        })
      )(),
      format.printf((info) => {
        // eslint-disable-next-line @typescript-eslint/no-unused-vars
        const { timestamp, message, level, ...meta } = info

        return `[${id}@${info.timestamp}] ${info.message}${
          Object.keys(meta).length
            ? '\n' + jsonStringify(meta, undefined, 4)
            : ''
        }`
      })
    ),
  }
}

/**
 * Builds a logger with common options, including a transport for GCP when running in the cloud.
 * @param id Name of the log stream.
 * @param options Logger Options
 */
export function buildLogger(id: string, options?: LoggerOptions): Logger {
  const opt = {
    ...options,
    ...{ levels: config.syslog.levels, transports: [buildLoggerTransport(id)] },
  }

  return loggers.get(id, opt)
}

export function buildLoggerTransport(id: string): TransportStream {
  if (env.dev.isLocal) {
    return new transports.Console(localConfig(id))
  }
  // JSON structured logging to stdout — compatible with any log aggregator
  return new transports.Console({
    level: 'info',
    format: format.combine(
      format.timestamp(),
      format.errors({ stack: true }),
      format.json()
    ),
  })
}

/**
 * A handy open-ended structure for logging.
 */
export interface LogRecord {
  labels?: {
    [key: string]: any
    source: string
  }
  [key: string]: any
}

export const logError = (error: any): void => {
  if (axios.isAxiosError(error)) {
    logger.error(error.message, {
      response: error.response?.data,
      stack: error.stack,
    })
  } else if (error instanceof Error) {
    logger.error(error.message, { stack: error.stack })
  } else {
    logger.error(error)
  }
}

export const logger = buildLogger('app')

export default {}
