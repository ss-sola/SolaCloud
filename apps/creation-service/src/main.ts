import { AppLogger, bootstrap, TraceLogger } from '@nest-cloud/sdk';
import { HttpTraceLog } from '@solacloud/http-trace-log';
import { AppModule } from './app.module';
import { CreationServiceConfig } from './validate.config';

HttpTraceLog.installSdkLogPolicy(AppLogger);

void bootstrap({
  AppModule,
  validateConfig: CreationServiceConfig,
  http: { accessLog: false },
  configureApp: (app) => {
    app.use(HttpTraceLog.observe(new TraceLogger('ServiceRequestLog')));
  },
});
