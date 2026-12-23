import { HttpTraceLog } from '@solacloud/http-trace-log';
import { AppLogger, bootstrap } from '@nest-cloud/sdk';
import type { NextFunction, Request, Response } from 'express';
import { AppModule } from './app.module';
import { GATEWAY_PROXY_ROUTES } from './constants/gateway-routes.constants';
import { GatewayProxyService } from './modules/proxy/gateway-proxy.service';
import { GatewayConfig } from './validate.config';

HttpTraceLog.installSdkLogPolicy(AppLogger);

void bootstrap({
  AppModule,
  liveCallGraph: { mode: 'client', service: 'gateway-service', routes: GATEWAY_PROXY_ROUTES },
  validateConfig: GatewayConfig,
  http: { bodyParser: false, cors: false, session: false, accessLog: false },
  configureApp: (app) => {
    const proxy = app.get(GatewayProxyService);
    app.enableShutdownHooks();
    app.use((request: Request, response: Response, next: NextFunction) => {
      if (/^\/api(?:[/?]|$)/.test(request.originalUrl)) proxy.forward(request, response);
      else next();
    });
  },
});
