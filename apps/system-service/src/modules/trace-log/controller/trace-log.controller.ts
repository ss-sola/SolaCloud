import { TraceRankingForm, SlowRequestsForm } from '../form/trace-ranking.form';
import { ResponseUtil } from '@nest-cloud/sdk';
import { Controller, Get, Header, Query, UseGuards } from '@nestjs/common';
import { TraceLogDetailForm } from '../form/trace-log-detail.form';
import { TraceLogErrorsForm } from '../form/trace-log-errors.form';
import { TraceLogQueryForm } from '../form/trace-log-query.form';
import { TraceLogService } from '../service/trace-log.service';
import { TraceLogAccessGuard } from '../trace-log-access.guard';

@UseGuards(TraceLogAccessGuard)
@Controller('system/trace-logs')
export class TraceLogController {
  constructor(private readonly traceLogService: TraceLogService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  async query(@Query() { traceId, structureBeforeNs, job, startAtMs, endAtMs }: TraceLogQueryForm) {
    return ResponseUtil.success(
      await this.traceLogService.query(traceId, structureBeforeNs, { job, startAtMs, endAtMs }),
    );
  }

  @Get('sources')
  @Header('Cache-Control', 'no-store')
  sources() {
    return ResponseUtil.success(this.traceLogService.sources());
  }

  @Get('ranking')
  @Header('Cache-Control', 'no-store')
  async ranking(@Query() form: TraceRankingForm) {
    return ResponseUtil.success(await this.traceLogService.ranking(form));
  }

  @Get('slow')
  @Header('Cache-Control', 'no-store')
  async slow(@Query() form: SlowRequestsForm) {
    return ResponseUtil.success(await this.traceLogService.slow(form));
  }

  @Get('errors')
  @Header('Cache-Control', 'no-store')
  async errors(@Query() filters: TraceLogErrorsForm) {
    return ResponseUtil.success(await this.traceLogService.errors(filters));
  }

  @Get('detail')
  @Header('Cache-Control', 'no-store')
  async detail(@Query() { traceId, entryId, job, startAtMs, endAtMs }: TraceLogDetailForm) {
    return ResponseUtil.success(
      await this.traceLogService.detail(traceId, entryId, { job, startAtMs, endAtMs }),
    );
  }
}
