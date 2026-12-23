import { HttpTraceLog } from '@solacloud/http-trace-log';
import { AppLogger, bootstrap, TraceLogger } from '@nest-cloud/sdk';
import { AppModule } from './app.module';
import { RagServiceConfig } from './validate.config';

HttpTraceLog.installSdkLogPolicy(AppLogger);

void bootstrap({
  AppModule,
  liveCallGraph: { mode: 'client', service: 'rag-service' },
  validateConfig: RagServiceConfig,
  http: { accessLog: false },
  configureApp: (app) => {
    app.use(HttpTraceLog.observe(new TraceLogger('ServiceRequestLog')));
  },
});
