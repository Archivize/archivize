/* eslint-disable @typescript-eslint/no-explicit-any */
/* eslint-disable @typescript-eslint/await-thenable */
import { env } from './env'

import * as api from '@opentelemetry/api'
import { JaegerExporter } from '@opentelemetry/exporter-jaeger'
import { NodeTracerProvider } from '@opentelemetry/node'
import { BatchSpanProcessor } from '@opentelemetry/tracing'
import { EventEmitter } from 'events'
import { GraphQLInstrumentation } from '@opentelemetry/instrumentation-graphql'

const provider: NodeTracerProvider = new NodeTracerProvider()

// TODO(typotter): Remove this max even listener when fix for
// https://github.com/open-telemetry/opentelemetry-js-contrib/issues/258
// is available in the released package.
// This suppresses a warning raised by node.
EventEmitter.defaultMaxListeners = 25

let exporter
if (env.dev.isLocal && env.jaeger.host) {
  // Jaeger for local development
  exporter = new JaegerExporter({
    serviceName: 'archivize-backend',
    endpoint: `http://${env.jaeger.host}:14268/api/traces`,
  })
  console.info(
    'Using Jaeger on host ' + env.jaeger.host + ' for trace exports'
  )
}
// else: no exporter — traces are not exported in production without opt-in config

if (exporter !== undefined) {
  // eslint-disable-next-line @typescript-eslint/ban-ts-comment
  // @ts-ignore
  provider.addSpanProcessor(new BatchSpanProcessor(exporter))
  console.info('tracing initialized')
}

const graphQLInstrumentation = new GraphQLInstrumentation({})

graphQLInstrumentation.setTracerProvider(provider)
graphQLInstrumentation.enable()

api.trace.setGlobalTracerProvider(provider)

provider.register()

export const tracer = api.trace.getTracer('basic')

/**
 * Wraps fn with a span for cloud tracing
 * @param spanName
 * @param attributes
 * @param fn
 * @param parent If provided, will record traces as child of the parent.
 */
export async function traceAs<A>(
  {
    spanName,
    attributes = {},
  }: { spanName: string; attributes?: Record<string, any> },
  fn: () => A
): Promise<A> {
  const childSpan = async (): Promise<A> => {
    const span = tracer.startSpan(spanName, { attributes })
    const result = await api.context.with(
      api.trace.setSpan(api.context.active(), span),
      fn
    )
    span.end()

    return result
  }

  return childSpan()
}
